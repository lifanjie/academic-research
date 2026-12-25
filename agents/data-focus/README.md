# 数据聚焦 agent preset（data-focus）

一个 DSH agent preset：把「数据聚焦」学术研究数据项目变成可执行的运维闭环——先读手册、做只读体检，先立最小可验收方案，再在合规边界内完成取数/聚合/代码或文档改进，最后用命令与证据汇报。

当前版本：`1.3.0`（2026-12-25 更新：运行手册瘦身、体检输出降噪、persona/skill/README 对齐现行事实）。

## 组成

| 文件 / 目录 | 说明 |
|---|---|
| `package.json` | bundle manifest：`dsh.bundle.patch` 指向 `cordis.patch.yml`，包名 `@local/dsh-data-focus` |
| `cordis.patch.yml` | preset 声明：id `data-focus`、显示名「数据聚焦」、persona、工具、项目 skill 目录、`agent-instructions.maxBytes=65536`，以及 `plan-mode` 组 |
| `../../AGENTS.md` | **运行时核心手册**（每次会话自动加载，约 16.8 KB，必须 ≤ 65,536 B）；旧版原件在 `docs/history/AGENTS-20261224-full.md` |
| `../../.dsh/skills/academic-data-focus/SKILL.md` | 详细操作 skill：合规红线、基线、命令、发布/后台、资料索引 |
| `../../tools/academic_data_ops.js` | 运维 CLI：`status` / `check` / `catalog` / `sources` / `aggregate` / `fetch` / `crosscheck` / `healthcheck` / `report` |
| `../../src/catalog.js` / `src/integrity.js` / `src/archive.js` | 数据契约唯一来源 / 质量校验（CLI 与后台同源）/ fail-closed 归档 |
| `../../src/data_access.js` / `api/` / `mcp/` | 只读数据访问核心、HTTP REST + MCP Streamable HTTP、MCP stdio、OpenAPI 生成 |
| `../../admin/` | 8766 管理后台：总览/数据目录/归档数据/数据质量/接口文档/数据源与聚合/日志；含 API Key 与用户管理（仅管理员会话 + CSRF） |
| `../../src/provider_loader.js` / `src/source_registry.js` / `config/data_sources.json` | 合规加载 / 许可状态 / 来源清单（准确状态以 `sources --json` 为准） |
| `../../src/source_router.js` / `config/source_policy.json` | 容灾顺序、交叉校验、等价指标、规范化与取样参数 |
| `../../src/akshare_provider.js` / `scripts/akshare_bridge.py` | AKShare 主源与同许可备用通道；受控 Python bridge（白名单、串行、限流冷却、预算） |
| `../../src/baostock_provider.js` / `scripts/baostock_bridge.py` | BaoStock 备份源（串行、每日预算、黑名单停用保护） |
| 其他 `src/*_provider.js` | 开放许可宏观/市场来源（以配置与许可文件为准） |
| `../../src/realtime_gateway.js` / `config/realtime_policy.json` | 只读实时网关：仅 open-licensed、TTL/SWR、共享缓存、并发/队列、不写归档 |
| `../../tools/release.js` / `deploy/` / `tools/read_model.js` | 阿里云发布/回滚/数据同步/冒烟、DuckDB 读模型 |
| `../../tools/download_full_history.js` / `tools/verify_history_mirror.js` | 全量历史镜像下载与逐能力行数/sha256 核对 |
| `../../docs/` / `../../docs/api/` | 架构、来源许可、数据字典、API/MCP 文档与发布流程 |
| `../../test/` | `node:test` 自动化测试；含 `test/agent_docs.test.js`、`test/coverage_docs.test.js` 防止 agent 文档、覆盖台账与体检摘要回归 |
| `../../config/ashareapi-coverage.json` / `../../tools/generate_coverage_docs.js` | ashareapi 字段覆盖受控台账（mapped/derived/candidate/unavailable/platform）与自动生成报告（`npm run docs:coverage` / `docs:coverage:check`） |
| `../../src/quant_lake.js` / `../../tools/quant_*.js` / `../../docs/quant-lake.md` | 个人量化不可变本地湖 `data-lake/`（Parquet 版本 + manifest + 物化 DuckDB 快照）与 `quant_sync/verify/build/query` CLI |

## 安装状态（本机）

- profile：`desktop`；此前已用 Desktop 内置 pnpm 11.28.5 重装 profile 依赖，`plugin_manager` 确认 `@local/dsh-data-focus` 已安装并启用，`preset-data-focus` 行存在。bundle 以 `link:D:/academic-research/agents/data-focus` 指到本目录；更新本目录文件后，新会话自动使用新版本（已有会话保持创建时的版本）。
- 2026-12-25 本轮发现 `cordis.patch.yml` 已有一处未提交的 `plan-mode` 组（`planning` 组，带 `@deepseek-ai/dsh-plan-mode`，要求先提交方案并等待批准）。本轮保留该改动，并让它与「先立方案，再执行」的 persona/手册一致。
- 改 persona / 工具：编辑 `cordis.patch.yml` 后由 HMR/新会话生效；**不要用脚本改写整个 YAML**，保留 `!!js` 表达式与缩进。
- 改运维流程：编辑 `AGENTS.md` 与 `.dsh/skills/academic-data-focus/SKILL.md`；`AGENTS.md` 超过 `maxBytes=65536` 会被截断，改完必须看字节数（`test/agent_docs.test.js` 会守门）。改完可让 skill 重新加载（本会话已感知）。
- 改 CLI / 校验：编辑 `tools/academic_data_ops.js` 等并补 `test/ops.test.js` / `test/agent_docs.test.js`，再跑完整门禁。

## 使用

1. 新建会话 → agent 选择「**数据聚焦**」→ 工作区 `D:\academic-research`。
2. 直接说任务，例如：
   - 「体检并汇报数据状态」
   - 「排查 `check` 的告警」
   - 「查看数据目录与字段契约」
   - 「检查数据 API / MCP 是否可用并更新文档」
   - 「为这个项目接入一个开放许可数据源（先确认授权文件）」
   - 「改完后跑测试并写报告」
   - 「更新和优化数据聚焦 agent 本身，先立方案再执行」
3. 任务板卡片可指定 `mode = data-focus` 运行（例如「数据聚焦 · agent 可用性验证」）。
4. 固定动作：`status` + `check`（默认摘要）→ 先立最小可验收方案 → 最小改动 → `npm test` + `api:docs:check` + `data:docs:check` + `check --json` → 证据与报告落盘。

## 硬约束

- 仅 `synthetic` / `open-licensed`（必须有 `authorizationRef` 指向项目内许可文件）；不抓取未授权源、不绕过访问控制/验证码/限流、不宣称官方授权。
- 不手改 `data/` 下 JSONL / manifest / 日志；写入只走 CLI / Aggregator / LocalArchive / 受控后台接口；发现损坏保留证据并报告。
- 不伪造数据、测试结果、来源或授权；不删断言、不跳测试、不放宽校验。
- 不提供投资建议；合成数据标 `sample` 并附免责声明；多源冲突显式暴露。
- 后台保留密码强制、HttpOnly Cookie、CSRF、CSP，无会员管理；不改监听地址到非回环；不写死/泄露密码。
- 数据访问 API/MCP 只读、仅回环；不增加写入/聚合/删除工具；查询默认 `latest=true`；API Key/密码/token 不回显、不落报告。
- 不执行 `git push`、不重置/清理用户工作区、不删用户数据；不在未确认前对外发布或部署生产；`data/`、`logs/`、`releases/`、`reports/` 不入 git。

## 验证基线（2026-12-25 实测）

| 检查 | 结果 |
|---|---|
| `AGENTS.md` 字节数 | 18,318 B（preset 上限 65,536 B；旧版 204,700 B 会截断） |
| 体检文本 | `status` 16,209 B / 160 行；`check` 685 B / 9 行（各保留 2,722 条重复快照总数；`--all-warnings` 仍为 308,533 / 282,137 B） |
| `node tools/academic_data_ops.js check --json` | exit 0，`ok=true`，errors 0；归档 123 能力 / 152 文件 / 31,195 条；v2 31,142 / legacy 53；重复快照 WARN 2,737（非错误） |
| `node tools/academic_data_ops.js status --json` | catalog 127；sources 44：enabled 36 / excluded 8 / pending 0 / blocked 0 |
| `npm test` | 569 项全部通过（原 525 + 新增 44：coverage 3、read_model_v3 3、quant_lake 9、A3 新能力映射 1、source_candidates 1、enhanced quant 27） |
| `npm run api:docs:check` / `npm run data:docs:check` / `npm run docs:coverage:check` / `npm run docs:candidates:check` | exit 0，生成文档/覆盖台账/候选文档与代码一致 |
| 免 Key 候选 / 派生评估 | `config/public-source-candidates.json`：3 候选全部 `authorization=null`、`enabled=false`、`license_status=unverified`；7 个无真实源能力的 local_derivations 状态（needs_definition/needs_field_check/blocked_no_licensed_source）；未接入、未抓取 |
| 量化读模型基准 | `tools/quant_benchmark.js --runs 20`：9 条只读查询，各自 1 warmup + 20 次；单进程总中位 211.61 ms；仅基准不代表生产 SLA |
| DuckDB 读模型 | v3：9,907 → 30,677 → 30,805 → 30,825（catalog 变更后全量）→ 30,835 → 31,195（增量，1,460 ms，46,936,064 B）；`read_model verify` PASS checked=380 failures=0 fallbacks=0 |
| 量化湖 | `data-lake`（11 数据集）：instruments 51、trade_calendar 31、bars_daily_raw 5、adj_factors 5、macro_obs 2,020、valuation_daily 60、index_membership 1,200、etf_daily 55（55 天有同日净值/折溢价）、etf_holdings 300（完整篮子，权重合计 100%）、index_daily 5、fundamentals_pit 219（公告日非空 219）；verify/build/query 通过 |
| 数据副作用 | 本轮只读 `data/`；未聚合、未发布生产、未 `git push` |

证据与完整计划见 `docs/agent-optimization-plan-20261225.md` 与 `docs/agent-optimization-20261225.md`。

## 调整与扩展

- 改数据访问 API/MCP：编辑 `src/data_access.js` / `api/server.js` / `mcp/server.js` / `api/openapi.js`，同步 `docs/api/*.md`，运行 `npm run api:docs` 重新生成 `openapi.json`、`capabilities.md`，再跑 `npm test` 与 `npm run api:docs:check`。
- 改契约/来源配置：运行 `npm run data:docs` 重新生成数据字典，并跑 `data:docs:check`。
- 改生产发布脚本或后台服务：更新 `docs/aliyun-production-release.md`，本地验证后由用户明确指令再发布；发布后复核 `status`、双冒烟、读模型 verify 并留证据。

## 生产发布（2026-12-25 文档对齐）

- **目标**：`root@47.116.72.228:/opt/academic-research`（Alibaba Cloud Linux 3，Node v22.13.1）；API `academic-research-api.service`（`127.0.0.1:8787`，4 worker，`--require-key`，`--rate-limit-per-minute 60000`）；管理后台 `academic-research-admin.service`（`127.0.0.1:8766`，`--cookie-secure`，`/etc/academic-research/admin.env` root 600）；nginx `https://lifanjie.cn/academic-api/` 与 `https://lifanjie.cn/academic-admin/`。同机 `dashboard.service`(8008)、`zhidaapi-site.service`(8765) 不得受影响。
- **发布命令**：`git commit`（干净 HEAD）→ `node tools/release.js deploy`（本地门禁 → 构建代码 + `data/` 归档 + `logs/api_keys.json` 哈希库的 sha256 包 → scp 校验 → 远端备份/解压 → `npm ci` → `check` → 生产机 DuckDB 读模型 build/verify → systemd 双服务 → nginx 双路由 → `deploy/prod_smoke.js` 一次性 Key 立即撤销 + `deploy/prod_admin_smoke.js` + `deploy/prod_python_smoke.js`）→ `node tools/release.js status` 复核；异常 `node tools/release.js rollback`。
- **数据策略**：首次发布随包携带本地 `data/`；后续默认保留生产 `data/` 与 `logs/`，仅用户明确要求覆盖时用 `--sync-data`（覆盖前自动备份 `/opt/academic-research-backup-<ts>`）。`verify-data` 只读核对；`sync-data` 做远端子集守卫、备份、归档 check、读模型 build/verify、重启 8787/8766 与双冒烟。`.cache/readmodel` 不可跨机复制，必须在生产机重建。
- **全量历史**：`node tools/download_full_history.js --out .cache/history-full --latest false --json`（只读 API 导出 + `mirror_manifest.json` + sha256/行数核对，并调用 `verify_history_mirror`）；独立核对 `node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json`。
- **Agent 更新**：已安装 bundle 通过 junction 指向本目录；本轮已更新 persona、`AGENTS.md`、skill、README 与 package 版本 `1.3.0`。已有会话需新开会话验证新 persona 与 plan-mode；本轮未执行生产 deploy 或 git push。
- 完整流程、生产现状与历次证据见 [`docs/aliyun-production-release.md`](../../docs/aliyun-production-release.md)。
