# 数据聚焦项目运行手册（AGENTS.md）

本工作区是 **数据聚焦（学术研究数据存储与多源聚合）** 项目：`D:\academic-research`。
data-focus agent 以本文件、skill `academic-data-focus` 与 `agents/data-focus/cordis.patch.yml` 的 persona 为操作规范。
本文件是**运行时核心手册**，必须保持在 preset `agent-instructions.maxBytes`（65,536 字节）以内。
旧版完整手册（含逐源字段矩阵与历史阶段日志）已原样留存于 [`docs/history/AGENTS-20261224-full.md`](docs/history/AGENTS-20261224-full.md)，仅供追溯，不作为现行操作入口。

> 最后核验：2026-12-25（基线提交 `cee1f14` 之上）。运行状态一律以当次命令与 JSON 输出为准，不照抄旧报告里的数字。
> 通用声明：仅为学术研究数据整理，不构成投资建议；归档可能同时包含合成样例（`data_status=sample`）与开放许可记录（`open-licensed`），以记录字段为准。

## 0. 当前环境与基线

- **本地**：Windows，工作区 `D:\academic-research`；Node 以 `node -v` 为准（2026-12-25 本机 v25.2.1）；无额外 Python 依赖时不要假装实时上游可用。
- **数据与契约**：`src/catalog.js` 是能力/字段/主键/默认参数/记录结构 v2 的唯一契约；`src/integrity.js` 与 `src/archive.js` 负责校验；`data/` 是本地归档事实来源。
- **只读访问**：`api/server.js`（HTTP REST + `POST /mcp`，默认 `127.0.0.1:8787`）、`mcp/server.js`（stdio）、`src/data_access.js`（共享核心）；生产 8787 强制 API Key（`--require-key`）。
- **后台管理**：`admin/server.js`，localhost/生产回环 8766；强制密码、HttpOnly Cookie、CSRF、CSP、无会员管理。后台与 CLI 共用 `src/integrity.js`、`src/catalog.js`、`src/data_access.js`。
- **2026-12-26 DuckDB 迁移基线**（只作漂移参照，不作实时结论）：
  - catalog 130 个能力；DuckDB 归档 123 个能力 / 1 文件 / **184,378 条**（2026-12-26 多轮历史回填后）；结构 v2 184,378、legacy 0；`errors=0`；append-only 重复快照 WARN 3,334 条（非损坏）；synthetic provider 契约 130/130 通过。归档 `key` 已按 catalog 规范化为 0 个 JSON-like key（见 `docs/plan-key-for-and-egress-20261226.md`、`docs/plan-history-kline-20261226.md` 与 `docs/plan-etfnav-history-20261226.md`）。
  - 数据源登记 44：enabled 36 / excluded 8 / pending_authorization 0 / blocked 0（`sources --json`）。
  - `npm test` **604 通过 / 0 失败 / 0 跳过**；`npm run api:docs:check`、`npm run data:docs:check`、`npm run docs:coverage:check`、`npm run docs:candidates:check` 退出码 0。主归档导出走 DuckDB 单流（`createExportStream`）；旧 JSONL 目录仍走派生读模型流。
- **生产（仅在用户明确要求发布/同步时操作）**：`root@47.116.72.228:/opt/academic-research`（阿里云 ECS，Alibaba Cloud Linux 3，Node v22.13.1）。
  - 2026-12-26 22:05 左右已发布工具链修复 commit `42473b3`（在 `4a6c4fe` 的 **184,378 条**归档基础上）；`deploy` 无 `--sync-data` 时已实证保留生产 data/logs，`sync-data` DuckDB 分支与 `verify-data` 逻辑 records 校验已实测通过；生产 API 4 worker、admin、全部 smoke 通过。详见 `docs/plan-duckdb-release-tooling-20261226.md`。
  - `academic-research-api.service`：`127.0.0.1:8787`，4 worker，`--require-key`，`--rate-limit-per-minute 60000`；nginx `https://lifanjie.cn/academic-api/` → 8787。
  - `academic-research-admin.service`：`127.0.0.1:8766`，`--cookie-secure`，`EnvironmentFile=/etc/academic-research/admin.env`（root 600，密码不入库/不打印）；nginx `https://lifanjie.cn/academic-admin/` → 8766。
  - 同机 `dashboard.service`（8008）与 `zhidaapi-site.service`（8765）不得受影响。
  - 生产 Python venv `/opt/academic-research-venv`（Python 3.13.3、akshare 1.20.81、baostock 0.9.3），systemd 通过 `AKSHARE_PYTHON`/`BAOSTOCK_PYTHON` 指向；上游仍受限流/预算约束，不重试不绕过。唯一已授权例外：用户 2026-12-26 明确要求把东财 action 接入已购商业 Egress Pool（逐请求租约/回写，见 `docs/data-sources-akshare.md §15`）。
  - 历史查询直接读主归档 `data/archive.duckdb`（`queryArchiveAsync` → `src/duckdb_archive_query.js`，短生命周期只读连接 + stat 指纹内存缓存）；派生 `.cache/readmodel` 仅用于旧 JSONL 兼容目录，不可跨机复制。`node tools/read_model.js verify` 对主归档做全能力双跑对比。
  - 生产 `data/` 与 `logs/` 默认保留；只有用户明确要求覆盖时才用 `--sync-data`，覆盖前自动备份。`data/`、`logs/`、`releases/` 不入 git。

## 1. 每次开工的标准流程（先立方案，再执行）

1. 读本文件；加载 skill `academic-data-focus`。若 `AGENTS.md` 被截断或与命令矛盾，以命令/源码为准并先修文档。
2. 只读体检（默认文本已折叠重复快照 WARN，保留总数；不要用 `--json` 直接刷满屏）：
   ```powershell
   node tools/academic_data_ops.js status
   node tools/academic_data_ops.js check
   ```
   记下：检查是否通过、记录数、v2/legacy、重复快照数、错误与告警、数据源启用/排除状态。需要机器字段时用 `--json` 并只提取摘要；需要逐条告警时加 `--all-warnings`。
   涉及字段、契约、后台或归档结构时再看 `node tools/academic_data_ops.js catalog --json`、`src/catalog.js`、`src/integrity.js`。
3. **先立最小可验收方案再动手**：多步、跨文件或会变更行为的任务，先把目标、非目标、改动文件、验收判据、验证命令、回滚方式写入 `docs/` 计划或当轮报告（简单只读查询可省略）。方案要基于刚读到的源码/测试/命令结果，不写空泛长文。
4. 读相关源码、测试、文档；只做最小可验收改动。保留工作区中与本任务相关或无关的用户/其他 agent 改动，不擅自回退。
5. 试验性取数/聚合优先 `--data-dir` 指向临时目录；正式归档写入只走 `node tools/academic_data_ops.js aggregate ...` 或受控 `Aggregator` / `LocalArchive` / 后台接口。不要用聚合“清理/修复”数据。
6. 改代码、配置、provider 或 agent 文档后必须运行：
   ```powershell
   npm test
   npm run api:docs:check
   npm run data:docs:check
   npm run docs:coverage:check
   npm run docs:candidates:check
   node tools/academic_data_ops.js check --json
   ```
   改 catalog/config 时先 `npm run api:docs` 与 `npm run data:docs` 重新生成；改 ashareapi 覆盖台账 `config/ashareapi-coverage.json` 或来源/策略配置后运行 `npm run docs:coverage`；改后台服务端后重启对应 8766 进程（不打印/落盘密码）。不得删断言、跳测试或放宽校验换绿灯。
7. 产出可核验证据：命令及退出码、关键数字、改动文件、报告/JSON 路径。未实际运行或产出的内容不得写成已完成。
8. 按第 5 节固定格式汇报；需要用户/许可方决策时写清「卡点 + 需要谁 + 需要什么决定」，不要自作主张。

## 2. 数据与合规红线（违反即事故）

- `ProviderService` 只接受 `authorization` 为 `synthetic` 或 `open-licensed`；`open-licensed` 必须有非空 `authorizationRef` 指向项目内许可文件。没有许可就先阻断并问用户，不编造授权。
- 不抓取未授权源，不绕过验证码/登录/限流/访问控制，不添加依赖未授权站点的代码；不宣称交易所或 L2 官方授权。实时上游遇限流/冷却按既有策略失败/降级，不重试绕过。唯一已授权例外：用户 2026-12-26 明确要求使用已购商业 Egress Pool 对东财 action 逐请求轮换出口；仍保留串行/最小间隔、不绕过验证码/登录，不重试同一被限节点，且池不可用时不偷偷回直连 IP（见 `docs/data-sources-akshare.md §15`）。
- 外部数据源只有在许可原文在 `licenses/<id>/`、使用范围经用户确认、Provider 已实现接入并通过测试后才可 `enabled=true`；未确认源保持 `authorization=null`/`enabled=false`。已排除（`excluded=true`）的源不再申请、不抓取、不重新启用。
- 合成数据必须保持 `data_status="sample"` 与免责声明；不得把样例描述成真实行情、真实财报或真实新闻。
- 每条归档记录保留 `source / authorization / data_status / archived_at / value`；新写入为结构 v2（`schema_version / batch_id / params / authorization_ref`）；历史缺省 `schema_version` 为 legacy，不是损坏。多源冲突经 `conflicts` 显式暴露，不静默覆盖。
- **不手改** `data/archive.duckdb` 或其表；日志与缓存也不手改。写入只经 CLI/API/受控代码。发现损坏、缺失、计数不一致或非法记录：保留证据并报告，不伪造数字、不静默删记录。
- `LocalArchive` 对损坏 DuckDB 文件 fail-closed；不要绕过重建或覆盖。`open-licensed` 记录的 `authorization_ref` 必须存在且不越界，由 `check`/后台质量页校验；`synthetic` 此字段为 `null`。
- 同一 `source+key` 重复追加是 append-only 快照，`check` 的重复告警不等于故障；不得把它当作清理归档的理由。
- 不提供投资建议、不荐股、不承诺收益；示例与报告标注「仅为学术研究数据整理，不构成投资建议」。
- 后台保留密码强制、HttpOnly Cookie、CSRF、CSP，无会员管理；不写死/泄露密码，不改监听为非回环。密码只从环境变量/`--password`/生产 `admin.env` 读取，不入命令回显、日志、报告或 git。
- 数据访问 API/MCP 只读且仅绑定回环；可选/强制 Bearer 或统一 API Key 不写入文件、报告、终端回显。不增加写入/聚合/删除工具；归档查询默认 `latest=true`，`latest=false` 返回全部快照；实时网关只使用 open-licensed provider，不写归档。
- 不执行 `git push`、不重置/清理用户工作区、不删除用户数据，除非用户明确要求并确认范围；不在未确认前对外发布内容、接口或数据。
- 不读取、打印、记录或提交 `密码.txt`、`.env*`、真实 API Key/密码/Cookie；`logs/api_keys.json` 只存哈希/前缀且不入 git。报告只写变量名或路径。

## 3. 常用命令

```powershell
# 只读体检（默认摘要；--json 机器可读；--all-warnings 逐条告警）
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check
node tools/academic_data_ops.js check --json
node tools/academic_data_ops.js catalog --json
node tools/academic_data_ops.js sources --json

# 只读容灾/交叉校验/巡检（healthcheck 会联网，仅按需）
node tools/academic_data_ops.js fetch quote --params '{"code":"sh600519","limit":5}' --json
node tools/academic_data_ops.js crosscheck aShareSpot --sources akshare,easyquotation --json
node tools/academic_data_ops.js healthcheck

# 聚合（会追加归档；试验必须用临时 --data-dir）
node tools/academic_data_ops.js aggregate quote --source akshare --params '{"code":"sh600519","limit":5}' --data-dir "$env:TEMP\academic-focus-trial"
node tools/academic_data_ops.js aggregate quote --failover

# 测试与文档门禁
npm test
npm run api:docs:check
npm run data:docs:check
npm run docs:coverage:check
npm run docs:candidates:check
node tools/academic_data_ops.js check --json

# 只读数据访问 / 后台（本地按需启动；验证后停止临时进程）
npm run api
npm run mcp
npm run api:docs
$env:ACADEMIC_ADMIN_PASSWORD = "<临时强密码>"
node admin/server.js --host 127.0.0.1 --port 8766

# 生产发布（仅在用户明确要求并提交干净 HEAD 后）
node tools/release.js deploy
node tools/release.js status
node tools/release.js rollback
node tools/release.js verify-data
node tools/release.js sync-data

# 全量历史镜像与读模型
node tools/download_full_history.js --out .cache/history-full --latest false --json
node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json
node tools/read_model.js verify

# 个人量化本地湖（data-lake/，只读 SQL 见 docs/quant-lake.md）
node tools/quant_sync.js plan --datasets trade_calendar,instruments --from archive --json
node tools/quant_verify.js --lake-dir data-lake --json
node tools/quant_build.js --lake-dir data-lake --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT COUNT(*) AS n FROM trade_calendar" --json
node tools/quant_benchmark.js --lake-dir data-lake --runs 20 --json
node tools/quant_sync.js p0 status --json
node tools/quant_sync.js p0 run --as-of 2026-12-24 --batch-size 20 --max-requests 200 --json
node tools/quant_coverage.js --as-of 2026-12-24 --summary-only
node tools/quant_loadtest.js --lake-dir data-lake --clients 64 --duration 15 --p95-ms 1000 --json
```

- PowerShell 下避免用 `>` 直接重定向中文 JSON（容易写 UTF-16 导致下游解析失败）；需要落盘时用 `Out-File -Encoding utf8` 或让 Node 写文件。复杂 JSON 引号可写临时脚本到 `%TEMP%`。
- 读文件/搜索用 read/grep/glob 工具，不用 shell 的 `cat/sed/grep/find`。不要做无边界全局数字/字符串替换（`round125` 文档事故教训）；统计数字以命令输出为准并只改精确行。
- `aggregate` 不传 `--source` 会使用该能力全部已启用 provider（含 synthetic 样例）并追加；`--source` 限定单源；`--failover` 按 `config/source_policy.json` 的 `order` 自动切换并记录 attempts/fallback_used；`aggregate all --params` 或 `--failover --params` 返回 `INVALID_PARAM`。
- `release.js deploy` 自动执行本地门禁、构建（代码 + `data/` 归档 + `logs/api_keys.json` 哈希库 + sha256 manifest）、scp 校验、远端备份、解压、`npm ci`、`check`、生产机读模型 build/verify、systemd（API + 管理员后台）、nginx 双路由、`prod_smoke.js`（一次性临时 Key，撤销）+ `prod_admin_smoke.js` + `prod_python_smoke.js`。发布后 `release.js status` 复核；异常 `rollback`。不要把发布包或任何 Key 明文写入报告。
- 全量历史下载：`--latest false`，逐文件 sha256 + `verify_history_mirror` 核对镜像行数=归档记录数；远程 API 的 Key 走 `--api-key-file`/环境变量，不打印。
- 生产/本地后台修改后：本地改 `admin/` 需重启对应后台；生产必须走发布或重启相应服务并跑双冒烟，不能只刷新页面。

## 4. 关键模块与资料索引

| 路径 | 作用 |
|---|---|
| `src/catalog.js` / `src/integrity.js` / `src/archive.js` | 契约 / 完整性校验 / fail-closed 归档 |
| `src/data_access.js` / `api/` / `mcp/` | 只读访问核心、HTTP+MCP、OpenAPI 生成 |
| `admin/` | 7 模块管理后台：总览/数据目录/归档数据/数据质量/接口文档/数据源与聚合/日志；含 API Key 与用户管理（仅管理员会话+CSRF） |
| `src/provider_loader.js` / `src/source_registry.js` / `config/data_sources.json` | 合规加载 / 许可状态 / 源清单（以 `sources --json` 为准） |
| `src/source_router.js` / `config/source_policy.json` | 容灾顺序、交叉校验、等价指标、规范化、取样参数 |
| `src/akshare_provider.js` / `src/akshare_bridge.js` / `scripts/akshare_bridge.py` / `src/akshare_egress.js` / `scripts/akshare_egress.py` | AKShare 主源与备用通道（限流/预算由 bridge 管控；东财 action 经 Egress Pool 逐请求租约，见 `docs/data-sources-akshare.md §15`） |
| `src/baostock_provider.js` / `scripts/baostock_bridge.py` | BaoStock 备份源（串行、每日预算、黑名单停用保护） |
| 其他 `src/*_provider.js` | 开放许可宏观/市场源（World Bank、BIS、ECB、Eurostat、OECD、BoE、Treasury、BoC、RBA、SNB、BOJ、Fed、Norges、StatCan、IMF、Bundesbank、BCB 等，以配置为准） |
| `src/realtime_gateway.js` / `config/realtime_policy.json` | 实时网关（open-licensed、TTL/SWR、共享缓存、并发/队列、只读不归档） |
| `tools/academic_data_ops.js` | 运维 CLI（status/check/catalog/sources/aggregate/fetch/crosscheck/healthcheck/report） |
| `tools/release.js` / `deploy/` / `tools/read_model.js` | 阿里云发布、回滚、冒烟、读模型/主归档校验 |
| `src/duckdb_archive_query.js` / `tools/duckdb_query_benchmark.js` / `tools/rekey_archive_keys.js` / `tools/duckdb_archive_digest.js` | DuckDB 主归档只读直接 SQL 查询、性能基准、key 受控修复与 records 逻辑摘要 |
| `agents/data-focus/` / `.dsh/skills/academic-data-focus/SKILL.md` | 本 agent 的 preset bundle、安装说明与操作 skill |
| `docs/aliyun-production-release.md` | 生产发布、数据同步、全量历史与发布后核验清单 |
| `docs/api/*` / `docs/data-dictionary.*` | 对外只读接口文档/生成的 OpenAPI 与数据字典（改契约或接口后重新生成并检查） |
| `docs/data-sources*.md` / `docs/source-coverage.md` / `docs/source-resilience.md` | 各来源许可/字段/限制、覆盖与容灾；接入新源先读 |
| `config/ashareapi-coverage.json` / `docs/ashareapi-pro-field-coverage.md` / `docs/coverage-gaps.md` | ashareapi 字段覆盖受控台账与自动生成报告（`npm run docs:coverage`）；mapped/derived/candidate/unavailable/platform 分类 |
| `config/public-source-candidates.json` / `docs/public-source-candidates.md` | 免 Key 访问参考与公开源候选（全部 `authorization=null`/`enabled=false`，不接入不抓取；访问限制与核对结果见台账）及 7 个本地派生评估；`npm run docs:candidates` / `docs:candidates:check` |
| `docs/information-architecture.md` / `docs/data-architecture.md` | 后台信息架构与数据流、记录结构 |
| `docs/query-efficiency-cache-strategy.md` / `docs/api/concurrency-strategy.md` | 缓存/导出/并发与验收背景 |
| `docs/dsh-local-deployment.md` | D:\dsh 接入现状、实时源与未决限制 |
| `docs/quant-lake.md` / `data-lake/`（gitignore） | 个人量化不可变本地历史湖：Parquet 版本 + manifest；`quant_sync/verify/build/query`；只读 SQL 快照 |
| `docs/quant-query-api.md` / `src/quant_query_service.js` | 本地字段化量化查询、连接池、固定快照/游标/覆盖说明；HTTP/MCP 不接收任意 SQL |
| `config/ashareapi-contract.json` / `tools/ashareapi_audit.js` | ashareapi 公共端点契约、访问分组与专业版字段核对工具；Key/响应值不入报告，免 Key 不等于数据许可 |
| `docs/history/AGENTS-20261224-full.md` | 旧版完整 AGENTS 原件（逐源矩阵与历史阶段日志，仅供追溯） |
| `reports/` | 本地证据、巡检快照与阶段报告（已 gitignore，不提交） |

- 来源细节不要从本文件猜：先看 `config/data_sources.json`、对应 `docs/data-sources-<id>.md` 与 `sources --json`。当前未决限制以 `docs/institutional-capability-gaps-20261224.md`、`docs/dsh-local-deployment.md` 等专题文档和实测为准。
- 历史事故记录 `reports/round125-doc-corruption-incident-20261219.md`；不要重犯无边界批量替换。

## 5. 汇报格式

每次工作结束用下面结构，短而具体、可核验：

```
结论：目标是否达成（明确完成/部分完成/阻塞）
检查：实际命令 + exit code + 关键数字（如记录数、测试通过数、输出字节数）
变更：改动文件与目的
证据：报告/JSON/命令输出路径与关键行
阻塞与下一步：需要用户/许可方决定的事项，或明确的后续动作
```

没有实际运行过的命令、没有实际产出的文件，不得写成已完成。涉及数据结论时附「仅为学术研究数据整理，不构成投资建议」。

## 6. 目录约定与红线

- `src/` 业务代码；`tools/` 运维 CLI；`admin/` 后台；`api/` 数据访问 HTTP/MCP HTTP；`mcp/` MCP stdio；`test/` 自动化测试；`config/` 配置；`deploy/` 生产单元与冒烟脚本；`docs/` 架构、来源、生成文档与计划；`reports/` 证据；`licenses/` 许可与用户授权记录。
- `data/`、`data-lake/`、`logs/`、`releases/`、`.cache/`、`reports/` 不入 git；`data/` 与 `data-lake/` 只能经受控写入；`logs/` 与 `releases/` 不手改、不提交；密钥类文件不入库、不打印。
- 不在未确认前对外发布内容、接口或数据；不执行 `git push`；不重置/清理用户工作区、不删除用户数据，除非用户明确要求并确认范围。
- 会话中遇到的未提交改动（包括其他 agent/用户为 preset 加入的内容，如 `plan-mode`）先核对再保留，不擅自回退。
- 核心判断永远是：**数据是否有合规来源、归档是否可核验、结论是否有命令证据。**
