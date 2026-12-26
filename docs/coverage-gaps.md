# ashareapi 未映射字段与数据源缺口清单（自动生成）

> 由 `node tools/generate_coverage_docs.js` 生成；请改 `config/ashareapi-coverage.json` 后重新生成，勿手改本文件。

- 台账版本 v2；更新 2026-12-25
- 外部原始缺口 candidate+unavailable：702；候选派生 derived：132；平台性字段（不追源）：101

## 1. 按优先级的待办计数

| 优先级 | derived | candidate | unavailable |
|---|---:|---:|---:|
| P0 | 34 | 376 | 0 |
| P1 | 0 | 64 | 0 |
| P2 | 0 | 22 | 4 |
| unprioritized | 98 | 232 | 4 |

## 2. 待补源/待映射（`candidate`）

### P0 · `finance`（169）

`EnterpriseType`、`[][].ARTDays`、`[][].ARTRate`、`[][].AccountsPayablesTRate`、`[][].AdvancePayment`、`[][].BasicEPS`、`[][].BasicEPSYOY`、`[][].BillAccReceivable`、`[][].BoughtSellbackAssets`、`[][].CapitalReserveFund`、`[][].CapitalSurplusFundPS`、`[][].CashEquivalents`、`[][].CashFlowPS`、`[][].CashFlowPSTTM`、`[][].ContractLiability`、`[][].CurrentAssetsTRate`、`[][].CurrentRatio`、`[][].DebtARatioCutADRecp`、`[][].DebtAssetsRatio`、`[][].DebtEquityRatio`、`[][].DeferredTaxAssets`、`[][].DeferredTaxLiability`、`[][].DevelopmentExpenditure`、`[][].DilutedEPS`、`[][].DilutedEPSYOY`、`[][].DividendPS`、`[][].DividendPaidRatio`、`[][].DividendTTM`、`[][].EBIT`、`[][].EPS`、`[][].EPSTTM`、`[][].EPS_Q`、`[][].EndDate`、`[][].EnterpriseFreeCFPS`、`[][].EnterpriseType`、`[][].EquityMultipler`、`[][].FCFE`、`[][].FCFF`、`[][].FinancialExpense`、`[][].FinancialExpense_Q`、`[][].GoodsSaleServiceRenderCash`、`[][].GoodsSaleServiceRenderCash_Q`、`[][].GrossIncomeRatio`、`[][].GrossIncomeRatioTTM`、`[][].GrossIncomeRatio_Q`、`[][].GrossProfitTTM`、`[][].InfoPublDate`、`[][].IntangibleAssets`、`[][].InterestBearDebt`、`[][].Inventories`、`[][].InventoryTDays`、`[][].InventoryTRate`、`[][].InvestmentProperty`、`[][].LeaseLiabilities`、`[][].LoanAndAdvance`、`[][].LongDeferredExpense`、`[][].LongtermEquityInvest`、`[][].MainIncomePS`、`[][].MainProfitProportion`、`[][].NAPS`、`[][].NPDeductNonRecurringPL`、`[][].NPDeductNonRecurringPL_Q`、`[][].NPPCCGrowRate3Y`、`[][].NPParentCompanyCutYOY`、`[][].NPParentCompanyCutYOY_Q`、`[][].NPParentCompanyOwners`、`[][].NPParentCompanyOwnersTTM`、`[][].NPParentCompanyOwners_Q`、`[][].NPParentCompanyYOY`、`[][].NPParentCompanyYOY_Q`、`[][].NetAssetGrowRate`、`[][].NetCashFlowTTM`、`[][].NetFinanceCashFlow`、`[][].NetFinanceCashFlowTTM`、`[][].NetFinanceCashFlow_Q`、`[][].NetInvestCashFlow`、`[][].NetInvestCashFlowTTM`、`[][].NetInvestCashFlow_Q`、`[][].NetOperCycle`、`[][].NetOperateCashFlow`、`[][].NetOperateCashFlowTTM`、`[][].NetOperateCashFlowYOY`、`[][].NetOperateCashFlowYOY_Q`、`[][].NetOperateCashFlow_Q`、`[][].NetProfitRatio`、`[][].NetProfitRatioTTM`、`[][].NonCurrentAssetIn1Year`、`[][].NonCurrentLiabilityIn1Year`、`[][].NotAccountsPayable`、`[][].ORComGrowRate3Y`、`[][].OperCashFlowPS`、`[][].OperCashFlowPSTTM`、`[][].OperCashFlowPS_Q`、`[][].OperCashInToDueDebt_Q`、`[][].OperProfitGrowRate`、`[][].OperProfitGrowRate_Q`、`[][].OperatingCost`、`[][].OperatingCostTTM`、`[][].OperatingCost_Q`、`[][].OperatingExpense`、`[][].OperatingExpense_Q`、`[][].OperatingProfit`、`[][].OperatingProfitTTM`、`[][].OperatingProfit_Q`、`[][].OperatingRevenue`、`[][].OperatingRevenueGrowRate`、`[][].OperatingRevenueGrowRate_Q`、`[][].OperatingRevenuePSTTM`、`[][].OperatingRevenueTTM`、`[][].OperatingRevenue_Q`、`[][].OtherCurrentAssets`、`[][].OtherCurrentLiability`、`[][].OtherNonCurrentAssets`、`[][].OtherPayableED`、`[][].OtherReceivableED`、`[][].PaidInCapital`、`[][].QuickRatio`、`[][].RAndD`、`[][].RAndD_Q`、`[][].ROA`、`[][].ROATTM`、`[][].ROE`、`[][].ROECut`、`[][].ROECut_Q`、`[][].ROETTM`、`[][].ROEWeighted`、`[][].ROE_Q`、`[][].ROIC`、`[][].ReceivablesFin`、`[][].RetainedEarningsPS`、`[][].RetainedProfit`、`[][].RoeYOY`、`[][].RoeYOY_Q`、`[][].SEWithoutMI`、`[][].SalariesPayable`、`[][].SecuCode`、`[][].ShareholderFreeCFPS`、`[][].SurplusReserveFund`、`[][].SurplusReserveFundPS`、`[][].TConstruInProcess`、`[][].TORGrowRate`、`[][].TORGrowRate_Q`、`[][].TotalAdminExpense`、`[][].TotalAdminExpense_Q`、`[][].TotalAssetGrowRate`、`[][].TotalAssetTRate`、`[][].TotalCurrentAssets`、`[][].TotalCurrentLiability`、`[][].TotalFixedAsset`、`[][].TotalLiability`、`[][].TotalNonCurrentAssets`、`[][].TotalNonCurrentLiability`、`[][].TotalOperateRevenuePS`、`[][].TotalOperatingCost`、`[][].TotalOperatingCostTTM`、`[][].TotalOperatingCost_Q`、`[][].TotalOperatingRevenue`、`[][].TotalOperatingRevenueTTM`、`[][].TotalOperatingRevenue_Q`、`[][].TotalProfeiGrowRate`、`[][].TotalProfeiGrowRate_Q`、`[][].TotalProfit`、`[][].TotalProfit_Q`、`[][].TotalShareholderEquity`、`[][].UndividedProfit`、`[][].UsufructAssets`、`[][].WorkingCapital`、`[][].code`、`[][].type`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare 财务指标/三大报表（已接入 finance 长表 27 指标：akshare+akshare_em+baostock）；83 个原始报表字段需扩展映射（AKShare stock_financial_abstract/stock_profit_sheet_by_report_em 等已安装）

### P0 · `etf`（39）

`divTtm`、`divTtmPct`、`netValue`、`netValueTotal`、`pb`、`pbPct`、`pcfTtm`、`pcfTtmPct`、`peTtm`、`peTtmPct`、`peg`、`pegPct`、`psTtm`、`psTtmPct`、`roe`、`roePct`、`totalAsset`、`priceLimit`、`investScope`、`investStrategy`、`serviceFee`、`holderAccount`、`individualHolderShare`、`individualHolderRatio`、`institutionHolderShare`、`institutionHolderRatio`、`top10Share`、`top10Ratio`、`totalAssets`、`stockRatio`、`bondRatio`、`commodityRatio`、`fundRatio`、`keyAssetRatio`、`isTPlus0`、`intro`、`experienceYears`、`returnDuringTenure`、`ratio`
- 来源路线：AKShare fund_etf_spot_em / fund_etf_hist_em / fund_etf_holdings_tx / fund_etf_pcf / fund_etf_scale_sse 等（已安装）；项目仅 etfSpot(13)+etfShares(5) 已接入

### P0 · `calendar`（52）

`type`、`meetingDate`、`meetingName`、`percent`、`data`、`data.dividend`、`data.dividend[].date`、`data.dividend[].dividendDistributionDate`、`data.dividend[].exDividendDate`、`data.dividend[].exRightsDate`、`data.dividend[].listingDate`、`data.dividend[].market`、`data.dividend[].paymentDate`、`data.dividend[].registrationDate`、`data.dividend[].stockName`、`data.dividend[].symbol`、`data.dividend[].title`、`data.dividend[].type`、`data.lockup_release`、`data.lockup_release[].amount`、`data.lockup_release[].date`、`data.lockup_release[].market`、`data.lockup_release[].percent`、`data.lockup_release[].stockName`、`data.lockup_release[].symbol`、`data.meeting`、`data.meeting[].date`、`data.meeting[].market`、`data.meeting[].meetingDate`、`data.meeting[].meetingName`、`data.meeting[].stockName`、`data.meeting[].symbol`、`tables`、`tables[].rows`、`tables[].rows[].amount`、`tables[].rows[].date`、`tables[].rows[].dividendDistributionDate`、`tables[].rows[].exDividendDate`、`tables[].rows[].exRightsDate`、`tables[].rows[].listingDate`、`tables[].rows[].market`、`tables[].rows[].meetingDate`、`tables[].rows[].meetingName`、`tables[].rows[].paymentDate`、`tables[].rows[].percent`、`tables[].rows[].registrationDate`、`tables[].rows[].stockName`、`tables[].rows[].symbol`、`tables[].rows[].title`、`tables[].rows[].type`、`tables[].slug`、`tables[].title`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：事件日历多表：financial_report（disclosureSchedule/earningsReport 部分相关）、dividend（dividend 能力相关）、ipo（newIpo/ipoReview 相关）、lockup_release（restrictedRelease 相关）、rights_issue（无直接能力）、meeting（无直接能力）；字段级映射待逐表核对，当前未标记已映射字段；第 24 轮补充复用映射：common market/symbol/stockName→disclosureSchedule（market/code/name）、financial disclosureDate→first_appointment、eps→earningsReport.eps、dividend title→cash_dividend_desc/registrationDate→record_date/exDividendDate→ex_dividend_date、ipo name→newIpo.name/price→newIpo.issue_price

### P0 · `sector-valuation`（31）

`code`、`DivTTM`、`DivTTMPct`、`DivTTMPrevM`、`DivTTMPrevQ`、`DivTTMPrevW`、`DivTTMPrevY`、`PbLF`、`PbLFPct`、`PbLFPrevM`、`PbLFPrevQ`、`PbLFPrevW`、`PbLFPrevY`、`PcfTTM`、`PcfTTMPct`、`PcfTTMPrevM`、`PcfTTMPrevQ`、`PcfTTMPrevW`、`PcfTTMPrevY`、`PeTTM`、`PeTTMPct`、`PeTTMPrevM`、`PeTTMPrevQ`、`PeTTMPrevW`、`PeTTMPrevY`、`PsTTM`、`PsTTMPct`、`PsTTMPrevM`、`PsTTMPrevQ`、`PsTTMPrevW`、`PsTTMPrevY`
- 来源路线：AKShare 无板块估值函数（仅个股估值/行业 PE 等有限接口 stock_industry_pe_ratio_cninfo 不覆盖 PB/PS/PCF/股息率/历史百分位）；需另找开放许可源

### P0 · `consensus`（25）

`revenue`、`pe`、`pb`、`ps`、`revenueYoy`、`netProfitYoy`、`data`、`data[].code`、`data[].data`、`data[].data[].eps`、`data[].data[].institutionCnt`、`data[].data[].netProfit`、`data[].data[].netProfitYoy`、`data[].data[].pb`、`data[].data[].pe`、`data[].data[].ps`、`data[].data[].revenue`、`data[].data[].revenueYoy`、`data[].data[].year`、`data[].ok`、`data[].symbol`、`data[].targetPrice`、`failed`、`requested`、`returned`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_profit_forecast_em/ths（EPS/净利润预测，已接入 profitForecast/profitForecastNet 部分）；营收预测/估值倍数/目标价需扩展

### P0 · `fund`（21）

`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`、`block_trades[].BuySalesDepartment`、`block_trades[].CloseDiscountRate`、`block_trades[].SellSalesDepartment`、`block_trades[].SerialNumber`、`block_trades[].TradingType`、`block_trades[].TurnoverPrice`、`block_trades[].TurnoverValue`、`margin.FinanceBuyValue`、`margin.FinanceRefundValue`、`margin.FinanceValue`、`margin.FinanceValueDOD`、`margin.SecurityValue`、`margin.SecurityValueDOD`、`margin.TradingValue`、`margin.TradingValueDif`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：综合端点：main_net/date 来自已接入 fundFlow；lhb/block_trades/margin 为嵌套对象，可由已接入 lhb/blockTrade/marginTrading 组合；5/10/20 日净额与排名需扩展

### P0 · `fund-flow`（7）

`AvgDealPrice`、`MainAvgDealPrice`、`MainIn`、`MainOut`、`RetailAvgDealPrice`、`RetailIn`、`RetailOut`
- 来源路线：AKShare stock_fund_flow_individual_hist_em（主通道资金流已接入 fundFlow 6 字段）；MainIn/MainOut/Retail* 等需扩展

### P0 · `fund-batch`（6）

`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`
- 来源路线：同 fund（批量）

### P0 · `limit-up`（6）

`seal_amount_max`、`main_buy`、`main_sell`、`board_code`、`board_limit_count`、`reason`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_zt_pool_em（已接入 limitUp 16 字段）；main_net/buy/sell、concepts、board_* 等需扩展

### P0 · `margin-trade`（6）

`TradingValue`、`TradingValueDif`、`FinanceValueDOD`、`SecurityValueDOD`、`error`、`hint`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_margin_detail_sse/szse（已接入 marginTrading 9 字段）；收盘价/涨跌幅/两融交易额等需扩展

### P0 · `snapshot`（4）

`status`、`speed`、`outer_vol`、`inner_vol`
- 来源路线：现有 aShareSpot 能力（akshare 主通道 + easyquotation 备用，引用 akshare 新浪行情 stock_zh_a_spot_sina 的 14 字段）已覆盖部分字段；其余字段待接 EM push2（stock_zh_a_spot_em/stock_bid_ask_em/估值等）或其他合规来源（当前 EM push2 限流，未验证）

### P0 · `snapshot-batch`（4）

`status`、`speed`、`outer_vol`、`inner_vol`
- 来源路线：现有 aShareSpot 能力（akshare 主通道 + easyquotation 备用，引用 akshare 新浪行情 stock_zh_a_spot_sina 的 14 字段）已覆盖部分字段；其余字段待接 EM push2（stock_zh_a_spot_em/stock_bid_ask_em/估值等）或其他合规来源（当前 EM push2 限流，未验证）

### P0 · `dividend`（3）

`dividendFlag`、`dividendType`、`proposalSn`
- 来源路线：AKShare stock_fhps_detail_em + 巨潮 dividend_cninfo（已接入 dividend 19 字段双源 crosscheck）；现金分红金额/方案字段可继续扩展

### P0 · `finance-batch`（1）

`EnterpriseType`
- 来源路线：同 finance（批量形态）

### P0 · `macro`（2）

`ForecastValue`、`OccurTime`
- 来源路线：AKShare 宏观 + 15 个官方宏观源（已接入 macro 多源）；预测/前值/公布时间需另取或扩展

### P1 · `notice`（18）

`Ftranslate`、`id`、`newstype`、`update_time`、`count`、`data`、`data[].Ftranslate`、`data[].id`、`data[].newstype`、`data[].symbol`、`data[].time`、`data[].title`、`data[].type`、`data[].update_time`、`data[].url`、`limit`、`offset`、`total`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_notice_report / 巨潮公告（已接入 announcement akshare+cninfo 6 字段子集）

### P1 · `hot`（12）

`status`、`news_id`、`news_type`、`cont_type`、`property`、`has_video`、`index`、`level`、`rankdelta`、`date`、`entry_time`、`tag`
- 来源路线：AKShare 热度榜/人气榜（已接入 hot：stock/article/sector）；5 类各自扩展字段以源接口为准

### P1 · `theme-insight`（9）

`id`、`title`、`sector_code`、`content`、`content_paras`、`stocks`、`leaders`、`total_stocks`、`has_content`
- 来源路线：AKShare 板块资讯/成分接口候选（stock_board_concept_info_ths、stock_board_concept_cons_em 等）；题材正文/关联个股/涨停明细需组合，未验证

### P1 · `fund-short`（6）

`code`、`name`、`SecuCode`、`ShortAmount`、`ShortRatio`、`ShortShares`
- 来源路线：AKShare 1.20.81 未发现港股/美股卖空函数；需另找官方/开放许可源

### P1 · `sector-detail`（6）

`categories`、`snapshot`、`sub_plates`、`tags`、`boom_reason`、`boom_history`
- 来源路线：既有 sector 能力（akshare 行业/概念板块行情 + 新浪备用）提供板块 code/name；categories/snapshot/sub_plates/tags/boom_reason/boom_history 尚需其他来源（EM 板块详情/THS info 等，当前未验证）

### P1 · `report`（5）

`type`、`id`、`typeStr`、`src`、`summary`
- 来源路线：AKShare 研报列表 stock_research_report_em（已接入 researchReport 18 字段）；研报全文（id 详情）版权不明，未找到开放许可源

### P1 · `sector-stocks`（4）

`concept_tags`、`speed`、`limit_up_desc`、`leader`
- 来源路线：既有 aShareSpot 能力（akshare 新浪/akshare/easyquotation）可提供个股 code/name/price/change_pct；sector 成分关系、concept_tags、speed、limit_up_desc、leader 尚需板块成分接口（EM stock_board_*_cons 当前 push2 限流，THS 无直接成分函数）

### P1 · `theme`（4）

`id`、`title`、`stock_count`、`keyword`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare 同花顺/东财板块与热点接口（stock_board_concept_summary_ths、stock_news_global_* 等，已安装）；题材列表接口仍需验证/组合

### P2 · `stocks`（12）

`issuePrice`、`data`、`data[].code`、`data[].industry`、`data[].issuePrice`、`data[].listedDate`、`data[].market`、`data[].name`、`data[].regCapital`、`data[].sector`、`returned`、`total`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_list_sources(action) → stock_info_a_code_name + stock_info_sh_name_code(主板A股/科创板) + stock_info_sz_name_code(A股列表) + stock_info_bj_name_code；已新增 stockList 能力与 synthetic 样例，并通过 aggregate 归档 50 条（stockList/2026-12-18.jsonl，batch-20261218T053339259Z-394127df）

### P2 · `block-trade`（2）

`SerialNumber`、`TradingType`
- 来源路线：AKShare stock_dzjy_detail_em（已接入 blockTrade 12 字段）；SerialNumber/TradingType 未映射

### P2 · `bond`（2）

`项目`、`内容`
- 来源路线：AKShare 可转债列表/条款（已接入 convertibleBondTerms 19 字段 + convertibleBond 行情）；ashareapi bond 为 项目/内容 键值长表，结构不同

### P2 · `disclosure`（1）

`disclosureDesc`
- 来源路线：AKShare stock_yysj_em / stock_report_disclosure（已接入 disclosureSchedule 9 字段）；disclosureDate 语义近似 first_appointment

### P2 · `industry-chain`（1）

`主题代码`
- 来源路线：AKShare 1.20.81 未发现产业链图谱函数（chain 关键字 0）；需另找公开/开放许可源或人工维护主题图谱

### P2 · `ipo`（1）

`stage`
- 来源路线：AKShare stock_new_ipo_cninfo / stock_ipo_ths（已接入 newIpo 13 字段 + ipoReview）；stage/hy 需另取

### P2 · `profile`（1）

`issuePrice`
- 来源路线：AKShare stock_profile_cninfo（已接入 companyProfile 26 字段）；sector/issuePrice/chairman 需另取（stock_individual_info_em 等）

### P2 · `profile-batch`（1）

`issuePrice`
- 来源路线：同 profile（批量）

### P2 · `sector`（1）

`turnoverRate`
- 来源路线：AKShare 行业/概念板块行情（已接入 sector 5 字段）；5/20 日净流入、换手、涨跌家数、领涨股等需扩展

### — · `strategies`（116）

`performance_note`、`portfolio`、`portfolio[].desc`、`portfolio[].name`、`portfolio[].note`、`portfolio[].params`、`portfolio[].params.fast`、`portfolio[].params.fast.default`、`portfolio[].params.fast.max`、`portfolio[].params.fast.min`、`portfolio[].params.fast.type`、`portfolio[].params.n`、`portfolio[].params.n.default`、`portfolio[].params.n.max`、`portfolio[].params.n.min`、`portfolio[].params.n.type`、`portfolio[].params.slow`、`portfolio[].params.slow.default`、`portfolio[].params.slow.max`、`portfolio[].params.slow.min`、`portfolio[].params.slow.type`、`portfolio[].params.top_n`、`portfolio[].params.top_n.default`、`portfolio[].params.top_n.max`、`portfolio[].params.top_n.min`、`portfolio[].params.top_n.type`、`portfolio[].performance`、`portfolio[].performance.by_period`、`portfolio[].performance.by_period.2019-01-01~2022-12-31`、`portfolio[].performance.by_period.2019-01-01~2026-09-30`、`portfolio[].performance.by_period.2023-01-01~2026-09-30`、`portfolio[].performance.by_period.2025-01-01~2026-09-30`、`portfolio[].performance.consistent`、`portfolio[].performance.cost_included`、`portfolio[].performance.max_drawdown`、`portfolio[].performance.max_drawdown.mean`、`portfolio[].performance.n_samples`、`portfolio[].performance.n_trades_median`、`portfolio[].performance.period`、`portfolio[].performance.sharpe`、`portfolio[].performance.sharpe.mean`、`portfolio[].performance.total_return`、`portfolio[].performance.total_return.mean`、`portfolio[].performance.universe`、`portfolio[].performance.verdict`、`single`、`single[].desc`、`single[].group`、`single[].name`、`single[].note`、`single[].params`、`single[].params.amount`、`single[].params.amount.default`、`single[].params.amount.max`、`single[].params.amount.min`、`single[].params.amount.type`、`single[].params.fast`、`single[].params.fast.default`、`single[].params.fast.max`、`single[].params.fast.min`、`single[].params.fast.type`、`single[].params.k`、`single[].params.k.default`、`single[].params.k.max`、`single[].params.k.min`、`single[].params.k.type`、`single[].params.ma`、`single[].params.ma.default`、`single[].params.ma.max`、`single[].params.ma.min`、`single[].params.ma.type`、`single[].params.mult`、`single[].params.mult.default`、`single[].params.mult.max`、`single[].params.mult.min`、`single[].params.mult.type`、`single[].params.n`、`single[].params.n.default`、`single[].params.n.max`、`single[].params.n.min`、`single[].params.n.type`、`single[].params.slow`、`single[].params.slow.default`、`single[].params.slow.max`、`single[].params.slow.min`、`single[].params.slow.type`、`single[].params.step`、`single[].params.step.default`、`single[].params.step.max`、`single[].params.step.min`、`single[].params.step.type`、`single[].params.thresh`、`single[].params.thresh.default`、`single[].params.thresh.max`、`single[].params.thresh.min`、`single[].params.thresh.type`、`single[].params.threshold`、`single[].params.threshold.default`、`single[].params.threshold.max`、`single[].params.threshold.min`、`single[].params.threshold.type`、`single[].performance`、`single[].performance.cost_included`、`single[].performance.max_drawdown`、`single[].performance.max_drawdown.mean`、`single[].performance.n_samples`、`single[].performance.n_trades_median`、`single[].performance.positive_ratio`、`single[].performance.sharpe`、`single[].performance.sharpe.mean`、`single[].performance.sharpe.median`、`single[].performance.total_return`、`single[].performance.total_return.mean`、`single[].performance.total_return.median`、`single[].performance.universe`、`single[].performance.verdict`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：策略清单/实测表现为量化元数据（自建或公开策略定义）；非行情原始字段

### — · `factors`（32）

`categories[].count`、`categories[].name`、`common_errors[].note`、`common_errors[].right`、`common_errors[].wrong`、`factors[].category`、`factors[].cn`、`factors[].code`、`factors[].desc`、`factors[].unit`、`presets_detail[].cn`、`presets_detail[].name`、`rules[].desc`、`rules[].no`、`rules[].rule`、`screenables.事件`、`screenables.事件[].cn`、`screenables.事件[].code`、`screenables.事件[].group`、`screenables.排行`、`screenables.排行[].cn`、`screenables.排行[].code`、`screenables.排行[].group`、`screenables.标签`、`screenables.标签[].cn`、`screenables.标签[].code`、`screenables.标签[].group`、`suffixes[].meaning`、`suffixes[].suffix`、`templates[].command`、`templates[].expr`、`templates[].name`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：因子库/筛选入口/模板为元数据；非外部原始字段

### — · `shareholder`（35）

`code`、`data`、`data.holder_count`、`data.holder_count[].aAvgHoldShares`、`data.holder_count[].aSHNum`、`data.holder_count[].avgHoldShares`、`data.holder_count[].date`、`data.holder_count[].totalSHNum`、`data.top10_float_holders`、`data.top10_float_holders[].holdChange`、`data.top10_float_holders[].holdPct`、`data.top10_float_holders[].holdShares`、`data.top10_float_holders[].name`、`data.top10_float_holders[].no`、`data.top10_holders`、`data.top10_holders[].holdChange`、`data.top10_holders[].holdPct`、`data.top10_holders[].holdShares`、`data.top10_holders[].name`、`data.top10_holders[].no`、`market`、`tables`、`tables[].rows`、`tables[].rows[].aAvgHoldShares`、`tables[].rows[].aSHNum`、`tables[].rows[].avgHoldShares`、`tables[].rows[].date`、`tables[].rows[].holdChange`、`tables[].rows[].holdPct`、`tables[].rows[].holdShares`、`tables[].rows[].name`、`tables[].rows[].no`、`tables[].rows[].totalSHNum`、`tables[].slug`、`tables[].title`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare 东财 top10_holders/float_holders + 新浪备用（已接入 topShareholders 双源 crosscheck）

### — · `playbooks`（24）

`categories`、`categories[].count`、`categories[].name`、`note`、`playbooks`、`playbooks[].action`、`playbooks[].avoids`、`playbooks[].category`、`playbooks[].data_needs`、`playbooks[].evidence`、`playbooks[].id`、`playbooks[].name`、`playbooks[].question`、`playbooks[].signals`、`playbooks[].signals[].data`、`playbooks[].signals[].formula`、`playbooks[].signals[].name`、`playbooks[].signals[].threshold`、`playbooks[].stages`、`playbooks[].stages[].action`、`playbooks[].stages[].condition`、`playbooks[].stages[].name`、`playbooks[].testable`、`total`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：方法论库为文本/规则元数据

### — · `score`（5）

`basic`、`composite`、`fund`、`risk`、`technical`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：五维评分为派生计算，输入可由已接入行情/技术/资金/估值等提供；无原始字段源

### — · `evidence`（7）

`also_on[].media`、`also_on[].source`、`also_on[].url`、`cit_params.limit`、`cit_params.q`、`cit_params.scope`、`source`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：多源取证/证据指纹为派生层（公告+资讯+去重+hash），可由已接入 announcement/news 自建

### — · `abnormal`（6）

`turnover`、`board_desc`、`concepts`、`window`、`rule2`、`reason`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare stock_changes_em（异动/偏离值，已安装库存在）；需验证字段并新增能力

### — · `fund-south`（3）

`日变动份额`、`季变动份额`、`季变动市值`
- 来源路线：AKShare stock_hsgt_stock_statistics_em（已接入 southboundStockStats 11 字段）；季变动份额/市值与日变动份额需扩展/核对

### — · `news`（2）

`id`、`typeStr`
- 来源路线：AKShare stock_news_em / 同花顺资讯（已接入 news 4 字段双源）；id/typeStr 可扩展

### — · `flash`（1）

`source`
- 备注：2026-12-25 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。
- 来源路线：AKShare global_news(action) → stock_news_global_em；已新增 flash 能力与 synthetic 样例，并通过 aggregate 归档 50 条（flash/2026-12-18.jsonl，batch-20261218T052146644Z-ef46723e）

### — · `market-kline`（1）

`code`
- 来源路线：AKShare 逐标的历史行情可覆盖字段（code 为查询键/参数）；全市场单日一次返回的批量形态未实现

## 3. 暂无合规公开源/仅前瞻候选（`unavailable`）

### P2 · `auction`（4）

`time`、`price`、`stage`、`volume`
- 来源路线：AKShare stock_zh_a_hist_pre_min_em / stock_zh_a_hist_min_em（盘前/集合竞价分时，已安装库存在）；需验证字段

### — · `dehydrated`（4）

`type`、`id`、`img`、`preview`
- 备注：版权/未授权，无合规公开源
- 来源路线：AKShare 无脱水研报接口；研报摘要内容属版权内容，未找到开放许可源

## 4. 可派生（候选，待实现/验证）（`derived`）

### P0 · `finance`（2）

`FCFE`、`FCFF`
- 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源路线：AKShare 财务指标/三大报表（已接入 finance 长表 27 指标：akshare+akshare_em+baostock）；83 个原始报表字段需扩展映射（AKShare stock_financial_abstract/stock_profit_sheet_by_report_em 等已安装）

### P0 · `etf`（21）

`etfDiscAvgM`、`etfDiscAvgQ`、`etfDiscAvgW`、`etfDiscAvgY`、`etfInFlow`、`etfInFlowMAvg`、`etfInFlowQAvg`、`etfInFlowWAvg`、`etfInFlowYAvg`、`etfSizeMChg`、`etfSizeQChg`、`etfSizeWChg`、`etfSizeYChg`、`etfTurnoverRAvgM`、`etfTurnoverRAvgQ`、`etfTurnoverRAvgW`、`etfTurnoverRAvgY`、`discountRatioCurve`、`avgDiscountRatioCurve`、`indexDailyChange`、`index1YReturn`
- 备注：候选由 ETF 行情/份额/净值历史本地派生（需先落地 etfNavHistory 等并验证公式）
- 来源路线：AKShare fund_etf_spot_em / fund_etf_hist_em / fund_etf_holdings_tx / fund_etf_pcf / fund_etf_scale_sse 等（已安装）；项目仅 etfSpot(13)+etfShares(5) 已接入

### P0 · `lhb`（8）

`rank`、`tdDays`、`upRate`、`exc`、`winNum`、`branchList`、`winRate`、`stockList`
- 备注：候选由现有龙虎榜与行情历史本地派生（需先定义并验证胜率/区间口径）
- 来源路线：AKShare 龙虎榜各榜（已接入 lhb + lhbAgency/lhbActiveSeats/lhbSeats/lhbSeatRank/lhbStockStats/lhbTraderStats）；rank/tdDays 等需补

### P0 · `finance-batch`（2）

`FCFE`、`FCFF`
- 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源路线：同 finance（批量形态）

### P0 · `macro`（1）

`FormerValue`
- 备注：可由上一期本地观测派生（待实现）
- 来源路线：AKShare 宏观 + 15 个官方宏观源（已接入 macro 多源）；预测/前值/公布时间需另取或扩展

### — · `strategies`（6）

`name`、`desc`、`params`、`group`、`performance`、`note`
- 来源路线：策略清单/实测表现为量化元数据（自建或公开策略定义）；非行情原始字段

### — · `factors`（13）

`factors`、`total`、`categories`、`screenables`、`screenables_total`、`presets`、`presets_detail`、`templates`、`rules`、`common_errors`、`suffixes`、`syntax`、`usage`
- 来源路线：因子库/筛选入口/模板为元数据；非外部原始字段

### — · `playbooks`（10）

`id`、`name`、`category`、`question`、`signals`、`stages`、`data_needs`、`avoids`、`evidence`、`testable`
- 来源路线：方法论库为文本/规则元数据

### — · `score`（22）

`code`、`name`、`basic.value`、`basic.chg_week`、`basic.chg_month`、`basic.chg_quarter`、`technical.value`、`technical.chg_week`、`technical.chg_month`、`technical.chg_quarter`、`composite.value`、`composite.chg_week`、`composite.chg_month`、`composite.chg_quarter`、`fund.value`、`fund.chg_week`、`fund.chg_month`、`fund.chg_quarter`、`risk.value`、`risk.chg_week`、`risk.chg_month`、`risk.chg_quarter`
- 来源路线：五维评分为派生计算，输入可由已接入行情/技术/资金/估值等提供；无原始字段源

### — · `evidence`（19）

`kind`、`title`、`url`、`date`、`code`、`name`、`media`、`authority`、`snippet`、`also_on`、`relevance`、`relevance_where`、`cit_endpoint`、`cit_field_path`、`cit_params`、`cit_value_hash`、`cit_hash_alg`、`cit_upstream`、`cit_retrieved_at`
- 来源路线：多源取证/证据指纹为派生层（公告+资讯+去重+hash），可由已接入 announcement/news 自建

### — · `screen`（8）

`code`、`name`、`PE_TTM`、`ClosePrice`、`ChangePCT`、`isST`、`isDelisting`、`status`
- 来源路线：条件筛选结果可由已接入行情/估值/财务聚合派生；isST/isDelisting/status 需基础名单字段

### — · `backtest`（7）

`mode`、`code`、`strategy`、`range`、`cost_model`、`metrics`、`n_trades`
- 来源路线：量化回测为自有计算（基于 K 线/策略参数）；无外部原始字段需求

### — · `backtest-batch`（5）

`matrix`、`best`、`skipped`、`elapsed_s`、`limits`
- 来源路线：批量回测为自有计算结果

### — · `review`（5）

`board_code`、`board_name`、`limit_count`、`amount`、`stocks`
- 来源路线：可由 AKShare 涨停池（stock_zt_pool_em）/板块行情聚合派生；当前无 review 能力

### — · `market-overview`（3）

`维度`、`得分`、`状态`
- 来源路线：可由 akshare 指数行情 + stock_market_activity_legu + 市场估值/成交额聚合派生；无单端点对应字段

## 5. 平台性/非外部字段（不追源）

- `agent-search`（/v1/agent-search，platform_derived）：21 个字段（详见台账 JSON）
- `scanner-snapshots`（/v1/scanner/snapshots，platform_derived）：13 个字段（详见台账 JSON）
- `messages`（/v1/messages，platform）：8 个字段（详见台账 JSON）
- `usage`（/v1/usage，platform）：8 个字段（详见台账 JSON）
- `agent-ask`（/v1/agent-ask，platform_derived）：7 个字段（详见台账 JSON）
- `scanner`（/v1/scanner，platform_derived）：7 个字段（详见台账 JSON）
- `chat-completions`（/v1/chat/completions，platform）：6 个字段（详见台账 JSON）
- `responses`（/v1/responses，platform）：6 个字段（详见台账 JSON）
- `watchlist`（/v1/watchlist，platform）：5 个字段（详见台账 JSON）
- `challenge`（/v1/challenge，platform）：4 个字段（详见台账 JSON）
- `models`（/v1/models，platform）：4 个字段（详见台账 JSON）
- `wiki`（/v1/wiki，platform）：4 个字段（详见台账 JSON）
- `agent-research`（/v1/agent-research，platform）：3 个字段（详见台账 JSON）
- `health`（/v1/health，platform）：3 个字段（详见台账 JSON）
- `watchlist-quotes`（/v1/watchlist/quotes，platform_derived）：2 个字段（详见台账 JSON）

> 仅为学术研究数据整理，不构成投资建议。未映射/派生候选均不代表已实现或已验证字段；接入新源必须遵守 `AGENTS.md` 的许可与授权红线。
