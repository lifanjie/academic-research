# academic-research（学术研究数据存储与多源聚合项目，D:\academic-research）

面向学术研究的本地数据存储、归一化与多源聚合框架。**仅使用合成样例数据（synthetic）或条款明确允许学术/个人研究用途的开放许可数据（open-licensed）**；不包含、也不接受任何未授权数据源的抓取代码。

> **重建说明（2026-12-19）**：本文件在 2026-12-19 因一次过宽的临时全局数字替换事故受损（旧版数字文本不可靠）。经用户明确同意，已人工重建为干净版本；历史轮次证据以 `reports/` 中的各轮报告、`reports/ashareapi-pro-field-coverage-20261218.json` 与命令输出为准。事故记录见 `reports/round125-doc-corruption-incident-20261219.md`。

## 合规边界

- Provider 准入仅允许 `synthetic`（合成样例，无网络）或 `open-licensed`（必须提供 `authorizationRef` 指向项目内许可条款/文件）；
- 未授权源、需要绕过限流/访问控制/验证码/反爬的源一律拒绝；
- 不复制/再分发未授权数据；不宣称交易所/L2/行情源官方授权；开源库代码许可证不等于底层数据许可；
- 合成样例必须保持 `data_status="sample"` 及免责声明，不得当作真实行情/财报/新闻；
- 不提供投资建议、不荐股、不承诺收益；输出标注「仅为学术研究数据整理，不构成投资建议」。

## 目录结构（主要）

| 路径 | 说明 |
|---|---|
| `AGENTS.md` | 项目运行手册（数据契约、合规红线、操作流程、汇报格式） |
| `src/catalog.js` | **数据契约唯一来源**：96 个能力的字段、单位、主键、默认参数、记录结构 v2 |
| `src/archive.js` / `src/cache.js` | `LocalArchive`（JSONL + manifest，损坏 fail-closed）与 `FileCache` |
| `src/integrity.js` | 归档完整性/质量检查、synthetic 字段契约检查 |
| `src/data_access.js` | 只读数据访问核心（归档查询、provider 样例、目录/状态） |
| `src/aggregator.js` / `src/service.js` | 聚合、合规门禁、统一信封、缓存 TTL |
| `src/source_router.js` | 多源容灾 failover 与交叉校验；策略在 `config/source_policy.json` |
| `src/akshare_provider.js` / `scripts/akshare_bridge.py` | 优先源 AKShare Provider 与白名单 Python bridge |
| `src/easyquotation_provider.js` / `scripts/easyquotation_bridge.py` | easyquotation（腾讯实时快照）备用/补充通道（aShareSpot，含五档深度与腾讯估值/涨跌停/量比/委差字段） |
| `src/synthetic_provider.js` | 合成样例 provider（全部 92 个能力，`data_status="sample"`） |
| `src/baostock_provider.js` 及其他 `*_provider.js` | BaoStock、World Bank、BIS、ECB、Eurostat、OECD、BoE、U.S. Treasury、BoC、RBA、SNB、BOJ、Fed、Norges Bank、StatCan 等已启用开放源 |
| `tools/academic_data_ops.js` | 运维 CLI：`status` / `check` / `catalog` / `sources` / `aggregate` / `fetch` / `crosscheck` / `healthcheck` / `report` |
| `config/data_sources.json` / `config/source_policy.json` | 来源清单/合规状态与容灾/交叉校验策略 |
| `licenses/` | 外部数据源许可原文与项目使用边界记录 |
| `data/` | 本地归档与日志（**不要手改**；只经 CLI/Aggregator/LocalArchive 写入） |
| `api/` / `mcp/` / `docs/api/` | 只读 HTTP REST（默认 `127.0.0.1:8787`，仅回环）与 MCP server（stdio + Streamable HTTP `POST /mcp`）及生成的 API 文档 |
| `admin/` | 后台管理（7 个模块：数据总览、数据目录、归档数据、数据质量、接口文档、数据源与聚合、日志；密码强制/Cookie/CSRF/CSP，无会员管理） |
| `docs/` | 数据字典（自动生成）、来源覆盖、合规评估与字段覆盖文档 |
| `reports/` | 各轮审计/实验/实现报告与机器可读证据 |
| `.dsh/skills/academic-data-focus/SKILL.md` | 数据聚焦 agent 操作手册（skill `academic-data-focus`） |

## 常用命令

```powershell
# 只读体检（先做）
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check --json
node tools/academic_data_ops.js catalog --json
node tools/academic_data_ops.js sources --json

# 测试与文档一致性
npm test
npm run api:docs:check
npm run data:docs:check

# 只读取数/交叉校验（不写归档）
node tools/academic_data_ops.js fetch quote --params '{"code":"sh600519","limit":5}' --json
node tools/academic_data_ops.js crosscheck aShareSpot --sources akshare,easyquotation --json

# 写入归档（仅经受控 CLI；试验优先用 --data-dir 指向临时目录）
node tools/academic_data_ops.js aggregate quote --failover --data-dir "$env:TEMP\academic-focus-trial"

# 后台（手动提供临时强密码，仅回环 127.0.0.1）
$env:ACADEMIC_ADMIN_PASSWORD = "<临时强密码>"
node admin/server.js --host 127.0.0.1 --port 8766
```

- 归档写入只走 `aggregate`/`Aggregator`/`LocalArchive`；**不手改** `data/` 下 JSONL、`manifest.json`、`aggregation_log.jsonl`、`admin_audit.jsonl`。
- `LocalArchive` 对损坏 manifest fail-closed；`open-licensed` 记录需 `authorization_ref` 指向项目内许可文件。
- 数据 API/MCP 只读且只绑定回环地址；可选 Bearer token 不写入文件/报告/终端回显；不增加写入/聚合/删除工具；归档查询默认 `latest=true`。

## 当前基线（2026-12-19；以命令与 JSON 为准）

- **权威覆盖矩阵**：`reports/ashareapi-pro-field-coverage-20261218.json`（Markdown 版 `docs/ashareapi-pro-field-coverage.md` 已重建为摘要；完整台账见 `reports/round131-clean-endpoint-ledger-20261219.md`）。
  - 端点 91、字段行 **1367**；显式映射 **851**、未映射 **516**。
  - 未映射中 derived/platform 类 **199**（非外部数据源），数据源型约 **317**（finance/finance-batch 各 24、etf 76 为最大）。
  - 端点状态：partial 48、covered 11、partial_schema 4、gap_candidate 2、gap_unlicensed 0、derived 8、platform 10、platform_derived 6、derived_candidate 2。
  - 最近落地：`industryPe`（第 91 个能力，巨潮行业静态 PE 12 字段）、`financeSheet`（第 92 个能力，同花顺三表长表 10 字段）、`etfPcf`（第 93 个能力，ETF 申购赎回清单 17 字段）、`financeIndicator`（第 94 个能力，AKShare 财务分析指标 23 字段）、`etfThsSpot`（第 95 个能力，同花顺 ETF 净值快照 16 字段）、`financeKeyIndicator`（第 96 个能力，同花顺财务关键指标 10 字段/24 metrics）、easyquotation 腾讯快照字段（aShareSpot 41 字段 → snapshot 31/35、snapshot-batch 30/34）、etfPcf（`etf` prlistDate→trade_date、prlistCashBalance→cash_difference、prlistMarketVal→component_market_value）＋etfThsSpot（nav/unitNav/navChange/navChangePct/purchaseStatus/redemptionStatus；etf 43/119、unmapped 76）、orderbook 五档（easyquotation，orderbook 30/30；仍仅指定 code 实时）、technical chip 派生代理 4 字段（chip 8/8、chip-batch 7/7；派生近似）、finance/finance-batch 各映射 143/167（FINANCE_METRICS 42 指标；另 financeIndicator 23 字段、financeKeyIndicator 24 metrics；financeSheet TTM/毛利率/净利率/主营利润比重派生）。
- **归档体检** `node tools/academic_data_ops.js check --json`（最近复核 exit 0、ok=true）：
  - archive caps 90（有归档记录的能力数；catalog/provider capabilities 92）、files 116、parsed 9827、schema_v2 9774、legacy 53、duplicate_snapshots 2722、errors 0、provider checks 92；
  - open-licensed 9659、synthetic 168、akshare 5275。
- **测试**：`npm test` 326/326 通过；`api:docs:check`、`data:docs:check` exit 0。
- **当前来源**：synthetic、akshare、easyquotation 及多个已启用的开放许可宏观/金融来源（见 `docs/source-coverage.md` 与 `config/data_sources.json`）；未授权/无许可源保持禁用。

## 数据访问 API / MCP（只读）

- HTTP 默认 `127.0.0.1:8787`；REST `/api/v1/*` 与 MCP Streamable HTTP `POST /mcp`；MCP stdio `npm run mcp`。
- 规范文档：`docs/api/openapi.json`、`docs/api/capabilities.md`（由 `npm run api:docs` 生成，`api:docs:check` 校验）。
- 数据字典：`docs/data-dictionary.md` / `.json`（由 `npm run data:docs` 生成，`data:docs:check` 校验）。

## 已知限制与未完成项

- **auction 0/4**：历史无合规非 EM 源；前瞻采集需交易日 9:15–9:25 用 easyquotation/Tencent 验证是否含竞价位/量/阶段（历史不可回溯）。
- **sector-valuation 余 31**：仅 CNINFO 行业静态 PE（industryPe）部分替代，静态 PE 不等价 PeTTM/PB/PS/PCF/DivTTM/历史分位/前周月季年值；已映射 name/EndDate 两条身份/日期语义字段。
- **fund-short 余 6**：ShortAmount/ShortRatio/ShortShares/code/name/SecuCode；HKEX 每日卖空数据官方产品为付费订阅（页面标价 HK$750/月），XOOMAR/FINRA 聚合数据集不等价/条款需评估，未找到免费无需书面授权公开源。
- **dehydrated 余 4**（type/id/img/preview，版权/未授权）、**industry-chain 余 1**（主题代码）；已映射 title/publish_time→researchReport、主题名称→conceptSummary（语义近似）。
- **finance/finance-batch 各余 46**：多为 TTM/比例/特殊项目（EBIT、FCFE、FCFF、ROE/TTM、MainIncomePS 等）；现有 AKShare abstract 与同花顺三表无可直接匹配指标；MainIncomePS 因口径不一致已撤销映射。
- **etf 余 85**：估值/规模/净值/费率/分红/持有人/换手率等；已探测候选 AKShare `fund_etf_pcf`（510300 返回 300 行/16 列），尚未实现 etfPcf 能力。
- 其他 partial：hot 15、snapshot/snapshot-batch 各 4（status/speed/outer_vol/inner_vol）、lhb 8、fund-flow 7、fund/fund-batch 各 6、sector 5、calendar 9 等。
- 文档事故：README、SKILL、docs/ashareapi-pro-field-coverage.md 已按用户同意重建为干净版本；旧的逐年历史数字不再作为证据，详见 `reports/round125-doc-corruption-incident-20261219.md`。

## 变更历史（重建摘要；证据在 reports/）

- **2026-12-19 round 108–135**：新增 industryPe；新增 financeSheet 并扩展三表；FINANCE_METRICS 28→42；finance/finance-batch 各映射至 121/167；easyquotation 腾讯快照字段扩展至 aShareSpot 41 字段并映射 snapshot/snapshot-batch；gap_unlicensed 归零；登记 THS 利润表/ETF PCF 候选；更新 source-coverage 基线；生成 round129 干净摘要、round131 全端点台账、round133 审计等。
- 更早轮次（round 1–107）逐轮证据保留在 `reports/`；本 README 不再复制旧版受损数字文本。

仅为学术研究数据整理，不构成投资建议。
