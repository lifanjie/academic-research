# 数据架构（学术研究数据存储与多源聚合）

本文档描述归档数据的**数据架构**：数据流、能力契约、记录结构、manifest、来源/批次追溯与质量规则。页面与 API 的信息架构见 [`information-architecture.md`](information-architecture.md)。

## 1. 设计原则

- **单一数据契约**：能力、字段、单位、主键、默认参数、记录结构只在 `src/catalog.js` 定义；CLI、后台 API 与质量检查都从这里读取。
- **合规先于取数**：`ProviderService` 只接受 `synthetic` / `open-licensed`；后者必须带 `authorizationRef`。
- **可追溯**：每条记录保留来源、授权、授权引用、归档时间、批次、取数参数；`aggregation_log.jsonl` 以 `batch_id` 对应。
- **只追加，不静默覆盖**：JSONL append-only；多源同一 key 的冲突进入 `conflicts`，不覆盖历史。重复 `source+key` 是快照，不算损坏。
- **只读核验可复算**：`check` / 后台质量页只读，不自动修复、不伪造计数。
- **损坏时 fail-closed**：manifest 损坏时 `LocalArchive` 直接报错而不是重建覆盖；一批记录中任一条不合规时整批不写入。

## 2. 数据流与职责

```
Provider（synthetic / open-licensed）
  ↓ DataProvider.fetch()
ProviderService（授权门禁 + 可选缓存 + 统一信封）
  ↓
Aggregator（能力主键 keyFor + 多源对齐 + conflicts 检测）
  ↓ LocalArchive.append()
data/<capability>/<YYYY-MM-DD>.jsonl  +  data/manifest.json
  + aggregation_log.jsonl（batch_id / record_count / conflicts / archive_file / source_details / params）
  + logs/api_calls.jsonl（数据 API / MCP 调用日志，与归档分离）
  ↓ 只读
src/integrity.js  →  CLI check/status/report 与 后台 /api/quality、/api/overview
src/catalog.js    →  CLI catalog 与 后台 /api/catalog、/api/sources
src/data_access.js →  HTTP API（api/server.js）与 MCP（mcp/server.js）只读查询
```

- **写入入口**只有：运维 CLI `aggregate`、后台 `POST /api/aggregate`、测试/受控代码调用 `Aggregator` / `LocalArchive`。
- **禁止**：手改 `data/` 下 JSONL、`manifest.json`、`aggregation_log.jsonl`、`admin_audit.jsonl`。
- **读取入口**：`LocalArchive.read()`（后台与数据 API 归档浏览）、`checkArchive()`（完整性）、`runStatus()`（状态）、`src/data_access.js`（HTTP API / MCP 查询）；`read()` 遇到损坏行会跳过，损坏由 `checkArchive()` 显式报告；`read()` 也拒绝读取归档目录之外的 manifest 路径。

## 3. 数据资产（能力目录）

当前 83 个能力（定义见 `src/catalog.js`）：

| capability | 中文名 | 所属域 | 字段数 | 主键 key | 默认参数 |
|---|---|---|---|---|---|
| `quote` | 行情快照 | 市场行情 | 8 | `code|date` | `{code:"sh600519", limit:5}` |
| `kline` | K 线 | 市场行情 | 7 | `code|date` | `{code:"sh600519", period:"day", count:5}` |
| `hot` | 热度榜 | 市场关注 | 8（并集） | `category|rank` | `{category:"stock"}` |
| `finance` | 财务指标 | 基本面 | 4 | `code|report_period|metric` | `{code:"sh600519"}` |
| `sector` | 板块行情 | 市场行情 | 5 | `code|name` | `{}` |
| `fundFlow` | 资金流向 | 资金面 | 6 | `code|date` | `{code:"sh600519"}` |
| `lhb` | 龙虎榜 | 资金面 | 5 | `date|code` | `{}` |
| `news` | 资讯 | 资讯 | 4 | `time|title` | `{limit:5}` |
| `macro` | 宏观指标 | 宏观 | 4 | `indicator|period` | `{}` |
| `tradeCalendar` | 交易日历 | 市场日历 | 6 | `date` | `{}` |
| `technical` | 技术指标 | 技术面 | 25 | `code|date` | `{code:"sh600519", count:5}` |
| `shareholderCount` | 股东户数 | 股本股东 | 13 | `code|report_period` | `{code:"sh600519", limit:8}` |
| `topShareholders` | 十大股东 | 股本股东 | 11 | `code|report_period|holder_scope|rank` | `{code:"sh600519"}` |
| `dividend` | 分红送转 | 股本股东 | 19 | `code|report_period` | `{code:"sh600519", limit:8}` |
| `suspension` | 停复牌 | 市场日历 | 9 | `date|code` | `{}` |
| `indexConstituent` | 指数成分股 | 市场参考 | 10 | `index_code|code` | `{index:"sh000300", limit:300}` |
| `buyback` | 股份回购 | 股本股东 | 17 | `code|start_date` | `{limit:10}` |
| `blockTrade` | 大宗交易 | 交易参考 | 12 | `code|date|trade_price|buyer|seller|volume` | `{code:"sh600519", limit:20}` |
| `limitUp` | 涨停池 | 市场情绪 | 16 | `date|code` | `{limit:500}` |
| `brokenBoard` | 炸板池 | 市场情绪 | 16 | `date|code` | `{limit:500}` |
| `restrictedRelease` | 限售解禁 | 股本股东 | 13 | `code|date` | `{code:"sh600000", limit:20}` |
| `ipoReview` | IPO审核 | 新股发行 | 12 | `company_name|review_date` | `{limit:20}` |
| `lhbAgency` | 龙虎榜机构榜 | 交易参考 | 15 | `code|date|reason` | `{limit:100}` |
| `lhbActiveSeats` | 龙虎榜活跃营业部 | 交易参考 | 9 | `seat_code|date` | `{limit:100}` |
| `lhbSeats` | 龙虎榜个股席位 | 交易参考 | 11 | `code|date|side|rank` | `{code:"sh603991", date:"2026-12-15", limit:10}` |
| `lhbSeatRank` | 龙虎榜营业部胜率排行 | 交易参考 | 17 | `period|seat_name` | `{period:"近一月", limit:20}` |
| `researchReport` | 卖方研报 | 研报观点 | 18 | `stock_code|date|report_title|institution` | `{code:"sh600519", limit:20}` |
| `chinaBondYield` | 中债收益率曲线 | 宏观 | 10 | `curve_name|date` | `{limit:100}` |
| `chinaUsYield` | 中美国债收益率 | 宏观 | 13 | `date` | `{limit:100}` |
| `lhbStockStats` | 龙虎榜个股机构统计 | 交易参考 | 16 | `period|code` | `{period:"近一月", limit:20}` |
| `lhbTraderStats` | 龙虎榜营业部成交统计 | 交易参考 | 8 | `period|seat_name` | `{period:"近一月", limit:20}` |
| `announcement` | 上市公司公告 | 公告 | 6 | `code|date|title` | `{limit:50}` |
| `limitDown` | 跌停板池 | 市场情绪 | 15 | `code` | `{limit:500}` |
| `strongPool` | 强势股池 | 市场情绪 | 15 | `code` | `{limit:500}` |
| `previousLimitUp` | 昨日涨停池 | 市场情绪 | 15 | `code` | `{limit:500}` |
| `companyProfile` | 公司简况 | 公司资料 | 26 | `code` | `{code:"sh600519"}` |
| `businessComposition` | 主营构成 | 公司资料 | 11 | `code|report_date|category_type|composition` | `{code:"sh600519", limit:50}` |
| `etfSpot` | ETF 实时行情 | ETF | 13 | `code` | `{limit:50}` |
| `convertibleBond` | 可转债实时行情 | 可转债 | 14 | `code` | `{limit:50}` |
| `convertibleBondTerms` | 可转债条款与估值 | 可转债 | 19 | `code` | `{limit:50}` |
| `shareCapital` | 股本变动 | 公司资料 | 21 | `code|change_date|change_reason` | `{code:"sh600519", limit:20}` |
| `valuation` | 估值历史 | 估值 | 5 | `code|indicator|date` | `{code:"sh600519", indicator:"市盈率(TTM)", period:"近一年", limit:30}` |
| `controllerHoldings` | 实际控制人持股变动 | 股东股本 | 8 | `code|change_date|controller_name|control_type` | `{limit:50}` |
| `aShareSpot` | A 股实时行情 | 行情 | 14 | `code` | `{limit:50}` |
| `conceptSummary` | 概念题材动态 | 板块题材 | 5 | `date|concept_name` | `{limit:50}` |
| `boardIndex` | 板块指数历史 | 板块题材 | 9 | `board_type|symbol|date` | `{board_type:"industry", symbol:"半导体", limit:30}` |
| `earningsForecast` | 业绩预告 | 财务事件 | 11 | `report_date|code|indicator` | `{report_date:"20260930", limit:50}` |
| `disclosureSchedule` | 业绩预约披露 | 财务事件 | 9 | `report_date|market|code` | `{market:"沪深A股", report_date:"20260930", limit:50}` |
| `earningsExpress` | 业绩快报 | 财务事件 | 16 | `report_date|code` | `{report_date:"20260930", limit:50}` |
| `earningsReport` | 业绩报表 | 财务事件 | 16 | `report_date|code` | `{report_date:"20260930", limit:50}` |
| `equityPledge` | 股权质押 | 股东风险 | 8 | `trade_date` | `{limit:30}` |
| `equityPledgeDetail` | 股权质押明细 | 股东风险 | 14 | `code|shareholder|pledge_start_date|pledge_shares|announcement_date` | `{code:"sz002008", limit:30}` |
| `managementHoldings` | 董监高增减持（沪市） | 股东风险 | 13 | `code|person|change_date|change_shares|filing_date` | `{code:"sh600000", limit:50}` |
| `managementHoldingsBse` | 董监高增减持（北交所） | 股东风险 | 10 | `code|person|change_date|change_shares|shares_after` | `{code:"bj430489", limit:50}` |
| `managementHoldingsThs` | 董监高增减持（同花顺） | 股东风险 | 10 | `code|person|change_date|change_direction|change_shares|change_channel` | `{code:"sz002008", limit:50}` |
| `institutionalResearch` | 机构调研统计 | 机构动向 | 10 | `code|reception_date|announcement_date|reception_mode` | `{date:"20261201", limit:50}` |
| `institutionalResearchDetail` | 机构调研明细 | 机构动向 | 12 | `code|research_date|announcement_date|institution|reception_mode` | `{date:"20261201", limit:50}` |
| `marginTrading` | 融资融券明细（沪市） | 资金动向 | 9 | `trade_date|code` | `{date:"20261215", limit:50}` |
| `marginSummary` | 融资融券汇总（沪市） | 资金动向 | 7 | `trade_date` | `{start_date:"20261201", end_date:"20261215", limit:50}` |
| `northboundFlow` | 北向资金 | 资金动向 | 13 | `trade_date` | `{limit:50}` |
| `southboundFlow` | 南向资金 | 资金动向 | 13 | `trade_date` | `{limit:50}` |
| `northboundHoldings` | 北向持股（个股） | 资金动向 | 9 | `trade_date` | `{code:"sh600519", limit:50}` |
| `northboundHoldingsDetail` | 北向持股明细（个股机构） | 资金动向 | 10 | `trade_date|institution` | `{code:"sh600519", start_date:"20240801", end_date:"20240816", limit:50}` |
| `etfShares` | ETF 份额（沪市） | ETF | 5 | `trade_date|code` | `{date:"20261215", limit:50}` |
| `indexWeights` | 指数成分权重（中证） | 指数 | 10 | `trade_date|index_code|code` | `{index:"000300", limit:50}` |
| `indexMembership` | 指数成分名单（中证） | 指数 | 9 | `trade_date|index_code|code` | `{index:"000300", limit:300}` |
| `newIpo` | 新股发行 | 新股 | 13 | `code` | `{limit:50}` |
| `southboundStockStats` | 南向持股统计（个股） | 资金动向 | 11 | `trade_date|code` | `{date:"20261215", limit:50}` |
| `marketActivity` | 市场活跃度 | 市场情绪 | 12 | `trade_date` | `{}` |
| `highLowStats` | 新高新低统计 | 市场情绪 | 9 | `universe|trade_date` | `{universe:"all", limit:50}` |
| `marketValuation` | 市场估值（市盈率） | 估值 | 14 | `trade_date` | `{limit:50}` |
| `marketPb` | 市场估值（市净率） | 估值 | 8 | `trade_date` | `{limit:50}` |
| `indexPe` | 指数市盈率 | 估值 | 9 | `index_name|trade_date` | `{index:"沪深300", limit:50}` |
| `indexPb` | 指数市净率 | 估值 | 6 | `index_name|trade_date` | `{index:"沪深300", limit:50}` |
| `marketDividendYield` | 市场股息率 | 估值 | 3 | `universe|trade_date` | `{universe:"上证A股", limit:50}` |
| `institutionRatings` | 机构评级明细（个股） | 研报观点 | 8 | `code|rating_date|institution` | `{code:"sh600519", limit:50}` |
| `profitForecast` | 盈利预测（每股收益） | 研报观点 | 7 | `code|year` | `{code:"sh600519", limit:50}` |
| `profitForecastNet` | 盈利预测（净利润） | 研报观点 | 7 | `code|year` | `{code:"sh600519", limit:50}` |
| `esgRating` | MSCI ESG 评级 | ESG | 7 | `code` | `{market:"CN", limit:50}` |
| `fundHoldings` | 基金持股统计 | 机构持仓 | 9 | `code|report_date` | `{date:"2026-09-30", limit:50}` |
| `fundHoldingsDetail` | 基金持仓明细（单只基金） | 机构持仓 | 8 | `fund_code|code|report_date` | `{fund_code:"008286", date:"2026-09-30", limit:50}` |
| `buffettIndex` | 巴菲特指标（总市值/GDP） | 估值 | 4 | `trade_date` | `{limit:50}` |
| `equityBondSpread` | 股债利差 | 估值 | 4 | `trade_date` | `{limit:50}` |

- 每个能力的字段类型、单位、说明见 `node tools/academic_data_ops.js catalog`、后台「数据目录」或自动生成的 [`api/capabilities.md`](api/capabilities.md)。
- `hot` 按 `category=stock/article/sector` 有三种字段变体，provider 返回的 `data.fields` 必须与之一致。
- 当前配置 `SyntheticProvider`、AKShare Provider（全部 83 个能力，本机 Python bridge）与 AKShare 新浪历史行情备用通道 `akshare_sina`（`quote`/`kline`，同一许可，自动切换/交叉校验）与 AKShare 东方财富财务指标备用通道 `akshare_em`（`finance`，同一许可，18 个通用指标）与 AKShare 中证指数成分备用通道 `akshare_csindex`（`indexConstituent`，同一许可，仅成员字段的降级备用）与 AKShare 同花顺新闻备用频道 `akshare_news_ths`（`news`，同一许可，仅自动切换）与 AKShare 巨潮资讯分红派息备用/交叉校验通道 `akshare_dividend_cninfo`（`dividend`，同一许可，仅实施方案字段、其余为 null）与 AKShare 巨潮资讯股东户数备用/交叉校验通道 `akshare_shareholder_cninfo`（`shareholderCount`，同一许可，单季度 1 条、仅 5 个共同字段有值、其余为 null）与 AKShare 新浪行业板块备用频道 `akshare_sector_sina`（`sector`，同一许可，仅自动切换、无主力资金）、World Bank WDI Provider（`macro`，CC BY 4.0，HTTP API）、BIS Provider（`macro`，`WS_XRU` 汇率 + `WS_CBPOL` 政策利率，SDMX API）、ECB Provider（`macro`，`EXR` 汇率 + `FM` 政策利率，SDMX API）、Eurostat Provider（`macro`，`une_rt_m`，SDMX 2.1 API）、OECD Provider（`macro`，CLI，SDMX API）与 Bank of England Provider（`macro`，Bank Rate，IADB CSV）；正式归档已包含 synthetic、AKShare、World Bank、BIS、ECB、Eurostat 与 OECD 记录（AKShare 的 hot/fundFlow 待限流恢复后补齐）；数据 API 的 provider 端点仍使用 synthetic，其他来源数据经聚合写入归档后读取。

## 4. 归档记录结构

### 4.1 记录结构 v2（当前新写入）

每条 JSONL 行是一个记录对象：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema_version` | integer | 是（v2） | 当前为 `2`；历史记录可能缺省 |
| `capability` | string | 是 | 能力 id |
| `key` | string | 是 | 能力内业务主键，用于冲突检测/快照对齐 |
| `source` | string | 是 | provider 名称（如 `synthetic`、未来的开放许可源名） |
| `authorization` | string | 是 | `synthetic` 或 `open-licensed` |
| `authorization_ref` | string/null | 是（v2 字段存在） | 开放许可源的许可文件相对路径；synthetic 为 `null` |
| `data_status` | string | 是 | `sample` 或 `open-licensed` |
| `archived_at` | string | 是 | 归档时间（ISO 8601 UTC） |
| `batch_id` | string | 是（v2） | 一次聚合写入的批次标识，同批记录相同 |
| `params` | object | 是（v2） | 该次取数参数，用于解释口径 |
| `value` | any | 是 | 归一化后的数据行 |

写入顺序：`ProviderService` 合规门禁 → `Aggregator` 归一化（补充 `authorization_ref` / `params`）→ `LocalArchive.append()` 先整体校验再写入；随后 `manifest.json` 原子替换（tmp + rename），`aggregation_log.jsonl` 追加 `batch_id` / `record_schema_version`。

### 4.2 历史兼容（legacy）

- 既有归档记录没有 `schema_version / batch_id / params / authorization_ref`，仍按原样可读、可被 `LocalArchive.read()` 返回。
- `check` 将缺省 `schema_version` 的记录计入 `legacy_records`，不报错；v2 记录计入 `schema_v2_records`。
- 不通过手改或重写历史文件“升级”；新聚合才写入 v2。当前 `data/` 中 53 条均为 legacy。

### 4.3 重复快照与冲突

- **重复快照**：同一 `source+key` 再次聚合产生新行（append-only）。`check` 给出 WARN 并计数，不是损坏。
- **多源冲突**：同一次聚合中同一 `key` 的不同来源 `value` 不一致 → `Aggregator` 返回 `conflicts[]`（key + sources），全部记录仍各自归档，不静默覆盖；数量写入聚合日志。

## 5. manifest.json

当前既有 manifest 为 v1（仅 `version/created_at/updated_at/capabilities`），继续保持可读；新写入后保存为 v2，示例：

```json
{
  "version": 2,
  "record_schema": 2,
  "created_at": "2026-12-15T14:40:02.069Z",
  "updated_at": "2026-12-15T15:48:21.465Z",
  "capabilities": {
    "quote": {
      "total_records": 16,
      "last_archived_at": "2026-12-15T15:48:21.465Z",
      "last_batch_id": "batch-20261215154821421-bc411e1a",
      "files": {
        "2026-12-15": {
          "file": "quote/2026-12-15.jsonl",
          "records": 16,
          "last_batch_id": "batch-20261215154821421-bc411e1a"
        }
      }
    }
  }
}
```

- `total_records` 与各文件 `records` 必须等于实际非空行数；`check` 会比对。
- 分区按 `archived_at` 的 UTC 日期：`data/<capability>/<YYYY-MM-DD>.jsonl`。
- manifest 损坏时 `LocalArchive` 抛错，不创建新 manifest 覆盖；`check` 报错并保留现场。

## 6. 来源、授权与许可引用

- `synthetic`：无需许可文件；`authorization_ref=null`；`data_status="sample"`。
- `open-licensed`：Provider 必须提供 `authorizationRef`（项目内相对路径，如 `licenses/demo/LICENSE.md`）；`Aggregator` 将其写入记录 `authorization_ref`；`checkArchive(dir,{projectRoot})` / 后台质量页验证文件存在、是普通文件且不越界。
- `ProviderService` 在注册时拒绝：非两种授权值、`open-licensed` 缺 `authorizationRef`；`LocalArchive` 在写入前再次拒绝同类不合规记录，避免绕过服务层直接落盘。

## 7. 完整性 / 质量规则

`src/integrity.js` 的 `checkArchive` 输出 `errors[] / warnings[] / summary`：

| 检查 | 级别 |
|---|---|
| 归档目录 / manifest 不存在或解析失败；manifest 顶层非对象/缺 capabilities | ERROR |
| manifest 引用的文件缺失、路径越界、记录数不一致、非法 JSON 行 | ERROR |
| 记录非对象、capability 不匹配、缺 key / source / data_status / archived_at / value | ERROR |
| `authorization` 非 `synthetic` / `open-licensed` | ERROR |
| `open-licensed` 缺 `authorization_ref`、引用越界、文件不存在 | ERROR |
| v2 记录缺 `batch_id` / `params` / `authorization_ref` 字段，或 `schema_version` 非法 | ERROR |
| manifest 未登记的 JSONL、未知 capability、重复 `source+key` 快照、日志非法行 | WARN |
| provider 能力缺失、行数为 0、`data_status≠sample`、字段与目录不一致、声明目录外能力 | ERROR（provider 契约） |

`summary` 提供：`capabilities / files / manifest_records / parsed_records / duplicate_snapshots / legacy_records / schema_v2_records / sources / data_statuses / authorizations / by_capability`。

## 8. 只读数据访问层

- `src/data_access.js` 是 HTTP API、MCP 与后台归档查询的共同核心；`queryArchive` 支持 capability/source/data_status/authorization/q/order/limit/offset 与 `latest` 去重。
- HTTP REST：`api/server.js`，默认 `127.0.0.1:8787`，仅允许回环绑定；可选 Bearer token（health/openapi 公开）；只读、无 CORS、拒绝非回环 Origin。
- MCP：`mcp/server.js`（stdio）与 `POST /mcp`（Streamable HTTP 无状态 JSON 响应模式）；工具全部只读，无写入/聚合/删除工具。
- 默认语义差异：HTTP/MCP 的归档查询默认 `latest=true`（同一 `source+key` 仅最新快照）；后台归档浏览固定 `latest=false`（查看全部快照）。
- 查询不改变归档；legacy 记录缺省的 `schema_version / batch_id / params / authorization_ref` 不补造。详细契约见 [`api/README.md`](api/README.md)、[`api/http-api.md`](api/http-api.md)、[`api/mcp.md`](api/mcp.md)、[`api/openapi.json`](api/openapi.json)。
- 调用日志默认 `<project>/logs/api_calls.jsonl`：记录 HTTP REST、MCP HTTP、MCP stdio 的调用（传输、method/path 或 tool、状态/ok、耗时、错误码）；不记录 token/Cookie/Authorization；写入失败只影响日志，不影响数据请求。可用 `--no-call-log` 关闭。
- 聚合日志新增字段（向后兼容）：`source_details`（每个来源的 `source/ok/count/data_status/authorization/authorization_ref`）与 `params`（该批次取数参数）。后台「聚合数据来源」按 `data/` 实际记录与聚合日志两路展示。

## 9. 当前快照与后续扩展

- 当前正式归档（本次 API/MCP 改造开始与结束时的只读检查值）：9 个文件、53 条记录、manifest v1、全部 `synthetic/sample`、53 条 legacy、0 条 v2、27 条重复快照 WARN。本次改造未向正式 `data/` 写入。
- 接入开放许可源时：按 `SKILL.md` 第 4 节先保存许可原文再实现 Provider；字段契约与目录对齐；用临时目录和 `check` 验证授权引用与 v2 字段后再考虑正式聚合。
- 修改记录结构时：提升 `RECORD_SCHEMA_VERSION`（或在 v2 内保持向后兼容），同步 `RECORD_SCHEMA_FIELDS`、`LocalArchive`、`integrity.js`、测试与文档。
