# 数据聚焦 agent preset（data-focus）

一个 DSH agent preset：把「数据聚焦」学术研究数据项目变成可执行的运维循环——先做只读体检，再在合规边界内完成取数/聚合/归档/代码改进，最后用命令与证据汇报。

## 组成

| 文件 | 说明 |
|---|---|
| `package.json` | bundle manifest（`dsh.bundle.patch` 指向 `cordis.patch.yml`，包名 `@local/dsh-data-focus`） |
| `cordis.patch.yml` | preset 声明：id `data-focus`、显示名「数据聚焦」、persona、工具与项目 skill 目录 |
| `../../AGENTS.md` | 项目运行手册，agent 每次开工自动读取 |
| `../../.dsh/skills/academic-data-focus/SKILL.md` | 详细操作手册（skill `academic-data-focus`） |
| `../../tools/academic_data_ops.js` | 运维 CLI：`status` / `check` / `catalog` / `sources` / `aggregate` / `report` |
| `../../src/catalog.js` | 数据契约唯一来源（能力/字段/单位/主键/记录结构 v2） |
| `../../src/integrity.js` | 完整性与 provider 字段契约检查（CLI 与后台同源） |
| `../../src/data_access.js` | 只读数据访问核心（HTTP API / MCP / 后台共用） |
| `../../src/source_registry.js` | 数据源配置/许可状态检查（外部源启用/待授权/阻塞） |
| `../../src/provider_loader.js` | 按配置加载已启用 Provider（CLI/后台聚合入口） |
| `../../src/tushare_provider.js` | Tushare Provider（用户 2026-12-16 已排除；保留 quote/finance/fundFlow/lhb 历史实现） |
| `../../src/akshare_provider.js` / `../../src/akshare_bridge.js` | 优先源 AKShare（全部 79 个能力；通过受控 Python bridge 调用 akshare 1.20.81） |
| `../../src/worldbank_provider.js` | World Bank WDI 宏观数据 Provider（`macro`，CC BY 4.0） |
| `../../src/bis_provider.js` | BIS WS_XRU 汇率 Provider（`macro`，须署名 BIS） |
| `../../src/ecb_provider.js` | ECB EXR 汇率 Provider（`macro`，须署名 ECB） |
| `../../src/eurostat_provider.js` | Eurostat 失业率 Provider（`macro`，须注明 Eurostat 来源） |
| `../../scripts/akshare_bridge.py` | AKShare 白名单桥接（当前仅 `stock_zh_a_hist_tx`） |
| `../../config/data_sources.json` | 数据源清单与合规状态（10 个外部源待授权） |
| `../../api/server.js` / `../../api/openapi.js` | HTTP REST + MCP Streamable HTTP 服务与 OpenAPI 3.1 生成器 |
| `../../mcp/server.js` | MCP server（stdio；与 HTTP 共用处理器） |
| `../../test/` | 自动化测试（当前 92 项），含 `ops.test.js`、`catalog.test.js`、`admin.test.js`、`http_api.test.js`、`mcp.test.js`、`api_docs.test.js`、`data_docs.test.js`、`sources.test.js`、`tushare.test.js`、`akshare.test.js`、`worldbank.test.js`、`bis_provider.test.js`、`ecb_provider.test.js`、`eurostat_provider.test.js`、`oecd_provider.test.js`、`boe_provider.test.js`、`treasury_provider.test.js`、`boc_provider.test.js`、`rba_provider.test.js`、`snb_provider.test.js`、`boj_provider.test.js`、`fed_provider.test.js`、`norges_provider.test.js` |
| `../../docs/` | 后台信息/数据架构、`docs/data-sources-akshare.md`、`docs/api/` 数据访问文档 |
| `../../docs/data-sources.md` / `../../licenses/` | 外部数据源合规说明与许可原文存放位置 |

## 安装状态（本机）

- profile：`desktop`；已用 **Desktop 内置 pnpm 11.28.5**
  （`resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs`）重装 profile 依赖，
  `node_modules\.modules.yaml` 显示 `packageManager: pnpm@11.28.5`、
  `storeDir: C:\Users\lifanjie\.local\share\pnpm\store\v11`，与 plugin_manager 使用的 pnpm 对齐。
- bundle `@local/dsh-data-focus` 通过官方
  `plugin_manager install_bundle target=D:\academic-research\agents\data-focus` 安装：
  `package.json` 依赖写为 `link:D:/academic-research/agents/data-focus`，`pnpm-lock.yaml` 已同步，
  `dsh.profile.bundles` 末尾已选中该 bundle，`node_modules\@local\dsh-data-focus` 为指向本目录的 junction。
- 构建脚本：`pnpm-workspace.yaml` 中 `cloudflared@0.7.3`、`cpu-features@0.0.10`、`ssh2@1.17.0`
  的 `allowBuilds` 明确为 `false`，与重装前 `.modules.yaml` 的 `ignoredBuilds` 一致；
  本次没有执行这些依赖的 install/postinstall 脚本（如以后要启用 cloudflared 等，需单独确认后改配置）。
- 重装前的 profile 备份：`C:\Users\lifanjie\.dsh\backups\desktop-profile-pre-pnpm11-20261215-233158`
  （含当时 `package.json` / `pnpm-lock.yaml` / `pnpm-workspace.yaml` / `node_modules` 等；
  不含 `.plugin-manager` 日志，junction 目标记录在 `BACKUP-INFO.txt`）。

## 使用

1. 新建会话 → agent 选择「**数据聚焦**」→ 工作区 `D:\academic-research`。
2. 直接说任务，例如：
   - 「体检并汇报数据状态」
   - 「排查 `check` 的告警」
   - 「查看数据目录与字段契约」
   - 「检查数据 API / MCP 是否可用并更新文档」
   - 「为这个项目接入一个开放许可数据源（先确认授权文件）」
   - 「改完后跑测试并写报告」
3. 也可用任务板卡片（`mode = data-focus`）运行，例如卡片「数据聚焦 · agent 可用性验证」。
4. 可核验的固定动作：`status` + `check` → 最小改动 → `npm test` + `api:docs:check` + `check` 复验 → 报告落盘。

## 硬约束

- 仅 `synthetic` / `open-licensed`（必须有 `authorizationRef` 指向项目内许可文件）；
- 不抓取未授权站点、不绕过访问控制/验证码/限流、不宣称官方授权；
- 不手改 `data/` 下的 JSONL / manifest / 日志；写入只走 CLI / Aggregator / LocalArchive；
- 不伪造数据、测试结果、来源或授权；不删断言、不跳过测试；
- 不提供投资建议；示例数据标 `sample` 且附免责声明；
- 后台保留密码强制、HttpOnly Cookie、CSRF、CSP，无会员管理；不改监听地址到非回环。
- 数据访问 API/MCP 只读、仅回环；可选 Bearer token 不写入文件/报告；无写入/聚合/删除工具；查询默认 `latest=true`（仅最新快照），`latest=false` 返回全部快照。

## 验证（本机已做）

- 安装状态（沿用此前 `plugin_manager` / `cordis_inspect` 验证）：`@local/dsh-data-focus`
  已安装并启用，`preset-data-focus` active；本会话即由 `data-focus` preset 运行，成功加载
  skill `academic-data-focus` 并读取 `AGENTS.md`。
- `npm test`：92/92 通过（provider / archive / catalog / admin / ops / http_api / mcp / api_docs / data_docs / sources / tushare / akshare / worldbank / bis / ecb / eurostat / oecd / boe / treasury / boc / rba / snb / boj / fed / norges；`.env.test` 离线模式）。
- `npm run api:docs:check`：通过（`docs/api/openapi.json`、`docs/api/capabilities.md` 与代码一致）。
- `node tools/academic_data_ops.js check`：归档 9 文件 / 53 条记录；synthetic 9 项能力与字段契约通过；
  53 条 legacy、0 条 v2、27 条 append-only 重复告警（WARN，非错误）。
- `node tools/academic_data_ops.js catalog --json`：记录结构 v2、9 个能力字段目录；
  `status --json` 含 `record_schema` 与 `catalog`。
- 后台临时实例验证（上一轮，复制正式 `data/` 到临时目录、回环端口、临时密码；未写正式 `data/`）：
  6 个模块（总览/目录/归档/质量/数据源与聚合/日志）正常渲染；临时副本聚合、分页与质量页通过。
- 数据 API / MCP 冒烟（本轮，只读正式 `data/`，进程验证后停止）：
  - HTTP（回环 8788）：`health` 200、`catalog` 9 能力/结构 v2、`archive/quote?latest=true` 返回 8 条
    （`total_all=16`）、`provider/quote` 2 行、`status` 53 条/quality ok/legacy 53/v2 0/27 WARN、
    `openapi.json` 3.1（7 个 path）；
  - MCP Streamable HTTP：initialize 返回 `2025-03-26`，通知 202，`tools/list` 4 个只读工具，
    `query_archive` total=8/returned=2/isError=false；
  - MCP stdio：initialize / tools/list / tools/call 正常，stdout 仅协议 3 行响应，exit 0。
- 后台 UI 验证（本轮）：7 个模块导航可见；「接口文档」HTTP / MCP 子页签正常渲染端点/工具/参数/原始
  Markdown；「数据源与聚合」显示聚合数据来源与最近批次；「日志」显示 API/MCP 调用日志；
  除登录前预期 401 外浏览器控制台无错误；验证后已停止进程并清理临时副本与临时日志。
- 空归档 UI 验证（本轮，临时空数据目录 + 回环 8791）：总览显示黄色「尚无归档数据」提示与
  「去数据源与聚合执行合成样例聚合」按钮；质量页显示「未初始化」+ INFO 提示而非红色失败；
  归档页显示「尚无归档数据」且分页为「暂无记录」；聚合来源/最近批次显示空状态；点击跳转按钮
  可切换到「数据源与聚合」；控制台除登录前预期 401 外无错误。验证后已停止进程并清理临时目录。
- 任务板卡片「数据聚焦 · agent 可用性验证」（`75aca6c3-2261-494c-862d-cd237bb2c1cf`）
  此前已完成只读验证；本次改动不涉及安装方式。

## 调整

- 改 persona / 工具：编辑 `cordis.patch.yml`，HMR 会重载 preset；已有会话保持创建时的版本，
  新会话生效。
- 改运维流程：编辑 `AGENTS.md` 与 `.dsh/skills/academic-data-focus/SKILL.md`，skill provider 会自动感知。
- 改 CLI 行为或校验规则：编辑 `tools/academic_data_ops.js` 并补 `test/ops.test.js`，再跑 `npm test`。
- 改数据访问 API/MCP：编辑 `src/data_access.js` / `api/server.js` / `mcp/server.js` / `api/openapi.js`，
  更新 `docs/api/*.md`，运行 `npm run api:docs` 重新生成 `openapi.json` 与 `capabilities.md`，
  再跑 `npm test` 与 `npm run api:docs:check`。

## 生产发布（阿里云，2026-12-24 更新）

- **目标环境**：`root@47.116.72.228`（阿里云 ECS，Alibaba Cloud Linux 3，Node v22.13.1）；代码与数据目录 `/opt/academic-research`；systemd 单元 `academic-research-api.service`（`127.0.0.1:8787`，4 worker，`--require-key`，`--rate-limit-per-minute 60000`）；nginx 在 `https://lifanjie.cn/academic-api/` 反向代理到该回环端口（去掉 `/academic-api/` 前缀）。完整流程与核验清单见 [`docs/aliyun-production-release.md`](../../docs/aliyun-production-release.md)。
- **发布工具**：`tools/release.js`（`build` 生成 `releases/*.tar.gz` + sha256 manifest，包含 git 跟踪文件、`data/` 归档全量与 `logs/api_keys.json` 哈希库；`deploy` 执行本地门禁 → scp → 远端 sha256 校验 → 备份 → 解压 → `npm ci --omit=dev` → `check` → 生产机重建并 verify DuckDB 读模型 → systemd/nginx → `deploy/prod_smoke.js`；`status` 只读复核；`rollback` 回滚到最近备份）。`releases/` 已在 `.gitignore` 中，发布包不入库。
- **数据推送**：首次发布（生产无 `data/manifest.json`）随包解压本地 `data/`（9,907 条 / 100 能力 / 127 文件）；后续发布默认**保留**生产 `data/` 与 `logs/`，只有显式 `--sync-data` 才用本地归档覆盖（覆盖前自动备份 `/opt/academic-research-backup-<ts>`）。生产机 `.cache/readmodel` 必须重建（本地模型指纹含本机 inode/mtime，不可复制）。
- **全量下载**：`tools/download_full_history.js`（默认 `--latest false`）通过只读 API 导出全部快照到本地镜像（`mirror_manifest.json` 逐文件 sha256；校验行数=归档总记录数，并调用 `tools/verify_history_mirror.js` 做逐能力完整性核对：归档每个有记录能力都存在且行数相等、`latest=false`、无多余能力）。可对本地离线归档或 `--base` 远程 API 使用；独立核对命令 `npm run history:verify-full`。
- **数据推送/核对命令**：`node tools/release.js verify-data`（只读对比本地与生产归档 manifest sha256 + 逐文件 sha256，并报告远端追加日志大小）；`node tools/release.js sync-data [--force]`（仅推送 `data/manifest.json` + 能力 JSONL 到生产；远端子集守卫、`/opt/academic-research-data-backup-<ts>` 备份、停 API/管理后台、仅覆盖归档文件并保留远端 `admin_audit.jsonl`/`aggregation_log.jsonl`、`check`、读模型 build+verify、重启 8787/8766 并运行 prod_smoke/prod_admin_smoke）。`verify-data` 与 `status` 输出含 `duckdb=<version> native-ok` 检查。
- **Agent 更新**：`cordis.patch.yml` 的 persona 与固定动作已加入生产发布职责、发布命令、数据推送策略与安全约束（不在日志/终端打印 API Key 明文；`data/`、`logs/`、`releases/` 不入 git；生产 API 必须保持 `--require-key` 与回环监听）。已安装的 bundle 通过 junction 指向本目录，新会话会自动使用更新后的 persona。
- **生产现状备注**：Python 运行时已安装于 `/opt/academic-research-venv`（Python 3.13.3、akshare 1.20.81、baostock 0.9.3；systemd 单元 `AKSHARE_PYTHON`/`BAOSTOCK_PYTHON` 指向该 venv；`deploy/prod_python_smoke.js` 验证版本与 bridge 只读调用）；实时端点受上游限流/预算约束。8766 管理后台已发布：systemd `academic-research-admin.service`（回环 8766，`--cookie-secure`）+ nginx `https://lifanjie.cn/academic-admin/`；管理员密码仅存生产机 `/etc/academic-research/admin.env`（root 600，首次发布随机生成，不打印不入库），`deploy/prod_admin_smoke.js` 自动读取该文件验证登录 Cookie/CSRF/登出；历史归档查询、导出、批量、指标与 MCP HTTP 可用。生产 `logs/api_keys.json` 使用随包推送的哈希库（首次）并在后续发布默认保留；`deploy/prod_smoke.js` 用一次性临时 Key 验证并立即撤销。
