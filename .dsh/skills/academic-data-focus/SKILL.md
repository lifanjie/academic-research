---
name: academic-data-focus
description: 在数据聚焦项目（D:\academic-research，学术研究数据存储与多源聚合）中执行取数、聚合、归档核验、后台维护、开放许可数据源接入与阿里云发布时加载。适用于查看数据状态、排查归档不一致、跑合成样例聚合、检查合规门禁、修改 agent 自身文档与生成状态报告。
---

# 数据聚焦 · 操作手册（2026-12-25 核验版）

> 本文件是 skill `academic-data-focus` 的操作手册；工作区 `AGENTS.md` 是每次会话自动加载的运行时核心手册。
> 运行状态一律以当次命令输出为准。下表是 2026-12-25 的核验基线，仅用于发现漂移，不替代体检。
> 事故教训：2026-12-19 曾因无边界全局替换损坏文档（`reports/round125-doc-corruption-incident-20261219.md`）。修改统计数字只按精确行或用脚本从 JSON 生成，不做全局数字替换。

## 0. 开工流程（先立方案，再执行）

1. 读 `AGENTS.md`，加载本 skill；需要 DSH preset / plan-mode 事实时读 DSH 安装自带文档，不凭记忆。
2. 只读体检：
   ```powershell
   node tools/academic_data_ops.js status
   node tools/academic_data_ops.js check
   ```
   默认文本已将 `append-only` 重复快照告警折叠为分类计数，保留总数与样例；不要用大体积 `--json` 直接刷屏。需要机器字段时用 `--json` 并只提取摘要；需要逐条告警时加 `--all-warnings`。
   记下：`ok`、记录总数、v2/legacy、重复快照数、错误/告警、数据源 enabled/excluded/pending。
3. **先立最小可验收方案**：多步、跨文件或会改变行为的任务，先把目标、非目标、改动文件、验收判据、验证命令、回滚方式写入 `docs/` 计划或当轮报告，再执行；简单只读查询可省略。若当前会话为要求批准的 plan mode，按其规则提交方案并等待批准。
4. 读相关源码、测试与文档；一次只做最小可验收一步。保留工作区中其他 agent/用户未提交改动（如 preset 的 `plan-mode`）。
5. 数据写入只经 `node tools/academic_data_ops.js aggregate ...` 或 `Aggregator` / `LocalArchive` / 受控代码或后台接口；试验优先 `--data-dir "$env:TEMP\academic-focus-trial"`。
6. 改代码、配置、provider 或 agent 文档后必须跑：
   ```powershell
   npm test
   npm run api:docs:check
   npm run data:docs:check
   npm run docs:coverage:check
   npm run docs:candidates:check
   node tools/academic_data_ops.js check --json
   ```
   改 `src/catalog.js` / `config` 后先 `npm run api:docs` 与 `npm run data:docs` 重新生成；改 `config/ashareapi-coverage.json` 或来源/策略配置后运行 `npm run docs:coverage`；改 `admin/` 服务端后重启对应后台进程（不打印/落盘密码）。不得删断言、跳测试或放宽校验换绿灯。
7. 产出可核验证据并按本文件 §6 汇报。

## 1. 当前事实与基线（2026-12-25 实测）

| 项 | 命令 / 来源 | 基线 |
|---|---|---|
| 能力契约 | `catalog --json` / `src/catalog.js` | 130 个能力；记录结构 v2 |
| 归档 | `check --json` | 123 个能力有记录 / 152 文件 / 31,195 条；v2 31,142、legacy 53；`errors=0`；重复快照告警 2,737（非错误）；synthetic 契约 130/130 |
| 数据源 | `sources --json` | 登记 44：enabled 36 / excluded 8 / pending_authorization 0 / blocked 0（外部源 43） |
| 测试 | `npm test` | 542 通过 / 0 失败 / 0 跳过（约 6.0 s） |
| 文档门禁 | `npm run api:docs:check`、`npm run data:docs:check`、`npm run docs:coverage:check`、`npm run docs:candidates:check` | exit 0，生成文档/覆盖台账/候选文档与代码一致 |
| 体检文本 | `status` / `check` | 约 16.2 KB；约 0.7 KB（`--all-warnings` 仍可展开全部 2,722 条 WARN） |
| 运行手册 | `AGENTS.md` | ≤ 65,536 B（preset `agent-instructions.maxBytes`）；旧版原件在 `docs/history/AGENTS-20261224-full.md` |
| 生产 | `docs/aliyun-production-release.md` | API `127.0.0.1:8787`（4 worker、`--require-key`）；后台 `127.0.0.1:8766`（`--cookie-secure`）；nginx `/academic-api/` 与 `/academic-admin/`；DuckDB 读模型需生产机 build+verify |

- 数据契约唯一来源：`src/catalog.js`；质量校验：`src/integrity.js`；归档：`src/archive.js`（fail-closed）；共享只读访问：`src/data_access.js`。
- 已启用来源包括 synthetic、AKShare 主源及同许可备用通道、BaoStock、easyquotation 与多个开放许可宏观/市场源（World Bank、BIS、ECB、Eurostat、OECD、BoE、Treasury、BoC、RBA、SNB、BOJ、Fed、Norges、StatCan、IMF、Bundesbank、BCB 等）；**准确名单与状态用 `sources --json`、`config/data_sources.json` 与 `docs/source-coverage.md`，不要从旧文档抄**。
- Tushare 与原待授权 7 源已由用户排除（`excluded=true`、`enabled=false`、`authorization=null`）；不再申请、不抓取、不重新启用。任何新源都须先有许可原文与用户确认范围。

## 2. 合规与数据红线（违反即事故）

- 只接受 `synthetic` 或 `open-licensed`；`open-licensed` 必须有指向项目内许可文件的 `authorizationRef`。不得抓取未授权源、绕过验证码/登录/限流/访问控制，不宣称交易所或 L2 官方授权；上游限流/冷却按原策略失败/降级，不重试绕过。
- 合成样例保持 `data_status="sample"` 与免责声明，不描述成真实行情/财报/新闻。
- **不手改** `data/` 下 JSONL、`manifest.json`、`aggregation_log.jsonl`、`admin_audit.jsonl`；也不要手改日志。发现损坏/缺失/计数不一致先保留证据并报告，不伪造数字、不静默删记录。`LocalArchive` 对损坏 manifest fail-closed。
- 结构 v2 新记录保留 `schema_version / batch_id / params / authorization_ref`；历史缺省为 legacy，不算损坏。`open-licensed` 必须有 `authorization_ref`，`synthetic` 为 `null`。同 `source+key` 重复追加是快照；多源冲突经 `conflicts` 显式暴露，不静默覆盖。
- 不提供投资建议、不荐股、不承诺收益；数据输出附「仅为学术研究数据整理，不构成投资建议」。
- 后台保留密码强制、HttpOnly Cookie、CSRF、CSP，无会员管理；不写死/泄露密码，不改监听为非回环。密码只从环境变量/`--password`/生产 `/etc/academic-research/admin.env`（root 600）读取，不打印、不入库。
- 数据访问 API/MCP 只读且只绑回环（默认 `127.0.0.1:8787`）；统一 API Key 只存哈希/前缀，不写入文件/报告/终端回显；不增加写入/聚合/删除工具；归档查询默认 `latest=true`，`latest=false` 返回全部快照；实时网关只使用 open-licensed provider、不写归档。
- 不执行 `git push`、不重置/清理用户工作区、不删除用户数据，除非用户明确要求并确认范围；不在未确认前对外发布内容、接口或数据。
- 密钥类文件（`密码.txt`、`.env*`、`logs/api_keys.json` 等）不读取/打印/提交；`data/`、`logs/`、`releases/`、`.cache/`、`reports/` 不入 git。

## 3. 常用命令

```powershell
# 只读体检 / 契约 / 来源
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check
node tools/academic_data_ops.js check --json
node tools/academic_data_ops.js status --all-warnings
node tools/academic_data_ops.js catalog --json
node tools/academic_data_ops.js sources --json

# 只读容灾 / 交叉校验 / 巡检（healthcheck 会联网，按需）
node tools/academic_data_ops.js fetch quote --params '{"code":"sh600519","limit":5}' --json
node tools/academic_data_ops.js crosscheck aShareSpot --sources akshare,easyquotation --json
node tools/academic_data_ops.js healthcheck

# 聚合（写入；试验必须临时目录）
node tools/academic_data_ops.js aggregate quote --source akshare --params '{"code":"sh600519","limit":5}' --data-dir "$env:TEMP\academic-focus-trial"
node tools/academic_data_ops.js aggregate quote --failover

# 测试 / 文档门禁
npm test
npm run api:docs:check
npm run data:docs:check
node tools/academic_data_ops.js check --json

# 只读访问 / 后台（临时进程验证后停止）
npm run api
npm run mcp
npm run api:docs
$env:ACADEMIC_ADMIN_PASSWORD = "<临时强密码>"
node admin/server.js --host 127.0.0.1 --port 8766

# 生产发布 / 数据核对（仅在用户明确要求并提交干净 HEAD 后）
node tools/release.js deploy
node tools/release.js status
node tools/release.js rollback
node tools/release.js verify-data
node tools/release.js sync-data

# 全量历史 / 读模型
node tools/download_full_history.js --out .cache/history-full --latest false --json
node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json
node tools/read_model.js verify

# 个人量化本地湖（data-lake/；详见 docs/quant-lake.md）
node tools/quant_sync.js plan --datasets trade_calendar,instruments --from archive --json
node tools/quant_verify.js --lake-dir data-lake --json
node tools/quant_build.js --lake-dir data-lake --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT COUNT(*) AS n FROM trade_calendar" --json
```

- `aggregate` 不传 `--source` 会用该能力全部已启用 provider（含 synthetic）并追加；`--source` 限定单源；`--failover` 按 `config/source_policy.json` 的 `order` 自动切换并记录 `attempts/fallback_used`；`aggregate all --params` 或 `--failover --params` 返回 `INVALID_PARAM`。
- `healthcheck` 检查策略中列出的多源能力并调用外部源；只有全部多源一致且无部分失败才 exit 0；日常不必默认跑。
- PowerShell 中不要用 `>` 直接重定向中文 JSON（可能写 UTF-16）；用 `Out-File -Encoding utf8` 或临时 Node 脚本写文件。读文件/搜索用 read/grep/glob 工具，不用 shell 的 `cat/sed/grep/find`。

## 4. 生产发布、后台与数据同步

- 环境：`root@47.116.72.228:/opt/academic-research`（阿里云 ECS，Alibaba Cloud Linux 3，Node v22.13.1）。`academic-research-api.service`（回环 8787，4 worker，`--require-key`，`--rate-limit-per-minute 60000`）；`academic-research-admin.service`（回环 8766，`--cookie-secure`，`/etc/academic-research/admin.env` root 600）；nginx `https://lifanjie.cn/academic-api/` 与 `https://lifanjie.cn/academic-admin/`。同机 `dashboard.service`(8008)、`zhidaapi-site.service`(8765) 不得受影响。
- 发布步骤：先 `git commit`（干净 HEAD）→ `node tools/release.js deploy`（本地门禁 → 构建代码 + `data/` + `logs/api_keys.json` 哈希库的 sha256 包 → scp 校验 → 远端备份/解压 → `npm ci` → `check` → 生产机读模型 build/verify → systemd 两服务 → nginx 双路由 → `deploy/prod_smoke.js` 一次性 Key 立即撤销 + `deploy/prod_admin_smoke.js` + `deploy/prod_python_smoke.js`）→ `node tools/release.js status` 复核。异常 `node tools/release.js rollback`。详见 `docs/aliyun-production-release.md`。
- 生产 Python venv：`/opt/academic-research-venv`（Python 3.13.3、akshare 1.20.81、baostock 0.9.3），systemd 设 `AKSHARE_PYTHON`/`BAOSTOCK_PYTHON`。实时上游受限流/预算约束，不重试绕过。
- 数据默认保留：首次发布随包携带本地 `data/`；后续发布默认保留生产 `data/` 与 `logs/`，仅用户明确要求覆盖时用 `--sync-data`（覆盖前备份 `/opt/academic-research-backup-<ts>`）。只是核对用 `node tools/release.js verify-data`；专用同步 `node tools/release.js sync-data [--force]` 会做远端子集守卫、备份、归档 check、读模型 build/verify、重启 8787/8766 与双冒烟。
- `.cache/readmodel` 必须在生产机重建（本机指纹含 inode/mtime），不可复制。全量历史下载 `--latest false`，镜像校验 `verify_history_mirror`；远程 API 的 Key 走 `--api-key-file`/环境变量，不打印。
- 本地/生产改 `admin/` 服务端后必须重启对应后台并验证（生产用发布或重启服务 + `prod_admin_smoke.js`）；只刷新页面不会加载新代码，不能用打印密码的方式排障。

## 5. 已知限制与资料索引

- 覆盖缺口、实时上游未决项与 DSH 本地接入现状以最新专题文档/报告与命令为准：`docs/institution-capability-gaps-20261224.md`、`docs/dsh-local-deployment.md`、`docs/query-efficiency-cache-strategy.md`、`docs/source-coverage.md`、`reports/`。不要把旧轮次的覆盖数字当现状。
- 来源与授权：`config/data_sources.json`、`licenses/<id>/`、`docs/data-sources-*.md`、`docs/source-resilience.md`、`docs/source-coverage.md`。
- 数据与接口契约：`src/catalog.js`、`src/integrity.js`、`docs/data-dictionary.*`（自动生成）、`docs/api/*`（`openapi.json`/`capabilities.md` 自动生成并 `api:docs:check`）；ashareapi 覆盖：`config/ashareapi-coverage.json`（受控台账）+ `docs/ashareapi-pro-field-coverage.md`、`docs/coverage-gaps.md`、`docs/source-coverage.md`（`npm run docs:coverage` 自动生成并 `docs:coverage:check`）。
- 个人量化本地湖：`docs/quant-lake.md`、`src/quant_lake.js`、`tools/quant_sync.js` / `quant_verify.js` / `quant_build.js` / `quant_query.js`；`data-lake/` 为 gitignored 本地不可变 Parquet + manifest + 物化 `quant.duckdb`，不写 `data/`，读取路径不访问上游。
- 后台/架构：`docs/information-architecture.md`、`docs/data-architecture.md`、`docs/api/admin-access-keys.md`、`docs/api/concurrency-strategy.md`。
- agent 自身：`AGENTS.md`（运行时核心手册，≤65,536 B）、`agents/data-focus/cordis.patch.yml`、`agents/data-focus/README.md`、`docs/history/AGENTS-20261224-full.md`（旧版原件）；改 persona 后已有会话不热更，需新会话验证。
- 本机证据目录 `reports/` 已被 gitignore；重要结论可另写 `docs/` 计划/报告并引用 `reports/` 路径。

## 6. 汇报格式

```
结论：目标是否达成（完成 / 部分完成 / 阻塞）
检查：实际命令 + exit code + 关键数字（记录数、测试通过数、输出字节数等）
变更：改动文件与目的
证据：报告/JSON/命令输出路径与关键行
阻塞与下一步：需要用户/许可方决定的事项，或明确的后续动作
```

没有实际运行过的命令、没有实际产出的文件不得写成已完成；涉及数据结论时附「仅为学术研究数据整理，不构成投资建议」。
