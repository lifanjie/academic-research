# ashareapi 未映射字段与数据源缺口清单（自动生成）

> 由 `node tools/generate_coverage_docs.js` 生成；请改 `config/ashareapi-coverage.json` 后重新生成，勿手改本文件。

- 台账版本 v1；更新 2026-12-25
- 外部原始缺口 candidate+unavailable：202；候选派生 derived：132；平台性字段（不追源）：101

## 1. 按优先级的待办计数

| 优先级 | derived | candidate | unavailable |
|---|---:|---:|---:|
| P0 | 34 | 123 | 0 |
| P1 | 0 | 49 | 0 |
| P2 | 0 | 11 | 4 |
| unprioritized | 98 | 11 | 4 |

## 2. 待补源/待映射（`candidate`）

### P0 · `etf`（39）

`divTtm`、`divTtmPct`、`netValue`、`netValueTotal`、`pb`、`pbPct`、`pcfTtm`、`pcfTtmPct`、`peTtm`、`peTtmPct`、`peg`、`pegPct`、`psTtm`、`psTtmPct`、`roe`、`roePct`、`totalAsset`、`priceLimit`、`investScope`、`investStrategy`、`serviceFee`、`holderAccount`、`individualHolderShare`、`individualHolderRatio`、`institutionHolderShare`、`institutionHolderRatio`、`top10Share`、`top10Ratio`、`totalAssets`、`stockRatio`、`bondRatio`、`commodityRatio`、`fundRatio`、`keyAssetRatio`、`isTPlus0`、`intro`、`experienceYears`、`returnDuringTenure`、`ratio`
- 来源路线：AKShare fund_etf_spot_em / fund_etf_hist_em / fund_etf_holdings_tx / fund_etf_pcf / fund_etf_scale_sse 等（已安装）；项目仅 etfSpot(13)+etfShares(5) 已接入

### P0 · `sector-valuation`（31）

`code`、`DivTTM`、`DivTTMPct`、`DivTTMPrevM`、`DivTTMPrevQ`、`DivTTMPrevW`、`DivTTMPrevY`、`PbLF`、`PbLFPct`、`PbLFPrevM`、`PbLFPrevQ`、`PbLFPrevW`、`PbLFPrevY`、`PcfTTM`、`PcfTTMPct`、`PcfTTMPrevM`、`PcfTTMPrevQ`、`PcfTTMPrevW`、`PcfTTMPrevY`、`PeTTM`、`PeTTMPct`、`PeTTMPrevM`、`PeTTMPrevQ`、`PeTTMPrevW`、`PeTTMPrevY`、`PsTTM`、`PsTTMPct`、`PsTTMPrevM`、`PsTTMPrevQ`、`PsTTMPrevW`、`PsTTMPrevY`
- 来源路线：AKShare 无板块估值函数（仅个股估值/行业 PE 等有限接口 stock_industry_pe_ratio_cninfo 不覆盖 PB/PS/PCF/股息率/历史百分位）；需另找开放许可源

### P0 · `fund-flow`（7）

`AvgDealPrice`、`MainAvgDealPrice`、`MainIn`、`MainOut`、`RetailAvgDealPrice`、`RetailIn`、`RetailOut`
- 来源路线：AKShare stock_fund_flow_individual_hist_em（主通道资金流已接入 fundFlow 6 字段）；MainIn/MainOut/Retail* 等需扩展

### P0 · `consensus`（6）

`revenue`、`pe`、`pb`、`ps`、`revenueYoy`、`netProfitYoy`
- 来源路线：AKShare stock_profit_forecast_em/ths（EPS/净利润预测，已接入 profitForecast/profitForecastNet 部分）；营收预测/估值倍数/目标价需扩展

### P0 · `fund`（6）

`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`
- 来源路线：综合端点：main_net/date 来自已接入 fundFlow；lhb/block_trades/margin 为嵌套对象，可由已接入 lhb/blockTrade/marginTrading 组合；5/10/20 日净额与排名需扩展

### P0 · `fund-batch`（6）

`main_rank`、`industry_rank`、`lhb`、`lhb_details`、`block_trades`、`margin`
- 来源路线：同 fund（批量）

### P0 · `limit-up`（5）

`seal_amount_max`、`main_buy`、`main_sell`、`board_code`、`board_limit_count`
- 来源路线：AKShare stock_zt_pool_em（已接入 limitUp 16 字段）；main_net/buy/sell、concepts、board_* 等需扩展

### P0 · `calendar`（4）

`type`、`meetingDate`、`meetingName`、`percent`
- 来源路线：事件日历多表：financial_report（disclosureSchedule/earningsReport 部分相关）、dividend（dividend 能力相关）、ipo（newIpo/ipoReview 相关）、lockup_release（restrictedRelease 相关）、rights_issue（无直接能力）、meeting（无直接能力）；字段级映射待逐表核对，当前未标记已映射字段；第 24 轮补充复用映射：common market/symbol/stockName→disclosureSchedule（market/code/name）、financial disclosureDate→first_appointment、eps→earningsReport.eps、dividend title→cash_dividend_desc/registrationDate→record_date/exDividendDate→ex_dividend_date、ipo name→newIpo.name/price→newIpo.issue_price

### P0 · `margin-trade`（4）

`TradingValue`、`TradingValueDif`、`FinanceValueDOD`、`SecurityValueDOD`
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

### P0 · `finance`（1）

`EnterpriseType`
- 来源路线：AKShare 财务指标/三大报表（已接入 finance 长表 27 指标：akshare+akshare_em+baostock）；83 个原始报表字段需扩展映射（AKShare stock_financial_abstract/stock_profit_sheet_by_report_em 等已安装）

### P0 · `finance-batch`（1）

`EnterpriseType`
- 来源路线：同 finance（批量形态）

### P0 · `macro`（2）

`ForecastValue`、`OccurTime`
- 来源路线：AKShare 宏观 + 15 个官方宏观源（已接入 macro 多源）；预测/前值/公布时间需另取或扩展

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

### P1 · `notice`（4）

`Ftranslate`、`id`、`newstype`、`update_time`
- 来源路线：AKShare stock_notice_report / 巨潮公告（已接入 announcement akshare+cninfo 6 字段子集）

### P1 · `sector-stocks`（4）

`concept_tags`、`speed`、`limit_up_desc`、`leader`
- 来源路线：既有 aShareSpot 能力（akshare 新浪/akshare/easyquotation）可提供个股 code/name/price/change_pct；sector 成分关系、concept_tags、speed、limit_up_desc、leader 尚需板块成分接口（EM stock_board_*_cons 当前 push2 限流，THS 无直接成分函数）

### P1 · `theme`（3）

`id`、`title`、`stock_count`
- 来源路线：AKShare 同花顺/东财板块与热点接口（stock_board_concept_summary_ths、stock_news_global_* 等，已安装）；题材列表接口仍需验证/组合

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

### P2 · `stocks`（1）

`issuePrice`
- 来源路线：AKShare stock_list_sources(action) → stock_info_a_code_name + stock_info_sh_name_code(主板A股/科创板) + stock_info_sz_name_code(A股列表) + stock_info_bj_name_code；已新增 stockList 能力与 synthetic 样例，并通过 aggregate 归档 50 条（stockList/2026-12-18.jsonl，batch-20261218T053339259Z-394127df）

### — · `abnormal`（5）

`turnover`、`board_desc`、`concepts`、`window`、`rule2`
- 来源路线：AKShare stock_changes_em（异动/偏离值，已安装库存在）；需验证字段并新增能力

### — · `fund-south`（3）

`日变动份额`、`季变动份额`、`季变动市值`
- 来源路线：AKShare stock_hsgt_stock_statistics_em（已接入 southboundStockStats 11 字段）；季变动份额/市值与日变动份额需扩展/核对

### — · `news`（2）

`id`、`typeStr`
- 来源路线：AKShare stock_news_em / 同花顺资讯（已接入 news 4 字段双源）；id/typeStr 可扩展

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

### P0 · `etf`（21）

`etfDiscAvgM`、`etfDiscAvgQ`、`etfDiscAvgW`、`etfDiscAvgY`、`etfInFlow`、`etfInFlowMAvg`、`etfInFlowQAvg`、`etfInFlowWAvg`、`etfInFlowYAvg`、`etfSizeMChg`、`etfSizeQChg`、`etfSizeWChg`、`etfSizeYChg`、`etfTurnoverRAvgM`、`etfTurnoverRAvgQ`、`etfTurnoverRAvgW`、`etfTurnoverRAvgY`、`discountRatioCurve`、`avgDiscountRatioCurve`、`indexDailyChange`、`index1YReturn`
- 备注：候选由 ETF 行情/份额/净值历史本地派生（需先落地 etfNavHistory 等并验证公式）
- 来源路线：AKShare fund_etf_spot_em / fund_etf_hist_em / fund_etf_holdings_tx / fund_etf_pcf / fund_etf_scale_sse 等（已安装）；项目仅 etfSpot(13)+etfShares(5) 已接入

### P0 · `lhb`（8）

`rank`、`tdDays`、`upRate`、`exc`、`winNum`、`branchList`、`winRate`、`stockList`
- 备注：候选由现有龙虎榜与行情历史本地派生（需先定义并验证胜率/区间口径）
- 来源路线：AKShare 龙虎榜各榜（已接入 lhb + lhbAgency/lhbActiveSeats/lhbSeats/lhbSeatRank/lhbStockStats/lhbTraderStats）；rank/tdDays 等需补

### P0 · `finance`（2）

`FCFE`、`FCFF`
- 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源路线：AKShare 财务指标/三大报表（已接入 finance 长表 27 指标：akshare+akshare_em+baostock）；83 个原始报表字段需扩展映射（AKShare stock_financial_abstract/stock_profit_sheet_by_report_em 等已安装）

### P0 · `finance-batch`（2）

`FCFE`、`FCFF`
- 备注：候选由现金流量表/利润表派生（待按口径验证，不直接等同源端口径）
- 来源路线：同 finance（批量形态）

### P0 · `macro`（1）

`FormerValue`
- 备注：可由上一期本地观测派生（待实现）
- 来源路线：AKShare 宏观 + 15 个官方宏观源（已接入 macro 多源）；预测/前值/公布时间需另取或扩展

### — · `score`（22）

`code`、`name`、`basic.value`、`basic.chg_week`、`basic.chg_month`、`basic.chg_quarter`、`technical.value`、`technical.chg_week`、`technical.chg_month`、`technical.chg_quarter`、`composite.value`、`composite.chg_week`、`composite.chg_month`、`composite.chg_quarter`、`fund.value`、`fund.chg_week`、`fund.chg_month`、`fund.chg_quarter`、`risk.value`、`risk.chg_week`、`risk.chg_month`、`risk.chg_quarter`
- 来源路线：五维评分为派生计算，输入可由已接入行情/技术/资金/估值等提供；无原始字段源

### — · `evidence`（19）

`kind`、`title`、`url`、`date`、`code`、`name`、`media`、`authority`、`snippet`、`also_on`、`relevance`、`relevance_where`、`cit_endpoint`、`cit_field_path`、`cit_params`、`cit_value_hash`、`cit_hash_alg`、`cit_upstream`、`cit_retrieved_at`
- 来源路线：多源取证/证据指纹为派生层（公告+资讯+去重+hash），可由已接入 announcement/news 自建

### — · `factors`（13）

`factors`、`total`、`categories`、`screenables`、`screenables_total`、`presets`、`presets_detail`、`templates`、`rules`、`common_errors`、`suffixes`、`syntax`、`usage`
- 来源路线：因子库/筛选入口/模板为元数据；非外部原始字段

### — · `playbooks`（10）

`id`、`name`、`category`、`question`、`signals`、`stages`、`data_needs`、`avoids`、`evidence`、`testable`
- 来源路线：方法论库为文本/规则元数据

### — · `screen`（8）

`code`、`name`、`PE_TTM`、`ClosePrice`、`ChangePCT`、`isST`、`isDelisting`、`status`
- 来源路线：条件筛选结果可由已接入行情/估值/财务聚合派生；isST/isDelisting/status 需基础名单字段

### — · `backtest`（7）

`mode`、`code`、`strategy`、`range`、`cost_model`、`metrics`、`n_trades`
- 来源路线：量化回测为自有计算（基于 K 线/策略参数）；无外部原始字段需求

### — · `strategies`（6）

`name`、`desc`、`params`、`group`、`performance`、`note`
- 来源路线：策略清单/实测表现为量化元数据（自建或公开策略定义）；非行情原始字段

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
