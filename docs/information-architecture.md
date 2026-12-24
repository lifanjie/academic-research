# 后台信息架构（academic-research 管理后台）

本文档描述 `admin/` 后台的**信息架构**：面向谁、回答什么问题、模块如何组织、页面与 API 如何对应。数据层与记录结构见 [`data-architecture.md`](data-architecture.md)。

## 1. 设计目标与原则

| 原则 | 落地方式 |
|---|---|
| 先回答“现在是否可信” | 默认进入「数据总览」，首屏给出完整性摘要、数据规模、结构计数与最近活动 |
| 数据先有字典再使用 | 独立「数据目录」，列出能力字段、单位、主键、默认参数与归档规模 |
| 只读浏览与写入动作分离 | 浏览/筛选/质量核验为只读页；唯一的数据写入动作集中在「数据源与聚合」页（只读健康巡检与容灾拓扑也在该页，但不写归档） |
| 与运维 CLI 同源 | 数据目录来自 `src/catalog.js`，质量检查来自 `src/integrity.js`，避免后台与 CLI 口径漂移 |
| 接口可查阅 | 独立「接口文档」模块，分 HTTP 与 MCP 两个子页签，直接展示端点/工具/参数与原始 Markdown 文档 |
| 证据可追溯 | 归档表格展示 `source / authorization / authorization_ref / batch_id / schema_version / data_status` |
| 调用可观测 | 聚合批次记录来源明细（`source_details`）；数据 API/MCP 调用写入调用日志并在「日志」模块筛选查看 |
| 合规可见 | 顶部固定声明：归档可能包含合成样例与开放许可来源、不构成投资建议；开放许可来源必须带许可引用 |
| 本地优先与最小权限 | 仅回环监听、强制密码、HttpOnly Cookie、CSRF、CSP；无会员管理 |

## 2. 用户与核心任务

| 角色 | 典型任务 | 主要模块 |
|---|---|---|
| 学术研究者 | 了解有哪些数据能力、字段与单位；浏览归档记录；确认数据是合成样例 | 数据总览、数据目录、归档数据 |
| 数据维护者 / data-focus agent | 检查归档完整性；定位错误/告警；执行合成样例聚合；核对来源与批次；查看 API/MCP 调用日志 | 数据总览、数据质量、数据源与聚合、日志 |
| 外部系统开发者 | 查阅 HTTP 与 MCP 接口、参数、示例与原始文档 | 接口文档 |
| 审计者（离线） | 以 CLI `check` / `catalog` / `report` 与后台页面互相核验 | 数据质量、归档数据、日志 |

## 3. 站点地图

```
登录
└── 数据总览（默认，#overview）
    ├── 数据目录（#catalog）
    ├── 归档数据（#archive）
    ├── 数据质量（#quality）
    ├── 接口文档（#docs）
    ├── 数据源与聚合（#sources）
    └── 日志（#logs）
```

顶部导航固定 7 个模块，按钮使用 `role="tab"` / `aria-selected`，支持 URL hash 深链（登录后恢复当前模块）。

## 4. 页面规格

### 4.1 登录

- 唯一入口：管理密码（来自服务端环境变量 / 参数，不写死、不在页面展示）。
- 成功后展示应用；会话失效（401）自动回到登录态。
- 无用户名/会员概念，页面不出现会员管理入口。

### 4.2 数据总览（`#overview`）

| 区块 | 内容 | 数据来源 |
|---|---|---|
| 完整性提示条 | 通过/未通过、错误数、告警数 | `quality`（同 `check`） |
| 关键数字 | 实际解析记录、能力数、归档文件、重复快照、结构 v2 记录、历史结构记录、API/MCP 调用日志条数 | `archive` + `check.archive.summary` + 日志摘要 |
| 覆盖与容灾摘要（第 28 轮新增） | 含 open-licensed 记录的能力数 / 83、仅合成样例记录的能力数、无任何记录的能力数；多源交叉校验能力数、仅自动切换、单源、等价指标组数 | `archive_coverage` + `resilience_summary`（与 `/api/sources` 同口径） |
| 数据流与职责 | 数据源 → 聚合 → 归档 → 核验四步说明 | 静态文案（与架构一致） |
| 最近活动 | 最近 6 条聚合/管理/调用操作 | 聚合日志 + 管理审计日志 + 调用日志 |
| 声明 | 学术研究用途、可能的合成样例/开放许可来源、不构成投资建议 | 固定文案 |

空数据状态：尚无 `manifest.json` 时显示「未初始化/空归档」黄色提示而非红色故障，质量页用 INFO 说明，并引导到「数据源与聚合」执行聚合。

### 4.3 数据目录（`#catalog`）

- 一个能力一张卡片：名称、`capability` id、所属域、描述、授权/状态徽标、主键、默认参数、归档记录数、最近归档时间。
- 字段表：字段名、类型、单位、说明；`hot` 额外展示 `stock / article / sector` 三种字段变体。
- 页面底部展示「归档记录结构 v2」字段表（与 `src/catalog.js` 的 `RECORD_SCHEMA_FIELDS` 对应）。
- 页面只读；修改数据契约必须改代码并跑测试。

### 4.4 归档数据（`#archive`）

- 筛选：能力（目录动态生成）、来源、数据状态、关键词（匹配 key / source / batch_id / 值 JSON 等）。
- 分页：服务端 `offset` + `limit`（默认 50，最大 500）；展示当前区间与总数。
- 表格列：归档时间、能力（中文名 + id）、key、来源、授权（`authorization`，有许可引用时在下方展示）、批次（`batch_id` + `schema v2/legacy`）、数据状态、值（`details` 展开格式化 JSON）。
- 空状态：提示可到「数据源与聚合」执行聚合；错误状态通过 toast 呈现。

### 4.5 数据质量（`#quality`）

- 概览数字：整体检查、归档错误、告警、重复快照、v2 / 历史结构记录、已解析记录、归档文件。
- 问题列表：ERROR（红）与 WARN（黄）逐条展示，含具体文件与行号；无问题时有明确空状态。
- 按能力一致性表：manifest 声明数、实际解析数、文件数、重复快照、legacy / v2 数、来源计数、授权计数。
- Provider 契约表：83 个能力（含 hot 三种变体）的字段顺序/字段集是否与数据目录一致。
- 日志可解析性：`aggregation_log.jsonl` / `admin_audit.jsonl` / `logs/api_calls.jsonl` 是否存在、条目数、非法行数、最后时间。
- 检查失败时页面仍返回 HTTP 200，便于展示明细；认证失败才是 401。

### 4.6 数据源与聚合（`#sources`）

- 数据源列表：名称、授权类型、状态、`data_status`、能力、说明；由 `src/provider_loader.js` 按 `config/data_sources.json` 加载的已启用 provider（当前 24 个：`synthetic` + 23 个开放许可来源，含 AKShare 主通道与各备用/交叉校验通道、BaoStock、easyquotation 备用与各官方宏观源；以 `/api/sources` 实际返回为准）。
- 外部数据源与授权状态：展示 `config/data_sources.json` 全部来源（`source_registry`）的状态（已启用/待启用/待授权/已排除/阻塞）、授权与许可文件、计划能力、阻塞项；Tushare 已排除。
- 开放许可提示：AKShare 已接入（学术研究声明 + 用户确认）；新增必须提供 `authorizationRef`。
- 多源容灾与交叉校验（2026-12-17 新增；第 26 轮补充等价指标组展示）：来自 `/api/sources` 的 `resilience` —— 每个策略能力一行：`order` 候选（标注已加载/未加载）、`crosscheck` 候选、`fields_filter`、`equivalents`（指标等价投影组：id、单位、组级容差、成员 source/indicator/period_transform/value_transform/min_observations；仅用于交叉校验、不改写归档行）、容灾状态徽标（多源交叉校验 + 自动切换 / 仅自动切换 / 单源 / 无已加载源）与 summary 计数（含 `equivalents` 覆盖能力数与 `equivalent_groups` 组数）；策略与 `config/source_policy.json` 同源（`policy.params` 随响应返回），synthetic 不计入备份。当前 macro 为 crosscheck 模式并带 8 组等价指标（含 `policy_ch_snb_policy_rate_month_end`：snb:policy_rate ↔ bis:CH:policy_rate；`policy_cn_lpr_1y_month_end`：akshare lpr_1y（month_end）↔ bis:CN:policy_rate）。
- 最近多源健康巡检：展示 `latest_healthcheck`（`reports/healthcheck-*.json` 最新一份）的保存时间、summary 与逐能力结果（状态、可用源、重叠/匹配主键、比较字段、差异数、字段过滤；有 `equivalents_applied` 时在状态列下方显示「等价组 N 个」；有 `sources_failed` 时显示「失败源：source（error_code）」，summary 文案显示「部分源失败 N」）；「运行多源健康巡检（只读）」按钮 `POST /api/healthcheck`（CSRF、忙时禁用、通常 1–2 分钟，上游超时更久，实测约 1.3–4.6 分钟），结果落盘快照并写管理审计日志 `action=healthcheck`；不写 `data/` 归档。
- 能力清单：id、名称、域、provider、状态、归档记录数（与数据目录一致）。
- 聚合数据来源：标题下方显示**归档真实覆盖**（来自 `/api/sources` 的 `archive_coverage`：`capabilities_with_open_licensed/capabilities_total`、仅 synthetic 数、无记录数，以及未含真实记录的能力列表；当前 83/83 含 open-licensed 记录）；表格按能力 × 来源汇总归档记录（记录数、独立 key 数、授权及 `authorization_ref`、data_status、最近归档、结构版本分布）。归档覆盖 ≠ 多源备份覆盖（后者看 `resilience`）。
- 最近聚合批次：来自聚合日志的时间、能力、batch_id、模式、记录数、来源明细 / 尝试（`source_details`，兼容旧日志的来源名称；failover 批次追加 `attempts` 序列 `source→ok/失败(error_code)` 与「已自动切换」标记；失败来源显示 `error_code`）、冲突数、归档文件。表格为 8 列：时间、能力、批次、模式、记录数、来源明细 / 尝试、冲突、文件；模式列：`mode==="failover"` → 「多源自动切换」、`"failover-no-policy-all-sources"` → 「全源聚合（该能力无 order）」、未记录 `mode` → 「默认聚合（未记录模式）」。
- 界面中文显示（第 36 轮，仅展示层）：表头与枚举按中文展示——「数据状态 / 授权类型 / 能力标识 / 提供方 / 主键 / 结构版本」；`open-licensed`→开放许可、`synthetic`/`sample`→合成样例、`licensed`→开放许可、`legacy`→历史结构、`synthetic-implemented`→合成样例已实现、`period_transform`/`value_transform`→月均值/月末值/取倒数；日志详情键名→记录/冲突/来源/文件/批次/状态/错误码/毫秒，动作→聚合/登录/登出/健康巡检。**HTTP API 字段名、查询参数与枚举值保持英文契约不变**。页面「最近多源健康巡检」说明：可手动执行，或由 DSH 计划任务每日 08:30（Asia/Shanghai）自动执行 `healthcheck --write --json`（任务 `schedule-02233d56-2bfd-4ea1-823f-8287ee364aef`，首次 2026-12-18 08:30 起）。
- 唯一写操作区：选择能力（全部或单个）+ 可选「多源自动切换（failover）」复选框，执行「合规聚合 → 归档到本地」（加载已启用 Provider，含 synthetic 与开放许可来源），带忙时禁用与结果提示；failover 时按 `order` 顺序自动切换、只归档实际成功源、结果展示是否发生切换与失败能力。
- 说明文案明确：聚合会追加记录、更新 manifest、写聚合日志；不代表真实数据。

### 4.7 接口文档（`#docs`）

- 顶部概要：HTTP 默认地址、鉴权说明、MCP 协议版本、合成样例声明。
- 两个子页签：
  - **HTTP 接口**：从 OpenAPI 规范生成的端点卡片（方法、路径、说明、是否公开、参数表）＋ OpenAPI JSON 入口 ＋ `http-api.md` 原始文档；
  - **MCP 接口**：协议版本、工具卡片（名称/说明/参数/只读标记）、stdio 与 Streamable HTTP 接入配置、`mcp.md` 原始文档。
- 更多文档：`README.md`、`external-integration.md`、`capabilities.md` 按需查看。
- 只读页面；文档内容来自 `api/openapi.js`、`mcp/server.js` 与 `docs/api/*.md`，避免与代码脱节。

### 4.8 日志（`#logs`）

- 类型筛选：全部 / 聚合（`aggregation`） / 管理端（`admin`） / 调用（`api_call`）。
- 表格列：时间、类型、动作、对象、说明；聚合日志展示记录数、冲突数、来源明细（`source_details`，旧日志回退来源名称）、文件、批次；管理端展示详情；调用日志展示传输（http/mcp_http/mcp_stdio）、状态/成功标识、耗时、错误码（若有）。
- 只读；默认最近 200 条。

## 5. API 与模块映射

所有 `/api/*` 除 `/api/health`、`/api/login` 外都需要会话 Cookie；非 GET 请求需要 `X-CSRF-Token`。

| 模块 | API | 说明 |
|---|---|---|
| 登录 | `GET /api/health`、`POST /api/login`、`GET /api/me`、`POST /api/logout` | 会话与 CSRF token |
| 数据总览 | `GET /api/overview` | 完整性摘要、归档计数、日志摘要、最近活动、声明；`archive_coverage`（归档真实覆盖：含 open-licensed 记录能力 / 仅 synthetic / 无记录）、`resilience_summary`（策略容灾摘要：crosscheck / failover_only / single_source / no_source / equivalents / equivalent_groups） |
| 数据目录 | `GET /api/catalog` | 能力目录（含归档数）、记录结构 v2、provider 信息 |
| 归档数据 | `GET /api/archive?capability&source&data_status&q&offset&limit` | 筛选 + 分页 + facets |
| 数据质量 | `GET /api/quality` | `check` 完整结果 + 日志可解析性 |
| 接口文档 | `GET /api/documentation`、`GET /api/docs/{name}`（含 `openapi.json`） | HTTP 端点/OpenAPI、MCP 工具与传输配置、Markdown 原始文档 |
| 数据源与聚合 | `GET /api/sources`、`GET /api/healthcheck`、`POST /api/healthcheck`、`POST /api/aggregate` | provider/能力清单、`source_breakdown`、`recent_batches`、`resilience`、`latest_healthcheck`、`archive_coverage`；只读健康巡检（结果写 `reports/healthcheck-*.json` 快照，不写归档）；聚合写入支持 `failover:true` 自动切换（后两者需 CSRF） |
| 日志 | `GET /api/logs?kind&offset&limit` | 聚合日志 + 管理审计日志 + API/MCP 调用日志 |
| 已移除 | `/api/members*` | 固定 404「会员管理功能已移除」 |

响应统一为 `{ ok: true, ... }` 或 `{ ok: false, error: { code, message } }`。

## 6. 状态、反馈与安全

- **加载**：各表格有「读取中…」或空状态占位；聚合按钮执行中禁用。
- **空归档**：尚无 `manifest.json`（或 manifest 存在但 0 条记录）时，总览与质量页显示黄色「未初始化/空归档」提示而不是红色失败；总览提供「去数据源与聚合执行合成样例聚合」按钮；归档页、聚合来源、最近批次、调用日志均有具体空状态文案（例如调用日志提示启动 API/MCP 后写入 `logs/api_calls.jsonl`）。
- **成功**：聚合完成后的 toast 与按钮旁状态文字；列表自动刷新。
- **错误**：请求失败 toast 提示；401 回到登录；质量页错误不阻止其他模块浏览。
- **安全**：密码强制；HttpOnly + SameSite=Strict Cookie；POST 需 CSRF；CSP 默认 `self`、无内联脚本；登录失败限流；静态资源白名单；不暴露会员接口；服务端不回显密码。
- **调用日志**：默认写入 `<project>/logs/api_calls.jsonl`（不属于 `data/` 归档）；记录传输、路径/工具、状态、耗时、错误码，不记录 Authorization/Cookie/token；API/MCP 可用 `--call-log` / `--no-call-log` 控制，后台默认读取同一路径。
- **响应式**：窄屏下工具栏换行、能力卡片单列、键值区单列；表格横向滚动。

## 7. 非目标与变更规则

- 不提供会员/用户管理、不提供开放许可源在线注册 UI、不对外网发布、不接未授权数据源。
- 不在页面直接编辑/删除归档记录；不提供“修复归档”按钮，发现损坏走 `check` 与受控代码流程。
- 数据访问 API/MCP 是独立于管理后台的只读接口（默认 `127.0.0.1:8787`），不在后台提供 token/访问管理页面；其信息架构见 [`api/README.md`](api/README.md)。
- 改导航、页面字段或 API 时同步更新：`admin/static/*`、`admin/server.js`、`test/admin.test.js`、本文件与 `AGENTS.md` / skill。
