# 端点核对、P0 历史底座与本地量化查询实施记录（2026-12-25）

> 仅为学术研究数据整理，不构成投资建议。本轮未发布生产、未 push、未接入专业版数据落盘。

## 1. 已交付

### 1.1 ashareapi 端点/字段边界

- `tools/ashareapi_audit.js snapshot` 抓公开端点页、专业版权益页、OpenAPI 与条款元数据，生成 `config/ashareapi-contract.json` 与 `docs/ashareapi-contract-audit.md`。
- 官方 116 个文档端点全部合并：6 个免费数据 GET、37 个标准版已有、32 个专业版解锁、24 个机构版专属、17 个平台/协议/写入；官方免费标签共 10 个，其中 4 个是模型/挑战/文档/健康等平台项。专业版权益页列出 91 个，其中 75 个为非平台 GET 数据端点。
- 覆盖台账从 91 扩到 116 端点。随后用运行时注入的专业版 Key 执行 57 个最小只读元数据探针（17 个高成本/批量/回测端点与 1 个需真实研报 ID 的端点跳过）：38 个端点实际观测到字段结构、13 个返回成功但夹具未提供可列字段、2 个为合法空结果、4 个未取得结构（3 个网络/超时、1 个/industry-chain 夹具语义失败）。共新增 **500 个候选字段**，台账字段数 1,367→1,867（mapped 932 / derived 132 / candidate 694 / unavailable 8 / platform 101）；观测到字段不自动升级为 mapped。报告见 `docs/ashareapi-field-audit.md`。
- 探测用 Key 只在进程内存/环境变量中使用，未写入文件或日志；报告只存端点、字段路径/数量、行数、耗时、用量。用量 `total_calls` 71,327→71,665（增 338）、剩余 428,335；探测结束后持续通过 `ASHAREAPI_PRO_KEY_FILE` 或环境变量注入，不接受命令行密钥。单次夹具未出现字段不等于文档字段不存在，不删除文档字段。
- 免费端点只登记为 `ashareapi_keyless`（`terms_restricted`、`authorization=null`、`enabled=false`）：服务条款允许个人自用研究，但禁止再分发/向第三方提供，不能当作开放许可 Provider。
- 公共候选实际核对：SEC webmaster-faq 与 CFTC OpenData 均返回 HTTP 403，未绕过；Nasdaq Short Interest 页面说明批量文件需订阅后 SFTP，且只有滚动 12 个月。三者均未授权、未启用、未抓数据。

### 1.2 P0 开放许可历史底座

- 新增 `instruments_history` 数据集与 BaoStock `stock_basic_all` 受控 action：真实取得 5,570 只股票（sh 2,470 / sz 3,100；来源未返回北交所，未用其他源填补），含可得退市 `outDate`。
- `trade_calendar` 从 31 行扩到 **13,507 行**（1990-01-01 至 2026-12-24，来源 BaoStock，open-licensed）。
- 新增 parts-v2：`data-lake/parts/` 追加不可变 Parquet，manifest 记录 parts/logical snapshots；旧整版文件、旧 DuckDB 快照不自动删除，`verify` 同时校验 part 哈希/行数/跨 part 主键唯一性与保留的旧文件。
- 新增 `p0 prepare/plan/run/status`。`run` 以 `manifest.coverage` 续传，原始与后复权按 10 年窗口分段（同源、同区间、不复权 `adjustflag=3`；hfq 因子由 `adjustflag=1/3` 收盘比得到），失败/超时即停并将已抓成功的 pending batch 落为 part；coverage 是“已请求检查”的区间，不虚增空数据行。
- **真实进度：已覆盖 66 / 5,570 只，共 392,971 条原始日线与 392,971 条复权因子，各 9 个 part。** 多轮中断/恢复中，`sh600016` 曾在单次长区间超时，改为 10 年分段后在后续恢复成功；`sh600018` 曾遇来源 `BAOSTOCK_LOGIN_FAILED/网络接收错误` 后恢复成功，未跳过任何代码。最近一批 20 只以 `MAX_CODES` 正常暂停，剩余 5,504 只，按 10 年分段估计还需 44,032 次上游请求；BaoStock 默认预算 40,000/日，即使无超时也至少跨日。
- 新增 `quant_coverage` 对账：应抓交易日按“交易日历 ∩ 上市区间”估算；只有已请求 raw+adj 的代码才算数据完成度。它曾发现 `sh600015` 单次读取在 2020-03-02 截断，`p0 repair --start 2020-03-03` 仅补缺失尾段 1,655 行，随后该代码预期 5,655 / 实际 5,655 行。当前 66 个已请求代码预期 392,971 / 实际 392,971，0 个已请求代码存在日历差异；其余 5,504 是 `not_requested`，不当作数据缺口。
- 真实 verify：通过，errors=0，13 个数据集（新增 instruments_history）。真实 build：17,575,936 B DuckDB，快照 `snap-20261225-141726436-aa30ef1c`；当前覆盖代码的日线实际日期范围 1998-01-22 至 2026-12-24。
- 查询读取不访问上游；BaoStock 截至检查的使用量为 547 / 40,000 请求。

### 1.3 本地量化查询接口

- `/api/v1/quant` 与 MCP 新增 `quant_status`、`quant_query`、`quant_batch_query`；旧 `quant_fetch` 成为字段化兼容入口，`quant_catalog/factor/screen/backtest/validate/research` 保留。
- `quant_query`：数据集/字段/过滤/排序白名单、参数绑定、日期与代码过滤、`limit` 1–1,000、快照绑定游标、显式 `adjust=raw|hfq|qfq`、单位与 `coverage` 元数据。HTTP/MCP 不接受任意 SQL；原始 SQL 仍限本机 CLI。
- 连接池按快照拆分，worker 默认 4 连接、最多 3 个快照池；有界队列、等待/执行超时与中断。旧 DuckDB 文件保留，分页游标跨快照明确拒绝；查询失败/超时返回带状态码的错误，不回退上游。
- `quant_screen` bars/valuation/events 下推到 800 天窗口并按代码过滤，fundamentals 保留公告日 PIT 过滤；避免把全市场历史整表读入 Node。调整视图由同快照因子派生，缺少因子的行不返回、不回退原始价。
- 并发实测（64 客户端 × 15 秒，真实回环 HTTP）：**7,339 请求、489.27 req/s、0 错误；p50 154.30 ms、p95 189.74 ms、p99 214.53 ms、max 319.93 ms**，全部响应属于固定快照 `snap-20261225-141726436-aa30ef1c`，读取上游请求 0。该结果基于 66 只/392,971 行样本（并发脚本随机取样上限 50 只，历史库实际 66 只），不是全量或生产 SLA。

## 2. 验证与证据

- `npm test -- --test-reporter=dot`：exit 0，**582 通过 / 0 失败 / 0 跳过**（新增审计 5、回填 2、查询服务 4、覆盖/修复 2；package.json 已纳入）。
- `npm run api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check`：全部 exit 0。
- `node tools/ashareapi_audit.js check`：exit 0，116 端点 / 可探测专业版 GET 75；该命令检查公共契约，字段实测覆盖以 `docs/ashareapi-field-audit.md` 与台账的 `latest_probe` 为准。
- `node tools/academic_data_ops.js check`：exit 0；归档 152 文件 / 31,195 条，errors=0，重复快照 WARN 2,737 非损坏。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，errors=0。
- `git diff --check`：exit 0。
- 证据：`reports/evidence/p0-backfill-20261225.json`（首批 7 只，30,583 行）、`p0-backfill-pilot-20261225.json`（再 7 只，72,948 行，sh600016 曾超时）、`p0-backfill-pilot2-20261225.json`（分段探索）、`p0-repair-sh600015-20261225.json`（补尾段并再取得 sh600016/sh600017，85,820 行）、`p0-backfill-resume3-20261225.json`（再 5 只，113,809 行）、`p0-backfill-resume4-20261225.json`（再 15 只，191,372 行）、`p0-backfill-resume5-20261225.json`（再 10 只，259,720 行）、`p0-backfill-resume6-20261225.json`（再 20 只，392,971 行、MAX_CODES 正常暂停）、`quant-coverage-p0-final-20261225.json`、`quant-verify-after-p0-resume6-20261225.json`、`quant-build-after-p0-resume6-20261225.json`、`quant-loadtest-20261225.json`、`reports/ashareapi-field-audit.json`（57 项元数据探针；`docs/ashareapi-field-audit.md` 为可读版）。

## 3. 未完成与阻塞

1. **字段实测已有结果，但并非全部端点/参数分支**：57 个低风险 GET 元数据探针完成，17 个高成本/批量/回测端点和 1 个需真实研报 ID 的端点未探测，4 个探针因网络/夹具未取得结构；新增 500 字段仅为 candidate，需真实来源映射与口径验证后才能转 mapped。Key 已用后未保存；如继续探测，使用运行时环境变量或仓库外文件，不在报告/命令中复用明文。
2. **P0 全量未完成**：66/5,570 已发布，剩余 5,504；`p0 run --as-of 2026-12-24 --batch-size 20` 可继续续传。来源在恢复后已成功响应，但受串行/最小间隔/历史响应时间以及每日预算约束，全市场仍是跨日/多日任务；本轮在 `MAX_CODES` 上限处正常暂停，不能把部分回填说成完成。
3. **外部免 Key 候选未接入**：SEC/CFTC 的公开访问被 403 拦截，Nasdaq 批量文件需订阅；需要用户提供可合法访问的许可/渠道并确认字段范围后另立实现。
4. **后续层级未做**：ETF/指数/PIT 财务/估值/事件的全历史系统回填属于 P0 之后；生产发布、定时任务、跨机湖泊同步未执行。
