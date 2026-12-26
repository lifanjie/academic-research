# 阿里云生产环境发布流程（academic-research）

> 适用：把「数据聚焦」数据服务（HTTP REST + MCP Streamable HTTP，只读）发布到阿里云 ECS，并把本地 `data/` 归档随发布包推送过去，避免生产重新从上游下载。
> 真实主机与路径以本文「环境事实」为准；任何变更后请更新本文与 `reports/evidence/deploy-*.json`。

## 1. 环境事实（2026-12-24 实测）

| 项 | 值 |
|---|---|
| 生产主机 | `47.116.72.228`（阿里云 ECS，Alibaba Cloud Linux 3，主机名 `iZuf6ev6e814cg6n9p9yncZ`） |
| 登录方式 | 本地开发机 SSH 密钥（`ssh -o BatchMode=yes root@47.116.72.228`），不使用/不打印密码 |
| 规格 | 2 核 / 约 7.5 GiB 可用内存 / 40 GiB 盘（约 26 GiB 空闲） |
| 运行时 | Node v22.13.1（`/usr/local/bin/node`）、npm 10.9.2；Python 3.13.3（`/usr/local/bin/python3`）+ 专用 venv `/opt/academic-research-venv`：**akshare 1.20.81、baostock 0.9.3** 已安装（systemd 单元设置 `AKSHARE_PYTHON`/`BAOSTOCK_PYTHON` 指向该 venv，实时上游桥可用） |
| 已有服务 | `dashboard.service`（`/opt/dashboard`，127.0.0.1:8008）、`zhidaapi-site.service`（`/opt/zhidaapi`，127.0.0.1:8765）、nginx（80/443，`https://lifanjie.cn/`） |
| 本项目目录 | `/opt/academic-research`（代码 + `data/` + `logs/` + `.cache/`；新增） |
| systemd 单元 | `academic-research-api.service`（`deploy/academic-research-api.service`，`Restart=always`，`NODE_OPTIONS=--max-old-space-size=768`，`AKSHARE_PYTHON=/opt/academic-research-venv/bin/python`、`BAOSTOCK_PYTHON=/opt/academic-research-venv/bin/python`，4 worker，`--require-key`，仅监听回环 `127.0.0.1:8787`）；`academic-research-admin.service`（`deploy/academic-research-admin.service`，`NODE_OPTIONS=--max-old-space-size=512`，`--host 127.0.0.1 --port 8766 --cookie-secure`，`EnvironmentFile=/etc/academic-research/admin.env`，密码强制/HttpOnly+Secure Cookie/CSRF/CSP） |
| 反向代理 | `/etc/nginx/conf.d/nginx-dashboard.conf` 内 `location /academic-api/ { proxy_pass http://127.0.0.1:8787/; ... }` 与 `location /academic-admin/ { proxy_pass http://127.0.0.1:8766/; ... }`（+ `location = /academic-admin { return 301 /academic-admin/; }`；幂等添加；HTTPS `https://lifanjie.cn/academic-api/...` 与 `https://lifanjie.cn/academic-admin/`，均去掉前缀转发） |
| 管理后台（8766） | `https://lifanjie.cn/academic-admin/` → nginx → `127.0.0.1:8766`；管理员密码随机生成并仅写入生产机 root-only `/etc/academic-research/admin.env`（权限 600，不打印、不入 git、不写报告）；可用 `ssh root@47.116.72.228 'cat /etc/academic-research/admin.env'` 查看（请妥善保管）。后台前端根据脚本自身路径自动加 `/academic-admin` 前缀调用 `/academic-admin/api/*`；后端仍按根路径 `/api/*` 处理 |
| API 鉴权 | `--require-key`：除 `/api/v1/health`、`/api/v1/openapi.json` 外都需要 API Key（`X-API-Key` 或 `Authorization: Bearer`）；`/api/v1/metrics` 也需要 Key。生产使用 `logs/api_keys.json` 哈希库（首次部署随本地 `logs/api_keys.json` 推送，只含哈希/前缀、无明文；后续发布默认保留生产 logs）。**不要**把该文件提交到 git 或公开 |
| 端口 | 8787 与 8766 均由 systemd 仅监听回环；外网只经 nginx 443 的 `/academic-api/` 与 `/academic-admin/`（见 §8 与 §9.4；不再使用「后台未部署」的旧状态） |

> 实时能力说明：生产已安装 `akshare`/`baostock`（见 §7），`/api/v1/realtime/*` 可通过开放许可上游取数（受各上游限流/冷却约束，不重试不绕过；失败按策略返回 stale 或 502）。历史归档查询（DuckDB 读模型）、导出、批量、指标与 MCP HTTP 始终可用。静态 `synthetic` 数据仅为样例，归档中 open-licensed 数据仍受原许可约束（见各记录 authorization_ref）；生产 API 必须保持 `--require-key`，不得开放匿名访问归档。

## 2. 本地全量历史数据下载

工具：`tools/download_full_history.js`（复用 `src/history_mirror.js` 的 `pullMirror` / `verifyMirror`）。

```powershell
# 全量快照（latest=false，全部 append-only 历史）：在进程内临时只读 API 上走 /api/v1/archive/export 下载到本地镜像
node tools/download_full_history.js --out .cache/history-full --latest false --json | Out-File -Encoding utf8 reports/evidence/full-history-download-20261224.json
# 远程 API（提供只读 Key 文件；Key 不打印、不落盘）：
node tools/download_full_history.js --base https://lifanjie.cn/academic-api --api-key-file <file> --out <dir> --latest false
```

- 输出目录：`<capability>.jsonl`（每能力一个文件）+ `mirror_manifest.json`（逐文件 rows/bytes/sha256）+ `full_history_summary.json`。
- 校验：`verifyMirror` 逐文件核对；`latest=false` 时镜像行数必须等于 `data/manifest.json` 的归档总记录数。
- 2026-12-24 实测：100 个有记录能力 / 100 文件 / **9,907 行** / 5,527,740 字节（镜像 102 文件合计 5,589,124 字节），verify ok，`rows_match_archive=true`，耗时约 1.9 s；证据 `reports/evidence/full-history-download-20261224.json`。
- **逐能力全量核对**：`node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json`（npm script `history:verify-full`）。检查：`verifyMirror` 逐文件 rows/bytes/sha256；`mirror_manifest.latest=false` 且每个镜像文件 `latest=false`；归档 manifest 中每个 `total_records>0` 的能力都有镜像文件且行数相等；镜像总行数=归档总记录数；无多余能力；同时报告 catalog 中无归档记录的能力（不要求镜像文件，不属于缺失）。`download_full_history.js` 现在也调用同一完整性函数，不一致会失败退出。2026-12-24 复核结果：`ok=true, errors=[]`；镜像 100 文件 / 9,907 行 / latest=false；归档 100 个有记录能力 / 9,907 条；catalog 127 能力中 27 个无归档记录（如 sectorFundFlow、etfPcf、usKline 等）；missing=0、row_mismatch=0、non_full_snapshot_files=0；证据 `reports/evidence/r7-history-full-verify-20261224.json`。归档 manifest sha256 `65faa11ae767a7a32bb1555896f3c227b9899904ff217ee4abac0060c57354c3`，updated_at `2026-12-24T06:04:37.341Z`，镜像 `generated_at=2026-12-24T09:28:55.555Z`（与归档同步）。

## 3. 发布流程（一条命令 + 可回滚）

工具：`tools/release.js`（本地执行；ssh/scp 使用 `BatchMode=yes`，任何 Key 明文不进入命令/日志）。

```powershell
# 0) 提交一切改动（发布包绑定干净 HEAD；不要提交 data/、logs/、releases/）
git status --short            # 应为空
git add -A; git commit -m "..."

# 1) 构建发布包（默认包含：git 跟踪源码 + data/ 归档全量 + logs/api_keys.json 哈希库 + deploy/）
node tools/release.js build
#    → releases/academic-research-<version>-<commit>-<ts>.tar.gz 与 .manifest.json（sha256/bytes/commit/data 摘要）
node tools/release.js verify            # 校验最新包 sha256

# 2) 部署（本地门禁 → 构建 → scp → 远端 sha256 → 备份 → 解压 → npm ci → check → 读模型 build+verify → systemd/nginx → 冒烟）
node tools/release.js deploy            # 可用 --bundle <path> 跳过重新构建；--skip-tests 跳过本地 npm test 门禁
# 或显式指定目标
node tools/release.js deploy --host 47.116.72.228 --remote-dir /opt/academic-research

# 3) 复核与回滚
node tools/release.js status            # 只读状态（service/health/nginx/readmodel/cache/mem/disk）
node tools/release.js rollback          # 回到最近一次 /opt/academic-research-backup-*；或 --backup <dir>
```

**deploy 远端步骤（脚本内实现，逐步打印）**：
1. `sha256sum -c` 校验 `/opt/academic-research-deploy-new.tar.gz` 与本机 manifest 一致；
2. 若 `/opt/academic-research` 已存在：`systemctl stop academic-research-api`，`cp -a` 全量备份到 `/opt/academic-research-backup-<ts>`；
3. 解压：首次部署（远端无 `data/manifest.json`）时全量解压（含 `data/`、`logs/`）；已有生产数据且未指定 `--sync-data` 时**保留远端 `data/` 与 `logs/`**，只覆盖代码/部署文件；`--sync-data` 时解压包的 `data/` 后，从发布前备份恢复远端 `admin_audit.jsonl` 与 `aggregation_log.jsonl`（保留生产追加日志）。日常数据同步推荐用专门的 `node tools/release.js sync-data`（见 §9）；
4. `npm ci --omit=dev --audit=false --fund=false`（安装 `@duckdb/node-api` Linux 绑定与其余依赖，lock 文件锁定版本）；
5. `node tools/academic_data_ops.js check --json`（必须 `ok=true, errors=0`）；
6. `node tools/read_model.js build`（在**生产机**重建 DuckDB 模型——本地 `.cache/readmodel` 的 manifest 指纹含 inode/mtime，不可直接复用）与 `node tools/read_model.js verify`（必须 PASS、0 失败、0 回退）；
7. 安装 `/etc/systemd/system/academic-research-api.service` 与 `academic-research-admin.service`（来自 `deploy/`）；若 `/etc/academic-research/admin.env` 不存在则随机生成 `ACADEMIC_ADMIN_PASSWORD`（`crypto.randomBytes(24).toString("hex")`，shell `umask 077` 写入、权限 600，**不打印**；已存在则保留并确保 600）；`daemon-reload`、`enable`、`restart` 两个服务，`systemctl is-active` 必须均 active；
8. nginx：若配置缺少 `location /academic-api/` 或 `location /academic-admin/`，备份到 `nginx-dashboard.conf.bak-academic-<ts>` 后运行 `node deploy/nginx-add-academic.js` 幂等插入并 `nginx -t`（失败自动回滚配置）→ `systemctl reload nginx`；
9. 服务端冒烟 `node deploy/prod_smoke.js`：临时生成一次性 API Key（仅内存，不打印）→ 验证 health 200、无 Key 归档/指标 401、归档查询 200 且 `meta.read_model.engine=duckdb`、弱 ETag 与 304、流式导出（无 Content-Length、行数匹配 `X-Export-Rows`）、`/api/v1/metrics` 默认多 worker 聚合 `aggregate.workers=4` 且 `collection.complete=true`、`?local=1` 无 aggregate → 立即撤销该临时 Key；随后执行 `deploy/prod_python_smoke.js`（非阻塞信息项）验证 akshare/baostock 导入与各一个 bridge 只读 action；再执行 `deploy/prod_admin_smoke.js`（读取 admin.env 密码仅内存使用、不打印）：health 200、未登录 overview 401、首页 200 含 CSP/X-Frame-Options、正确密码登录 200 且 Set-Cookie 含 HttpOnly/SameSite=Strict/Secure/Path=/、带会话 GET overview/keys 200、无 CSRF 登出 403、带 CSRF 登出 200、登出后旧会话 401；
10. 打印 `local_health`/`public_health`（经 nginx 443 的 `/academic-api/api/v1/health` 应为 200）、`public_metrics_no_key`（应为 401）、`service=enabled/active`、`workers=4`、`release_backup=...`、`ACADEMIC_RELEASE_OK`。

**回滚**：`node tools/release.js rollback` 停止服务 → 当前目录改名 `/opt/academic-research-failed-<ts>` → `cp -a` 最近备份回 `/opt/academic-research` → 重启并检查 health（打印 `ROLLBACK_OK`）。首次部署前不存在旧版本，故首次发布失败时可直接停止并移除新单元/nginx location（保留备份与发布包用于排查）。

## 4. 发布后核验清单

- [ ] 远端包 sha256 = 本地 manifest sha256；
- [ ] `systemctl is-active academic-research-api` = active、`is-enabled` = enabled；`pgrep -P MainPID -f api/server.js` = 4；
- [ ] `curl http://127.0.0.1:8787/api/v1/health` = 200（`capabilities=127, version=0.4.0`）；
- [ ] `curl https://lifanjie.cn/academic-api/api/v1/health`（带 `--resolve` 在服务器本机测） = 200；`/api/v1/metrics` 无 Key = 401；
- [ ] `/opt/academic-research/data` 记录数与本地归档一致（9,907 条 / 127 文件 / 100 能力 / errors 0；`manifest_sha256` 对比）；
- [ ] `node tools/read_model.js status --json` → fresh=true、version=2、rows=9907；`verify` PASS（311 查询 / 0 失败 / 0 回退）；
- [ ] `deploy/prod_smoke.js` → `ok=true`（全部检查通过，临时 Key 已撤销）；
- [ ] `logs/api_keys.json` 权限 600、无明文；生产 `logs/` 里没有把 Key 写进日志（调用日志不含凭据）；
- [ ] 发布前后 `dashboard.service` / `zhidaapi-site.service` 仍 active；nginx 配置有备份 `nginx-dashboard.conf.bak-academic-<ts>`；
- [ ] 证据写入 `reports/evidence/deploy-<ts>.json`（release.js 输出）与 `reports/evidence/deploy-status-<ts>.json`。

## 5. 首次上线实况（2026-12-24，已执行并验证）

- **发布包**：`academic-research-0.4.0-a4b5dc2-20261224-173552.tar.gz`（commit `a4b5dc2`，2,374,496 字节，sha256 `6559781e6c64b6a134568005402315e5653ccc6103bf10cc77c214f4c70b6bd4`）；本地门禁 `npm test` 512/512、`api:docs:check`、`data:docs:check` 均 exit 0；scp 后远端 `sha256sum -c` OK。
- **首次部署（fresh install，无旧版本备份）**：全量解压 code + `data/` + `logs/`；`npm ci --omit=dev` 安装 4 个包（含 `@duckdb/node-api` Linux 绑定，4 s）。
- **生产归档校验**：`check` → `ok=true, errors=0, records=9907, capabilities=100, files=127, legacy=53, v2=9854`；生产 `data/manifest.json` sha256 = `65faa11ae767a7a32bb1555896f3c227b9899904ff217ee4abac0060c57354c3`，与本地完全一致（未重新下载，随发布包推送）。
- **生产读模型**：`readmodel-3aac61cf99abbb83-v2.duckdb`，version=2，9,907 行；`verify PASS checked=311 failures=0 fallbacks=0 duration_ms≈5995`。
- **服务与路由**：`academic-research-api.service` active/enabled，MainPID 230607，4 个 worker；nginx 配置备份 `/etc/nginx/conf.d/nginx-dashboard.conf.bak-academic-20261224-173553`，`location /academic-api/` 已添加并 `nginx -t` + reload；本机 health 200，公网 `https://lifanjie.cn/academic-api/api/v1/health` 200，无 Key 访问 `/api/v1/metrics` 401。
- **服务端冒烟（`deploy/prod_smoke.js`）**：`ok=true`，`failures=[]`；归档 `quote latest limit=5` → 200 / total=23 / returned=5 / `meta.read_model.engine=duckdb` / 弱 ETag `W/"e23909cb4a130dea8b2f2276"` / `cache-control=no-cache`；带 `If-None-Match` → 304 空体；导出 JSONL → `transfer-encoding=chunked`、`content-length=null`、`X-Export-Rows=23` 与正文 23 行一致；`/api/v1/metrics` 默认 → `aggregate.workers=4`、`workers.length=4`、`collection.complete=true`、`aggregate.http.requests_total=7`；`?local=1` 无 aggregate（pid 230616）。临时冒烟 Key 已撤销（生产 keys 文件 active=1/11）。
- **密钥与邻接服务**：生产 `logs/api_keys.json` 权限 600，明文 `key` 字段计数 0（只有哈希/前缀）；`dashboard.service`、`zhidaapi-site.service` 仍 active；`https://lifanjie.cn/` 302、`/zhidaapi/` 200（未受影响）。
- **证据文件**：`reports/evidence/deploy-20261224.json`（发布返回）、`reports/evidence/deploy-status-20261224.json`（status 只读复核）、`reports/evidence/deploy-prod-verify-20261224.txt`（数据哈希/权限/邻接服务/公网探测）、`reports/evidence/full-history-download-20261224.json`（本地全量下载 100 能力 / 9,907 行 / verify ok）。
- **后续发布注意**：后续执行 `node tools/release.js deploy` 默认**保留**生产 `data/` 与 `logs/`（只覆盖代码与 deploy 文件），若要再次把本地归档同步覆盖生产需显式 `--sync-data`（会先备份到 `/opt/academic-research-backup-<ts>`）；回滚用 `node tools/release.js rollback`（首次部署无备份，回滚前需先有备份）。

## 6. 注意与后续

- 发布包包含 `data/`（归档）与 `logs/api_keys.json`（仅哈希/前缀），因此 `releases/` 必须保持在 `.gitignore` 中、不得提交或公开；发布包与备份仅存放在本机/生产机受控目录。
- 数据同步：优先用 `node tools/release.js sync-data`（只推归档 manifest + 127 个能力 JSONL，带远端子集守卫、`/opt/academic-research-data-backup-<ts>` 备份、推送后 `check`/读模型 verify/双服务冒烟，且保留远端 `admin_audit.jsonl`/`aggregation_log.jsonl`；详见 §9.3）；`release.js deploy --sync-data` 会整包发布并用本地 `data/` 覆盖生产归档（发布前自动备份 `/opt/academic-research-backup-<ts>`，解压后恢复远端追加日志）。只读对比用 `node tools/release.js verify-data`。执行前确认生产没有比本地更新的归档记录（子集守卫会拦截并提示 `--force`）。
- 生产 Python 数据源运行时已安装（§7）；8766 管理后台已发布并挂在 `https://lifanjie.cn/academic-admin/`（§8），密码仅存生产机 root-only `/etc/academic-research/admin.env`。
- 发布脚本使用已信任的 SSH 主机密钥（不跳过 known_hosts 校验）；若主机密钥变化，先与用户确认，不绕过警告。

## 7. 生产 Python 数据源运行时（2026-12-24 安装并验证）

- **位置**：专用 venv `/opt/academic-research-venv`（位于项目目录之外，发布/回滚代码不覆盖它；磁盘占用约 320 MB）。
- **版本**：Python 3.13.3；`akshare==1.20.81`（与本地一致）；`baostock==0.9.3`（与本地一致）。pip 源为阿里云内网镜像（`mirrors.cloud.aliyuncs.com`）；依赖含 pandas 3.1.2 / numpy 2.5.5 / lxml 6.2.1 / requests 2.34.2 / beautifulsoup4 4.15.0 / curl_cffi 0.17.1 / mini-racer 0.14.1 等。
- **安装命令（等价）**：
  ```bash
  python3 -m venv /opt/academic-research-venv
  /opt/academic-research-venv/bin/python -m pip install --upgrade pip
  /opt/academic-research-venv/bin/python -m pip install akshare==1.20.81 baostock==0.9.3
  ```
- **服务接线**：`deploy/academic-research-api.service` 增加
  `Environment=AKSHARE_PYTHON=/opt/academic-research-venv/bin/python` 与
  `Environment=BAOSTOCK_PYTHON=/opt/academic-research-venv/bin/python`；通过 `node tools/release.js deploy` 重新发布后 `systemctl cat academic-research-api` 可见（也可临时 `systemctl edit` 但应保持 repo 模板为真相来源）。
- **验证证据**：
  - 安装日志 `reports/evidence/prod-python-install-20261224.txt`：`pip_exit=0`，`akshare 1.20.81` / `baostock_import ok`（Python 3.13.3），venv 320M。
  - Bridge 冒烟 `reports/evidence/prod-python-smoke-20261224.json`（`deploy/prod_python_smoke.js`）：`ok=true, failures=[]`；`akshare_bridge`（`hist_tx`，sh600519 2026-11-20..2026-12-19）`ok=true, rows=21`；`baostock_bridge`（`kline_history`，sh.600519 同日线前复权）`ok=true, rows=21`；版本探测 python 3.13.3、akshare 1.20.81、baostock 模块自报 `00.9.30`（pip 显示 0.9.3）。
  - 之后发布流程中 `deploy/prod_python_smoke.js` 作为非阻塞信息项执行；服务健康/归档/读模型/指标仍以 `deploy/prod_smoke.js` 为准。
- **服务接线生效（重新发布 commit `e94f135`）**：`node tools/release.js deploy` → 备份 `/opt/academic-research-backup-20261224-192904`（122M），保留远端 `data/` 与 `logs/`，读模型 `reused=true`，prod_smoke `ok=true`，python-smoke `ok=true`；发布后 `systemctl cat academic-research-api` 可见 `AKSHARE_PYTHON` 与 `BAOSTOCK_PYTHON` 两行（MainPID 253677，4 worker，active/enabled），`dashboard`、`zhidaapi-site` 仍 active；`release.js status` 显示 `python=3.13.3 akshare 1.20.81 baostock 00.9.30`、`python_env_in_unit=2`、health 200（本地与公网）、metrics 无 Key 401。证据 `reports/evidence/deploy-python-20261224.json`、`deploy-status-python-20261224.json`。
- **实时端点端到端实测（生产，临时 Key 用完即撤销，证据 `reports/evidence/prod-realtime-smoke-20261224.json`）**：
  - `GET /api/v1/realtime/quote?code=sh600519&limit=5` → HTTP 200、`ok=true`、`mode=realtime`、`source=akshare`、count=5；首行 `date=2026-12-24 open=1529.57 high=1538 low=1518 close=1526.75 volume=20362 amount=3107973200 turnover=0.16`；`meta.cache=miss, stale=false, ttl_ms=15000`；attempts=[akshare ok, 1224ms]。
  - `GET /api/v1/realtime/kline?code=sh600519&period=day&count=5` → HTTP 200、`ok=true`、`mode=realtime`、`source=akshare`、count=5；首行 `date=2026-12-18 open=1490 high=1522 low=1486.6 close=1516.44 volume=33470 amount=5044426000 turnover=0.27`；`meta.cache=miss, stale=false, ttl_ms=60000`；attempts=[akshare ok, 1210ms]。
  - 说明：实测时刻为 2026-12-24 19:30（Asia/Shanghai）；实时行情/日线来自开放许可上游 AKShare 快照（非交易所官方授权、可能延迟），仅供学术研究，不构成投资建议。
- **注意**：实时上游受 AKShare/BaoStock 自身限流、交易日与网络可达性影响（不重试不绕过；`akshare_bridge` 串行 + 限流冷却，`baostock` 串行 + 每日预算），冒烟只各调用 1 次；实时端点首次调用为上游延迟（AKShare 全市场快照可达十余秒），网关按 TTL/singleflight/SWR/stale 策略处理。

## 8. 生产 8766 管理后台发布（2026-12-24）

- **服务**：`academic-research-admin.service`（`deploy/academic-research-admin.service`），`node admin/server.js --host 127.0.0.1 --port 8766 --data-dir /opt/academic-research/data --keys-file /opt/academic-research/logs/api_keys.json --call-log /opt/academic-research/logs/api_calls.jsonl --cookie-secure`，`EnvironmentFile=/etc/academic-research/admin.env`，`Restart=always`，内存上限 512 MB。
- **密码**：首次发布在服务器上随机生成 `ACADEMIC_ADMIN_PASSWORD`（48 位十六进制）并写入 `/etc/academic-research/admin.env`（权限 600，root-only）；不写进 git、报告、日志或终端输出；已存在则后续发布保留。查看方式（请勿截图/转发）：`ssh root@47.116.72.228 'cat /etc/academic-research/admin.env'`。如需更换：修改该文件后 `systemctl restart academic-research-admin`。
- **Nginx 路由**：`location = /academic-admin { return 301 /academic-admin/; }` 与 `location /academic-admin/ { proxy_pass http://127.0.0.1:8766/; ... }`（幂等脚本 `deploy/nginx-add-academic.js` 添加；`nginx -t` + reload；配置备份 `nginx-dashboard.conf.bak-academic-<ts>`）。浏览器访问 `https://lifanjie.cn/academic-admin/`，静态资源相对引用 `admin.css`/`admin.js` 在子路径下正常；`admin.js` 通过 `document.currentScript.src` 推导 `API_BASE`（根路径部署为 `""`，子路径为 `/academic-admin`），所有 API 请求与静态 `/api/` 链接自动带前缀，后端收到的仍是去掉前缀的 `/api/*`。
- **安全**：密码强制；会话 Cookie `HttpOnly; SameSite=Strict; Secure; Path=/`（`--cookie-secure`）；POST/PATCH/PUT/DELETE 需要 `X-CSRF-Token`（CSRF 失败 403）；首页静态响应带 CSP（`default-src 'self'` 等）与 `X-Frame-Options: DENY`；无会员管理接口；服务只监听回环 `127.0.0.1:8766`，仅经 nginx HTTPS 暴露；管理后台与数据 API 共用 `logs/api_keys.json`，可在后台「接口文档」页生成/撤销 API Key。
- **发布后检查**：`public_admin_redirect` 301、`public_admin_html` 200、`public_admin_js` 200、`public_admin_api_no_cookie` 401、`admin_service=active`、`admin_enabled=enabled`、`nginx_admin_route>=1`、`admin_env_perm=600`；`deploy/prod_admin_smoke.js` 输出 `ok=true, failures=[]`；`dashboard.service`、`zhidaapi-site.service`、`academic-research-api.service` 均不受影响。
- **首次上线实况（2026-12-24 19:42，commit `b4a3e66`）**：
  - 发布包 `academic-research-0.4.0-b4a3e66-20261224-194203.tar.gz`（sha256 `f4a56ebc8d39b38312a0ed8cdfafca1ffc57690ae2400a32853e461f62ef040f`，2,384,434 字节）；发布前备份 `/opt/academic-research-backup-20261224-194203`（122M）；保留远端 `data/` 与 `logs/`，归档 `check` 9907 条 / errors 0，读模型 `reused=true`、verify PASS 311/0/0。
  - systemd：`academic-research-api.service` active/4 worker（MainPID 254318）；`academic-research-admin.service` active/enabled（MainPID 254363，回环 8766）；`/etc/academic-research/admin.env` 权限 **600**、首次发布随机生成并保留（未打印/未入库）；nginx 配置由 `nginx-add-academic.js` 仅新增 `academic-admin` 块，备份 `/etc/nginx/conf.d/nginx-dashboard.conf.bak-academic-20261224-194203`，`nginx -t` 通过后 reload。
  - 服务端冒烟 `deploy/prod_admin_smoke.js`：`ok=true, failures=[]`；health 200、未登录 overview 401、首页 200 含 CSP 与 `X-Frame-Options: DENY`、登录 200 且 Cookie 具备 HttpOnly/SameSite=Strict/Secure/Path=/ 并返回 CSRF、带会话 GET `/api/overview` 与 `/api/keys` 200、无 CSRF 登出 403、带 CSRF 登出 200、登出后旧会话 401。
  - 公网 HTTPS 端到端验证（`https://lifanjie.cn/academic-admin`，证据 `reports/evidence/prod-admin-public-smoke-20261224.json`）：`/academic-admin` → 301；`/academic-admin/` → 200（17,645 字节，含 `admin.js`/`admin.css` 相对引用）；`/academic-admin/admin.js` → 200（58,131 字节，含 `API_BASE` 推导逻辑）；`/academic-admin/api/overview` 无 Cookie → 401；经公网登录（POST `/academic-admin/api/login`）→ 200 + CSRF + Secure/HttpOnly Cookie；带 Cookie GET `/academic-admin/api/overview`、`/academic-admin/api/keys` 均 200；登出 200 后旧 Cookie 访问 401 → `ok=true`。
  - 发布后复核：`admin_service=active admin_enabled=enabled`、`admin_health=200`、`nginx_admin_route=1`、`public_admin_html=200`、`public_admin_api_no_cookie=401`、`admin_env_perm=600`；`academic-research-api`、`academic-research-admin`、`dashboard`、`zhidaapi-site` 四服务均 active。证据 `reports/evidence/deploy-admin-20261224.json`、`deploy-status-admin-20261224.json`、`round6-admin-deploy-20261224.json`。

## 9. 数据核对、推送与运行检查（2026-12-24 复核）

### 9.1 全量历史数据核对
- 命令：`node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json`（或 `npm run history:verify-full`）。
- 结果：`ok=true, errors=[]`；镜像 `latest=false`、100 文件 / 9,907 行 / verifyMirror ok；归档 100 个有记录能力 / 9,907 条；catalog 127 能力中 27 个无归档记录（未下载/不要求镜像文件，不是缺失）；missing=0、row_mismatch=0、non_full_snapshot_files=0；归档 manifest sha256 `65faa11a…54c3`，镜像 `generated_at=2026-12-24T09:28:55.555Z` 与归档同步。证据 `reports/evidence/r7-history-full-verify-20261224.json`、`full-history-download-20261224.json`。

### 9.2 生产 DuckDB 检查
- 依赖：`package.json` / `package-lock.json` 固定 `@duckdb/node-api@2.0.1-r.2`；生产 `npm ls @duckdb/node-api --depth=0` → `@duckdb/node-api@2.0.1-r.2`，`node_modules/@duckdb` 约 **95 MB**，原生绑定加载成功（`DuckDBInstance` 为 function / `native-ok`），`node_modules/@duckdb/node-api/package.json` 可读。`node tools/release.js status` 现在输出 `duckdb=<version> native-ok`。
- 读模型：`node tools/read_model.js status --json` → `fresh=true, version=2, rows=9907, engine_available=true`，文件 `readmodel-3aac61cf99abbb83-v2.duckdb`；`node tools/read_model.js verify` → `verify PASS checked=311 failures=0 fallbacks=0`（约 6.5 s）；生产 `data/manifest.json` sha256 = 本地 `65faa11a…54c3`，归档 130 文件。
- 证据：`reports/evidence/r7-prod-probe-20261224.txt`、`reports/evidence/r7-status-after-sync.txt`。

### 9.3 数据推送（`sync-data` 专用流程）
- 新命令：`node tools/release.js sync-data [--force]`（`npm run release:sync-data`）。只打包本地 `data/manifest.json` + 各能力 JSONL（127 个归档文件，不含 `admin_audit.jsonl` / `aggregation_log.jsonl`）→ scp + 远端 sha256 校验 → 远端校验暂存 manifest sha → **子集守卫**（远端每个能力记录数不得超过本地；否则中止；`--force` 可覆盖前先人工 review）→ `cp -a` 备份远端 `data/` 到 `/opt/academic-research-data-backup-<ts>` → 停 API/管理后台 → 仅覆盖归档文件（远端追加日志原地保留）→ `academic_data_ops.js check` → `read_model build` + `verify` → 启动 API/管理后台 → `prod_smoke.js` 与 `prod_admin_smoke.js` → 打印 `ACADEMIC_DATASYNC_OK`。
- 只读核对：`node tools/release.js verify-data [--json]`（`npm run release:verify-data`）对比本地与生产 `manifest.json` sha256 + 127 个归档文件逐文件 sha256，并报告远端 `admin_audit.jsonl` / `aggregation_log.jsonl` 大小。
- 本次实推（2026-12-24 20:00）：`data-sync-20261224-200024.tar.gz`（sha256 `675f5e103cc01075c25077781217ae82783501f4b4842401718667f0a6d92b66`），127 个归档文件；远端守卫 `ok=true, remote_records=9907, local_records=9907, issues=[]`；备份 `/opt/academic-research-data-backup-20261224-200024`（6.1M）；生产 `data/manifest.json` sha256 仍为 `65faa11a…54c3`；`check` → `{check:true, errors:0, records:9907, capabilities:100, files:127, legacy:53, v2:9854}`；读模型 `reused=true`（文件内容哈希未变）且 `verify PASS checked=311 failures=0 fallbacks=0`；`api_smoke_ok=true`、`admin_smoke_ok=true`。证据 `reports/evidence/r7-sync-data.json`。
- 推送后核对：`verify-data` → `ok=true`；本地/远端 manifest sha256 均为 `65faa11a…54c3`；127 文件 `missing_on_remote=0, content_mismatch=0, extra_on_remote=0`；**追加日志未被覆盖**：`admin_audit.jsonl` 24,707 → 24,946 字节（admin 冒烟新增登录审计），`aggregation_log.jsonl` 保持 103,823 字节；证据 `reports/evidence/r7-verify-data-before.json`、`r7-verify-data-after.json`。
- 注意：`release.js deploy --sync-data` 仍可用于整包发布并同步数据；现在解压后会从发布前备份恢复远端 `admin_audit.jsonl` / `aggregation_log.jsonl`。只更新归档时优先用 `sync-data`（带子集守卫、`data/` 专属备份与推送后校验）。

### 9.4 8787 / 8766 服务可用性（同步后复核）
- 8787（`academic-research-api.service`）：active/enabled，MainPID 255111，4 worker，仅监听 `127.0.0.1:8787`；本机 health 200、公网 `https://lifanjie.cn/academic-api/api/v1/health` 200、无 Key `/api/v1/metrics` 401；`prod_smoke.js` 含 DuckDB 读模型、ETag/304、流式导出、4-worker 指标聚合全部 `ok=true`。
- 8766（`academic-research-admin.service`）：active/enabled，仅监听 `127.0.0.1:8766`；本机 `/api/health` 200、公网 `/academic-admin/` 200、`/academic-admin/admin.js` 200、无 Cookie `/academic-admin/api/overview` 401；`prod_admin_smoke.js` `ok=true, failures=[]`；公网 HTTPS 登录流程（`reports/evidence/r7-admin-public-smoke.json`）`ok=true`：HTML/JS 200、未登录 401、登录 200（Secure+HttpOnly Cookie + CSRF）、带会话 overview/keys 200、登出 200、旧 Cookie 401。
- 邻接服务：`dashboard.service`、`zhidaapi-site.service` 仍 active；`/etc/academic-research/admin.env` 权限 600；`logs/api_keys.json` 权限 600、无明文。

## 10. 说明措辞清理（2026-12-24）

- 需求：清理所有数据/说明中的“仅限本人非商业学术研究、不公开不再分发”等自我限制表述。
- 清理范围（本地已改并随发布包部署）：
  - `src/`：27 个 Provider 文件的 `DISCLAIMER` 与文件头注释、`src/catalog.js` 中 `fundFlowMinute`/`fundFlowBatch`/`fxSpot`/`usSpot` 描述、`src/history_mirror.js` 注释与镜像 note；保留“仅为学术研究数据整理，不构成投资建议”及必需署名/来源要求。
  - `config/data_sources.json`：31 个数据源的 `license_scope` 与相关 `notes` 移除项目自我限制措辞，保留上游条件（署名、限流、非商业等）。
  - `api/openapi.js`、`mcp/server.js`：服务说明中 AKShare 限制性描述改为指向 `licenses/akshare/LICENSE.md` 的许可提示。
  - `tools/download_full_history.js`：镜像 summary 免责声明改为“仅用于学术研究数据整理，不构成投资建议”。
  - `docs/`：清理 46 个现行文档中的自我限制表述；历史外联/申请草稿与 `reports/` 证据不改写。
  - `licenses/`：30 个许可/确认记录文件中项目自我限制段落已清理（第三方许可原文摘录、署名、访问限制与用户接入确认保留；`licenses/README.md` 增加 2026-12-24 修订说明）。
  - 生成文档：`npm run api:docs` 与 `npm run data:docs` 重新生成 `docs/api/openapi.json`、`docs/api/capabilities.md`、`docs/data-dictionary.md/json`。
- 归档数据：`data/` 下 130 个文件（127 个能力 JSONL + manifest + 聚合日志 + 管理审计）扫描无目标措辞，**未改动任何归档记录/未手改 manifest**；`check` 仍 9,907 条 / errors 0。
- 有意保留（不属于项目自我限制措辞，或属于审计/法定记录）：
  - 第三方许可原文与强制条款：AKShare 官方“数据仅用于学术研究，不可做任何商业用途”、SNB 非商业目的与不得商业使用、Tushare 个人非商业条款、SSE/SZSE 非商业目的法律声明等；相关署名/不得暗示认可要求继续保留。
  - 历史记录/外联草稿：`docs/authorization-request-templates-20261221.md`、`docs/baostock-permission-request.md`、`docs/data-source-authorization-outreach-20261221.md`、`docs/pending-sources-activation-checklist.md`、`docs/fx-source-research.md`、`reports/`、`.workbuddy/` 记忆文件、`.cache/history-mirror` 旧派生镜像；`AGENTS.md` §0 安全红线（open-licensed 数据仍受原许可约束，不得公开或再分发）继续保留。
- 派生缓存：本地清除 `.cache/provider` / `.cache/realtime` 中含旧措辞的 26 个缓存文件，并重新生成 `.cache/history-full`（100 文件 / 9,907 行，逐能力完整，`mirror_manifest_sha256=a6eb4c87220fa9494f6dc7e8ce73ec782fd2e509ed9518c93c74ab2c6b6bef5c`）；生产部署后同样清理生产派生缓存并验证实时/归档 API 不再输出旧措辞。
- 回归：`npm test` 512/512 通过；`api:docs:check`、`data:docs:check` 通过；`academic_data_ops.js check` ok=true / errors=0 / 9,907 条。
- **生产发布结果（2026-12-24 21:48，commit `c458b43`）**：发布包 `academic-research-0.4.0-c458b43-20261224-214856.tar.gz`（sha256 `0dff262af0bd9e3f86dda573006abd0027c0e5ac0dbfa545fb624f01a2c592a7`），备份 `/opt/academic-research-backup-20261224-214857`；保留远端 `data/` 与 `logs/`；`check` 9907 条 / errors 0；读模型 `reused=true` 且 verify PASS 311/0/0；`prod_smoke`、`prod_admin_smoke`、`python-smoke` 均 `ok=true`；两个服务 active（API MainPID 268853，admin MainPID 268894，4 worker；health 200）。
- **生产清理与运行时验证**：远端清除 `.cache/provider`/`.cache/realtime` 中含旧措辞的 **66** 个派生缓存文件；扫描生产 `data/` 130 个文件目标措辞 **0** 命中；生成文档 `docs/api/openapi.json`、`docs/api/capabilities.md`、`docs/data-dictionary.*`、`config/data_sources.json`、代码目标措辞 **0** 命中（仅 `licenses/akshare/LICENSE.md` 保留 AKShare 官方许可原文引用）。临时 Key 实测生产 API（用后撤销）：`/api/v1/realtime/quote?code=sh600519&limit=5` → 200、source=akshare、`meta.disclaimer="AKShare 数据来源；仅为学术研究数据整理，不构成投资建议。许可与数据声明：licenses/akshare/LICENSE.md"`；该响应与 `/api/v1/catalog`、`/api/v1/openapi.json`、`/api/v1/archive/quote` 全文扫描目标措辞均 **0** 命中（`r8-runtime-check.json` `ok=true`）。证据：`reports/evidence/r8-deploy.json`、`r8-remote-clean-scan.txt`、`r8-runtime-check.json`、`r8-status-after-deploy.txt`。

## 11. 合规品牌化：对外统一为 academic-research（2026-12-24）

- 用户选择合规方案：对外服务名与说明文案统一为 `academic-research`；保留记录级 `source`、`authorization`、`authorization_ref`、`data_status` 与许可要求的 `attribution`/`disclaimer` 字段（上游名称仅作为必要的来源/归属/许可元数据出现）。
- 代码与元数据变更（commit `3b9f4e5`）：
  - `package.json` / `package-lock.json`：包名 `academic-research-data` → `academic-research`。
  - `api/server.js`：健康检查 `service` 改为 `academic-research`；`WWW-Authenticate` realm 改为 `academic-research`；CLI 帮助与启动日志品牌统一，帮助中的多上游清单改为通用文案。
  - `api/openapi.js`：`info.title="academic-research"`、`summary="academic-research 只读数据访问 API（HTTP REST + MCP）"`，`description` 改为不逐个列举上游的通用说明（数据可能包含合成样例/开放许可来源；来源、归属与许可见记录字段）；重新生成 `docs/api/openapi.json`、`docs/api/capabilities.md`。
  - `mcp/server.js`：`serverInfo.name="academic-research"`；`instructions` 以 `academic-research 只读数据工具` 开头，移除上游清单，改为指向记录级 `source` / `authorization_ref` / `attribution` 与 `disclaimer`。
  - `src/data_access.js`：所有响应 `disclaimer` 以 `academic-research 数据：…` 开头，保留“仅为学术研究数据整理，不构成投资建议”及记录字段指引。
  - 管理后台：`admin/server.js` `/api/health` service 改为 `academic-research`；`admin/static/index.html` 标题、登录/顶栏品牌改为 `academic-research`，banner 用通用文案（去掉 AKShare 示例）；`admin/static/admin.js` MCP 配置示例键改为 `academic-research`。
  - 对外 API 文档：`docs/api/README.md`、`http-api.md`、`mcp.md`、`external-integration.md`、`admin-access-keys.md` 的首段与示例改为 `academic-research` 品牌与通用数据状态说明；测试断言同步更新（`test/admin.test.js`、`http_api.test.js`、`mcp.test.js`、`ops.test.js`）。
- 保留不变：归档记录字段、`licenses/`、`config/data_sources.json` 的来源/许可元数据、`/api/v1/sources` 来源清单、各 Provider `DISCLAIMER`（含必需署名/许可条款）、`src/catalog.js` 描述及记录级 `attribution`。
- 验证：`npm test` **512/512 pass**；`api:docs:check`、`data:docs:check` 通过；`academic_data_ops.js check` ok=true / errors=0 / 9,907 条；发布包 `academic-research-0.4.0-3b9f4e5-20261224-224802.tar.gz`（sha256 `8d035718f99840969533817b208edb443fec6e409677637c0906f6b30af93362`），备份 `/opt/academic-research-backup-20261224-224803`；`prod_smoke`、`prod_admin_smoke`、`python-smoke` 均 `ok=true`；服务 active（API/admin），本机与公网 health 200。
- 生产运行时核对（`reports/evidence/r9-branding-verify.json`，`ok=true`）：`/api/v1/health` service=`academic-research`；`/api/v1/status` project.name=`academic-research` 且 disclaimer 以 `academic-research 数据：` 开头；OpenAPI `info.title=academic-research`、summary 含 academic-research、info 无上游清单；MCP initialize `serverInfo.name=academic-research`、instructions 以 `academic-research` 开头且无上游清单；后台 `/` 标题/品牌为 `academic-research`、`/api/health` service=`academic-research`；记录级字段保留：`quote` 归档返回 `source=akshare_sina, authorization=open-licensed, authorization_ref=licenses/akshare/LICENSE.md, data_status=open-licensed`，`macro` 归档返回 `source=bcb, attribution="Banco Central do Brasil (BCB), SGS", authorization_ref=licenses/bcb/LICENSE.md`，实时 `quote` 返回 `source=akshare` 且 `meta.disclaimer="AKShare 数据来源；仅为学术研究数据整理，不构成投资建议。许可与数据声明：licenses/akshare/LICENSE.md"`。

## 12. 接口返回隐藏上游 Provider 声明（2026-12-24）

- 需求：接口返回信息隐藏类似 `AKShare 数据来源；仅为学术研究数据整理，不构成投资建议。许可与数据声明：licenses/akshare/LICENSE.md` 的上游 Provider 专属声明。
- 实现（commit `65b86ec`，`src/realtime_gateway.js`）：
  - 引入 `data_access.js` 的通用 `DISCLAIMER`；`REALTIME_DISCLAIMER` 改为同一通用声明（`academic-research 数据：仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization/authorization_ref 为准。`）。
  - 实时响应新的 envelope、内存/共享缓存命中（`_freshResponse`）、stale 降级、SWR 旧值、coalesced 合并返回 **统一覆盖 `meta.disclaimer` 为通用声明**，不再透传上游 `res.meta.disclaimer`；旧缓存即使仍含旧文案，输出也会被覆盖为通用声明。
  - Provider 内部 `DISCLAIMER`、归档记录行内 `attribution`、`source`/`authorization_ref` 与 `licenses/` 许可文件保持不变（许可归属/合规证据仍保留）；合成样例 provider 的 `data_status=sample` 与合成样例免责声明保持不变。
  - 测试更新 `test/realtime_export_api.test.js`：断言外部 API 的实时响应（miss 与 cache hit）返回通用 `DISCLAIMER`，不透传上游测试声明。
- 验证：`npm test` **512/512 pass**；`api:docs:check`、`data:docs:check` 通过；发布 `academic-research-0.4.0-65b86ec-20261224-231923.tar.gz`（sha256 `97e22515275916e93b8fc1e22a395e238e0f6e6c01516725f07fb928405b9c5d`），备份 `/opt/academic-research-backup-20261224-231924`；`prod_smoke` / `prod_admin_smoke` / `python-smoke` 均 `ok=true`；API/管理后台 active。
- 生产运行时核对（`reports/evidence/r10-disclaimer-verify.json`，`ok=true`）：
  - `GET /api/v1/realtime/quote?code=sh600519&limit=2` 首次（cache=miss）与第二次（cache=hit）`meta.disclaimer` 均为通用 `academic-research` 声明，`has_upstream_declaration=false`（无 AKShare/World Bank/BIS 等上游声明或 `licenses/akshare/LICENSE.md` 路径）。
  - MCP `fetch_realtime_data(quote)`：返回内容包含通用声明，无上游声明、无 `licenses/akshare/LICENSE.md`。
  - `GET /api/v1/archive/quote?latest=true&limit=1`：`meta.disclaimer` 为通用声明；记录级 `source=akshare_sina`、`authorization_ref=licenses/akshare/LICENSE.md` 保留。

## 13. Agent 自身优化（2026-12-25，本地改动，未发布生产）

- 方案与验收：`docs/agent-optimization-plan-20261225.md`；结果与证据：`docs/agent-optimization-20261225.md`。
- 运行时手册 `AGENTS.md` 从 204,700 B 重写为约 16.8 KB（preset 上限 65,536 B，旧版加载会截断），旧版完整原件保存在 `docs/history/AGENTS-20261224-full.md`；新手册覆盖开工流程、红线、常用命令、生产发布与汇报格式。
- `tools/academic_data_ops.js` 的文本 `status` / `check` 默认折叠 append-only 重复快照告警，保留总数、分类计数与样例；`--all-warnings` 保留逐条输出，`--json` 结构不变。`status` 输出由 308,533 B 降至约 16.2 KB，`check` 由 282,137 B 降至约 0.7 KB。
- `.dsh/skills/academic-data-focus/SKILL.md`、`agents/data-focus/cordis.patch.yml` 的 persona、`agents/data-focus/README.md` 已对齐 2026-12-25 实测基线；bundle 版本 `1.3.0`。工作区已有的 `plan-mode` 组保留。
- 不涉及数据归档、API/MCP/admin 行为或生产部署；发布本轮改动仍需另行 `git commit` 后执行 `node tools/release.js deploy`。
- **2026-12-25 13:27 已上线（用户明确指令）**：提交 `d126ee3`；`node tools/release.js deploy` exit 0；发布包 `academic-research-0.4.0-d126ee3-20261225-132741.tar.gz`（sha256 `88e45dd77e03c632a1f5a812b3fbcc5ff12fd7fde7018d8ee8c51c7af8b2cceb`，2,420,816 字节），备份 `/opt/academic-research-backup-20261225-132741`（138M），保留远端 `data/` 与 `logs/`；归档 check 9,907 条 / errors 0；读模型 reused + verify PASS 311/0/0；API（4 worker）与 8766 后台 active/enabled；`prod_smoke`、`prod_python_smoke`、`prod_admin_smoke` 均 `ok=true`；公网 health 200 / 无 Key metrics 401 / 后台 HTML 200。发布后 `release.js status --json` 与 `verify-data --json` 均 exit 0 / ok=true（manifest sha256 本地=生产 `65faa11a…54c3`，127 文件无差异；append-only 审计日志保留）。证据：`reports/evidence/deploy-20261225-132741.json`、`deploy-status-20261225-132741.json`、`verify-data-20261225-132741.json`。仍未 `git push`。

## 14. AKShare 东财出口池接入（2026-12-26）

- 方案：`docs/akshare-egress-pool-plan-20261226.md`；验收报告：`docs/akshare-egress-pool-20261226-report.md`；设计/合规说明：`docs/data-sources-akshare.md §15`。
- 代码：新增 `src/akshare_egress.js`、`scripts/akshare_egress.py`；修改 `src/akshare_bridge.js`、`scripts/akshare_bridge.py`、`deploy/academic-research-api.service`（增加 `EnvironmentFile=-/etc/academic-research/egress.env`）；新增离线 fake-pool harness 与 bridge 测试。提交 **`19af917`**。
- 本地门禁：`npm test` **592/592 pass**（原 585 + 7）；`api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check` exit 0；`academic_data_ops.js check --json` exit 0（155 文件 / 32,659 条 / 错误 0）；Egress Pool 侧 `pytest` 49 passed。
- 发布：`node tools/release.js deploy` exit 0；bundle `academic-research-0.4.0-19af917-20261226-161245.tar.gz`，sha256 `61c11ef209901040676481dc8dbc4ceaa11a20bb8d5d2242f165370c765a5e74`，3,154,807 bytes；备份 `/opt/academic-research-backup-20261226-161246`；保留远端 `data/`/`logs/`；归档 check 9,907 条 / errors 0；读模型 reused + verify PASS 311/0/0；`ACADEMIC_RELEASE_OK`；API 4 worker、admin、nginx 冒烟均通过，bundle 内新增文件存在于 `/opt/academic-research`。
- 生产验证：API health 200；`systemctl cat academic-research-api` 含可选 egress env file；进程环境中 `AKSHARE_EGRESS` 为空；生产 venv 运行 `node --test test/akshare_egress.test.js test/akshare_bridge.test.js` **15 passed / 0 failed**（包含离线 fake pool + 真实 AkShare 1.20.81 兼容 harness）。
- **2026-12-26 16:50 已激活**：用户提供青果凭据后，`/etc/egress-pool/qingguo.env`（600 root）与本地 `.secrets/qingguo.env` 已配置；先识别并修复真实“固定时长动态 + 隧道转发” list shape（egress-pool commit `9050e4e`，archive sha256 `672b70a8fe52318fbd344f75b4fce194e6ad9fc02a0be2ea4b36d6fd4c81f82f`，pytest 51 passed），Egress summary 现为 `total_nodes=1, available_now=1, by_provider={"qingguo":1}`、timer active/enabled、Worker `ok_nodes=1`。写入 `/etc/academic-research/egress.env`（600 root，`AKSHARE_EGRESS_ENABLED=1`，JSON lease 用 systemd 单引号包裹）并重启 API 后 4 worker、health 200；真实 bridge 调用 `fund_flow_minute sh600519` ok 240 行、`fund_flow_batch sh600519,sz000001` ok 2 行，均经 Egress Pool，`akshare_rate_limit.json` mtime 未更新。该套餐是隧道入口且无 deadline；详见验收报告与 `docs/data-sources-akshare.md §15`。
