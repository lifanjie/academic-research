# ashareapi 端点与字段覆盖台账（自动生成）

> 由 `node tools/generate_coverage_docs.js` 从 `config/ashareapi-coverage.json` 生成；**请勿手改**。更新覆盖状态请改受控台账并重新运行生成器。
> ashareapi 仅作字段核对基准；本项目归档只接受 `synthetic` 或 `open-licensed` 数据，未映射字段不等于已实现，派生候选在公式与样例验证前不计入 `mapped`。

- 台账版本：v2；更新：2026-12-25
- 迁移来源：`reports/ashareapi-pro-field-coverage-20261218.json`（2026-12-25 从只读覆盖报告迁移为受控 config；保留既有 mapped/unmapped/note；未映射字段按端点状态与量化优先级分类，所有 derived/unavailable 仅作候选归类，实施并验证前不得计为 mapped。）

## 1. 汇总

| 指标 | 数量 | 说明 |
|---|---:|---|
| 端点 | 116 | 公共契约合并端点（含机构版专属；访问级别见下表） |
| 字段清单未核对端点 | 27 | 新发现/机构专属端点，空字段数组不代表没有字段 |
| 字段总计 | 1867 | 含平台/派生字段 |
| mapped | 932 | 已映射（项目能力字段） |
| derived | 132 | 可派生（候选，待实现/验证） |
| candidate | 694 | 待补源/待映射 |
| unavailable | 8 | 暂无合规公开源/仅前瞻候选 |
| platform | 101 | 平台自研/非外部数据 |
| 外部字段（不含 platform） | 1766 | total − platform |
| 外部未映射（非 mapped） | 834 | derived + candidate + unavailable |
| 外部原始缺口 | 702 | candidate + unavailable（不含候选派生） |

**口径**：`mapped` 必须指向 `src/catalog.js` 中存在的能力字段；`derived` 是待实现/待验证的本地派生候选；`candidate` 是尚未找到/接入合规来源的原始字段；`unavailable` 是当前无合规公开源或仅保留前瞻采集的字段；`platform` 是平台自研/非外部数据，不纳入外部数据缺口。

### 端点状态分布

| status | 端点数 |
|---|---:|
| covered | 12 |
| derived | 8 |
| derived_candidate | 2 |
| fields_unobserved | 24 |
| gap_candidate | 2 |
| partial | 48 |
| partial_schema | 3 |
| platform | 11 |
| platform_derived | 6 |

### 访问级别分布（不是数据许可）

| access_scope | 端点数 |
|---|---:|
| free | 6 |
| standard_or_above | 37 |
| pro_unlocked | 32 |
| institution_only | 24 |
| platform | 17 |

## 2. 端点覆盖总表（按优先级与未映射字段数排序）

| 优先级 | 端点 | path | access_scope | status | 项目能力 | 总数 | mapped | derived | candidate | unavailable | platform |
|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|
| P0 | `finance` | /v1/finance | standard_or_above | partial_schema | finance, financeRatios, financeSheet, dividend | 335 | 164 | 2 | 169 | 0 | 0 |
| P0 | `etf` | /v1/etf | standard_or_above | partial | etfSpot, etfShares, etfPcf, etfThsSpot, etfSize, etfProfile, etfHoldingsSummary | 119 | 59 | 21 | 39 | 0 | 0 |
| P0 | `calendar` | /v1/calendar | standard_or_above | partial | disclosureSchedule, dividend, earningsReport, newIpo, restrictedRelease | 69 | 17 | 0 | 52 | 0 | 0 |
| P0 | `sector-valuation` | /v1/sector-valuation | standard_or_above | partial | industryPe | 33 | 2 | 0 | 31 | 0 | 0 |
| P0 | `consensus` | /v1/consensus | pro_unlocked | partial | profitForecast, profitForecastNet, institutionRatings | 29 | 4 | 0 | 25 | 0 | 0 |
| P0 | `fund` | /v1/fund | pro_unlocked | partial | fundFlow, lhb, blockTrade, marginTrading | 27 | 6 | 0 | 21 | 0 | 0 |
| P0 | `lhb` | /v1/lhb | standard_or_above | partial | lhb, lhbAgency, lhbStockStats, lhbSeats, lhbSeatRank | 26 | 18 | 8 | 0 | 0 | 0 |
| P0 | `fund-flow` | /v1/fund-flow | pro_unlocked | partial | fundFlow | 15 | 8 | 0 | 7 | 0 | 0 |
| P0 | `fund-batch` | /v1/fund-batch | pro_unlocked | partial | fundFlow, lhb, blockTrade, marginTrading | 12 | 6 | 0 | 6 | 0 | 0 |
| P0 | `limit-up` | /v1/limit-up | standard_or_above | partial | limitUp | 17 | 11 | 0 | 6 | 0 | 0 |
| P0 | `margin-trade` | /v1/margin-trade | standard_or_above | partial | marginTrading | 15 | 9 | 0 | 6 | 0 | 0 |
| P0 | `snapshot` | /v1/snapshot | standard_or_above | partial | aShareSpot | 35 | 31 | 0 | 4 | 0 | 0 |
| P0 | `snapshot-batch` | /v1/snapshot-batch | pro_unlocked | partial | aShareSpot | 34 | 30 | 0 | 4 | 0 | 0 |
| P0 | `dividend` | /v1/dividend | standard_or_above | partial | dividend | 12 | 9 | 0 | 3 | 0 | 0 |
| P0 | `finance-batch` | /v1/finance-batch | pro_unlocked | partial_schema | finance, financeRatios, financeSheet, dividend | 167 | 164 | 2 | 1 | 0 | 0 |
| P0 | `macro` | /v1/macro | standard_or_above | partial | macro | 6 | 3 | 1 | 2 | 0 | 0 |
| P1 | `notice` | /v1/notice | standard_or_above | partial | announcement | 23 | 5 | 0 | 18 | 0 | 0 |
| P1 | `hot` | /v1/hot | free | partial | hot | 25 | 13 | 0 | 12 | 0 | 0 |
| P1 | `theme-insight` | /v1/theme-insight | pro_unlocked | partial | conceptSummary | 11 | 2 | 0 | 9 | 0 | 0 |
| P1 | `fund-short` | /v1/fund-short | pro_unlocked | partial | quote | 8 | 2 | 0 | 6 | 0 | 0 |
| P1 | `sector-detail` | /v1/sector-detail | pro_unlocked | partial | sector | 8 | 2 | 0 | 6 | 0 | 0 |
| P1 | `report` | /v1/report | pro_unlocked | partial | researchReport | 10 | 5 | 0 | 5 | 0 | 0 |
| P1 | `sector-stocks` | /v1/sector-stocks | pro_unlocked | partial | aShareSpot | 8 | 4 | 0 | 4 | 0 | 0 |
| P1 | `theme` | /v1/theme | standard_or_above | partial | conceptSummary | 6 | 2 | 0 | 4 | 0 | 0 |
| P2 | `stocks` | /v1/stocks | standard_or_above | partial | stockList | 18 | 6 | 0 | 12 | 0 | 0 |
| P2 | `auction` | /v1/auction | pro_unlocked | gap_candidate | — | 4 | 0 | 0 | 0 | 4 | 0 |
| P2 | `block-trade` | /v1/block-trade | standard_or_above | partial | blockTrade | 7 | 5 | 0 | 2 | 0 | 0 |
| P2 | `bond` | /v1/bond | standard_or_above | partial_schema | convertibleBondTerms | 2 | 0 | 0 | 2 | 0 | 0 |
| P2 | `disclosure` | /v1/disclosure | standard_or_above | partial | disclosureSchedule | 6 | 5 | 0 | 1 | 0 | 0 |
| P2 | `industry-chain` | /v1/industry-chain | standard_or_above | partial | conceptSummary | 2 | 1 | 0 | 1 | 0 | 0 |
| P2 | `ipo` | /v1/ipo | standard_or_above | partial | newIpo | 7 | 6 | 0 | 1 | 0 | 0 |
| P2 | `profile` | /v1/profile | standard_or_above | partial | companyProfile | 15 | 14 | 0 | 1 | 0 | 0 |
| P2 | `profile-batch` | /v1/profile-batch | pro_unlocked | partial | companyProfile | 14 | 13 | 0 | 1 | 0 | 0 |
| P2 | `sector` | /v1/sector | standard_or_above | partial | sector, sectorFundFlow | 12 | 11 | 0 | 1 | 0 | 0 |
| P2 | `events` | /v1/events | standard_or_above | gap_candidate | dividend, suspension, buyback, restrictedRelease, equityPledge, managementHoldings, institutionalResearch | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `strategies` | /v1/strategies | pro_unlocked | derived | — | 122 | 0 | 6 | 116 | 0 | 0 |
| — | `factors` | /v1/factors | pro_unlocked | derived | — | 45 | 0 | 13 | 32 | 0 | 0 |
| — | `shareholder` | /v1/shareholder | standard_or_above | covered | topShareholders | 40 | 5 | 0 | 35 | 0 | 0 |
| — | `playbooks` | /v1/playbooks | pro_unlocked | derived | — | 34 | 0 | 10 | 24 | 0 | 0 |
| — | `score` | /v1/score | pro_unlocked | derived | technical, fundFlow, valuation, quote | 27 | 0 | 22 | 5 | 0 | 0 |
| — | `evidence` | /v1/evidence | pro_unlocked | derived | announcement, news, researchReport | 26 | 0 | 19 | 7 | 0 | 0 |
| — | `agent-search` | /v1/agent-search | platform | platform_derived | — | 21 | 0 | 0 | 0 | 0 | 21 |
| — | `scanner-snapshots` | /v1/scanner/snapshots | platform | platform_derived | — | 13 | 0 | 0 | 0 | 0 | 13 |
| — | `messages` | /v1/messages | platform | platform | — | 8 | 0 | 0 | 0 | 0 | 8 |
| — | `screen` | /v1/screen | pro_unlocked | derived | quote, valuation, marketValuation, indexConstituent | 8 | 0 | 8 | 0 | 0 | 0 |
| — | `usage` | /v1/usage | platform | platform | — | 8 | 0 | 0 | 0 | 0 | 8 |
| — | `agent-ask` | /v1/agent-ask | platform | platform_derived | — | 7 | 0 | 0 | 0 | 0 | 7 |
| — | `backtest` | /v1/backtest | pro_unlocked | derived | kline, technical | 7 | 0 | 7 | 0 | 0 | 0 |
| — | `scanner` | /v1/scanner | platform | platform_derived | — | 7 | 0 | 0 | 0 | 0 | 7 |
| — | `abnormal` | /v1/abnormal | standard_or_above | partial | aShareSpot | 9 | 3 | 0 | 6 | 0 | 0 |
| — | `chat-completions` | /v1/chat/completions | platform | platform | — | 6 | 0 | 0 | 0 | 0 | 6 |
| — | `responses` | /v1/responses | platform | platform | — | 6 | 0 | 0 | 0 | 0 | 6 |
| — | `backtest-batch` | /v1/backtest-batch | pro_unlocked | derived | kline, technical | 5 | 0 | 5 | 0 | 0 | 0 |
| — | `review` | /v1/review | standard_or_above | derived_candidate | limitUp, brokenBoard, conceptSummary | 5 | 0 | 5 | 0 | 0 | 0 |
| — | `watchlist` | /v1/watchlist | platform | platform | — | 5 | 0 | 0 | 0 | 0 | 5 |
| — | `challenge` | /v1/challenge | platform | platform | — | 4 | 0 | 0 | 0 | 0 | 4 |
| — | `dehydrated` | /v1/dehydrated | pro_unlocked | partial | researchReport | 6 | 2 | 0 | 0 | 4 | 0 |
| — | `models` | /v1/models | platform | platform | — | 4 | 0 | 0 | 0 | 0 | 4 |
| — | `wiki` | /v1/wiki | platform | platform | — | 4 | 0 | 0 | 0 | 0 | 4 |
| — | `agent-research` | /v1/agent-research | platform | platform | — | 3 | 0 | 0 | 0 | 0 | 3 |
| — | `fund-south` | /v1/fund-south | pro_unlocked | partial | southboundStockStats, southboundFlow | 8 | 5 | 0 | 3 | 0 | 0 |
| — | `health` | /v1/health | platform | platform | — | 3 | 0 | 0 | 0 | 0 | 3 |
| — | `market-overview` | /v1/market-overview | free | derived_candidate | — | 3 | 0 | 3 | 0 | 0 | 0 |
| — | `news` | /v1/news | standard_or_above | partial | news | 6 | 4 | 0 | 2 | 0 | 0 |
| — | `watchlist-quotes` | /v1/watchlist/quotes | platform | platform_derived | quote | 2 | 0 | 0 | 0 | 0 | 2 |
| — | `flash` | /v1/flash | standard_or_above | covered | flash | 6 | 5 | 0 | 1 | 0 | 0 |
| — | `market-kline` | /v1/market-kline | pro_unlocked | partial | kline | 8 | 7 | 0 | 1 | 0 | 0 |
| — | `analyst` | /v1/analyst | platform | platform_derived | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `attention-history` | /v1/attention-history | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `attention-rank` | /v1/attention-rank | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder` | /v1/bigorder | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-flow` | /v1/bigorder-flow | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-flow-full` | /v1/bigorder-flow-full | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-history` | /v1/bigorder-history | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-queue` | /v1/bigorder-queue | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-rank` | /v1/bigorder-rank | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `bigorder-split` | /v1/bigorder-split | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `broken-board` | /v1/broken-board | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `buyback` | /v1/buyback | standard_or_above | partial | buyback | 6 | 6 | 0 | 0 | 0 | 0 |
| — | `changedist` | /v1/changedist | free | partial | marketActivity | 7 | 7 | 0 | 0 | 0 | 0 |
| — | `chip` | /v1/chip | standard_or_above | partial | aShareSpot, quote | 8 | 8 | 0 | 0 | 0 | 0 |
| — | `chip-batch` | /v1/chip-batch | pro_unlocked | partial | aShareSpot, quote | 7 | 7 | 0 | 0 | 0 | 0 |
| — | `daban-daily` | /v1/daban-daily | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `daban-ladder` | /v1/daban-ladder | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `etf-kline-history` | /v1/etf-kline-history | pro_unlocked | covered | etfKlineHistory | 7 | 7 | 0 | 0 | 0 | 0 |
| — | `forex` | /v1/forex | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `futures` | /v1/futures | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `index-constituent` | /v1/index-constituent | standard_or_above | partial | indexConstituent | 3 | 3 | 0 | 0 | 0 | 0 |
| — | `index-list` | /v1/index-list | pro_unlocked | covered | indexList | 2 | 2 | 0 | 0 | 0 | 0 |
| — | `ip-whitelist` | /v1/ip-whitelist | platform | platform | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `kline` | /v1/kline | free | partial | kline | 8 | 8 | 0 | 0 | 0 | 0 |
| — | `kline-batch` | /v1/kline-batch | pro_unlocked | partial | kline | 8 | 8 | 0 | 0 | 0 | 0 |
| — | `kline-full` | /v1/kline-full | standard_or_above | partial | kline | 7 | 7 | 0 | 0 | 0 | 0 |
| — | `lhb-agency` | /v1/lhb-agency | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `lhb-detail` | /v1/lhb-detail | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `lhb-list` | /v1/lhb-list | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `lhb-seats` | /v1/lhb-seats | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `limit-reason` | /v1/limit-reason | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `market-mood` | /v1/market-mood | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `minute` | /v1/minute | standard_or_above | covered | minute | 5 | 5 | 0 | 0 | 0 | 0 |
| — | `new-high` | /v1/new-high | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `northbound` | /v1/northbound | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `orderbook` | /v1/orderbook | standard_or_above | partial | aShareSpot, easyquotation | 30 | 30 | 0 | 0 | 0 | 0 |
| — | `quote` | /v1/quote | free | covered | quote | 8 | 8 | 0 | 0 | 0 | 0 |
| — | `quote-batch` | /v1/quote-batch | pro_unlocked | covered | quote | 8 | 8 | 0 | 0 | 0 | 0 |
| — | `quote-lite` | /v1/quote-lite | standard_or_above | covered | quote | 7 | 7 | 0 | 0 | 0 | 0 |
| — | `rating` | /v1/rating | pro_unlocked | covered | institutionRatings, institutionRatingSummary, quote | 11 | 11 | 0 | 0 | 0 | 0 |
| — | `search` | /v1/search | standard_or_above | partial | search | 3 | 3 | 0 | 0 | 0 | 0 |
| — | `sector-list` | /v1/sector-list | standard_or_above | covered | sectorList | 3 | 3 | 0 | 0 | 0 | 0 |
| — | `shareholder-batch` | /v1/shareholder-batch | pro_unlocked | covered | topShareholders | 5 | 5 | 0 | 0 | 0 | 0 |
| — | `suspension` | /v1/suspension | standard_or_above | partial | suspension | 6 | 6 | 0 | 0 | 0 | 0 |
| — | `tail-chase` | /v1/tail-chase | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |
| — | `technical` | /v1/technical | standard_or_above | partial | technical | 55 | 55 | 0 | 0 | 0 | 0 |
| — | `technical-batch` | /v1/technical-batch | pro_unlocked | partial | technical | 54 | 54 | 0 | 0 | 0 | 0 |
| — | `trade-calendar` | /v1/trade-calendar | free | covered | tradeCalendar | 6 | 6 | 0 | 0 | 0 | 0 |
| — | `youzi-seats` | /v1/youzi-seats | institution_only | fields_unobserved | — | 0 | 0 | 0 | 0 | 0 | 0 |

## 3. P0/P1 端点字段缺口明细

### P0 · `finance` — /v1/finance（partial_schema）

- 项目能力：`finance`、`financeRatios`、`financeSheet`、`dividend`
- 计数：mapped 164 / derived 2 / candidate 169 / unavailable 0（总 335）
- 来源路线：AKShare 财务指标/三大报表（已接入 finance 长表 27 指标：akshare+akshare_em+baostock）；83 个原始报表字段需扩展映射（AKShare stock_financial_abstract/stock_profit_sheet_by_report_em 等已安装）
- candidate：`EnterpriseType`、`[][].ARTDays`、`[][].ARTRate`、`[][].AccountsPayablesTRate`、`[][].AdvancePayment`、`[][].BasicEPS`、`[][].BasicEPSYOY`、`[][].BillAccReceivable`、`[][].BoughtSellbackAssets`、`[][].CapitalReserveFund`、`[][].CapitalSurplusFundPS`、`[][].CashEquivalents`、`[][].CashFlowPS`、`[][].CashFlowPSTTM`、`[][].ContractLiability`、`[][].CurrentAssetsTRate`、`[][].CurrentRatio`、`[][].DebtARatioCutADRecp`、`[][].DebtAssetsRatio`、`[][].DebtEquityRatio`、`[][].DeferredTaxAssets`、`[][].DeferredTaxLiability`、`[][].DevelopmentExpenditure`、`[][].DilutedEPS`、`[][].DilutedEPSYOY`、`[][].DividendPS`、`[][].DividendPaidRatio`、`[][].DividendTTM`、`[][].EBIT`、`[][].EPS`、`[][].EPSTTM`、`[][].EPS_Q`、`[][].EndDate`、`[][].EnterpriseFreeCFPS`、`[][].EnterpriseType`、`[][].EquityMultipler`、`[][].FCFE`、`[][].FCFF`、`[][].FinancialExpense`、`[][].FinancialExpense_Q`、`[][].GoodsSaleServiceRenderCash`、`[][].GoodsSaleServiceRenderCash_Q`、`[][].GrossIncomeRatio`、`[][].GrossIncomeRatioTTM`、`[][].GrossIncomeRatio_Q`、`[][].GrossProfitTTM`、`[][].InfoPublDate`、`[][].IntangibleAssets`、`[][].InterestBearDebt`、`[][].Inventories`、`[][].InventoryTDays`、`[][].InventoryTRate`、`[][].InvestmentProperty`、`[][].LeaseLiabilities`、`[][].LoanAndAdvance`、`[][].LongDeferredExpense`、`[][].LongtermEquityInvest`、`[][].MainIncomePS`、`[][].MainProfitProportion`、`[][].NAPS`、`[][].NPDeductNonRecurringPL`、`[][].NPDeductNonRecurringPL_Q`、`[][].NPPCCGrowRate3Y`、`[][].NPParentCompanyCutYOY`、`[][].NPParentCompanyCutYOY_Q`、`[][].NPParentCompanyOwners`、`[][].NPParentCompanyOwnersTTM`、`[][].NPParentCompanyOwners_Q`、`[][].NPParentCompanyYOY`、`[][].NPParentCompanyYOY_Q`、`[][].NetAssetGrowRate`、`[][].NetCashFlowTTM`、`[][].NetFinanceCashFlow`、`[][].NetFinanceCashFlowTTM`、`[][].NetFinanceCashFlow_Q`、`[][].NetInvestCashFlow`、`[][].NetInvestCashFlowTTM`、`[][].NetInvestCashFlow_Q`、`[][].NetOperCycle`、`[][].NetOperateCashFlow`、`[][].NetOperateCashFlowTTM`、`[][].NetOperateCashFlowYOY`、`[][].NetOperateCashFlowYOY_Q`、`[][].NetOperateCashFlow_Q`、`[][].NetProfitRatio`、`[][].NetProfitRatioTTM`、`[][].NonCurrentAssetIn1Year`、`[][].NonCurrentLiabilityIn1Year`、`[][].NotAccountsPayable`、`[][].ORComGrowRate3Y`、`[][].OperCashFlowPS`、`[][].OperCashFlowPSTTM`、`[][].OperCashFlowPS_Q`、`[][].OperCashInToDueDebt_Q`、`[][].OperProfitGrowRate`、`[][].OperProfitGrowRate_Q`、`[][].OperatingCost`、`[][].OperatingCostTTM`、`[][].OperatingCost_Q`、`[][].OperatingExpense`、`[][].OperatingExpense_Q`、`[][].OperatingProfit`、`[][].OperatingProfitTTM`、`[][].OperatingProfit_Q`、`[][].OperatingRevenue`、`[][].OperatingRevenueGrowRate`、`[][].OperatingRevenueGrowRate_Q`、`[][].OperatingRevenuePSTTM`、`[][].OperatingRevenueTTM`、`[][].OperatingRevenue_Q`、`[][].OtherCurrentAssets`、`[][].OtherCurrentLiability`、`[][].OtherNonCurrentAssets`、`[][].OtherPayableED`、`[][].OtherReceivableED`、`[][].PaidInCapital`、`[][].QuickRatio`、`[][].RAndD`、`[][].RAndD_Q`、`[][].ROA`、`[][].ROATTM`、`[][].ROE`、`[][].ROECut`、`[][].ROECut_Q`、`[][].ROETTM`、`[][].ROEWeighted`、`[][].ROE_Q`、`[][].ROIC`、`[][].ReceivablesFin`、`[][].RetainedEarningsPS`、`[][].RetainedProfit`、`[][].RoeYOY`、`[][].RoeYOY_Q`、`[][].SEWithoutMI`、`[][].SalariesPayable`、`[][].SecuCode`、`[][].ShareholderFreeCFPS`、`[][].SurplusReserveFund`、`[][].SurplusReserveFundPS`、`[][].TConstruInProcess`、`[][].TORGrowRate`、`[][].TORGrowRate_Q`、`[][].TotalAdminExpense`、`[][].TotalAdminExpense_Q`、`[][].TotalAssetGrowRate`、`[][].TotalAssetTRate`、`[][].TotalCurrentAssets`、`[][].TotalCurrentLiability`、`[][].TotalFixedAsset`、`[][].TotalLiability`、`[][].TotalNonCurrentAssets`、`[][].TotalNonCurrentLiability`、`[][].TotalOperateRevenuePS`、`[][].TotalOperatingCost`、`[][].TotalOperatingCostTTM`、`[][].TotalOperatingCost_Q`、`[][].TotalOperatingRevenue`、`[][].TotalOperatingRevenueTTM`、`[][].TotalOperatingRevenue_Q`、`[][].TotalProfeiGrowRate`、`[][].TotalProfeiGrowRate_Q`、`[][].TotalProfit`、`[][].TotalProfit_Q`、`[][].TotalShareholderEquity`、`[][].UndividedProfit`、`[][].UsufructAssets`、`[][].WorkingCapital`、`[][].code`、`[][].type`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- derived：`FCFE`、`FCFF`
  - 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源/历史备注：第 15 轮：专业版 MCP ashare_finance(code=sh600519,num=1) 实测三表：income 85 字段、balance 63、cashflow 31；合并去重 167 字段（原文档表 83 仅 income）；本项目 finance 为长表 4 字段（27 指标，结构不同），非逐字段同名映射；已映射 0 个，其余未映射；finance-batch 仍只有文档 82 字段（未实测，可能同样低估）；第 35 轮：新增 metric_candidates 21 个（ashareapi 原始宽表字段→既有 finance 长表 metric 名称的概念对应，如 TotalOperatingRevenue→total_revenue、NPParentCompanyOwners→net_profit、ROE→roe、NetOperateCashFlow→operating_cash_flow 等）；仍非 field-level mapped，未计入 mapped_fields；实现需按报告期从宽表抽取并校验单位/口径；第 88 轮：21 个 metric_candidates 提升为 mapped_fields（映射到 finance.value + project_metric，capability finance；FINANCE_METRICS 已实现对应 metric）；已映射 21/167；第 89 轮：新增 TotalAssetTRate→asset_turnover、InventoryTRate→inventory_turnover 映射（2 个）；已映射 23/167；第 92 轮：新增 code/SecuCode/EndDate/InfoPublDate 映射（4 个；身份/日期）；已映射 27/167；第 109 轮：FINANCE_METRICS 扩容 13 个指标（每股现金流/自由现金流/公积金/盈余公积/留存收益/ROIC/周转率与天数等）并映射 raw 字段 13 个；已映射 40/167；2026-12-19 新候选：AKShare stock_profit_sheet_ths 实测 2550 行/51 metrics（operating_profit、profit_total、research_and_development_expenses、operating_income_total 等），可作 finance 剩余 raw 字段抽取候选；未计入 mapped，需实现新能力/核对口径；第 122 轮：新增 financeSheet 能力（同花顺利润表 long table，实测 2550 行/51 metrics）并映射 7 个 raw 字段（OperatingProfit/TotalProfit/RAndD/OperatingRevenue/TotalOperatingCost/TotalAdminExpense/OperatingExpense）；已映射 47/167，unmapped 120；第 123 轮：financeSheet 再映射 9 个 raw 字段（FinancialExpense→value benefit_finance_fee；8 个 _Q 字段→single，对应 operating_profit/profit_total/operating_costs_total/manage_fee/sales_fee/research_and_development_expenses/benefit_finance_fee/operating_costs）；已映射 56/167，unmapped 111；第 124 轮：financeSheet 扩展 statement（profit/balance/cashflow）并映射资产负债表/现金流量表 raw 字段 28 个；已映射 84/167，unmapped 83；第 125 轮：按 raw 样例值与被测 THS 三表 metric value/single 精确匹配，再新增 21 个映射；已映射 105/167，unmapped 62；第 126 轮：按 raw 增长率样例值（%）与 THS yoy/single_yoy×100 匹配，再新增 15 个映射（EPS/扣非/归母/营业利润/营收/总营收/利润总额/净资产/总资产/经营现金流增长率）；已映射 120/167，unmapped 47；第 127 轮：UndividedProfit→finance.value undistributed_profit_per_share（1 个；疑似每股口径需核对）；已映射 121/167，unmapped 46；第 130 轮：FINANCE_METRICS 新增 operating_revenue_per_share（每股营业收入）并映射 MainIncomePS（1 个）；已映射 122/167，unmapped 45；第 130 轮：新增 operating_revenue_per_share 指标后实测 2026-09-30 每股营业收入 104.769755，与 raw MainIncomePS 样例 72.5579 不一致，未对 MainIncomePS 做映射（保留 unmapped，待口径核对）；2026-12-19 新候选：AKShare stock_financial_analysis_indicator(600519,2025) 实测 7 行/86 列（加权 ROE、每股资本公积/未分配利润、增长率、周转/流动性等），可作 finance 剩余 raw 字段候选；未计入 mapped；第 137 轮：新增 financeIndicator 能力（AKShare stock_financial_analysis_indicator，94 个 capability，23 字段）并映射 ROEWeighted→financeIndicator.weighted_roe（样例值精确匹配 16.75）；已映射 122/167，unmapped 45；第 139 轮：DividendPaidRatio→financeIndicator.dividend_payout_ratio（语义对应；该源近期值为 null 待核对）；已映射 123/167，unmapped 44；第 141 轮：financeSheet balance 新增派生 metric derived_working_capital（total_current_assets-current_total_debt）并映射 raw WorkingCapital（样例精确匹配）；已映射 124/167，unmapped 43；第 142 轮：financeSheet profit/cashflow 派生 TTM metric（最近 4 个 single 之和），并映射 10 个 raw TTM 字段（OperatingProfitTTM/OperatingRevenueTTM/TotalOperatingRevenueTTM/OperatingCostTTM/TotalOperatingCostTTM/NPParentCompanyOwnersTTM/NetOperateCashFlowTTM/NetInvestCashFlowTTM/NetFinanceCashFlowTTM/NetCashFlowTTM）；已映射 134/167，unmapped 33；第 144 轮：financeSheet profit 新增派生 gross_profit_ttm/gross_margin_ttm/gross_margin_q 并映射 GrossProfitTTM/GrossIncomeRatioTTM/GrossIncomeRatio_Q；已映射 137/167，unmapped 30；第 145 轮：profit 派生 net_profit_ratio_ttm 并映射 NetProfitRatioTTM（1 个；实测 47.9476 vs 样例 49.5774 需核对）；已映射 138/167，unmapped 29；第 148 轮：profit 派生 main_profit_proportion（营业利润/利润总额*100）并映射 MainProfitProportion（实测 99.9575 vs 样例 99.9558）；已映射 139/167，unmapped 28；第 150 轮：DividendPS→dividend.cash_dividend_ratio（每股×10=每10股；25.60×10=256 与实测算术匹配）；已映射 140/167，unmapped 27；第 153 轮：新增 financeKeyIndicator 能力（96，同花顺关键指标长表 24 metrics）并映射 NPParentCompanyCutYOY_Q/RoeYOY/OperCashFlowPS_Q 3 个字段；已映射 143/167，unmapped 24；2026-12-24 第 2 轮（finance）：新增 financeRatios 能力（19 字段，THS profit/balance/cashflow 同期合并派生），补齐 11 个字段映射（EPS/EPSTTM/MainIncomePS/OperatingRevenuePSTTM/OperCashFlowPSTTM/CashFlowPSTTM/ROETTM/ROE_Q/ROECut/ROECut_Q/ROATTM）；已映射 154/167。实测 sh600519 2026-09-30 与 ashareapi 参考值误差 <1e-4（EPS 51.570574 vs 51.5706；ROETTM 30.294731 vs 30.2947；MainIncomePS 104.769755 vs 104.7698 等）；TTM/每股仅最新报告期有完整值，旧期 TTM 可能为 null；非 ashareapi 官方口径。；2026-12-24 第 3 轮（finance）：financeRatios 再补 4 字段（EBIT/RoeYOY_Q/NPPCCGrowRate3Y/ORComGrowRate3Y）；已映射 158/167，余 9。RoeYOY_Q 与参考值差 0.0001（派生舍入）；EBIT/FCFE/FCFF 口径非 ashareapi 官方，仅按公式核对。；2026-12-24 第 5 轮（finance）：financeRatios 扩展至 24 字段，补 InterestBearDebt→interest_bear_debt；已映射 159/167，余 8。；2026-12-24 第 7 轮（finance）：financeRatios 扩展至 25 字段，补 DebtARatioCutADRecp→debt_ratio_cut_ad_recp；已映射 160/167，余 7。；2026-12-24 第 8 轮（finance）：financeRatios 扩展至 26 字段，补 OperCashInToDueDebt_Q→oper_cash_in_to_due_debt_q；已映射 161/167，余 6。；2026-12-24 第 9 轮（finance）：financeRatios 扩展至 27 字段，补 NetOperCycle→net_oper_cycle（近似）；已映射 162/167，余 5。；2026-12-24 第 10 轮（finance）：financeSheet 新增 statement 字段并映射 ashareapi type（income↔profit 语义）；已映射 163/167，余 4。；2026-12-24 第 11 轮（finance）：dividend 能力新增 dividend_ttm 并映射 DividendTTM；已映射 164/167，余 3。

### P0 · `etf` — /v1/etf（partial）

- 项目能力：`etfSpot`、`etfShares`、`etfPcf`、`etfThsSpot`、`etfSize`、`etfProfile`、`etfHoldingsSummary`
- 计数：mapped 59 / derived 21 / candidate 39 / unavailable 0（总 119）
- 来源路线：AKShare fund_etf_spot_em / fund_etf_hist_em / fund_etf_holdings_tx / fund_etf_pcf / fund_etf_scale_sse 等（已安装）；项目仅 etfSpot(13)+etfShares(5) 已接入
- candidate：`divTtm`、`divTtmPct`、`netValue`、`netValueTotal`、`pb`、`pbPct`、`pcfTtm`、`pcfTtmPct`、`peTtm`、`peTtmPct`、`peg`、`pegPct`、`psTtm`、`psTtmPct`、`roe`、`roePct`、`totalAsset`、`priceLimit`、`investScope`、`investStrategy`、`serviceFee`、`holderAccount`、`individualHolderShare`、`individualHolderRatio`、`institutionHolderShare`、`institutionHolderRatio`、`top10Share`、`top10Ratio`、`totalAssets`、`stockRatio`、`bondRatio`、`commodityRatio`、`fundRatio`、`keyAssetRatio`、`isTPlus0`、`intro`、`experienceYears`、`returnDuringTenure`、`ratio`
- derived：`etfDiscAvgM`、`etfDiscAvgQ`、`etfDiscAvgW`、`etfDiscAvgY`、`etfInFlow`、`etfInFlowMAvg`、`etfInFlowQAvg`、`etfInFlowWAvg`、`etfInFlowYAvg`、`etfSizeMChg`、`etfSizeQChg`、`etfSizeWChg`、`etfSizeYChg`、`etfTurnoverRAvgM`、`etfTurnoverRAvgQ`、`etfTurnoverRAvgW`、`etfTurnoverRAvgY`、`discountRatioCurve`、`avgDiscountRatioCurve`、`indexDailyChange`、`index1YReturn`
  - 备注：候选由 ETF 行情/份额/净值历史本地派生（需先落地 etfNavHistory 等并验证公式）
- 来源/历史备注：第 17 轮：继续实测 etf 其他 kind：持仓/公司/财务字段已在 详情 并集中（无新增）；净值 kind 新增 navChange,navChangePct,unitNav 3 字段（date/nav/closePrice 已有）；kind=持有人 sh510300/sh510050 均返回未查到数据，字段未知。etf 合并去重后共 119 字段（原文档 59）；已映射 4（date/code/name/chgPct），unmapped 115；其他未知/未实测仅 持有人；财务等有数据但未映射；第 25 轮补充复用映射 4 个字段；第 39 轮：changePct→etfSpot.change_pct、etfType→etfShares.etf_type（2 个；已映射 10/119）；第 40 轮：新增 derived_candidates 22 个（chgPct5D/20D/60D/52W/YTD、return1M/3M/6M/1Y/3Y、ytdReturn、maxDrawdown1M/3M/6M/1Y/3Y、ytdMaxDrawdown、etfTurnoverR 及 M/Q/W/Y 均值；可由 etfKlineHistory（+etfShares）派生，尚未实现，不计入 mapped_fields）；第 56 轮：trackIndexCode→indexList.code、trackIndexName→indexList.name（2 个；按指数代码归一关联；indexList 为项目已接入能力）已映射 12/119；第 63 轮：etfKlineHistory 新增 5 个 trailing return 字段（chg_pct_5d/20d/60d/52w/ytd）并映射 etf.chgPct5D/20D/60D/52W/Ytd；derived_candidates 22→17；已映射 17/119；第 64 轮：etfKlineHistory 新增 12 个 return/max_drawdown 字段并映射 return1M/3M/6M/1Y/3Y、ytdReturn、maxDrawdown1M/3M/6M/1Y/3Y、ytdMaxDrawdown；derived_candidates 17→5（余 etfTurnoverR 及 M/Q/W/Y 均值）；已映射 29/119；第 66 轮：etfTurnover→etfSpot.amount（与 turnoverValue 样例同值；1 个）；已映射 30/119；第 67 轮：etfKlineHistory 新增 amount_avg_w/m/q/y 并映射 etfTurnoverAvgM/Q/W/Y（4 个；交易日窗口近似）；已映射 34/119；2026-12-19 新候选：AKShare fund_etf_pcf(510300) 实测 300 行/16 列（交易日期、现金差额 36131、申赎单位净值等），可作 prlist* 字段候选；未计入 mapped；第 136 轮：已实现 etfPcf 能力（AKShare fund_etf_pcf，93 个 capability）并映射 prlistDate→etfPcf.trade_date、prlistCashBalance→etfPcf.cash_difference（2 个，etf 34→36/119、unmapped 85→83）；prlistMarketVal/prlistTop20Ratio 尚未映射；已映射 36/119，unmapped 83；第 138 轮：etfPcf 新增派生字段 component_market_value（申赎单位净值-现金差额）并映射 prlistMarketVal→component_market_value（样例 3625491 精确匹配）；已映射 37/119，unmapped 82；第 147 轮：新增 etfThsSpot 能力（95，AKShare fund_etf_spot_ths，16 字段）并映射 nav/unitNav/navChange/navChangePct/purchaseStatus/redemptionStatus 6 个字段（语义/口径近似；实测 510300 2026-12-18）；已映射 43/119，unmapped 76；2026-12-24 第 12 轮：新增 etfSize 能力，映射 etfSize/size 共 2 字段（仅上交所 ETF；sh510300 实测精确一致）；已映射 45/119，余 74。；2026-12-24 第 13 轮：新增 etfProfile（16 字段，AKShare fund_info_ths），映射 establishDate/manageInstitution/trusteeInstitution/managementFee/custodyFee/subscriptionFee 6 个字段；已映射 51/119，余 68；subscriptionFee 取最高认购费，申购费另存 max_purchase_fee 待口径核对。；2026-12-24 第 14 轮：etfSize 扩展 price/discount_rate 字段，映射 etfDisc/disc（折溢价率近似；实际快照与 ashareapi 早间样本时点不同）；已映射 53/119，余 66。；2026-12-24 第 15 轮：etfSize 扩展 shares_chg/shares_chg_ratio，映射 sharesChg/sharesChgRatio（上一交易日份额向前回溯；sh510300 与参考精确/舍入一致）；已映射 55/119，余 64。；2026-12-24 第 16 轮：etfSize 扩展 turnover_rate，映射 turnoverRate/etfTurnoverR（盘中快照近似；sh510300 实测 0.2639%，参考 0.25% 时点不同）；已映射 57/119，余 62。；2026-12-24 第 17 轮：新增 etfHoldingsSummary（holdings_count/top10_ratio/top20_ratio/total_weight），映射 prlistTop20Ratio→top20_ratio（近似，腾讯持仓 vs ashareapi 32.15）；已映射 58/119，余 61。；2026-12-24 第 18 轮：etfSize 新增 etf_size_yi 并映射 totalMV（单位亿元；sh510300=2716.79 vs 参考 2681.43，时点/净值日期近似）；已映射 59/119，余 60。

### P0 · `calendar` — /v1/calendar（partial）

- 项目能力：`disclosureSchedule`、`dividend`、`earningsReport`、`newIpo`、`restrictedRelease`
- 计数：mapped 17 / derived 0 / candidate 52 / unavailable 0（总 69）
- 来源路线：事件日历多表：financial_report（disclosureSchedule/earningsReport 部分相关）、dividend（dividend 能力相关）、ipo（newIpo/ipoReview 相关）、lockup_release（restrictedRelease 相关）、rights_issue（无直接能力）、meeting（无直接能力）；字段级映射待逐表核对，当前未标记已映射字段；第 24 轮补充复用映射：common market/symbol/stockName→disclosureSchedule（market/code/name）、financial disclosureDate→first_appointment、eps→earningsReport.eps、dividend title→cash_dividend_desc/registrationDate→record_date/exDividendDate→ex_dividend_date、ipo name→newIpo.name/price→newIpo.issue_price
- candidate：`type`、`meetingDate`、`meetingName`、`percent`、`data`、`data.dividend`、`data.dividend[].date`、`data.dividend[].dividendDistributionDate`、`data.dividend[].exDividendDate`、`data.dividend[].exRightsDate`、`data.dividend[].listingDate`、`data.dividend[].market`、`data.dividend[].paymentDate`、`data.dividend[].registrationDate`、`data.dividend[].stockName`、`data.dividend[].symbol`、`data.dividend[].title`、`data.dividend[].type`、`data.lockup_release`、`data.lockup_release[].amount`、`data.lockup_release[].date`、`data.lockup_release[].market`、`data.lockup_release[].percent`、`data.lockup_release[].stockName`、`data.lockup_release[].symbol`、`data.meeting`、`data.meeting[].date`、`data.meeting[].market`、`data.meeting[].meetingDate`、`data.meeting[].meetingName`、`data.meeting[].stockName`、`data.meeting[].symbol`、`tables`、`tables[].rows`、`tables[].rows[].amount`、`tables[].rows[].date`、`tables[].rows[].dividendDistributionDate`、`tables[].rows[].exDividendDate`、`tables[].rows[].exRightsDate`、`tables[].rows[].listingDate`、`tables[].rows[].market`、`tables[].rows[].meetingDate`、`tables[].rows[].meetingName`、`tables[].rows[].paymentDate`、`tables[].rows[].percent`、`tables[].rows[].registrationDate`、`tables[].rows[].stockName`、`tables[].rows[].symbol`、`tables[].rows[].title`、`tables[].rows[].type`、`tables[].slug`、`tables[].title`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：第 12 轮：专业版 MCP ashare_calendar 实测为多段结构（dividend/ipo/meeting/lockup_release/rights_issue，各段字段不同；financial_report 取自文档样表），合并去重 21 个字段（原文档表仅 7 字段）；当前无单一既有能力完整对应（相关：dividend/newIpo/restrictedRelease/disclosureSchedule/earningsReport 等可覆盖部分表字段），仍为 gap_candidate；需按事件表分别找来源/映射；第 24 轮：calendar 改为 partial，10/21 字段映射到既有能力（disclosureSchedule/dividend/earningsReport/newIpo）；meeting/lockup_release/rights_issue 表字段及 date/epsYoy/exRightsDate/paymentDate/dividendDistributionDate/listingDate/type 未映射；title/registrationDate/exDividendDate/disclosureDate/price/name 为语义近似映射（日期格式/口径/表归属需实现时核对）；第 28 轮补充 candidate_sources（lockup_release amount/percent、rights_issue 按代码 cninfo 配股接口、meeting 无候选等；均未计入 mapped_fields）；第 78 轮：exRightsDate→dividend.ex_dividend_date、listingDate→newIpo.listing_date（2 个；语义近似）；已映射 12/21；2026-12-24 第 4 轮：dividend 能力新增 payment_date（akshare_dividend_cninfo 派息日；实测 sh601800 2026-09-30 报告期=2026-12-25 ↔ ashareapi calendar paymentDate=2026-12-25 一致）与 shares_arrival_date（股份到账日；calendar dividendDistributionDate 语义近似，现金样例为空、非空未验证）；calendar.lockup_release.amount→restrictedRelease.release_shares（万股×10000；实测 sz000683 2026-12-24 33347.56 万股 ↔ 333,475,587 股）；已映射 15/21，余 date、epsYoy、type、meetingDate、meetingName、percent。；2026-12-24 第 20 轮：date→restrictedRelease.date（仅 lockup_release 表；实测 sz000683 2026-12-24 一致）；已映射 16/21，余 5。；2026-12-24 第 23 轮：epsYoy→financeSheet.yoy（project_metric basic_eps；同花顺同比小数×100；最新期样本与 ashareapi 0.00 一致；calendar 样例未实测）；已映射 17/21，余 4。

### P0 · `sector-valuation` — /v1/sector-valuation（partial）

- 项目能力：`industryPe`
- 计数：mapped 2 / derived 0 / candidate 31 / unavailable 0（总 33）
- 来源路线：AKShare 无板块估值函数（仅个股估值/行业 PE 等有限接口 stock_industry_pe_ratio_cninfo 不覆盖 PB/PS/PCF/股息率/历史百分位）；需另找开放许可源
- candidate：`code`、`DivTTM`、`DivTTMPct`、`DivTTMPrevM`、`DivTTMPrevQ`、`DivTTMPrevW`、`DivTTMPrevY`、`PbLF`、`PbLFPct`、`PbLFPrevM`、`PbLFPrevQ`、`PbLFPrevW`、`PbLFPrevY`、`PcfTTM`、`PcfTTMPct`、`PcfTTMPrevM`、`PcfTTMPrevQ`、`PcfTTMPrevW`、`PcfTTMPrevY`、`PeTTM`、`PeTTMPct`、`PeTTMPrevM`、`PeTTMPrevQ`、`PeTTMPrevW`、`PeTTMPrevY`、`PsTTM`、`PsTTMPct`、`PsTTMPrevM`、`PsTTMPrevQ`、`PsTTMPrevW`、`PsTTMPrevY`
- 来源/历史备注：33 字段板块估值 + 多周期历史百分位；当前无能力且无已验证完整候选；2026-12-18 替代源只读探测：CNINFO 行业静态 PE（120 行/12 列）可作部分参考，但仅静态 PE/总市值/净利润/行业身份，不含 PB/PS/PCF/Div/分位/prev*，不能替代 33 字段；未映射不变；第 108 轮：industryPe 能力新增后，仅 name→industry_name、EndDate→change_date 两条语义身份/日期映射；其余 31 字段未映射（静态 PE 不等价 PeTTM/PB/PS/PCF/Div/分位/prev*）；已映射 2/33

### P0 · `consensus` — /v1/consensus（partial）

- 项目能力：`profitForecast`、`profitForecastNet`、`institutionRatings`
- 计数：mapped 4 / derived 0 / candidate 25 / unavailable 0（总 29）
- 来源路线：AKShare stock_profit_forecast_em/ths（EPS/净利润预测，已接入 profitForecast/profitForecastNet 部分）；营收预测/估值倍数/目标价需扩展
- candidate：`revenue`、`pe`、`pb`、`ps`、`revenueYoy`、`netProfitYoy`、`data`、`data[].code`、`data[].data`、`data[].data[].eps`、`data[].data[].institutionCnt`、`data[].data[].netProfit`、`data[].data[].netProfitYoy`、`data[].data[].pb`、`data[].data[].pe`、`data[].data[].ps`、`data[].data[].revenue`、`data[].data[].revenueYoy`、`data[].data[].year`、`data[].ok`、`data[].symbol`、`data[].targetPrice`、`failed`、`requested`、`returned`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：10 字段映射 4（eps→avg_eps 等）；revenue/pe/pb/ps/revenueYoy/netProfitYoy 未映射；实测线上响应另有 targetPrice/symbol

### P0 · `fund` — /v1/fund（partial）

- 项目能力：`fundFlow`、`lhb`、`blockTrade`、`marginTrading`
- 计数：mapped 6 / derived 0 / candidate 21 / unavailable 0（总 27）
- 来源路线：综合端点：main_net/date 来自已接入 fundFlow；lhb/block_trades/margin 为嵌套对象，可由已接入 lhb/blockTrade/marginTrading 组合；5/10/20 日净额与排名需扩展
- candidate：`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`、`block_trades[].BuySalesDepartment`、`block_trades[].CloseDiscountRate`、`block_trades[].SellSalesDepartment`、`block_trades[].SerialNumber`、`block_trades[].TradingType`、`block_trades[].TurnoverPrice`、`block_trades[].TurnoverValue`、`margin.FinanceBuyValue`、`margin.FinanceRefundValue`、`margin.FinanceValue`、`margin.FinanceValueDOD`、`margin.SecurityValue`、`margin.SecurityValueDOD`、`margin.TradingValue`、`margin.TradingValueDif`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：12 字段中 2 个直接映射，lhb/block_trades/margin 对应已有能力（嵌套）；其余排名/多日净额/close 需扩展/派生；第 36 轮补充 candidate_sources：lhb/lhb_details/block_trades/margin 为嵌套对象，可由既有 lhb/lhbSeats/blockTrade/marginTrading 能力组合提供，非 field-level 映射未计入 mapped；第 38 轮：closePrice/close→quote.close（按日期+code 对齐 quote 日线历史；语义近似），已映射 3/12；第 73 轮：main_net_5d/10d/20d→fundFlow.main_net_5d/10d/20d（3 个；滚动和，数据不足 null）；已映射 6/12

### P0 · `lhb` — /v1/lhb（partial）

- 项目能力：`lhb`、`lhbAgency`、`lhbStockStats`、`lhbSeats`、`lhbSeatRank`
- 计数：mapped 18 / derived 8 / candidate 0 / unavailable 0（总 26）
- 来源路线：AKShare 龙虎榜各榜（已接入 lhb + lhbAgency/lhbActiveSeats/lhbSeats/lhbSeatRank/lhbStockStats/lhbTraderStats）；rank/tdDays 等需补
- derived：`rank`、`tdDays`、`upRate`、`exc`、`winNum`、`branchList`、`winRate`、`stockList`
  - 备注：候选由现有龙虎榜与行情历史本地派生（需先定义并验证胜率/区间口径）
- 来源/历史备注：第 21 轮：继续实测 lhb type=winseat（高胜率席位，21个）字段 id,name,netAmt,winRate,stockList（嵌套 code,name）；新增 stockList 1 个；lhb 并集 25→26；已映射仍 7，未映射 19；types_observed all+activeseat+winbuy+winseat；institution/hotmoney 未实测；第 22 轮补充复用映射：netBuyAmount→lhb.net_buy、changePct→lhbStockStats.change_pct、id→lhbActiveSeats.seat_code、stockName→lhbActiveSeats.stocks_bought、buyAmt→lhbActiveSeats.buy_amount（5 个；其中 stockName/code 为分号分隔多个证券、id 为席位代码）；lhb 已映射 12/26、未映射 14；第 48 轮：lhb 能力目录 5→20 字段（暴露 provider 既有 LHB_FIELDS：close,pct_change,lhb_buy,lhb_sell,lhb_amount,market_amount,net_buy_ratio,amount_ratio,turnover_rate,float_market_cap,interpret,after_1d/2d/5d/10d）；新增映射 buyAmount→lhb_buy、sellAmount→lhb_sell、totalBuyAmt→lhb_buy、netAmt→net_buy、bAmt→lhb_buy、sAmt→lhb_sell；已映射 18/26；unmapped rank,tdDays,upRate,exc,winNum,branchList,winRate,stockList

### P0 · `fund-flow` — /v1/fund-flow（partial）

- 项目能力：`fundFlow`
- 计数：mapped 8 / derived 0 / candidate 7 / unavailable 0（总 15）
- 来源路线：AKShare stock_fund_flow_individual_hist_em（主通道资金流已接入 fundFlow 6 字段）；MainIn/MainOut/Retail* 等需扩展
- candidate：`AvgDealPrice`、`MainAvgDealPrice`、`MainIn`、`MainOut`、`RetailAvgDealPrice`、`RetailIn`、`RetailOut`
- 来源/历史备注：15 字段仅 EndDate/MainNetFlow（→date/main_net）映射；small/medium/large/super_large_net 为本项目扩展，不在本 ashareapi 15 字段中；第 36 轮：代码/名称身份字段 code→aShareSpot.code、name→aShareSpot.name、SecuCode→aShareSpot.code（3 个；Semantic：aShareSpot 为当日快照，仅用其代码/简称字段），已映射 5/15；第 38 轮：closePrice/close→quote.close（按日期+code 对齐 quote 日线历史；语义近似），已映射 6/15；第 47 轮：fundFlow 能力目录扩展 6→15 字段（暴露既有 provider 的 close/pct_change/5 个净占比 + 新增派生 total_net、retail_net），映射 RetailNetFlow→fundFlow.retail_net、TotalNetFlow→fundFlow.total_net，ClosePrice 改为优先映射 fundFlow.close；已映射 8/15；剩余 unmapped AvgDealPrice,MainAvgDealPrice,MainIn,MainOut,RetailAvgDealPrice,RetailIn,RetailOut

### P0 · `fund-batch` — /v1/fund-batch（partial）

- 项目能力：`fundFlow`、`lhb`、`blockTrade`、`marginTrading`
- 计数：mapped 6 / derived 0 / candidate 6 / unavailable 0（总 12）
- 来源路线：同 fund（批量）
- candidate：`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`
- 来源/历史备注：12 字段同 fund；第 36 轮补充 candidate_sources：lhb/lhb_details/block_trades/margin 为嵌套对象，可由既有能力组合提供，未计入 mapped；第 38 轮：closePrice/close→quote.close（按日期+code 对齐 quote 日线历史；语义近似），已映射 3/12；第 73 轮：main_net_5d/10d/20d→fundFlow.main_net_5d/10d/20d（3 个；滚动和，数据不足 null）；已映射 6/12

### P0 · `limit-up` — /v1/limit-up（partial）

- 项目能力：`limitUp`
- 计数：mapped 11 / derived 0 / candidate 6 / unavailable 0（总 17）
- 来源路线：AKShare stock_zt_pool_em（已接入 limitUp 16 字段）；main_net/buy/sell、concepts、board_* 等需扩展
- candidate：`seal_amount_max`、`main_buy`、`main_sell`、`board_code`、`board_limit_count`、`reason`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：16 字段映射 9；7 未映射；第 25 轮补充复用映射 1 个字段；2026-12-24 第 22 轮：concepts→limitUp.industry（行业近似概念，弱映射）；已映射 11/16，余 5。

### P0 · `margin-trade` — /v1/margin-trade（partial）

- 项目能力：`marginTrading`
- 计数：mapped 9 / derived 0 / candidate 6 / unavailable 0（总 15）
- 来源路线：AKShare stock_margin_detail_sse/szse（已接入 marginTrading 9 字段）；收盘价/涨跌幅/两融交易额等需扩展
- candidate：`TradingValue`、`TradingValueDif`、`FinanceValueDOD`、`SecurityValueDOD`、`error`、`hint`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：13 字段映射 7；6 字段未映射；第 38 轮：closePrice/close→quote.close（按日期+code 对齐 quote 日线历史；语义近似），已映射 8/13；第 72 轮：changePct→aShareSpot.change_pct（1 个；日度/实时时点需核对）；已映射 9/13

### P0 · `snapshot` — /v1/snapshot（partial）

- 项目能力：`aShareSpot`
- 计数：mapped 31 / derived 0 / candidate 4 / unavailable 0（总 35）
- 来源路线：现有 aShareSpot 能力（akshare 主通道 + easyquotation 备用，引用 akshare 新浪行情 stock_zh_a_spot_sina 的 14 字段）已覆盖部分字段；其余字段待接 EM push2（stock_zh_a_spot_em/stock_bid_ask_em/估值等）或其他合规来源（当前 EM push2 限流，未验证）
- candidate：`status`、`speed`、`outer_vol`、`inner_vol`
- 来源/历史备注：第 10 轮：snapshot 部分覆盖（14/35 字段由现有 aShareSpot 能力提供：code/name/price/prev_close/open/high/low/change/change_pct/volume/amount/bid/ask/time←ticktime）；其余 21 字段（sec_type/currency/status/avg_price/amplitude/speed/turnover/outer_vol/inner_vol/pe_ttm/pe_dynamic/pe_static/pb/float_market_cap/total_market_cap/float_shares/total_shares/limit_up/limit_down/volume_ratio/bid_ask_diff）尚需 EM push2 或其他来源；stock_zh_a_spot_sina 实测 5582 行/14 列与 aShareSpot 字段对应，其余字段候选 EM 当前限流未验证；第 26 轮补充复用映射：turnover；第 37 轮：total_shares→shareCapital.total_shares、float_shares→shareCapital.tradable_shares（各 2 个；历史股本表口径/时点需核对）；新增 metric_candidates 4 个（pe_ttm→valuation 市盈率(TTM)、pe_static→市盈率(静)、pb→市净率、total_market_cap→总市值；不计入 mapped）；已映射 17/35；第 41 轮：新增 derived_candidates 8 个（amplitude/avg_price/bid_ask_diff/float_market_cap/total_market_cap/volume_ratio/limit_up/limit_down）；可派生但尚未实现，不计入 mapped_fields；第 42 轮：aShareSpot 能力新增 amplitude、avg_price 派生字段并完成实现（akshare 主通道/easyquotation 备用/synthetic 样例，测试 321/321 通过）；snapshot 映射 amplitude→aShareSpot.amplitude、avg_price→aShareSpot.avg_price；已映射 19/35；derived_candidates 余 6 个（bid_ask_diff,float_market_cap,total_market_cap,volume_ratio,limit_up,limit_down）；第 69 轮：sec_type→search.type（1 个；样例 GP-A；语义近似）；已映射 20/35；第 85 轮：currency→aShareSpot.currency（1 个；固定 CNY）；已映射 21/35；第 93 轮：pe_ttm/pe_static/pb/total_market_cap→valuation.value（带 project_indicator；4 个）；已映射 25/35；2026-12-19 easyquotation 腾讯快照字段扩展：pe_dynamic/float_market_cap/limit_up/limit_down/volume_ratio/bid_ask_diff 6 个映射到 aShareSpot（另 pe_static/pb/total_market_cap 此前已映射 valuation；本快照源亦提供但未重复映射）；已映射 31/35，unmapped status,speed,outer_vol,inner_vol

### P0 · `snapshot-batch` — /v1/snapshot-batch（partial）

- 项目能力：`aShareSpot`
- 计数：mapped 30 / derived 0 / candidate 4 / unavailable 0（总 34）
- 来源路线：现有 aShareSpot 能力（akshare 主通道 + easyquotation 备用，引用 akshare 新浪行情 stock_zh_a_spot_sina 的 14 字段）已覆盖部分字段；其余字段待接 EM push2（stock_zh_a_spot_em/stock_bid_ask_em/估值等）或其他合规来源（当前 EM push2 限流，未验证）
- candidate：`status`、`speed`、`outer_vol`、`inner_vol`
- 来源/历史备注：第 10 轮：snapshot-batch 部分覆盖（13/34 字段由现有 aShareSpot 能力提供，缺 code 键；其余 21 字段同 snapshot 尚需 EM/其他来源）；字段映射同 snapshot（去掉 code）；第 26 轮补充复用映射：turnover；第 37 轮：total_shares→shareCapital.total_shares、float_shares→shareCapital.tradable_shares（各 2 个；历史股本表口径/时点需核对）；新增 metric_candidates 4 个（pe_ttm→valuation 市盈率(TTM)、pe_static→市盈率(静)、pb→市净率、total_market_cap→总市值；不计入 mapped）；已映射 16/34；第 41 轮：新增 derived_candidates 8 个（amplitude/avg_price/bid_ask_diff/float_market_cap/total_market_cap/volume_ratio/limit_up/limit_down）；可派生但尚未实现，不计入 mapped_fields；第 42 轮：aShareSpot 能力新增 amplitude、avg_price 派生字段并完成实现（akshare 主通道/easyquotation 备用/synthetic 样例，测试 321/321 通过）；snapshot 映射 amplitude→aShareSpot.amplitude、avg_price→aShareSpot.avg_price；已映射 18/34；derived_candidates 余 6 个（bid_ask_diff,float_market_cap,total_market_cap,volume_ratio,limit_up,limit_down）；第 69 轮：sec_type→search.type（1 个；样例 GP-A；语义近似）；已映射 19/34；第 85 轮：currency→aShareSpot.currency（1 个；固定 CNY）；已映射 20/34；第 93 轮：pe_ttm/pe_static/pb/total_market_cap→valuation.value（带 project_indicator；4 个）；已映射 24/34；2026-12-19 easyquotation 腾讯快照字段扩展：pe_dynamic/float_market_cap/limit_up/limit_down/volume_ratio/bid_ask_diff 6 个映射到 aShareSpot（另 pe_static/pb/total_market_cap 此前已映射 valuation；本快照源亦提供但未重复映射）；已映射 30/34，unmapped status,speed,outer_vol,inner_vol

### P0 · `dividend` — /v1/dividend（partial）

- 项目能力：`dividend`
- 计数：mapped 9 / derived 0 / candidate 3 / unavailable 0（总 12）
- 来源路线：AKShare stock_fhps_detail_em + 巨潮 dividend_cninfo（已接入 dividend 19 字段双源 crosscheck）；现金分红金额/方案字段可继续扩展
- candidate：`dividendFlag`、`dividendType`、`proposalSn`
- 来源/历史备注：12 字段映射 7（语义近似）；5 个未映射（dividendFlag/dividendType/proposalSn/cashDiviRMB/totalCashDiviComRMB）；第 74 轮：cashDiviRMB→dividend.cash_dividend_ratio（元/10股，1 个）；totalCashDiviComRMB 仍需总额/股本派生未映射；已映射 8/12；第 75 轮：dividend 新增 total_cash_dividend（派生）并映射 totalCashDiviComRMB；已映射 9/12

### P0 · `finance-batch` — /v1/finance-batch（partial_schema）

- 项目能力：`finance`、`financeRatios`、`financeSheet`、`dividend`
- 计数：mapped 164 / derived 2 / candidate 1 / unavailable 0（总 167）
- 来源路线：同 finance（批量形态）
- candidate：`EnterpriseType`
- derived：`FCFE`、`FCFF`
  - 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源/历史备注：第 16 轮：专业版 MCP ashare_finance_batch(codes=sh600519,periods=1,fields=all) 实测返回 income/balance/cashflow 三表，字段与 finance 一致（income 85/balance 63/cashflow 31，合并去重 167）；原文档表 82 仅 income 子集；本项目 finance 长表结构不同，未逐字段映射（mapped 0），unmapped 167；外层 code/market 包装不计入行字段；第 35 轮：新增 metric_candidates 21 个（ashareapi 原始宽表字段→既有 finance 长表 metric 名称的概念对应，如 TotalOperatingRevenue→total_revenue、NPParentCompanyOwners→net_profit、ROE→roe、NetOperateCashFlow→operating_cash_flow 等）；仍非 field-level mapped，未计入 mapped_fields；实现需按报告期从宽表抽取并校验单位/口径；第 88 轮：21 个 metric_candidates 提升为 mapped_fields（映射到 finance.value + project_metric，capability finance；FINANCE_METRICS 已实现对应 metric）；已映射 21/167；第 89 轮：新增 TotalAssetTRate→asset_turnover、InventoryTRate→inventory_turnover 映射（2 个）；已映射 23/167；第 92 轮：新增 code/SecuCode/EndDate/InfoPublDate 映射（4 个；身份/日期）；已映射 27/167；第 109 轮：FINANCE_METRICS 扩容 13 个指标（每股现金流/自由现金流/公积金/盈余公积/留存收益/ROIC/周转率与天数等）并映射 raw 字段 13 个；已映射 40/167；2026-12-19 新候选：AKShare stock_profit_sheet_ths 实测 2550 行/51 metrics（operating_profit、profit_total、research_and_development_expenses、operating_income_total 等），可作 finance 剩余 raw 字段抽取候选；未计入 mapped，需实现新能力/核对口径；第 122 轮：新增 financeSheet 能力（同花顺利润表 long table，实测 2550 行/51 metrics）并映射 7 个 raw 字段（OperatingProfit/TotalProfit/RAndD/OperatingRevenue/TotalOperatingCost/TotalAdminExpense/OperatingExpense）；已映射 47/167，unmapped 120；第 123 轮：financeSheet 再映射 9 个 raw 字段（FinancialExpense→value benefit_finance_fee；8 个 _Q 字段→single，对应 operating_profit/profit_total/operating_costs_total/manage_fee/sales_fee/research_and_development_expenses/benefit_finance_fee/operating_costs）；已映射 56/167，unmapped 111；第 124 轮：financeSheet 扩展 statement（profit/balance/cashflow）并映射资产负债表/现金流量表 raw 字段 28 个；已映射 84/167，unmapped 83；第 125 轮：按 raw 样例值与被测 THS 三表 metric value/single 精确匹配，再新增 21 个映射；已映射 105/167，unmapped 62；第 126 轮：按 raw 增长率样例值（%）与 THS yoy/single_yoy×100 匹配，再新增 15 个映射（EPS/扣非/归母/营业利润/营收/总营收/利润总额/净资产/总资产/经营现金流增长率）；已映射 120/167，unmapped 47；第 127 轮：UndividedProfit→finance.value undistributed_profit_per_share（1 个；疑似每股口径需核对）；已映射 121/167，unmapped 46；第 130 轮：FINANCE_METRICS 新增 operating_revenue_per_share（每股营业收入）并映射 MainIncomePS（1 个）；已映射 122/167，unmapped 45；第 130 轮：新增 operating_revenue_per_share 指标后实测 2026-09-30 每股营业收入 104.769755，与 raw MainIncomePS 样例 72.5579 不一致，未对 MainIncomePS 做映射（保留 unmapped，待口径核对）；2026-12-19 新候选：AKShare stock_financial_analysis_indicator(600519,2025) 实测 7 行/86 列（加权 ROE、每股资本公积/未分配利润、增长率、周转/流动性等），可作 finance 剩余 raw 字段候选；未计入 mapped；第 137 轮：新增 financeIndicator 能力（AKShare stock_financial_analysis_indicator，94 个 capability，23 字段）并映射 ROEWeighted→financeIndicator.weighted_roe（样例值精确匹配 16.75）；已映射 122/167，unmapped 45；第 139 轮：DividendPaidRatio→financeIndicator.dividend_payout_ratio（语义对应；该源近期值为 null 待核对）；已映射 123/167，unmapped 44；第 141 轮：financeSheet balance 新增派生 metric derived_working_capital（total_current_assets-current_total_debt）并映射 raw WorkingCapital（样例精确匹配）；已映射 124/167，unmapped 43；第 142 轮：financeSheet profit/cashflow 派生 TTM metric（最近 4 个 single 之和），并映射 10 个 raw TTM 字段（OperatingProfitTTM/OperatingRevenueTTM/TotalOperatingRevenueTTM/OperatingCostTTM/TotalOperatingCostTTM/NPParentCompanyOwnersTTM/NetOperateCashFlowTTM/NetInvestCashFlowTTM/NetFinanceCashFlowTTM/NetCashFlowTTM）；已映射 134/167，unmapped 33；第 144 轮：financeSheet profit 新增派生 gross_profit_ttm/gross_margin_ttm/gross_margin_q 并映射 GrossProfitTTM/GrossIncomeRatioTTM/GrossIncomeRatio_Q；已映射 137/167，unmapped 30；第 145 轮：profit 派生 net_profit_ratio_ttm 并映射 NetProfitRatioTTM（1 个；实测 47.9476 vs 样例 49.5774 需核对）；已映射 138/167，unmapped 29；第 148 轮：profit 派生 main_profit_proportion（营业利润/利润总额*100）并映射 MainProfitProportion（实测 99.9575 vs 样例 99.9558）；已映射 139/167，unmapped 28；第 150 轮：DividendPS→dividend.cash_dividend_ratio（每股×10=每10股；25.60×10=256 与实测算术匹配）；已映射 140/167，unmapped 27；第 153 轮：新增 financeKeyIndicator 能力（96，同花顺关键指标长表 24 metrics）并映射 NPParentCompanyCutYOY_Q/RoeYOY/OperCashFlowPS_Q 3 个字段；已映射 143/167，unmapped 24；2026-12-24 第 2 轮（finance-batch）：新增 financeRatios 能力（19 字段，THS profit/balance/cashflow 同期合并派生），补齐 11 个字段映射（EPS/EPSTTM/MainIncomePS/OperatingRevenuePSTTM/OperCashFlowPSTTM/CashFlowPSTTM/ROETTM/ROE_Q/ROECut/ROECut_Q/ROATTM）；已映射 154/167。实测 sh600519 2026-09-30 与 ashareapi 参考值误差 <1e-4（EPS 51.570574 vs 51.5706；ROETTM 30.294731 vs 30.2947；MainIncomePS 104.769755 vs 104.7698 等）；TTM/每股仅最新报告期有完整值，旧期 TTM 可能为 null；非 ashareapi 官方口径。；2026-12-24 第 3 轮（finance-batch）：financeRatios 再补 4 字段（EBIT/RoeYOY_Q/NPPCCGrowRate3Y/ORComGrowRate3Y）；已映射 158/167，余 9。RoeYOY_Q 与参考值差 0.0001（派生舍入）；EBIT/FCFE/FCFF 口径非 ashareapi 官方，仅按公式核对。；2026-12-24 第 5 轮（finance-batch）：financeRatios 扩展至 24 字段，补 InterestBearDebt→interest_bear_debt；已映射 159/167，余 8。；2026-12-24 第 7 轮（finance-batch）：financeRatios 扩展至 25 字段，补 DebtARatioCutADRecp→debt_ratio_cut_ad_recp；已映射 160/167，余 7。；2026-12-24 第 8 轮（finance-batch）：financeRatios 扩展至 26 字段，补 OperCashInToDueDebt_Q→oper_cash_in_to_due_debt_q；已映射 161/167，余 6。；2026-12-24 第 9 轮（finance-batch）：financeRatios 扩展至 27 字段，补 NetOperCycle→net_oper_cycle（近似）；已映射 162/167，余 5。；2026-12-24 第 10 轮（finance-batch）：financeSheet 新增 statement 字段并映射 ashareapi type（income↔profit 语义）；已映射 163/167，余 4。；2026-12-24 第 11 轮（finance-batch）：dividend 能力新增 dividend_ttm 并映射 DividendTTM；已映射 164/167，余 3。

### P0 · `macro` — /v1/macro（partial）

- 项目能力：`macro`
- 计数：mapped 3 / derived 1 / candidate 2 / unavailable 0（总 6）
- 来源路线：AKShare 宏观 + 15 个官方宏观源（已接入 macro 多源）；预测/前值/公布时间需另取或扩展
- candidate：`ForecastValue`、`OccurTime`
- derived：`FormerValue`
  - 备注：可由上一期本地观测派生（待实现）
- 来源/历史备注：6 字段映射 3；ForecastValue/FormerValue/OccurTime 未映射

### P1 · `notice` — /v1/notice（partial）

- 项目能力：`announcement`
- 计数：mapped 5 / derived 0 / candidate 18 / unavailable 0（总 23）
- 来源路线：AKShare stock_notice_report / 巨潮公告（已接入 announcement akshare+cninfo 6 字段子集）
- candidate：`Ftranslate`、`id`、`newstype`、`update_time`、`count`、`data`、`data[].Ftranslate`、`data[].id`、`data[].newstype`、`data[].symbol`、`data[].time`、`data[].title`、`data[].type`、`data[].update_time`、`data[].url`、`limit`、`offset`、`total`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：9 字段映射 5；id/Ftranslate/newstype/update_time 未映射

### P1 · `hot` — /v1/hot（partial）

- 项目能力：`hot`
- 计数：mapped 13 / derived 0 / candidate 12 / unavailable 0（总 25）
- 来源路线：AKShare 热度榜/人气榜（已接入 hot：stock/article/sector）；5 类各自扩展字段以源接口为准
- candidate：`status`、`news_id`、`news_type`、`cont_type`、`property`、`has_video`、`index`、`level`、`rankdelta`、`date`、`entry_time`、`tag`
- 来源/历史备注：第 13 轮：专业版 MCP ashare_hot 实测 5 类字段结构不同（stock 6/wx 7/news 9/sector 10/etf 13），合并去重 25 字段（原文档表仅 stock 类 6 字段）；已映射 code/name/zdf→change_pct（3 个）；其余 22 字段未映射（pv、news_id/news_title/rank/publish_time/source/news_type/cont_type/property/has_video、index/level/symbol/rankdelta/date/entry_time/index_value/title/tag、zxj/status/stock_type）；第 22 轮补充复用映射：rank→hot.rank、news_title→hot.title、source→hot.source（3 个，news 类字段）；hot 已映射 6/25、未映射 19；第 26 轮补充复用映射：zxj、pv；第 46 轮：stock_type→search.type（1 个；样例 GP-A；仅 search 支持的 GP-A/ZS/ETF 类型；hot sector 类板块类型可能未覆盖）；已映射 9/25；第 54 轮：publish_time→news.time（1 个；epoch 秒需转 ISO；仅 news 类 hot 行有值）；已映射 10/25；2026-12-24 第 19 轮：title→hot.title（etf 类标题，语义近似）；已映射 11/25，余 14。；2026-12-24 第 20 轮：symbol→hot.code（多类别语义近似，Provider 目前仅 stock）；已映射 12/25。；2026-12-24 第 21 轮：index_value→hot.heat（etf 类热度数值近似）；已映射 13/25。

### P1 · `theme-insight` — /v1/theme-insight（partial）

- 项目能力：`conceptSummary`
- 计数：mapped 2 / derived 0 / candidate 9 / unavailable 0（总 11）
- 来源路线：AKShare 板块资讯/成分接口候选（stock_board_concept_info_ths、stock_board_concept_cons_em 等）；题材正文/关联个股/涨停明细需组合，未验证
- candidate：`id`、`title`、`sector_code`、`content`、`content_paras`、`stocks`、`leaders`、`total_stocks`、`has_content`
- 来源/历史备注：11 字段 id/title/time/sector/sector_code/content/content_paras/stocks/leaders/total_stocks/has_content；第 34 轮补充：theme-insight 候选：THS 概念摘要可参考基本信息，正文/成分股/龙头无直接候选，未映射；第 55 轮：theme-insight 由 gap_candidate→partial；复用 conceptSummary 映射 sector→concept_name,time→date（2 个；语义近似：题材板块名↔概念板块名、datetime↔date）；remaining unmapped id,title,sector_code,content,content_paras,stocks,leaders,total_stocks,has_content；已映射 2/11

### P1 · `fund-short` — /v1/fund-short（partial）

- 项目能力：`quote`
- 计数：mapped 2 / derived 0 / candidate 6 / unavailable 0（总 8）
- 来源路线：AKShare 1.20.81 未发现港股/美股卖空函数；需另找官方/开放许可源
- candidate：`code`、`name`、`SecuCode`、`ShortAmount`、`ShortRatio`、`ShortShares`
- 来源/历史备注：8 字段卖空数据（港股/美股），当前无能力且本地 AKShare 无候选；第 112 轮：EndDate→quote.date、ClosePrice→quote.close（2 个；quote 实测支持 hk00700）；已映射 2/8，unmapped code,name,SecuCode,ShortAmount,ShortRatio,ShortShares；ShortAmount/ShortRatio/ShortShares 等卖空数据仍无来源

### P1 · `sector-detail` — /v1/sector-detail（partial）

- 项目能力：`sector`
- 计数：mapped 2 / derived 0 / candidate 6 / unavailable 0（总 8）
- 来源路线：既有 sector 能力（akshare 行业/概念板块行情 + 新浪备用）提供板块 code/name；categories/snapshot/sub_plates/tags/boom_reason/boom_history 尚需其他来源（EM 板块详情/THS info 等，当前未验证）
- candidate：`categories`、`snapshot`、`sub_plates`、`tags`、`boom_reason`、`boom_history`
- 来源/历史备注：第 11 轮：sector-detail 部分覆盖（2/8 字段 code/name 映射到既有 sector 能力）；其余 6 字段（categories,snapshot,sub_plates,tags,boom_reason,boom_history）未映射；sector 的 code 命名空间可能为同花顺行业代码（881xxx 等）而非 ashareapi 803xxx

### P1 · `report` — /v1/report（partial）

- 项目能力：`researchReport`
- 计数：mapped 5 / derived 0 / candidate 5 / unavailable 0（总 10）
- 来源路线：AKShare 研报列表 stock_research_report_em（已接入 researchReport 18 字段）；研报全文（id 详情）版权不明，未找到开放许可源
- candidate：`type`、`id`、`typeStr`、`src`、`summary`
- 来源/历史备注：第 23 轮：专业版 MCP ashare_report(code=sh600519,limit=2) 实测 3 行，除文档 7 字段外还有 src,summary,url 3 个字段（样本均空串）；report 并集 7→10；已映射仍 4（symbol→stock_code,time→date,title→report_title,tzpj→rating），unmapped 6（type,id,typeStr,src,summary,url）；详情模式未实测；内容属版权/未找到开放许可源；第 76 轮：url→researchReport.pdf_url（1 个；语义近似，样例为空）；已映射 5/10

### P1 · `sector-stocks` — /v1/sector-stocks（partial）

- 项目能力：`aShareSpot`
- 计数：mapped 4 / derived 0 / candidate 4 / unavailable 0（总 8）
- 来源路线：既有 aShareSpot 能力（akshare 新浪/akshare/easyquotation）可提供个股 code/name/price/change_pct；sector 成分关系、concept_tags、speed、limit_up_desc、leader 尚需板块成分接口（EM stock_board_*_cons 当前 push2 限流，THS 无直接成分函数）
- candidate：`concept_tags`、`speed`、`limit_up_desc`、`leader`
- 来源/历史备注：第 11 轮：sector-stocks 部分覆盖（4/8 字段 code/name/price/change_pct 映射到既有 aShareSpot 能力）；concept_tags/speed/limit_up_desc/leader 未映射；成分股名单/所属板块关系无已验证来源

### P1 · `theme` — /v1/theme（partial）

- 项目能力：`conceptSummary`
- 计数：mapped 2 / derived 0 / candidate 4 / unavailable 0（总 6）
- 来源路线：AKShare 同花顺/东财板块与热点接口（stock_board_concept_summary_ths、stock_news_global_* 等，已安装）；题材列表接口仍需验证/组合
- candidate：`id`、`title`、`stock_count`、`keyword`
  - 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源/历史备注：5 字段 id/title/time/sector/stock_count；conceptSummary 字段为 date/concept_name/driver_event/leader_stock/constituent_count；第 34 轮补充：theme 候选：概念摘要（THS）可参考 title/time/stock_count，口径不同未映射；第 55 轮：theme 由 gap_candidate→partial；复用 conceptSummary 映射 sector→concept_name,time→date（2 个；语义近似：题材板块名↔概念板块名、datetime↔date）；remaining unmapped id,title,stock_count；已映射 2/5

> 更完整的缺口清单（含 P2 与全部平台/派生字段）见 `docs/coverage-gaps.md`；机器可读汇总见 `docs/coverage-summary.json`。
