# 单源能力第二源映射表（2026-12-21）

> 目的：为当前 **79 个单源（无备份）能力** 逐个指定「不同域名、不同风控面」的第二源，作为后续接入的工作清单。
> 事实来源：`config/data_sources.json`（2026-12-21 读取）、`src/catalog.js`（99 能力）、`docs/data-sources-candidates-20261221.md`、各 `licenses/*/TERMS.md`。
> **本表为选型清单，不是启用授权。所有候选在取得可核对许可原文并经用户确认前，一律 `enabled=false`、`authorization=null`。**
> 参考范式：`simonlin1212/a-stock-data` 的「备用源速查 & 降级策略」（Apache-2.0）。

## 0. 当前单源分布

| 唯一真实源 | 单源能力数 | 说明 |
|---|---:|---|
| `akshare` | **78** | 全部经由同一 Python bridge（`scripts/akshare_bridge.py`） |
| `sina_fx` | 1 | `fxSpot` |
| **合计** | **79** | 多源（≥2）能力仅 20 个 |

### 一个必须先纠正的认知

`config/data_sources.json` 中 9 个 `akshare_*` 备用通道（`akshare_sina` / `akshare_em` / `akshare_csindex` / `akshare_news_ths` / `akshare_dividend_cninfo` / `akshare_shareholder_cninfo` / `akshare_sector_sina` / `akshare_announcement_cninfo` / `akshare_topshareholders_sina` / `akshare_lhb_sina`）的 `authorization_ref` **全部指向同一份 `licenses/akshare/LICENSE.md`**。

含义：

- **风控面确实不同**（新浪 / 东财 / 中证官网 / 同花顺 / 巨潮），这一层是有价值的——本表沿用该思路。
- 但它们**共用同一份许可依据**，且同属一个 Python bridge 进程与同一套限流/冷却状态（`logs/akshare_rate_limit.json`）。bridge 层故障会同时影响全部 10 个通道。
- 因此「第二源」应优先选**独立进程 + 独立许可依据**的源（如已启用的 `baostock` / `easyquotation` / `sina_fx`），而非继续在 akshare 内部加通道。

## 1. 按风险分级的接入建议

### P1-A｜已有 open-licensed 源可直接扩能力（无需新许可，最快）

这三个源已启用且有许可文件，只需新增 capability 契约与测试：

| 现单源能力 | 可用第二源 | 依据 | 备注 |
|---|---|---|---|
| `kline`（现 3 源，列出供参考） | — | — | 已多源，跳过 |
| `valuation`（现 2 源） | — | — | 已多源 |
| `finance`（现 3 源） | — | — | 已多源 |
| `fxSpot` | `sina_fx` 已启用，但**无第二源** | `licenses/sina_fx/USER-AUTHORIZATION.md` | 需另找第二源；见 P2 |
| `minute` | `easyquotation`（腾讯实时快照） | `licenses/easyquotation/LICENSE.md`（用户 2026-12-18 已确认五档盘口字段范围） | **仅限实时快照口径，非历史分钟线**；历史分钟线仍需另找 |
| `stockList` | `baostock`（`query_stock_basic`） | `licenses/baostock/TERMS.md` | 可映射 code/short_name/listed_date/industry |
| `tradeCalendar`（已 2 源） | — | — | 已多源 |

### P1-B｜风控面已存在但仍需新许可（走 P0 流程）

| 现单源能力 | 候选第二源（不同风控面） | 许可状态 |
|---|---|---|
| `lhb` / `lhbSeats` / `lhbAgency` / `lhbActiveSeats` / `lhbSeatRank` / `lhbStockStats` / `lhbTraderStats` | 上交所官方交易公开信息、深交所官方竞价交易公开信息、通达信数据中心 | `licenses/sse/TERMS.md`、`licenses/szse/TERMS.md` 已记录，**均为待授权** |
| `fundFlow` | 新浪资金流、腾讯资金流 | `licenses/sina_finance/TERMS.md`、`licenses/tencent_finance/TERMS.md` **待授权** |
| `limitUp` / `limitDown` / `brokenBoard` / `strongPool` / `previousLimitUp` | 财联社涨停池、同花顺热点 | 未登记，需新核 |
| `blockTrade` | 通达信数据中心大宗交易 | 未登记，需新核 |
| `marginTrading` / `marginSummary` | 沪深交易所官方两融（按 SH/SZ 分开取） | 随 sse/szse 待授权 |
| `researchReport` / `institutionRatings` / `profitForecast` / `profitForecastNet` | 新浪研报列表（**仅标题/类型/机构/研究员/日期，无评级与目标价**）、同花顺一致预期 | 未登记，需新核 |
| `indexConstituent` / `indexWeights` / `indexList` | 中证指数官方（已启用 `akshare_csindex`，同许可）、国证指数官方 | 需新核国证条款 |
| `etfShares` / `etfPcf` / `etfSpot` / `etfThsSpot` / `etfKlineHistory` | 沪深交易所官方 ETF 份额与申赎清单 | 随 sse/szse 待授权 |
| `sector` / `sectorList` / `conceptSummary` / `boardIndex` | 同花顺所属板块 | 未登记，需新核 |
| `northboundFlow` / `southboundFlow` / `northboundHoldings` / `northboundHoldingsDetail` / `southboundStockStats` | 同花顺 hsgtApi、港交所官方 | 未登记，需新核 |
| `futuresSpot` | 上期所 / 上期能源 / 郑商所 / 中金所 / 广期所官方日行情（**大商所官网反爬，官方日行情接不进**） | 未登记，需新核 |
| `announcement`（已 2 源） | 巨潮 `hisAnnouncement/query`（已启用 `akshare_announcement_cninfo`） | 已覆盖；**orgId 必须走 `topSearch`，禁止自拼** |
| `macro`（已 15 源） | IMF、DBnomics、BLS v1、SEC EDGAR | 见 P2 |

### P1-C｜无已知免授权第二源（需先调研，不宜硬凑）

以下能力目前**未找到**风控面独立且免授权的第二源，建议标记为「已知单点」并做监控告警，而非降低合规标准去接未授权源：

`technical`、`buyback`、`restrictedRelease`、`ipoReview`、`chinaBondYield`、`chinaUsYield`、`businessComposition`、`convertibleBond`、`convertibleBondTerms`、`shareCapital`、`controllerHoldings`、`disclosureSchedule`、`earningsReport`、`equityPledge`、`equityPledgeDetail`、`managementHoldings`、`managementHoldingsBse`、`managementHoldingsThs`、`institutionalResearch`、`institutionalResearchDetail`、`newIpo`、`marketActivity`、`highLowStats`、`marketValuation`、`marketPb`、`indexPe`、`indexPb`、`marketDividendYield`、`esgRating`、`fundHoldings`、`fundHoldingsDetail`、`buffettIndex`、`equityBondSpread`、`flash`、`search`、`industryPe`、`financeSheet`、`financeIndicator`、`financeKeyIndicator`、`usKline`、`hot`。

其中部分能力属于**派生/计算型**（如 `technical`、`buffettIndex`、`equityBondSpread`、`marketValuation`、`indexPe`/`indexPb`、`industryPe`、`highLowStats`、`marketActivity`），可在本地由已归档的 `kline`/`quote`/`finance` 记录计算得到——**这类应优先走本地派生，而非新增外部源**，既消除单点又无许可风险。

## 2. 建议的执行顺序

| 步骤 | 动作 | 依赖 |
|---|---|---|
| 1 | 挑出「可本地派生」的能力（`technical`、`buffettIndex`、`equityBondSpread`、`marketValuation`、`indexPe`、`indexPb`、`industryPe`、`highLowStats`、`marketActivity` 等），评估由已归档数据计算 | 无新许可，最快见效 |
| 2 | 扩 `baostock` / `easyquotation` 已有 open-licensed 源的能力覆盖（`stockList`、`minute` 实时口径） | 已有许可文件 |
| 3 | 为 P1-B 逐家核对许可（sse/szse 已有 TERMS.md，结论为待授权；财联社/同花顺/通达信数据中心/国证/港交所/五家期交所需新核） | 需用户决策是否申请书面许可 |
| 4 | P1-C 标记为「已知单点」+ 监控告警 | 无 |

## 3. 合规红线（不可绕过）

- 本表所有候选在取得可核对许可原文、并由用户确认覆盖本项目用途（仅本人非商业学术研究、本地缓存/归档、不再分发）之前，**一律 `enabled=false`、`authorization=null`，不得抓取或入库**。
- **代码许可 ≠ 数据许可**：`zzshare`（MIT）、`chstockdata`（Apache-2.0）的许可只覆盖其 SDK 代码，不覆盖底层数据——详见 `licenses/zzshare/TERMS.md`、`licenses/chstockdata/TERMS.md`（两者结论均为**待授权、不启用**）。
- 不得抓取未授权站点、不得绕过访问控制或限流。

---

本报告仅供研究参考，不构成个人投资建议。
