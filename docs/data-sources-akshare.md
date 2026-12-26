# AKShare 接入方案（优先数据源）

用户于 2026-12-16 调整优先级：**优先使用 AKShare，排除 Tushare（收费贵）**；并确认接入 AKShare、允许本项目本地缓存/归档；同意做小流量网络验证；2026-12-16 已升级到 **1.20.81**（见第 6 节）。

## 1. 许可与运行环境

- 代码许可证：**MIT**（AKShare GitHub 仓库，Copyright 2019–2026 AKFamily；记录于 [`licenses/akshare/LICENSE.md`](../licenses/akshare/LICENSE.md)）。
- 数据声明（官方[致谢与声明](https://akshare.akfamily.xyz/acknowledgements.html)）：
  - 数据接口和数据仅用于学术研究，不可做任何商业用途；
  - 数据仅供参考，不构成投资建议；
  - 任何基于 AKShare 的项目需遵循相关开源协议。
- **MIT 代码许可不覆盖底层数据**：AKShare 致谢页列出的来源包括东方财富、新浪财经、腾讯、交易所、期货交易所等；每个接口的底层来源和条款不同，必须逐接口/逐源核对并遵守限流与访问规则。底层数据使用须遵守来源条款与许可文件。
- 本机 Python：3.14.2；AKShare 由 1.18.81 升级到 **1.20.78**，2026-12-16 晚进一步升级到 **1.20.81**。
- 当前底层通路：`quote/kline` 使用 `stock_zh_a_hist_tx`（腾讯），`finance` 使用 `stock_financial_abstract`（新浪），`fundFlow` 使用 `stock_fund_flow_individual_hist_em`（东方财富），`lhb` 使用 `stock_lhb_detail_em`（东方财富），`macro` 使用 `macro_china_gdp` + `macro_china_cpi` + `macro_china_pmi` + `macro_china_ppi` + `macro_china_money_supply_em` + `macro_china_new_financial_credit` + `interest_rate_lpr_em` + `macro_china_fiscal_revenue` + `macro_china_national_tax_receipts` + `macro_china_fixed_asset_investment` + `macro_china_consumer_goods_retail` + `macro_china_industrial_value_added`（东方财富），`news` 使用 `stock_news_global_em`（东方财富），`sector` 使用 `stock_board_industry_summary_ths` + `stock_board_industry_name_ths`（同花顺），`hot` 使用 `stock_hot_rank_em`（东方财富），`tradeCalendar` 使用 `calendar_trade_date_hist_sina`（新浪），`technical` 复用 `stock_zh_a_hist_tx`（腾讯，前复权日线）由项目代码计算指标，`shareholderCount` 使用 `stock_zh_a_gdhs_detail_em`（东方财富数据中心），`topShareholders` 使用 `stock_gdfx_top_10_em` + `stock_gdfx_free_top_10_em`（东方财富 emweb），`dividend` 使用 `stock_fhps_detail_em`（东方财富数据中心），`suspension` 使用 `stock_tfp_em`（东方财富数据中心），`indexConstituent` 使用 `index_stock_cons_sina`（新浪），`buyback` 使用 `stock_repurchase_em`（东方财富数据中心），`blockTrade` 使用 `stock_dzjy_detail_em`（东方财富数据中心），`limitUp` 使用 `stock_zt_pool_em`（东方财富 push2ex 涨停板池），`brokenBoard` 使用 `stock_zt_pool_zbgc_em`（东方财富 push2ex 炸板池），`restrictedRelease` 使用 `stock_restricted_release_queue_em`（东方财富数据中心），`ipoReview` 使用 `stock_ipo_review_em`（东方财富数据中心），`lhbAgency` 使用 `stock_lhb_jgmmtj_em`（东方财富数据中心），`lhbActiveSeats` 使用 `stock_lhb_hyyyb_em`（东方财富数据中心），`lhbSeats` 使用 `stock_lhb_stock_detail_em`（东方财富数据中心），`lhbSeatRank` 使用 `stock_lhb_yybph_em`（东方财富数据中心），`researchReport` 使用 `stock_research_report_em`（东方财富数据中心），`chinaBondYield` 使用 `bond_china_yield`（中央结算公司中债收益率曲线），`chinaUsYield` 使用 `bond_zh_us_yield_em`（东方财富数据中心），`lhbStockStats` 使用 `stock_lhb_jgstatistic_em`（东方财富数据中心），`lhbTraderStats` 使用 `stock_lhb_traderstatistic_em`（东方财富数据中心），`announcement` 使用 `stock_notice_report`（东方财富公告接口），`limitDown` 使用 `stock_zt_pool_dtgc_em`（东方财富 push2ex 跌停板池），`strongPool` 使用 `stock_zt_pool_strong_em`（东方财富 push2ex 强势股池），`previousLimitUp` 使用 `stock_zt_pool_previous_em`（东方财富 push2ex 昨日涨停池），`companyProfile` 使用 `stock_profile_cninfo`（巨潮资讯公司资料接口），`businessComposition` 使用 `stock_zygc_em`（东方财富主营构成接口），`etfSpot` 使用 `fund_etf_category_sina`（新浪 ETF 列表接口），`convertibleBond` 使用 `bond_cb_realtime_sina`（新浪可转债实时行情接口），`convertibleBondTerms` 使用 `bond_cb_list_em`（东方财富可转债列表接口），`shareCapital` 使用 `stock_share_change_cninfo`（巨潮资讯股本变动接口），`valuation` 使用 `stock_zh_valuation_baidu`（百度股市通估值历史接口），`controllerHoldings` 使用 `stock_hold_control_cninfo`（巨潮资讯实际控制人持股变动接口），`aShareSpot` 使用 `stock_zh_a_spot_sina`（新浪 A 股实时行情接口），`conceptSummary` 使用 `stock_board_concept_summary_ths`（同花顺概念板块题材概念动态接口），`boardIndex` 使用 `stock_board_industry_index_ths` / `stock_board_concept_index_ths`（同花顺行业/概念板块指数历史接口），`earningsForecast` 使用 `stock_yjyg_em`（东方财富业绩预告接口），`disclosureSchedule` 使用 `stock_yysj_em`（东方财富预约披露时间接口），`earningsExpress` 使用 `stock_yjkb_em`（东方财富业绩快报接口），`earningsReport` 使用 `stock_yjbb_em`（东方财富业绩报表接口），`equityPledge` 使用 `stock_gpzy_profile_em`（东方财富股权质押市场概况接口），`equityPledgeDetail` 使用 `stock_gpzy_individual_pledge_ratio_detail_em`（东方财富个股股权质押明细接口），`managementHoldings` 使用 `stock_share_hold_change_sse`（上交所董监高持股变动接口，仅沪市），`managementHoldingsBse` 使用 `stock_share_hold_change_bse`（北交所董监高持股变动接口），`managementHoldingsThs` 使用 `stock_management_change_ths`（同花顺高管持股变动接口），`institutionalResearch` 使用 `stock_jgdy_tj_em`（东方财富机构调研统计接口），`institutionalResearchDetail` 使用 `stock_jgdy_detail_em`（东方财富机构调研明细接口），`marginTrading` 使用 `stock_margin_detail_sse`（上交所融资融券明细接口，仅沪市），`marginSummary` 使用 `stock_margin_sse`（上交所融资融券汇总接口），`northboundFlow` 使用 `stock_hsgt_hist_em`（东方财富沪深港通历史数据接口，北向资金），`southboundFlow` 使用 `stock_hsgt_hist_em`（symbol=南向资金），`northboundHoldings` 使用 `stock_hsgt_individual_em`（东方财富沪深港通个股持股接口，北向），`northboundHoldingsDetail` 使用 `stock_hsgt_individual_detail_em`（东方财富沪深港通个股持股详情，机构明细），`etfShares` 使用 `fund_etf_scale_sse`（上交所 ETF 份额接口，仅沪市），`indexWeights` 使用 `index_stock_cons_weight_csindex`（中证指数网站样本权重），`newIpo` 使用 `stock_new_ipo_cninfo`（巨潮资讯新股发行接口），`southboundStockStats` 使用 `stock_hsgt_stock_statistics_em`（东方财富沪深港通每日个股统计，symbol=南向持股），`marketActivity` 使用 `stock_market_activity_legu`（乐咕乐股市场活跃度），`highLowStats` 使用 `stock_a_high_low_statistics`（乐咕乐股新高新低股票统计），`marketValuation` 使用 `stock_a_ttm_lyr`（乐咕乐股 A 股等权重/中位数市盈率），`marketPb` 使用 `stock_a_all_pb`（乐咕乐股 A 股平均市净率），`indexPe` 使用 `stock_index_pe_lg`（乐咕乐股指数市盈率），`indexPb` 使用 `stock_index_pb_lg`（乐咕乐股指数市净率），`marketDividendYield` 使用 `stock_a_gxl_lg`（乐咕乐股 A 股股息率），`institutionRatings` 使用 `stock_institute_recommend_detail`（东方财富机构评级明细），`profitForecast` 使用 `stock_profit_forecast_ths`（同花顺盈利预测，预测年报每股收益），`profitForecastNet` 使用 `stock_profit_forecast_ths`（同花顺盈利预测，预测年报净利润），`esgRating` 使用 `stock_esg_msci_sina`（新浪财经 MSCI ESG 评级），`fundHoldings` 使用 `stock_report_fund_hold`（东方财富基金持仓），`fundHoldingsDetail` 使用 `stock_report_fund_hold_detail`（东方财富基金持仓明细），`buffettIndex` 使用 `stock_buffett_index_lg`（乐咕乐股巴菲特指标），`equityBondSpread` 使用 `stock_ebs_lg`（乐咕乐股股债利差）。
- 已知问题：`stock_zh_a_hist`（东方财富）在本机小流量验证时出现 `ConnectionError`（RemoteDisconnected）；`stock_fund_flow_individual_hist_em` 在单独探测时成功返回 120 行，但 Provider 实现后再次实盘验证触发 `Push2RateLimitError`（东方财富 push2 临时限流）；已停止重试，需等待恢复后再验证。

## 2. 已实现（2026-12-16）

### 桥接与 Provider

- [`scripts/akshare_bridge.py`](../scripts/akshare_bridge.py)：受控 Python bridge，白名单 action：`hist_tx`、`financial_abstract`、`fund_flow_individual`、`lhb_detail`、`macro_basic`、`global_news`、`sector_summary`、`hot_rank`、`trade_calendar`、`shareholder_count`、`top_shareholders`、`dividend_detail`、`suspension_list`、`index_constituents`、`repurchase_list`、`block_trade_detail`、`limit_up_pool`、`broken_board_pool`、`restricted_release_queue`、`ipo_review_list`、`lhb_agency_list`、`lhb_active_seats_list`、`lhb_stock_seats`、`lhb_seat_rank`、`research_report_list`、`china_bond_yield`、`china_us_yield_list`、`lhb_stock_statistic`、`lhb_trader_statistic`、`notice_report_list`、`limit_down_pool`、`strong_pool`、`previous_limit_up_pool`、`company_profile`、`business_composition`、`etf_spot`、`convertible_bond_spot`、`convertible_bond_list`、`share_capital`、`valuation_baidu`、`controller_holdings`、`a_share_spot`、`concept_summary`、`board_index`、`earnings_forecast`、`disclosure_schedule`、`earnings_express`、`earnings_report`、`equity_pledge`、`equity_pledge_detail`、`management_holdings`、`management_holdings_bse`、`management_holdings_ths`、`institutional_research`、`institutional_research_detail`、`margin_trading`、`margin_summary`、`northbound_flow`、`southbound_flow`、`northbound_holdings`、`northbound_holdings_detail`、`etf_shares`、`index_weights`、`new_ipo`、`southbound_stock_stats`、`market_activity`、`high_low_stats`、`market_valuation`、`market_pb`、`index_pe`、`index_pb`、`dividend_yield`、`institution_ratings`、`profit_forecast`、`profit_forecast_net`、`esg_rating`、`fund_holdings`、`fund_holdings_detail`、`buffett_index`、`equity_bond_spread`；stdout 只输出 JSON，AKShare/tqdm 输出重定向到 stderr。
- [`src/akshare_bridge.js`](../src/akshare_bridge.js)：Node `spawn` 调 Python，不使用 shell 拼接；UTF-8；90 秒超时；输出上限 20MB；错误转为 `ProviderError`；进程内串行 + 最小间隔 + 限流冷却（见 6.6）。
- [`src/akshare_provider.js`](../src/akshare_provider.js)：`name="akshare"`、`authorization="open-licensed"`、`authorizationRef="licenses/akshare/LICENSE.md"`；
  - `quote`：`stock_zh_a_hist_tx`（未复权，默认 5 个交易日，`limit` 1–30）；volume 股→手（÷100）、turnover 比例→%（×100）、amount 元；
  - `kline`：`stock_zh_a_hist_tx`（`adjust=qfq`），`period=day/week/month`，`count` 1–100；周/月由日线按自然周/月聚合 OHLCV；
  - `finance`：`stock_financial_abstract`（新浪），输出 `report_period/metric/value/unit` 长表；共 28 个指标（默认最近 4 个报告期，`limit` 1–12；**数值为报告期累计口径，不是单季**）：
    - 元：`total_revenue`（营业总收入）、`net_profit`（归母净利润）、`eps`（基本每股收益）、`diluted_eps`（稀释每股收益）、`operating_cost`（营业成本）、`net_profit_total`（净利润）、`net_profit_deducted`（扣非净利润）、`total_equity`（股东权益合计(净资产)）、`operating_cash_flow`（经营现金流量净额）、`bvps`（每股净资产）、`ocf_per_share`（每股经营现金流）、`undistributed_profit_per_share`（每股未分配利润）、`goodwill`（商誉）；
    - %：`roe`（净资产收益率(ROE)）、`gross_margin`（毛利率）、`debt_to_assets`（资产负债率）、`roa`（总资产报酬率(ROA)）、`net_margin`（销售净利率）、`period_expense_ratio`（期间费用率）、`operating_margin`（营业利润率）、`revenue_growth`（营业总收入增长率）、`net_profit_growth`（归属母公司净利润增长率）、`debt_to_equity`（产权比率）；
    - 倍：`current_ratio`（流动比率）、`quick_ratio`（速动比率）、`equity_multiplier`（权益乘数）；
    - 次：`inventory_turnover`（存货周转率）、`asset_turnover`（总资产周转率）；
    - 商誉为空时该指标行不写入（`sh600519` 实测返回 27 个指标）；
  - `fundFlow`：`stock_fund_flow_individual_hist_em`（东方财富），输出 `date/main_net/small_net/medium_net/large_net/super_large_net`，附 `close/pct_change/main_net_ratio/super_large_net_ratio/large_net_ratio/medium_net_ratio/small_net_ratio`；默认最近 3 个交易日（`limit` 1–30）；金额已是元（不再换算）。
  - `lhb`：`stock_lhb_detail_em`（东方财富）；支持 `date`/`trade_date`（不提供时取最近 7 天）；输出 `date/code/name/reason/net_buy`，附 `close/pct_change/lhb_buy/lhb_sell/lhb_amount/market_amount/net_buy_ratio/amount_ratio/turnover_rate/float_market_cap/interpret/after_1d/after_2d/after_5d/after_10d`；`limit` 1–500 默认 200。
  - `macro`：`macro_china_gdp` + `macro_china_cpi` + `macro_china_pmi` + `macro_china_ppi` + `macro_china_money_supply_em` + `macro_china_new_financial_credit` + `interest_rate_lpr_em` + `macro_china_fiscal_revenue` + `macro_china_national_tax_receipts` + `macro_china_fixed_asset_investment` + `macro_china_consumer_goods_retail` + `macro_china_industrial_value_added`（东方财富）；输出 `indicator/period/value/unit`；共 46 个指标：
    - `gdp_absolute`（亿元）、`gdp_yoy`（%）；
    - `cpi_yoy`（%）、`cpi_mom`（%）；
    - `pmi_manufacturing`（指数）、`pmi_manufacturing_yoy`（%）、`pmi_non_manufacturing`（指数）、`pmi_non_manufacturing_yoy`（%）；
    - `ppi`（指数）、`ppi_yoy`（%）、`ppi_cumulative`（指数）；
    - `m2`/`m1`/`m0`（亿元）及各自的 `*_yoy`/`*_mom`（%）；
    - `new_credit`（亿元）、`new_credit_yoy`（%）、`new_credit_mom`（%）、`new_credit_cumulative`（亿元）、`new_credit_cumulative_yoy`（%）；
    - `lpr_1y`、`lpr_5y`（%）；period 为 LPR 公布日期 `YYYY-MM-DD`；
    - `fiscal_revenue`（当月，亿元）、`fiscal_revenue_yoy`（%）、`fiscal_revenue_mom`（%）、`fiscal_revenue_cumulative`（累计，亿元）、`fiscal_revenue_cumulative_yoy`（%）；
    - `tax_revenue`（税收收入合计，亿元）、`tax_revenue_yoy`（较上年同期，%）、`tax_revenue_qoq`（季度环比，%）；period 为季度 `YYYY-Qn`；
    - `fixed_asset_investment`（当月，亿元）、`fixed_asset_investment_yoy`（%）、`fixed_asset_investment_mom`（%）、`fixed_asset_investment_cumulative`（自年初累计，亿元）；
    - `retail_sales`（当月，亿元）、`retail_sales_yoy`（%）、`retail_sales_mom`（%）、`retail_sales_cumulative`（累计，亿元）、`retail_sales_cumulative_yoy`（%）；
    - `industrial_value_added_yoy`（%）、`industrial_value_added_cumulative_yoy`（%）；
    - GDP 季度标签映射 `YYYY-Qn`，CPI/PMI/PPI/货币供应/新增信贷/财政/固投/社零/工业增加值月份映射 `YYYY-MM`，LPR 保留 `YYYY-MM-DD`，税收季度映射 `YYYY-Qn`；`limit` 1–50 默认 12（每个指标取最近 N 期）。
    - 桥接层每个宏观指标系列独立取数：单项失败不阻断其他指标，并在返回 `data.warnings` 中标出失败项；全部失败时整体报错。所有数值单位以行内 `unit` 为准；不同指标口径不可混用。
  - `news`：`stock_news_global_em`（东方财富全球快讯）；输出 `time/title/source/url`，并附 `summary` 摘要；时间从 `YYYY-MM-DD HH:MM:SS` 转为 ISO 8601 `+08:00`；`source="eastmoney"`；`limit` 1–100 默认 5。
  - `sector`：`stock_board_industry_summary_ths` + `stock_board_industry_name_ths`（同花顺）；输出 `code/name/change_pct/main_flow/main_flow_pct`，附 `total_amount/up_count/down_count/avg_price/leader/leader_price/leader_pct`；同花顺 `净流入`/`总成交额` 原始单位按亿元换算为元（×1e8）；`main_flow_pct` 由 `净流入/总成交额` 计算（派生值，仅作参考）；`limit` 1–200 默认 20，按涨跌幅降序。
  - `hot`：`stock_hot_rank_em`（东方财富人气榜）；当前仅支持 `category=stock`；输出 `rank/code/name/heat/change_pct`，附 `price/change_amount`；源数据未提供 `heat`，当前为 `null`；`limit` 1–100 默认 20，按排名升序。
  - `tradeCalendar`：`calendar_trade_date_hist_sina`（新浪交易日历，覆盖 1990-12-19 至 2026-12-31）；输出 `date/is_open/is_last_of_week/is_last_of_month/is_last_of_quarter/is_last_of_year`；支持 `date`、`start+end`、`year` 三种查询（缺省=当前 UTC 月份）、`trading_only`、`limit` 1–1000 默认 400、`offset`；非交易日在请求范围内逐日补全为 `is_open=false`；周/月/季/年末最后交易日由交易日列表推导；返回 `coverage` 与 `range` 说明数据覆盖与截断。
  - `technical`：复用 `stock_zh_a_hist_tx`（腾讯，`adjust=qfq` 日线）取足够历史后由项目代码计算：MA(5,10,20,60)、EMA(12,26)、MACD(12,26,9)、KDJ(9,3,3)、RSI(6,12,24,Wilder)、BOLL(20,2)、BIAS(6,12,24)、WR(6,10)，共 **25 个字段**；为**项目派生值**，非数据源直接提供，不保证与第三方终端逐位一致，`meta.disclaimer` 已标注；参数 `code`、`count` 1–100 默认 5；返回最近 `count` 个交易日；不足 60 个交易日时部分 MA/指标为 `null`。
  - `shareholderCount`：`stock_zh_a_gdhs_detail_em`（东方财富数据中心，非 push2），按 `code` 取个股股东户数历史；输出 `report_period/notice_date/holder_count/prev_holder_count/holder_change/holder_change_pct/avg_hold_value/avg_hold_shares/total_market_cap/total_shares/shares_change/shares_change_reason/price_change_pct` 共 **13 个字段**；参数 `code`、`limit` 1–100 默认 8，按报告期倒序返回最近 `limit` 期；同报告期去重，缺失日期行跳过。对应 ashareapi `/v1/shareholder` 的 holder_count 表，**不含十大股东/十大流通股东明细**。
  - `topShareholders`：`stock_gdfx_top_10_em` + `stock_gdfx_free_top_10_em`（东方财富 emweb，非 push2），一次取十大股东与十大流通股东两张表；输出 `report_period/holder_scope/rank/shareholder_name/holder_nature/share_class/shares/holding_ratio/share_change/share_change_text/change_ratio` 共 **11 个字段**（`holder_scope` 为 `top10_holders` / `top10_float_holders`）；默认取最近已结束季度报告期（可在 params 传 `date`=YYYY-MM-DD 或 YYYYMMDD），若该期无数据最多回退 3 个季度（共 4 个候选期）；输出按 holder_scope（十大股东在前）与 rank 升序；`share_change` 将源值“不变”记为 0、数字字符串转为数字，并保留 `share_change_text` 原值；单表失败时另一表仍返回并在 `data.warnings` 中说明。对应 ashareapi `/v1/shareholder` 的 `top10_holders` / `top10_float_holders` 表。
  - `dividend`：`stock_fhps_detail_em`（东方财富数据中心，非 push2），按 `code` 取个股分红送转历史；输出 `report_period/earnings_disclosure_date/bonus_total_ratio/bonus_share_ratio/transfer_share_ratio/cash_dividend_ratio/cash_dividend_desc/dividend_yield/eps/bvps/capital_reserve_per_share/undistributed_profit_per_share/net_profit_yoy/total_shares/plan_notice_date/record_date/ex_dividend_date/progress/latest_notice_date` 共 **19 个字段**；`dividend_yield` 由源比例 ×100 转为百分比；参数 `code`、`limit` 1–100 默认 8，按报告期倒序、同报告期去重；六个日期字段（报告期/业绩披露日期/预案公告日/股权登记日/除权除息日/最新公告日期）规范化 YYYY-MM-DD，空值为 null。对应 ashareapi `/v1/dividend`。
  - `suspension`：`stock_tfp_em`（东方财富数据中心，非 push2），按查询日期取停牌/复牌名单；输出 `date/code/name/suspend_date/suspend_until/suspend_period/suspend_reason/market/expected_resume_date` 共 **9 个字段**；`date` 为请求日期（缺省=当前 UTC 日期），代码经 `normalizeCode` 加上市场前缀；三个日期字段（停牌时间/停牌截止时间/预计复牌时间）规范化 YYYY-MM-DD、空值为 null；按 code 升序并去重。对应 ashareapi `/v1/suspension`。
  - `indexConstituent`：`index_stock_cons_sina`（新浪），按 `index`（默认 `sh000300`，兼容 6 位代码）取指数成分；输出 `index_code/code/name/price/change_pct/pe_ttm/pb/market_cap/float_market_cap/turnover_rate` 共 **10 个字段**（价格元、涨跌幅/换手率%、PE/PB 倍、市值万元）；`limit` 1–500 默认 300；代码规范化、去重、按 code 升序。对应 ashareapi `/v1/index-constituent`（不含权重/指数名称）。
  - `buyback`：`stock_repurchase_em`（东方财富数据中心，非 push2，全市场回购列表），输出 `code/name/latest_price/planned_price_cap/planned_shares_min/planned_shares_max/planned_ratio_min/planned_ratio_max/planned_amount_min/planned_amount_max/start_date/progress/repurchased_price_min/repurchased_price_max/repurchased_shares/repurchased_amount/latest_notice_date` 共 **17 个字段**；支持 `code` 筛选，按最新公告日期倒序、按 `code|start_date` 去重；`limit` 1–500 默认 10。对应 ashareapi `/v1/buyback`。
  - `blockTrade`：`stock_dzjy_detail_em`（东方财富数据中心，非 push2），按 `code` 取个股大宗交易历史；输出 `date/code/name/change_pct/close_price/trade_price/premium_discount/volume/amount/amount_float_ratio/buyer/seller` 共 **12 个字段**；`premium_discount` 由源比例 ×100 转为百分比（`amount_float_ratio` 源即百分比，不换算）；营业部名称去首尾空白；按交易日期倒序（同日按成交价、营业部排序）；`limit` 1–500 默认 20；`code` 默认 `sh600519`。对应 ashareapi `/v1/block-trade`。
  - `limitUp`：`stock_zt_pool_em`（东方财富涨停板池 push2ex，非 push2 行情服务器），按日期（缺省当前 UTC 日期）取涨停池；输出 `date/code/name/change_pct/price/amount/float_market_cap/total_market_cap/turnover_rate/seal_amount/first_seal_time/last_seal_time/broken_count/limit_stat/streak/industry` 共 **16 个字段**；首次/最后封板时间由 6 位 `HHMMSS` 转为 `HH:MM:SS`；按代码去重、保留源顺序；`limit` 1–500 默认 500；盘中为实时快照。对应 ashareapi `/v1/limit-up` 涨停池方向。
  - `brokenBoard`：`stock_zt_pool_zbgc_em`（东方财富涨停板池 push2ex，非 push2 行情服务器），按日期（缺省当前 UTC 日期）取炸板池；输出 `date/code/name/change_pct/price/limit_price/amount/float_market_cap/total_market_cap/turnover_rate/speed_pct/first_seal_time/broken_count/limit_stat/amplitude/industry` 共 **16 个字段**；首次封板时间由 6 位 `HHMMSS` 转为 `HH:MM:SS`；按代码去重、保留源顺序；`limit` 1–500 默认 500；盘中为实时快照。对应 ashareapi `/v1/broken-board`。
  - `restrictedRelease`：`stock_restricted_release_queue_em`（东方财富数据中心，非 push2），按 `code` 取个股限售解禁批次；输出 `date/code/shareholder_count/release_shares/actual_release_shares/unreleased_shares/actual_release_market_value/total_market_cap_ratio/float_market_cap_ratio/pre_release_close/share_type/change_20d_before/change_20d_after` 共 **13 个字段**；占总市值/流通市值比例由源比例 ×100 转为百分比；按解禁时间倒序、按日期去重；`limit` 1–100 默认 20，`code` 默认 `sh600000`（该股有 4 条历史解禁批次；`sh600519` 无记录会返回空）。对应 ashareapi `/v1/events` 的解禁事件方向。
  - `ipoReview`：`stock_ipo_review_em`（东方财富数据中心，非 push2），取全市场 IPO 上会/审核 pipeline；输出 `company_name/stock_short_name/stock_code/board/review_date/review_status/committee/lead_underwriter/issue_shares/planned_funding/announcement_date/listing_date` 共 **12 个字段**；三个日期字段规范化 YYYY-MM-DD；按上会日期倒序（同日按公告日期倒序、企业名称），按 `company_name|review_date` 去重；`limit` 1–500 默认 20。对应 ashareapi `/v1/ipo` 的新股审核方向。
  - `lhbAgency`：`stock_lhb_jgmmtj_em`（东方财富数据中心，非 push2），按日期范围取龙虎榜机构参与个股榜；输出 `date/code/name/close_price/change_pct/buyer_institution_count/seller_institution_count/institution_buy_amount/institution_sell_amount/institution_net_buy/market_amount/net_buy_ratio/turnover_rate/float_market_cap/reason` 共 **15 个字段**；`float_market_cap` 单位为亿元（源口径），其余金额为元；默认 `date` 缺省取最近 7 天（当前 UTC 日期向前 6 天），也支持 `date` 单日或 `start_date`/`end_date`；按上榜日期倒序、同日按机构净买额倒序，按 `code|date|reason` 去重；`limit` 1–500 默认 100。对应 ashareapi `/v1/lhb-agency`。
  - `lhbActiveSeats`：`stock_lhb_hyyyb_em`（东方财富数据中心，非 push2），按日期范围取龙虎榜活跃营业部榜；输出 `date/seat_name/seat_code/buy_stock_count/sell_stock_count/buy_amount/sell_amount/net_amount/stocks_bought` 共 **9 个字段**；默认 `date` 缺省取最近 7 天，也支持 `date` 单日或 `start_date`/`end_date`；按上榜日期倒序、同日按总买卖净额倒序，按 `seat_code|date` 去重；`limit` 1–500 默认 100。对应 ashareapi `/v1/lhb` 的活跃席位方向。
  - `lhbSeats`：`stock_lhb_stock_detail_em`（东方财富数据中心，非 push2），按 `code`+`date` 取个股龙虎榜买入/卖出两侧各前五营业部；输出 `date/code/side/rank/seat_name/buy_amount/buy_ratio/sell_amount/sell_ratio/net_amount/reason` 共 **11 个字段**；`buy_ratio`/`sell_ratio` 由源比例 ×100 并保留 6 位小数；默认 `{code:"sh603991", date:"2026-12-15", limit:10}`（可传其它 code/date）；按买入侧在前、卖出侧在后、名次升序；按 `code|date|side|rank` 去重；`limit` 1–100 默认 10。对应 ashareapi `/v1/lhb-seats` 方向（不含游资标记与 log_id）。
  - `lhbSeatRank`：`stock_lhb_yybph_em`（东方财富数据中心，非 push2），按统计周期（近一月/近三月/近六月/近一年）取营业部上榜后表现排行；输出 `period/seat_name` + 1/2/3/5/10 日各 `buy_count_*`/`avg_return_*`/`win_probability_*` 共 **17 个字段**；平均涨幅与上涨概率源值为百分比；默认 `period=近一月`、`limit=20`；按 1 日上涨概率倒序（相同按 1 日买入次数倒序），按 `period|seat_name` 去重。对应 ashareapi `/v1/lhb` 高胜率席位方向。
  - `researchReport`：`stock_research_report_em`（东方财富数据中心，非 push2），按 `code` 取个股卖方研报列表；输出 `stock_code/stock_name/report_title/rating/institution/report_count_1m` + 三个预测年度 `forecast_year_*/forecast_eps_*/forecast_pe_*` + `industry/date/pdf_url` 共 **18 个字段**；预测年度由源表动态列（如 `2026-盈利预测-收益`、`2026-盈利预测-市盈率`）解析，按年份升序取前 3 个年限；按日期倒序、按 `stock_code|date|report_title|institution` 去重；默认 `{code:"sh600519", limit:20}`，`limit` 1–500。对应 ashareapi `/v1/reports` 与 `/v1/consensus` 方向。
  - `chinaBondYield`：`bond_china_yield`（中央结算公司中债收益率曲线，非 push2），按日期范围取中债国债/商业银行普通债(AAA)/中短期票据(AAA)等多条曲线的到期收益率；输出 `curve_name/date/yield_3m/yield_6m/yield_1y/yield_3y/yield_5y/yield_7y/yield_10y/yield_30y` 共 **10 个字段**，单位均为 %；支持 `date` 单日或 `start_date`/`end_date`，默认最近 30 天；可选 `curve` 精确筛选曲线名；按日期倒序、同日期按曲线名升序，按 `curve_name|date` 去重；`limit` 1–1000 默认 100。
  - `chinaUsYield`：`bond_zh_us_yield_em`（东方财富数据中心，非 push2），按 `start_date` 取中国/美国国债收益率与 GDP 年增率（`end_date`/`date` 由项目代码本地过滤）；输出 `date` + 中国 2/5/10/30 年收益率、10年-2年利差、GDP 年增率 + 美国 2/5/10/30 年收益率、10年-2年利差、GDP 年增率共 **13 个字段**；收益率/GDP 单位为 %，利差单位为百分点；默认最近 30 天；按日期倒序、按 date 去重；`limit` 1–2000 默认 100。
  - `lhbStockStats`：`stock_lhb_jgstatistic_em`（东方财富数据中心，非 push2），按统计周期（近一月/近三月/近六月/近一年）取个股龙虎榜机构统计；输出 `period/code/name/close_price/change_pct/lhb_amount/lhb_count/institution_buy_amount/institution_buy_count/institution_sell_amount/institution_sell_count/institution_net_buy/return_1m/return_3m/return_6m/return_1y` 共 **16 个字段**；金额单位为元、涨跌幅为 %；默认 `period=近一月`、按机构净买额倒序（相同按上榜次数倒序）、按 `period|code` 去重；`limit` 1–500 默认 20。对应 ashareapi `/v1/lhb` 机构榜历史统计方向。
  - `lhbTraderStats`：`stock_lhb_traderstatistic_em`（东方财富数据中心，非 push2），按统计周期取龙虎榜营业部成交统计；输出 `period/seat_name/lhb_amount/lhb_count/buy_amount/buy_count/sell_amount/sell_count` 共 **8 个字段**；金额单位为元；默认 `period=近一月`、按龙虎榜成交金额倒序（相同按上榜次数倒序）、按 `period|seat_name` 去重；`limit` 1–500 默认 20。对应 ashareapi `/v1/lhb` 活跃席位历史统计方向。
  - `announcement`：`stock_notice_report`（东方财富公告接口，非 push2），按日期与公告类型取沪深京 A 股公告列表；输出 `code/name/title/notice_type/date/url` 共 **6 个字段**（仅元数据与链接，不抓取正文/PDF）；`category` 可选 全部/重大事项/财务报告/融资公告/风险提示/资产重组/信息变更/持股变动（默认 全部）；`date` 缺省取最近一个完整 UTC 日（当前 UTC 日期减 1 天）；可选 `code` 过滤；按日期倒序、同日期按代码数字部分升序（bj 排在最后）、标题升序；按 `code|date|title` 去重；`limit` 1–500 默认 50。对应 ashareapi `/v1/evidence` 公告方向。
  - `limitDown`：`stock_zt_pool_dtgc_em`（东方财富 push2ex 跌停板池，非 push2），按日期（缺省当前 UTC 日期）取跌停池；输出 `code/name/change_pct/price/amount/float_market_cap/total_market_cap/dynamic_pe/turnover_rate/seal_amount/last_seal_time/seal_amount_board/consecutive_limit_down/open_count/industry` 共 **15 个字段**；最后封板时间 `HHMMSS` 转 `HH:MM:SS`；按代码去重、保留源顺序；`limit` 1–500 默认 500；盘中为实时快照。对应 ashareapi 短线/情绪方向的跌停板池。
  - `strongPool`：`stock_zt_pool_strong_em`（东方财富 push2ex 强势股池，非 push2），按日期（缺省当前 UTC 日期）取强势股池；输出 `code/name/change_pct/price/limit_price/amount/float_market_cap/total_market_cap/turnover_rate/speed_pct/is_new_high/volume_ratio/limit_up_stats/reason/industry` 共 **15 个字段**；按代码去重、保留源顺序；`limit` 1–500 默认 500；盘中为实时快照。对应 ashareapi 短线/情绪方向的强势股/新高池。
  - `previousLimitUp`：`stock_zt_pool_previous_em`（东方财富 push2ex 昨日涨停池，非 push2），按日期（缺省当前 UTC 日期）取昨日涨停池；输出 `code/name/change_pct/price/limit_price/amount/float_market_cap/total_market_cap/turnover_rate/speed_pct/amplitude/previous_seal_time/previous_streak/limit_up_stats/industry` 共 **15 个字段**；昨日封板时间 `HHMMSS` 转 `HH:MM:SS`；按代码去重、保留源顺序；`limit` 1–500 默认 500；盘中为实时快照。对应 ashareapi 短线/情绪方向的昨日涨停池。
  - `companyProfile`：`stock_profile_cninfo`（巨潮资讯公司资料接口，非 push2），按 6 位 A 股代码取公司简况；输出 `code/company_name/english_name/former_names/short_name/b_share_code/b_share_name/h_share_code/h_share_name/indices/market/industry/legal_representative/registered_capital_wan/founded_date/listed_date/website/email/phone/fax/registered_address/office_address/postal_code/main_business/business_scope/company_intro` 共 **26 个字段**；注册资金单位万元；成立/上市日期规范为 YYYY-MM-DD；默认 `code=sh600519`；仅基本资料，不含行情估值/盘口/股本/公告正文。对应 ashareapi `/v1/profile` 公司资料方向。
  - `businessComposition`：`stock_zygc_em`（东方财富主营构成，非 push2），按带 SH/SZ/BJ 前缀的 6 位代码取主营构成；输出 `code/report_date/category_type/composition/revenue/revenue_ratio/cost/cost_ratio/profit/profit_ratio/gross_margin` 共 **11 个字段**；金额单位元，比例/毛利率为 0–1；默认 `code=sh600519`、取最新报告期、`limit=50`、按主营收入倒序；支持可选 `report_date` 指定历史报告期；按 `code|report_date|category_type|composition` 去重。仅为主营构成，不含行情估值/盘口/公告正文。
  - `etfSpot`：`fund_etf_category_sina`（新浪 ETF 列表，非 push2；`fund_etf_spot_em` 仍受 push2 限流）；输出 `code/name/price/change/change_pct/bid/ask/prev_close/open/high/low/volume/amount` 共 **13 个字段**；价格元、涨跌幅 %、成交量份、成交额元；默认 `limit=50`、按成交额倒序（同额按成交量、代码）；可选 `code` 过滤（支持 sh/sz 前缀或 6 位裸码，5 开头按 sh、其余按 sz）；按 `code` 去重。仅 ETF 实时行情，不含 ETF 概览/详情/持仓/净值/公司/持有人/财务。
  - `convertibleBond`：`bond_cb_realtime_sina`（新浪可转债实时行情，非 push2），输出 `code/name/price/change/change_pct/bid/ask/prev_close/open/high/low/volume/amount/ticktime` 共 **14 个字段**；`prev_close` 取源 `settlement`（昨收/结算价）；价格元、涨跌幅 %、成交量张、成交额元；默认 `limit=50`、按成交额倒序（同额按成交量、代码）；可选 `code` 过滤（支持 sh/sz/bj 前缀或 6 位裸码：11→sh、12→sz、8→bj）；按 `code` 去重。仅可转债行情快照，不含转债条款/溢价率/强赎/正股/转股价/评级等。
  - `convertibleBondTerms`：`bond_cb_list_em`（东方财富可转债列表，非 push2），输出 `code/name/subscription_date/subscription_code/subscription_limit/stock_code/stock_name/stock_price/conversion_price/conversion_value/bond_price/conversion_premium_rate/record_date/allotment_per_share/issue_size/lottery_date/lottery_rate/listing_date/credit_rating` 共 **19 个字段**；正股代码带市场前缀；金额单位元/申购上限万元/发行规模亿元/中签率比例 0–1；日期规范为 YYYY-MM-DD；默认 `limit=50`、保留源顺序（较新发行在前）；可选 `code` 过滤（sh/sz/bj 前缀或 6 位裸码）；按 `code` 去重。不含强赎/回售触发价、到期赎回价、剩余规模等更细条款。
  - `shareCapital`：`stock_share_change_cninfo`（巨潮资讯股本变动，非 push2），按 6 位 A 股代码与日期区间（默认近 10 年）取股本变动；输出 `code/name/change_date/announcement_date/change_reason` + 15 个股本相关字段（总股本、已流通股份、流通受限股份、人民币普通股、国家持股、国有法人持股、境内/境外法人持股、自然人持股、内部职工股、高管股、优先股、H 股、B 股、其他未流通股，单位万股）+ `controlling_shareholder`，共 **21 个字段**；按 `code|change_date|change_reason` 去重；可选 `start_date`/`end_date`；默认 `code=sh600519`、`limit=20`，按变动日期倒序。
  - `valuation`：`stock_zh_valuation_baidu`（百度股市通估值历史，非 push2），输出 `code/indicator/date/value/unit` 共 **5 个字段**；指标限 总市值/市盈率(TTM)/市盈率(静)/市净率（`市销率` 源当前返回无数据，未纳入）；周期限 近一年/近三年/近五年/近十年/全部；`总市值` 单位亿元、其余为倍；默认 `code=sh600519`、`市盈率(TTM)`、`近一年`、`limit=30`；按日期倒序、可选指标/周期。
  - `controllerHoldings`：`stock_hold_control_cninfo`（巨潮资讯实际控制人持股变动，非 push2），输出 `code/name/change_date/controller_name/controlled_shares/controlled_ratio/direct_controller_name/control_type` 共 **8 个字段**；`control_type` 参数限 全部/单独控制/实际控制人/一致行动人/家族控制；控股数量万股、控股比例%；默认 `limit=50`、按变动日期倒序；按 `code|change_date|controller_name|control_type` 去重；源控制类型为空时保持 null。
  - `aShareSpot`：`stock_zh_a_spot_sina`（新浪 A 股实时行情，非 push2；1.20.46 起 `stock_zh_a_spot` 更名为该接口），输出 `code/name/price/change/change_pct/bid/ask/prev_close/open/high/low/volume/amount/ticktime` 共 **14 个字段**；`volume` 单位股、`amount` 元、`ticktime` 为 HH:MM:SS；默认 `limit=50`、按成交额倒序（同额按成交量/代码）；可选 `code` 过滤；按 `code` 去重。
  - `conceptSummary`：`stock_board_concept_summary_ths`（同花顺概念板块题材概念动态，非 push2），输出 `date/concept_name/driver_event/leader_stock/constituent_count` 共 **5 个字段**；源约 50 条；`龙头股` 为 `--` 时保持 null；按日期倒序、按 `date|concept_name` 去重；默认 `limit=50`。
  - `boardIndex`：按 `board_type`（industry/concept）、板块 `symbol` 与日期区间取同花顺板块指数历史；输出 `board_type/symbol/date/open/high/low/close/volume/amount` 共 **9 个字段**；`volume` 单位股、`amount` 元；默认 `board_type=industry`、`symbol=半导体`、近 60 天、`limit=30`；按日期倒序、按 `board_type|symbol|date` 去重。
  - `earningsForecast`：`stock_yjyg_em(date=YYYYMMDD)`（东方财富业绩预告，非 push2），输出 `report_date/code/name/indicator/forecast_change/forecast_value/forecast_change_pct/forecast_reason/forecast_type/prior_year_value/announcement_date` 共 **11 个字段**；报告期、代码、预测指标为组合键；金额元、幅度%；默认报告期 `20260930`、按公告日期倒序、`limit=50`。
  - `disclosureSchedule`：`stock_yysj_em(symbol, date=YYYYMMDD)`（东方财富预约披露时间，非 push2），输出 `report_date/market/code/name/first_appointment/first_change/second_change/third_change/actual_disclosure` 共 **9 个字段**；市场板块限 沪深A股/沪市A股/科创板/深市A股/创业板/京市A股/ST板；默认沪深A股、报告期 20260930、按首次预约时间倒序、`limit=50`。
  - `earningsExpress`：`stock_yjkb_em(date=YYYYMMDD)`（东方财富业绩快报，非 push2），输出 `report_date/code/name/eps/revenue/revenue_last_year/revenue_yoy/revenue_qoq/net_profit/net_profit_last_year/net_profit_yoy/net_profit_qoq/bvps/roe/industry/announcement_date` 共 **16 个字段**；报告期与代码为组合键；金额元、每股指标元/股、同比/环比/ROE 为 %；默认报告期 20260930、按公告日期倒序、`limit=50`。
  - `earningsReport`：`stock_yjbb_em(date=YYYYMMDD)`（东方财富业绩报表，非 push2），输出 `report_date/code/name/eps/total_revenue/revenue_yoy/revenue_qoq/net_profit/net_profit_yoy/net_profit_qoq/bvps/roe/operating_cash_flow_per_share/gross_margin/industry/announcement_date` 共 **16 个字段**；报告期与代码为组合键；金额元、每股指标元/股、同比/环比/ROE/毛利率为 %；默认报告期 20260930、按最新公告日期倒序、`limit=50`。
  - `equityPledge`：`stock_gpzy_profile_em()`（东方财富股权质押市场概况，非 push2），输出 `trade_date/pledge_ratio_pct/pledge_company_count/pledge_count/pledge_shares/pledge_market_value/hs300_index/hs300_change_pct` 共 **8 个字段**；质押总股数万股、质押总市值万元、比例%；默认 `limit=30`、按交易日期倒序。
  - `equityPledgeDetail`：`stock_gpzy_individual_pledge_ratio_detail_em(symbol)`（东方财富个股股权质押明细，非 push2），输出 `code/name/shareholder/pledge_shares/pledge_holdings_ratio/pledge_total_ratio/pledge_institution/latest_price/pledge_close_price/estimated_liquidation_price/pledge_start_date/pledge_end_date/status/announcement_date` 共 **14 个字段**；质押股数股、比例%、价格元；默认 `sz002008`、按公告日期倒序、`limit=30`；无质押记录的标的返回空 rows。
  - `managementHoldings`：`stock_share_hold_change_sse(symbol)`（上交所董监高持股变动，非 push2），输出 `code/name/person/position/share_type/currency/shares_before/change_shares/average_price/shares_after/reason/change_date/filing_date` 共 **13 个字段**；变动股数股、均价元；默认 `sh600000`、按变动日期倒序、`limit=50`；当前仅支持沪市 A 股（sh 前缀），深市/北交所暂未接入。
- `config/data_sources.json`：
  - `enabled=true`、`authorization=open-licensed`、`provider_module=src/akshare_provider.js`、`provider_class=AKShareProvider`；
  - `capabilities=["quote","kline","finance","fundFlow","lhb","macro","news","sector","hot","tradeCalendar","technical","shareholderCount","topShareholders","dividend","suspension","indexConstituent","buyback","blockTrade","limitUp","brokenBoard","restrictedRelease","ipoReview","lhbAgency","lhbActiveSeats","lhbSeats","lhbSeatRank","researchReport","chinaBondYield","chinaUsYield","lhbStockStats","lhbTraderStats","announcement","limitDown","strongPool","previousLimitUp","companyProfile","businessComposition","etfSpot","convertibleBond","convertibleBondTerms","shareCapital","valuation","controllerHoldings","aShareSpot","conceptSummary","boardIndex","earningsForecast","disclosureSchedule","earningsExpress","earningsReport","equityPledge","equityPledgeDetail","managementHoldings","managementHoldingsBse","managementHoldingsThs","institutionalResearch","institutionalResearchDetail","marginTrading","marginSummary","northboundFlow","southboundFlow","northboundHoldings","northboundHoldingsDetail","etfShares","indexWeights","newIpo","southboundStockStats","marketActivity","highLowStats","marketValuation","marketPb","indexPe","indexPb","marketDividendYield","institutionRatings","profitForecast","profitForecastNet","esgRating","fundHoldings","fundHoldingsDetail","buffettIndex","equityBondSpread"]`；
  - `planned_capabilities=[]`。
- `data_status="open-licensed"`，免责声明见 Provider 返回的 `meta.disclaimer`。

### Tushare 排除

- 用户因收费贵排除 Tushare：
  - `config/data_sources.json` 中 `tushare` 标记 `excluded=true`、`priority=null`，不再要求 token、不再作为启用候选；
  - 此前实现的 `src/tushare_provider.js`、许可记录与测试保留作历史归档，默认禁用；
  - `sources` 命令与后台状态表显示「已排除」。

## 3. 验证记录

- `npm test`：**174/174 通过**（含 AKShare 83 个能力、World Bank/BIS/ECB/Eurostat/OECD/Bank of England/U.S. Treasury/Bank of Canada/RBA/SNB/BOJ/Fed/Norges 的 mock 测试、数据字典同步检查、Tushare 测试与既有测试）；`npm test` 通过 `.env.test` 设置 `ACADEMIC_OFFLINE=1`，默认测试不调用真实网络。
- 小流量真实验证（用户已授权）：
  - `quote`：`sh600519`，`limit=2`，成功返回 2 行（日期 2026-12-14/2026-12-15，成交量按手、金额按元、换手率按百分比换算）；
  - `kline`：`sh600519`，`period=day/week`，`count=2`，`adjust=qfq`，成功返回日线与周线聚合结果；
  - `finance`（8 指标版本，2026-12-16 早期验证）：`sh600519`，`limit=2`，成功返回 16 行（8 个指标 × 2 个报告期，含 revenue/net_profit/eps/roe/毛利率/资产负债率/流动比率/速动比率）；
  - `finance`（2026-12-16 扩展后）：`sh600519`、`limit=2`，成功返回 **54 行 / 27 个指标 × 2 个报告期**（28 个映射指标中商誉为空被跳过）；样例值：`operating_cost|2026-09-30 = 44486918820.21 元`、`net_profit_total|2026-09-30 = 66717143218.04 元`、`bvps|2026-09-30 = 216.949629 元`、`roa|2026-09-30 = 28.626872%`、`net_margin|2026-09-30 = 50.940493%`、`revenue_growth|2026-09-30 = 1.817946%`、`inventory_turnover|2026-09-30 = 0.222209 次`。（来源新浪，单次小流量验证。）
  - `fundFlow`：接口单独探测成功（120 行）；Provider 实现后再次实盘验证触发东方财富 push2 限流错误，已停止重试；Provider 映射由 mock 测试覆盖，待限流恢复后再验证。
  - `lhb`：`date=2026-12-15`、`limit=2`，成功返回 2 行（如 `bj920023`、`bj920092`），含上榜原因、净买额、买入/卖出额、换手率、流通市值等字段；代码映射与数值已核对。
  - `macro`：`limit=1`，成功返回 4 行（GDP 绝对值、GDP 同比、CPI 同比、CPI 环比），日期/数值如 2026-Q3 GDP 绝对值 1,071,071.2 亿元、同比 4.6%、2026-11 CPI 同比 0.6%、环比 -0.2%。
  - `macro`（2026-12-16 首次扩展后）：`limit=2`，成功返回 **50 行 / 25 个指标**（GDP/CPI/PMI/PPI/货币供应/新增信贷），`warnings=[]`；样例值：`pmi_manufacturing|2026-11 = 49.4 指数`、`ppi_yoy|2026-11 = 5.3%`、`m2|2026-11 = 3610439.85 亿元`、`m2_yoy|2026-11 = 7.1%`、`new_credit|2026-11 = 713 亿元`、`new_credit_cumulative_yoy|2026-11 = -26.43645835%`。（单次小流量验证，未重试、未绕过限流。）
  - `macro`（2026-12-16 再次扩展后）：`limit=2`，成功返回 **92 行 / 46 个指标**，`warnings=[]`；新增样例：`lpr_1y|2026-11-20 = 3%`、`lpr_5y|2026-11-20 = 3.5%`、`fiscal_revenue|2026-10 = 23379 亿元`、`fiscal_revenue_yoy|2026-10 = 3.38286018%`、`tax_revenue|2026-Q3 = 140706 亿元`、`fixed_asset_investment|2026-11 = 30283 亿元`、`retail_sales|2026-11 = 44096 亿元`、`industrial_value_added_yoy|2026-11 = 4.6%`。东方财富数据中心，单次小流量验证。
  - `news`：`limit=2`，成功返回 2 行（东方财富全球快讯），包含时间、标题、来源 `eastmoney`、原文链接与摘要；时间已转成 ISO 8601 `+08:00`。
  - `sector`：`limit=2`，成功返回 2 行（同花顺行业板块，如电机 881277、燃气 881146），包含涨跌幅、净流入（换算为元）、总成交额、上涨/下跌家数、领涨股等。
  - `hot`：接口单独探测成功（100 行，含当前排名、代码、名称、最新价、涨跌幅）；Provider 实现后的复验触发东方财富 push2 临时限流，已停止重试；字段映射由 mock 测试覆盖，待限流恢复后再验证。
  - `tradeCalendar`（2026-12-16 新增）：`start=2026-12-01`、`end=2026-12-31`，成功返回 **31 行**（23 个交易日），`coverage={start:"1990-12-19", end:"2026-12-31"}`；`2026-12-16` 为 `is_open=true`，`2026-12-19` 为 `is_open=false`，`2026-12-18` 为本周最后交易日，`2026-12-31` 为周/月/季/年最后交易日（已与公开日历核对）。单次小流量验证；数据源为新浪，不涉及东方财富 push2 限流。
  - `technical`（2026-12-16 新增）：对 `sh600519` 调用 `kline`（count=5）与 `technical`（count=5），两者最近交易日均为 2026-12-15；技术指标 `ma5=1531.064` 与按 `kline` 最近 5 个收盘价（1523/1525.52/1542/1539.8/1525）手工求均值一致；`ma10=1516.998`、`ma20=1491.018`、`ma60=1388.903667`、`macd_dif=32.55996`、`rsi6=57.942175` 等 25 个字段均返回。`meta.disclaimer` 标注为“项目基于腾讯前复权日线按公开公式计算的派生值”。（腾讯数据源，不涉及东方财富 push2。）
  - `shareholderCount`（2026-12-16 新增）：`sh600519`、`limit=2`，成功返回 2 行（2026-09-30、2026-06-30）；样例：`holder_count=278364`、`prev_holder_count=296404`、`holder_change=-18040`、`holder_change_pct=-6.0862876344%`、`avg_hold_value=5652231.26787451 元`、`avg_hold_shares=4490.816344786 股`、`total_market_cap=1573377704650.62 元`、`total_shares=1250081601 股`、`shares_change=0`、`shares_change_reason=null`、`price_change_pct=6.16875722%`。（东方财富数据中心，单次小流量验证。）
  - `topShareholders`（2026-12-16 新增）：`sh600519`（未传 date，自动取最近已结束季度 2026-09-30），成功返回 **20 行**（十大股东 10 + 十大流通股东 10，`warnings=[]`）；样例：第 1 大股东“中国贵州茅台酒厂(集团)有限责任公司”，`shares=681282935`，`holding_ratio=54.5%`（十大股东）/ `54.4990770567%`（十大流通股东），`share_change=0`、`share_change_text="不变"`；十大流通股东含 `holder_nature="其它"`。东方财富 emweb，不涉及 push2。
  - `dividend`（2026-12-16 新增）：`sh600519`、`limit=2`，成功返回 2 行（报告期 2026-09-30、2026-06-30）；2026-09-30 样例：`cash_dividend_desc="10派256.00元(含税,扣税后230.40元)"`、`cash_dividend_ratio=256`、`dividend_yield=1.678689%`、`eps=51.53`、`bvps=216.9496297879`、`net_profit_yoy=-0.2465244471%`、`record_date=2026-12-17`、`ex_dividend_date=2026-12-18`、`progress="实施分配"`；2026-06-30 为预披露、部分字段为 null。东方财富数据中心，单次小流量验证。
  - `suspension`（2026-12-16 新增）：未传 date 时以当前 UTC 日期 2026-12-16 查询，成功返回 **6 行**（按 code 升序）：`sh600180`（*ST瑞茂，连续停牌）、`sh603183`（建研院，停牌一天，预计复牌 2026-12-17）、`sh603213`、`sh603359`、`sh688311`（拟筹划重大资产重组）、`sz301611`（珂玛科技，停牌截止 2026-12-24、预计复牌 2026-12-25）。东方财富数据中心，单次小流量验证。
  - `indexConstituent`（2026-12-16 新增）：`sh000300`、`limit=5`，成功返回 **5 行**（沪深 300 成分快照）；样例：`sh600000` 浦发银行价格 10.35 元、涨跌幅 0.291%、PE 6.809、PB 0.454、总/流通市值约 3447 亿元、换手率 0.06456%；`sh600009` 上海机场等。新浪来源，单次小流量验证；未覆盖权重。
  - `buyback`（2026-12-16 新增）：`limit=2` 成功返回 2 行（最新公告日期 2026-12-16，全市场最新）：`sh600061` 国投资本（完成实施，计划金额 2.000006 亿元、已回购 2673.27 万股/2.000006 亿元，回购起始 2025-04-09）、`sh600731` 湖南海利（完成实施，已回购 1675.994 万股/1.200649617 亿元，回购起始 2025-04-23）。东方财富数据中心，单次小流量验证（全市场列表一次返回全部历史 6061 行，按 code 筛选/最新公告倒序/limit 截断）。
  - `blockTrade`（2026-12-16 新增）：`sh600519`、`limit=2` 成功返回 2 行（交易日期 2026-12-11，成交价 1542 元、折溢率 0%，数量 6800/40200 股，金额 1048.56 万/6198.84 万元，买方为营业部、卖方机构专用）。东方财富数据中心，单次小流量验证；历史共 2740 行，本地按日期倒序/limit 截断。
  - `limitUp`（2026-12-16 新增）：未传 date 时以当前 UTC 日期 2026-12-16 查询；`limit=5` 返回 5 行（如 `sh600376` 首开股份 3 连板、`sz003021` 兆威机电 2 连板）；封板时间 `092501` → `09:25:01`、`131957` → `13:19:57`；盘中数据随交易时段变化。东方财富涨停板池，单次小流量验证。
  - `brokenBoard`（2026-12-16 新增）：未传 date 时以当前 UTC 日期 2026-12-16 查询；`limit=5` 返回 5 行（如 `sh603400` 华之杰 涨速 0.884%、振幅 8.563%、炸板 1 次、涨停统计 2/1；`sh603337` 杰克科技炸板 3 次）；封板时间 `093004` → `09:30:04`。东方财富炸板池，单次小流量验证。
  - `restrictedRelease`（2026-12-16 新增）：`sh600000`、`limit=2` 返回 2 行（2020-09-04、2017-03-20）；2020-09-04 解禁股东 2 家、解禁 12.483 亿股、实际解禁市值 125.7 亿元、占总市值 4.252899%、解禁前收盘 10.07 元、限售股类型“定向增发机构配售股份”、解禁前/后 20 日涨跌幅 -3.8936%/-6.9170%。东方财富数据中心，单次小流量验证；历史共 4 条批次。
  - `ipoReview`（2026-12-16 新增）：`limit=2` 返回 2 行（上会日期 2026-12-18 的深圳市柳鑫实业股份有限公司/柳鑫股份、2026-12-17 的江苏点夺技术股份有限公司/点夺技术；均为深交所创业板、未上会，发行数量 2847.74 万股/2300 万股，拟融资额 5.68591 亿元/9.871 亿元，上市日期 null）。东方财富数据中心，单次小流量验证；全市场列表 5222 行，本地倒序/截断。
  - `lhbAgency`（2026-12-16 新增）：`date=2026-12-15`、`limit=2` 返回 2 行（`sh603991` 领先股份：机构买 3 家/卖 0 家，净买 3.7956 亿元，占成交额 16.2918%，收盘 136 元；`sz301661` 猎奇智能：机构买 4 家/卖 2 家，净买 1.9992 亿元，换手 46.6439%）。东方财富数据中心，单次小流量验证。
  - `lhbActiveSeats`（2026-12-16 新增）：`date=2026-12-15`、`limit=2` 返回 2 行（高盛(中国)证券上海浦东新区世纪大道营业部：买 11 只/卖 9 只，买入 7.8434 亿元，净买 5.5298 亿元；开源证券西安西大街营业部：买 8 只/卖 1 只，净买 4.4000 亿元）。东方财富数据中心，单次小流量验证。
  - `lhbSeats`（2026-12-16 新增）：`sh603991`、`date=2026-12-15`、`limit=10` 返回 10 行（买入侧 5 席 + 卖出侧 5 席）；买入第 1 席“机构专用”买入 2.0627 亿元、占比 8.853830%（源比例 0.0885383009）；卖出第 1 席“沪股通专用”卖出 1.6052 亿元、占比 6.890028%；两侧合计正好 10 个席位。东方财富数据中心，单次小流量验证（买入/卖出各一次 bridge 调用）。
  - `lhbSeatRank`（2026-12-16 新增）：`period=近一月`、`limit=5` 返回 5 行（按 1 日上涨概率 100% 排序，如中信建投证券福州东街营业部：1 日买入 4 次、平均涨幅 12.3940%、上涨概率 100%；华泰证券上海徐汇区龙启路营业部：1 日上涨概率 100%、2 日 100%、3 日 100%；样本量仅 4 次的席位也会进入前列，需结合买入次数判断）。东方财富数据中心，单次小流量验证（源全量 1057 行本地排序/截断）。
  - `researchReport`（2026-12-16 新增）：`code=sh600519`、`limit=2` 返回 2 行（2026-11-19 中邮证券《利润略超预期，盈利筑底企稳》，买入，2026/2027/2028 EPS 66.87/70.66/75.16、PE 21.57/20.42/19.19；2026-11-13 太平洋《三季度业绩增速转正，市场化改革重塑渠道和价格体系》，增持，EPS 67.03/69.45/72.09）。东方财富数据中心，单次小流量验证（贵州茅台源全量 771 篇研报本地排序/截断）。
  - `chinaBondYield`（2026-12-16 新增）：默认最近 30 天、`limit=5` 返回 5 行（2026-12-16 中债国债收益率曲线：3月 1.0603、1年 1.0604、5年 1.2394、10年 1.5018、30年 1.9643；同日商业银行普通债(AAA) 10年 1.7273；中短期票据(AAA) 10年 1.9080、30年 null；2026-12-15 国债 10年 1.5010）。中央结算公司中债收益率曲线，单次小流量验证。
  - `chinaUsYield`（2026-12-16 新增）：默认最近 30 天、`limit=5` 返回 5 行（2026-12-16 中国 2/5/10/30 年收益率 1.0698/1.2394/1.5018/1.9643、10年-2年利差 0.432；当日美国收益率与 GDP 年增率为 null（美债滞后一日）；2026-12-15 美国 2/5/10/30 年 4.67/4.66/4.84/5.24、10年-2年利差 0.17；近 30 天 GDP 年增率均为 null）。东方财富数据中心，单次小流量验证。
  - `lhbStockStats`（2026-12-16 新增）：`period=近一月`、`limit=3` 返回 3 行（九阳股份 sz002242：机构净买 7.5826 亿元、上榜 7 次；冰山冷热 sz000530：机构净买 6.4304 亿元、上榜 22 次；领先股份 sh603991：机构净买 6.4100 亿元、上榜 2 次）。东方财富数据中心，单次小流量验证。
  - `lhbTraderStats`（2026-12-16 新增）：`period=近一月`、`limit=3` 返回 3 行（深股通专用：龙虎榜成交 840.88 亿元、上榜 487 次、买入 445.20 亿元；沪股通专用：成交 707.49 亿元、上榜 701 次；华宝证券上海东大名路营业部：成交 330.87 亿元、上榜 56 次）。东方财富数据中心，单次小流量验证。
  - `announcement`（2026-12-16 新增）：`date=2026-12-15`、`limit=3` 返回 3 行（首次按代码字符串排序时为 bj920023 *ST田野、bj920029 开发科技 2 条；代码排序改为数字部分后，默认取数为 sz000001 及之后的公告）；字段为代码/名称/标题/公告类型/日期/链接。东方财富公告接口，单次小流量验证（全市场当日约 2819 条，本地过滤/排序/截断）。
  - `limitDown`（2026-12-16 新增）：默认当前 UTC 日期（2026-12-16）、`limit=5` 返回 5 行（`sh605255` 天普股份：-10.0019%、封单 152.34 万元、最后封板 15:00:00、开板 4 次；`sh600396` 华电辽能：封单 164.35 万元、开板 22 次；`sz000890` 法尔胜：换手 22.43%、封单 173.79 万元）。东方财富 push2ex 跌停板池，单次小流量验证。
  - `strongPool`（2026-12-16 新增）：默认当前 UTC 日期（2026-12-16）、`limit=3` 返回 3 行（`sz300508` 维宏股份：+20%、量比 9.33、60日新高；`sz300608` 思特奇：+19.98%、量比 5.44；`sz300977` 深圳瑞捷：+11.27%、涨停价 24.48、60日新高）。东方财富 push2ex 强势股池，单次小流量验证。
  - `previousLimitUp`（2026-12-16 新增）：默认当前 UTC 日期（2026-12-16）、`limit=3` 返回 3 行（`sz000559` 万向钱潮：-1.24%、昨日封板 10:25:54、昨日连板 1、涨停统计 2/1；`sz000572` 海马汽车：-5.57%、昨日封板 09:51:12、昨日连板 2；`sz000593` 德龙汇能：+0.44%、昨日封板 10:07:57）。东方财富 push2ex 昨日涨停池，单次小流量验证。
  - `companyProfile`（2026-12-16 新增）：`sh600519` 返回 1 行（贵州茅台酒股份有限公司；注册资金 125008.1601 万元、成立 1999-11-20、上市 2001-08-27、所属行业 酒饮料和精制茶制造业、法人代表 陈华）；26 字段与日期/单位已规范化。巨潮资讯公司资料，单次小流量验证。
  - `businessComposition`（2026-12-16 新增）：`sh600519` 最新报告期（2026-09-30）返回 4 行（按地区：国内 1292.53 亿元/98.69%、国外 16.41 亿元/1.25%；按产品：茅台酒 1129.25 亿元/86.22%、系列酒 179.69 亿元/13.72%）；`limit=3` 时按收入倒序返回 3 行；成本/利润/毛利率源值为 null；单次小流量验证。
  - `etfSpot`（2026-12-16 新增）：`limit=3` 按成交额倒序返回 3 行（`sh511360` 短融ETF海富通：最新价 114.301、涨跌幅 0.003%、成交额 350.62 亿元；`sh511880` 银华日利ETF：101.057、成交额 273.03 亿元；`sh513310` 中韩半导体ETF华泰柏瑞：3.702、+0.598%、成交额 209.84 亿元）。新浪 ETF 列表，单次小流量验证。
  - `convertibleBond`（2026-12-16 新增）：`limit=3` 按成交额倒序返回 3 行（`sh111012` 福新转债：最新价 730.048、-7.138%、成交额 121.15 亿元；`sh111024` 澳弘转债：170.763、+4.308%、成交额 52.59 亿元；`sz123273` 三江转债：332.807、-2.67%、成交额 40.03 亿元）。新浪可转债实时行情，单次小流量验证。
  - `convertibleBondTerms`（2026-12-16 新增）：`limit=3` 保留源顺序返回 3 行（`sh113712` 圣晖转债：转股价 66.46、转股价值 90.0692、转股溢价率 75.77%、评级 AA-；`sh111027` 百龙转债：转股价 19.42、溢价率 48.72%、评级 AA；`sz123291` 佐力转债：转股价 13.13、溢价率 33.28%、发行规模 13.709297 亿元）。东方财富可转债列表，单次小流量验证。
  - `shareCapital`（2026-12-16 新增）：默认 `sh600519` 近 10 年、`limit=3` 返回 3 行（2026-06-30 定期报告、2026-05-28 股份回购、2025-12-31 定期报告；总股本最新 125008.1601 万股；其余股本分项多为 null）。巨潮资讯股本变动，单次小流量验证。
  - `valuation`（2026-12-16 新增）：默认 `sh600519`、市盈率(TTM)、近一年、`limit=3` 返回 3 行（2026-12-16 23.04 倍、2026-12-15 23.2 倍、2026-12-14 23.43 倍）。另验证总市值 2026-12-16 为 18926.49 亿元。百度股市通估值历史，单次小流量验证。
  - `controllerHoldings`（2026-12-16 新增）：`limit=3` 返回 3 行（2026-12-15 宇隆科技 一致行动人；2026-12-14 鑫巨宏 单独控制；2026-12-11 悦龙科技 单独控制）。巨潮资讯实际控制人持股变动，单次小流量验证。
  - `aShareSpot`（2026-12-16 新增）：`limit=3` 返回 3 行（sz300308 中际旭创：最新价 445、涨跌幅 6.414%、买一 445/卖一 445.01、成交额 206.26 亿元；sz300502 新易盛：199.15、+5.37%；sh688256 寒武纪：949.5、-3.702%）。新浪 A 股实时行情，单次小流量验证。
  - `conceptSummary`（2026-12-16 新增）：`limit=3` 返回 3 行（2026-10-09 2026三季报预增 104 只；2026-07-31 MLCC概念 39 只；2026-07-01 玻璃基板 69 只；龙头股均为 null）。同花顺概念题材动态，单次小流量验证。
  - `boardIndex`（2026-12-16 新增）：默认行业板块“半导体”、近 60 天、`limit=3` 返回 3 行（2026-12-15 收盘 13184.495、成交量 28.31 亿股、成交额 1741.94 亿元；2026-12-14 收盘 12959.09；2026-12-11 收盘 13083.442）。同花顺行业板块指数，单次小流量验证。
  - `earningsForecast`（2026-12-16 新增）：默认报告期 2026-09-30、`limit=3` 返回 3 行（钶锐锶 归母净利润预增 47.77%、预测 7300 万元；扣非净利润预增 53.31%；营业收入略增 32.19%）。东方财富业绩预告，单次小流量验证。
  - `disclosureSchedule`（2026-12-16 新增）：默认沪深A股、报告期 2026-09-30、`limit=3` 返回 3 行（sh600000 浦发银行、sh600004 白云机场、sh600007 中国国贸；首次预约 2026-10-31、实际披露 2026-10-31）。东方财富预约披露时间，单次小流量验证。
  - `earningsExpress`（2026-12-16 新增）：默认报告期 2026-09-30、`limit=3` 返回 3 行（sh688235 百济神州：EPS 4.16、营收 349.93 亿元、净利 60.55 亿元、净利同比 431.81%、ROE 17.27%；sh603092 德力佳；sz000028 国药一致）。东方财富业绩快报，单次小流量验证。
  - `earningsReport`（2026-12-16 新增）：默认报告期 2026-09-30、`limit=3` 返回 3 行（bj873845 鑫宇科技：EPS 2.19、总营收 10.24 亿元、净利 2.78 亿元、ROE 34.7%、毛利率 44.28%；bj874766 远征传导；bj874792 八环科技）。东方财富业绩报表，单次小流量验证。
  - `equityPledge`（2026-12-16 新增）：`limit=3` 返回 3 行（2026-12-11：A股质押总比例 2.65%、质押公司 2257 家、质押笔数 14529、质押总股数 2779.00 亿股、质押总市值 2.28 万亿元；2026-12-04；2026-11-27）。东方财富股权质押市场概况，单次小流量验证。
  - `equityPledgeDetail`（2026-12-16 新增）：默认 `sz002008`、`limit=3` 返回 3 行（大族激光大族控股集团：质押 834 万股、占所持 5.71%、占总股本 0.81%、平仓线 36.001 元；另两条）；`sh600519` 无质押记录返回 0 行（验证空结果容错）。东方财富个股质押明细，单次小流量验证。
  - `managementHoldings`（2026-12-16 新增）：默认 `sh600000`、`limit=3` 返回 3 行（浦发银行：崔炳文变动 72900 股、均价 10.01 元、变动后 279600 股；康杰；丁蔚）；`sz002008` 返回明确 INVALID_PARAM（仅沪市）。上交所董监高持股变动，单次小流量验证。
  - `managementHoldingsBse`（2026-12-16 新增）：默认 `bj430489`、`limit=3` 返回 3 行（佳先股份：李兑 2023-07-28 变动 7.151 万股、均价 4.66 元；李平；周星源）；`sh600000` 返回明确 INVALID_PARAM（仅北交所）。北交所董监高持股变动，单次小流量验证。
  - `managementHoldingsThs`（2026-12-16 新增）：默认 `sz002008`、`limit=5` 返回 5 行（宁艳华 2026-07-10 减持 1.38 万股、均价 135 元；杜永刚；陈克胜 等；源共 128 条，文本数量已换算为万股/元）。同花顺高管持股变动，单次小流量验证。
  - `institutionalResearch`（2026-12-16 新增）：默认起始日期 2026-12-01、`limit=3` 返回 3 行（sz001257 盛龙股份：2026-12-16 接待 7 家、最新价 16.81、涨跌幅 -1%；sz002091 江苏国泰；sz002162 悦心健康；源共 727 条）。东方财富机构调研统计，单次小流量验证。
  - `institutionalResearchDetail`（2026-12-16 新增）：默认起始日期 2026-12-01、`limit=3` 返回 3 行（sz002482 广田集团：宝盈基金、淡水泉投资；sz001257 盛龙股份：工银安盛资管；源窗口 4112 条）。东方财富机构调研明细，单次小流量验证。
  - `marginTrading`（2026-12-16 新增）：默认 2026-12-15、`limit=3` 返回 3 行（sh601318 中国平安融资余额 336.93 亿元；sh600030 中信证券；sh600519 贵州茅台；源返回 2000 行）；含 510050（sh510050）等 ETF 代码。上交所融资融券明细，单次小流量验证。
  - `marginSummary`（2026-12-16 新增）：默认区间 2026-12-01 至 2026-12-15、`limit=3` 返回 3 行（2026-12-15 融资余额 1.1545 万亿元、融资融券余额 1.1733 万亿元；2026-12-14；2026-12-11；源区间 11 行）。上交所融资融券汇总，单次小流量验证。
  - `northboundFlow`（2026-12-16 新增）：`limit=3` 返回 3 行（2024-08-16 净买额 -67.7499 亿元、累计 1.76152249 万亿元、持股市值 1910745742832.57 元、沪深300 2879.43；2024-08-15；2024-08-14）；2024-08 之后源日度净买额为 null，已过滤，仅保留净买额非空交易日。东方财富北向资金历史，单次小流量验证。
  - `southboundFlow`（2026-12-16 新增）：`limit=3` 返回 3 行（2026-12-16 净买额 65.0703 亿元、累计 5.56713929 万亿元、领涨股中科闻歌、基准指数列 21956.81；2026-12-15；2026-12-14；源 2774 行）。东方财富南向资金历史，单次小流量验证。
  - `northboundHoldings`（2026-12-16 新增）：默认 `sh600519`、`limit=3` 返回 3 行（2024-08-16 收盘 1431.2 元、北向持股 82354427 股、持股市值 117865655922.4 元、占A股 6.55%、今日增持 39399 股；2024-08-15；2024-08-14；源 1683 行）。东方财富北向持股历史，单次小流量验证。
  - `northboundHoldingsDetail`（2026-12-16 新增）：默认 `sh600519`、区间 2024-08-01 至 2024-08-16、`limit=3` 返回 3 行（2024-08-16 宝生证券有限公司持股 289989 股、持股市值 415032256.8 元、占A股 0.02%、1日市值变化 1535230.59 元；创兴证券；大华继显(香港)；源区间 1080 行）。东方财富北向持股机构明细，单次小流量验证。
  - `etfShares`（2026-12-16 新增）：默认 2026-12-15、`limit=3` 返回 3 行（`sh588000` 科创50 份额 105788668200 份、`sh513180` 恒指科技 90054759500 份、`sh513330` 恒生互联 89763480000 份；源 944 行）。上交所 ETF 份额，单次小流量验证。
  - `indexWeights`（2026-12-16 新增）：默认 000300、`limit=3` 返回 3 行（2026-11-30：`sh600519` 贵州茅台权重 3.912%、`sh601318` 中国平安 2.54%、`sz300308` 中际旭创 2.535%；源 300 行）。中证指数样本权重，单次小流量验证。
  - `newIpo`（2026-12-16 新增）：`limit=3` 返回 3 行（`bj920316` 鑫巨宏 申购日期 2026-12-23、`sz301698` 宇隆科技 2026-12-22、`sh688815` 羲禾科技 2026-12-16 发行价 88.7 元；源 373 行）。巨潮资讯新股发行，单次小流量验证。
  - `southboundStockStats`（2026-12-16 新增）：默认 2026-12-15、`limit=3` 返回 3 行（`hk00700` 腾讯控股持股市值 386266438621.8 港元、`hk00939` 建设银行 353356897083.175 港元、`hk01398` 工商银行 261395271718.24 港元；源 668 行）。南向持股每日个股统计，单次小流量验证。
  - `marketActivity`（2026-12-16 新增）：当前快照返回 1 行（2026-12-16：上涨 1416、涨停 34、真实涨停 31、ST涨停 2、下跌 3699、跌停 37、真实跌停 20、ST跌停 11、平盘 102、停牌 6、活跃度 27.11%；源长表 12 项）。乐咕乐股市场活跃度，单次小流量验证。
  - `highLowStats`（2026-12-16 新增）：默认 all、`limit=3` 返回 3 行（2026-12-16：指数收盘 3622.14、20日新高 346/新低 153、60日新高 57/新低 100、120日新高 29/新低 82；2026-12-15；2026-12-14；源 500 行）。乐咕乐股新高新低统计，单次小流量验证。
  - `marketValuation`（2026-12-16 新增）：`limit=2` 返回 2 行（2026-12-15：TTM中位数 32.6、TTM平均 52.73、LYR中位数 34.99、LYR平均 56.94、指数收盘 3991.33、近10年TTM平均分位 0.63621；2026-11-30 分位为 null；源 264 行）。乐咕乐股市场市盈率，单次小流量验证。
  - `marketPb`（2026-12-16 新增）：`limit=2` 返回 2 行（2026-12-16：市净率中位数 2.3、等权平均 3.37、指数收盘 3608.43、近10年等权平均分位 0.32397；2026-11-30 分位为 null；源 264 行）。乐咕乐股市净率，单次小流量验证。
  - `indexPe`（2026-12-16 新增）：默认沪深300、`limit=2` 返回 2 行（2026-12-16：指数 3995.2、等权静态 PE 37.34、静态 PE 13.44、静态 PE 中位数 21.63、等权滚动 PE 30.64、滚动 PE 12.71、滚动 PE 中位数 18.91；2026-11-30；源 261 行）。乐咕乐股指市盈率，单次小流量验证。
  - `indexPb`（2026-12-16 新增）：默认沪深300、`limit=2` 返回 2 行（2026-12-16：指数 3995.2、市净率 1.34、等权市净率 3.8、市净率中位数 2.28；2026-11-30；源 261 行）。乐咕乐股指市净率，单次小流量验证。
  - `marketDividendYield`（2026-12-16 新增）：默认上证A股、`limit=2` 返回 2 行（2026-12-16 股息率 2.95%、2026-12-15 2.94%；源 5332 行）。乐咕乐股 A 股股息率，单次小流量验证。
  - `institutionRatings`（2026-12-16 新增）：默认 `sh600519`、`limit=3` 返回 3 行（2026-12-12 国泰海通证券 买入、目标价 null；2026-12-08 兴业证券 买入；2026-12-08 中金公司 买入、目标价 1645.38 元；源 1223 行）。东方财富机构评级明细，单次小流量验证。
  - `profitForecast`（2026-12-16 新增）：默认 `sh600519`、`limit=3` 返回 3 行（2028：机构 42、EPS 均值 74.84、区间 69.14–85.21、行业均值 8.67 元；2027；2026）。同花顺盈利预测，单次小流量验证。
  - `profitForecastNet`（2026-12-16 新增）：默认 `sh600519`、`limit=3` 返回 3 行（2028：机构 42、净利润均值 935.68、区间 864.31–1065.22、行业均值 105.94 亿元；2027；2026）。同花顺净利润预测，单次小流量验证。
  - `esgRating`（2026-12-16 新增）：默认 `market=CN`、`limit=3` 返回 3 行（2026-12-15：sh600000 AA/E6.3/S6.1/G5.5、sh600009 B/E8.3/S4.8/G2.4、sh600010 CCC/E2.3/S1.4/G2.3）。新浪财经 MSCI ESG 评级，单次小流量验证（源 5383 行；曾验证 ALL 下 HK 行 00001.HK AA）。
  - `fundHoldings`（2026-12-16 新增）：默认 `date=2026-09-30`、`limit=3` 返回 3 行（sz300308 中际旭创 2429 家/211,549,985 股/171,025,469,873.4 元/减仓；sz300502 新易盛；sz300750 宁德时代；源 3863 行）。东方财富基金持仓统计，单次小流量验证。
  - `fundHoldingsDetail`（2026-12-16 新增，第 80 个能力；在 push2 冷却期间验证非 push2 可继续）：默认基金 `008286`、`date=2026-09-30`、`limit=3` 返回 3 行（sh603259 药明康德 176.45 万股/2.95 亿元、sz300502 新易盛、sh601138 工业富联；源 7 行）。东方财富基金持仓明细，单次小流量验证。
  - `buffettIndex`（2026-12-17 新增，第 81 个能力；非东财）：默认 `limit=2` 返回 2 行（2026-12-16：收盘价 3995.2、总市值 1,151,230.9 亿元、GDP 1,401,879.0 亿元；2026-12-15；源 5269 行）。乐咕乐股巴菲特指标，单次小流量验证；本轮未调用任何东财接口。
  - `equityBondSpread`（2026-12-17 新增，第 82 个能力；非东财）：默认 `limit=2` 返回 2 行（2026-12-16：沪深300指数 3995.2、股债利差 0.06366、均线 0.061726；2026-12-15；源 5266 行）。乐咕乐股股债利差，单次小流量验证；本轮未调用任何东财接口。
- 端到端验证（临时数据目录，未写正式 `data/`）：`aggregate quote` 加载 synthetic + AKShare，共归档 10 条（5 条 synthetic + 5 条 AKShare），检测到 5 个 synthetic 与 AKShare 值冲突（预期，样例与真实数据不同），临时归档 `check` 通过。AKShare 记录带 `authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`、`schema_version=2`。
- 正式 `data/` 已执行合规聚合：2026-12-16 首次聚合新增 338 条（synthetic 23 + AKShare 315），随后二十八次 `macro` 聚合分别新增 75、123、171、231、291、306、342、120、50、180、168、65、75、96、204、12、60、96、36、12、132、24、24、168、24、375、12、24 条（最新一次仅 `--source norges`）；此前归档总数 **3887** 条（9 文件；53 legacy + 3834 v2）；AKShare 记录覆盖 quote/kline/finance/sector/news/lhb/macro；`hot` 与 `fundFlow` 因东方财富限流 AKShare 取数失败，仅写入 synthetic 记录；`check` exit 0。
- 2026-12-16 `macro` 指标扩展后正式聚合：`node tools/academic_data_ops.js aggregate macro --source akshare --json` 成功，**新增 300 条**（25 个指标 × 12 期），写入 `data/macro/2026-12-16.jsonl`，batch `batch-20261216T041029278Z-df4f2a4f`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4187** 条（10 文件；53 legacy + 4134 v2），AKShare 累计 **951** 条；`check` 通过（0 error）。
- 2026-12-16 `tradeCalendar` 正式聚合：`node tools/academic_data_ops.js aggregate tradeCalendar --source akshare --json` 成功，**新增 31 条**（2026-12 全月，23 个交易日），写入 `data/tradeCalendar/2026-12-16.jsonl`，batch `batch-20261216T041803521Z-0fe304e8`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4218** 条（11 文件；53 legacy + 4165 v2），AKShare 累计 **982** 条；`check` 通过（0 error，当时 10 个能力契约检查全部通过）。
- 2026-12-16 `finance` 指标扩展后正式聚合：`node tools/academic_data_ops.js aggregate finance --source akshare --json` 成功，**新增 108 条**（27 个非空指标 × 4 个报告期；商誉为空），写入 `data/finance/2026-12-16.jsonl`，batch `batch-20261216T042440616Z-29b168c5`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4326** 条（12 文件；53 legacy + 4273 v2），AKShare 累计 **1090** 条；`check` 通过（0 error）。
- 2026-12-16 `technical` 正式聚合：`node tools/academic_data_ops.js aggregate technical --source akshare --json` 成功，**新增 5 条**（`sh600519` 最近 5 个交易日：2026-12-09、12-10、12-11、12-14、12-15），写入 `data/technical/2026-12-16.jsonl`，batch `batch-20261216T043007244Z-0386fcbb`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4331** 条（13 文件；53 legacy + 4278 v2），AKShare 累计 **1095** 条；`check` 通过（0 error，当时 11 个能力契约检查全部通过）。
- 2026-12-16 `shareholderCount` 正式聚合：`node tools/academic_data_ops.js aggregate shareholderCount --source akshare --json` 成功，**新增 8 条**（`sh600519` 2024-12-31 至 2026-09-30 共 8 期，按报告期倒序），写入 `data/shareholderCount/2026-12-16.jsonl`，batch `batch-20261216T043614690Z-86420f09`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4339** 条（14 文件；53 legacy + 4286 v2），AKShare 累计 **1103** 条；`check` 通过（0 error，当时 12 个能力契约检查全部通过）。
- 2026-12-16 `topShareholders` 正式聚合：`node tools/academic_data_ops.js aggregate topShareholders --source akshare --json` 成功，**新增 20 条**（报告期 2026-09-30；十大股东 10 + 十大流通股东 10），写入 `data/topShareholders/2026-12-16.jsonl`，batch `batch-20261216T044223237Z-03c9280f`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4359** 条（15 文件；53 legacy + 4306 v2），AKShare 累计 **1123** 条；`check` 通过（0 error，当时 13 个能力契约检查全部通过）。
- 2026-12-16 `dividend` 正式聚合：`node tools/academic_data_ops.js aggregate dividend --source akshare --json` 成功，**新增 8 条**（`sh600519` 最近 8 个报告期：2026-09-30、2026-06-30、2025-12-31、2025-09-30、2024-12-31、2024-09-30、2023-12-31、2022-12-31），写入 `data/dividend/2026-12-16.jsonl`，batch `batch-20261216T044859129Z-1fc70cd9`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4367** 条（16 文件；53 legacy + 4314 v2），AKShare 累计 **1131** 条；`check` 通过（0 error，当时 14 个能力契约检查全部通过）。
- 2026-12-16 `suspension` 正式聚合：`node tools/academic_data_ops.js aggregate suspension --source akshare --json` 成功，**新增 6 条**（查询日期 2026-12-16；`sh600180`、`sh603183`、`sh603213`、`sh603359`、`sh688311`、`sz301611`），写入 `data/suspension/2026-12-16.jsonl`，batch `batch-20261216T045347427Z-5d738851`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。当时归档总数 **4373** 条（17 文件；53 legacy + 4320 v2），AKShare 累计 **1137** 条；`check` 通过（0 error，当时 15 个能力契约检查全部通过）。
- 2026-12-16 `macro` 指标再次扩展后聚合：`node tools/academic_data_ops.js aggregate macro --source akshare --json` 成功，**新增 552 条**（46 个指标 × 12 期；含新增 LPR/财政/税收/固投/社零/工业增加值 21 个指标），写入 `data/macro/2026-12-16.jsonl`，batch `batch-20261216T050018924Z-40648b11`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **4925** 条（17 文件；53 legacy + 4872 v2），AKShare 累计 **1689** 条；`check` 通过（0 error，当时 15 个能力契约检查全部通过）。
- 2026-12-16 `indexConstituent` 正式聚合：`node tools/academic_data_ops.js aggregate indexConstituent --source akshare --json` 成功，**新增 300 条**（沪深 300 全部成分股，去重 300 个 code），写入 `data/indexConstituent/2026-12-16.jsonl`，batch `batch-20261216T050540657Z-d7402be5`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5225** 条（18 文件；53 legacy + 5172 v2），AKShare 累计 **1989** 条；`check` 通过（0 error，当时 16 个能力契约检查全部通过）。
- 2026-12-16 `buyback` 正式聚合：`node tools/academic_data_ops.js aggregate buyback --source akshare --json` 成功，**新增 10 条**（最新公告日期均为 2026-12-16，按 limit=10 截断；含 sh600061、sh600731、sh600887 等），写入 `data/buyback/2026-12-16.jsonl`，batch `batch-20261216T051116120Z-1e25f32d`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5235** 条（19 文件；53 legacy + 5182 v2），AKShare 累计 **1999** 条；`check` 通过（0 error，当时 17 个能力契约检查全部通过）。
- 2026-12-16 `blockTrade` 正式聚合：`node tools/academic_data_ops.js aggregate blockTrade --source akshare --json` 成功，**新增 20 条**（`sh600519` 最近 20 笔大宗交易，日期 2026-08-03 至 2026-12-11），写入 `data/blockTrade/2026-12-16.jsonl`，batch `batch-20261216T051803521Z-b185f32c`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5255** 条（20 文件；53 legacy + 5202 v2），AKShare 累计 **2019** 条；`check` 通过（0 error，当时 18 个能力契约检查全部通过）。
- 2026-12-16 `limitUp` 正式聚合：`node tools/academic_data_ops.js aggregate limitUp --source akshare --json` 成功，**新增 33 条**（2026-12-16 盘中涨停池快照，33 个去重代码；`sh600376` 首开股份至 `sz301391` 卡莱特），写入 `data/limitUp/2026-12-16.jsonl`，batch `batch-20261216T052349730Z-78dd1259`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5288** 条（21 文件；53 legacy + 5235 v2），AKShare 累计 **2052** 条；`check` 通过（0 error，当时 19 个能力契约检查全部通过）。
- 2026-12-16 `brokenBoard` 正式聚合：`node tools/academic_data_ops.js aggregate brokenBoard --source akshare --json` 成功，**新增 18 条**（2026-12-16 盘中炸板池快照，18 个去重代码；`sh603400` 华之杰至 `sz002979` 雷赛智能），写入 `data/brokenBoard/2026-12-16.jsonl`，batch `batch-20261216T052851400Z-cc89cd7f`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5306** 条（22 文件；53 legacy + 5253 v2），AKShare 累计 **2070** 条；`check` 通过（0 error，当时 20 个能力契约检查全部通过）。
- 2026-12-16 `restrictedRelease` 正式聚合：`node tools/academic_data_ops.js aggregate restrictedRelease --source akshare --json` 成功，**新增 4 条**（`sh600000` 2020-09-04、2017-03-20、2015-10-14、2010-09-29 四批解禁），写入 `data/restrictedRelease/2026-12-16.jsonl`，batch `batch-20261216T053415053Z-2dd7caf5`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5310** 条（23 文件；53 legacy + 5257 v2），AKShare 累计 **2074** 条；`check` 通过（0 error，当时 21 个能力契约检查全部通过）。
- 2026-12-16 `ipoReview` 正式聚合：`node tools/academic_data_ops.js aggregate ipoReview --source akshare --json` 成功，**新增 20 条**（2026-09-16 至 2026-12-18 上会日期倒序；含柳鑫股份、点夺技术、浙江胜华波、博迈医疗等），写入 `data/ipoReview/2026-12-16.jsonl`，batch `batch-20261216T053949259Z-a42569a0`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5330** 条（24 文件；53 legacy + 5277 v2），AKShare 累计 **2094** 条；`check` 通过（0 error，当时 22 个能力契约检查全部通过）。
- 2026-12-16 `lhbAgency` 正式聚合：`node tools/academic_data_ops.js aggregate lhbAgency --source akshare --json` 成功，**新增 100 条**（默认最近 7 天，实际返回日期 2026-12-11 至 2026-12-15，71 个去重代码；limit=100 截断），写入 `data/lhbAgency/2026-12-16.jsonl`，batch `batch-20261216T054522885Z-3a634979`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5430** 条（25 文件；53 legacy + 5377 v2），AKShare 累计 **2194** 条；`check` 通过（0 error，当时 23 个能力契约检查全部通过）。
- 2026-12-16 `lhbActiveSeats` 正式聚合：`node tools/academic_data_ops.js aggregate lhbActiveSeats --source akshare --json` 成功，**新增 100 条**（默认最近 7 天，实际返回日期 2026-12-15，100 个去重营业部；limit=100 截断），写入 `data/lhbActiveSeats/2026-12-16.jsonl`，batch `batch-20261216T055020795Z-5fde2b50`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5530** 条（26 文件；53 legacy + 5477 v2），AKShare 累计 **2294** 条；`check` 通过（0 error，当时 24 个能力契约检查全部通过）。
- 2026-12-16 `lhbSeats` 正式聚合：`node tools/academic_data_ops.js aggregate lhbSeats --source akshare --json` 成功，**新增 10 条**（`sh603991` 2026-12-15 买入 5 席 + 卖出 5 席），写入 `data/lhbSeats/2026-12-16.jsonl`，batch `batch-20261216T055619931Z-f10574ee`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5540** 条（27 文件；53 legacy + 5487 v2），AKShare 累计 **2304** 条；`check` 通过（0 error，当时 25 个能力契约检查全部通过）。
- 2026-12-16 `lhbSeatRank` 正式聚合：`node tools/academic_data_ops.js aggregate lhbSeatRank --source akshare --json` 成功，**新增 20 条**（`period=近一月`、按 1 日上涨概率倒序的前 20 个营业部），写入 `data/lhbSeatRank/2026-12-16.jsonl`，batch `batch-20261216T060215231Z-488d5093`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5560** 条（28 文件；53 legacy + 5507 v2），AKShare 累计 **2324** 条；`check` 通过（0 error，当时 26 个能力契约检查全部通过）。
- 2026-12-16 `researchReport` 正式聚合：`node tools/academic_data_ops.js aggregate researchReport --source akshare --json` 成功，**新增 20 条**（`sh600519` 按日期倒序的最近 20 篇研报，2026-08-17 至 2026-11-19），写入 `data/researchReport/2026-12-16.jsonl`，batch `batch-20261216T103148285Z-37f7ae45`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5580** 条（29 文件；53 legacy + 5527 v2），AKShare 累计 **2344** 条；`check` 通过（0 error，当时 27 个能力契约检查全部通过）。
- 2026-12-16 `chinaBondYield` 正式聚合：`node tools/academic_data_ops.js aggregate chinaBondYield --source akshare --json` 成功，**新增 66 条**（默认最近 30 天：3 条曲线 × 22 个交易日，2026-11-17 至 2026-12-16），写入 `data/chinaBondYield/2026-12-16.jsonl`，batch `batch-20261216T104110533Z-b7c49620`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5646** 条（30 文件；53 legacy + 5593 v2），AKShare 累计 **2410** 条；`check` 通过（0 error，当时 28 个能力契约检查全部通过）。
- 2026-12-16 `chinaUsYield` 正式聚合：`node tools/academic_data_ops.js aggregate chinaUsYield --source akshare --json` 成功，**新增 22 条**（默认最近 30 天，2026-11-17 至 2026-12-16 共 22 个交易日；含中国/美国国债收益率与 10年-2年利差，GDP 年增率当前为 null），写入 `data/chinaUsYield/2026-12-16.jsonl`，batch `batch-20261216T104614689Z-e33f2d64`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5668** 条（31 文件；53 legacy + 5615 v2），AKShare 累计 **2432** 条；`check` 通过（0 error，当时 29 个能力契约检查全部通过）。
- 2026-12-16 `lhbStockStats` 正式聚合：`node tools/academic_data_ops.js aggregate lhbStockStats --source akshare --json` 成功，**新增 20 条**（`period=近一月`、按机构净买额倒序的前 20 只个股），写入 `data/lhbStockStats/2026-12-16.jsonl`，batch `batch-20261216T105108866Z-a1c84b38`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5688** 条（32 文件；53 legacy + 5635 v2），AKShare 累计 **2452** 条；`check` 通过（0 error，当时 30 个能力契约检查全部通过）。
- 2026-12-16 `lhbTraderStats` 正式聚合：`node tools/academic_data_ops.js aggregate lhbTraderStats --source akshare --json` 成功，**新增 20 条**（`period=近一月`、按龙虎榜成交金额倒序的前 20 个营业部），写入 `data/lhbTraderStats/2026-12-16.jsonl`，batch `batch-20261216T105555865Z-4554d12e`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5708** 条（33 文件；53 legacy + 5655 v2），AKShare 累计 **2472** 条；`check` 通过（0 error，当时 31 个能力契约检查全部通过）。
- 2026-12-16 `announcement` 正式聚合：`node tools/academic_data_ops.js aggregate announcement --source akshare --json` 成功，第一次按日期倒序+代码字符串升序写入 50 条（bj 代码占满前 50，batch `batch-20261216T110133764Z-499e8dad`）；随后将同日期排序修正为按代码数字部分升序（bj 最后）并重新聚合同日 50 条（batch `batch-20261216T110225179Z-ad7bbcb2`，最新 50 条为 sz000xxx 等），两次共 **100 条**写入 `data/announcement/2026-12-16.jsonl`（100 个不同 key；params 均为 `{limit:50}`）；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5808** 条（34 文件；53 legacy + 5755 v2），AKShare 累计 **2572** 条；`check` 通过（0 error，当时 32 个能力契约检查全部通过）。
- 2026-12-16 `limitDown` 正式聚合：`node tools/academic_data_ops.js aggregate limitDown --source akshare --json` 成功，**新增 25 条**（2026-12-16 当日跌停板池 25 只个股），写入 `data/limitDown/2026-12-16.jsonl`，batch `batch-20261216T110850101Z-3ce952d6`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5833** 条（35 文件；53 legacy + 5780 v2），AKShare 累计 **2597** 条；`check` 通过（0 error，当时 33 个能力契约检查全部通过）。
- 2026-12-16 `strongPool` 正式聚合：`node tools/academic_data_ops.js aggregate strongPool --source akshare --json` 成功，**新增 97 条**（2026-12-16 当日强势股池 97 只个股），写入 `data/strongPool/2026-12-16.jsonl`，batch `batch-20261216T111357940Z-5a731427`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5930** 条（36 文件；53 legacy + 5877 v2），AKShare 累计 **2694** 条；`check` 通过（0 error，当时 34 个能力契约检查全部通过）。
- 2026-12-16 `previousLimitUp` 正式聚合：`node tools/academic_data_ops.js aggregate previousLimitUp --source akshare --json` 成功，**新增 40 条**（2026-12-16 昨日涨停池 40 只个股），写入 `data/previousLimitUp/2026-12-16.jsonl`，batch `batch-20261216T111919314Z-f00dde4a`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5970** 条（37 文件；53 legacy + 5917 v2），AKShare 累计 **2734** 条；`check` 通过（0 error，当时 35 个能力契约检查全部通过）。
- 2026-12-16 `companyProfile` 正式聚合：`node tools/academic_data_ops.js aggregate companyProfile --source akshare --json` 成功，**新增 1 条**（`sh600519` 贵州茅台公司简况），写入 `data/companyProfile/2026-12-16.jsonl`，batch `batch-20261216T112501522Z-c04e5d6a`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5971** 条（38 文件；53 legacy + 5918 v2），AKShare 累计 **2735** 条；`check` 通过（0 error，当时 36 个能力契约检查全部通过）。
- 2026-12-16 `businessComposition` 正式聚合：`node tools/academic_data_ops.js aggregate businessComposition --source akshare --json` 成功，**新增 4 条**（`sh600519` 2026-09-30 最新报告期主营构成：按地区 国内/国外、按产品 茅台酒/系列酒），写入 `data/businessComposition/2026-12-16.jsonl`，batch `batch-20261216T113106163Z-da1baab0`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **5975** 条（39 文件；53 legacy + 5922 v2），AKShare 累计 **2739** 条；`check` 通过（0 error，当时 37 个能力契约检查全部通过）。
- 2026-12-16 `etfSpot` 正式聚合：`node tools/academic_data_ops.js aggregate etfSpot --source akshare --json` 成功，**新增 50 条**（按成交额倒序前 50 只 ETF 行情；首条 `sh511360` 短融ETF海富通、末条 `sz159949` 创业板50ETF华安），写入 `data/etfSpot/2026-12-16.jsonl`，batch `batch-20261216T113746265Z-ae47e9b9`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6025** 条（40 文件；53 legacy + 5972 v2），AKShare 累计 **2789** 条；`check` 通过（0 error，当时 38 个能力契约检查全部通过）。
- 2026-12-16 `convertibleBond` 正式聚合：`node tools/academic_data_ops.js aggregate convertibleBond --source akshare --json` 成功，**新增 50 条**（按成交额倒序前 50 只可转债行情；首条 `sh111012` 福新转债、末条 `sz123245` 集智转债），写入 `data/convertibleBond/2026-12-16.jsonl`，batch `batch-20261216T114405011Z-fd03ed15`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6075** 条（41 文件；53 legacy + 6022 v2），AKShare 累计 **2839** 条；`check` 通过（0 error，当时 39 个能力契约检查全部通过）。
- 2026-12-16 `convertibleBondTerms` 正式聚合：`node tools/academic_data_ops.js aggregate convertibleBondTerms --source akshare --json` 成功，**新增 50 条**（源顺序前 50 只可转债条款与估值；首条 `sh113712` 圣晖转债、末条 `sh118069` 爱科转债），写入 `data/convertibleBondTerms/2026-12-16.jsonl`，batch `batch-20261216T115017265Z-30ef8a25`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6125** 条（42 文件；53 legacy + 6072 v2），AKShare 累计 **2889** 条；`check` 通过（0 error，当时 40 个能力契约检查全部通过）。
- 2026-12-16 `shareCapital` 正式聚合：`node tools/academic_data_ops.js aggregate shareCapital --source akshare --json` 成功，**新增 20 条**（`sh600519` 近 10 年股本变动；2026-06-30 至 2018-06-30），写入 `data/shareCapital/2026-12-16.jsonl`，batch `batch-20261216T115701089Z-a44ffd4b`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6145** 条（43 文件；53 legacy + 6092 v2），AKShare 累计 **2909** 条；`check` 通过（0 error，当时 41 个能力契约检查全部通过）。
- 2026-12-16 `valuation` 正式聚合：`node tools/academic_data_ops.js aggregate valuation --source akshare --json` 成功，**新增 30 条**（`sh600519` 市盈率(TTM) 近一年最近 30 个交易日，2026-12-16 至 2026-11-17），写入 `data/valuation/2026-12-16.jsonl`，batch `batch-20261216T120329265Z-a12615aa`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6175** 条（44 文件；53 legacy + 6122 v2），AKShare 累计 **2939** 条；`check` 通过（0 error，当时 42 个能力契约检查全部通过）。
- 2026-12-16 `controllerHoldings` 正式聚合（两批）：首次 `aggregate controllerHoldings --source akshare` 新增 50 条（batch `batch-20261216T121252981Z-3e4b0aca`）；发现源控制类型为空时被写为“全部”，修正 Provider 为保持 null 后重跑，再新增 50 条（batch `batch-20261216T121335398Z-7c6bb820`），写入 `data/controllerHoldings/2026-12-16.jsonl`（`total_records=100`）。记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6275** 条（45 文件；53 legacy + 6222 v2），AKShare 累计 **3039** 条；`check` 通过（0 error，当时 43 个能力契约检查全部通过；append-only 重复快照 WARN 增加至 2583 条，属快照语义）。
- 2026-12-16 `aShareSpot` 正式聚合：`node tools/academic_data_ops.js aggregate aShareSpot --source akshare --json` 成功，**新增 50 条**（按成交额倒序前 50 只 A 股；首条 `sz300308` 中际旭创、末条 `sh600183` 生益科技），写入 `data/aShareSpot/2026-12-16.jsonl`，batch `batch-20261216T122031483Z-c41e8e1b`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6325** 条（46 文件；53 legacy + 6272 v2），AKShare 累计 **3089** 条；`check` 通过（0 error，当时 44 个能力契约检查全部通过）。
- 2026-12-16 `conceptSummary` 正式聚合：`node tools/academic_data_ops.js aggregate conceptSummary --source akshare --json` 成功，**新增 50 条**（源 50 条概念题材动态，2026-10-09 至 2023-11-14），写入 `data/conceptSummary/2026-12-16.jsonl`，batch `batch-20261216T122616456Z-097239b2`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6375** 条（47 文件；53 legacy + 6322 v2），AKShare 累计 **3139** 条；`check` 通过（0 error，当时 45 个能力契约检查全部通过）。
- 2026-12-16 `boardIndex` 正式聚合：`node tools/academic_data_ops.js aggregate boardIndex --source akshare --json` 成功，**新增 30 条**（行业板块“半导体”近 60 天最近 30 个交易日，2026-12-15 至 2026-11-04），写入 `data/boardIndex/2026-12-16.jsonl`，batch `batch-20261216T123158544Z-1e021ea9`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6405** 条（48 文件；53 legacy + 6352 v2），AKShare 累计 **3169** 条；`check` 通过（0 error，当时 46 个能力契约检查全部通过）。
- 2026-12-16 `earningsForecast` 正式聚合：`node tools/academic_data_ops.js aggregate earningsForecast --source akshare --json` 成功，**新增 50 条**（报告期 2026-09-30，按公告日期倒序；首条 `sh688827` 钶锐锶 归母净利润、末条 `sh688758` 赛分科技 营业收入），写入 `data/earningsForecast/2026-12-16.jsonl`，batch `batch-20261216T123745826Z-65b5bc8c`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6455** 条（49 文件；53 legacy + 6402 v2），AKShare 累计 **3219** 条；`check` 通过（0 error，当时 47 个能力契约检查全部通过）。
- 2026-12-16 `disclosureSchedule` 正式聚合：`node tools/academic_data_ops.js aggregate disclosureSchedule --source akshare --json` 成功，**新增 50 条**（沪深A股、报告期 2026-09-30，按首次预约时间倒序；首条 `sh600000` 浦发银行、末条 `sh600172` 黄河旋风），写入 `data/disclosureSchedule/2026-12-16.jsonl`，batch `batch-20261216T124324000Z-3f30edd6`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6505** 条（50 文件；53 legacy + 6452 v2），AKShare 累计 **3269** 条；`check` 通过（0 error，当时 48 个能力契约检查全部通过）。
- 2026-12-16 `earningsExpress` 正式聚合：`node tools/academic_data_ops.js aggregate earningsExpress --source akshare --json` 成功，**新增 12 条**（报告期 2026-09-30 源仅 12 行；首条 `sh688235` 百济神州、末条 `sh600882` 妙可蓝多），写入 `data/earningsExpress/2026-12-16.jsonl`，batch `batch-20261216T124844705Z-ec9a327e`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6517** 条（51 文件；53 legacy + 6464 v2），AKShare 累计 **3281** 条；`check` 通过（0 error，当时 49 个能力契约检查全部通过）。
- 2026-12-16 `earningsReport` 正式聚合：`node tools/academic_data_ops.js aggregate earningsReport --source akshare --json` 成功，**新增 50 条**（报告期 2026-09-30，按最新公告日期倒序；首条 `bj873845` 鑫宇科技、末条 `bj872726` 中机试验），写入 `data/earningsReport/2026-12-16.jsonl`，batch `batch-20261216T125433009Z-9b63a618`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6567** 条（52 文件；53 legacy + 6514 v2），AKShare 累计 **3331** 条；`check` 通过（0 error，当时 50 个能力契约检查全部通过）。
- 2026-12-16 `equityPledge` 正式聚合：`node tools/academic_data_ops.js aggregate equityPledge --source akshare --json` 成功，**新增 30 条**（股权质押市场概况，2026-12-11 至 2026-05-22），写入 `data/equityPledge/2026-12-16.jsonl`，batch `batch-20261216T130351261Z-ab8c5964`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6597** 条（53 文件；53 legacy + 6544 v2），AKShare 累计 **3361** 条；`check` 通过（0 error，当时 51 个能力契约检查全部通过）。
- 2026-12-16 `equityPledgeDetail` 正式聚合：`node tools/academic_data_ops.js aggregate equityPledgeDetail --source akshare --json` 成功，**新增 30 条**（默认 `sz002008` 大族激光，按公告日期倒序；最新 8340000 股），写入 `data/equityPledgeDetail/2026-12-16.jsonl`，batch `batch-20261216T131054623Z-aca24dc5`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6627** 条（54 文件；53 legacy + 6574 v2），AKShare 累计 **3391** 条；`check` 通过（0 error，当时 52 个能力契约检查全部通过）。
- 2026-12-16 `managementHoldings` 正式聚合：`node tools/academic_data_ops.js aggregate managementHoldings --source akshare --json` 成功，**新增 33 条**（默认 `sh600000` 浦发银行，按变动日期倒序；最新 2026-11-03 崔炳文变动 72900 股），写入 `data/managementHoldings/2026-12-16.jsonl`，batch `batch-20261216T132525495Z-c89cff4d`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6660** 条（55 文件；53 legacy + 6607 v2），AKShare 累计 **3424** 条；`check` 通过（0 error，当时 53 个能力契约检查全部通过）。
- 2026-12-16 `managementHoldingsBse` 正式聚合：`node tools/academic_data_ops.js aggregate managementHoldingsBse --source akshare --json` 成功，**新增 8 条**（默认 `bj430489` 佳先股份，按变动日期倒序；最新 2023-07-28 李兑变动 7.151 万股），写入 `data/managementHoldingsBse/2026-12-16.jsonl`，batch `batch-20261216T133052326Z-2cb7fca7`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6668** 条（56 文件；53 legacy + 6615 v2），AKShare 累计 **3432** 条；`check` 通过（0 error，当时 54 个能力契约检查全部通过）。
- 2026-12-16 `managementHoldingsThs` 正式聚合：`node tools/academic_data_ops.js aggregate managementHoldingsThs --source akshare --json` 成功，**新增 50 条**（默认 `sz002008` 大族激光，按变动日期倒序；最新 2026-07-10 宁艳华减持 1.38 万股、均价 135 元；源共 128 条），写入 `data/managementHoldingsThs/2026-12-16.jsonl`，batch `batch-20261216T133607962Z-155be527`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6718** 条（57 文件；53 legacy + 6665 v2），AKShare 累计 **3482** 条；`check` 通过（0 error，当时 55 个能力契约检查全部通过）。
- 2026-12-16 `institutionalResearch` 正式聚合：`node tools/academic_data_ops.js aggregate institutionalResearch --source akshare --json` 成功，**新增 50 条**（起始日期 2026-12-01，按接待日期倒序；首条 `sz001257` 盛龙股份、末条 `sz002212` 天融信；源该窗口 727 条），写入 `data/institutionalResearch/2026-12-16.jsonl`，batch `batch-20261216T134114400Z-d854f1a9`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6768** 条（58 文件；53 legacy + 6715 v2），AKShare 累计 **3532** 条；`check` 通过（0 error，当时 56 个能力契约检查全部通过）。
- 2026-12-16 `institutionalResearchDetail` 正式聚合：`node tools/academic_data_ops.js aggregate institutionalResearchDetail --source akshare --json` 成功，**新增 50 条**（起始日期 2026-12-01，按调研日期倒序；首条 `sz002482` 广田集团-宝盈基金、末条 `sz300845` 捷安高科-国新证券；源窗口 4112 条），写入 `data/institutionalResearchDetail/2026-12-16.jsonl`，batch `batch-20261216T134649269Z-d222c8f8`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6818** 条（59 文件；53 legacy + 6765 v2），AKShare 累计 **3582** 条；`check` 通过（0 error，当时 57 个能力契约检查全部通过）。
- 2026-12-16 `marginTrading` 正式聚合：`node tools/academic_data_ops.js aggregate marginTrading --source akshare --json` 成功，**新增 50 条**（2026-12-15，按融资余额倒序；首条 `sh601318` 中国平安融资余额 336.93 亿元、末条 `sh600999` 招商证券；源 2000 行），写入 `data/marginTrading/2026-12-16.jsonl`，batch `batch-20261216T135145006Z-135c86bd`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6868** 条（60 文件；53 legacy + 6815 v2），AKShare 累计 **3632** 条；`check` 通过（0 error，当时 58 个能力契约检查全部通过）。
- 2026-12-16 `marginSummary` 正式聚合：`node tools/academic_data_ops.js aggregate marginSummary --source akshare --json` 成功，**新增 11 条**（2026-12-01 至 2026-12-15 区间全部 11 个交易日；首条 2026-12-15、末条 2026-12-01），写入 `data/marginSummary/2026-12-16.jsonl`，batch `batch-20261216T135515569Z-b60cfec5`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6879** 条（61 文件；53 legacy + 6826 v2），AKShare 累计 **3643** 条；`check` 通过（0 error，当时 59 个能力契约检查全部通过）。
- 2026-12-16 `northboundFlow` 正式聚合：`node tools/academic_data_ops.js aggregate northboundFlow --source akshare --json` 成功，**新增 50 条**（按交易日倒序；首条 2024-08-16、末条 2024-06-06；源 2812 行，过滤掉净买额为 null 的近期行），写入 `data/northboundFlow/2026-12-16.jsonl`，batch `batch-20261216T140045702Z-93484ef7`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6929** 条（62 文件；53 legacy + 6876 v2），AKShare 累计 **3693** 条；`check` 通过（0 error，当时 60 个能力契约检查全部通过）。
- 2026-12-16 `southboundFlow` 正式聚合：`node tools/academic_data_ops.js aggregate southboundFlow --source akshare --json` 成功，**新增 50 条**（按交易日倒序；首条 2026-12-16 净买额 65.0703 亿元、末条 2026-09-30；源 2774 行），写入 `data/southboundFlow/2026-12-16.jsonl`，batch `batch-20261216T140455877Z-86a0dbfa`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **6979** 条（63 文件；53 legacy + 6926 v2），AKShare 累计 **3743** 条；`check` 通过（0 error，当时 61 个能力契约检查全部通过）。
- 2026-12-16 `northboundHoldings` 正式聚合：`node tools/academic_data_ops.js aggregate northboundHoldings --source akshare --json` 成功，**新增 50 条**（默认 `sh600519`，按持股日期倒序；首条 2024-08-16、末条 2024-06-06；源 1683 行），写入 `data/northboundHoldings/2026-12-16.jsonl`，batch `batch-20261216T140857495Z-0288e98b`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7029** 条（64 文件；53 legacy + 6976 v2），AKShare 累计 **3793** 条；`check` 通过（0 error，当时 62 个能力契约检查全部通过）。
- 2026-12-16 `northboundHoldingsDetail` 正式聚合：`node tools/academic_data_ops.js aggregate northboundHoldingsDetail --source akshare --json` 成功，**新增 50 条**（默认 `sh600519`、区间 20240801–20240816、按持股日期倒序；首条 2024-08-16 宝生证券有限公司、末条 2024-08-16 摩根士丹利香港证券有限公司；源区间 1080 行），写入 `data/northboundHoldingsDetail/2026-12-16.jsonl`，batch `batch-20261216T141246962Z-5860d5c3`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7079** 条（65 文件；53 legacy + 7026 v2），AKShare 累计 **3843** 条；`check` 通过（0 error，当时 63 个能力契约检查全部通过）。
- 2026-12-16 `etfShares` 正式聚合：`node tools/academic_data_ops.js aggregate etfShares --source akshare --json` 成功，**新增 50 条**（默认 20261215，按基金份额倒序；首条 `sh588000` 科创50、末条 `sh513100` 纳指ETF；源 944 行），写入 `data/etfShares/2026-12-16.jsonl`，batch `batch-20261216T141727907Z-a5a9b3df`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7129** 条（66 文件；53 legacy + 7076 v2），AKShare 累计 **3893** 条；`check` 通过（0 error，当时 64 个能力契约检查全部通过）。
- 2026-12-16 `indexWeights` 正式聚合：`node tools/academic_data_ops.js aggregate indexWeights --source akshare --json` 成功，**新增 50 条**（默认 000300，按权重倒序；首条 `sh600519` 贵州茅台 3.912%、末条 `sz002384` 东山精密 0.48%；源 300 行），写入 `data/indexWeights/2026-12-16.jsonl`，batch `batch-20261216T142133426Z-cf86154f`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7179** 条（67 文件；53 legacy + 7126 v2），AKShare 累计 **3943** 条；`check` 通过（0 error，当时 65 个能力契约检查全部通过）。
- 2026-12-16 `newIpo` 正式聚合：`node tools/academic_data_ops.js aggregate newIpo --source akshare --json` 成功，**新增 50 条**（按申购日期倒序；首条 `bj920316` 鑫巨宏 2026-12-23、末条 `sz301655` 绿控传动 2026-08-10；源 373 行），写入 `data/newIpo/2026-12-16.jsonl`，batch `batch-20261216T142622075Z-5051ea1a`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7229** 条（68 文件；53 legacy + 7176 v2），AKShare 累计 **3993** 条；`check` 通过（0 error，当时 66 个能力契约检查全部通过）。
- 2026-12-16 `southboundStockStats` 正式聚合：`node tools/academic_data_ops.js aggregate southboundStockStats --source akshare --json` 成功，**新增 50 条**（默认 20261215，按持股市值倒序；首条 `hk00700` 腾讯控股、末条 `hk01816` 中广核电力；源 668 行），写入 `data/southboundStockStats/2026-12-16.jsonl`，batch `batch-20261216T143040415Z-3603c0ba`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7279** 条（69 文件；53 legacy + 7226 v2），AKShare 累计 **4043** 条；`check` 通过（0 error，当时 67 个能力契约检查全部通过）。
- 2026-12-16 `marketActivity` 正式聚合：`node tools/academic_data_ops.js aggregate marketActivity --source akshare --json` 成功，**新增 1 条**（2026-12-16 15:00 快照；源长表 12 项），写入 `data/marketActivity/2026-12-16.jsonl`，batch `batch-20261216T143530036Z-da340ac3`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7280** 条（70 文件；53 legacy + 7227 v2），AKShare 累计 **4044** 条；`check` 通过（0 error，当时 68 个能力契约检查全部通过）。
- 2026-12-16 `highLowStats` 正式聚合：`node tools/academic_data_ops.js aggregate highLowStats --source akshare --json` 成功，**新增 50 条**（默认 all，按日期倒序；首条 2026-12-16、末条 2026-10-08；源 500 行），写入 `data/highLowStats/2026-12-16.jsonl`，batch `batch-20261216T143930870Z-07ba5210`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7330** 条（71 文件；53 legacy + 7277 v2），AKShare 累计 **4094** 条；`check` 通过（0 error，当时 69 个能力契约检查全部通过）。
- 2026-12-16 `marketValuation` 正式聚合：`node tools/academic_data_ops.js aggregate marketValuation --source akshare --json` 成功，**新增 50 条**（按日期倒序；首条 2026-12-15、末条 2022-11-30；源 264 行），写入 `data/marketValuation/2026-12-16.jsonl`，batch `batch-20261216T144335624Z-bf8d32d0`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7380** 条（72 文件；53 legacy + 7327 v2），AKShare 累计 **4144** 条；`check` 通过（0 error，当时 70 个能力契约检查全部通过）。
- 2026-12-16 `marketPb` 正式聚合：`node tools/academic_data_ops.js aggregate marketPb --source akshare --json` 成功，**新增 50 条**（按日期倒序；首条 2026-12-16、末条 2022-11-30；源 264 行），写入 `data/marketPb/2026-12-16.jsonl`，batch `batch-20261216T144706684Z-ba53df03`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7430** 条（73 文件；53 legacy + 7377 v2），AKShare 累计 **4194** 条；`check` 通过（0 error，当时 71 个能力契约检查全部通过）。
- 2026-12-16 `indexPe` 正式聚合：`node tools/academic_data_ops.js aggregate indexPe --source akshare --json` 成功，**新增 50 条**（默认沪深300，按日期倒序；首条 2026-12-16、末条 2022-11-30；源 261 行），写入 `data/indexPe/2026-12-16.jsonl`，batch `batch-20261216T145109323Z-68b41d5c`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7480** 条（74 文件；53 legacy + 7427 v2），AKShare 累计 **4244** 条；`check` 通过（0 error，当时 72 个能力契约检查全部通过）。
- 2026-12-16 `indexPb` 正式聚合：`node tools/academic_data_ops.js aggregate indexPb --source akshare --json` 成功，**新增 50 条**（默认沪深300，按日期倒序；首条 2026-12-16、末条 2022-11-30；源 261 行），写入 `data/indexPb/2026-12-16.jsonl`，batch `batch-20261216T145442666Z-708f30c7`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7530** 条（75 文件；53 legacy + 7477 v2），AKShare 累计 **4294** 条；`check` 通过（0 error，当时 73 个能力契约检查全部通过）。
- 2026-12-16 `marketDividendYield` 正式聚合：`node tools/academic_data_ops.js aggregate marketDividendYield --source akshare --json` 成功，**新增 50 条**（默认上证A股，按日期倒序；首条 2026-12-16、末条 2026-10-08；源 5332 行），写入 `data/marketDividendYield/2026-12-16.jsonl`，batch `batch-20261216T145831859Z-a04c2b02`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7580** 条（76 文件；53 legacy + 7527 v2），AKShare 累计 **4344** 条；`check` 通过（0 error，当时 74 个能力契约检查全部通过）。
- 2026-12-16 `institutionRatings` 正式聚合：`node tools/academic_data_ops.js aggregate institutionRatings --source akshare --json` 成功，**新增 50 条**（默认 `sh600519`，按评级日期倒序；首条 2026-12-12 国泰海通证券、末条 2026-11-02 群益证券(香港)；源 1223 行），写入 `data/institutionRatings/2026-12-16.jsonl`，batch `batch-20261216T150228388Z-e69cb07e`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7630** 条（77 文件；53 legacy + 7577 v2），AKShare 累计 **4394** 条；`check` 通过（0 error，当时 75 个能力契约检查全部通过）。
- 2026-12-16 `profitForecast` 正式聚合：`node tools/academic_data_ops.js aggregate profitForecast --source akshare --json` 成功，**新增 3 条**（默认 `sh600519`，按年度倒序；2028/2027/2026；源 3 行），写入 `data/profitForecast/2026-12-16.jsonl`，batch `batch-20261216T150602534Z-01fe1b7c`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7633** 条（78 文件；53 legacy + 7580 v2），AKShare 累计 **4397** 条；`check` 通过（0 error，当时 76 个能力契约检查全部通过）。
- 2026-12-16 `profitForecastNet` 正式聚合：`node tools/academic_data_ops.js aggregate profitForecastNet --source akshare --json` 成功，**新增 3 条**（默认 `sh600519`，按年度倒序；2028/2027/2026；源 3 行），写入 `data/profitForecastNet/2026-12-16.jsonl`，batch `batch-20261216T150939917Z-93b2dd12`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7636** 条（79 文件；53 legacy + 7583 v2），AKShare 累计 **4400** 条；`check` 通过（0 error，当时 77 个能力契约检查全部通过）。
- 2026-12-16 `esgRating` 正式聚合：`node tools/academic_data_ops.js aggregate esgRating --source akshare --json` 成功，**新增 50 条**（默认 `market=CN`，按评级日期倒序；首条 2026-12-15 sh600000 AA、末条 sh600418 BBB；源 5383 行），写入 `data/esgRating/2026-12-16.jsonl`，batch `batch-20261216T151726859Z-112251ea`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7686** 条（80 文件；53 legacy + 7633 v2），AKShare 累计 **4450** 条；`check` 通过（0 error，当时 78 个能力契约检查全部通过）。
- 2026-12-16 `fundHoldings` 正式聚合：`node tools/academic_data_ops.js aggregate fundHoldings --source akshare --json` 成功，**新增 50 条**（默认报告期 2026-09-30，按持股市值倒序；首条 sz300308 中际旭创、末条 sh600150 中国船舶；源 3863 行），写入 `data/fundHoldings/2026-12-16.jsonl`，batch `batch-20261216T152202412Z-2ec41561`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7736** 条（81 文件；53 legacy + 7683 v2），AKShare 累计 **4500** 条；`check` 通过（0 error，当时 79 个能力契约检查全部通过）。
- 注：2026-12-16T15:36:26Z 归档中另有 6 条 synthetic `quote` 记录（`data/quote/2026-12-16.jsonl`，batch `batch-20261216T153626904Z-662ebc32`），不属于本轮 AKShare 聚合；此后归档为 7742 条（82 文件；53 legacy + 7689 v2）。
- 2026-12-16 `fundHoldingsDetail` 正式聚合：`node tools/academic_data_ops.js aggregate fundHoldingsDetail --source akshare --json` 成功，**新增 7 条**（默认基金 008286、报告期 2026-09-30，按持股市值倒序；共 7 条，首条 sh603259 药明康德、末条 sz300604 长川科技；源 7 行），写入 `data/fundHoldingsDetail/2026-12-16.jsonl`，batch `batch-20261216T155125770Z-b3ec3723`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7749** 条（83 文件；53 legacy + 7696 v2），AKShare 累计 **4507** 条；`check` 通过（0 error，80 个能力契约检查全部通过）。该聚合发生在 push2 冷却期内，验证了非 push2 action 不受 push2 冷却影响。
- 2026-12-17 `buffettIndex` 正式聚合（非东财，乐咕乐股）：`node tools/academic_data_ops.js aggregate buffettIndex --source akshare --json` 成功，**新增 50 条**（默认按日期倒序；首条 2026-12-16：收盘价 3995.2、总市值 1,151,230.9 亿元、GDP 1,401,879.0 亿元，末条 2026-10-08；源 5269 行），写入 `data/buffettIndex/2026-12-16.jsonl`，batch `batch-20261216T161522505Z-e0da1865`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7799** 条（84 文件；53 legacy + 7746 v2），AKShare 累计 **4557** 条；`check` 通过（0 error，81 个能力契约检查全部通过）。
- 2026-12-17 `equityBondSpread` 正式聚合（非东财，乐咕乐股）：`node tools/academic_data_ops.js aggregate equityBondSpread --source akshare --json` 成功，**新增 50 条**（默认按日期倒序；首条 2026-12-16：沪深300指数 3995.2、股债利差 0.06366、均线 0.061726，末条 2026-10-08；源 5266 行），写入 `data/equityBondSpread/2026-12-16.jsonl`，batch `batch-20261216T161939064Z-ed7a28d4`；记录为 `schema_version=2`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`。归档总数 **7849** 条（85 文件；53 legacy + 7796 v2），AKShare 累计 **4607** 条；`check` 通过（0 error，83 个能力契约检查全部通过）。

## 4. 尚未实现/限制

- 全部 83 个项目能力均已实现（`tradeCalendar`、`technical`、`shareholderCount`、`topShareholders`、`dividend`、`suspension`、`indexConstituent`、`buyback`、`blockTrade`、`limitUp`、`brokenBoard`、`restrictedRelease`、`ipoReview`、`lhbAgency`、`lhbActiveSeats`、`lhbSeats`、`lhbSeatRank`、`researchReport`、`chinaBondYield`、`chinaUsYield`、`lhbStockStats`、`lhbTraderStats`、`announcement`、`limitDown`、`strongPool`、`previousLimitUp`、`companyProfile`、`businessComposition`、`etfSpot`、`convertibleBond`、`convertibleBondTerms`、`shareCapital`、`valuation`、`controllerHoldings`、`aShareSpot`、`conceptSummary`、`boardIndex`、`earningsForecast`、`disclosureSchedule`、`earningsExpress`、`earningsReport`、`equityPledge`、`equityPledgeDetail`、`managementHoldings`、`managementHoldingsBse`、`managementHoldingsThs`、`institutionalResearch`、`institutionalResearchDetail`、`marginTrading`、`marginSummary`、`northboundFlow`、`southboundFlow`、`northboundHoldings`、`northboundHoldingsDetail`、`etfShares`、`indexWeights`、`newIpo`、`southboundStockStats`、`marketActivity`、`highLowStats`、`marketValuation`、`marketPb`、`indexPe`、`indexPb`、`marketDividendYield`、`institutionRatings`、`profitForecast`、`profitForecastNet`、`esgRating`、`fundHoldings`、`fundHoldingsDetail` 于 2026-12-16 新增、`buffettIndex`、`equityBondSpread` 于 2026-12-17 新增）；但 `fundFlow`（东方财富）与 `hot`（东方财富）在 Provider 复验时遇到 push2 临时限流，尚未完成最终实盘复验。
- `suspension` 为按查询日期的停牌/复牌名单；缺省使用当前 UTC 日期；非交易日/无停牌日期可能返回空列表（源数据以东方财富数据中心为准）；`date` 来自请求日期而非源行内字段。
- `indexConstituent` 仅覆盖沪深 A 股指数（新浪 `index_stock_cons_sina`）；当前默认 `sh000300`，不覆盖港股指数；价格/涨跌幅/PE/PB/市值/换手率为盘中快照类字段，随行情变化；不提供权重/指数名称；同一指数重复聚合会形成 append-only 新快照。
- `buyback` 为 A 股全市场回购列表（东方财富数据中心，非 push2），一次调用需拉取全市场 6061 行（约 13 页）后再按 code/limit 截断，耗时约 12 秒；支持 `code` 筛选，按最新公告日期倒序并按 `code|start_date` 去重；只聚合最新 10 条，未覆盖港股回购；源字段“计划回购价格区间”只有单值（按上限处理）。
- `blockTrade` 为个股大宗交易历史（东方财富数据中心，非 push2），一次调用返回该股全部历史（`sh600519` 实测 2740 行）后本地倒序/截断；`premium_discount` 已由源比例换算为 %，`amount_float_ratio` 源即 %；未做日期范围过滤；当前只聚合 `sh600519` 最近 20 笔。
- `limitUp` 通过东方财富 push2ex 涨停板池接口取数（非 push2 行情服务器），盘中/收盘后数据会变化；默认当前 UTC 日期；非交易日可能返回空或源端异常；`industry` 为源截断后的行业简称（如“房地产开”“计算机设”）；只覆盖涨停池，不含竞价涨停/跌停池/连板梯队等其它短线池（炸板池已由 `brokenBoard` 单独覆盖）。
- `brokenBoard` 通过东方财富 push2ex 炸板池接口取数，盘中为实时快照；默认当前 UTC 日期；`industry` 为源行业简称；只覆盖炸板池，不含竞价涨停/跌停池/连板梯队等其它短线池。
- `restrictedRelease` 为个股限售解禁历史批次（东方财富数据中心，非 push2）；部分股票（如 `sh600519`）无记录会返回空；`code` 默认 `sh600000`；比例字段已换算为 %；不是全市场解禁日历（未覆盖未来解禁/全市场汇总）。
- `ipoReview` 为 IPO 上会/审核 pipeline（东方财富数据中心，非 push2），一次调用返回全市场历史（实测 5222 行）后本地倒序/截断；只聚合最新 20 条；不覆盖发行日历/申购/缴款/首日表现等新股日历字段；股票代码可能为受理代码（如 A26161），不是交易所 6 位代码。
- `lhbAgency` 为龙虎榜机构参与榜（东方财富数据中心，非 push2）；默认最近 7 天、limit=100，只聚合返回的最新 100 条（本次覆盖 2026-12-11 至 2026-12-15 三个交易日）；`float_market_cap` 源口径为亿元；字段为机构榜汇总，不含席位明细/营业部列表（席位数据由独立函数提供，未接入）。
- `lhbActiveSeats` 为龙虎榜活跃营业部榜（东方财富数据中心，非 push2）；默认最近 7 天、limit=100，本次聚合 2026-12-15 单日 100 个营业部；只覆盖营业部活跃榜，不覆盖个股席位明细（买卖前五营业部）与游资标记。
- `lhbSeats` 为个股龙虎榜买卖两侧各前五席位（东方财富数据中心，非 push2）；默认 `sh603991` 2026-12-15，只聚合这一组（10 条）；只覆盖买卖前五营业部，不含游资标记（`is_youzi`）/`log_id`；首次调用需分别请求买入与卖出两侧。
- `lhbSeatRank` 为营业部上榜后 1/2/3/5/10 日表现排行（东方财富数据中心，非 push2）；默认 `period=近一月`、`limit=20`，源全量约 1057 行本地过滤/排序；按 1 日上涨概率倒序，前列可能包含买入次数仅 2–4 次的小样本营业部，需结合 `buy_count_*` 判断；不是严格的“高胜率买入”策略清单，也不是收益预测。
- `researchReport` 为个股卖方研报（东方财富数据中心，非 push2）；默认 `sh600519`、`limit=20`，贵州茅台源全量 771 篇；预测年度随源表变化（当前为 2026–2028），按动态列解析；评级为“东财评级”，不是原始券商评级；仅返回列表元数据与盈利预测，不含研报全文（PDF 链接可另行获取）；不含研报观点摘要与目标价。
- `chinaBondYield` 为中债收益率曲线（中央结算公司，非 push2）；默认最近 30 天（当前 UTC 日期向前 29 天），当前覆盖 3 条曲线（国债、商业银行普通债 AAA、中短期票据 AAA）× 22 个交易日；30 年期中短期票据缺省为 null；仅收益率曲线，不含债券成交/估值净价/利差分析。
- `chinaUsYield` 为中美国债收益率与 GDP 年增率（东方财富数据中心，非 push2）；默认最近 30 天，本轮聚合 22 个交易日；最新日美国收益率因时差滞后一日为 null；`cn_gdp_yoy`/`us_gdp_yoy` 源表近期为 null（仅历史更新）；`cn_yield_10y` 来自东方财富口径，与 `chinaBondYield` 中债国债曲线同期限值可能略有差异；利差单位为百分点。
- `lhbStockStats` 为个股龙虎榜机构统计（东方财富数据中心，非 push2）；默认 `period=近一月`、`limit=20`，源全量约 461 行本地排序/截断；按机构净买额倒序；含近1/3/6/1年涨跌幅；不覆盖机构席位明细与游资/营业部维度（见 `lhbAgency`/`lhbActiveSeats`/`lhbSeats`）。
- `lhbTraderStats` 为营业部成交统计（东方财富数据中心，非 push2）；默认 `period=近一月`、`limit=20`，源全量约 1059 行本地排序/截断；按成交金额倒序；仅营业部汇总，不含营业部胜率（见 `lhbSeatRank`）或个股席位明细（见 `lhbSeats`）。
- `announcement` 为沪深京 A 股公告列表（东方财富公告接口，非 push2）；仅元数据与链接，不抓取公告正文/PDF；默认最近一个完整 UTC 日、limit=50，源当日约 2819 条本地排序/截断；默认日期为当前 UTC 日期减 1 天，`category` 限 8 种公告类型；同日次按代码数字部分升序（bj 排在最后）；当次归档共 100 条（排序修正前后两批，key 不重复）；公告内容的版权/许可仍按来源条款与 AKShare 许可约束。
- `limitDown` 为东方财富 push2ex 跌停板池（非 push2）；默认当前 UTC 日期，盘中为实时快照，本轮 25 条；`dynamic_pe` 可为负；`industry` 为源行业简称；只覆盖跌停池，不含涨停/炸板/强势股/昨日涨停/竞价/连板梯队等其它短线池。
- `strongPool` 为东方财富 push2ex 强势股池（非 push2）；默认当前 UTC 日期，盘中为实时快照，本轮 97 条；`is_new_high` 为源中文“是/否”，`limit_up_stats` 为源“涨停统计”文本，`reason` 为入选理由；`industry` 为源行业简称；只覆盖强势股池，不含涨停/炸板/跌停/昨日涨停/竞价/连板梯队等其它短线池。
- `previousLimitUp` 为东方财富 push2ex 昨日涨停池（非 push2）；默认当前 UTC 日期，盘中为实时快照，本轮 40 条；`previous_seal_time` 源 `HHMMSS` 已转标准时间，`previous_streak` 为昨日连板数；只覆盖昨日涨停池，不含涨停/炸板/跌停/强势股/竞价/连板梯队等其它短线池。
- `companyProfile` 为巨潮资讯（CNINFO）公司基本资料（非 push2），按 6 位 A 股代码取 1 家公司；仅基本资料，不含行情估值/盘口/股本/公告正文；本轮仅聚合 `sh600519` 1 条；CNINFO 底层来源条款仍适用。
- 公司简况通过 AKShare `stock_profile_cninfo` 间接获取，不直接抓取 CNINFO 网站/批量抓取公告；CNINFO 公告全文与直接批量抓取仍按公开来源候选处理，未启用。
- `businessComposition` 为东方财富主营构成（非 push2）；按产品/地区/行业分类，默认最新报告期、按主营收入倒序；本轮 4 条（2026-09-30）；季度数据中成本/利润/毛利率多为 null，年度数据更完整；不含估值/盘口等 snapshot 字段。
- `etfSpot` 为新浪 ETF 列表（非 push2），返回约 1750 只 ETF 行情；默认按成交额倒序取前 50 条，本轮 50 条；`fund_etf_spot_em` 遇 push2 限流未采用；仅行情快照，不含 ETF 概览/详情/持仓/净值/公司/持有人/财务；`volume` 单位为份、`amount` 为元。
- `convertibleBond` 为新浪可转债实时行情（非 push2），返回约 320 只（含定转/定向可转债）；默认按成交额倒序取前 50 条，本轮 50 条；`prev_close` 取源 `settlement`；`volume` 单位为张、`amount` 为元；仅行情快照，不含转债条款/溢价率/强赎/回售/正股/转股价/评级等。
- `convertibleBondTerms` 为东方财富可转债列表（非 push2），返回约 1068 条（含历史/新发转债）；默认保留源顺序取前 50 条，本轮 50 条；含转股价/转股价值/转股溢价率/债现价/正股/发行规模/中签率/信用评级等；不含强赎/回售触发价、到期赎回价、剩余规模等更细条款；`subscription_limit` 单位万元、`issue_size` 亿元、`lottery_rate` 比例 0–1。
- `shareCapital` 为巨潮资讯（CNINFO）股本变动（非 push2），按 6 位 A 股代码与日期区间；默认近 10 年、本轮 20 条（2026-06-30 至 2018-06-30）；单位万股；多数字段在源为空（null），已保持 null；不含股本结构变动明细的历史公告全文；CNINFO 底层来源条款仍适用。
- `valuation` 为百度股市通估值历史（非 push2），指标限 总市值/市盈率(TTM)/市盈率(静)/市净率（市销率源当前无数据未纳入）；周期 近一年/近三年/近五年/近十年/全部；本轮 30 条（市盈率(TTM) 近一年最近 30 个交易日）；总市值单位亿元、其余为倍；仅历史估值序列，不含当日盘口/量比/涨跌停价等 snapshot 字段；百度底层来源条款仍适用。
- `controllerHoldings` 为巨潮资讯实际控制人持股变动（非 push2），源约 5603 条（全部类型）；默认按变动日期倒序取前 50 条；本金批次归档 100 条（两批各 50，第二批修正控制类型空值）；控制类型可为空（null），控股权数量单位万股、控股比例%；仅重大控制权变动记录，不含董监高增减持明细；CNINFO 底层来源条款仍适用。
- `aShareSpot` 为新浪 A 股实时行情（非 push2），全市场约 5581 只；默认按成交额倒序取前 50 条，本轮 50 条；`volume` 单位股（注意与 `quote` 的成交量手不同）、`amount` 元、`ticktime` HH:MM:SS；含买一/卖一与昨收/今开/高/低；为盘中/收盘快照，非五档盘口；不含估值/市值/股本/涨跌停价等；新浪底层来源条款仍适用。
- `conceptSummary` 为同花顺概念板块题材概念动态（非 push2），源 50 条（2026-10-09 至 2023-11-14）；5 个字段；`龙头股` 为 `--` 时保持 null；不含概念成分股/指数行情/概念代码；本轮 50 条；同花顺底层来源条款仍适用。
- `boardIndex` 为同花顺行业/概念板块指数历史（非 push2），支持行业与概念两类；本轮 30 条（行业板块“半导体”，2026-12-15 至 2026-11-04）；9 个字段；成交量股、成交额元；不含成分股/资金流/估值；同花顺底层来源条款仍适用。
- `earningsForecast` 为东方财富业绩预告（非 push2），报告期 2026-09-30 共 558 行；本轮 50 条（按公告日期倒序）；11 个字段；一只股票可有多个预测指标（归母净利润/扣非净利润/营业收入等）；金额元、幅度%；不含业绩快报/业绩报表/预约披露；东方财富数据中心来源条款仍适用。
- `disclosureSchedule` 为东方财富预约披露时间（非 push2），沪深A股、报告期 2026-09-30 共 5219 行；本轮 50 条（按首次预约时间倒序）；9 个字段；含首次预约时间、一次/二次/三次变更日期、实际披露时间；变更/实际披露日期可能为空（null）；不含公告正文；东方财富数据中心来源条款仍适用。
- `earningsExpress` 为东方财富业绩快报（非 push2），报告期 2026-09-30 源仅 12 行；本轮全取 12 条（按公告日期倒序）；16 个字段；含每股收益、营业收入/净利润及去年同期·同比·环比、每股净资产、ROE、行业；不含公告正文/业绩预告/业绩报表；东方财富数据中心来源条款仍适用。
- `earningsReport` 为东方财富业绩报表（非 push2），报告期 2026-09-30 共 5859 行；本轮 50 条（按最新公告日期倒序）；16 个字段；含每股收益、营业总收入及同比/环比、净利润及同比/环比、每股净资产/经营现金流、ROE、销售毛利率、行业；不含公告正文/业绩预告/业绩快报；东方财富数据中心来源条款仍适用。
- `equityPledge` 为东方财富股权质押市场概况（非 push2），源 652 条（自 2014-03-07 起）；本轮 30 条（最近 30 期，2026-12-11 至 2026-05-22）；8 个字段；为全市场汇总时间序列，不含个股质押明细/股东/平仓线；股权质押股数单位万股、总市值单位万元；东方财富数据中心来源条款仍适用。
- `equityPledgeDetail` 为东方财富个股股权质押明细（非 push2），按标的查询（默认 sz002008 大族激光，源 289 条）；本轮 30 条（按公告日期倒序）；14 个字段；含股东、质押机构、质押股数/比例、最新价/质押日收盘价/预估平仓线、质押起止日、状态、公告日期；无质押记录的标的（如 sh600519）源返回空数据，bridge 容错为空 rows；东方财富数据中心来源条款仍适用。
- `managementHoldings` 为上交所董监高持股变动（非 push2，仅沪市 A 股），按标的查询（默认 sh600000 浦发银行，源 33 条）；本轮 33 条（按变动日期倒序）；13 个字段；含姓名/职务、变动前后持股数、变动数/均价、原因、变动日期/填报日期；深市暂未接入（深交所接口当前连接失败）；上交所来源条款仍适用。
- `managementHoldingsBse` 为北交所董监高持股变动（非 push2，仅北交所证券），按标的查询（默认 bj430489 佳先股份，源 8 条）；本轮 8 条（按变动日期倒序）；10 个字段；含姓名/职务、变动日期、变动股数/前后持股（万股）、均价、原因；深交所接口当前连接失败，暂未接入；北交所来源条款仍适用。
- `managementHoldingsThs` 为同花顺高管持股变动（非 push2），按 6 位标的查询（默认 sz002008 大族激光，源 128 条）；本轮 50 条（按变动日期倒序，最新 2026-07-10）；10 个字段；补充关系（与公司高管关系）与股份变动途径字段；覆盖深市；源文本数量（万/亿/未披露）换算为万股，未披露为 null；源无证券简称（name=null）；同花顺来源条款仍适用。
- `institutionalResearch` 为东方财富机构调研统计（非 push2），按起始日期窗口查询（默认 2026-12-01，源窗口 727 条）；本轮 50 条（按接待日期倒序）；10 个字段；含接待机构数量、接待方式/人员/地点、接待日期、公告日期、最新价与涨跌幅；不含调研明细、会议纪要正文与机构名单；东方财富数据中心来源条款仍适用。
- `institutionalResearchDetail` 为东方财富机构调研明细（非 push2），按起始日期窗口查询（默认 2026-12-01，源窗口 4112 条）；本轮 50 条（按调研日期倒序）；12 个字段；含调研机构/机构类型/调研人员、接待方式/人员/地点、调研日期、公告日期；不含调研纪要正文与问答；东方财富数据中心来源条款仍适用。
- `marginTrading` 为上交所融资融券明细（非 push2，仅沪市），按交易日查询（默认 2026-12-15，源 2000 行）；本轮 50 条（按融资余额倒序，前 50 大）；9 个字段；含融资余额/买入/偿还与融券余量/卖出/偿还；不含深交所明细（接口当前连接失败）；融资类金额单位元、融券类数量单位股；上交所来源条款仍适用。
- `marginSummary` 为上交所融资融券汇总（非 push2，仅上交所口径），按区间查询（默认 2026-12-01 至 2026-12-15，源区间 11 行）；本轮 11 条（按交易日倒序）；7 个字段；含融资余额/买入、融券余量/金额/卖出、融资融券余额；不含深交所汇总与两融标的名单；上交所来源条款仍适用。
- `northboundFlow` 为东方财富北向资金历史（非 push2），symbol 仅支持北向资金（基准列为沪深300）；源 2812 行；本轮 50 条（2024-08-16 至 2024-06-06，按交易日倒序）；13 个字段；2024-08 之后源日度净买额为 null，已过滤只保留当日成交净买额非空行；净买额/买入/卖出/流入/余额亿元、累计净买额万亿元、持股市值元；不含沪股通/深股通分项；东方财富数据中心来源条款仍适用。
- `northboundHoldings` 为东方财富北向个股持股历史（非 push2，默认 sh600519，源 1683 行）；本轮 50 条（2024-08-16 至 2024-06-06，按持股日期倒序）；9 个字段；含收盘价/涨跌幅、持股数量/市值/占A股比例、今日增持股数/资金/市值变化；源日度数据止于 2024-08-16；不含十大成交股与每日额度；东方财富数据中心来源条款仍适用。
- `etfShares` 为上交所 ETF 份额（非 push2，仅沪市，源 944 行）；本轮 50 条（2026-12-15，按份额倒序）；5 个字段（统计日期/代码/简称/ETF类型/基金份额）；基金份额单位份，不含资产净值/规模金额；深交所 `fund_etf_scale_szse` 连接失败暂未接入；上交所来源条款仍适用。
- `indexWeights` 为中证指数网站样本权重（非 push2），默认 000300、源 300 行；本轮 50 条（2026-11-30，最新定期调整日，按权重倒序）；10 个字段；权重单位 %；仅中证指数公司指数（可通过 `index` 传其它 6 位指数代码）；不含自由流通市值与调样名单；中证指数网站来源条款仍适用。
- `newIpo` 为巨潮资讯新股发行（非 push2），源 373 行；本轮 50 条（按申购日期倒序，2026-12-23 至 2026-08-10）；13 个字段；发行价元、发行数量与申购上限万股、市盈率倍、中签率%；含上市/申购/摇号/中签/缴款日期；不含上市首日表现（同花顺 `stock_xgsr_ths` 单次约 54 秒，未接入）；巨潮资讯来源条款仍适用。
- `southboundStockStats` 为东方财富南向持股每日个股统计（非 push2），源 668 行；本轮 50 条（2026-12-15，按持股市值倒序）；11 个字段；港股代码 hk 前缀；金额按源口径记为港元（源未标注币种）；北向每日持股自 2024-08-19 停止披露，仅南向可用；东方财富数据中心来源条款仍适用。
- `marketActivity` 为乐咕乐股市场活跃度（非 push2，源长表 12 项）；当前交易日 15:00 快照，不支持历史日期；12 个字段（上涨/涨停/真实涨停/ST涨停、下跌/跌停/真实跌停/ST跌停、平盘、停牌、活跃度）；本轮 1 条；乐咕乐股来源条款仍适用。
- `highLowStats` 为乐咕乐股新高新低统计（非 push2），源 500 行（自 2024-11-26）；本轮 50 条（2026-12-16 至 2026-10-08，按日期倒序）；9 个字段；样本 all/sz50/hs300/zz500；20/60/120日新高/新低家数；不含涨跌幅与成交额；乐咕乐股来源条款仍适用。
- `marketValuation` 为乐咕乐股 A 股市盈率估值（非 push2），月度序列 2005-01-31 起、源 264 行；本轮 50 条（2026-12-15 至 2022-11-30，按日期倒序）；14 个字段；含 TTM/LYR 中位数与平均、指数收盘、全历史/近10年分位（0-1，早年为 null）；不含市净率；乐咕乐股来源条款仍适用。
- `indexPe` 为乐咕乐股指市盈率（非 push2），默认沪深300、源 261 行；本轮 50 条（2026-12-16 至 2022-11-30，按日期倒序）；9 个字段；含等权/静态/滚动市盈率及中位数、指数点位；支持 12 个乐咕乐股指数；不含指数市净率；乐咕乐股来源条款仍适用。
- `indexPb` 为乐咕乐股指市净率（非 push2），默认沪深300、源 261 行；本轮 50 条（2026-12-16 至 2022-11-30，按日期倒序）；6 个字段；含市净率、等权市净率、市净率中位数、指数点位；支持 12 个乐咕乐股指数；乐咕乐股来源条款仍适用。
- `marketDividendYield` 为乐咕乐股 A 股股息率（非 push2），日度 2005-01-04 起、源 5332 行；本轮 50 条（2026-12-16 至 2026-10-08，按日期倒序）；3 个字段（日期/样本/股息率%）；样本 上证A股/深证A股/创业板/科创板；乐咕乐股来源条款仍适用。
- `institutionRatings` 为东方财富机构评级明细（非 push2），默认 sh600519、源 1223 行；本轮 50 条（2026-12-12 至 2026-11-02，按评级日期倒序）；8 个字段；含目标价/最新评级/评级机构/分析师/行业；目标价元；仅评级记录，不含盈利预测/一致预期与研报正文；东方财富数据中心来源条款仍适用。
- `profitForecast` 为同花顺盈利预测（非 push2，仅 EPS 口径）；默认 sh600519、源 3 行（2026–2028）；本轮 3 条；7 个字段；含机构数、EPS 最小/均值/最大、行业均值；不含净利润/营收预测；同花顺来源条款仍适用。
- `profitForecastNet` 为同花顺净利润预测（非 push2）；默认 sh600519、源 3 行（2026–2028）；本轮 3 条；7 个字段；含机构数、净利润最小/均值/最大、行业均值（亿元）；不含 EPS/营收预测；同花顺来源条款仍适用。
- `esgRating` 为新浪财经 MSCI ESG 评级（非 push2），源 5383 行（CN/HK/US）；默认 `market=CN`，可选 CN/HK/US/ALL；按评级日期倒序；本轮 50 条（均为 2026-12-15 CN）；7 个字段（代码/ESG档位/E/S/G/评级日期/市场）；三项总评为 0-10 分值；调用约 22 秒；新浪财经来源条款仍适用；本次并扩展 `normalizeCode` 支持 `000001.SZ`（已支持）、`00001.HK`、`A.US`/`BF_A.US` 等写法。
- `fundHoldings` 为东方财富基金持仓统计（非 push2），默认报告期 2026-09-30、源 3863 行；本轮 50 条（按持股市值倒序）；9 个字段；含基金家数/持股数/持股市值/持股变化；东方财富数据中心来源条款仍适用。
- `fundHoldingsDetail` 为东方财富单只基金持仓明细（非 push2），默认基金 008286、报告期 2026-09-30、源 7 行；本轮 7 条（按持股市值倒序）；8 个字段；含基金/股票代码、持股数、市值、占总股本/流通股本比例（%）；同一基金不同报告期可继续扩展；东方财富数据中心来源条款仍适用。
- `buffettIndex` 为乐咕乐股巴菲特指标原始序列（非东财，`stock_buffett_index_lg`），日度 5269 行；本轮 50 条（2026-12-16 至 2026-10-08，按日期倒序）；4 个字段（日期/收盘价/总市值/GDP）；收盘价点、总市值与 GDP 亿元；不直接计算市值/GDP 比值；乐咕乐股来源条款仍适用。
- `equityBondSpread` 为乐咕乐股股债利差（非东财，`stock_ebs_lg`），日度 5266 行；本轮 50 条（2026-12-16 至 2026-10-08，按日期倒序）；4 个字段（日期/沪深300指数/股债利差/均线）；指数点、利差与均线为比例 0-1；乐咕乐股来源条款仍适用。
- `marketPb` 为乐咕乐股 A 股市净率估值（非 push2），源 264 行（自 2005-01-31）；本轮 50 条（2026-12-16 至 2022-11-30，按日期倒序）；8 个字段；含中位数/等权平均市净率、指数收盘、全历史/近10年分位（0-1，早年为 null）；乐咕乐股来源条款仍适用。
- `northboundHoldingsDetail` 为东方财富北向个股持股机构明细（非 push2，默认 sh600519，源区间 1080 行）；本轮 50 条（均为 2024-08-16 的 50 家机构，按机构名排序）；10 个字段；含收盘价/涨跌幅、机构名称、持股数量/市值/占A股比例、持股市值变化 1/5/10 日；源日度数据止于 2024-08-16；不含十大成交股与每日额度；东方财富数据中心来源条款仍适用。
- `southboundFlow` 为东方财富南向资金历史（非 push2，symbol=南向资金），源 2774 行；本轮 50 条（2026-12-16 至 2026-09-30，按交易日倒序）；13 个字段；源基准列名“沪深300”但南向口径数值为恒生指数（约 2.2 万点），源未标注持股市值币种（本轮 1.06e13 元），使用时须复核单位口径；当日资金流入/余额近期多为 null；不含沪股通/深股通分项；东方财富数据中心来源条款仍适用。
- `dividend` 的 `dividend_yield` 由源比例 ×100 转换为百分比；`cash_dividend_ratio` 单位按源口径为元/10股（如 256 表示每 10 股派 256 元）；部分报告期（如预披露）字段可能为 null。
- `shareholderCount` 仅覆盖 ashareapi `/v1/shareholder` 的 holder_count 表（股东户数统计），**不含十大股东/十大流通股东明细**；字段口径以东方财富数据中心返回为准，报告期可能为非标准季度末（如 2013-03-22/2013-03-31）。
- `topShareholders` 补充十大股东/十大流通股东两张表；`report_period` 来自请求的报告期参数（源接口未在行内返回报告期）；默认取最近已结束季度末，若该期无数据最多回退 3 个季度（4 个候选期）；字段口径以东方财富 emweb 返回为准。
- `technical` 的指标由项目基于 AKShare 腾讯前复权日线计算，是**派生值**而非数据源直接提供；公式口径（如 EMA 初值、RSI 采用 Wilder 平滑、BOLL 用总体标准差）已写在 `src/catalog.js` 字段说明与 `src/akshare_provider.js` 中，不保证与第三方终端逐位一致；仅覆盖 ashareapi `/v1/technical` 55 项中的 25 项。
- 东方财富相关端点已出现一次性推送连接失败或临时限流；基金/资金流等能力在真实环境中可能不稳定，应避免重试刷请求。
- `finance` 为新浪财务摘要的累计口径；不等于单季数据；不同公司/行业指标值可能为空。
- 正式归档已写入 AKShare 真实数据。（2026-12-17 第 27 轮更新）`hot` 与 `fundFlow` 的 AKShare 真实记录此前因东方财富 push2 限流缺失；限流冷却到期后经受控 CLI `aggregate hot --source akshare`（新增 20 条，批次 `batch-20261217T110230225Z-79886dae`）与 `aggregate fundFlow --source akshare`（新增 3 条，批次 `batch-20261217T110242422Z-75d6d654`）一次成功写入，未绕过限流；至此 **83/83 个能力均有 open-licensed 真实记录**（`check` → 8537 条 / 92 文件 / v2 8484 / legacy 53 / dup 2655 / errors 0）。synthetic 与真实数据同时存在可能产生冲突，属于多源差异。

## 5. 后续计划

1. 待东方财富限流恢复后，重新小流量验证 `fundFlow`（不重复刷请求）。
2. 其他候选数据源（东方财富、新浪财经、腾讯财经、baostock、国家统计局、中国人民银行、上交所、深交所）仍需各自许可/授权与接口确认。
3. 所有真实调用必须小流量、遵守底层来源限流；不得绕过验证码、登录、访问控制，不得将数据公开发布或再分发。

## 6. 2026-12-16 升级：AKShare 1.20.78 → 1.20.81

### 6.1 官方文档站与发布信息分析

- 入口文档 <https://akshare.akfamily.xyz/index.html> 标题为 **AKShare 1.20.81 文档**（页面标注最后更新 2026-12-16）；介绍为基于 Python 的开源财经数据接口库，覆盖股票、期货、期权、基金、债券、外汇、宏观经济等近 1000 个数据接口，返回带中文列名的 pandas DataFrame。站点结构：入门（快速入门/安装/接口检索/AKTools MCP/常见问题/项目概览）、数据字典（股票/期货/期权/债券/公募基金/指数/宏观等）、进阶（策略回测/量化指标/量化平台/AKTools HTTP API/相关文章）、项目（更新日志/迁移说明/贡献指南/致谢与声明）。
- PyPI（<https://pypi.org/pypi/akshare/json>）最新版 **1.20.81**（wheel 上传时间 2026-12-16T09:42:22Z），License MIT，Requires-Python `>=3.11.5`。本机仍为 1.20.78，是本轮升级目标。
- 官方更新日志 1.20.79–1.20.81 的实质内容：
  - **1.20.79**：仅文档。说明 `futures_inventory_99` 的苹果/PTA 上游停更（苹果停在 2026-05-29、PTA 停在 2025-11-19），接口代码未变。
  - **1.20.80**：`fund_reits_spot_em` 改为逐页获取（东方财富 REITs 已增至 103 只，旧实现写死 pz=100 漏 3 只）；`fund_reits_hist_em` / `fund_reits_hist_min_em` 的代码-市场对照表同步修复；`futures_roll_yield` 同时指定 `symbol1`/`symbol2` 时按给定合约计算，不再被持仓量最大的两个合约覆盖。
  - **1.20.81**：新增 `stock_gpzy_pledge_ratio_chinaclear(date='')`（中国证券登记结算有限责任公司-股票质押比例；全 A 股、每周公布，自 2018-03-09 起，date 为空自动取最近有数据日期；数据源 biz.chinaclear.cn 导出的 Excel）。
- 本轮已实现能力均未使用 `fund_reits_*`、`futures_roll_yield`、`futures_inventory_99` 或新增的 `stock_gpzy_pledge_ratio_chinaclear`；升级对现有 79 个能力无破坏性接口变动。

### 6.2 升级执行

- 命令：`python -m pip install --upgrade akshare==1.20.81`（Python 3.14.2），成功；`pip list` 前后对比仅 `akshare: 1.20.78 -> 1.20.81`，依赖版本无变化。
- 兼容性核对：对 `scripts/akshare_bridge.py` 中实际调用的 89 个 `ak.*` 函数，在升级前后分别用 `inspect.signature` 快照对比：89/89 存在、签名 0 处变化；`dir(ak)` 公开属性 989 → 990（仅新增 1 个：新接口）。因此 Provider / bridge 代码无需修改。

### 6.3 升级后小流量实测（2026-12-16，真实 bridge，不写归档）

| 能力/调用 | 结果 |
|---|---|
| bridge `hist_tx`（`sh600519`，2026-12-01 至 2026-12-16，未复权） | ok，`akshare_version=1.20.81`，12 行，末行 2026-12-16 |
| `AKShareProvider.fetch("quote", {code:"sh600519", limit:2})` | 2 行，`data_status=open-licensed` |
| `AKShareProvider.fetch("finance", {code:"sh600519", limit:2})` | 54 行（2 个报告期 × 27 个非空指标长表） |
| `AKShareProvider.fetch("lhb", {limit:2})` | 2 行（2026-12-16 龙虎榜明细） |
| `AKShareProvider.fetch("fundHoldings", {date:"2026-09-30", limit:2})` | 2 行（首条 sz300308 中际旭创） |

### 6.4 新接口 1.20.81 `stock_gpzy_pledge_ratio_chinaclear` 探测（不接入）

- 实调 `ak.stock_gpzy_pledge_ratio_chinaclear()` 失败：`KeyError: '股票代码'`。定位：函数内部 `_latest_value_date()` 返回 `20261212`，导出文件可下载（HTTP 200、xlsx、约 130KB、工作表「股票质押信息」）；但上游 Excel 结构为「第 1 行标题、第 2 行空行、第 3 行表头」，而 1.20.81 的解析用 `header=1`（把第 2 行空行当表头），重命名后不存在「股票代码」列。
- 结论：属于 AKShare 1.20.81 新接口与上游当前文件格式不匹配；本轮**不接入**新能力、不修改第三方库源码、不手改数据；后续可等待 AKShare 上游修复后再评估是否新增 `equityPledge*` 相关能力。

### 6.5 验证

- `npm test`：升级时 **163/163 通过**（升级前基线为 159/163，4 项失败均因新增第 79 个能力 `fundHoldings` 后未重新生成 API 文档/数据字典；执行 `npm run api:docs` 与 `npm run data:docs` 后全部通过，未修改测试断言）；补齐限流与 `fundHoldingsDetail` 后当前基线 **174/174 通过**（新增开发模式开关、东财间隔、buffettIndex 与 equityBondSpread 测试）。
- `npm run api:docs:check`、`npm run data:docs:check`：exit 0。
- `node tools/academic_data_ops.js check`：`ok=true`，归档错误 0；告警为 append-only 重复快照（非损坏）；升级当时归档 7736 条、79 个能力（升级过程未执行 `aggregate`）；后续本轮新增 `fundHoldingsDetail`、`buffettIndex` 后当前为 7799 条、84 文件、81 个能力。
- 未验证：未对 79 个能力全部做 1.20.81 实盘复验（仅 4 个代表能力 + 1 次 bridge 直调）。
- 证据报告：`reports/akshare-upgrade-20261216.md`。

### 6.6 限流防护优化（2026-12-16，2026-12-17 增强，不重试、不绕过）

- 升级后小流量复测：`fundFlow`（`sh600519`，`limit=2`）与 `hot`（`category=stock`，`limit=2`）均可返回；但随后立即执行的 `aggregate fundFlow --source akshare` 再次触发 `Push2RateLimitError`（来源提示：当前 IP 被临时限流，首次限流一般约 5 分钟后恢复，等待期间不要重复调用东方财富行情接口）。因此限流处理的目标是**减少无效请求、避免加剧限流**，而不是绕过限制。
- 在 `src/akshare_bridge.js` 增加保守的限流防护：
  1. **进程内串行队列**：同一 Node 进程内 AKShare bridge 调用依次执行，不再并发启动多个 Python 子进程；**相同 action+params 的并发在途请求合并为同一个 Promise**，只启动一次 Python（2026-12-17 开发优化），不缓存已完成结果、不改变 ProviderService 的 TTL 缓存语义。
  2. **最小启动间隔**：相邻两次 bridge 启动默认间隔 250ms（`AKSHARE_MIN_INTERVAL_MS`，0–10000ms）；**东方财富 action 额外默认间隔 1000ms**（`AKSHARE_EASTMONEY_MIN_INTERVAL_MS`，0–60000ms），进一步降低连续调用东财的频率，非东财 action 不受该额外间隔影响。
  3. **限流信号识别**：识别 `Push2RateLimitError`、`HTTP 429`、`Too Many Requests`、`rate limit`、`请求过于频繁`、`限流` 等错误；识别到限流时**不自动重试**。
  4. **冷却而非重试**：触发限流后默认冷却 300 秒（`AKSHARE_COOLDOWN_MS`，0–3600000ms；依据东方财富“首次限流一般约 5 分钟”的提示）；冷却期内直接返回 `AKSHARE_RATE_LIMITED` 与剩余秒数，不发起请求。
  5. **作用域隔离（2026-12-17 扩大为东财域）**：识别为 `push2` 或来自东方财富 action 的限流冷却**全部东方财富 action**（`fund_flow_individual`、`hot_rank`、`fund_holdings`、`fund_holdings_detail`、龙虎榜/公告/财报/基金持仓等共 45 个，见 `src/akshare_bridge.js` 的 `EASTMONEY_ACTIONS`）；新浪、同花顺、腾讯、乐咕、交易所、巨潮、中证等非东财 action 不受影响，仍可继续聚合。非东方财富的限流信号按 `global` 冷却处理。旧的 `push2` 冷却状态文件按 `eastmoney` 兼容读取。
  6. **跨进程冷却状态**：冷却状态写入 `logs/akshare_rate_limit.json`（`AKSHARE_RATE_LIMIT_STATE` 可覆盖路径，设为 `off` 可关闭；只包含 scope/until/reason 与时间，不含任何数据）。后续 CLI 进程在冷却期内快速跳过，不会因重复启动进程而反复请求来源；该文件属于运行时状态，不属于 `data/` 归档。
  7. **开发模式东财开关（2026-12-17）**：设置环境变量 `AKSHARE_SKIP_EASTMONEY=1`（或 `true`，测试/代码可传 `options.skipEastmoney`）时，所有东方财富 action 立即返回 `AKSHARE_EASTMONEY_DISABLED`，不启动 Python、不访问任何来源；新浪/同花顺/腾讯/乐咕/交易所/巨潮/中证等非东财 action 不受影响。该开关默认关闭；开发调试前端/接口时可开启以完全避免东财调用。
  8. **错误信息作用域标签**：限流错误中的范围标签为 `eastmoney（东方财富）` 或 `global（全局）`，与实际冷却范围一致。
- 新增 `test/akshare_bridge.test.js`（注入 fake spawn，不访问网络）覆盖：限流信号识别、限流冷却、东方财富作用域隔离（push2 触发时同时阻塞其它东财 action、非东财 action 仍放行）、串行与最小间隔、相同请求在途合并、跨进程冷却状态持久化；`npm test` 当前基线 **174/174 通过**（原 163 项 + 8 项限流/去重/开发开关/东财间隔测试 + 1 项 fundHoldingsDetail + 1 项 buffettIndex + 1 项 equityBondSpread 测试）。
- 合规说明（2026-12-16 当时）：该机制只是降低自身请求频率、尊重来源限流提示并快速失败；不修改第三方库、不更换 IP/代理、不伪造请求头、不绕过验证码/访问控制，也不自动重试限流请求。**2026-12-26 用户明确要求接入已购合法商业 Egress Pool 后，出口调度改为 §15；仍保留串行/最小间隔，且不绕过验证码/登录，不重试同一被限节点。**

## 7. 2026-12-17 新增备用通道：`akshare_sina`（新浪 `stock_zh_a_hist_sina`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`、同一项目许可范围），给 `quote`/`kline` 增加第二条上游通道，用于 `SourceRouter` 自动切换与真实交叉校验；**不新增外部数据许可**。

### 7.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `hist_sina` → `ak.stock_zh_a_hist_sina(symbol, period, start_date, end_date, adjust)`；`ALLOWED_ACTIONS` 现共 **84 个 action**（覆盖 83 个能力，另含备用通道使用的 `hist_sina` 与 `financial_analysis_em`）。
- `src/akshare_provider.js`：新增 `AKShareSinaProvider`（provider id `akshare_sina`，`name="akshare_sina"`、`authorization="open-licensed"`、`authorizationRef="licenses/akshare/LICENSE.md"`）；仅实现 `quote`/`kline`。
  - `_history` 调 `hist_sina`，固定 `period=daily`；周/月线由 `resampleRows` 按自然周/月本地聚合（与 `akshare` 腾讯通道同一逻辑）；复用 `normalizeHistoryRows`（volume 股→手 ÷100、turnover 比例→% ×100、amount 元）。
  - `quote`：未复权（adjust=""）、默认 5 条按日期倒序、`limit` 1–30；字段 `date/open/high/low/close/volume/amount/turnover`。
  - `kline`：`adjust=qfq`、`period=day/week/month`、`count` 1–100 默认 5；字段 `date/open/high/low/close/volume/amount`；`adj_note="AKShare stock_zh_a_hist_sina adjust=qfq"`。
- `config/data_sources.json`：登记 `akshare_sina`（`enabled=true`、`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`provider_class=AKShareSinaProvider`、capabilities `quote`/`kline`）。来源统计：总数 **25**、已启用 **16**（含 synthetic）、待授权 8、排除 1、requested_external 24。
- `config/source_policy.json`：`order`/`crosscheck` 的 `quote`/`kline` 在 `akshare` 之后加入 `akshare_sina`；新增 `field_tolerances`（`volume`/`amount` `rel_tol=1e-4`、`turnover` `abs_tol=0.01`）以容忍不同上游的舍入差异；`SourceRouter.crossCheck` 支持字段级容差。

### 7.2 实测（2026-12-17，小流量、只读、不写归档）

- 原始值对比 `sh600519` 2026-12-16：腾讯 `stock_zh_a_hist_tx` volume 2,820,900 股 / amount 4,272,482,900 元 / turnover 0.23%；新浪 `stock_zh_a_hist_sina` volume 2,820,869 股 / amount 4,272,482,854 元 / turnover 0.22565%；open/high/low/close 完全一致（1521.11 / 1528.85 / 1503.88 / 1514.02）。
- `SourceRouter.crossCheck("quote", {code:"sh600519", limit:3}, {sources:["akshare","akshare_sina"]})` → `ok=true`、`consistent=true`、`overlap_keys=3`、`matched_keys=3`、`compared_fields=24`、`agreed_fields=24`、`discrepancies_count=0`。
- CLI `crosscheck kline --sources akshare,akshare_sina --params '{"code":"sh600519","period":"day","count":5}'`（PowerShell 需 `\"` 转义）→ exit 0、`consistent=true`、`overlap_keys=5`、`matched_keys=5`、`compared_fields=35`、`discrepancies_count=0`（qfq 日线，耗时约 4.3 秒）。
- CLI `fetch quote --sources ghost,akshare_sina --params '{"code":"sh600519","limit":2}'` → exit 0、`source=akshare_sina`、`fallback_used=true`（`ghost` 记 `SOURCE_NOT_AVAILABLE` 并跳过，随后 `akshare_sina` 成功 2 行）。
- 严格 1e-6 容差（`fieldTolerances: {}`）可复现 `volume`/`turnover` 2 项舍入差异 → 说明默认行为是把已知舍入差异按字段容差处理，价格等字段仍保持 1e-6 严格比较。

### 7.3 测试与限制

- 测试：`test/akshare_sina.test.js` 5 项（元数据/许可校验、quote 单位换算排序、kline 周月聚合与 qfq、非法参数/不支持能力/非法代码不调 bridge、bridge 失败映射、与 `AKShareProvider` 的自动切换与字段容差交叉校验）+ `test/source_router.test.js` 12 项；`npm test` **196/196 通过**；`api:docs:check`、`data:docs:check` exit 0；`check` `ok=true`（归档 7855 条 / 83 个能力，errors 0，warnings 2589 为 append-only 重复快照）。
- 限制：新浪历史接口文档提示「大量抓取容易封 IP」→ 只做小流量按需调用，不重试、不绕过限流；`akshare_sina` 仅覆盖 `quote`/`kline`；`quote` 的 volume/amount/turnover 存在上游舍入差异；东财 push2 仍可能限流。已提供 opt-in 的容灾聚合：`aggregate <capability> --failover` 按 `config/source_policy.json` 的 `order` 自动切换并只归档实际成功源的数据（`attempts/fallback_used` 写入 `aggregation_log.jsonl`）；不带 `--failover` 的 `aggregate` 仍为原全源聚合 + conflicts 语义。

## 8. 2026-12-17 新增财务指标备用通道：`akshare_em`（东方财富 `stock_financial_analysis_indicator_em`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md` 与同一学术用途确认），为 `finance` 增加第二条真实通道，用于 `SourceRouter` 自动切换与交叉校验；**不新增外部数据许可**。

### 8.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `financial_analysis_em` → `ak.stock_financial_analysis_indicator_em(symbol, indicator="按报告期")`，支持可选 `fields` 裁剪返回列；`ALLOWED_ACTIONS` 现共 **84 个 action**。
- `src/akshare_provider.js`：新增 `AKShareEmProvider`（provider id `akshare_em`，`authorization="open-licensed"`、`authorizationRef="licenses/akshare/LICENSE.md"`）；仅实现 `finance`：`symbol` 由项目代码转为 `600519.SH` 形式，`indicator="按报告期"`，按 `REPORT_DATE` 取最近 `limit`（1–12，默认 4）个报告期，输出与主通道相同的 4 字段长表 `report_period/metric/value/unit`（`code` 在 `data.code`）。
- 指标映射 **18 个**（与主通道新浪 `stock_financial_abstract` 口径逐一核对 sh600519 2026-09-30/2026-06-30 数值一致）：`EPSJB→eps`、`EPSXS→diluted_eps`、`BPS→bvps`、`MGJYXJJE→ocf_per_share`、`MGWFPLR→undistributed_profit_per_share`、`TOTALOPERATEREVE→total_revenue`、`PARENTNETPROFIT→net_profit`、`KCFJCXSYJLR→net_profit_deducted`、`TOTALOPERATEREVETZ→revenue_growth`、`PARENTNETPROFITTZ→net_profit_growth`、`ROEJQ→roe`、`XSJLL→net_margin`、`XSMLL→gross_margin`、`LD→current_ratio`、`SD→quick_ratio`、`ZCFZL→debt_to_assets`、`TOAZZL→asset_turnover`、`CHZZL→inventory_turnover`。
- 未覆盖的 10 个主通道指标（备用通道输出不含）：`net_profit_total`、`total_equity`、`operating_cash_flow`、`operating_cost`、`roa`（口径不同：东财 `ZZCJLL` 与新浪潮 `总资产报酬率` 数值不一致）、`period_expense_ratio`、`operating_margin`、`equity_multiplier`（口径不同）、`debt_to_equity`（口径不同）、`goodwill`。**因此 `akshare_em` 是降级备用通道：主源失败时可返回 18 个通用指标，不是 28 个指标的完全等价替代。**
- `config/data_sources.json`：登记并启用 `akshare_em`（provider_class `AKShareEmProvider`，capabilities `["finance"]`，同一许可文件）。来源统计：总数 **26**、已启用 **17**（含 synthetic）、待授权 8、排除 1、requested_external 25。
- `config/source_policy.json`：`finance` 的 `order`/`crosscheck` 改为 `["akshare","akshare_em","baostock","adata","efinance"]`；`akshare_em` 位于主源 `akshare` 之后、其他待授权候选之前。
- `src/akshare_bridge.js`：`financial_analysis_em` 纳入 `EASTMONEY_ACTIONS`（东财域：额外最小间隔 1000ms、限流冷却作用域、`AKSHARE_SKIP_EASTMONEY=1` 开发开关）。

### 8.2 实测（2026-12-17，小流量、只读、不写归档）

- `SourceRouter.crossCheck("finance", {code:"sh600519", limit:2}, {sources:["akshare","akshare_em"]})`：`ok=true`、`consistent=true`、`overlap_keys=36`、`matched_keys=36`、`compared_fields=144`、`agreed_fields=144`、`discrepancies_count=0`、`only_in_source={akshare:18, akshare_em:0}`；`sources`：akshare 54 行（2 期×27 指标，商誉为空不写入）、akshare_em 36 行（2 期×18 指标），耗时约 4.3 秒。
- 口径核对样例（sh600519，2026-09-30）：`EPSJB=51.53`=`基本每股收益`；`ROEJQ=24.47`=`净资产收益率(ROE)`；`XSMLL=89.581093798` vs `毛利率 89.581093`；`TOTALOPERATEREVE=133283652508.95`=`营业总收入`；`PARENTNETPROFIT=64467425981.95`=`归母净利润`；其余一致指标见上映射。默认 1e-6 容差下均通过（东财数值精度更高，新浪为 6 位小数）。
- 注入 bridge 的测试验证 `akshare` 失败时自动切换到 `akshare_em`（attempts：akshare 失败 → akshare_em 成功）。

### 8.3 测试与限制

- 新增 `test/akshare_em.test.js` 3 项（元数据/18 指标映射/周期截断、非法参数与 bridge 失败映射、与主通道交叉校验及自动切换）；`npm test` **199/199 通过**（更新了 sources/admin/http_api/mcp 中"已启用/请求外部源"计数：17/25）。
- 限制：`finance` 备用仅 18/28 指标（降级）；东财 F10 属东方财富域，受冷却约束，只小流量按需调用；不修改第三方库、不绕过限流；未把自动切换接入默认聚合（需显式 `--failover`）。

## 9. 2026-12-17 新增指数成分备用通道：`akshare_csindex`（中证指数官网 `index_stock_cons_csindex`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`），为 `indexConstituent` 增加中证指数官网成分名单通道，作为成员级降级备用与交叉校验参照；**不新增外部数据许可**。

### 9.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `index_constituents_csindex` → `ak.index_stock_cons_csindex(symbol)`；`ALLOWED_ACTIONS` 现共 **84 个 action**。
- `src/akshare_provider.js`：新增 `AKShareCsindexProvider`（id `akshare_csindex`，同一 `authorizationRef`，仅实现 `indexConstituent`）：
  - index 参数经 `normalizeIndexCode`（默认 `sh000300`，即 symbol `000300`）；limit 1–500 默认 300；
  - 映射 `成分券代码` → `code`（`normalizeCode`：6 开头→sh、0/3 开头→sz 等）、`成分券名称` → `name`、`index_code` = 规范化指数代码；按 code 升序、去重、截断；
  - **快照字段全部为 null**：`price/change_pct/pe_ttm/pb/market_cap/float_market_cap/turnover_rate`；`data.degraded=true` 与 `degraded_note` 标明"仅成分成员、降级备用"。
- `config/data_sources.json`：新增并启用 `akshare_csindex`（`provider_class=AKShareCsindexProvider`，capabilities `["indexConstituent"]`，同一许可）。来源统计：total **27**、enabled **18**（含 synthetic）、pending 8、excluded 1、requested_external **26**。
- `config/source_policy.json`：`indexConstituent` 的 `order`/`crosscheck` = `["akshare","akshare_csindex","baostock","adata"]`；新增顶层 `fields` 映射：`{"indexConstituent":["index_code","code","name"]}`，只比较成员字段。
- `src/source_router.js`：`crossCheck` 支持字段筛选（`options.fields` 或 policy `fields[capability]`；输出 `fields_filter`/`compared_field_names`；传 `fields=[]` 取消筛选）；`loadSourcePolicy` 读取并校验 `fields`。

### 9.2 实测（2026-12-17，小流量、只读、不写归档）——发现真实差异

`crossCheck("indexConstituent", {index:"sh000300", limit:300}, {sources:["akshare","akshare_csindex"]})`（policy fields 过滤，仅比较 index_code/code/name）：

- `ok=true`、**`consistent=false`**、`overlap_keys=216`、`matched_keys=212`、`compared_fields=648`、`agreed_fields=644`、`discrepancies_count=4`、`only_in_source={akshare:84, akshare_csindex:84}`；两源各 300 行。
- 4 处差异均为 `name` 字符串：`XD伊利股` vs `伊利股份`、`XD光大证` vs `光大证券`、`京东方Ａ` vs `京东方A`、`新 和 成` vs `新和成`（新浪侧含除息标记/全角字母/空格）。
- **更重要的发现**：两源成分名单仅 216/300 重叠，各 84 只仅在单边。截至 2026-12-16，新浪 `index_stock_cons_sina` 名单与中证官网 `index_stock_cons_csindex` 名单不一致（可能新浪名单未随最新调样更新；以中证官网最新公布为准）。这属于真实数据差异，交叉校验如实标记 `consistent=false`，不能当一致处理。
- 不筛选（`fields=[]`）比较全部 10 字段：`compared_fields=2160`、`discrepancies_count=1516`（7 个快照字段 × 216 重叠键的 `null_mismatch` 1512 条 + 4 处名称差异），说明成员级校验必须用字段过滤，且 `akshare_csindex` 只能做成员字段的降级备用。

### 9.3 测试与限制

- 新增 `test/akshare_csindex.test.js` 4 项（成员映射/快照 null/排序去重截断；非法指数/不支持能力/bridge 失败；带 fields 过滤的成员交叉校验 vs 不带过滤时快照 null_mismatch；主源失败回退到 `akshare_csindex` 降级输出）；`npm test` **203/203 通过**（sources/admin/http_api/mcp 的来源计数更新为 27/18/26）。
- 限制：`akshare_csindex` 仅成员字段，不可替代含行情快照的主通道；当前主通道（新浪）与中证官网名单存在 84 只成分差异；**用户 2026-12-17 决定：研究用指数成分统一以官方 `indexMembership` 为准；`indexConstituent`（新浪，含行情快照）仅作参考/快照用途，不再作为成员权威；两者交叉校验仍如实返回 `consistent=false`（已知差异，不隐藏）**；未把自动切换接入默认聚合（需 `aggregate --failover`，且降级输出会带 null 快照字段）；未写正式归档。

## 10. 2026-12-17 新增新闻备用频道：`akshare_news_ths`（同花顺 `stock_news_global_ths`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`），为 `news` 增加同花顺全球财经直播备用 feed，主通道（东财 `stock_news_global_em`）失败时自动切换；**不新增外部数据许可**。

### 10.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `global_news_ths` → `ak.stock_news_global_ths()`（列：标题/内容/发布时间/链接）；`ALLOWED_ACTIONS` 现共 **84 个 action**。
- `src/akshare_provider.js`：新增 `AKShareNewsProvider`（id `akshare_news_ths`，同一 `authorizationRef`，仅实现 `news`）：
  - `发布时间`（`YYYY-MM-DD HH:MM:SS`，北京时间）→ ISO `YYYY-MM-DDTHH:MM:SS+08:00`（也接受已带时区的 ISO）；`标题`→`title`（空标题行跳过）；`内容`→`summary`；`链接`→`url`；`source="ths"`；`time` 无效的行跳过；按时间倒序、limit 1–100 默认 5；输出字段与主通道一致 `time/title/source/url/summary`。
- `config/data_sources.json`：新增并启用 `akshare_news_ths`（`provider_class=AKShareNewsProvider`，capabilities `["news"]`，同一许可）。来源统计：total **28**、enabled **19**（含 synthetic）、pending 8、excluded 1、requested_external **27**。
- `config/source_policy.json`：仅新增 `order.news = ["akshare","akshare_news_ths"]`；**不配置 `crosscheck.news`**（不同媒体快讯条目通常不同，键 `time|title` 几乎不重叠，逐条一致性比对无意义）。
- `tools/academic_data_ops.js` `healthcheck`：对"只有 `order` 无 `crosscheck` 且可用源 ≥2"的能力报告 `failover_only`（不发起网络、不计入 multi_source/ok）；汇总新增 `failover_only` 计数。

### 10.2 实测（2026-12-17，小流量、只读、不写归档）

- CLI `fetch news --sources ghost,akshare_news_ths --params '{"limit":3}'` → exit 0、`ok=true`、`source=akshare_news_ths`、`fallback_used=true`、rows=3；attempts：`ghost` `SOURCE_NOT_AVAILABLE` → `akshare_news_ths` ok rows=3。首行：`time="2026-12-17T00:52:55+08:00"`、`title="OpenAI高管讨论春季IPO计划"`、`source="ths"`、`url="https://news.10jqka.com.cn/20261217/c682964141.shtml"`、含完整 `summary`。
- `healthcheck --capabilities news --json` → exit 1、`ok=false`、`summary={"total":1,"multi_source":0,"single_source":0,"no_source":0,"failover_only":1,...}`、`results[0]={status:"failover_only",available_sources:["akshare","akshare_news_ths"]}`（无 crosscheck，不宣称一致、不调用网络）。
- 注入 bridge 的测试验证：`akshare`（东财 global_news，fake）失败 → 自动切换 `akshare_news_ths`（attempts：[akshare 失败, akshare_news_ths ok]，`fallback_used=true`）。

### 10.3 测试与限制

- 新增 `test/akshare_news_ths.test.js` 3 项；`test/source_health.test.js` 增至 5 项（新增 failover_only 用例）；`npm test` **211/211 通过**（sources/admin/http_api/mcp 的来源计数更新为 28/19/27）。
- 限制：`news` 是 **failover-only**（自动切换可用，但不做逐条交叉校验；新闻属性/时效不同，不建议当作等价内容替换）；`akshare_news_ths` 仅 news；同花顺公开页面仅小流量按需调用，不重试不绕过限流；未写正式归档；未把自动切换接入默认聚合（需 `--failover`，`news` 在清单位于 order 中）。

## 11. 2026-12-17 新增官方指数成分名单能力：`indexMembership`（中证 `index_stock_cons_csindex`）

背景：2026-12-17 交叉校验发现主通道 `indexConstituent`（新浪 `index_stock_cons_sina`，成分+盘中快照）与中证指数官网名单仅 216/300 重叠（各 84 只单边），新浪名单很可能滞后。为提供权威、带日期的官方名单，新增第 **83** 个能力 `indexMembership`（中证指数官网口径），不改变现有 `indexConstituent` 的字段契约。

### 11.1 实现

- `src/catalog.js`：新增能力 `indexMembership`（label「指数成分名单（中证）」、domain「指数」），字段 9 个：`trade_date`（日期 YYYY-MM-DD）、`index_code`、`index_name`、`index_name_en`、`code`（带市场前缀）、`name`、`name_en`、`exchange`、`exchange_en`；key `trade_date|index_code|code`；默认参数 `{index:"000300", limit:300}`；全部 CAPABILITY_IDS 由 82 → **83**。
- `src/akshare_provider.js`：`CAPABILITIES` 增加 `indexMembership`；新增 `_fetchIndexMembership`（复用 `index_constituents_csindex` action，`index` 接受 `000300` 或 `sh000300` 等，limit 1–500 默认 300；映射中文字段→上述 9 字段；按 code 升序、去重；`INDEX_MEMBERSHIP_FIELDS`）。`AKShareProvider` 现覆盖全部 83 个能力。
- `src/synthetic_provider.js`：能力列表加入 `indexMembership`（与 CAPABILITY_IDS 同序，紧随 `indexWeights`）并补充 2 行合成样例（`data_status="sample"`）。
- `src/aggregator.js`：`keyFor("indexMembership", …)` = `trade_date|index_code|code`。
- `scripts/akshare_bridge.py`：`call_index_constituents_csindex` 将 `日期` 列规范化为 `YYYY-MM-DD`（原 `to_json` 输出 epoch 毫秒导致 `trade_date=null`；已修复并实测）。action 数保持 **84**（复用既有 action）。
- `config/data_sources.json`：`akshare` 的 capabilities 列表追加 `indexMembership`（其余来源/许可不变）。
- 测试：`test/catalog.test.js`、`test/ops.test.js`、`test/http_api.test.js`、`test/mcp.test.js`、`test/admin.test.js`、`test/provider.test.js`、`test/akshare.test.js`、`test/sources.test.js` 的能力数/列表断言由 82 更新为 83（未删断言）；`test/akshare_csindex.test.js` 新增 1 项 `indexMembership` 映射测试（9 字段/排序去重/limit/非法 index）；`src/integrity.js`、`api/openapi.js`、`api/server.js`、`mcp/server.js`、`tools/generate_api_docs.js` 文案与生成文档同步为 83 个能力；重新生成 `docs/api/openapi.json`、`docs/api/capabilities.md`、`docs/data-dictionary.md`、`docs/data-dictionary.json`。
- 文档：`AGENTS.md`、`README.md`、`SKILL.md`、`docs/data-architecture.md`（能力表新增行）、`docs/source-coverage.md`、`docs/data-sources.md`、`docs/information-architecture.md`、`docs/public-data-sources.md`、`docs/source-resilience.md`、`docs/api/*.md` 同步 83 个能力。

### 11.2 实测（2026-12-17，小流量、只读）

- CLI `fetch indexMembership --sources akshare --params '{"index":"000300","limit":3}'` → exit 0、`source=akshare`、rows=3；row0：`{"trade_date":"2026-12-16","index_code":"000300","index_name":"沪深300","index_name_en":"CSI 300","code":"sh600000","name":"浦发银行","name_en":"Shanghai Pudong Development Bank Co Ltd","exchange":"上海证券交易所","exchange_en":"Shanghai Stock Exchange"}`。
- 说明：`indexMembership` 与 `indexConstituent`（新浪）：两者名单不一致（见第 9 节；官方名单 300 只 vs 新浪 216 重叠）；`indexMembership` 是官方口径成员名单（带日期），`indexConstituent` 保留新浪成分+行情快照（10 字段）；`indexWeights` 为官方权重（最新权重日期 2026-11-30）。
- 限制：`indexMembership` 仅由 `akshare` 提供（单一 provider，`source_policy.json` 未配置其 order/crosscheck）；无权重与行情字段；合成样例仅 2 行；已于 2026-12-17 正式聚合：`aggregate indexMembership --source akshare --json` → exit 0，新增 **300 条**（文件 `data/indexMembership/2026-12-16.jsonl`，batch `batch-20261216T171916469Z-c0576d31`；open-licensed、结构 v2、authorization_ref=`licenses/akshare/LICENSE.md`）；归档 manifest 能力 82→83、记录 8197。

### 11.3 验证

- `npm test`：**224/224 通过**；`npm run api:docs:check`、`npm run data:docs:check` exit 0；`node tools/academic_data_ops.js check` ok=true（83 个能力 synthetic 契约全部通过；正式归档 8197 条 / 83 个能力；indexMembership 300 条）。

## 12. 2026-12-17 新增分红派息备用/交叉校验通道：`akshare_dividend_cninfo`（巨潮资讯 `stock_dividend_cninfo`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`），为 `dividend` 增加巨潮资讯「分红派息-实施方案」官方公告通道，与主通道（东财 `stock_fhps_detail_em`）按 `code|report_period` 交叉校验、主通道失败时自动切换（降级输出）；**不新增外部数据许可**。

### 12.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `dividend_cninfo` → `ak.stock_dividend_cninfo(symbol)`（列：实施方案公告日期/分红类型/送股比例/转增比例/派息比例/股权登记日/除权日/派息日/股份到账日/实施方案分红说明/报告时间）；`ALLOWED_ACTIONS` 共 **85 个 action**。
- `src/akshare_provider.js`：新增 `AKShareDividendCninfoProvider`（id `akshare_dividend_cninfo`，同一 `authorizationRef`，仅实现 `dividend`）：
  - `report_period`：由 `报告时间` 解析——`2025年报`/`2025年度`→2025-12-31；`2025三季报`→2025-09-30；`半年报/中报`→06-30；`一季报`→03-31；无法解析的行跳过；
  - 有值字段：`report_period`、`bonus_share_ratio`（送股比例）、`transfer_share_ratio`（转增比例）、`cash_dividend_ratio`（派息比例，元/10股）、`cash_dividend_desc`（实施方案分红说明）、`record_date`（股权登记日）、`ex_dividend_date`（除权日）、`latest_notice_date`（实施方案公告日期；与主通道「最新公告日期」一致）；
  - 其余字段为 null：`earnings_disclosure_date`、`bonus_total_ratio`、`dividend_yield`、`eps`、`bvps`、`capital_reserve_per_share`、`undistributed_profit_per_share`、`net_profit_yoy`、`total_shares`、`plan_notice_date`（巨潮为实施方案公告日，不是预案公告日，故不冒充）、`progress`；`data.degraded=true` + `degraded_note`；
  - 同一报告期多条时保留实施方案公告日期最新者；按 report_period 倒序，limit 1–100 默认 8；字段顺序同 `DIVIDEND_FIELDS`（19 个）。
- `config/data_sources.json`：新增并启用 `akshare_dividend_cninfo`（`provider_class=AKShareDividendCninfoProvider`，capabilities `["dividend"]`，同一许可）。来源统计：total **29**、enabled **20**（含 synthetic）、pending 8、excluded 1、requested_external **28**。
- `config/source_policy.json`：`order.dividend` 与 `crosscheck.dividend` = `["akshare","akshare_dividend_cninfo"]`；`fields.dividend = ["report_period","bonus_share_ratio","transfer_share_ratio","cash_dividend_ratio","record_date","ex_dividend_date","latest_notice_date"]`（仅比较两源共同可比的 7 个字段）。
- 测试：新增 `test/akshare_dividend_cninfo.test.js` 4 项（映射/报告期解析/null/去重/排序/limit；非法能力与 bridge 失败映射；policy fields 过滤 crossCheck 一致 vs strict 时 20 条 null_mismatch；主源失败切换至降级通道）；更新 sources/admin/http_api/mcp 来源计数断言（29/20/28）；`package.json` 加入测试；重新生成 API 文档与数据字典。

### 12.2 实测（2026-12-17，小流量、只读、不写归档）

- CLI `crosscheck dividend --json`（缺省 policy：sources=`akshare,akshare_dividend_cninfo`，params `{code:"sh600519", limit:8}`）→ **exit 0**、`ok=true`、**`consistent=true`**、`overlap_keys=6`、`matched_keys=6`、`compared_fields=42`、`agreed_fields=42`、`discrepancies_count=0`、`only_in_source={akshare:2, akshare_dividend_cninfo:2}`（主通道多出 2 条预案/预披露；巨潮多出 2 条更早年的实施方案）；`fields_filter` = 上述 7 字段；两源各 8 行。
- 报告期/数值抽样（sh600519）：2025-12-31 两源现金分红比例均为 280.2423 元/10股、股权登记日 2026-06-25、除权日 2026-06-26、实施/最新公告日 2026-06-22；2025-09-30 均为 239.57、登记日 2025-12-18、除权日 2025-12-19、公告日 2025-12-11。主通道多出的为 2026-09-30（10派256.00元实施分配）与 2026-06-30（预披露）；巨潮仅有实施方案公告。
- CLI `fetch dividend --sources ghost,akshare_dividend_cninfo --params '{"code":"sh600519","limit":3}'` → **exit 0**、`source=akshare_dividend_cninfo`、`fallback_used=true`、rows=3、`degraded=true`；首行 `report_period=2025-12-31, cash_dividend_ratio=280.2423, record_date=2026-06-25, ex_dividend_date=2026-06-26, latest_notice_date=2026-06-22, cash_dividend_desc="10派280.2423元(含税)"`。
- strict 模式（`fields=[]`，不筛选）时同一对数据出现 20 条 `null_mismatch`（10 个主通道非空字段 × 2 键在降级通道为 null；送股/转增比例两源同为 null 视为一致），说明必须按 `fields.dividend` 仅比较共同字段。

### 12.3 限制与合规

- 与 `akshare` 共用 `licenses/akshare/LICENSE.md` 与同一用户确认范围；不新增外部数据许可；仅小流量按需调用，不重试不绕过限流。
- 该通道仅覆盖巨潮「分红派息-实施方案」公告：不含预案/预披露、每股指标、股息率、总股本、方案进度等；`plan_notice_date` 故意置 null（巨潮只有实施方案公告日，已映射到 `latest_notice_date`）；`bonus_total_ratio` 置 null（不自行加总）；`progress` 置 null；输出 `degraded=true`。
- 自动切换/交叉校验仅覆盖 policy 配置的 `dividend`；未改变既有 `aggregate` 默认行为；本轮未写正式归档。
- 验证：`npm test` **224/224 通过**；`npm run api:docs:check`、`npm run data:docs:check` exit 0。

## 15. 2026-12-26 Egress Pool 逐请求接入（东财 push2 生产改造）

### 15.1 背景与边界

- 本项目此前对东财 action 的限流策略是：触发后冷却整个 eastmoney 范围 300 秒、不重试；但 2026-12-24 的 `logs/akshare_rate_limit.json` 记录到 `fund_flow_batch` 的 push2 `RemoteDisconnected`，5 分钟后仍可能再次撞限。用户明确要求把这部分生产链路改接到 **已购商业代理 Egress Pool**（`D:\egress-pool`，公网 `https://egress.lifanjie.cn`）的青果 30 分钟动态 IP。
- 接入仍保留：Node bridge 串行队列、全局最小间隔 250ms、东财最小间隔 1000ms；不修改请求参数/URL/请求头，不绕过验证码或登录，不抓未授权源。限流节点由 Egress Pool 自己冷却（动态节点 `upstream_rejected` 冷却到 `expires_at`），不会再把全东财 action 一起冷却 5 分钟。

### 15.2 实现（Node + Python）

- 新增 `src/akshare_egress.js`：解析 `AKSHARE_EGRESS_*` 环境；action scope 默认 `eastmoney`（可写 `all` 或逗号列表）；把 URL、业务 Key、lease JSON、池超时放进 Python 子进程环境，不写当前进程的 `HTTP_PROXY`、不打印 Key 或 `proxy_url`。
- 新增 `scripts/akshare_egress.py`：每次底层 HTTP 请求向 Egress Pool `POST /v1/proxies/lease`，把下一次请求的 `proxies` 显式设为新租约；回写 `/v1/proxies/{node_id}/report`：
  - HTTP 403/429、`Push2RateLimitError`/`RateLimitError`、`Push2RateLimitError: data empty` 顶层兜底 → `upstream_rejected`；
  - 超时 → `timeout`；连接/代理错误 → `connect_error`；2xx–4xx（非 403/429）→ `success`；5xx 保持中性；
  - 安装到 `akshare.utils.http` 的 `request`、`Session.request`，以及存在时的 `curl_request`/`CurlSession.request`；因此 AkShare 内部分页/重试的每次 HTTP 请求都会重新领租约。bridge 里 `fund_flow_minute`、`fund_flow_batch` 的直接 `requests.get` 也走同一 helper。
  - `EGRESS_UNAVAILABLE`（池空/503）保留为 `AKSHARE_EGRESS_UNAVAILABLE`，不会伪装成限流，也不会偷偷回直连 IP。
- 修改 `src/akshare_bridge.js`：
  - 只对 scope 命中的 action 注入 Egress 环境；egress 模式忽略历史遗留的 `eastmoney` 范围冷却，但 `global` 冷却仍阻断；
  - egress 限流不写全局冷却；可按 `AKSHARE_EGRESS_MAX_ATTEMPTS`（默认 2，1–5）整 action 重试，重试之间仍走最小间隔；非 egress 的旧行为完全保留；
  - 新增错误码 `AKSHARE_EGRESS_CONFIG` / `AKSHARE_EGRESS_UNAVAILABLE`，便于 SourceRouter failover 和监控区分“配置错/池空”。
- 修改 `scripts/akshare_bridge.py`：初始化时按环境安装 Egress；顶层捕获 rate-limit 时对最后租用节点补写 `upstream_rejected`；Egress 无租约不被两个 push2 直接调用的异常包装吞掉。
- 2026-12-26 第二轮补齐：`etf_nav_history`（`fund_open_fund_info_em`，天天基金/东财接口）此前漏在 `EASTMONEY_ACTIONS` 外，eastmoney scope 下不会走 Egress；现已加入 `EASTMONEY_ACTIONS`，并新增注入测试。新浪/腾讯/同花顺/交易所等非东财 action 的 scope 不变。
- 2026-12-26 21:10 左右生产发布 `591218e` 后，以 API 进程同一 `AKSHARE_EGRESS_*` 环境实测
  `etf_nav_history`：`egress_enabled=true`、`scope_is_eastmoney=true`、`config_error=null`，
  真实 bridge 调用 `ok=true, rows=3561, source=akshare.fund_open_fund_info_em`；未打印或落盘凭据。

### 15.3 生产环境变量（2026-12-26 已启用）

```dotenv
AKSHARE_EGRESS_ENABLED=1
AKSHARE_EGRESS_URL=https://egress.lifanjie.cn
AKSHARE_EGRESS_API_KEY=<Egress Pool 业务 Key，仅写 /etc/academic-research/egress.env，权限 600>
AKSHARE_EGRESS_ACTION_SCOPE=eastmoney
AKSHARE_EGRESS_MAX_ATTEMPTS=2
AKSHARE_EGRESS_LEASE_REQUEST='{"country":"CN","protocols":["http"],"sources":["commercial_list"],"providers":["qingguo"]}'
AKSHARE_EGRESS_POOL_TIMEOUT_MS=5000
```

- **2026-12-26 16:50 已激活**：用户提供青果 `Authkey`/`Authpwd` 后，先写入 `/etc/egress-pool/qingguo.env`（600 root）并验证 `/channels`，池中已导入青果隧道转发节点（`summary.total_nodes=1, available_now=1`）；再写 `/etc/academic-research/egress.env`（600 root，`AKSHARE_EGRESS_ENABLED=1`）并 `systemctl restart academic-research-api`，4 worker 正常。
- **systemd EnvironmentFile 注意**：`AKSHARE_EGRESS_LEASE_REQUEST` 的 JSON 值必须用单引号包住（`KEY='{"..."}'`）；否则 systemd 会削掉 JSON 的双引号，Node 解析时报 `AKSHARE_EGRESS_LEASE_REQUEST 不是合法 JSON`。上述语法已写入生产并在进程环境中验证。
- 激活后实查：`fund_flow_minute sh600519` → ok，240 行、约 1.25 秒；`fund_flow_batch sh600519,sz000001` → ok，2 行、约 1.44 秒；两次均经 Egress Pool。`/opt/academic-research/logs/akshare_rate_limit.json` mtime 未更新（没有新增全局限流冷却）。
- 实际青果账户购买的是“固定时长动态 + 隧道转发”：`/query` 的 `data` 是 list `[{server, distinct}]`，没有 deadline；节点 `expires_at=null`、`metadata.dynamic_tunnel=true`，到期换 IP 由青果云端负责。故本账户的 `expired/expiring_soon` 为 0；300 秒普通节点冷却仍适用；`--track-expiry` 只对带 deadline 的任务 shape 强制。
- 未启用时 `AKSHARE_EGRESS_ENABLED` 缺失/0，所有代码路径与原行为一致；`deploy/academic-research-api.service` 使用可选 `EnvironmentFile=-/etc/academic-research/egress.env`。
- 本轮访问优化：`scripts/akshare_egress.py` 对同线程租约/回写复用 HTTP/1.1 控制连接（4 秒空闲后关闭），直连池地址且不继承 `HTTP_PROXY`；池返回 429/503 时透传 `Retry-After`，Node bridge 按租约配置隔离退避。非东财子进程会清除全部 `AKSHARE_EGRESS_*` 环境变量，避免凭据和代理开关串入其他 action。

### 15.4 测试（离线，不访问真实东财/青果）

- 新增 `test/akshare_egress.test.js`：配置解析/默认 scope/禁用/非法 JSON；并用 `test/akshare_egress_harness.py` 启动本地假 Egress Pool，验证每个 HTTP 原语分别领租约、success/429/异常 outcome、顶层 rate-limit 兜底、`requests_get` helper，以及在真实 `akshare.utils.http`（1.20.81）上 `request_with_retry(fresh_session=True)` 也能被拦截并携带 proxies。
- 新增 `test/akshare_bridge.test.js` 4 项：仅东财 action 注入 Egress 环境；egress 限流重试且不写全局冷却；旧 eastmoney 冷却不阻断 egress 重试且成功后返回；配置无效不 spawn。原 8 项未改。
- 本轮 `npm test` **592/592 通过**（基线 585 + 7 项新增）；`node --check src/akshare_bridge.js`、`node --check src/akshare_egress.js`、`python -m py_compile scripts/akshare_egress.py scripts/akshare_bridge.py` exit 0。未改变数据归档，`node tools/academic_data_ops.js check --json` 通过（详见本轮报告）。
- 第二轮补充：`test/akshare_bridge.test.js` 的 Egress 注入断言新增 `etf_nav_history`（并保留非东财 `index_pe` 不注入的负例）；全量 `npm test` **606 pass / 0 fail**。本轮新增连接复用、Retry-After 退避和环境隔离测试，详见 `docs/plan-egress-client.md`。

## 13. 2026-12-17 新增股东户数备用/交叉校验通道：`akshare_shareholder_cninfo`（巨潮资讯 `stock_hold_num_cninfo`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`），为 `shareholderCount` 增加巨潮资讯「股东户数」官方通道，与主通道（东财 `stock_zh_a_gdhs_detail_em`）按 `code|report_period` 交叉校验、主通道失败时自动切换（降级输出）；**不新增外部数据许可**。

### 13.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `shareholder_count_cninfo` → `ak.stock_hold_num_cninfo(date=YYYYMMDD)`（列：证券代码/证券简称/变动日期/本期股东人数/上期股东人数/股东人数增幅/本期人均持股数量/上期人均持股数量/人均持股数量增幅）；`变动日期` 规范化为 `YYYY-MM-DD`；`ALLOWED_ACTIONS` 共 **86 个 action**。
- `src/akshare_provider.js`：新增 `AKShareShareholderCninfoProvider`（id `akshare_shareholder_cninfo`，同一 `authorizationRef`，仅实现 `shareholderCount`）：
  - 参数：`code`（默认 sh600519）、`date`（YYYYMMDD 或 YYYY-MM-DD；缺省为当前北京时间最近已结束季度末：1–3 月→上年 12-31、4–6 月→03-31、7–9 月→06-30、10–12 月→09-30；2026-12-17 缺省 `20260930`）、`limit` 1–100 默认 8（每次实际至多 1 条）；
  - 巨潮接口按 `date` 返回全市场（20260930：5271 行），Provider 内按 `证券代码`===`code` 六位码过滤、`变动日期` 校验 `YYYY-MM-DD`；
  - 有值字段：`report_period`（变动日期）、`holder_count`（本期股东人数）、`prev_holder_count`（上期股东人数）、`holder_change_pct`（股东人数增幅，%）、`avg_hold_shares`（本期人均持股数量，股）；
  - 其余 8 个字段为 null：`notice_date`、`holder_change`（不自行用两期差值派生）、`avg_hold_value`、`total_market_cap`、`total_shares`、`shares_change`、`shares_change_reason`、`price_change_pct`；`data.degraded=true` + `degraded_note`；`data.date` 为实际查询的 YYYYMMDD；
  - 字段顺序同 `SHAREHOLDER_COUNT_FIELDS`（13 个）；`units` 声明 holder_count/prev_holder_count 户、holder_change_pct %、avg_hold_shares 股。
- `config/data_sources.json`：新增并启用 `akshare_shareholder_cninfo`（`provider_class=AKShareShareholderCninfoProvider`，capabilities `["shareholderCount"]`，同一许可）。来源统计：total **30**、enabled **21**（含 synthetic）、pending 8、excluded 1、requested_external **29**。
- `config/source_policy.json`：
  - `order.shareholderCount` 与 `crosscheck.shareholderCount` = `["akshare","akshare_shareholder_cninfo"]`；
  - `fields.shareholderCount = ["report_period","holder_count","prev_holder_count","holder_change_pct","avg_hold_shares"]`；
  - `field_tolerances` 新增 `avg_hold_shares: {rel_tol: 1e-4, abs_tol: 0.5}`、`holder_change_pct: {abs_tol: 0.01}`（容忍巨潮源端舍入：人均持股显示为整数股、增幅两位小数）。
- 测试：新增 `test/akshare_shareholder_cninfo.test.js` 5 项（映射/缺省季度末/按代码过滤/null；非法日期/能力与 bridge 失败；policy fields 过滤 crossCheck 一致 vs strict null_mismatch；主源失败切换；舍入容差：policy 下一致 vs `fieldTolerances:{}` 显式 2 处 number_mismatch）；更新 sources/admin/http_api/mcp 来源计数断言（30/21/29）；`package.json` 加入测试；重新生成 API 文档与数据字典。

### 13.2 实测（2026-12-17，小流量、只读、不写归档）

- CLI `crosscheck shareholderCount --json`（缺省 policy：`akshare,akshare_shareholder_cninfo`，`{code:"sh600519", limit:8}`）：
  - **加入容差前（默认 1e-6）**：`ok=true`、**`consistent=false`**、`overlap_keys=1`、`matched_keys=0`、`compared_fields=5`、`agreed_fields=3`、`discrepancies_count=2`：`avg_hold_shares` 4490.816344786（东财）vs 4491（巨潮，整数股）；`holder_change_pct` -6.0862876344 vs -6.09（巨潮两位小数）——均为源端展示精度/舍入差异。
  - **加入字段级容差后**：**exit 0**、`consistent=true`、`overlap_keys=1`、`matched_keys=1`、`compared_fields=5`、`agreed_fields=5`、`discrepancies_count=0`、`only_in_source={akshare:7, akshare_shareholder_cninfo:0}`（主通道 8 行、巨潮仅 1 行——每季度日期单独调用）；两源 key `sh600519|2026-09-30`；共同值：holder_count=278364、prev_holder_count=296404、report_period=2026-09-30。
  - 严格模式（`fieldTolerances:{}`）可复现 2 处 `number_mismatch`（测试覆盖）。
- CLI `fetch shareholderCount --sources ghost,akshare_shareholder_cninfo --params '{"code":"sh600519","limit":2}'` → **exit 0**、`source=akshare_shareholder_cninfo`、`fallback_used=true`、rows=1、`degraded=true`；首行 `{"report_period":"2026-09-30","holder_count":278364,"prev_holder_count":296404,"holder_change_pct":-6.09,"avg_hold_shares":4491,"notice_date":null,"holder_change":null,"avg_hold_value":null,"total_market_cap":null,"total_shares":null,"shares_change":null,"shares_change_reason":null,"price_change_pct":null}`。
- CLI `healthcheck --capabilities shareholderCount --json` → **exit 0**、`ok=true`、`multi_source=1 consistent=1`（overlap=1、compared=5、discrepancies=0）。

### 13.3 限制与合规

- 与 `akshare` 共用 `licenses/akshare/LICENSE.md` 与同一用户确认范围；不新增外部数据许可；仅小流量按需调用，不重试不绕过限流。
- 该通道每次按 `date` 拉取**全市场**（约 5271 行）后过滤单只股票，只返回指定变动日期的 1 条；缺省日期是最近已结束季度末（不是实时最新披露日）；如需历史多期需分别调用或显式传 date；`limit` 只影响上限（实际 ≤1 条）。
- 降级：仅 5 个字段有值，其余 8 个为 null；不派生 `holder_change`（绝对户数）以免与主通道「股东户数-增减」口径/舍入不一致；`notice_date` 等字段缺失。
- 交叉校验仅比较 `fields.shareholderCount` 的 5 个字段，并对 `avg_hold_shares`/`holder_change_pct` 应用上述舍入容差（已在 policy 显式记录，可由 `fieldTolerances:{}` 复现严格差异）；未改变既有默认 `aggregate` 行为；本轮未写正式归档。
- 验证：`npm test` **224/224 通过**；`npm run api:docs:check`、`npm run data:docs:check` exit 0。

## 14. 2026-12-17 新增新浪行业板块备用频道：`akshare_sector_sina`（新浪 `stock_sector_spot(indicator="新浪行业")`）

目的：在 AKShare 既有学术许可范围内（同一 `licenses/akshare/LICENSE.md`），为 `sector` 增加新浪行业板块实时快照备用频道，主通道（同花顺行业 `stock_board_industry_summary_ths` + 行业名称代码）失败时自动切换（降级输出）；**不新增外部数据许可**。因行业分类与代码口径不同且无主力资金，**只做 failover-only、不配置 crosscheck**。

### 14.1 实现

- `scripts/akshare_bridge.py`：白名单新增 action `sector_spot_sina` → `ak.stock_sector_spot(indicator="新浪行业")`（列：label/板块/公司家数/平均价格/涨跌额/涨跌幅/总成交量/总成交额/股票代码/个股-涨跌幅/个股-当前价/个股-涨跌额/股票名称；49 个新浪行业板块）；`ALLOWED_ACTIONS` 共 **87 个 action**。
- `src/akshare_provider.js`：新增 `AKShareSectorSinaProvider`（id `akshare_sector_sina`，同一 `authorizationRef`，仅实现 `sector`）：
  - 映射：`code` ← `label`（如 new_mtc，新浪行业代码，非同花顺板块代码）、`name` ← `板块`、`change_pct` ← `涨跌幅`（%）、`total_amount` ← `总成交额`（元）、`avg_price` ← `平均价格`（元）、`leader` ← `股票名称`、`leader_price` ← `个股-当前价`（元）、`leader_pct` ← `个股-涨跌幅`（%）；
  - `main_flow`、`main_flow_pct`（主力资金净额/净占比）为 null；`up_count`、`down_count`（涨跌家数）为 null；`data.degraded=true` + `degraded_note`；
  - 按 `change_pct` 倒序、limit 1–200 默认 20；字段顺序同 `SECTOR_FIELDS`（12 个）；`units` 声明 %/元。
- `config/data_sources.json`：新增并启用 `akshare_sector_sina`（`provider_class=AKShareSectorSinaProvider`，capabilities `["sector"]`，同一许可）。来源统计：total **31**、enabled **22**（含 synthetic）、pending 8、excluded 1、requested_external **30**。
- `config/source_policy.json`：`order.sector = ["akshare","akshare_sector_sina","adata","qstock"]`；**删除 `crosscheck.sector`**（原候选 akshare/adata/qstock 均未启用或口径不同；新浪行业分类与同花顺不同，键 `code|name` 无法逐条对齐）。
- 测试：新增 `test/akshare_sector_sina.test.js` 3 项（元数据与映射/排序/limit/缺主力字段；不支持能力与 bridge 失败映射；`sector` failover-only 策略 + `akshare`→`akshare_sector_sina` 自动切换）；更新 sources/admin/http_api/mcp 来源计数断言（31/22/30）；`package.json` 加入测试；重新生成 API 文档与数据字典。

### 14.2 实测（2026-12-17，小流量、只读、不写归档）

- CLI `fetch sector --sources ghost,akshare_sector_sina --params '{"limit":3}' --json` → **exit 0**、`source=akshare_sector_sina`、`fallback_used=true`、rows=3、`degraded=true`；attempts：`ghost` `SOURCE_NOT_AVAILABLE` → `akshare_sector_sina` ok；前三行（按涨跌幅倒序）：
  - 摩托车 `new_mtc`：change_pct=1.6464601108、main_flow=null、total_amount=1554066053、avg_price=11.3183333333、leader=千里科技、leader_pct=10.065、up_count=null；
  - 机械行业 `new_jxhy`：change_pct=1.1905504187、main_flow=null、total_amount=67690409061；
  - 次新股 `new_stock`：change_pct=1.0899926127、main_flow=null、total_amount=39148663741。
- CLI `healthcheck --capabilities sector --json` → **exit 1**、`ok=false`、`failover_only=1`、`available_sources=["akshare","akshare_sector_sina"]`（无 crosscheck，不调用网络、不宣称多源一致）。

### 14.3 限制与合规

- 与 `akshare` 共用 `licenses/akshare/LICENSE.md` 与同一用户确认范围；不新增外部数据许可；仅小流量按需调用，不重试不绕过限流。
- 新浪行业分类 49 个、同花顺行业分类不同，code 为新浪 label；不可把新浪板块与同花顺板块逐条比较；`main_flow`/`main_flow_pct`、`up_count`/`down_count` 为 null；仅用于失败自动切换。
- 未改变既有默认 `aggregate` 行为；本轮未写正式归档。
- 验证：`npm test` **224/224 通过**；`npm run api:docs:check`、`npm run data:docs:check` exit 0。
