"use strict";

/**
 * AKShare Provider（优先数据源；仅本人非商业学术研究使用，不公开/不再分发）。
 *
 * 通过本机 Python + akshare 的受控 bridge 调用：
 * - quote: stock_zh_a_hist_tx（腾讯源，未复权；limit 默认 5）
 * - kline: stock_zh_a_hist_tx（腾讯源，qfq；period=day/week/month，count 默认 5）
 *
 * 许可与数据声明：licenses/akshare/LICENSE.md（MIT 代码 + 仅学术研究、不可商用声明）。
 * 不包含 API Key/Token；所有调用遵守底层来源限流，不绕过验证码/访问控制。
 */

const { DataProvider, ProviderError } = require("./provider");
const { runAkshareBridge } = require("./akshare_bridge");

const LICENSE_REF = "licenses/akshare/LICENSE.md";
const DISCLAIMER = "AKShare 数据仅用于本人非商业学术研究，不构成投资建议；不得公开或再分发。许可与数据声明：licenses/akshare/LICENSE.md";
const QUOTE_FIELDS = ["date", "open", "high", "low", "close", "volume", "amount", "turnover"];
const KLINE_FIELDS = ["date", "open", "high", "low", "close", "volume", "amount", "turnover"];
const FINANCE_FIELDS = ["report_period", "metric", "value", "unit"];
const FINANCE_METRICS = [
  ["total_revenue", "营业总收入", "元"],
  ["net_profit", "归母净利润", "元"],
  ["eps", "基本每股收益", "元"],
  ["roe", "净资产收益率(ROE)", "%"],
  ["gross_margin", "毛利率", "%"],
  ["debt_to_assets", "资产负债率", "%"],
  ["current_ratio", "流动比率", "倍"],
  ["quick_ratio", "速动比率", "倍"],
  ["operating_cost", "营业成本", "元"],
  ["net_profit_total", "净利润", "元"],
  ["net_profit_deducted", "扣非净利润", "元"],
  ["total_equity", "股东权益合计(净资产)", "元"],
  ["operating_cash_flow", "经营现金流量净额", "元"],
  ["bvps", "每股净资产", "元"],
  ["roa", "总资产报酬率(ROA)", "%"],
  ["net_margin", "销售净利率", "%"],
  ["period_expense_ratio", "期间费用率", "%"],
  ["operating_margin", "营业利润率", "%"],
  ["revenue_growth", "营业总收入增长率", "%"],
  ["net_profit_growth", "归属母公司净利润增长率", "%"],
  ["diluted_eps", "稀释每股收益", "元"],
  ["ocf_per_share", "每股经营现金流", "元"],
  ["equity_multiplier", "权益乘数", "倍"],
  ["debt_to_equity", "产权比率", "%"],
  ["inventory_turnover", "存货周转率", "次"],
  ["asset_turnover", "总资产周转率", "次"],
  ["undistributed_profit_per_share", "每股未分配利润", "元"],
["goodwill", "商誉", "元"],
["operating_revenue_per_share", "每股营业收入", "元"],
["cash_flow_per_share", "每股现金流", "元"],
["enterprise_free_cash_flow_per_share", "每股企业自由现金流量", "元"],
["shareholder_free_cash_flow_per_share", "每股股东自由现金流量", "元"],
["total_operating_revenue_per_share", "每股营业总收入", "元"],
["capital_reserve_per_share", "每股资本公积金", "元"],
["surplus_reserve_per_share", "每股盈余公积金", "元"],
["retained_earnings_per_share", "每股留存收益", "元"],
["roic", "投入资本回报率", "%"],
["receivables_turnover", "应收账款周转率", "次"],
["receivables_days", "应收账款周转天数", "天"],
["inventory_days", "存货周转天数", "天"],
["current_assets_turnover", "流动资产周转率", "次"],
["accounts_payable_turnover", "应付账款周转率", "次"],
];
const FUNDFLOW_FIELDS = [
  "date", "main_net", "small_net", "medium_net", "large_net", "super_large_net",
  "close", "pct_change", "main_net_ratio", "super_large_net_ratio",
  "large_net_ratio", "medium_net_ratio", "small_net_ratio",
"total_net", "retail_net", "main_net_5d", "main_net_10d", "main_net_20d",
];
const LHB_FIELDS = [
  "date", "code", "name", "reason", "net_buy", "close", "pct_change",
  "lhb_buy", "lhb_sell", "lhb_amount", "market_amount", "net_buy_ratio",
  "amount_ratio", "turnover_rate", "float_market_cap", "interpret",
  "after_1d", "after_2d", "after_5d", "after_10d",
];
const MACRO_FIELDS = ["indicator", "period", "value", "unit"];
const MACRO_META = [
  ["gdp_absolute", "亿元"],
  ["gdp_yoy", "%"],
  ["cpi_yoy", "%"],
  ["cpi_mom", "%"],
  ["pmi_manufacturing", "指数"],
  ["pmi_manufacturing_yoy", "%"],
  ["pmi_non_manufacturing", "指数"],
  ["pmi_non_manufacturing_yoy", "%"],
  ["ppi", "指数"],
  ["ppi_yoy", "%"],
  ["ppi_cumulative", "指数"],
  ["m2", "亿元"],
  ["m2_yoy", "%"],
  ["m2_mom", "%"],
  ["m1", "亿元"],
  ["m1_yoy", "%"],
  ["m1_mom", "%"],
  ["m0", "亿元"],
  ["m0_yoy", "%"],
  ["m0_mom", "%"],
  ["new_credit", "亿元"],
  ["new_credit_yoy", "%"],
  ["new_credit_mom", "%"],
  ["new_credit_cumulative", "亿元"],
  ["new_credit_cumulative_yoy", "%"],
  ["lpr_1y", "%"],
  ["lpr_5y", "%"],
  ["fiscal_revenue", "亿元"],
  ["fiscal_revenue_yoy", "%"],
  ["fiscal_revenue_mom", "%"],
  ["fiscal_revenue_cumulative", "亿元"],
  ["fiscal_revenue_cumulative_yoy", "%"],
  ["tax_revenue", "亿元"],
  ["tax_revenue_yoy", "%"],
  ["tax_revenue_qoq", "%"],
  ["fixed_asset_investment", "亿元"],
  ["fixed_asset_investment_yoy", "%"],
  ["fixed_asset_investment_mom", "%"],
  ["fixed_asset_investment_cumulative", "亿元"],
  ["retail_sales", "亿元"],
  ["retail_sales_yoy", "%"],
  ["retail_sales_mom", "%"],
  ["retail_sales_cumulative", "亿元"],
  ["retail_sales_cumulative_yoy", "%"],
  ["industrial_value_added_yoy", "%"],
  ["industrial_value_added_cumulative_yoy", "%"],
];
const NEWS_FIELDS = ["time", "title", "source", "url", "summary"];
const SECTOR_FIELDS = [
  "code", "name", "change_pct", "main_flow", "main_flow_pct",
  "total_amount", "up_count", "down_count", "avg_price", "leader", "leader_price", "leader_pct",
];
const HOT_FIELDS = ["rank", "code", "name", "heat", "change_pct", "price", "change_amount"];
const TRADE_CALENDAR_FIELDS = [
  "date", "is_open", "is_last_of_week", "is_last_of_month", "is_last_of_quarter", "is_last_of_year",
];
const TECHNICAL_FIELDS = [
  "date", "close", "ma5", "ma10", "ma20", "ma60", "ema12", "ema26",
  "macd_dif", "macd_dea", "macd_hist", "kdj_k", "kdj_d", "kdj_j",
  "rsi6", "rsi12", "rsi24", "boll_upper", "boll_mid", "boll_lower",
  "bias6", "bias12", "bias24", "wr6", "wr10",
  "ma30", "ma120", "ma250", "ema50", "rsi2",
  "bbi", "psy", "psy_ma", "cci_14", "obv",
  "sar", "pdi", "mdi", "adx", "adxr", "ar", "br", "vr", "vr_ma",
  "trix", "trix_ma", "dpo", "dpo_ma", "ene", "ene_upper", "ene_lower",
  "dma_ddd", "dma_ama",
  "code",
  "chip_profit_rate", "chip_avg_cost", "chip_concentration_90", "chip_concentration_70",
];
const SHAREHOLDER_COUNT_FIELDS = [
  "report_period", "notice_date", "holder_count", "prev_holder_count", "holder_change",
  "holder_change_pct", "avg_hold_value", "avg_hold_shares", "total_market_cap",
  "total_shares", "shares_change", "shares_change_reason", "price_change_pct",
];
const TOP_SHAREHOLDER_FIELDS = [
  "report_period", "holder_scope", "rank", "shareholder_name", "holder_nature",
  "share_class", "shares", "holding_ratio", "share_change", "share_change_text", "change_ratio",
];
const DIVIDEND_FIELDS = [
  "report_period", "earnings_disclosure_date", "bonus_total_ratio", "bonus_share_ratio",
"transfer_share_ratio", "cash_dividend_ratio", "total_cash_dividend", "cash_dividend_desc", "dividend_yield",
  "eps", "bvps", "capital_reserve_per_share", "undistributed_profit_per_share",
  "net_profit_yoy", "total_shares", "plan_notice_date", "record_date",
  "ex_dividend_date", "progress", "latest_notice_date",
];
const SUSPENSION_FIELDS = [
  "date", "code", "name", "suspend_date", "suspend_until",
  "suspend_period", "suspend_reason", "market", "expected_resume_date",
];
const INDEX_CONSTITUENT_FIELDS = [
  "index_code", "code", "name", "price", "change_pct",
  "pe_ttm", "pb", "market_cap", "float_market_cap", "turnover_rate",
];
const INDEX_MEMBERSHIP_FIELDS = [
  "trade_date", "index_code", "index_name", "index_name_en",
  "code", "name", "name_en", "exchange", "exchange_en",
];
const INDEX_LIST_FIELDS = ["code", "name"];
const ETF_KLINE_HISTORY_FIELDS = ["time", "open", "high", "low", "close", "volume", "amount", "chg_pct_5d", "chg_pct_20d", "chg_pct_60d", "chg_pct_52w", "chg_pct_ytd", "return_1m", "return_3m", "return_6m", "return_1y", "return_3y", "ytd_return", "max_drawdown_1m", "max_drawdown_3m", "max_drawdown_6m", "max_drawdown_1y", "max_drawdown_3y", "max_drawdown_ytd", "amount_avg_w", "amount_avg_m", "amount_avg_q", "amount_avg_y"];
const MINUTE_FIELDS = ["code", "time", "price", "volume", "amount"];
const SECTOR_LIST_FIELDS = ["code", "name", "categories"];
const FLASH_FIELDS = ["id", "time", "title", "content", "url"];
const ETF_THS_SPOT_FIELDS = ["seq","fund_code","fund_name","current_unit_nav","current_cumulative_nav","prev_unit_nav","prev_cumulative_nav","growth_value","growth_rate","redemption_status","purchase_status","latest_trade_date","latest_unit_nav","latest_cumulative_nav","fund_type","query_date"];
const FINANCE_INDICATOR_FIELDS = ["report_date", "diluted_eps", "weighted_eps", "adjusted_eps", "deducted_eps", "bvps_before_adjustment", "bvps_after_adjustment", "operating_cashflow_per_share", "capital_reserve_per_share", "undistributed_profit_per_share", "gross_margin", "net_margin", "weighted_roe", "roe", "dividend_payout_ratio", "main_profit_proportion", "total_asset_turnover", "inventory_turnover", "receivables_turnover", "current_ratio", "quick_ratio", "debt_to_assets", "total_assets"];
const ETF_PCF_FIELDS = ["fund_code", "trade_date", "creation_unit", "nav_per_unit", "cash_difference", "estimated_cash_difference", "component_market_value", "security_code", "security_name", "market_code", "quantity", "cash_substitute_flag", "purchase_premium_rate", "redemption_discount_rate", "purchase_substitute_amount", "redemption_substitute_amount", "creation_redemption_cash"];
const FINANCE_KEY_INDICATOR_FIELDS = ["report_date", "report_name", "report_period", "quarter_name", "metric_name", "value", "single", "yoy", "mom", "single_yoy"];
const FINANCE_SHEET_FIELDS = ["report_date", "report_name", "report_period", "quarter_name", "metric_name", "value", "single", "yoy", "mom", "single_yoy"];
const INDUSTRY_PE_FIELDS = ["change_date", "industry_classification", "industry_level", "industry_code", "industry_name", "company_count", "included_company_count", "total_market_cap_static", "net_profit_static", "static_pe_weighted", "static_pe_median", "static_pe_arithmetic"];
const SEARCH_FIELDS = ["code", "name", "type"];
const STOCK_LIST_FIELDS = ["code", "name", "market", "listedDate", "industry", "sector"];
const BUYBACK_FIELDS = [
  "code", "name", "latest_price", "planned_price_cap", "planned_shares_min",
  "planned_shares_max", "planned_ratio_min", "planned_ratio_max",
  "planned_amount_min", "planned_amount_max", "start_date", "progress",
  "repurchased_price_min", "repurchased_price_max", "repurchased_shares",
  "repurchased_amount", "latest_notice_date",
];
const BLOCK_TRADE_FIELDS = [
  "date", "code", "name", "change_pct", "close_price", "trade_price",
  "premium_discount", "volume", "amount", "amount_float_ratio", "buyer", "seller",
];
const LIMIT_UP_FIELDS = [
  "date", "code", "name", "change_pct", "price", "amount",
  "float_market_cap", "total_market_cap", "turnover_rate", "seal_amount",
  "first_seal_time", "last_seal_time", "broken_count", "limit_stat",
  "streak", "industry",
];
const BROKEN_BOARD_FIELDS = [
  "date", "code", "name", "change_pct", "price", "limit_price", "amount",
  "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
  "first_seal_time", "broken_count", "limit_stat", "amplitude", "industry",
];
const RESTRICTED_RELEASE_FIELDS = [
  "date", "code", "shareholder_count", "release_shares", "actual_release_shares",
  "unreleased_shares", "actual_release_market_value", "total_market_cap_ratio",
  "float_market_cap_ratio", "pre_release_close", "share_type",
  "change_20d_before", "change_20d_after",
];
const IPO_REVIEW_FIELDS = [
  "company_name", "stock_short_name", "stock_code", "board", "review_date",
  "review_status", "committee", "lead_underwriter", "issue_shares",
  "planned_funding", "announcement_date", "listing_date",
];
const LHB_AGENCY_FIELDS = [
  "date", "code", "name", "close_price", "change_pct",
  "buyer_institution_count", "seller_institution_count",
  "institution_buy_amount", "institution_sell_amount", "institution_net_buy",
  "market_amount", "net_buy_ratio", "turnover_rate", "float_market_cap", "reason",
];
const LHB_ACTIVE_SEATS_FIELDS = [
  "date", "seat_name", "seat_code", "buy_stock_count", "sell_stock_count",
  "buy_amount", "sell_amount", "net_amount", "stocks_bought",
];
const LHB_SEATS_FIELDS = [
  "date", "code", "side", "rank", "seat_name", "buy_amount", "buy_ratio",
  "sell_amount", "sell_ratio", "net_amount", "reason",
];
const LHB_SEAT_RANK_FIELDS = [
  "period", "seat_name", "buy_count_1d", "avg_return_1d", "win_probability_1d",
  "buy_count_2d", "avg_return_2d", "win_probability_2d",
  "buy_count_3d", "avg_return_3d", "win_probability_3d",
  "buy_count_5d", "avg_return_5d", "win_probability_5d",
  "buy_count_10d", "avg_return_10d", "win_probability_10d",
];
const RESEARCH_REPORT_FIELDS = [
  "stock_code", "stock_name", "report_title", "rating", "institution",
  "report_count_1m", "forecast_year_1", "forecast_eps_1", "forecast_pe_1",
  "forecast_year_2", "forecast_eps_2", "forecast_pe_2",
  "forecast_year_3", "forecast_eps_3", "forecast_pe_3",
  "industry", "date", "pdf_url",
];
const CHINA_BOND_YIELD_FIELDS = [
  "curve_name", "date", "yield_3m", "yield_6m", "yield_1y", "yield_3y",
  "yield_5y", "yield_7y", "yield_10y", "yield_30y",
];
const CHINA_US_YIELD_FIELDS = [
  "date", "cn_yield_2y", "cn_yield_5y", "cn_yield_10y", "cn_yield_30y",
  "cn_yield_spread_10y2y", "cn_gdp_yoy",
  "us_yield_2y", "us_yield_5y", "us_yield_10y", "us_yield_30y",
  "us_yield_spread_10y2y", "us_gdp_yoy",
];
const LHB_STOCK_STATS_FIELDS = [
  "period", "code", "name", "close_price", "change_pct", "lhb_amount", "lhb_count",
  "institution_buy_amount", "institution_buy_count", "institution_sell_amount",
  "institution_sell_count", "institution_net_buy",
  "return_1m", "return_3m", "return_6m", "return_1y",
];
const LHB_TRADER_STATS_FIELDS = [
  "period", "seat_name", "lhb_amount", "lhb_count", "buy_amount", "buy_count",
  "sell_amount", "sell_count",
];
const ANNOUNCEMENT_FIELDS = ["code", "name", "title", "notice_type", "date", "url"];
const LIMIT_DOWN_FIELDS = [
  "code", "name", "change_pct", "price", "amount", "float_market_cap",
  "total_market_cap", "dynamic_pe", "turnover_rate", "seal_amount",
  "last_seal_time", "seal_amount_board", "consecutive_limit_down",
  "open_count", "industry",
];
const STRONG_POOL_FIELDS = [
  "code", "name", "change_pct", "price", "limit_price", "amount",
  "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
  "is_new_high", "volume_ratio", "limit_up_stats", "reason", "industry",
];
const PREVIOUS_LIMIT_UP_FIELDS = [
  "code", "name", "change_pct", "price", "limit_price", "amount",
  "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
  "amplitude", "previous_seal_time", "previous_streak", "limit_up_stats",
  "industry",
];
const COMPANY_PROFILE_FIELDS = [
  "code", "company_name", "english_name", "former_names", "short_name",
  "b_share_code", "b_share_name", "h_share_code", "h_share_name", "indices",
  "market", "industry", "legal_representative", "registered_capital_wan",
  "founded_date", "listed_date", "website", "email", "phone", "fax",
  "registered_address", "office_address", "postal_code", "main_business",
  "business_scope", "company_intro",
];
const BUSINESS_COMPOSITION_FIELDS = [
  "code", "report_date", "category_type", "composition", "revenue",
  "revenue_ratio", "cost", "cost_ratio", "profit", "profit_ratio",
  "gross_margin",
];
const ETF_SPOT_FIELDS = [
  "code", "name", "price", "change", "change_pct", "bid", "ask",
  "prev_close", "open", "high", "low", "volume", "amount",
];
const CONVERTIBLE_BOND_FIELDS = [
  "code", "name", "price", "change", "change_pct", "bid", "ask",
  "prev_close", "open", "high", "low", "volume", "amount", "ticktime",
];
const CONVERTIBLE_BOND_TERMS_FIELDS = [
  "code", "name", "subscription_date", "subscription_code",
  "subscription_limit", "stock_code", "stock_name", "stock_price",
  "conversion_price", "conversion_value", "bond_price",
  "conversion_premium_rate", "record_date", "allotment_per_share",
  "issue_size", "lottery_date", "lottery_rate", "listing_date",
  "credit_rating",
];
const SHARE_CAPITAL_FIELDS = [
  "code", "name", "change_date", "announcement_date", "change_reason",
  "total_shares", "tradable_shares", "restricted_shares",
  "rmb_ordinary_shares", "state_shares", "state_legal_person_shares",
  "domestic_legal_person_shares", "overseas_legal_person_shares",
  "natural_person_shares", "employee_shares", "senior_management_shares",
  "preferred_shares", "h_shares", "b_shares", "other_untradable_shares",
  "controlling_shareholder",
];
const VALUATION_FIELDS = ["code", "indicator", "date", "value", "unit"];
const CONTROLLER_HOLDINGS_FIELDS = [
  "code", "name", "change_date", "controller_name",
  "controlled_shares", "controlled_ratio", "direct_controller_name",
  "control_type",
];
const A_SHARE_SPOT_FIELDS = [
  "code", "name", "price", "change", "change_pct", "bid", "ask",
  "prev_close", "open", "high", "low", "volume", "amount", "ticktime",
"amplitude", "avg_price", "currency",
"bid2", "bid3", "bid4", "bid5", "ask2", "ask3", "ask4", "ask5",
"bid1_volume", "bid2_volume", "bid3_volume", "bid4_volume", "bid5_volume",
"ask1_volume", "ask2_volume", "ask3_volume", "ask4_volume", "ask5_volume",
"pe_dynamic", "float_market_cap", "limit_up", "limit_down", "volume_ratio", "bid_ask_diff",
];
const CONCEPT_SUMMARY_FIELDS = ["date", "concept_name", "driver_event", "leader_stock", "constituent_count"];
const BOARD_INDEX_FIELDS = ["board_type", "symbol", "date", "open", "high", "low", "close", "volume", "amount"];
const EARNINGS_FORECAST_FIELDS = [
  "report_date", "code", "name", "indicator", "forecast_change",
  "forecast_value", "forecast_change_pct", "forecast_reason",
  "forecast_type", "prior_year_value", "announcement_date",
];
const DISCLOSURE_SCHEDULE_FIELDS = [
  "report_date", "market", "code", "name", "first_appointment",
  "first_change", "second_change", "third_change", "actual_disclosure",
];
const EARNINGS_EXPRESS_FIELDS = [
  "report_date", "code", "name", "eps", "revenue",
  "revenue_last_year", "revenue_yoy", "revenue_qoq",
  "net_profit", "net_profit_last_year", "net_profit_yoy",
  "net_profit_qoq", "bvps", "roe", "industry", "announcement_date",
];
const EARNINGS_REPORT_FIELDS = [
  "report_date", "code", "name", "eps", "total_revenue",
  "revenue_yoy", "revenue_qoq", "net_profit", "net_profit_yoy",
  "net_profit_qoq", "bvps", "roe", "operating_cash_flow_per_share",
  "gross_margin", "industry", "announcement_date",
];
const EQUITY_PLEDGE_FIELDS = [
  "trade_date", "pledge_ratio_pct", "pledge_company_count", "pledge_count",
  "pledge_shares", "pledge_market_value", "hs300_index", "hs300_change_pct",
];
const EQUITY_PLEDGE_DETAIL_FIELDS = [
  "code", "name", "shareholder", "pledge_shares",
  "pledge_holdings_ratio", "pledge_total_ratio", "pledge_institution",
  "latest_price", "pledge_close_price", "estimated_liquidation_price",
  "pledge_start_date", "pledge_end_date", "status", "announcement_date",
];
const MANAGEMENT_HOLDINGS_FIELDS = [
  "code", "name", "person", "position", "share_type", "currency",
  "shares_before", "change_shares", "average_price", "shares_after",
  "reason", "change_date", "filing_date",
];
const MANAGEMENT_HOLDINGS_BSE_FIELDS = [
  "code", "name", "person", "position", "change_date",
  "change_shares", "shares_before", "shares_after", "average_price", "reason",
];
const MANAGEMENT_HOLDINGS_THS_FIELDS = [
  "code", "name", "change_date", "person", "relationship",
  "change_direction", "change_shares", "average_price",
  "remaining_shares", "change_channel",
];
const INSTITUTIONAL_RESEARCH_FIELDS = [
  "code", "name", "latest_price", "change_pct", "institution_count",
  "reception_mode", "reception_personnel", "reception_place",
  "reception_date", "announcement_date",
];
const INSTITUTIONAL_RESEARCH_DETAIL_FIELDS = [
  "code", "name", "latest_price", "change_pct", "institution",
  "institution_type", "researcher", "reception_mode",
  "reception_personnel", "reception_place", "research_date",
  "announcement_date",
];
const MARGIN_TRADING_FIELDS = [
  "trade_date", "code", "name", "financing_balance",
  "financing_buy", "financing_repay", "securities_lending_balance",
  "securities_lending_sell", "securities_lending_repay",
];
const MARGIN_SUMMARY_FIELDS = [
  "trade_date", "financing_balance", "financing_buy",
  "securities_lending_balance", "securities_lending_value",
  "securities_lending_sell", "margin_total_balance",
];
const NORTHBOUND_FLOW_FIELDS = [
  "trade_date", "net_buy", "buy_amount", "sell_amount",
  "cumulative_net_buy", "inflow", "balance", "holding_market_value",
  "leading_stock", "leading_stock_change_pct", "benchmark_index",
  "benchmark_change_pct", "leading_stock_code",
];
const NORTHBOUND_HOLDINGS_FIELDS = [
  "trade_date", "close_price", "change_pct", "holding_shares",
  "holding_market_value", "holding_ratio", "holding_change_shares",
  "holding_change_value", "holding_market_value_change",
];
const NORTHBOUND_HOLDINGS_DETAIL_FIELDS = [
  "trade_date", "close_price", "change_pct", "institution",
  "holding_shares", "holding_market_value", "holding_ratio",
  "market_value_change_1d", "market_value_change_5d", "market_value_change_10d",
];
const ETF_SHARES_FIELDS = ["trade_date", "code", "name", "etf_type", "fund_shares"];
const INDEX_WEIGHTS_FIELDS = [
  "trade_date", "index_code", "index_name", "index_name_en", "code",
  "name", "name_en", "exchange", "exchange_en", "weight",
];
const NEW_IPO_FIELDS = [
  "code", "name", "listing_date", "subscription_date", "issue_price",
  "total_issue_shares", "issue_pe", "online_win_rate", "lottery_result_date",
  "allotment_announcement_date", "payment_date", "online_subscription_limit",
  "online_issue_shares",
];
const SOUTHBOUND_STOCK_STATS_FIELDS = [
  "trade_date", "code", "name", "close_price", "change_pct",
  "holding_shares", "holding_market_value", "holding_ratio",
  "market_value_change_1d", "market_value_change_5d", "market_value_change_10d",
];
const MARKET_ACTIVITY_FIELDS = [
  "trade_date", "up_count", "limit_up_count", "real_limit_up_count",
  "st_limit_up_count", "down_count", "limit_down_count", "real_limit_down_count",
  "st_limit_down_count", "flat_count", "suspension_count", "activity_pct", "up_ratio",
];
const HIGH_LOW_STATS_FIELDS = [
  "universe", "trade_date", "close", "high20", "low20",
  "high60", "low60", "high120", "low120",
];
const MARKET_VALUATION_FIELDS = [
  "trade_date", "middle_pe_ttm", "average_pe_ttm", "middle_pe_lyr",
  "average_pe_lyr", "index_close", "q_all_middle_pe_ttm",
  "q_10y_middle_pe_ttm", "q_all_average_pe_ttm", "q_10y_average_pe_ttm",
  "q_all_middle_pe_lyr", "q_10y_middle_pe_lyr", "q_all_average_pe_lyr",
  "q_10y_average_pe_lyr",
];
const MARKET_PB_FIELDS = [
  "trade_date", "middle_pb", "equal_weight_average_pb", "index_close",
  "q_all_middle_pb", "q_10y_middle_pb", "q_all_equal_weight_average_pb",
  "q_10y_equal_weight_average_pb",
];
const INDEX_PE_FIELDS = [
  "trade_date", "index_name", "index_level", "equal_weight_static_pe",
  "static_pe", "static_pe_median", "equal_weight_ttm_pe", "ttm_pe",
  "ttm_pe_median",
];
const INDEX_PE_NAMES = [
  "上证50", "沪深300", "上证380", "创业板50", "中证500", "上证180",
  "深证红利", "深证100", "中证1000", "上证红利", "中证100", "中证800",
];
const INDEX_PB_FIELDS = ["trade_date", "index_name", "index_level", "pb", "equal_weight_pb", "pb_median"];
const DIVIDEND_YIELD_FIELDS = ["trade_date", "universe", "dividend_yield"];
const INSTITUTION_RATINGS_FIELDS = [
  "code", "name", "target_price", "rating", "institution",
  "analyst", "industry", "rating_date",
];
const PROFIT_FORECAST_FIELDS = [
  "code", "year", "analyst_count", "min_eps", "avg_eps", "max_eps",
  "industry_avg_eps",
];
const PROFIT_FORECAST_NET_FIELDS = [
  "code", "year", "analyst_count", "min_net_profit", "avg_net_profit",
  "max_net_profit", "industry_avg_net_profit",
];
const ESG_RATING_FIELDS = [
  "code", "esg_rating", "environmental_score", "social_score",
  "governance_score", "rating_date", "market",
];
const FUND_HOLDINGS_FIELDS = [
  "report_date", "code", "name", "fund_count", "total_shares",
  "total_market_value", "holding_change", "change_shares", "change_ratio",
];
const FUND_HOLDINGS_DETAIL_FIELDS = [
  "report_date", "fund_code", "code", "name", "shares", "market_value",
  "total_share_ratio", "float_share_ratio",
];
const BUFFETT_INDEX_FIELDS = ["trade_date", "close", "total_market_value", "gdp"];
const EQUITY_BOND_SPREAD_FIELDS = ["trade_date", "hs300_index", "equity_bond_spread", "equity_bond_spread_ma"];
const CAPABILITIES = ["quote", "kline", "finance", "fundFlow", "lhb", "macro", "news", "sector", "hot", "tradeCalendar", "technical", "shareholderCount", "topShareholders", "dividend", "suspension", "indexConstituent", "buyback", "blockTrade", "limitUp", "brokenBoard", "restrictedRelease", "ipoReview", "lhbAgency", "lhbActiveSeats", "lhbSeats", "lhbSeatRank", "researchReport", "chinaBondYield", "chinaUsYield", "lhbStockStats", "lhbTraderStats", "announcement", "limitDown", "strongPool", "previousLimitUp", "companyProfile", "businessComposition", "etfSpot", "convertibleBond", "convertibleBondTerms", "shareCapital", "valuation", "controllerHoldings", "aShareSpot", "conceptSummary", "boardIndex", "earningsForecast", "disclosureSchedule", "earningsExpress", "earningsReport", "equityPledge", "equityPledgeDetail", "managementHoldings", "managementHoldingsBse", "managementHoldingsThs", "institutionalResearch", "institutionalResearchDetail", "marginTrading", "marginSummary", "northboundFlow", "southboundFlow", "northboundHoldings", "northboundHoldingsDetail", "etfShares", "indexWeights", "newIpo", "southboundStockStats", "marketActivity", "highLowStats", "marketValuation", "marketPb", "indexPe", "indexPb", "marketDividendYield", "institutionRatings", "profitForecast", "profitForecastNet", "esgRating", "fundHoldings", "fundHoldingsDetail", "buffettIndex", "equityBondSpread", "indexMembership", "indexList", "etfKlineHistory", "minute", "sectorList", "flash", "search", "stockList", "industryPe", "financeSheet", "etfPcf", "financeIndicator", "etfThsSpot", "financeKeyIndicator"];
const DAY_MS = 24 * 60 * 60 * 1000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function normalizeCode(input) {
  const raw = String(input || "").trim();
  let m = /^(sh|sz|bj)(\d{6})$/i.exec(raw);
  if (m) return `${m[1].toLowerCase()}${m[2]}`;
  m = /^(hk)(\d{5})$/i.exec(raw);
  if (m) return `hk${m[2]}`;
  m = /^(\d{6})\.(SH|SZ|BJ)$/i.exec(raw);
  if (m) return `${m[2].toLowerCase()}${m[1]}`;
  m = /^(\d{5})\.HK$/i.exec(raw);
  if (m) return `hk${m[1]}`;
  m = /^([A-Za-z0-9._\-]+)\.US$/i.exec(raw);
  if (m) return `us${m[1].toUpperCase()}`;
  m = /^(\d{6})$/.exec(raw);
  if (m) {
    const d = m[1];
    if (/^6/.test(d)) return `sh${d}`;
    if (/^5/.test(d)) return `sh${d}`;
    if (/^[03]/.test(d)) return `sz${d}`;
    if (/^1/.test(d)) return `sz${d}`;
    if (/^(4|8|92)/.test(d)) return `bj${d}`;
  }
  m = /^(\d{5})$/.exec(raw);
  if (m) return `hk${m[1]}`;
  throw new ProviderError("INVALID_PARAM", `无法识别证券代码：${raw || "(空)"}（建议使用 sh600519 或 600519.SH）`);
}

function compactDate(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) throw new ProviderError("INVALID_PARAM", "无法计算 AKShare 日期范围");
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function formatDateUtc(date) {
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function parseBoolParam(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const s = value.trim().toLowerCase();
    if (s === "true") return true;
    if (s === "false") return false;
  }
  throw new ProviderError("INVALID_PARAM", "布尔参数须为 true 或 false");
}

function normalizeReportDate(value) {
  const raw = String(value === null || value === undefined ? "" : value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw) || /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
  if (!m) return null;
  const dateStr = `${m[1]}-${m[2]}-${m[3]}`;
  return parseDateOnly(dateStr) ? dateStr : null;
}

function normalizeIndexCode(value) {
  const raw = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
  const m = /^(sh|sz)(\d{6})$/.exec(raw);
  if (m) return `${m[1]}${m[2]}`;
  if (/^\d{6}$/.test(raw)) return `${raw.startsWith("399") ? "sz" : "sh"}${raw}`;
  return null;
}

function latestQuarterEnds(nowMs, count) {
  const now = new Date(nowMs);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const qEndMonth = Math.floor(m / 3) * 3 + 2;
  const qEndDay = new Date(Date.UTC(y, qEndMonth + 1, 0)).getUTCDate();
  const afterQEnd = now.getTime() >= Date.UTC(y, qEndMonth, qEndDay + 1);
  let end = afterQEnd
    ? new Date(Date.UTC(y, qEndMonth, qEndDay))
    : new Date(Date.UTC(y, qEndMonth - 2, 0));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push(formatDateUtc(end));
    end = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 0));
  }
  return out;
}

function round6(value) {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 1e6) / 1e6;
}

function meanSlice(values, end, period) {
  if (!Number.isInteger(period) || period <= 0 || end < period - 1) return null;
  let sum = 0;
  for (let i = end - period + 1; i <= end; i += 1) sum += values[i];
  return sum / period;
}

function emaSeries(values, period) {
  const out = [];
  let prev = null;
  const k = 2 / (period + 1);
  for (let i = 0; i < values.length; i += 1) {
    if (prev === null) prev = values[i];
    else prev = values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function computeTechnicalRows(historyRows) {
  const data = [];
  for (const row of historyRows || []) {
    if (!row) continue;
    const date = String(row.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const close = num(row.close);
    const high = num(row.high);
    const low = num(row.low);
    const open = num(row.open);
    const volume = num(row.volume);
    if (close === null || high === null || low === null) continue;
    data.push({ date, close, high, low, open, volume });
  }
  if (data.length === 0) throw new ProviderError("NO_DATA", "AKShare 技术指标底层 K 线为空");
  data.sort((a, b) => a.date.localeCompare(b.date));
  const closes = data.map((r) => r.close);
  const ma = {};
  for (const p of [5, 10, 20, 30, 50, 60, 120, 250]) ma[p] = data.map((_, i) => meanSlice(closes, i, p));
  const ma6 = data.map((_, i) => meanSlice(closes, i, 6));
  const ma12 = data.map((_, i) => meanSlice(closes, i, 12));
  const ma24 = data.map((_, i) => meanSlice(closes, i, 24));
  const ma3 = data.map((_, i) => meanSlice(closes, i, 3));
  const ema12 = emaSeries(closes, 12);
  const ema26 = emaSeries(closes, 26);
  const ema50 = emaSeries(closes, 50);
  const dif = data.map((_, i) => ema12[i] - ema26[i]);
  const dea = emaSeries(dif, 9);
  const macdHist = data.map((_, i) => (dif[i] - dea[i]) * 2);
  const kdjK = new Array(data.length).fill(null);
  const kdjD = new Array(data.length).fill(null);
  const kdjJ = new Array(data.length).fill(null);
  let prevK = 50;
  let prevD = 50;
  for (let i = 8; i < data.length; i += 1) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - 8; j <= i; j += 1) {
      if (data[j].high > hh) hh = data[j].high;
      if (data[j].low < ll) ll = data[j].low;
    }
    const rsv = hh === ll ? 50 : ((data[i].close - ll) / (hh - ll)) * 100;
    const k = (2 * prevK + rsv) / 3;
    const d = (2 * prevD + k) / 3;
    prevK = k;
    prevD = d;
    kdjK[i] = k;
    kdjD[i] = d;
    kdjJ[i] = 3 * k - 2 * d;
  }
  const rsi = {};
  for (const p of [2, 6, 12, 24]) {
    const out = new Array(data.length).fill(null);
    if (data.length > p) {
      let avgGain = 0;
      let avgLoss = 0;
      for (let j = 1; j <= p; j += 1) {
        const diff = closes[j] - closes[j - 1];
        avgGain += Math.max(diff, 0);
        avgLoss += Math.max(-diff, 0);
      }
      avgGain /= p;
      avgLoss /= p;
      out[p] = avgGain + avgLoss === 0 ? 50 : (100 * avgGain) / (avgGain + avgLoss);
      for (let i = p + 1; i < data.length; i += 1) {
        const diff = closes[i] - closes[i - 1];
        avgGain = (avgGain * (p - 1) + Math.max(diff, 0)) / p;
        avgLoss = (avgLoss * (p - 1) + Math.max(-diff, 0)) / p;
        out[i] = avgGain + avgLoss === 0 ? 50 : (100 * avgGain) / (avgGain + avgLoss);
      }
    }
    rsi[p] = out;
  }
  const bollUpper = new Array(data.length).fill(null);
  const bollMid = new Array(data.length).fill(null);
  const bollLower = new Array(data.length).fill(null);
  for (let i = 19; i < data.length; i += 1) {
    let sum = 0;
    for (let j = i - 19; j <= i; j += 1) sum += closes[j];
    const mid = sum / 20;
    let square = 0;
    for (let j = i - 19; j <= i; j += 1) {
      const d = closes[j] - mid;
      square += d * d;
    }
    const std = Math.sqrt(square / 20);
    bollMid[i] = mid;
    bollUpper[i] = mid + 2 * std;
    bollLower[i] = mid - 2 * std;
  }
  const biasOf = (maValues) => data.map((_, i) => (
    maValues[i] === null || maValues[i] === 0 ? null : ((closes[i] - maValues[i]) / maValues[i]) * 100
  ));
  const bias6 = biasOf(ma6);
  const bias12 = biasOf(ma12);
  const bias24 = biasOf(ma24);
  const wrSeries = (period) => {
    const out = new Array(data.length).fill(null);
    for (let i = period - 1; i < data.length; i += 1) {
      let hh = -Infinity;
      let ll = Infinity;
      for (let j = i - period + 1; j <= i; j += 1) {
        if (data[j].high > hh) hh = data[j].high;
        if (data[j].low < ll) ll = data[j].low;
      }
      out[i] = hh === ll ? 50 : ((hh - data[i].close) / (hh - ll)) * 100;
    }
    return out;
  };
  const wr6 = wrSeries(6);
  const wr10 = wrSeries(10);
  const bbi = data.map((_, i) => (
    ma3[i] === null || ma6[i] === null || ma12[i] === null || ma24[i] === null
      ? null : (ma3[i] + ma6[i] + ma12[i] + ma24[i]) / 4
  ));
  const psy = new Array(data.length).fill(null);
  for (let i = 11; i < data.length; i += 1) {
    let ups = 0;
    for (let j = i - 11; j <= i; j += 1) if (closes[j] > closes[j - 1]) ups += 1;
    psy[i] = (ups / 12) * 100;
  }
  const psyMa = data.map((_, i) => (
    i < 16 ? null : meanSlice(psy, i, 6)
  ));
  const cci14 = new Array(data.length).fill(null);
  for (let i = 13; i < data.length; i += 1) {
    let sum = 0;
    for (let j = i - 13; j <= i; j += 1) sum += (data[j].high + data[j].low + data[j].close) / 3;
    const mean = sum / 14;
    let dev = 0;
    for (let j = i - 13; j <= i; j += 1) dev += Math.abs((data[j].high + data[j].low + data[j].close) / 3 - mean);
    const md = dev / 14;
    cci14[i] = md === 0 ? null : (((data[i].high + data[i].low + data[i].close) / 3) - mean) / (0.015 * md);
  }
  const obv = new Array(data.length).fill(null);
  if (data.length > 0) {
    obv[0] = 0;
    for (let i = 1; i < data.length; i += 1) {
      const vol = data[i].volume === null ? 0 : data[i].volume;
      const step = data[i].close > data[i - 1].close ? vol : (data[i].close < data[i - 1].close ? -vol : 0);
      obv[i] = obv[i - 1] + step;
    }
  }
  const sar = new Array(data.length).fill(null);
  if (data.length > 1) {
    let up = data[1].close >= data[0].close;
    let af = 0.02;
    let ep = up ? Math.max(data[0].high, data[1].high) : Math.min(data[0].low, data[1].low);
    let s = up ? Math.min(data[0].low, data[1].low) : Math.max(data[0].high, data[1].high);
    sar[1] = s;
    for (let i = 2; i < data.length; i += 1) {
      s += af * (ep - s);
      if (up) {
        if (data[i].low < s) { up = false; s = ep; ep = data[i].low; af = 0.02; }
        else if (data[i].high > ep) { ep = data[i].high; af = Math.min(0.2, af + 0.02); }
      } else if (data[i].high > s) { up = true; s = ep; ep = data[i].high; af = 0.02; }
      else if (data[i].low < ep) { ep = data[i].low; af = Math.min(0.2, af + 0.02); }
      sar[i] = s;
    }
  }
  const dmiN = 14;
  const tr = new Array(data.length).fill(null);
  const pdm = new Array(data.length).fill(0);
  const mdm = new Array(data.length).fill(0);
  for (let i = 1; i < data.length; i += 1) {
    const pc = data[i - 1].close;
    tr[i] = Math.max(data[i].high - data[i].low, Math.abs(data[i].high - pc), Math.abs(data[i].low - pc));
    const upMove = data[i].high - data[i - 1].high;
    const downMove = data[i - 1].low - data[i].low;
    pdm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    mdm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }
  const pdiArr = new Array(data.length).fill(null);
  const mdiArr = new Array(data.length).fill(null);
  const dxArr = new Array(data.length).fill(null);
  const adxArr = new Array(data.length).fill(null);
  const adxrArr = new Array(data.length).fill(null);
  if (data.length > dmiN) {
    let sTr = 0; let sP = 0; let sM = 0;
    for (let j = 1; j <= dmiN; j += 1) { sTr += tr[j]; sP += pdm[j]; sM += mdm[j]; }
    for (let i = dmiN; i < data.length; i += 1) {
      if (i > dmiN) {
        sTr = sTr - sTr / dmiN + tr[i];
        sP = sP - sP / dmiN + pdm[i];
        sM = sM - sM / dmiN + mdm[i];
      }
      pdiArr[i] = sTr === 0 ? null : (100 * sP) / sTr;
      mdiArr[i] = sTr === 0 ? null : (100 * sM) / sTr;
      dxArr[i] = pdiArr[i] === null || pdiArr[i] + mdiArr[i] === 0 ? null : (100 * Math.abs(pdiArr[i] - mdiArr[i])) / (pdiArr[i] + mdiArr[i]);
    }
    const firstAdx = dmiN * 2 - 1;
    if (data.length > firstAdx) {
      let sum = 0; let count = 0;
      for (let j = dmiN; j <= firstAdx; j += 1) { if (dxArr[j] !== null) { sum += dxArr[j]; count += 1; } }
      adxArr[firstAdx] = count > 0 ? sum / count : null;
      for (let i = firstAdx + 1; i < data.length; i += 1) {
        adxArr[i] = adxArr[i - 1] === null || dxArr[i] === null ? adxArr[i - 1] : (adxArr[i - 1] * (dmiN - 1) + dxArr[i]) / dmiN;
        if (i - dmiN >= firstAdx && adxArr[i] !== null && adxArr[i - dmiN] !== null) adxrArr[i] = (adxArr[i] + adxArr[i - dmiN]) / 2;
      }
    }
  }
  const ar = new Array(data.length).fill(null);
  const br = new Array(data.length).fill(null);
  for (let i = 26; i < data.length; i += 1) {
    let arNum = 0; let arDen = 0; let brNum = 0; let brDen = 0;
    for (let j = i - 25; j <= i; j += 1) {
      if (data[j].open === null) { arNum = null; break; }
      arNum += data[j].high - data[j].open;
      arDen += data[j].open - data[j].low;
      brNum += Math.max(0, data[j].high - data[j - 1].close);
      brDen += Math.max(0, data[j - 1].close - data[j].low);
    }
    ar[i] = arNum === null || arDen === 0 ? null : (arNum / arDen) * 100;
    br[i] = brDen === 0 ? null : (brNum / brDen) * 100;
  }
  const vrArr = new Array(data.length).fill(null);
  for (let i = 26; i < data.length; i += 1) {
    let upVol = 0; let downVol = 0; let flatVol = 0;
    for (let j = i - 25; j <= i; j += 1) {
      const vol = data[j].volume === null ? 0 : data[j].volume;
      if (data[j].close > data[j - 1].close) upVol += vol;
      else if (data[j].close < data[j - 1].close) downVol += vol;
      else flatVol += vol;
    }
    const den = downVol + flatVol / 2;
    vrArr[i] = den === 0 ? null : ((upVol + flatVol / 2) / den) * 100;
  }
  const vrMa = data.map((_, i) => {
    if (i < 31) return null;
    let sum = 0;
    for (let j = i - 5; j <= i; j += 1) { if (vrArr[j] === null) return null; sum += vrArr[j]; }
    return sum / 6;
  });
  const ema12a = emaSeries(closes, 12);
  const ema12b = emaSeries(ema12a, 12);
  const ema12c = emaSeries(ema12b, 12);
  const trix = data.map((_, i) => (
    i > 0 && ema12c[i - 1] !== 0 ? ((ema12c[i] - ema12c[i - 1]) / ema12c[i - 1]) * 100 : null
  ));
  const trixMa = data.map((_, i) => {
    if (i < 9) return null;
    let sum = 0;
    for (let j = i - 8; j <= i; j += 1) { if (trix[j] === null) return null; sum += trix[j]; }
    return sum / 9;
  });
  const dpo = data.map((_, i) => {
    if (i < 30) return null;
    const m = ma[20][i - 11];
    return m === null ? null : closes[i] - m;
  });
  const dpoMa = data.map((_, i) => {
    if (i < 35) return null;
    let sum = 0;
    for (let j = i - 5; j <= i; j += 1) { if (dpo[j] === null) return null; sum += dpo[j]; }
    return sum / 6;
  });
  const eneMid = ma[10];
  const eneUpper = eneMid.map((v) => (v === null ? null : v * 1.11));
  const eneLower = eneMid.map((v) => (v === null ? null : v * 0.89));
  const dmaDdd = data.map((_, i) => (
    ma[10][i] === null || ma[50][i] === null ? null : ma[10][i] - ma[50][i]
  ));
  const dmaAma = data.map((_, i) => {
    if (i < 9) return null;
    let sum = 0;
    for (let j = i - 9; j <= i; j += 1) { if (dmaDdd[j] === null) return null; sum += dmaDdd[j]; }
    return sum / 10;
  });
  const chipProxy = data.map((row, i) => {
    const points = [];
    let total = 0;
    let costSum = 0;
    for (let j = 0; j <= i; j += 1) {
      const v = data[j].volume;
      if (v === null || v <= 0) continue;
      const p = (data[j].high + data[j].low + data[j].close) / 3;
      const w = v * Math.pow(0.5, (i - j) / 60);
      points.push([p, w]);
      total += w;
      costSum += p * w;
    }
    if (total <= 0) return { profit: null, avg: null, c90: null, c70: null };
    const avg = costSum / total;
    let profitW = 0;
    for (const [p, w] of points) if (p <= row.close) profitW += w;
    points.sort((a, b) => a[0] - b[0]);
    const percentile = (q) => {
      let acc = 0;
      for (const [p, w] of points) { acc += w; if (acc >= q * total) return p; }
      return points[points.length - 1][0];
    };
    const p95 = percentile(0.95);
    const p5 = percentile(0.05);
    const p85 = percentile(0.85);
    const p15 = percentile(0.15);
    return {
      profit: round6((profitW / total) * 100),
      avg: round6(avg),
      c90: round6(((p95 - p5) / avg) * 100),
      c70: round6(((p85 - p15) / avg) * 100),
    };
  });
  return data.map((r, i) => ({
    date: r.date,
    close: round6(r.close),
    ma5: round6(ma[5][i]),
    ma10: round6(ma[10][i]),
    ma20: round6(ma[20][i]),
    ma30: round6(ma[30][i]),
    ma60: round6(ma[60][i]),
    ma120: round6(ma[120][i]),
    ma250: round6(ma[250][i]),
    ema12: round6(ema12[i]),
    ema26: round6(ema26[i]),
    ema50: round6(ema50[i]),
    macd_dif: round6(dif[i]),
    macd_dea: round6(dea[i]),
    macd_hist: round6(macdHist[i]),
    kdj_k: round6(kdjK[i]),
    kdj_d: round6(kdjD[i]),
    kdj_j: round6(kdjJ[i]),
    rsi6: round6(rsi[6][i]),
    rsi2: round6(rsi[2][i]),
    rsi12: round6(rsi[12][i]),
    rsi24: round6(rsi[24][i]),
    boll_upper: round6(bollUpper[i]),
    boll_mid: round6(bollMid[i]),
    boll_lower: round6(bollLower[i]),
    bias6: round6(bias6[i]),
    bias12: round6(bias12[i]),
    bias24: round6(bias24[i]),
    wr6: round6(wr6[i]),
    wr10: round6(wr10[i]),
    bbi: round6(bbi[i]),
    psy: round6(psy[i]),
    psy_ma: round6(psyMa[i]),
    cci_14: round6(cci14[i]),
    obv: round6(obv[i]),
    sar: round6(sar[i]),
    pdi: round6(pdiArr[i]),
    mdi: round6(mdiArr[i]),
    adx: round6(adxArr[i]),
    adxr: round6(adxrArr[i]),
    ar: round6(ar[i]),
    br: round6(br[i]),
    vr: round6(vrArr[i]),
    vr_ma: round6(vrMa[i]),
    trix: round6(trix[i]),
    trix_ma: round6(trixMa[i]),
    dpo: round6(dpo[i]),
    dpo_ma: round6(dpoMa[i]),
    ene: round6(eneMid[i]),
    ene_upper: round6(eneUpper[i]),
    ene_lower: round6(eneLower[i]),
    dma_ddd: round6(dmaDdd[i]),
    dma_ama: round6(dmaAma[i]),
    chip_profit_rate: chipProxy[i].profit,
    chip_avg_cost: chipProxy[i].avg,
    chip_concentration_90: chipProxy[i].c90,
    chip_concentration_70: chipProxy[i].c70,
  }));
}

function normalizeHistoryRows(rows) {
  const out = [];
  for (const row of rows || []) {
    const date = String(row && row.date ? row.date : "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const volume = num(row.volume);
    const turnover = num(row.turnover);
    out.push({
      date,
      open: num(row.open),
      high: num(row.high),
      low: num(row.low),
      close: num(row.close),
      volume: volume === null ? null : volume / 100,
      amount: num(row.amount),
      turnover: turnover === null ? null : turnover * 100,
    });
  }
  return out;
}

function weekKey(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const diff = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - diff);
  return dt.toISOString().slice(0, 10);
}

function sumNullable(a, b) {
  if (a === null && b === null) return null;
  return (a === null ? 0 : a) + (b === null ? 0 : b);
}

function resampleRows(rows, period) {
  const buckets = new Map();
  for (const row of rows) {
    const key = period === "week" ? weekKey(row.date) : row.date.slice(0, 7);
    const current = buckets.get(key);
    if (!current) {
      buckets.set(key, {
        date: row.date,
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        volume: row.volume,
        amount: row.amount,
        turnover: row.turnover === undefined ? null : row.turnover,
      });
      continue;
    }
    current.date = row.date;
    if (row.high !== null && (current.high === null || row.high > current.high)) current.high = row.high;
    if (row.low !== null && (current.low === null || row.low < current.low)) current.low = row.low;
    current.close = row.close;
    current.volume = sumNullable(current.volume, row.volume);
    current.amount = sumNullable(current.amount, row.amount);
    current.turnover = sumNullable(current.turnover, row.turnover === undefined ? null : row.turnover);
  }
  return Array.from(buckets.values());
}

function parseGdpPeriod(label) {
  const m = /(\d{4})年第(\d+)(?:-(\d+))?季度/.exec(String(label || ""));
  if (!m) return null;
  return `${m[1]}-Q${m[3] || m[2]}`;
}

function parseCpiPeriod(label) {
  const m = /(\d{4})年(\d{1,2})月份/.exec(String(label || ""));
  if (!m) return null;
  return `${m[1]}-${String(m[2]).padStart(2, "0")}`;
}

class AKShareProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async _history(symbol, startDate, endDate, adjust) {
    let result;
    try {
      result = await this._bridge({
        action: "hist_tx",
        params: { symbol, start_date: startDate, end_date: endDate, adjust },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare bridge 返回格式不符合预期");
    }
    return normalizeHistoryRows(result.rows);
  }

  async fetch(capability, params) {
    if (capability === "quote") return this._fetchQuote(params || {});
    if (capability === "kline") return this._fetchKline(params || {});
    if (capability === "finance") return this._fetchFinance(params || {});
    if (capability === "fundFlow") return this._fetchFundFlow(params || {});
    if (capability === "lhb") return this._fetchLhb(params || {});
    if (capability === "macro") return this._fetchMacro(params || {});
    if (capability === "news") return this._fetchNews(params || {});
    if (capability === "sector") return this._fetchSector(params || {});
    if (capability === "hot") return this._fetchHot(params || {});
    if (capability === "tradeCalendar") return this._fetchTradeCalendar(params || {});
    if (capability === "technical") return this._fetchTechnical(params || {});
    if (capability === "shareholderCount") return this._fetchShareholderCount(params || {});
    if (capability === "topShareholders") return this._fetchTopShareholders(params || {});
    if (capability === "dividend") return this._fetchDividend(params || {});
    if (capability === "suspension") return this._fetchSuspension(params || {});
    if (capability === "indexConstituent") return this._fetchIndexConstituent(params || {});
    if (capability === "buyback") return this._fetchBuyback(params || {});
    if (capability === "blockTrade") return this._fetchBlockTrade(params || {});
    if (capability === "limitUp") return this._fetchLimitUp(params || {});
    if (capability === "brokenBoard") return this._fetchBrokenBoard(params || {});
    if (capability === "restrictedRelease") return this._fetchRestrictedRelease(params || {});
    if (capability === "ipoReview") return this._fetchIpoReview(params || {});
    if (capability === "lhbAgency") return this._fetchLhbAgency(params || {});
    if (capability === "lhbActiveSeats") return this._fetchLhbActiveSeats(params || {});
    if (capability === "lhbSeats") return this._fetchLhbSeats(params || {});
    if (capability === "lhbSeatRank") return this._fetchLhbSeatRank(params || {});
    if (capability === "researchReport") return this._fetchResearchReport(params || {});
    if (capability === "chinaBondYield") return this._fetchChinaBondYield(params || {});
    if (capability === "chinaUsYield") return this._fetchChinaUsYield(params || {});
    if (capability === "lhbStockStats") return this._fetchLhbStockStats(params || {});
    if (capability === "lhbTraderStats") return this._fetchLhbTraderStats(params || {});
    if (capability === "announcement") return this._fetchAnnouncement(params || {});
    if (capability === "limitDown") return this._fetchLimitDown(params || {});
    if (capability === "strongPool") return this._fetchStrongPool(params || {});
    if (capability === "previousLimitUp") return this._fetchPreviousLimitUp(params || {});
    if (capability === "companyProfile") return this._fetchCompanyProfile(params || {});
    if (capability === "businessComposition") return this._fetchBusinessComposition(params || {});
    if (capability === "etfSpot") return this._fetchEtfSpot(params || {});
    if (capability === "convertibleBond") return this._fetchConvertibleBond(params || {});
    if (capability === "convertibleBondTerms") return this._fetchConvertibleBondTerms(params || {});
    if (capability === "shareCapital") return this._fetchShareCapital(params || {});
    if (capability === "valuation") return this._fetchValuation(params || {});
    if (capability === "controllerHoldings") return this._fetchControllerHoldings(params || {});
    if (capability === "aShareSpot") return this._fetchAShareSpot(params || {});
    if (capability === "conceptSummary") return this._fetchConceptSummary(params || {});
    if (capability === "boardIndex") return this._fetchBoardIndex(params || {});
    if (capability === "earningsForecast") return this._fetchEarningsForecast(params || {});
    if (capability === "disclosureSchedule") return this._fetchDisclosureSchedule(params || {});
    if (capability === "earningsExpress") return this._fetchEarningsExpress(params || {});
    if (capability === "earningsReport") return this._fetchEarningsReport(params || {});
    if (capability === "equityPledge") return this._fetchEquityPledge(params || {});
    if (capability === "equityPledgeDetail") return this._fetchEquityPledgeDetail(params || {});
    if (capability === "managementHoldings") return this._fetchManagementHoldings(params || {});
    if (capability === "managementHoldingsBse") return this._fetchManagementHoldingsBse(params || {});
    if (capability === "managementHoldingsThs") return this._fetchManagementHoldingsThs(params || {});
    if (capability === "institutionalResearch") return this._fetchInstitutionalResearch(params || {});
    if (capability === "institutionalResearchDetail") return this._fetchInstitutionalResearchDetail(params || {});
    if (capability === "marginTrading") return this._fetchMarginTrading(params || {});
    if (capability === "marginSummary") return this._fetchMarginSummary(params || {});
    if (capability === "northboundFlow") return this._fetchNorthboundFlow(params || {});
    if (capability === "southboundFlow") return this._fetchSouthboundFlow(params || {});
    if (capability === "northboundHoldings") return this._fetchNorthboundHoldings(params || {});
    if (capability === "northboundHoldingsDetail") return this._fetchNorthboundHoldingsDetail(params || {});
    if (capability === "etfShares") return this._fetchEtfShares(params || {});
    if (capability === "indexWeights") return this._fetchIndexWeights(params || {});
    if (capability === "indexMembership") return this._fetchIndexMembership(params || {});
    if (capability === "newIpo") return this._fetchNewIpo(params || {});
    if (capability === "southboundStockStats") return this._fetchSouthboundStockStats(params || {});
    if (capability === "marketActivity") return this._fetchMarketActivity(params || {});
    if (capability === "highLowStats") return this._fetchHighLowStats(params || {});
    if (capability === "marketValuation") return this._fetchMarketValuation(params || {});
    if (capability === "marketPb") return this._fetchMarketPb(params || {});
    if (capability === "indexPe") return this._fetchIndexPe(params || {});
    if (capability === "indexPb") return this._fetchIndexPb(params || {});
    if (capability === "marketDividendYield") return this._fetchMarketDividendYield(params || {});
    if (capability === "institutionRatings") return this._fetchInstitutionRatings(params || {});
    if (capability === "profitForecast") return this._fetchProfitForecast(params || {});
    if (capability === "profitForecastNet") return this._fetchProfitForecastNet(params || {});
    if (capability === "esgRating") return this._fetchEsgRating(params || {});
    if (capability === "fundHoldings") return this._fetchFundHoldings(params || {});
    if (capability === "fundHoldingsDetail") return this._fetchFundHoldingsDetail(params || {});
    if (capability === "buffettIndex") return this._fetchBuffettIndex(params || {});
    if (capability === "equityBondSpread") return this._fetchEquityBondSpread(params || {});
    if (capability === "indexList") return this._fetchIndexList(params || {});
    if (capability === "etfKlineHistory") return this._fetchEtfKlineHistory(params || {});
    if (capability === "minute") return this._fetchMinute(params || {});
    if (capability === "sectorList") return this._fetchSectorList(params || {});
    if (capability === "flash") return this._fetchFlash(params || {});
    if (capability === "search") return this._fetchSearch(params || {});
    if (capability === "stockList") return this._fetchStockList(params || {});
    if (capability === "industryPe") return this._fetchIndustryPe(params || {});
    if (capability === "financeSheet") return this._fetchFinanceSheet(params || {});
    if (capability === "etfPcf") return this._fetchEtfPcf(params || {});
    if (capability === "financeIndicator") return this._fetchFinanceIndicator(params || {});
    if (capability === "etfThsSpot") return this._fetchEtfThsSpot(params || {});
    if (capability === "financeKeyIndicator") return this._fetchFinanceKeyIndicator(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare provider 暂不支持能力：${capability}`);
  }

  async _fetchFinanceKeyIndicator(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "financeKeyIndicator 需要 A 股 6 位代码");
    const indicator = String(p.indicator || "按报告期").trim();
    if (!["按报告期", "一季度", "二季度", "三季度", "四季度", "按年度"].includes(indicator)) {
      throw new ProviderError("INVALID_PARAM", "indicator 须为 按报告期/一季度/二季度/三季度/四季度/按年度");
    }
    const limit = clampInt(p.limit, 1, 3000, 300);
    let result;
    try {
      result = await this._bridge({ action: "finance_key_indicator_ths", params: { symbol, indicator } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare stock_financial_key_indicator_ths bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const dateRaw = textOrNull(row.report_date);
      const metricName = textOrNull(row.metric_name);
      if (!dateRaw || !/^\d{4}-\d{2}-\d{2}/.test(dateRaw) || !metricName) continue;
      rows.push({
        report_date: dateRaw.slice(0, 10),
        report_name: textOrNull(row.report_name),
        report_period: textOrNull(row.report_period),
        quarter_name: textOrNull(row.quarter_name),
        metric_name: metricName,
        value: num(row.value),
        single: num(row.single),
        yoy: num(row.yoy),
        mom: num(row.mom),
        single_yoy: num(row.single_yoy),
      });
    }
    rows.sort((a, b) => b.report_date.localeCompare(a.report_date) || String(a.metric_name).localeCompare(String(b.metric_name)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { code, indicator, count: sliced.length, fields: FINANCE_KEY_INDICATOR_FIELDS.slice(), units: {}, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺财务关键指标，单位/比率口径随 metric 不同（yoy/mom/single_yoy 为源端比率小数，部分指标为百分数），需核对" },
    };
  }

  async _fetchEtfThsSpot(p) {
    const limit = clampInt(p.limit, 1, 3000, 500);
    let result;
    try {
      result = await this._bridge({ action: "etf_spot_ths", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_etf_spot_ths bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const fundCode = textOrNull(row["基金代码"]);
      const latestDate = textOrNull(row["最新-交易日"]);
      if (!fundCode || !latestDate) continue;
      rows.push({
        seq: num(row["序号"]),
        fund_code: fundCode,
        fund_name: textOrNull(row["基金名称"]),
        current_unit_nav: num(row["当前-单位净值"]),
        current_cumulative_nav: num(row["当前-累计净值"]),
        prev_unit_nav: num(row["前一日-单位净值"]),
        prev_cumulative_nav: num(row["前一日-累计净值"]),
        growth_value: num(row["增长值"]),
        growth_rate: num(row["增长率"]),
        redemption_status: textOrNull(row["赎回状态"]),
        purchase_status: textOrNull(row["申购状态"]),
        latest_trade_date: latestDate.slice(0, 10),
        latest_unit_nav: num(row["最新-单位净值"]),
        latest_cumulative_nav: num(row["最新-累计净值"]),
        fund_type: textOrNull(row["基金类型"]),
        query_date: textOrNull(row["查询日期"]) ? textOrNull(row["查询日期"]).slice(0, 10) : null,
      });
    }
    rows.sort((a, b) => String(a.fund_code).localeCompare(String(b.fund_code)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { count: sliced.length, fields: ETF_THS_SPOT_FIELDS.slice(), units: {}, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺 ETF 净值快照，增长率/净值/状态口径需核对，非 ashareapi 官方数据" },
    };
  }

  async _fetchFinanceIndicator(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "financeIndicator 需要 A 股 6 位代码");
    const startYear = String(p.start_year || "2024").trim();
    if (!/^\d{4}$/.test(startYear)) throw new ProviderError("INVALID_PARAM", "start_year 须为 4 位年份");
    const limit = clampInt(p.limit, 1, 50, 20);
    let result;
    try {
      result = await this._bridge({ action: "finance_indicator", params: { symbol, start_year: startYear } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare finance_indicator bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const dateRaw = textOrNull(row["日期"]);
      if (!dateRaw || !/^\d{4}-\d{2}-\d{2}/.test(dateRaw)) continue;
      rows.push({
        report_date: dateRaw.slice(0, 10),
        diluted_eps: num(row["摊薄每股收益(元)"]),
        weighted_eps: num(row["加权每股收益(元)"]),
        adjusted_eps: num(row["每股收益_调整后(元)"]),
        deducted_eps: num(row["扣除非经常性损益后的每股收益(元)"]),
        bvps_before_adjustment: num(row["每股净资产_调整前(元)"]),
        bvps_after_adjustment: num(row["每股净资产_调整后(元)"]),
        operating_cashflow_per_share: num(row["每股经营性现金流(元)"]),
        capital_reserve_per_share: num(row["每股资本公积金(元)"]),
        undistributed_profit_per_share: num(row["每股未分配利润(元)"]),
        gross_margin: num(row["销售毛利率(%)"]),
        net_margin: num(row["销售净利率(%)"]),
        weighted_roe: num(row["加权净资产收益率(%)"]),
        roe: num(row["净资产收益率(%)"]),
        dividend_payout_ratio: num(row["股息发放率(%)"]),
        main_profit_proportion: num(row["主营利润比重"]),
        total_asset_turnover: num(row["总资产周转率(次)"]),
        inventory_turnover: num(row["存货周转率(次)"]),
        receivables_turnover: num(row["应收账款周转率(次)"]),
        current_ratio: num(row["流动比率"]),
        quick_ratio: num(row["速动比率"]),
        debt_to_assets: num(row["资产负债率(%)"]),
        total_assets: num(row["总资产(元)"]),
      });
    }
    rows.sort((a, b) => b.report_date.localeCompare(a.report_date));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { code, start_year: startYear, count: sliced.length, fields: FINANCE_INDICATOR_FIELDS.slice(), units: {}, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；财务分析指标来自 AKShare stock_financial_analysis_indicator，单位为源列口径（元/%/次/倍等，units 未逐列展开），口径需核对" },
    };
  }

  async _fetchEtfPcf(p) {
    const codeInput = normalizeCode(p.code || "sh510300");
    const symbol = codeInput.replace(/^(sh|sz|bj)/, "");
    if (!/^(5\d{5}|15\d{4})$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "etfPcf 需要 6 位 ETF 代码（沪市 5 开头或深市 15 开头）");
    const limit = clampInt(p.limit, 1, 1000, 300);
    let result;
    try {
      result = await this._bridge({ action: "etf_pcf", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_etf_pcf bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const toBool = (value) => value === true || value === 1 || String(value).trim().toLowerCase() === "true" || String(value).trim() === "1";
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const tradeDate = textOrNull(row["交易日期"]);
      const securityCode = textOrNull(row["证券代码"]);
      const fundCode = textOrNull(row["基金代码"]);
      if (!fundCode || !tradeDate || !securityCode) continue;
      rows.push({
        fund_code: fundCode,
        trade_date: tradeDate.slice(0, 10),
        creation_unit: num(row["申赎单位"]),
        nav_per_unit: num(row["申赎单位净值"]),
        cash_difference: num(row["现金差额"]),
        estimated_cash_difference: num(row["预估现金差额"]),
        component_market_value: (num(row["申赎单位净值"]) !== null && num(row["现金差额"]) !== null) ? Math.round((num(row["申赎单位净值"]) - num(row["现金差额"])) * 100) / 100 : null,
        security_code: securityCode,
        security_name: textOrNull(row["证券简称"]),
        market_code: textOrNull(row["市场代码"]),
        quantity: num(row["证券数量"]),
        cash_substitute_flag: textOrNull(row["现金替代标志"]),
        purchase_premium_rate: num(row["申购溢价比例"]),
        redemption_discount_rate: num(row["赎回折价比例"]),
        purchase_substitute_amount: num(row["申购替代金额"]),
        redemption_substitute_amount: num(row["赎回替代金额"]),
        creation_redemption_cash: toBool(row["申赎现金"]),
      });
    }
    rows.sort((a, b) => String(a.security_code).localeCompare(String(b.security_code)) || String(a.market_code).localeCompare(String(b.market_code)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code: codeInput,
        count: sliced.length,
        fields: ETF_PCF_FIELDS.slice(),
        units: { creation_unit: "份", nav_per_unit: "元", cash_difference: "元", estimated_cash_difference: "元", quantity: "股", purchase_substitute_amount: "元", redemption_substitute_amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；ETF PCF 为交易所每日申赎清单最新快照（AKShare fund_etf_pcf），非历史逐日；申赎单位/比例/金额口径需核对" },
    };
  }

  async _fetchFinanceSheet(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "financeSheet 需要 A 股 6 位代码");
    const indicator = String(p.indicator || "按报告期").trim();
    if (!["按报告期", "一季度", "二季度", "三季度", "四季度", "按年度"].includes(indicator)) {
      throw new ProviderError("INVALID_PARAM", "indicator 须为 按报告期/一季度/二季度/三季度/四季度/按年度");
    }
    const statement = String(p.statement || "profit").trim().toLowerCase();
    if (!["profit", "balance", "cashflow"].includes(statement)) {
      throw new ProviderError("INVALID_PARAM", "statement 须为 profit/balance/cashflow");
    }
    const action = statement === "balance" ? "balance_sheet_ths" : (statement === "cashflow" ? "cash_flow_sheet_ths" : "profit_sheet_ths");
    const limit = clampInt(p.limit, 1, 3000, 120);
    let result;
    try {
      result = await this._bridge({ action, params: { symbol, indicator } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || `AKShare ${action} bridge 返回格式不符合预期`);
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const dateRaw = textOrNull(row.report_date);
      if (!dateRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dateRaw.slice(0, 10))) continue;
      const metricName = textOrNull(row.metric_name);
      if (!metricName) continue;
      rows.push({
        report_date: dateRaw.slice(0, 10),
        report_name: textOrNull(row.report_name),
        report_period: textOrNull(row.report_period),
        quarter_name: textOrNull(row.quarter_name),
        metric_name: metricName,
        value: num(row.value),
        single: num(row.single),
        yoy: num(row.yoy),
        mom: num(row.mom),
        single_yoy: num(row.single_yoy),
      });
    }
    if (statement === "balance") {
      const byDate = new Map();
      for (const row of rows) {
        if (!byDate.has(row.report_date)) byDate.set(row.report_date, {});
        byDate.get(row.report_date)[row.metric_name] = row;
      }
      for (const [reportDate, metrics] of byDate.entries()) {
        const ca = metrics.total_current_assets;
        const cl = metrics.current_total_debt;
        if (!ca || !cl || ca.value === null || cl.value === null || !Number.isFinite(ca.value) || !Number.isFinite(cl.value)) continue;
        rows.push({
          report_date: reportDate, report_name: ca.report_name, report_period: ca.report_period, quarter_name: ca.quarter_name,
          metric_name: "derived_working_capital", value: Math.round((ca.value - cl.value) * 100) / 100, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
    }
    if (statement === "profit" || statement === "cashflow") {
      const groups = new Map();
      for (const row of rows) {
        if (!groups.has(row.metric_name)) groups.set(row.metric_name, []);
        groups.get(row.metric_name).push(row);
      }
      for (const [metricName, metricRows] of groups.entries()) {
        const sorted = metricRows.slice().sort((a, b) => b.report_date.localeCompare(a.report_date));
        const distinctDates = [...new Set(sorted.map((r) => r.report_date))];
        if (distinctDates.length < 4) continue;
        const latestDate = distinctDates[0];
        const latestFour = [];
        for (const date of distinctDates.slice(0, 4)) {
          const r = sorted.find((x) => x.report_date === date);
          if (!r || r.single === null || !Number.isFinite(r.single)) { latestFour.length = 0; break; }
          latestFour.push(r);
        }
        if (latestFour.length !== 4) continue;
        const ttm = latestFour.reduce((sum, r) => sum + r.single, 0);
        const latest = latestFour[0];
        rows.push({
          report_date: latest.report_date, report_name: latest.report_name, report_period: latest.report_period, quarter_name: latest.quarter_name,
          metric_name: `${metricName}_ttm`, value: Math.round(ttm * 100) / 100, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
    }
    if (statement === "profit") {
      const ttmIncome = rows.find((r) => r.metric_name === "operating_income_ttm");
      const ttmCost = rows.find((r) => r.metric_name === "operating_costs_ttm");
      if (ttmIncome && ttmCost && ttmIncome.value !== null && ttmCost.value !== null && Number.isFinite(ttmIncome.value) && Number.isFinite(ttmCost.value) && ttmIncome.value !== 0) {
        const grossProfitTtm = Math.round((ttmIncome.value - ttmCost.value) * 100) / 100;
        rows.push({
          report_date: ttmIncome.report_date, report_name: ttmIncome.report_name, report_period: ttmIncome.report_period, quarter_name: ttmIncome.quarter_name,
          metric_name: "gross_profit_ttm", value: grossProfitTtm, single: null, yoy: null, mom: null, single_yoy: null,
        });
        rows.push({
          report_date: ttmIncome.report_date, report_name: ttmIncome.report_name, report_period: ttmIncome.report_period, quarter_name: ttmIncome.quarter_name,
          metric_name: "gross_margin_ttm", value: Math.round((grossProfitTtm / ttmIncome.value) * 100 * 10000) / 10000, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
      const ttmNetProfit = rows.find((r) => r.metric_name === "parent_holder_net_profit_ttm");
      if (ttmIncome && ttmNetProfit && ttmIncome.value !== null && ttmNetProfit.value !== null && Number.isFinite(ttmIncome.value) && Number.isFinite(ttmNetProfit.value) && ttmIncome.value !== 0) {
        rows.push({
          report_date: ttmIncome.report_date, report_name: ttmIncome.report_name, report_period: ttmIncome.report_period, quarter_name: ttmIncome.quarter_name,
          metric_name: "net_profit_ratio_ttm", value: Math.round((ttmNetProfit.value / ttmIncome.value) * 100 * 10000) / 10000, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
      const byDate = new Map();
      for (const row of rows) {
        if (!byDate.has(row.report_date)) byDate.set(row.report_date, {});
        byDate.get(row.report_date)[row.metric_name] = row;
      }
      for (const [reportDate, metrics] of byDate.entries()) {
        const inc = metrics.operating_income;
        const cost = metrics.operating_costs;
        if (!inc || !cost || inc.single === null || cost.single === null || !Number.isFinite(inc.single) || !Number.isFinite(cost.single) || inc.single === 0) continue;
        rows.push({
          report_date: reportDate, report_name: inc.report_name, report_period: inc.report_period, quarter_name: inc.quarter_name,
          metric_name: "gross_margin_q", value: Math.round(((inc.single - cost.single) / inc.single) * 100 * 10000) / 10000, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
      for (const [reportDate, metrics] of byDate.entries()) {
        const op = metrics.operating_profit;
        const tp = metrics.profit_total;
        if (!op || !tp || op.value === null || tp.value === null || !Number.isFinite(op.value) || !Number.isFinite(tp.value) || tp.value === 0) continue;
        rows.push({
          report_date: reportDate, report_name: tp.report_name, report_period: tp.report_period, quarter_name: tp.quarter_name,
          metric_name: "main_profit_proportion", value: Math.round((op.value / tp.value) * 100 * 10000) / 10000, single: null, yoy: null, mom: null, single_yoy: null,
        });
      }
    }
    rows.sort((a, b) => b.report_date.localeCompare(a.report_date) || String(a.metric_name).localeCompare(String(b.metric_name)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { code, statement, indicator, count: sliced.length, fields: FINANCE_SHEET_FIELDS.slice(), units: {}, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺利润表/资产负债表/现金流量表指标为源数据，单位随 metric_name 不同（未统一），仅作 finance 剩余 raw 字段的候选抽取，口径需核对" },
    };
  }

  async _fetchIndustryPe(p) {
    const symbol = String(p.symbol || "证监会行业分类").trim();
    if (!["证监会行业分类", "国证行业分类"].includes(symbol)) {
      throw new ProviderError("INVALID_PARAM", "industryPe symbol 须为 证监会行业分类 或 国证行业分类");
    }
    const dateRaw = String(p.date || "20261218").replace(/-/g, "");
    if (!/^\d{8}$/.test(dateRaw)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD");
    const limit = clampInt(p.limit, 1, 2000, 500);
    let result;
    try {
      result = await this._bridge({ action: "industry_pe", params: { symbol, date: dateRaw } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare industry_pe bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rawRows = result.rows;
    const rows = [];
    for (const row of rawRows) {
      if (!row) continue;
      const changeDate = textOrNull(row["变动日期"]);
      if (!changeDate || !/^\d{4}-\d{2}-\d{2}$/.test(changeDate.slice(0, 10))) continue;
      const industryCode = textOrNull(row["行业编码"]);
      const industryName = textOrNull(row["行业名称"]);
      if (!industryCode || !industryName) continue;
      rows.push({
        change_date: changeDate.slice(0, 10),
        industry_classification: textOrNull(row["行业分类"]),
        industry_level: num(row["行业层级"]),
        industry_code: industryCode,
        industry_name: industryName,
        company_count: num(row["公司数量"]),
        included_company_count: num(row["纳入计算公司数量"]),
        total_market_cap_static: num(row["总市值-静态"]),
        net_profit_static: num(row["净利润-静态"]),
        static_pe_weighted: num(row["静态市盈率-加权平均"]),
        static_pe_median: num(row["静态市盈率-中位数"]),
        static_pe_arithmetic: num(row["静态市盈率-算术平均"]),
      });
    }
    rows.sort((a, b) => b.change_date.localeCompare(a.change_date) || String(a.industry_code).localeCompare(String(b.industry_code)));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.change_date}|${row.industry_classification}|${row.industry_code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        symbol,
        date: dateRaw,
        count: sliced.length,
        fields: INDUSTRY_PE_FIELDS.slice(),
        units: { company_count: "家", included_company_count: "家", total_market_cap_static: "亿元", net_profit_static: "亿元", static_pe_weighted: "倍", static_pe_median: "倍", static_pe_arithmetic: "倍" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；行业市盈率为巨潮资讯静态 PE 数据，仅作 sector-valuation 部分替代参考，不等价于 ashareapi TTM/PB/PS/PCF 等字段" },
    };
  }

  async _fetchQuote(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 30, 5);
    const nowMs = this._now();
    const startDate = compactDate(nowMs - Math.max(30, limit * 4) * DAY_MS);
    const endDate = compactDate(nowMs);
    const rows = (await this._history(code, startDate, endDate, ""))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map((row) => ({
        date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
        volume: row.volume, amount: row.amount, turnover: row.turnover,
      }));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: QUOTE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchKline(p) {
    const code = normalizeCode(p.code || "sh600519");
    const period = p.period || "day";
    if (!["day", "week", "month"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 只支持 day/week/month");
    }
    const count = clampInt(p.count, 1, 100, 5);
    const nowMs = this._now();
    const days = period === "month"
      ? Math.max(365, count * 35)
      : (period === "week" ? Math.max(60, count * 10) : Math.max(30, count * 4));
    const startDate = compactDate(nowMs - days * DAY_MS);
    const endDate = compactDate(nowMs);
    let rows = (await this._history(code, startDate, endDate, "qfq")).sort((a, b) => a.date.localeCompare(b.date));
    if (period !== "day") rows = resampleRows(rows, period);
    rows = rows.slice(-count).map((row) => ({
      date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
      volume: row.volume, amount: row.amount, turnover: row.turnover === undefined ? null : row.turnover,
    }));
    return {
      source: this.name,
      data: {
        code,
        period,
        adj: "qfq",
        adj_note: "AKShare stock_zh_a_hist_tx adjust=qfq",
        count: rows.length,
        fields: KLINE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFinance(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 12, 4);
    const indicators = FINANCE_METRICS.map((item) => item[1]);
    let result;
    try {
      result = await this._bridge({
        action: "financial_abstract",
        params: { symbol, periods: limit, indicators },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare finance bridge 返回格式不符合预期");
    }
    const metricMap = new Map(FINANCE_METRICS.map(([metric, label, unit], index) => [label, { metric, unit, order: index }]));
    const rows = [];
    for (const item of result.rows) {
      if (!item) continue;
      const mapping = metricMap.get(String(item.indicator || ""));
      if (!mapping) continue;
      const period = String(item.period || "");
      if (!/^\d{8}$/.test(period)) continue;
      const value = num(item.value);
      if (value === null) continue;
      rows.push({
        report_period: `${period.slice(0, 4)}-${period.slice(4, 6)}-${period.slice(6, 8)}`,
        metric: mapping.metric,
        value,
        unit: mapping.unit,
      });
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period)
      || FINANCE_METRICS.findIndex((m) => m[0] === a.metric) - FINANCE_METRICS.findIndex((m) => m[0] === b.metric));
    const units = { value: "见 row.unit" };
    for (const [metric, , unit] of FINANCE_METRICS) units[metric] = unit;
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: FINANCE_FIELDS.slice(),
        units,
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFundFlow(p) {
    const code = normalizeCode(p.code || "sh600519");
    const market = code.slice(0, 2);
    const symbol = code.slice(2);
    const limit = clampInt(p.limit, 1, 30, 3);
    let result;
    try {
      result = await this._bridge({
        action: "fund_flow_individual",
        params: { symbol, market },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fundFlow bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row["日期"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const smallNet = num(row["小单净流入-净额"]);
      const mediumNet = num(row["中单净流入-净额"]);
      const largeNet = num(row["大单净流入-净额"]);
      const superLargeNet = num(row["超大单净流入-净额"]);
      const retailNet = sumNullable(smallNet, mediumNet);
      const totalNet = sumNullable(retailNet, sumNullable(largeNet, superLargeNet));
      rows.push({
        date,
        main_net: num(row["主力净流入-净额"]),
        small_net: smallNet,
        medium_net: mediumNet,
        large_net: largeNet,
        super_large_net: superLargeNet,
        close: num(row["收盘价"]),
        pct_change: num(row["涨跌幅"]),
        main_net_ratio: num(row["主力净流入-净占比"]),
        super_large_net_ratio: num(row["超大单净流入-净占比"]),
        large_net_ratio: num(row["大单净流入-净占比"]),
        medium_net_ratio: num(row["中单净流入-净占比"]),
        small_net_ratio: num(row["小单净流入-净占比"]),
        total_net: totalNet,
        retail_net: retailNet,
      });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const withRolling = rows.map((row, i) => {
      const sumN = (n) => {
        if (i + n > rows.length) return null;
        let sum = 0;
        for (let j = i; j < i + n; j += 1) {
          if (rows[j].main_net === null) return null;
          sum += rows[j].main_net;
        }
        return round6(sum);
      };
      return { ...row, main_net_5d: sumN(5), main_net_10d: sumN(10), main_net_20d: sumN(20) };
    });
    const sliced = withRolling.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: FUNDFLOW_FIELDS.slice(),
        units: {
          main_net: "元", small_net: "元", medium_net: "元", large_net: "元", super_large_net: "元",
          close: "元", pct_change: "%", main_net_ratio: "%", super_large_net_ratio: "%",
          large_net_ratio: "%", medium_net_ratio: "%", small_net_ratio: "%",
          total_net: "元", retail_net: "元", main_net_5d: "元", main_net_10d: "元", main_net_20d: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhb(p) {
    const nowMs = this._now();
    let startDate;
    let endDate;
    const explicit = p.date || p.trade_date;
    if (explicit !== undefined && explicit !== null && explicit !== "") {
      const value = String(explicit).trim();
      if (/^\d{8}$/.test(value)) startDate = value;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) startDate = value.replace(/-/g, "");
      else throw new ProviderError("INVALID_PARAM", "lhb date 格式须为 YYYYMMDD 或 YYYY-MM-DD");
      endDate = startDate;
    } else {
      endDate = compactDate(nowMs);
      startDate = compactDate(nowMs - 7 * DAY_MS);
    }
    const limit = clampInt(p.limit, 1, 500, 200);
    let result;
    try {
      result = await this._bridge({
        action: "lhb_detail",
        params: { start_date: startDate, end_date: endDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row["上榜日"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try { code = normalizeCode(rawCode); } catch (err) { continue; }
      rows.push({
        date,
        code,
        name: row["名称"] === null || row["名称"] === undefined ? null : String(row["名称"]),
        reason: row["上榜原因"] === null || row["上榜原因"] === undefined ? null : String(row["上榜原因"]),
        net_buy: num(row["龙虎榜净买额"]),
        close: num(row["收盘价"]),
        pct_change: num(row["涨跌幅"]),
        lhb_buy: num(row["龙虎榜买入额"]),
        lhb_sell: num(row["龙虎榜卖出额"]),
        lhb_amount: num(row["龙虎榜成交额"]),
        market_amount: num(row["市场总成交额"]),
        net_buy_ratio: num(row["净买额占总成交比"]),
        amount_ratio: num(row["成交额占总成交比"]),
        turnover_rate: num(row["换手率"]),
        float_market_cap: num(row["流通市值"]),
        interpret: row["解读"] === null || row["解读"] === undefined ? null : String(row["解读"]),
        after_1d: num(row["上榜后1日"]),
        after_2d: num(row["上榜后2日"]),
        after_5d: num(row["上榜后5日"]),
        after_10d: num(row["上榜后10日"]),
      });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_FIELDS.slice(),
        units: {
          net_buy: "元", close: "元", pct_change: "%", lhb_buy: "元", lhb_sell: "元",
          lhb_amount: "元", market_amount: "元", net_buy_ratio: "%", amount_ratio: "%",
          turnover_rate: "%", float_market_cap: "元",
          after_1d: "%", after_2d: "%", after_5d: "%", after_10d: "%",
        },
        date_range: { start: startDate, end: endDate },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 50, 12);
    let result;
    try {
      result = await this._bridge({ action: "macro_basic", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare macro bridge 返回格式不符合预期");
    }
    const gdpRows = result.gdp && Array.isArray(result.gdp.rows) ? result.gdp.rows : [];
    const cpiRows = result.cpi && Array.isArray(result.cpi.rows) ? result.cpi.rows : [];
    const pmiRows = result.pmi && Array.isArray(result.pmi.rows) ? result.pmi.rows : [];
    const ppiRows = result.ppi && Array.isArray(result.ppi.rows) ? result.ppi.rows : [];
    const moneySupplyRows = result.money_supply && Array.isArray(result.money_supply.rows)
      ? result.money_supply.rows : [];
    const newCreditRows = result.new_credit && Array.isArray(result.new_credit.rows)
      ? result.new_credit.rows : [];
    const lprRows = result.lpr && Array.isArray(result.lpr.rows) ? result.lpr.rows : [];
    const fiscalRevenueRows = result.fiscal_revenue && Array.isArray(result.fiscal_revenue.rows)
      ? result.fiscal_revenue.rows : [];
    const taxReceiptsRows = result.tax_receipts && Array.isArray(result.tax_receipts.rows)
      ? result.tax_receipts.rows : [];
    const fixedAssetRows = result.fixed_asset_investment && Array.isArray(result.fixed_asset_investment.rows)
      ? result.fixed_asset_investment.rows : [];
    const retailSalesRows = result.retail_sales && Array.isArray(result.retail_sales.rows)
      ? result.retail_sales.rows : [];
    const industrialRows = result.industrial_value_added && Array.isArray(result.industrial_value_added.rows)
      ? result.industrial_value_added.rows : [];
    const byIndicator = new Map(MACRO_META.map(([name]) => [name, []]));
    const push = (indicator, period, value) => {
      if (!period) return;
      const n = num(value);
      if (n === null) return;
      const unit = (MACRO_META.find(([name]) => name === indicator) || [])[1];
      byIndicator.get(indicator).push({ indicator, period, value: n, unit });
    };
    for (const row of gdpRows) {
      if (!row) continue;
      const period = parseGdpPeriod(row["季度"]);
      push("gdp_absolute", period, row["国内生产总值-绝对值"]);
      push("gdp_yoy", period, row["国内生产总值-同比增长"]);
    }
    for (const row of cpiRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("cpi_yoy", period, row["全国-同比增长"]);
      push("cpi_mom", period, row["全国-环比增长"]);
    }
    for (const row of pmiRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("pmi_manufacturing", period, row["制造业-指数"]);
      push("pmi_manufacturing_yoy", period, row["制造业-同比增长"]);
      push("pmi_non_manufacturing", period, row["非制造业-指数"]);
      push("pmi_non_manufacturing_yoy", period, row["非制造业-同比增长"]);
    }
    for (const row of ppiRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("ppi", period, row["当月"]);
      push("ppi_yoy", period, row["当月同比增长"]);
      push("ppi_cumulative", period, row["累计"]);
    }
    for (const row of moneySupplyRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("m2", period, row["货币和准货币(M2)-数量(亿元)"]);
      push("m2_yoy", period, row["货币和准货币(M2)-同比增长"]);
      push("m2_mom", period, row["货币和准货币(M2)-环比增长"]);
      push("m1", period, row["货币(M1)-数量(亿元)"]);
      push("m1_yoy", period, row["货币(M1)-同比增长"]);
      push("m1_mom", period, row["货币(M1)-环比增长"]);
      push("m0", period, row["流通中的现金(M0)-数量(亿元)"]);
      push("m0_yoy", period, row["流通中的现金(M0)-同比增长"]);
      push("m0_mom", period, row["流通中的现金(M0)-环比增长"]);
    }
    for (const row of newCreditRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("new_credit", period, row["当月"]);
      push("new_credit_yoy", period, row["当月-同比增长"]);
      push("new_credit_mom", period, row["当月-环比增长"]);
      push("new_credit_cumulative", period, row["累计"]);
      push("new_credit_cumulative_yoy", period, row["累计-同比增长"]);
    }
    for (const row of lprRows) {
      if (!row) continue;
      const period = String(row["日期"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      push("lpr_1y", period, row["1年期LPR"]);
      push("lpr_5y", period, row["5年期以上LPR"]);
    }
    for (const row of fiscalRevenueRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("fiscal_revenue", period, row["当月"]);
      push("fiscal_revenue_yoy", period, row["当月-同比增长"]);
      push("fiscal_revenue_mom", period, row["当月-环比增长"]);
      push("fiscal_revenue_cumulative", period, row["累计"]);
      push("fiscal_revenue_cumulative_yoy", period, row["累计-同比增长"]);
    }
    for (const row of taxReceiptsRows) {
      if (!row) continue;
      const period = parseGdpPeriod(row["季度"]);
      push("tax_revenue", period, row["税收收入合计"]);
      push("tax_revenue_yoy", period, row["较上年同期"]);
      push("tax_revenue_qoq", period, row["季度环比"]);
    }
    for (const row of fixedAssetRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("fixed_asset_investment", period, row["当月"]);
      push("fixed_asset_investment_yoy", period, row["同比增长"]);
      push("fixed_asset_investment_mom", period, row["环比增长"]);
      push("fixed_asset_investment_cumulative", period, row["自年初累计"]);
    }
    for (const row of retailSalesRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("retail_sales", period, row["当月"]);
      push("retail_sales_yoy", period, row["同比增长"]);
      push("retail_sales_mom", period, row["环比增长"]);
      push("retail_sales_cumulative", period, row["累计"]);
      push("retail_sales_cumulative_yoy", period, row["累计-同比增长"]);
    }
    for (const row of industrialRows) {
      if (!row) continue;
      const period = parseCpiPeriod(row["月份"]);
      push("industrial_value_added_yoy", period, row["同比增长"]);
      push("industrial_value_added_cumulative_yoy", period, row["累计增长"]);
    }
    const rows = [];
    for (const [indicator] of MACRO_META) {
      const items = byIndicator.get(indicator)
        .sort((a, b) => b.period.localeCompare(a.period))
        .slice(0, limit);
      for (const item of items) rows.push(item);
    }
    const warnings = result.errors && typeof result.errors === "object"
      ? Object.entries(result.errors).map(([key, message]) => `${key}: ${message}`)
      : [];
    const data = {
      count: rows.length,
      fields: MACRO_FIELDS.slice(),
      units: Object.fromEntries(MACRO_META),
      rows,
    };
    if (warnings.length > 0) data.warnings = warnings;
    return {
      source: this.name,
      data,
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchNews(p) {
    const limit = clampInt(p.limit, 1, 100, 5);
    let result;
    try {
      result = await this._bridge({ action: "global_news", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare news bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawTime = String(row["发布时间"] || "").trim();
      let time = null;
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawTime)) {
        time = `${rawTime.replace(" ", "T")}+08:00`;
      } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(rawTime)) {
        time = rawTime;
      }
      if (!time) continue;
      const title = row["标题"] === null || row["标题"] === undefined ? "" : String(row["标题"]).trim();
      if (!title) continue;
      rows.push({
        time,
        title,
        source: "eastmoney",
        url: row["链接"] === null || row["链接"] === undefined ? null : String(row["链接"]),
        summary: row["摘要"] === null || row["摘要"] === undefined ? null : String(row["摘要"]),
      });
    }
    rows.sort((a, b) => b.time.localeCompare(a.time));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NEWS_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSector(p) {
    const limit = clampInt(p.limit, 1, 200, 20);
    let result;
    try {
      result = await this._bridge({ action: "sector_summary", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare sector bridge 返回格式不符合预期");
    }
    const summaryRows = result.summary && Array.isArray(result.summary.rows) ? result.summary.rows : [];
    const nameRows = result.names && Array.isArray(result.names.rows) ? result.names.rows : [];
    const codeByName = new Map();
    for (const item of nameRows) {
      if (!item) continue;
      const name = String(item.name || "").trim();
      const code = String(item.code || "").trim();
      if (name && code) codeByName.set(name, code);
    }
    const rows = [];
    for (const row of summaryRows) {
      if (!row) continue;
      const name = String(row["板块"] || "").trim();
      if (!name) continue;
      const netInYi = num(row["净流入"]);
      const amountInYi = num(row["总成交额"]);
      const mainFlow = netInYi === null ? null : netInYi * 1e8;
      const totalAmount = amountInYi === null ? null : amountInYi * 1e8;
      const ratio = mainFlow === null || totalAmount === null || totalAmount === 0
        ? null : (mainFlow / totalAmount) * 100;
      rows.push({
        code: codeByName.get(name) || null,
        name,
        change_pct: num(row["涨跌幅"]),
        main_flow: mainFlow,
        main_flow_pct: ratio,
        total_amount: totalAmount,
        up_count: num(row["上涨家数"]),
        down_count: num(row["下跌家数"]),
        avg_price: num(row["均价"]),
        leader: row["领涨股"] === null || row["领涨股"] === undefined ? null : String(row["领涨股"]),
        leader_price: num(row["领涨股-最新价"]),
        leader_pct: num(row["领涨股-涨跌幅"]),
      });
    }
    rows.sort((a, b) => {
      const av = a.change_pct === null ? -Infinity : a.change_pct;
      const bv = b.change_pct === null ? -Infinity : b.change_pct;
      return bv - av;
    });
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: SECTOR_FIELDS.slice(),
        units: {
          change_pct: "%", main_flow: "元", main_flow_pct: "%", total_amount: "元",
          avg_price: "元", leader_price: "元", leader_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchHot(p) {
    const category = String(p.category || "stock").toLowerCase();
    if (category !== "stock") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", "AKShare hot 目前仅支持 category=stock");
    }
    const limit = clampInt(p.limit, 1, 100, 20);
    let result;
    try {
      result = await this._bridge({ action: "hot_rank", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare hot bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rank = num(row["当前排名"]);
      if (rank === null) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      if (/^(sh|sz|bj)\d{6}$/i.test(rawCode)) code = rawCode.toLowerCase();
      else {
        try { code = normalizeCode(rawCode); } catch (err) { continue; }
      }
      rows.push({
        rank,
        code,
        name: row["股票名称"] === null || row["股票名称"] === undefined ? null : String(row["股票名称"]),
        heat: null,
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        change_amount: num(row["涨跌额"]),
      });
    }
    rows.sort((a, b) => a.rank - b.rank);
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: HOT_FIELDS.slice(),
        units: { change_pct: "%", price: "元", change_amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchTradeCalendar(p) {
    const now = new Date(this._now());
    const parseDateParam = (value, name) => {
      const dt = parseDateOnly(String(value || ""));
      if (!dt) throw new ProviderError("INVALID_PARAM", `${name} 须为 YYYY-MM-DD`);
      return dt;
    };
    let rangeStart;
    let rangeEnd;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      rangeStart = rangeEnd = parseDateParam(p.date, "date");
    } else if (p.year !== undefined && p.year !== null && p.year !== "") {
      if (!/^\d{4}$/.test(String(p.year))) throw new ProviderError("INVALID_PARAM", "year 须为 4 位年份");
      const y = Number(p.year);
      rangeStart = new Date(Date.UTC(y, 0, 1));
      rangeEnd = new Date(Date.UTC(y, 11, 31));
    } else if ((p.start !== undefined && p.start !== null && p.start !== "")
      || (p.end !== undefined && p.end !== null && p.end !== "")) {
      if (!p.start || !p.end) throw new ProviderError("INVALID_PARAM", "start 与 end 须同时提供");
      rangeStart = parseDateParam(p.start, "start");
      rangeEnd = parseDateParam(p.end, "end");
      if (rangeStart > rangeEnd) throw new ProviderError("INVALID_PARAM", "start 不能晚于 end");
    } else {
      const y = now.getUTCFullYear();
      const m = now.getUTCMonth();
      rangeStart = new Date(Date.UTC(y, m, 1));
      rangeEnd = new Date(Date.UTC(y, m + 1, 0));
    }
    const tradingOnly = parseBoolParam(p.trading_only, false);
    const limit = clampInt(p.limit, 1, 1000, 400);
    const offsetRaw = Number(p.offset);
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.trunc(offsetRaw) : 0;

    let result;
    try {
      result = await this._bridge({ action: "trade_calendar", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare trade_calendar bridge 返回格式不符合预期");
    }
    const tradeDates = [...new Set(result.rows
      .map((row) => String(row && row.trade_date ? row.trade_date : "").slice(0, 10))
      .filter((dateStr) => /^\d{4}-\d{2}-\d{2}$/.test(dateStr)))].sort();
    if (tradeDates.length === 0) throw new ProviderError("NO_DATA", "AKShare 交易日历返回为空");
    const coverageStart = tradeDates[0];
    const coverageEnd = tradeDates[tradeDates.length - 1];
    const requestedStart = formatDateUtc(rangeStart);
    const requestedEnd = formatDateUtc(rangeEnd);
    const effectiveStart = requestedStart < coverageStart ? coverageStart : requestedStart;
    const effectiveEnd = requestedEnd > coverageEnd ? coverageEnd : requestedEnd;
    if (effectiveStart > effectiveEnd) {
      throw new ProviderError(
        "OUT_OF_RANGE",
        `交易日历数据源覆盖 ${coverageStart} 至 ${coverageEnd}；请求范围 ${requestedStart}~${requestedEnd} 无交集`
      );
    }
    const openSet = new Set(tradeDates);
    const lastIn = {
      week: new Map(), month: new Map(), quarter: new Map(), year: new Map(),
    };
    for (const dateStr of tradeDates) {
      const quarter = `${dateStr.slice(0, 4)}-Q${Math.floor((Number(dateStr.slice(5, 7)) - 1) / 3) + 1}`;
      lastIn.week.set(weekKey(dateStr), dateStr);
      lastIn.month.set(dateStr.slice(0, 7), dateStr);
      lastIn.quarter.set(quarter, dateStr);
      lastIn.year.set(dateStr.slice(0, 4), dateStr);
    }
    const allRows = [];
    let cursor = parseDateOnly(effectiveStart);
    const end = parseDateOnly(effectiveEnd);
    while (cursor && end && cursor <= end) {
      const dateStr = formatDateUtc(cursor);
      const isOpen = openSet.has(dateStr);
      if (!tradingOnly || isOpen) {
        const quarter = `${dateStr.slice(0, 4)}-Q${Math.floor((Number(dateStr.slice(5, 7)) - 1) / 3) + 1}`;
        allRows.push({
          date: dateStr,
          is_open: isOpen,
          is_last_of_week: isOpen && lastIn.week.get(weekKey(dateStr)) === dateStr,
          is_last_of_month: isOpen && lastIn.month.get(dateStr.slice(0, 7)) === dateStr,
          is_last_of_quarter: isOpen && lastIn.quarter.get(quarter) === dateStr,
          is_last_of_year: isOpen && lastIn.year.get(dateStr.slice(0, 4)) === dateStr,
        });
      }
      cursor = addDaysUtc(cursor, 1);
    }
    const rows = allRows.slice(offset, offset + limit);
    return {
      source: this.name,
      data: {
        count: rows.length,
        total: allRows.length,
        offset,
        limit,
        trading_only: tradingOnly,
        fields: TRADE_CALENDAR_FIELDS.slice(),
        coverage: { start: coverageStart, end: coverageEnd },
        range: {
          requested_start: requestedStart,
          requested_end: requestedEnd,
          effective_start: effectiveStart,
          effective_end: effectiveEnd,
        },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchTechnical(p) {
    const code = normalizeCode(p.code || "sh600519");
    const count = clampInt(p.count, 1, 100, 5);
    const nowMs = this._now();
    const days = Math.max(430, (count + 130) * 2);
    const startDate = compactDate(nowMs - days * DAY_MS);
    const endDate = compactDate(nowMs);
    const history = (await this._history(code, startDate, endDate, "qfq"))
      .sort((a, b) => a.date.localeCompare(b.date));
    const allRows = computeTechnicalRows(history);
    const rows = allRows.slice(-count).map((row) => ({ ...row, code }));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: TECHNICAL_FIELDS.slice(),
        units: {
          close: "元", ma5: "元", ma10: "元", ma20: "元", ma30: "元", ma60: "元", ma120: "元", ma250: "元",
          ema12: "元", ema26: "元", ema50: "元", macd_dif: "元", macd_dea: "元", macd_hist: "元",
          kdj_k: "指数", kdj_d: "指数", kdj_j: "指数",
          rsi2: "%", rsi6: "%", rsi12: "%", rsi24: "%",
          boll_upper: "元", boll_mid: "元", boll_lower: "元",
          bias6: "%", bias12: "%", bias24: "%", wr6: "%", wr10: "%",
          bbi: "元", psy: "%", psy_ma: "%", cci_14: "指数", obv: "手",
          sar: "元", pdi: "%", mdi: "%", adx: "%", adxr: "%", ar: "%", br: "%", vr: "%", vr_ma: "%",
          trix: "%", trix_ma: "%", dpo: "元", dpo_ma: "元", ene: "元", ene_upper: "元", ene_lower: "元",
          dma_ddd: "元", dma_ama: "元",
          chip_profit_rate: "%", chip_avg_cost: "元", chip_concentration_90: "%", chip_concentration_70: "%",
        },
        adj: "qfq",
        formula: "MA(5,10,20,30,60,120,250); EMA(12,26,50); MACD(12,26,9); KDJ(9,3,3); RSI(2,6,12,24,Wilder); BOLL(20,2); BIAS(6,12,24); WR(6,10); BBI=(MA3+MA6+MA12+MA24)/4; PSY(12)/PSYMA(6); CCI(14); OBV; SAR(0.02,0.02,0.2); DMI(14,ADX/ADXR Wilder); AR(26)/BR(26); VR(26)/VRMA(6); TRIX(12)/TRIXMA(9); DPO(20,6); ENE(10,11: mid=MA10, upper=mid*1.11, lower=mid*0.89); DMA(DDD=MA10−MA50, AMA=MA(DDD,10))",
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: `${DISCLAIMER}；技术指标为项目基于 AKShare 腾讯前复权日线按公开公式计算的派生值，非数据源直接提供，不保证与第三方终端逐位一致`,
      },
    };
  }

  async _fetchShareholderCount(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 100, 8);
    let result;
    try {
      result = await this._bridge({ action: "shareholder_count", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare shareholder_count bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const reportPeriod = String(row["股东户数统计截止日"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportPeriod)) continue;
      if (seen.has(reportPeriod)) continue;
      seen.add(reportPeriod);
      const noticeRaw = String(row["股东户数公告日期"] || "").slice(0, 10);
      rows.push({
        report_period: reportPeriod,
        notice_date: /^\d{4}-\d{2}-\d{2}$/.test(noticeRaw) ? noticeRaw : null,
        holder_count: num(row["股东户数-本次"]),
        prev_holder_count: num(row["股东户数-上次"]),
        holder_change: num(row["股东户数-增减"]),
        holder_change_pct: num(row["股东户数-增减比例"]),
        avg_hold_value: num(row["户均持股市值"]),
        avg_hold_shares: num(row["户均持股数量"]),
        total_market_cap: num(row["总市值"]),
        total_shares: num(row["总股本"]),
        shares_change: num(row["股本变动"]),
        shares_change_reason: row["股本变动原因"] === null || row["股本变动原因"] === undefined
          ? null : String(row["股本变动原因"]),
        price_change_pct: num(row["区间涨跌幅"]),
      });
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: SHAREHOLDER_COUNT_FIELDS.slice(),
        units: {
          holder_count: "户", prev_holder_count: "户", holder_change: "户",
          holder_change_pct: "%", avg_hold_value: "元", avg_hold_shares: "股",
          total_market_cap: "元", total_shares: "股", shares_change: "股", price_change_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchTopShareholders(p) {
    const code = normalizeCode(p.code || "sh600519");
    const explicitDate = normalizeReportDate(p.date);
    if (p.date !== undefined && p.date !== null && p.date !== "" && !explicitDate) {
      throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    }
    const candidates = explicitDate ? [explicitDate] : latestQuarterEnds(this._now(), 4);
    let result = null;
    let reportDate = null;
    let lastError = null;
    for (const candidate of candidates) {
      let current;
      try {
        current = await this._bridge({
          action: "top_shareholders",
          params: { symbol: code, date: candidate.replace(/-/g, "") },
        });
      } catch (err) {
        lastError = err instanceof ProviderError
          ? err : new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
        continue;
      }
      if (!current || current.ok !== true) {
        const error = current && current.error ? current.error : {};
        lastError = new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare top_shareholders bridge 返回格式不符合预期");
        continue;
      }
      const topRows = current.top10_holders && Array.isArray(current.top10_holders.rows) ? current.top10_holders.rows : [];
      const floatRows = current.top10_float_holders && Array.isArray(current.top10_float_holders.rows) ? current.top10_float_holders.rows : [];
      if (topRows.length === 0 && floatRows.length === 0) {
        lastError = new ProviderError("NO_DATA", `报告期 ${candidate} 十大股东数据为空`);
        continue;
      }
      result = current;
      reportDate = candidate;
      break;
    }
    if (!result) {
      if (lastError) throw lastError;
      throw new ProviderError("NO_DATA", "AKShare 十大股东数据为空");
    }
    const rows = [];
    const pushRows = (sourceRows, scope, natureField, ratioField) => {
      for (const row of sourceRows || []) {
        if (!row) continue;
        const rank = num(row["名次"]);
        if (rank === null) continue;
        const rawChange = row["增减"];
        const changeText = rawChange === null || rawChange === undefined ? null : String(rawChange);
        let shareChange = null;
        if (changeText === "不变") shareChange = 0;
        else if (changeText !== null && /^-?\d+(\.\d+)?$/.test(changeText.trim())) shareChange = Number(changeText.trim());
        rows.push({
          report_period: reportDate,
          holder_scope: scope,
          rank,
          shareholder_name: row["股东名称"] === null || row["股东名称"] === undefined ? null : String(row["股东名称"]),
          holder_nature: natureField && row[natureField] !== null && row[natureField] !== undefined
            ? String(row[natureField]) : null,
          share_class: row["股份类型"] === null || row["股份类型"] === undefined ? null : String(row["股份类型"]),
          shares: num(row["持股数"]),
          holding_ratio: num(row[ratioField]),
          share_change: shareChange,
          share_change_text: changeText,
          change_ratio: num(row["变动比率"]),
        });
      }
    };
    const topRows = result.top10_holders && Array.isArray(result.top10_holders.rows) ? result.top10_holders.rows : [];
    const floatRows = result.top10_float_holders && Array.isArray(result.top10_float_holders.rows)
      ? result.top10_float_holders.rows : [];
    pushRows(topRows, "top10_holders", null, "占总股本持股比例");
    pushRows(floatRows, "top10_float_holders", "股东性质", "占总流通股本持股比例");
    rows.sort((a, b) => {
      if (a.holder_scope !== b.holder_scope) return a.holder_scope === "top10_holders" ? -1 : 1;
      return a.rank - b.rank;
    });
    const warnings = result.errors && typeof result.errors === "object"
      ? Object.entries(result.errors).map(([key, message]) => `${key}: ${message}`) : [];
    const data = {
      code,
      report_period: reportDate,
      count: rows.length,
      fields: TOP_SHAREHOLDER_FIELDS.slice(),
      units: { shares: "股", holding_ratio: "%", share_change: "股", change_ratio: "%" },
      rows,
    };
    if (warnings.length > 0) data.warnings = warnings;
    return {
      source: this.name,
      data,
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchDividend(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 100, 8);
    let result;
    try {
      result = await this._bridge({ action: "dividend_detail", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare dividend_detail bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const reportPeriod = dateOrNull(row["报告期"]);
      if (!reportPeriod || seen.has(reportPeriod)) continue;
      seen.add(reportPeriod);
      const rawYield = num(row["现金分红-股息率"]);
      const desc = row["现金分红-现金分红比例描述"];
      const progress = row["方案进度"];
      const cashRatio = num(row["现金分红-现金分红比例"]);
      const totalShares = num(row["总股本"]);
      const totalCashDividend = cashRatio === null || totalShares === null ? null : round6((cashRatio / 10) * totalShares);
      rows.push({
        report_period: reportPeriod,
        earnings_disclosure_date: dateOrNull(row["业绩披露日期"]),
        bonus_total_ratio: num(row["送转股份-送转总比例"]),
        bonus_share_ratio: num(row["送转股份-送股比例"]),
        transfer_share_ratio: num(row["送转股份-转股比例"]),
        cash_dividend_ratio: cashRatio,
        total_cash_dividend: totalCashDividend,
        cash_dividend_desc: desc === null || desc === undefined ? null : String(desc),
        dividend_yield: rawYield === null ? null : round6(rawYield * 100),
        eps: num(row["每股收益"]),
        bvps: num(row["每股净资产"]),
        capital_reserve_per_share: num(row["每股公积金"]),
        undistributed_profit_per_share: num(row["每股未分配利润"]),
        net_profit_yoy: num(row["净利润同比增长"]),
        total_shares: totalShares,
        plan_notice_date: dateOrNull(row["预案公告日"]),
        record_date: dateOrNull(row["股权登记日"]),
        ex_dividend_date: dateOrNull(row["除权除息日"]),
        progress: progress === null || progress === undefined ? null : String(progress),
        latest_notice_date: dateOrNull(row["最新公告日期"]),
      });
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: DIVIDEND_FIELDS.slice(),
        units: {
          cash_dividend_ratio: "元/10股", total_cash_dividend: "元", dividend_yield: "%", eps: "元", bvps: "元",
          capital_reserve_per_share: "元", undistributed_profit_per_share: "元",
          net_profit_yoy: "%", total_shares: "股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSuspension(p) {
    let queryDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      queryDate = normalizeReportDate(p.date);
      if (!queryDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    let result;
    try {
      result = await this._bridge({ action: "suspension_list", params: { date: queryDate.replace(/-/g, "") } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare suspension_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (seen.has(code)) continue;
      seen.add(code);
      const textOrNull = (value) => (value === null || value === undefined ? null : String(value));
      rows.push({
        date: queryDate,
        code,
        name: textOrNull(row["名称"]),
        suspend_date: dateOrNull(row["停牌时间"]),
        suspend_until: dateOrNull(row["停牌截止时间"]),
        suspend_period: textOrNull(row["停牌期限"]),
        suspend_reason: textOrNull(row["停牌原因"]),
        market: textOrNull(row["所属市场"]),
        expected_resume_date: dateOrNull(row["预计复牌时间"]),
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    return {
      source: this.name,
      data: {
        date: queryDate,
        count: rows.length,
        fields: SUSPENSION_FIELDS.slice(),
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexConstituent(p) {
    const indexCode = normalizeIndexCode(p.index || p.code || "sh000300");
    if (!indexCode) throw new ProviderError("INVALID_PARAM", "index 须为 sh/sz 前缀的 6 位指数代码或 6 位代码");
    const limit = clampInt(p.limit, 1, 500, 300);
    let result;
    try {
      result = await this._bridge({ action: "index_constituents", params: { symbol: indexCode.slice(2) } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_constituents bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row.symbol || row.code || "");
      } catch (err) {
        continue;
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);
      rows.push({
        index_code: indexCode,
        code,
        name: row.name === null || row.name === undefined ? null : String(row.name),
        price: num(row.trade),
        change_pct: num(row.changepercent),
        pe_ttm: num(row.per),
        pb: num(row.pb),
        market_cap: num(row.mktcap),
        float_market_cap: num(row.nmc),
        turnover_rate: num(row.turnoverratio),
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        index_code: indexCode,
        count: sliced.length,
        fields: INDEX_CONSTITUENT_FIELDS.slice(),
        units: { price: "元", change_pct: "%", pe_ttm: "倍", pb: "倍", market_cap: "万元", float_market_cap: "万元", turnover_rate: "%" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBuyback(p) {
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      try {
        codeFilter = normalizeCode(p.code);
      } catch (err) {
        throw new ProviderError("INVALID_PARAM", "code 须为 A 股代码（如 sh688328）");
      }
    }
    const limit = clampInt(p.limit, 1, 500, 10);
    let result;
    try {
      result = await this._bridge({ action: "repurchase_list", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare repurchase_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value));
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["股票代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (codeFilter && code !== codeFilter) continue;
      rows.push({
        code,
        name: textOrNull(row["股票简称"]),
        latest_price: num(row["最新价"]),
        planned_price_cap: num(row["计划回购价格区间"]),
        planned_shares_min: num(row["计划回购数量区间-下限"]),
        planned_shares_max: num(row["计划回购数量区间-上限"]),
        planned_ratio_min: num(row["占公告前一日总股本比例-下限"]),
        planned_ratio_max: num(row["占公告前一日总股本比例-上限"]),
        planned_amount_min: num(row["计划回购金额区间-下限"]),
        planned_amount_max: num(row["计划回购金额区间-上限"]),
        start_date: dateOrNull(row["回购起始时间"]),
        progress: textOrNull(row["实施进度"]),
        repurchased_price_min: num(row["已回购股份价格区间-下限"]),
        repurchased_price_max: num(row["已回购股份价格区间-上限"]),
        repurchased_shares: num(row["已回购股份数量"]),
        repurchased_amount: num(row["已回购金额"]),
        latest_notice_date: dateOrNull(row["最新公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.latest_notice_date || "").localeCompare(a.latest_notice_date || "");
      if (byDate !== 0) return byDate;
      return a.code.localeCompare(b.code);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.start_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: BUYBACK_FIELDS.slice(),
        units: {
          latest_price: "元", planned_price_cap: "元", planned_shares_min: "股",
          planned_shares_max: "股", planned_ratio_min: "%", planned_ratio_max: "%",
          planned_amount_min: "元", planned_amount_max: "元",
          repurchased_price_min: "元", repurchased_price_max: "元",
          repurchased_shares: "股", repurchased_amount: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBlockTrade(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "block_trade_detail", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare block_trade_detail bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["交易日期"]);
      if (!date) continue;
      let rowCode = code;
      const rawCode = String(row["证券代码"] || "").trim();
      if (rawCode) {
        try {
          rowCode = normalizeCode(rawCode);
        } catch (err) {
          continue;
        }
      }
      const rawPremium = num(row["折溢率"]);
      rows.push({
        date,
        code: rowCode,
        name: textOrNull(row["证券简称"]),
        change_pct: num(row["涨跌幅"]),
        close_price: num(row["收盘价"]),
        trade_price: num(row["成交价"]),
        premium_discount: rawPremium === null ? null : round6(rawPremium * 100),
        volume: num(row["成交量"]),
        amount: num(row["成交额"]),
        amount_float_ratio: num(row["成交额/流通市值"]),
        buyer: textOrNull(row["买方营业部"]),
        seller: textOrNull(row["卖方营业部"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = b.date.localeCompare(a.date);
      if (byDate !== 0) return byDate;
      const byPrice = (b.trade_price || 0) - (a.trade_price || 0);
      if (byPrice !== 0) return byPrice;
      return `${a.buyer || ""}|${a.seller || ""}`.localeCompare(`${b.buyer || ""}|${b.seller || ""}`);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.date}|${row.trade_price}|${row.buyer}|${row.seller}|${row.volume}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: BLOCK_TRADE_FIELDS.slice(),
        units: {
          change_pct: "%", close_price: "元", trade_price: "元", premium_discount: "%",
          volume: "股", amount: "元", amount_float_ratio: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLimitUp(p) {
    let queryDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      queryDate = normalizeReportDate(p.date);
      if (!queryDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    const limit = clampInt(p.limit, 1, 500, 500);
    let result;
    try {
      result = await this._bridge({ action: "limit_up_pool", params: { date: queryDate.replace(/-/g, "") } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare limit_up_pool bridge 返回格式不符合预期");
    }
    const timeOrNull = (value) => {
      const s = String(value || "").trim();
      if (/^\d{6}$/.test(s)) return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
      if (/^\d{2}:\d{2}:\d{2}$/.test(s)) return s;
      return null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (seen.has(code)) continue;
      seen.add(code);
      rows.push({
        date: queryDate,
        code,
        name: textOrNull(row["名称"]),
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        amount: num(row["成交额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: num(row["总市值"]),
        turnover_rate: num(row["换手率"]),
        seal_amount: num(row["封板资金"]),
        first_seal_time: timeOrNull(row["首次封板时间"]),
        last_seal_time: timeOrNull(row["最后封板时间"]),
        broken_count: num(row["炸板次数"]),
        limit_stat: textOrNull(row["涨停统计"]),
        streak: num(row["连板数"]),
        industry: textOrNull(row["所属行业"]),
      });
    }
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        date: queryDate,
        count: sliced.length,
        fields: LIMIT_UP_FIELDS.slice(),
        units: {
          change_pct: "%", price: "元", amount: "元", float_market_cap: "元",
          total_market_cap: "元", turnover_rate: "%", seal_amount: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBrokenBoard(p) {
    let queryDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      queryDate = normalizeReportDate(p.date);
      if (!queryDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    const limit = clampInt(p.limit, 1, 500, 500);
    let result;
    try {
      result = await this._bridge({ action: "broken_board_pool", params: { date: queryDate.replace(/-/g, "") } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare broken_board_pool bridge 返回格式不符合预期");
    }
    const timeOrNull = (value) => {
      const s = String(value || "").trim();
      if (/^\d{6}$/.test(s)) return `${s.slice(0, 2)}:${s.slice(2, 4)}:${s.slice(4, 6)}`;
      if (/^\d{2}:\d{2}:\d{2}$/.test(s)) return s;
      return null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (seen.has(code)) continue;
      seen.add(code);
      rows.push({
        date: queryDate,
        code,
        name: textOrNull(row["名称"]),
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        limit_price: num(row["涨停价"]),
        amount: num(row["成交额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: num(row["总市值"]),
        turnover_rate: num(row["换手率"]),
        speed_pct: num(row["涨速"]),
        first_seal_time: timeOrNull(row["首次封板时间"]),
        broken_count: num(row["炸板次数"]),
        limit_stat: textOrNull(row["涨停统计"]),
        amplitude: num(row["振幅"]),
        industry: textOrNull(row["所属行业"]),
      });
    }
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        date: queryDate,
        count: sliced.length,
        fields: BROKEN_BOARD_FIELDS.slice(),
        units: {
          change_pct: "%", price: "元", limit_price: "元", amount: "元",
          float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
          speed_pct: "%", amplitude: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchRestrictedRelease(p) {
    const code = normalizeCode(p.code || "sh600000");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 100, 20);
    let result;
    try {
      result = await this._bridge({ action: "restricted_release_queue", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare restricted_release_queue bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["解禁时间"]);
      if (!date) continue;
      const totalRatio = num(row["占总市值比例"]);
      const floatRatio = num(row["占流通市值比例"]);
      rows.push({
        date,
        code,
        shareholder_count: num(row["解禁股东数"]),
        release_shares: num(row["解禁数量"]),
        actual_release_shares: num(row["实际解禁数量"]),
        unreleased_shares: num(row["未解禁数量"]),
        actual_release_market_value: num(row["实际解禁数量市值"]),
        total_market_cap_ratio: totalRatio === null ? null : round6(totalRatio * 100),
        float_market_cap_ratio: floatRatio === null ? null : round6(floatRatio * 100),
        pre_release_close: num(row["解禁前一交易日收盘价"]),
        share_type: textOrNull(row["限售股类型"]),
        change_20d_before: num(row["解禁前20日涨跌幅"]),
        change_20d_after: num(row["解禁后20日涨跌幅"]),
      });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.date)) continue;
      seen.add(row.date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: RESTRICTED_RELEASE_FIELDS.slice(),
        units: {
          release_shares: "股", actual_release_shares: "股", unreleased_shares: "股",
          actual_release_market_value: "元", total_market_cap_ratio: "%",
          float_market_cap_ratio: "%", pre_release_close: "元",
          change_20d_before: "%", change_20d_after: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIpoReview(p) {
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "ipo_review_list", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare ipo_review_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value));
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const companyName = textOrNull(row["企业名称"]);
      if (!companyName) continue;
      rows.push({
        company_name: companyName,
        stock_short_name: textOrNull(row["股票简称"]),
        stock_code: textOrNull(row["股票代码"]),
        board: textOrNull(row["上市板块"]),
        review_date: dateOrNull(row["上会日期"]),
        review_status: textOrNull(row["审核状态"]),
        committee: textOrNull(row["发审委委员"]),
        lead_underwriter: textOrNull(row["主承销商"]),
        issue_shares: num(row["发行数量(股)"]),
        planned_funding: num(row["拟融资额(元)"]),
        announcement_date: dateOrNull(row["公告日期"]),
        listing_date: dateOrNull(row["上市日期"]),
      });
    }
    rows.sort((a, b) => {
      const byReview = (b.review_date || "").localeCompare(a.review_date || "");
      if (byReview !== 0) return byReview;
      const byAnnounce = (b.announcement_date || "").localeCompare(a.announcement_date || "");
      if (byAnnounce !== 0) return byAnnounce;
      return a.company_name.localeCompare(b.company_name);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.company_name}|${row.review_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: IPO_REVIEW_FIELDS.slice(),
        units: { issue_shares: "股", planned_funding: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbAgency(p) {
    let startDate;
    let endDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      const d = normalizeReportDate(p.date);
      if (!d) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
      startDate = d;
      endDate = d;
    } else if ((p.start_date !== undefined && p.start_date !== null && p.start_date !== "") ||
      (p.end_date !== undefined && p.end_date !== null && p.end_date !== "")) {
      startDate = normalizeReportDate(p.start_date || p.end_date);
      endDate = normalizeReportDate(p.end_date || p.start_date);
      if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不得晚于 end_date");
    } else {
      const nowMs = this._now();
      endDate = formatDateUtc(new Date(nowMs));
      startDate = formatDateUtc(new Date(nowMs - 6 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 500, 100);
    let result;
    try {
      result = await this._bridge({
        action: "lhb_agency_list",
        params: { start_date: startDate.replace(/-/g, ""), end_date: endDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_agency_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["代码"] || "").trim();
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      rows.push({
        date: dateOrNull(row["上榜日期"]),
        code,
        name: textOrNull(row["名称"]),
        close_price: num(row["收盘价"]),
        change_pct: num(row["涨跌幅"]),
        buyer_institution_count: num(row["买方机构数"]),
        seller_institution_count: num(row["卖方机构数"]),
        institution_buy_amount: num(row["机构买入总额"]),
        institution_sell_amount: num(row["机构卖出总额"]),
        institution_net_buy: num(row["机构买入净额"]),
        market_amount: num(row["市场总成交额"]),
        net_buy_ratio: num(row["机构净买额占总成交额比"]),
        turnover_rate: num(row["换手率"]),
        float_market_cap: num(row["流通市值"]),
        reason: textOrNull(row["上榜原因"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      const byNet = (b.institution_net_buy || 0) - (a.institution_net_buy || 0);
      if (byNet !== 0) return byNet;
      return a.code.localeCompare(b.code);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.date || ""}|${row.reason || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_AGENCY_FIELDS.slice(),
        units: {
          close_price: "元", change_pct: "%", institution_buy_amount: "元",
          institution_sell_amount: "元", institution_net_buy: "元",
          market_amount: "元", net_buy_ratio: "%", turnover_rate: "%",
          float_market_cap: "亿元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbActiveSeats(p) {
    let startDate;
    let endDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      const d = normalizeReportDate(p.date);
      if (!d) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
      startDate = d;
      endDate = d;
    } else if ((p.start_date !== undefined && p.start_date !== null && p.start_date !== "") ||
      (p.end_date !== undefined && p.end_date !== null && p.end_date !== "")) {
      startDate = normalizeReportDate(p.start_date || p.end_date);
      endDate = normalizeReportDate(p.end_date || p.start_date);
      if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不得晚于 end_date");
    } else {
      const nowMs = this._now();
      endDate = formatDateUtc(new Date(nowMs));
      startDate = formatDateUtc(new Date(nowMs - 6 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 500, 100);
    let result;
    try {
      result = await this._bridge({
        action: "lhb_active_seats_list",
        params: { start_date: startDate.replace(/-/g, ""), end_date: endDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_active_seats_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const seatName = textOrNull(row["营业部名称"]);
      if (!seatName) continue;
      rows.push({
        date: dateOrNull(row["上榜日"]),
        seat_name: seatName,
        seat_code: textOrNull(row["营业部代码"]) || "",
        buy_stock_count: num(row["买入个股数"]),
        sell_stock_count: num(row["卖出个股数"]),
        buy_amount: num(row["买入总金额"]),
        sell_amount: num(row["卖出总金额"]),
        net_amount: num(row["总买卖净额"]),
        stocks_bought: textOrNull(row["买入股票"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      const byNet = (b.net_amount || 0) - (a.net_amount || 0);
      if (byNet !== 0) return byNet;
      return (a.seat_code || a.seat_name || "").localeCompare(b.seat_code || b.seat_name || "");
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.seat_code || row.seat_name || ""}|${row.date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_ACTIVE_SEATS_FIELDS.slice(),
        units: { buy_amount: "元", sell_amount: "元", net_amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbSeats(p) {
    const code = normalizeCode(p.code || "sh603991");
    const dateStr = normalizeReportDate(p.date || "2026-12-15");
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const limit = clampInt(p.limit, 1, 100, 10);
    const rows = [];
    for (const side of ["买入", "卖出"]) {
      let result;
      try {
        result = await this._bridge({
          action: "lhb_stock_seats",
          params: { symbol: code.replace(/^(sh|sz|bj)/, ""), date: dateStr.replace(/-/g, ""), flag: side },
        });
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
      }
      if (!result || result.ok !== true || !Array.isArray(result.rows)) {
        const error = result && result.error ? result.error : {};
        throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_stock_seats bridge 返回格式不符合预期");
      }
      for (const row of result.rows) {
        if (!row) continue;
        const seatName = row["交易营业部名称"];
        if (seatName === null || seatName === undefined || String(seatName).trim() === "") continue;
        const buyRatio = num(row["买入金额-占总成交比例"]);
        const sellRatio = num(row["卖出金额-占总成交比例"]);
        rows.push({
          date: dateStr,
          code,
          side,
          rank: num(row["序号"]),
          seat_name: String(seatName).trim(),
          buy_amount: num(row["买入金额"]),
          buy_ratio: buyRatio === null ? null : round6(buyRatio * 100),
          sell_amount: num(row["卖出金额"]),
          sell_ratio: sellRatio === null ? null : round6(sellRatio * 100),
          net_amount: num(row["净额"]),
          reason: row["类型"] === null || row["类型"] === undefined ? null : String(row["类型"]),
        });
      }
    }
    const sideOrder = { "买入": 0, "卖出": 1 };
    rows.sort((a, b) => {
      const bySide = (sideOrder[a.side] ?? 9) - (sideOrder[b.side] ?? 9);
      if (bySide !== 0) return bySide;
      return (a.rank || 0) - (b.rank || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.date}|${row.side}|${row.rank}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_SEATS_FIELDS.slice(),
        units: {
          buy_amount: "元", buy_ratio: "%", sell_amount: "元", sell_ratio: "%",
          net_amount: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbSeatRank(p) {
    const period = p.period || "近一月";
    if (!["近一月", "近三月", "近六月", "近一年"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 须为 近一月/近三月/近六月/近一年");
    }
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "lhb_seat_rank", params: { period } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_seat_rank bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const seatName = row["营业部名称"];
      if (seatName === null || seatName === undefined || String(seatName).trim() === "") continue;
      rows.push({
        period,
        seat_name: String(seatName).trim(),
        buy_count_1d: num(row["上榜后1天-买入次数"]),
        avg_return_1d: num(row["上榜后1天-平均涨幅"]),
        win_probability_1d: num(row["上榜后1天-上涨概率"]),
        buy_count_2d: num(row["上榜后2天-买入次数"]),
        avg_return_2d: num(row["上榜后2天-平均涨幅"]),
        win_probability_2d: num(row["上榜后2天-上涨概率"]),
        buy_count_3d: num(row["上榜后3天-买入次数"]),
        avg_return_3d: num(row["上榜后3天-平均涨幅"]),
        win_probability_3d: num(row["上榜后3天-上涨概率"]),
        buy_count_5d: num(row["上榜后5天-买入次数"]),
        avg_return_5d: num(row["上榜后5天-平均涨幅"]),
        win_probability_5d: num(row["上榜后5天-上涨概率"]),
        buy_count_10d: num(row["上榜后10天-买入次数"]),
        avg_return_10d: num(row["上榜后10天-平均涨幅"]),
        win_probability_10d: num(row["上榜后10天-上涨概率"]),
      });
    }
    rows.sort((a, b) => {
      const pa = a.win_probability_1d;
      const pb = b.win_probability_1d;
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      if (pb !== pa) return pb - pa;
      return (b.buy_count_1d || 0) - (a.buy_count_1d || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.period}|${row.seat_name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_SEAT_RANK_FIELDS.slice(),
        units: {
          avg_return_1d: "%", win_probability_1d: "%",
          avg_return_2d: "%", win_probability_2d: "%",
          avg_return_3d: "%", win_probability_3d: "%",
          avg_return_5d: "%", win_probability_5d: "%",
          avg_return_10d: "%", win_probability_10d: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchResearchReport(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({
        action: "research_report_list",
        params: { symbol: code.replace(/^(sh|sz|bj)/, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare research_report_list bridge 返回格式不符合预期");
    }
    const columns = Array.isArray(result.columns) ? result.columns : [];
    const forecastYears = [];
    for (const column of columns) {
      const m = /^(\d{4})-盈利预测-收益$/.exec(String(column));
      if (m && !forecastYears.includes(m[1])) forecastYears.push(m[1]);
    }
    forecastYears.sort();
    const yearSlots = forecastYears.slice(0, 3);
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const reportTitle = textOrNull(row["报告名称"]);
      if (!reportTitle) continue;
      let stockCode = code;
      const rawCode = textOrNull(row["股票代码"]);
      if (rawCode) {
        try {
          stockCode = normalizeCode(rawCode);
        } catch (err) {
          stockCode = rawCode;
        }
      }
      const dateStr = textOrNull(row["日期"]);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || "").slice(0, 10)) ? String(dateStr).slice(0, 10) : null;
      const item = {
        stock_code: stockCode,
        stock_name: textOrNull(row["股票简称"]),
        report_title: reportTitle,
        rating: textOrNull(row["东财评级"]),
        institution: textOrNull(row["机构"]),
        report_count_1m: num(row["近一月个股研报数"]),
        industry: textOrNull(row["行业"]),
        date,
        pdf_url: textOrNull(row["报告PDF链接"]),
      };
      for (let i = 0; i < 3; i += 1) {
        const year = yearSlots[i] || null;
        item[`forecast_year_${i + 1}`] = year;
        item[`forecast_eps_${i + 1}`] = year ? num(row[`${year}-盈利预测-收益`]) : null;
        item[`forecast_pe_${i + 1}`] = year ? num(row[`${year}-盈利预测-市盈率`]) : null;
      }
      rows.push(item);
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      return (b.institution || "").localeCompare(a.institution || "");
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.stock_code}|${row.date || ""}|${row.report_title}|${row.institution || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: RESEARCH_REPORT_FIELDS.slice(),
        units: {
          report_count_1m: "篇",
          forecast_eps_1: "元", forecast_pe_1: "倍",
          forecast_eps_2: "元", forecast_pe_2: "倍",
          forecast_eps_3: "元", forecast_pe_3: "倍",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchChinaBondYield(p) {
    let startDate;
    let endDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      const d = normalizeReportDate(p.date);
      if (!d) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
      startDate = d;
      endDate = d;
    } else if ((p.start_date !== undefined && p.start_date !== null && p.start_date !== "") ||
      (p.end_date !== undefined && p.end_date !== null && p.end_date !== "")) {
      startDate = normalizeReportDate(p.start_date || p.end_date);
      endDate = normalizeReportDate(p.end_date || p.start_date);
      if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不得晚于 end_date");
    } else {
      const nowMs = this._now();
      endDate = formatDateUtc(new Date(nowMs));
      startDate = formatDateUtc(new Date(nowMs - 29 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 1000, 100);
    let result;
    try {
      result = await this._bridge({
        action: "china_bond_yield",
        params: { start_date: startDate.replace(/-/g, ""), end_date: endDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare china_bond_yield bridge 返回格式不符合预期");
    }
    const curveFilter = p.curve === undefined || p.curve === null || p.curve === "" ? null : String(p.curve);
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const curveName = row["曲线名称"] === null || row["曲线名称"] === undefined ? null : String(row["曲线名称"]).trim();
      if (!curveName) continue;
      if (curveFilter && curveName !== curveFilter) continue;
      rows.push({
        curve_name: curveName,
        date: dateOrNull(row["日期"]),
        yield_3m: num(row["3月"]),
        yield_6m: num(row["6月"]),
        yield_1y: num(row["1年"]),
        yield_3y: num(row["3年"]),
        yield_5y: num(row["5年"]),
        yield_7y: num(row["7年"]),
        yield_10y: num(row["10年"]),
        yield_30y: num(row["30年"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      return a.curve_name.localeCompare(b.curve_name);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.curve_name}|${row.date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CHINA_BOND_YIELD_FIELDS.slice(),
        units: {
          yield_3m: "%", yield_6m: "%", yield_1y: "%", yield_3y: "%",
          yield_5y: "%", yield_7y: "%", yield_10y: "%", yield_30y: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchChinaUsYield(p) {
    let startDate;
    let endDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      const d = normalizeReportDate(p.date);
      if (!d) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
      startDate = d;
      endDate = d;
    } else if ((p.start_date !== undefined && p.start_date !== null && p.start_date !== "") ||
      (p.end_date !== undefined && p.end_date !== null && p.end_date !== "")) {
      startDate = normalizeReportDate(p.start_date || p.end_date);
      endDate = normalizeReportDate(p.end_date || p.start_date);
      if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不得晚于 end_date");
    } else {
      const nowMs = this._now();
      endDate = formatDateUtc(new Date(nowMs));
      startDate = formatDateUtc(new Date(nowMs - 29 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 2000, 100);
    let result;
    try {
      result = await this._bridge({
        action: "china_us_yield_list",
        params: { start_date: startDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare china_us_yield_list bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date || date < startDate || date > endDate) continue;
      rows.push({
        date,
        cn_yield_2y: num(row["中国国债收益率2年"]),
        cn_yield_5y: num(row["中国国债收益率5年"]),
        cn_yield_10y: num(row["中国国债收益率10年"]),
        cn_yield_30y: num(row["中国国债收益率30年"]),
        cn_yield_spread_10y2y: num(row["中国国债收益率10年-2年"]),
        cn_gdp_yoy: num(row["中国GDP年增率"]),
        us_yield_2y: num(row["美国国债收益率2年"]),
        us_yield_5y: num(row["美国国债收益率5年"]),
        us_yield_10y: num(row["美国国债收益率10年"]),
        us_yield_30y: num(row["美国国债收益率30年"]),
        us_yield_spread_10y2y: num(row["美国国债收益率10年-2年"]),
        us_gdp_yoy: num(row["美国GDP年增率"]),
      });
    }
    rows.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.date || "")) continue;
      seen.add(row.date || "");
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CHINA_US_YIELD_FIELDS.slice(),
        units: {
          cn_yield_2y: "%", cn_yield_5y: "%", cn_yield_10y: "%", cn_yield_30y: "%",
          cn_yield_spread_10y2y: "百分点", cn_gdp_yoy: "%",
          us_yield_2y: "%", us_yield_5y: "%", us_yield_10y: "%", us_yield_30y: "%",
          us_yield_spread_10y2y: "百分点", us_gdp_yoy: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbStockStats(p) {
    const period = p.period || "近一月";
    if (!["近一月", "近三月", "近六月", "近一年"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 须为 近一月/近三月/近六月/近一年");
    }
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "lhb_stock_statistic", params: { period } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_stock_statistic bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      rows.push({
        period,
        code,
        name: textOrNull(row["名称"]),
        close_price: num(row["收盘价"]),
        change_pct: num(row["涨跌幅"]),
        lhb_amount: num(row["龙虎榜成交金额"]),
        lhb_count: num(row["上榜次数"]),
        institution_buy_amount: num(row["机构买入额"]),
        institution_buy_count: num(row["机构买入次数"]),
        institution_sell_amount: num(row["机构卖出额"]),
        institution_sell_count: num(row["机构卖出次数"]),
        institution_net_buy: num(row["机构净买额"]),
        return_1m: num(row["近1个月涨跌幅"]),
        return_3m: num(row["近3个月涨跌幅"]),
        return_6m: num(row["近6个月涨跌幅"]),
        return_1y: num(row["近1年涨跌幅"]),
      });
    }
    rows.sort((a, b) => {
      const byNet = (b.institution_net_buy || 0) - (a.institution_net_buy || 0);
      if (byNet !== 0) return byNet;
      return (b.lhb_count || 0) - (a.lhb_count || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.period}|${row.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_STOCK_STATS_FIELDS.slice(),
        units: {
          close_price: "元", change_pct: "%", lhb_amount: "元",
          institution_buy_amount: "元", institution_sell_amount: "元",
          institution_net_buy: "元", return_1m: "%", return_3m: "%",
          return_6m: "%", return_1y: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLhbTraderStats(p) {
    const period = p.period || "近一月";
    if (!["近一月", "近三月", "近六月", "近一年"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 须为 近一月/近三月/近六月/近一年");
    }
    const limit = clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "lhb_trader_statistic", params: { period } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_trader_statistic bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const seatName = row["营业部名称"];
      if (seatName === null || seatName === undefined || String(seatName).trim() === "") continue;
      rows.push({
        period,
        seat_name: String(seatName).trim(),
        lhb_amount: num(row["龙虎榜成交金额"]),
        lhb_count: num(row["上榜次数"]),
        buy_amount: num(row["买入额"]),
        buy_count: num(row["买入次数"]),
        sell_amount: num(row["卖出额"]),
        sell_count: num(row["卖出次数"]),
      });
    }
    rows.sort((a, b) => {
      const byAmount = (b.lhb_amount || 0) - (a.lhb_amount || 0);
      if (byAmount !== 0) return byAmount;
      return (b.lhb_count || 0) - (a.lhb_count || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.period}|${row.seat_name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_TRADER_STATS_FIELDS.slice(),
        units: { lhb_amount: "元", buy_amount: "元", sell_amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchAnnouncement(p) {
    const category = p.category || "全部";
    const allowedCategories = ["全部", "重大事项", "财务报告", "融资公告", "风险提示", "资产重组", "信息变更", "持股变动"];
    if (!allowedCategories.includes(category)) {
      throw new ProviderError("INVALID_PARAM", `category 须为 ${allowedCategories.join("/")}`);
    }
    const dateStr = p.date
      ? normalizeReportDate(p.date)
      : formatDateUtc(new Date(this._now() - DAY_MS));
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      codeFilter = normalizeCode(p.code);
    }
    const limit = clampInt(p.limit, 1, 500, 50);
    let result;
    try {
      result = await this._bridge({
        action: "notice_report_list",
        params: { symbol: category, date: dateStr.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare notice_report_list bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      const title = textOrNull(row["公告标题"]);
      if (!rawCode || !title) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (codeFilter && code !== codeFilter) continue;
      const rawDate = textOrNull(row["公告日期"]);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(rawDate || "").slice(0, 10)) ? String(rawDate).slice(0, 10) : null;
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        title,
        notice_type: textOrNull(row["公告类型"]),
        date,
        url: textOrNull(row["网址"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      const numA = a.code.replace(/^(sh|sz|bj)/, "");
      const numB = b.code.replace(/^(sh|sz|bj)/, "");
      const byCode = numA.localeCompare(numB) || a.code.localeCompare(b.code);
      if (byCode !== 0) return byCode;
      return a.title.localeCompare(b.title);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.date || ""}|${row.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ANNOUNCEMENT_FIELDS.slice(),
        units: {},
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchLimitDown(p) {
    const dateStr = p.date ? normalizeReportDate(p.date) : formatDateUtc(new Date(this._now()));
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const limit = clampInt(p.limit, 1, 500, 500);
    let result;
    try {
      result = await this._bridge({
        action: "limit_down_pool",
        params: { date: dateStr.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare limit_down_pool bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const formatTime = (value) => {
      const raw = textOrNull(value);
      if (!raw) return null;
      if (/^\d{2}:\d{2}:\d{2}$/.test(raw)) return raw;
      const digits = raw.replace(/[^\d]/g, "");
      return digits.length === 6 ? `${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4, 6)}` : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        amount: num(row["成交额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: num(row["总市值"]),
        dynamic_pe: num(row["动态市盈率"]),
        turnover_rate: num(row["换手率"]),
        seal_amount: num(row["封单资金"]),
        last_seal_time: formatTime(row["最后封板时间"]),
        seal_amount_board: num(row["板上成交额"]),
        consecutive_limit_down: num(row["连续跌停"]),
        open_count: num(row["开板次数"]),
        industry: textOrNull(row["所属行业"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LIMIT_DOWN_FIELDS.slice(),
        units: {
          change_pct: "%", price: "元", amount: "元",
          float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
          seal_amount: "元", seal_amount_board: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchStrongPool(p) {
    const dateStr = p.date ? normalizeReportDate(p.date) : formatDateUtc(new Date(this._now()));
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const limit = clampInt(p.limit, 1, 500, 500);
    let result;
    try {
      result = await this._bridge({
        action: "strong_pool",
        params: { date: dateStr.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare strong_pool bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        limit_price: num(row["涨停价"]),
        amount: num(row["成交额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: num(row["总市值"]),
        turnover_rate: num(row["换手率"]),
        speed_pct: num(row["涨速"]),
        is_new_high: textOrNull(row["是否新高"]),
        volume_ratio: num(row["量比"]),
        limit_up_stats: textOrNull(row["涨停统计"]),
        reason: textOrNull(row["入选理由"]),
        industry: textOrNull(row["所属行业"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: STRONG_POOL_FIELDS.slice(),
        units: {
          change_pct: "%", price: "元", limit_price: "元", amount: "元",
          float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
          speed_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchPreviousLimitUp(p) {
    const dateStr = p.date ? normalizeReportDate(p.date) : formatDateUtc(new Date(this._now()));
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const limit = clampInt(p.limit, 1, 500, 500);
    let result;
    try {
      result = await this._bridge({
        action: "previous_limit_up_pool",
        params: { date: dateStr.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare previous_limit_up_pool bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const formatTime = (value) => {
      const raw = textOrNull(value);
      if (!raw) return null;
      if (/^\d{2}:\d{2}:\d{2}$/.test(raw)) return raw;
      const digits = raw.replace(/[^\d]/g, "");
      return digits.length === 6 ? `${digits.slice(0, 2)}:${digits.slice(2, 4)}:${digits.slice(4, 6)}` : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        change_pct: num(row["涨跌幅"]),
        price: num(row["最新价"]),
        limit_price: num(row["涨停价"]),
        amount: num(row["成交额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: num(row["总市值"]),
        turnover_rate: num(row["换手率"]),
        speed_pct: num(row["涨速"]),
        amplitude: num(row["振幅"]),
        previous_seal_time: formatTime(row["昨日封板时间"]),
        previous_streak: num(row["昨日连板数"]),
        limit_up_stats: textOrNull(row["涨停统计"]),
        industry: textOrNull(row["所属行业"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: PREVIOUS_LIMIT_UP_FIELDS.slice(),
        units: {
          change_pct: "%", price: "元", limit_price: "元", amount: "元",
          float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
          speed_pct: "%", amplitude: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchCompanyProfile(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    let result;
    try {
      result = await this._bridge({ action: "company_profile", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare company_profile bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const companyName = textOrNull(row["公司名称"]);
      if (!companyName) continue;
      rows.push({
        code,
        company_name: companyName,
        english_name: textOrNull(row["英文名称"]),
        former_names: textOrNull(row["曾用简称"]),
        short_name: textOrNull(row["A股简称"]),
        b_share_code: textOrNull(row["B股代码"]),
        b_share_name: textOrNull(row["B股简称"]),
        h_share_code: textOrNull(row["H股代码"]),
        h_share_name: textOrNull(row["H股简称"]),
        indices: textOrNull(row["入选指数"]),
        market: textOrNull(row["所属市场"]),
        industry: textOrNull(row["所属行业"]),
        legal_representative: textOrNull(row["法人代表"]),
        registered_capital_wan: num(row["注册资金"]),
        founded_date: dateOrNull(row["成立日期"]),
        listed_date: dateOrNull(row["上市日期"]),
        website: textOrNull(row["官方网站"]),
        email: textOrNull(row["电子邮箱"]),
        phone: textOrNull(row["联系电话"]),
        fax: textOrNull(row["传真"]),
        registered_address: textOrNull(row["注册地址"]),
        office_address: textOrNull(row["办公地址"]),
        postal_code: textOrNull(row["邮政编码"]),
        main_business: textOrNull(row["主营业务"]),
        business_scope: textOrNull(row["经营范围"]),
        company_intro: textOrNull(row["机构简介"]),
      });
    }
    const sliced = rows.slice(0, 1);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: COMPANY_PROFILE_FIELDS.slice(),
        units: { registered_capital_wan: "万元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBusinessComposition(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 500, 50);
    const requestedDate = p.report_date ? normalizeReportDate(p.report_date) : null;
    if (p.report_date && !requestedDate) {
      throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD");
    }
    let result;
    try {
      result = await this._bridge({
        action: "business_composition",
        params: { symbol: code.toUpperCase() },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare business_composition bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    let rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const composition = textOrNull(row["主营构成"]);
      if (!composition) continue;
      rows.push({
        code,
        report_date: dateOrNull(row["报告日期"]),
        category_type: textOrNull(row["分类类型"]),
        composition,
        revenue: num(row["主营收入"]),
        revenue_ratio: num(row["收入比例"]),
        cost: num(row["主营成本"]),
        cost_ratio: num(row["成本比例"]),
        profit: num(row["主营利润"]),
        profit_ratio: num(row["利润比例"]),
        gross_margin: num(row["毛利率"]),
      });
    }
    const dates = rows.map((row) => row.report_date).filter(Boolean).sort();
    const targetDate = requestedDate || (dates.length ? dates[dates.length - 1] : null);
    if (targetDate) rows = rows.filter((row) => row.report_date === targetDate);
    rows.sort((a, b) => {
      const byRevenue = (b.revenue || 0) - (a.revenue || 0);
      if (byRevenue !== 0) return byRevenue;
      const byType = String(a.category_type || "").localeCompare(String(b.category_type || ""));
      if (byType !== 0) return byType;
      return String(a.composition || "").localeCompare(String(b.composition || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.report_date || ""}|${row.category_type || ""}|${row.composition}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: BUSINESS_COMPOSITION_FIELDS.slice(),
        units: {
          revenue: "元", cost: "元", profit: "元",
          revenue_ratio: "比例", cost_ratio: "比例", profit_ratio: "比例",
          gross_margin: "比例",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEtfSpot(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      let rawFilter = String(p.code).trim().toLowerCase();
      if (/^\d{6}$/.test(rawFilter)) {
        rawFilter = `${rawFilter.startsWith("5") ? "sh" : "sz"}${rawFilter}`;
      }
      codeFilter = normalizeCode(rawFilter);
    }
    let result;
    try {
      result = await this._bridge({ action: "etf_spot", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare etf_spot bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      const name = textOrNull(row["名称"]);
      if (!rawCode || !name) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (codeFilter && code !== codeFilter) continue;
      rows.push({
        code,
        name,
        price: num(row["最新价"]),
        change: num(row["涨跌额"]),
        change_pct: num(row["涨跌幅"]),
        bid: num(row["买入"]),
        ask: num(row["卖出"]),
        prev_close: num(row["昨收"]),
        open: num(row["今开"]),
        high: num(row["最高"]),
        low: num(row["最低"]),
        volume: num(row["成交量"]),
        amount: num(row["成交额"]),
      });
    }
    rows.sort((a, b) => {
      const byAmount = (b.amount || 0) - (a.amount || 0);
      if (byAmount !== 0) return byAmount;
      const byVolume = (b.volume || 0) - (a.volume || 0);
      if (byVolume !== 0) return byVolume;
      return a.code.localeCompare(b.code);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ETF_SPOT_FIELDS.slice(),
        units: {
          price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
          prev_close: "元", open: "元", high: "元", low: "元",
          volume: "份", amount: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchConvertibleBond(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      let rawFilter = String(p.code).trim().toLowerCase();
      if (/^\d{6}$/.test(rawFilter)) {
        let prefix = "sh";
        if (rawFilter.startsWith("12")) prefix = "sz";
        else if (rawFilter.startsWith("8")) prefix = "bj";
        rawFilter = `${prefix}${rawFilter}`;
      }
      if (/^(sh|sz|bj)\d{6}$/.test(rawFilter)) codeFilter = rawFilter;
      else throw new ProviderError("INVALID_PARAM", "code 须为带 sh/sz/bj 前缀或 6 位可转债代码");
    }
    let result;
    try {
      result = await this._bridge({ action: "convertible_bond_spot", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare convertible_bond_spot bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row.symbol);
      const name = textOrNull(row.name);
      if (!rawCode || !name) continue;
      const code = rawCode.toLowerCase();
      if (!/^(sh|sz|bj)\d{6}$/.test(code)) continue;
      if (codeFilter && code !== codeFilter) continue;
      rows.push({
        code,
        name,
        price: num(row.trade),
        change: num(row.pricechange),
        change_pct: num(row.changepercent),
        bid: num(row.buy),
        ask: num(row.sell),
        prev_close: num(row.settlement),
        open: num(row.open),
        high: num(row.high),
        low: num(row.low),
        volume: num(row.volume),
        amount: num(row.amount),
        ticktime: textOrNull(row.ticktime),
      });
    }
    rows.sort((a, b) => {
      const byAmount = (b.amount || 0) - (a.amount || 0);
      if (byAmount !== 0) return byAmount;
      const byVolume = (b.volume || 0) - (a.volume || 0);
      if (byVolume !== 0) return byVolume;
      return a.code.localeCompare(b.code);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CONVERTIBLE_BOND_FIELDS.slice(),
        units: {
          price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
          prev_close: "元", open: "元", high: "元", low: "元",
          volume: "张", amount: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchConvertibleBondTerms(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    const bondCode = (raw) => {
      let value = String(raw || "").trim().toLowerCase();
      if (/^\d{6}$/.test(value)) {
        let prefix = "sh";
        if (value.startsWith("12")) prefix = "sz";
        else if (value.startsWith("8")) prefix = "bj";
        value = `${prefix}${value}`;
      }
      return /^(sh|sz|bj)\d{6}$/.test(value) ? value : null;
    };
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      codeFilter = bondCode(p.code);
      if (!codeFilter) throw new ProviderError("INVALID_PARAM", "code 须为带 sh/sz/bj 前缀或 6 位可转债代码");
    }
    let result;
    try {
      result = await this._bridge({ action: "convertible_bond_list", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare convertible_bond_list bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const code = bondCode(row["债券代码"]);
      if (!code || !row["债券简称"]) continue;
      if (codeFilter && code !== codeFilter) continue;
      let stockCode = null;
      try {
        stockCode = row["正股代码"] ? normalizeCode(row["正股代码"]) : null;
      } catch (err) {
        stockCode = textOrNull(row["正股代码"]);
      }
      rows.push({
        code,
        name: textOrNull(row["债券简称"]),
        subscription_date: dateOrNull(row["申购日期"]),
        subscription_code: textOrNull(row["申购代码"]),
        subscription_limit: num(row["申购上限"]),
        stock_code: stockCode,
        stock_name: textOrNull(row["正股简称"]),
        stock_price: num(row["正股价"]),
        conversion_price: num(row["转股价"]),
        conversion_value: num(row["转股价值"]),
        bond_price: num(row["债现价"]),
        conversion_premium_rate: num(row["转股溢价率"]),
        record_date: dateOrNull(row["原股东配售-股权登记日"]),
        allotment_per_share: num(row["原股东配售-每股配售额"]),
        issue_size: num(row["发行规模"]),
        lottery_date: dateOrNull(row["中签号发布日"]),
        lottery_rate: num(row["中签率"]),
        listing_date: dateOrNull(row["上市时间"]),
        credit_rating: textOrNull(row["信用评级"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CONVERTIBLE_BOND_TERMS_FIELDS.slice(),
        units: {
          subscription_limit: "万元", stock_price: "元", conversion_price: "元",
          conversion_value: "元", bond_price: "元", conversion_premium_rate: "%",
          allotment_per_share: "元", issue_size: "亿元", lottery_rate: "比例",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchShareCapital(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 500, 20);
    const now = new Date(this._now());
    const defaultEnd = formatDateUtc(now);
    const defaultStart = formatDateUtc(new Date(Date.UTC(now.getUTCFullYear() - 10, now.getUTCMonth(), now.getUTCDate())));
    const startDate = p.start_date ? normalizeReportDate(p.start_date) : defaultStart;
    const endDate = p.end_date ? normalizeReportDate(p.end_date) : defaultEnd;
    if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
    if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    let result;
    try {
      result = await this._bridge({
        action: "share_capital",
        params: {
          symbol,
          start_date: startDate.replace(/-/g, ""),
          end_date: endDate.replace(/-/g, ""),
        },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare share_capital bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const reason = textOrNull(row["变动原因"]);
      rows.push({
        code,
        name: textOrNull(row["证券简称"]),
        change_date: dateOrNull(row["变动日期"]),
        announcement_date: dateOrNull(row["公告日期"]),
        change_reason: reason,
        total_shares: num(row["总股本"]),
        tradable_shares: num(row["已流通股份"]),
        restricted_shares: num(row["流通受限股份"]),
        rmb_ordinary_shares: num(row["人民币普通股"]),
        state_shares: num(row["国家持股"]),
        state_legal_person_shares: num(row["国有法人持股"]),
        domestic_legal_person_shares: num(row["境内法人持股"]),
        overseas_legal_person_shares: num(row["境外法人持股"]),
        natural_person_shares: num(row["自然人持股"]),
        employee_shares: num(row["内部职工股"]),
        senior_management_shares: num(row["高管股"]),
        preferred_shares: num(row["优先股"]),
        h_shares: num(row["境外上市外资股-H股"]),
        b_shares: num(row["境内上市外资股-B股"]),
        other_untradable_shares: num(row["其他未流通股"]),
        controlling_shareholder: textOrNull(row["控股股东、实际控制人"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.change_date || "").localeCompare(String(a.change_date || ""));
      if (byDate !== 0) return byDate;
      return String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.change_date || ""}|${row.change_reason || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: SHARE_CAPITAL_FIELDS.slice(),
        units: {
          total_shares: "万股", tradable_shares: "万股", restricted_shares: "万股",
          rmb_ordinary_shares: "万股", state_shares: "万股",
          state_legal_person_shares: "万股", domestic_legal_person_shares: "万股",
          overseas_legal_person_shares: "万股", natural_person_shares: "万股",
          employee_shares: "万股", senior_management_shares: "万股",
          preferred_shares: "万股", h_shares: "万股", b_shares: "万股",
          other_untradable_shares: "万股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchValuation(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const indicator = p.indicator || "市盈率(TTM)";
    const allowedIndicators = ["总市值", "市盈率(TTM)", "市盈率(静)", "市净率"];
    if (!allowedIndicators.includes(indicator)) {
      throw new ProviderError("INVALID_PARAM", `indicator 须为 ${allowedIndicators.join("/")}`);
    }
    const period = p.period || "近一年";
    const allowedPeriods = ["近一年", "近三年", "近五年", "近十年", "全部"];
    if (!allowedPeriods.includes(period)) {
      throw new ProviderError("INVALID_PARAM", `period 须为 ${allowedPeriods.join("/")}`);
    }
    const limit = clampInt(p.limit, 1, 1000, 30);
    let result;
    try {
      result = await this._bridge({
        action: "valuation_baidu",
        params: { symbol, indicator, period },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare valuation_baidu bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const unit = indicator === "总市值" ? "亿元" : "倍";
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row.date);
      if (!date) continue;
      rows.push({
        code,
        indicator,
        date,
        value: num(row.value),
        unit,
      });
    }
    rows.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.indicator}|${row.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: VALUATION_FIELDS.slice(),
        units: {},
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchControllerHoldings(p) {
    const controlType = p.control_type || "全部";
    const allowedTypes = ["全部", "单独控制", "实际控制人", "一致行动人", "家族控制"];
    if (!allowedTypes.includes(controlType)) {
      throw new ProviderError("INVALID_PARAM", `control_type 须为 ${allowedTypes.join("/")}`);
    }
    const limit = clampInt(p.limit, 1, 500, 50);
    let result;
    try {
      result = await this._bridge({ action: "controller_holdings", params: { symbol: controlType } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare controller_holdings bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["证券代码"]);
      } catch (err) {
        continue;
      }
      const controllerName = textOrNull(row["实际控制人名称"]);
      if (!code || !row["证券简称"] || !controllerName) continue;
      rows.push({
        code,
        name: textOrNull(row["证券简称"]),
        change_date: dateOrNull(row["变动日期"]),
        controller_name: controllerName,
        controlled_shares: num(row["控股数量"]),
        controlled_ratio: num(row["控股比例"]),
        direct_controller_name: textOrNull(row["直接控制人名称"]),
        control_type: textOrNull(row["控制类型"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.change_date || "").localeCompare(String(a.change_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.change_date || ""}|${row.controller_name || ""}|${row.control_type || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CONTROLLER_HOLDINGS_FIELDS.slice(),
        units: { controlled_shares: "万股", controlled_ratio: "%" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchAShareSpot(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      try {
        codeFilter = normalizeCode(p.code);
      } catch (err) {
        throw new ProviderError("INVALID_PARAM", "code 须为带市场前缀或 6 位 A 股代码");
      }
    }
    let result;
    try {
      result = await this._bridge({ action: "a_share_spot", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare a_share_spot bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["名称"]) continue;
      if (codeFilter && code !== codeFilter) continue;
      const high = num(row["最高"]);
      const low = num(row["最低"]);
      const prevClose = num(row["昨收"]);
      const volume = num(row["成交量"]);
      const amount = num(row["成交额"]);
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        price: num(row["最新价"]),
        change: num(row["涨跌额"]),
        change_pct: num(row["涨跌幅"]),
        bid: num(row["买入"]),
        ask: num(row["卖出"]),
        prev_close: num(row["昨收"]),
        open: num(row["今开"]),
        high,
        low,
        volume,
        amount,
        ticktime: textOrNull(row["时间戳"]),
        amplitude: high === null || low === null || prevClose === null || prevClose <= 0 ? null : round6(((high - low) / prevClose) * 100),
        avg_price: amount === null || volume === null || volume <= 0 ? null : round6(amount / volume),
        currency: "CNY",
        bid2: null, bid3: null, bid4: null, bid5: null,
        ask2: null, ask3: null, ask4: null, ask5: null,
        bid1_volume: null, bid2_volume: null, bid3_volume: null, bid4_volume: null, bid5_volume: null,
        ask1_volume: null, ask2_volume: null, ask3_volume: null, ask4_volume: null, ask5_volume: null,
        pe_dynamic: null, float_market_cap: null, limit_up: null, limit_down: null, volume_ratio: null, bid_ask_diff: null,
      });
    }
    rows.sort((a, b) => {
      const byAmount = (b.amount || 0) - (a.amount || 0);
      if (byAmount !== 0) return byAmount;
      const byVolume = (b.volume || 0) - (a.volume || 0);
      if (byVolume !== 0) return byVolume;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: A_SHARE_SPOT_FIELDS.slice(),
        units: {
          price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
          prev_close: "元", open: "元", high: "元", low: "元",
          volume: "股", amount: "元",
          amplitude: "%", avg_price: "元/股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchConceptSummary(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    let result;
    try {
      result = await this._bridge({ action: "concept_summary", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare concept_summary bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const placeholderOrNull = (value) => {
      const raw = textOrNull(value);
      return raw === null || raw === "" || raw === "--" || raw === "-" ? null : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const conceptName = textOrNull(row["概念名称"]);
      const date = dateOrNull(row["日期"]);
      if (!conceptName || !date) continue;
      rows.push({
        date,
        concept_name: conceptName,
        driver_event: textOrNull(row["驱动事件"]),
        leader_stock: placeholderOrNull(row["龙头股"]),
        constituent_count: num(row["成分股数量"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.date || "").localeCompare(String(a.date || ""));
      if (byDate !== 0) return byDate;
      return String(a.concept_name).localeCompare(String(b.concept_name));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.date || ""}|${row.concept_name || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: CONCEPT_SUMMARY_FIELDS.slice(),
        units: { constituent_count: "只" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBoardIndex(p) {
    const boardType = p.board_type || "industry";
    if (!["industry", "concept"].includes(boardType)) {
      throw new ProviderError("INVALID_PARAM", "board_type 须为 industry 或 concept");
    }
    const symbol = String(p.symbol || "半导体").trim();
    if (!symbol) throw new ProviderError("INVALID_PARAM", "symbol 须为板块名称");
    const limit = clampInt(p.limit, 1, 500, 30);
    const now = new Date(this._now());
    const defaultEnd = formatDateUtc(now);
    const defaultStart = formatDateUtc(new Date(now.getTime() - 60 * 24 * 3600 * 1000));
    const startDate = p.start_date ? normalizeReportDate(p.start_date) : defaultStart;
    const endDate = p.end_date ? normalizeReportDate(p.end_date) : defaultEnd;
    if (!startDate || !endDate) throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD 或 YYYYMMDD");
    if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    let result;
    try {
      result = await this._bridge({
        action: "board_index",
        params: {
          board_type: boardType,
          symbol,
          start_date: startDate.replace(/-/g, ""),
          end_date: endDate.replace(/-/g, ""),
        },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare board_index bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      rows.push({
        board_type: boardType,
        symbol,
        date,
        open: num(row["开盘价"]),
        high: num(row["最高价"]),
        low: num(row["最低价"]),
        close: num(row["收盘价"]),
        volume: num(row["成交量"]),
        amount: num(row["成交额"]),
      });
    }
    rows.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.board_type}|${row.symbol}|${row.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: BOARD_INDEX_FIELDS.slice(),
        units: { volume: "股", amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEarningsForecast(p) {
    const reportDate = normalizeReportDate(p.report_date || "20260930");
    if (!reportDate) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
    const limit = clampInt(p.limit, 1, 2000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "earnings_forecast",
        params: { date: reportDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare earnings_forecast bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["股票代码"]);
      } catch (err) {
        continue;
      }
      const indicator = textOrNull(row["预测指标"]);
      if (!code || !row["股票简称"] || !indicator) continue;
      rows.push({
        report_date: reportDate,
        code,
        name: textOrNull(row["股票简称"]),
        indicator,
        forecast_change: textOrNull(row["业绩变动"]),
        forecast_value: num(row["预测数值"]),
        forecast_change_pct: num(row["业绩变动幅度"]),
        forecast_reason: textOrNull(row["业绩变动原因"]),
        forecast_type: textOrNull(row["预告类型"]),
        prior_year_value: num(row["上年同期值"]),
        announcement_date: dateOrNull(row["公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byDate !== 0) return byDate;
      const byCode = String(a.code).localeCompare(String(b.code));
      if (byCode !== 0) return byCode;
      return String(a.indicator).localeCompare(String(b.indicator));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.code}|${row.indicator}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EARNINGS_FORECAST_FIELDS.slice(),
        units: { forecast_value: "元", forecast_change_pct: "%", prior_year_value: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchDisclosureSchedule(p) {
    const market = p.market || "沪深A股";
    const allowedMarkets = ["沪深A股", "沪市A股", "科创板", "深市A股", "创业板", "京市A股", "ST板"];
    if (!allowedMarkets.includes(market)) {
      throw new ProviderError("INVALID_PARAM", `market 须为 ${allowedMarkets.join("/")}`);
    }
    const reportDate = normalizeReportDate(p.report_date || "20260930");
    if (!reportDate) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
    const limit = clampInt(p.limit, 1, 2000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "disclosure_schedule",
        params: { symbol: market, date: reportDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare disclosure_schedule bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["股票代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["股票简称"]) continue;
      rows.push({
        report_date: reportDate,
        market,
        code,
        name: textOrNull(row["股票简称"]),
        first_appointment: dateOrNull(row["首次预约时间"]),
        first_change: dateOrNull(row["一次变更日期"]),
        second_change: dateOrNull(row["二次变更日期"]),
        third_change: dateOrNull(row["三次变更日期"]),
        actual_disclosure: dateOrNull(row["实际披露时间"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.first_appointment || "").localeCompare(String(a.first_appointment || ""));
      if (byDate !== 0) return byDate;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.market}|${row.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: DISCLOSURE_SCHEDULE_FIELDS.slice(),
        units: {},
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEarningsExpress(p) {
    const reportDate = normalizeReportDate(p.report_date || "20260930");
    if (!reportDate) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
    const limit = clampInt(p.limit, 1, 2000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "earnings_express",
        params: { date: reportDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare earnings_express bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["股票代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["股票简称"]) continue;
      rows.push({
        report_date: reportDate,
        code,
        name: textOrNull(row["股票简称"]),
        eps: num(row["每股收益"]),
        revenue: num(row["营业收入-营业收入"]),
        revenue_last_year: num(row["营业收入-去年同期"]),
        revenue_yoy: num(row["营业收入-同比增长"]),
        revenue_qoq: num(row["营业收入-季度环比增长"]),
        net_profit: num(row["净利润-净利润"]),
        net_profit_last_year: num(row["净利润-去年同期"]),
        net_profit_yoy: num(row["净利润-同比增长"]),
        net_profit_qoq: num(row["净利润-季度环比增长"]),
        bvps: num(row["每股净资产"]),
        roe: num(row["净资产收益率"]),
        industry: textOrNull(row["所处行业"]),
        announcement_date: dateOrNull(row["公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EARNINGS_EXPRESS_FIELDS.slice(),
        units: {
          eps: "元/股", revenue: "元", revenue_last_year: "元",
          revenue_yoy: "%", revenue_qoq: "%", net_profit: "元",
          net_profit_last_year: "元", net_profit_yoy: "%",
          net_profit_qoq: "%", bvps: "元/股", roe: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEarningsReport(p) {
    const reportDate = normalizeReportDate(p.report_date || "20260930");
    if (!reportDate) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
    const limit = clampInt(p.limit, 1, 6000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "earnings_report",
        params: { date: reportDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare earnings_report bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["股票代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["股票简称"]) continue;
      rows.push({
        report_date: reportDate,
        code,
        name: textOrNull(row["股票简称"]),
        eps: num(row["每股收益"]),
        total_revenue: num(row["营业总收入-营业总收入"]),
        revenue_yoy: num(row["营业总收入-同比增长"]),
        revenue_qoq: num(row["营业总收入-季度环比增长"]),
        net_profit: num(row["净利润-净利润"]),
        net_profit_yoy: num(row["净利润-同比增长"]),
        net_profit_qoq: num(row["净利润-季度环比增长"]),
        bvps: num(row["每股净资产"]),
        roe: num(row["净资产收益率"]),
        operating_cash_flow_per_share: num(row["每股经营现金流量"]),
        gross_margin: num(row["销售毛利率"]),
        industry: textOrNull(row["所处行业"]),
        announcement_date: dateOrNull(row["最新公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EARNINGS_REPORT_FIELDS.slice(),
        units: {
          eps: "元/股", total_revenue: "元", revenue_yoy: "%", revenue_qoq: "%",
          net_profit: "元", net_profit_yoy: "%", net_profit_qoq: "%",
          bvps: "元/股", roe: "%", operating_cash_flow_per_share: "元/股",
          gross_margin: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEquityPledge(p) {
    const limit = clampInt(p.limit, 1, 1000, 30);
    let result;
    try {
      result = await this._bridge({ action: "equity_pledge", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare equity_pledge bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["交易日期"]);
      if (!date) continue;
      rows.push({
        trade_date: date,
        pledge_ratio_pct: num(row["A股质押总比例"]),
        pledge_company_count: num(row["质押公司数量"]),
        pledge_count: num(row["质押笔数"]),
        pledge_shares: num(row["质押总股数"]),
        pledge_market_value: num(row["质押总市值"]),
        hs300_index: num(row["沪深300指数"]),
        hs300_change_pct: num(row["涨跌幅"]),
      });
    }
    rows.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EQUITY_PLEDGE_FIELDS.slice(),
        units: {
          pledge_ratio_pct: "%", pledge_company_count: "家", pledge_count: "笔",
          pledge_shares: "万股", pledge_market_value: "万元", hs300_change_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEquityPledgeDetail(p) {
    const code = normalizeCode(p.code || "sz002008");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 1000, 30);
    let result;
    try {
      result = await this._bridge({
        action: "equity_pledge_detail",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare equity_pledge_detail bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const shareholder = textOrNull(row["股东名称"]);
      if (!shareholder) continue;
      rows.push({
        code,
        name: textOrNull(row["股票简称"]),
        shareholder,
        pledge_shares: num(row["质押股份数量"]),
        pledge_holdings_ratio: num(row["占所持股份比例"]),
        pledge_total_ratio: num(row["占总股本比例"]),
        pledge_institution: textOrNull(row["质押机构"]),
        latest_price: num(row["最新价"]),
        pledge_close_price: num(row["质押日收盘价"]),
        estimated_liquidation_price: num(row["预估平仓线"]),
        pledge_start_date: dateOrNull(row["质押开始日期"]),
        pledge_end_date: dateOrNull(row["质押结束日期"]),
        status: textOrNull(row["状态"]),
        announcement_date: dateOrNull(row["公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byAnnouncement = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byAnnouncement !== 0) return byAnnouncement;
      const byStart = String(b.pledge_start_date || "").localeCompare(String(a.pledge_start_date || ""));
      if (byStart !== 0) return byStart;
      return (b.pledge_shares || 0) - (a.pledge_shares || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.shareholder || ""}|${row.pledge_start_date || ""}|${row.pledge_shares || ""}|${row.announcement_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EQUITY_PLEDGE_DETAIL_FIELDS.slice(),
        units: {
          pledge_shares: "股", pledge_holdings_ratio: "%", pledge_total_ratio: "%",
          latest_price: "元", pledge_close_price: "元",
          estimated_liquidation_price: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchManagementHoldings(p) {
    const code = normalizeCode(p.code || "sh600000");
    if (!String(code).startsWith("sh")) {
      throw new ProviderError("INVALID_PARAM", "managementHoldings 当前仅支持沪市 A 股（sh 前缀）；深市/北交所暂未接入");
    }
    const symbol = code.slice(2);
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "management_holdings",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare management_holdings bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const person = textOrNull(row["姓名"]);
      if (!person) continue;
      rows.push({
        code,
        name: textOrNull(row["公司名称"]),
        person,
        position: textOrNull(row["职务"]),
        share_type: textOrNull(row["股票种类"]),
        currency: textOrNull(row["货币种类"]),
        shares_before: num(row["本次变动前持股数"]),
        change_shares: num(row["变动数"]),
        average_price: num(row["本次变动平均价格"]),
        shares_after: num(row["变动后持股数"]),
        reason: textOrNull(row["变动原因"]),
        change_date: dateOrNull(row["变动日期"]),
        filing_date: dateOrNull(row["填报日期"]),
      });
    }
    rows.sort((a, b) => {
      const byChange = String(b.change_date || "").localeCompare(String(a.change_date || ""));
      if (byChange !== 0) return byChange;
      const byFiling = String(b.filing_date || "").localeCompare(String(a.filing_date || ""));
      if (byFiling !== 0) return byFiling;
      return String(a.person || "").localeCompare(String(b.person || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.person || ""}|${row.change_date || ""}|${row.change_shares || ""}|${row.filing_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MANAGEMENT_HOLDINGS_FIELDS.slice(),
        units: {
          shares_before: "股", change_shares: "股", average_price: "元",
          shares_after: "股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchManagementHoldingsBse(p) {
    const code = normalizeCode(p.code || "bj430489");
    if (!String(code).startsWith("bj")) {
      throw new ProviderError("INVALID_PARAM", "managementHoldingsBse 当前仅支持北交所证券（bj 前缀）");
    }
    const symbol = code.slice(2);
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "management_holdings_bse",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare management_holdings_bse bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const person = textOrNull(row["姓名"]);
      if (!person) continue;
      rows.push({
        code,
        name: textOrNull(row["简称"]),
        person,
        position: textOrNull(row["职务"]),
        change_date: dateOrNull(row["变动日期"]),
        change_shares: num(row["变动股数"]),
        shares_before: num(row["变动前持股数"]),
        shares_after: num(row["变动后持股数"]),
        average_price: num(row["变动均价"]),
        reason: textOrNull(row["变动原因"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.change_date || "").localeCompare(String(a.change_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.person || "").localeCompare(String(b.person || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.person || ""}|${row.change_date || ""}|${row.change_shares || ""}|${row.shares_after || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MANAGEMENT_HOLDINGS_BSE_FIELDS.slice(),
        units: {
          change_shares: "万股", shares_before: "万股", shares_after: "万股",
          average_price: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchManagementHoldingsThs(p) {
    const code = normalizeCode(p.code || "sz002008");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "management_holdings_ths",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare management_holdings_ths bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const parseWan = (value) => {
      const raw = textOrNull(value);
      if (!raw || raw.includes("未披露")) return null;
      const match = raw.replace(/,/g, "").match(/^([\d.]+)(万|亿)?$/);
      if (!match) return null;
      const base = Number(match[1]);
      if (!Number.isFinite(base)) return null;
      if (match[2] === "亿") return base * 10000;
      if (match[2] === "万") return base;
      return base / 10000;
    };
    const parseDirectional = (value) => {
      const raw = textOrNull(value) || "";
      const clean = raw.replace(/,/g, "");
      const match = clean.match(/^(增持|减持)\s*(.+)$/);
      if (!match) return { direction: null, shares: parseWan(clean) };
      return { direction: match[1], shares: parseWan(match[2]) };
    };
    const parsePrice = (value) => {
      const raw = textOrNull(value);
      if (!raw) return null;
      const parsed = Number(raw.replace(/,/g, ""));
      return Number.isFinite(parsed) ? parsed : null;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const person = textOrNull(row["变动人"]);
      if (!person) continue;
      const qty = parseDirectional(row["变动数量"]);
      rows.push({
        code,
        name: null,
        change_date: dateOrNull(row["变动日期"]),
        person,
        relationship: textOrNull(row["与公司高管关系"]),
        change_direction: qty.direction,
        change_shares: qty.shares,
        average_price: parsePrice(row["交易均价"]),
        remaining_shares: parseWan(row["剩余股数"]),
        change_channel: textOrNull(row["股份变动途径"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.change_date || "").localeCompare(String(a.change_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.person || "").localeCompare(String(b.person || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.person || ""}|${row.change_date || ""}|${row.change_direction || ""}|${row.change_shares || ""}|${row.change_channel || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MANAGEMENT_HOLDINGS_THS_FIELDS.slice(),
        units: {
          change_shares: "万股", average_price: "元", remaining_shares: "万股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchInstitutionalResearch(p) {
    const rawDate = String(p.date || "20261201").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD 起始日期");
    const limit = clampInt(p.limit, 1, 2000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "institutional_research",
        params: { date: rawDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare institutional_research bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["名称"]) continue;
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        latest_price: num(row["最新价"]),
        change_pct: num(row["涨跌幅"]),
        institution_count: num(row["接待机构数量"]),
        reception_mode: textOrNull(row["接待方式"]),
        reception_personnel: textOrNull(row["接待人员"]),
        reception_place: textOrNull(row["接待地点"]),
        reception_date: dateOrNull(row["接待日期"]),
        announcement_date: dateOrNull(row["公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byReception = String(b.reception_date || "").localeCompare(String(a.reception_date || ""));
      if (byReception !== 0) return byReception;
      const byAnnouncement = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byAnnouncement !== 0) return byAnnouncement;
      return (b.institution_count || 0) - (a.institution_count || 0);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.reception_date || ""}|${row.announcement_date || ""}|${row.reception_mode || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INSTITUTIONAL_RESEARCH_FIELDS.slice(),
        units: { latest_price: "元", change_pct: "%", institution_count: "家" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchInstitutionalResearchDetail(p) {
    const rawDate = String(p.date || "20261201").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD 起始日期");
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "institutional_research_detail",
        params: { date: rawDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare institutional_research_detail bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["名称"]) continue;
      rows.push({
        code,
        name: textOrNull(row["名称"]),
        latest_price: num(row["最新价"]),
        change_pct: num(row["涨跌幅"]),
        institution: textOrNull(row["调研机构"]),
        institution_type: textOrNull(row["机构类型"]),
        researcher: textOrNull(row["调研人员"]),
        reception_mode: textOrNull(row["接待方式"]),
        reception_personnel: textOrNull(row["接待人员"]),
        reception_place: textOrNull(row["接待地点"]),
        research_date: dateOrNull(row["调研日期"]),
        announcement_date: dateOrNull(row["公告日期"]),
      });
    }
    rows.sort((a, b) => {
      const byResearch = String(b.research_date || "").localeCompare(String(a.research_date || ""));
      if (byResearch !== 0) return byResearch;
      const byAnnouncement = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byAnnouncement !== 0) return byAnnouncement;
      return String(a.institution || "").localeCompare(String(b.institution || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.research_date || ""}|${row.announcement_date || ""}|${row.institution || ""}|${row.reception_mode || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INSTITUTIONAL_RESEARCH_DETAIL_FIELDS.slice(),
        units: { latest_price: "元", change_pct: "%" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarginTrading(p) {
    const rawDate = String(p.date || "20261215").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD 交易日");
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "margin_trading",
        params: { date: rawDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare margin_trading bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["标的证券代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["标的证券简称"]) continue;
      rows.push({
        trade_date: dateOrNull(row["信用交易日期"]),
        code,
        name: textOrNull(row["标的证券简称"]),
        financing_balance: num(row["融资余额"]),
        financing_buy: num(row["融资买入额"]),
        financing_repay: num(row["融资偿还额"]),
        securities_lending_balance: num(row["融券余量"]),
        securities_lending_sell: num(row["融券卖出量"]),
        securities_lending_repay: num(row["融券偿还量"]),
      });
    }
    rows.sort((a, b) => {
      const byBalance = (b.financing_balance || 0) - (a.financing_balance || 0);
      if (byBalance !== 0) return byBalance;
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.trade_date || ""}|${row.code || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MARGIN_TRADING_FIELDS.slice(),
        units: {
          financing_balance: "元", financing_buy: "元", financing_repay: "元",
          securities_lending_balance: "股", securities_lending_sell: "股",
          securities_lending_repay: "股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarginSummary(p) {
    const startRaw = String(p.start_date || "20261201").replace(/-/g, "");
    const endRaw = String(p.end_date || "20261215").replace(/-/g, "");
    if (!/^\d{8}$/.test(startRaw) || !/^\d{8}$/.test(endRaw)) {
      throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYYMMDD 或 YYYY-MM-DD");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "margin_summary",
        params: { start_date: startRaw, end_date: endRaw },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare margin_summary bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["信用交易日期"]);
      if (!date) continue;
      rows.push({
        trade_date: date,
        financing_balance: num(row["融资余额"]),
        financing_buy: num(row["融资买入额"]),
        securities_lending_balance: num(row["融券余量"]),
        securities_lending_value: num(row["融券余量金额"]),
        securities_lending_sell: num(row["融券卖出量"]),
        margin_total_balance: num(row["融资融券余额"]),
      });
    }
    rows.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MARGIN_SUMMARY_FIELDS.slice(),
        units: {
          financing_balance: "元", financing_buy: "元",
          securities_lending_balance: "股", securities_lending_value: "元",
          securities_lending_sell: "股", margin_total_balance: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchNorthboundFlow(p) {
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "northbound_flow",
        params: { symbol: "北向资金" },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare northbound_flow bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      const mapped = {
        trade_date: date,
        net_buy: num(row["当日成交净买额"]),
        buy_amount: num(row["买入成交额"]),
        sell_amount: num(row["卖出成交额"]),
        cumulative_net_buy: num(row["历史累计净买额"]),
        inflow: num(row["当日资金流入"]),
        balance: num(row["当日余额"]),
        holding_market_value: num(row["持股市值"]),
        leading_stock: textOrNull(row["领涨股"]),
        leading_stock_change_pct: num(row["领涨股-涨跌幅"]),
        benchmark_index: num(row["沪深300"]),
        benchmark_change_pct: num(row["沪深300-涨跌幅"]),
        leading_stock_code: textOrNull(row["领涨股-代码"]),
      };
      if (mapped.net_buy === null) continue;
      rows.push(mapped);
    }
    rows.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NORTHBOUND_FLOW_FIELDS.slice(),
        units: {
          net_buy: "亿元", buy_amount: "亿元", sell_amount: "亿元",
          cumulative_net_buy: "万亿元", inflow: "亿元", balance: "亿元",
          holding_market_value: "元", leading_stock_change_pct: "%",
          benchmark_change_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSouthboundFlow(p) {
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "southbound_flow",
        params: { symbol: "南向资金" },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare southbound_flow bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      const mapped = {
        trade_date: date,
        net_buy: num(row["当日成交净买额"]),
        buy_amount: num(row["买入成交额"]),
        sell_amount: num(row["卖出成交额"]),
        cumulative_net_buy: num(row["历史累计净买额"]),
        inflow: num(row["当日资金流入"]),
        balance: num(row["当日余额"]),
        holding_market_value: num(row["持股市值"]),
        leading_stock: textOrNull(row["领涨股"]),
        leading_stock_change_pct: num(row["领涨股-涨跌幅"]),
        benchmark_index: num(row["沪深300"]),
        benchmark_change_pct: num(row["沪深300-涨跌幅"]),
        leading_stock_code: textOrNull(row["领涨股-代码"]),
      };
      if (mapped.net_buy === null) continue;
      rows.push(mapped);
    }
    rows.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NORTHBOUND_FLOW_FIELDS.slice(),
        units: {
          net_buy: "亿元", buy_amount: "亿元", sell_amount: "亿元",
          cumulative_net_buy: "万亿元", inflow: "亿元", balance: "亿元",
          holding_market_value: "元", leading_stock_change_pct: "%",
          benchmark_change_pct: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchNorthboundHoldings(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "northbound_holdings",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare northbound_holdings bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["持股日期"]);
      if (!date) continue;
      rows.push({
        trade_date: date,
        close_price: num(row["当日收盘价"]),
        change_pct: num(row["当日涨跌幅"]),
        holding_shares: num(row["持股数量"]),
        holding_market_value: num(row["持股市值"]),
        holding_ratio: num(row["持股数量占A股百分比"]),
        holding_change_shares: num(row["今日增持股数"]),
        holding_change_value: num(row["今日增持资金"]),
        holding_market_value_change: num(row["今日持股市值变化"]),
      });
    }
    rows.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NORTHBOUND_HOLDINGS_FIELDS.slice(),
        units: {
          close_price: "元", change_pct: "%", holding_shares: "股",
          holding_market_value: "元", holding_ratio: "%",
          holding_change_shares: "股", holding_change_value: "元",
          holding_market_value_change: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchNorthboundHoldingsDetail(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const startRaw = String(p.start_date || "20240801").replace(/-/g, "");
    const endRaw = String(p.end_date || "20240816").replace(/-/g, "");
    if (!/^\d{8}$/.test(startRaw) || !/^\d{8}$/.test(endRaw)) {
      throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYYMMDD 或 YYYY-MM-DD");
    }
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "northbound_holdings_detail",
        params: { symbol, start_date: startRaw, end_date: endRaw },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare northbound_holdings_detail bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const institution = textOrNull(row["机构名称"]);
      const date = dateOrNull(row["持股日期"]);
      if (!institution || !date) continue;
      rows.push({
        trade_date: date,
        close_price: num(row["当日收盘价"]),
        change_pct: num(row["当日涨跌幅"]),
        institution,
        holding_shares: num(row["持股数量"]),
        holding_market_value: num(row["持股市值"]),
        holding_ratio: num(row["持股数量占A股百分比"]),
        market_value_change_1d: num(row["持股市值变化-1日"]),
        market_value_change_5d: num(row["持股市值变化-5日"]),
        market_value_change_10d: num(row["持股市值变化-10日"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = String(b.trade_date || "").localeCompare(String(a.trade_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.institution || "").localeCompare(String(b.institution || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.trade_date || ""}|${row.institution || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NORTHBOUND_HOLDINGS_DETAIL_FIELDS.slice(),
        units: {
          close_price: "元", change_pct: "%", holding_shares: "股",
          holding_market_value: "元", holding_ratio: "%",
          market_value_change_1d: "元", market_value_change_5d: "元",
          market_value_change_10d: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEtfShares(p) {
    const dateRaw = String(p.date || "20261215").replace(/-/g, "");
    if (!/^\d{8}$/.test(dateRaw)) {
      throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "etf_shares",
        params: { date: dateRaw },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare etf_shares bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["基金代码"]);
      const date = dateOrNull(row["统计日期"]);
      if (!rawCode || !date) continue;
      rows.push({
        trade_date: date,
        code: normalizeCode(rawCode),
        name: textOrNull(row["基金简称"]),
        etf_type: textOrNull(row["ETF类型"]),
        fund_shares: num(row["基金份额"]),
      });
    }
    rows.sort((a, b) => {
      const byShares = (b.fund_shares === null ? -Infinity : b.fund_shares) - (a.fund_shares === null ? -Infinity : a.fund_shares);
      if (byShares !== 0) return byShares;
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.trade_date || ""}|${row.code || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ETF_SHARES_FIELDS.slice(),
        units: { fund_shares: "份" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexWeights(p) {
    const index = String(p.index || "000300").replace(/-/g, "");
    if (!/^\d{6}$/.test(index)) {
      throw new ProviderError("INVALID_PARAM", "index 须为 6 位指数代码");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "index_weights",
        params: { index },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_weights bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["成分券代码"]);
      const date = dateOrNull(row["日期"]);
      if (!rawCode || !date) continue;
      rows.push({
        trade_date: date,
        index_code: textOrNull(row["指数代码"]),
        index_name: textOrNull(row["指数名称"]),
        index_name_en: textOrNull(row["指数英文名称"]),
        code: normalizeCode(rawCode),
        name: textOrNull(row["成分券名称"]),
        name_en: textOrNull(row["成分券英文名称"]),
        exchange: textOrNull(row["交易所"]),
        exchange_en: textOrNull(row["交易所英文名称"]),
        weight: num(row["权重"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.trade_date || ""}|${row.index_code || ""}|${row.code || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => {
      const byWeight = (b.weight === null ? -Infinity : b.weight) - (a.weight === null ? -Infinity : a.weight);
      if (byWeight !== 0) return byWeight;
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INDEX_WEIGHTS_FIELDS.slice(),
        units: { weight: "%" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexMembership(p) {
    const raw = String(p.index === undefined || p.index === null || p.index === "" ? "000300" : p.index).trim().toLowerCase();
    const m = /^(sh|sz)?(\d{6})$/.exec(raw);
    if (!m) throw new ProviderError("INVALID_PARAM", "index 须为 6 位指数代码（如 000300）或 sh/sz 前缀的 6 位代码");
    const symbol = m[2];
    const limit = clampInt(p.limit, 1, 500, 300);
    let result;
    try {
      result = await this._bridge({ action: "index_constituents_csindex", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_membership bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["成分券代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const d = String(row["日期"] || "").slice(0, 10);
      rows.push({
        trade_date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
        index_code: textOrNull(row["指数代码"]) || symbol,
        index_name: textOrNull(row["指数名称"]),
        index_name_en: textOrNull(row["指数英文名称"]),
        code,
        name: textOrNull(row["成分券名称"]),
        name_en: textOrNull(row["成分券英文名称"]),
        exchange: textOrNull(row["交易所"]),
        exchange_en: textOrNull(row["交易所英文名称"]),
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        index_code: symbol,
        count: sliced.length,
        fields: INDEX_MEMBERSHIP_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexList(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "index_list", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_list bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const code = String(row["index_code"] || "").trim();
      if (!/^\d{6}$/.test(code) || seen.has(code)) continue;
      seen.add(code);
      rows.push({
        code,
        name: row["display_name"] === null || row["display_name"] === undefined ? null : String(row["display_name"]).trim(),
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INDEX_LIST_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEtfKlineHistory(p) {
    const raw = String(p.code === undefined || p.code === null || p.code === "" ? "sh510300" : p.code).trim().toLowerCase();
    if (!/^(sh|sz)\d{6}$/.test(raw)) {
      throw new ProviderError("INVALID_PARAM", "code 须为带 sh/sz 前缀的 6 位 ETF 代码（如 sh510300）");
    }
    const limit = clampInt(p.limit, 1, 5000, 50);
    let result;
    try {
      result = await this._bridge({ action: "etf_hist_sina", params: { symbol: raw } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare etf_hist_sina bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const time = String(row.date || row.time || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(time)) continue;
      rows.push({
        time,
        open: num(row.open),
        high: num(row.high),
        low: num(row.low),
        close: num(row.close),
        volume: num(row.volume),
        amount: num(row.amount),
      });
    }
    rows.sort((a, b) => a.time.localeCompare(b.time));
    const rowsWithReturns = rows.map((row, i) => {
      const trailing = (n) => {
        if (i < n) return null;
        const base = rows[i - n].close;
        return base === null || base === 0 || row.close === null ? null : round6(((row.close / base) - 1) * 100);
      };
      let prevYearBase = null;
      for (let j = i - 1; j >= 0; j -= 1) {
        if (rows[j].time.slice(0, 4) < row.time.slice(0, 4)) { prevYearBase = rows[j].close; break; }
      }
      const ytd = prevYearBase === null || prevYearBase === 0 || row.close === null ? null : round6(((row.close / prevYearBase) - 1) * 100);
      const maxDrawdown = (windowDays, ytdMode) => {
        let start;
        if (ytdMode) {
          start = rows.findIndex((r) => r.time.slice(0, 4) === row.time.slice(0, 4));
          if (start < 0) return null;
        } else {
          if (i < windowDays - 1) return null;
          start = i - windowDays + 1;
        }
        let peak = null; let worst = null;
        for (let j = start; j <= i; j += 1) {
          const c = rows[j].close;
          if (c === null) continue;
          if (peak === null || c > peak) peak = c;
          if (peak > 0) { const dd = ((c / peak) - 1) * 100; if (worst === null || dd < worst) worst = dd; }
        }
        return worst === null ? null : round6(worst);
      };
      const avgAmount = (windowDays) => {
        if (i < windowDays - 1) return null;
        let sum = 0;
        for (let j = i - windowDays + 1; j <= i; j += 1) sum += rows[j].amount === null ? 0 : rows[j].amount;
        return round6(sum / windowDays);
      };
      return { ...row,
        chg_pct_5d: trailing(5), chg_pct_20d: trailing(20), chg_pct_60d: trailing(60), chg_pct_52w: trailing(250), chg_pct_ytd: ytd,
        return_1m: trailing(20), return_3m: trailing(60), return_6m: trailing(120), return_1y: trailing(250), return_3y: trailing(750), ytd_return: ytd,
        max_drawdown_1m: maxDrawdown(20, false), max_drawdown_3m: maxDrawdown(60, false),
        max_drawdown_6m: maxDrawdown(120, false), max_drawdown_1y: maxDrawdown(250, false),
        max_drawdown_3y: maxDrawdown(750, false), max_drawdown_ytd: maxDrawdown(null, true),
        amount_avg_w: avgAmount(5), amount_avg_m: avgAmount(20), amount_avg_q: avgAmount(60), amount_avg_y: avgAmount(250) };
    });
    const sliced = rowsWithReturns.slice(-limit);
    return {
      source: this.name,
      data: {
        code: raw,
        count: sliced.length,
        fields: ETF_KLINE_HISTORY_FIELDS.slice(),
        units: { price: "元", volume: "份", amount: "元", chg_pct_5d: "%", chg_pct_20d: "%", chg_pct_60d: "%", chg_pct_52w: "%", chg_pct_ytd: "%", return_1m: "%", return_3m: "%", return_6m: "%", return_1y: "%", return_3y: "%", ytd_return: "%", max_drawdown_1m: "%", max_drawdown_3m: "%", max_drawdown_6m: "%", max_drawdown_1y: "%", max_drawdown_3y: "%", max_drawdown_ytd: "%", amount_avg_w: "元", amount_avg_m: "元", amount_avg_q: "元", amount_avg_y: "元" },
        adj: "不复权（新浪原始价）",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMinute(p) {
    const code = normalizeCode(p.code || "sh600519");
    const period = String(p.period === undefined || p.period === null || p.period === "" ? "5" : p.period).trim();
    if (!["1", "5", "15", "30", "60"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 只支持 1/5/15/30/60");
    }
    const limit = clampInt(p.limit, 1, 5000, 50);
    let result;
    try {
      result = await this._bridge({ action: "hist_min_sina", params: { symbol: code, period } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare hist_min_sina bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const time = String(row.day || row.time || "").trim().slice(0, 19);
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(time)) continue;
      rows.push({
        code,
        time,
        price: num(row.close),
        volume: num(row.volume),
        amount: num(row.amount),
      });
    }
    rows.sort((a, b) => a.time.localeCompare(b.time));
    const sliced = rows.slice(-limit);
    return {
      source: this.name,
      data: {
        code,
        period,
        count: sliced.length,
        fields: MINUTE_FIELDS.slice(),
        units: { price: "元", volume: "股", amount: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSectorList(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "sector_list_ths", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare sector_list_ths bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const code = String(row.code || "").trim();
      const name = String(row.name || "").trim();
      const categories = String(row.categories || "").trim();
      if (!code || !name || !["industry", "concept"].includes(categories) || seen.has(code)) continue;
      seen.add(code);
      rows.push({ code, name, categories });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: SECTOR_LIST_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFlash(p) {
    const limit = clampInt(p.limit, 1, 200, 50);
    let result;
    try {
      result = await this._bridge({ action: "global_news", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare flash/global_news bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawTime = String(row["发布时间"] || "").trim();
      let time = null;
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawTime)) time = rawTime;
      else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(rawTime)) time = rawTime.slice(0, 19).replace("T", " ");
      if (!time) continue;
      const title = String(row["标题"] || "").trim();
      if (!title) continue;
      const url = row["链接"] === null || row["链接"] === undefined ? null : String(row["链接"]).trim();
      if (!url) continue;
      const m = url.match(/\/(\d{10,})\.html/) || url.match(/(\d{6,})(?:\.html)?(?:[?#]|$)/);
      const id = m ? m[1] : null;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      rows.push({
        id,
        time,
        title,
        content: row["摘要"] === null || row["摘要"] === undefined ? null : String(row["摘要"]).trim(),
        url,
      });
    }
    rows.sort((a, b) => b.time.localeCompare(a.time));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: FLASH_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSearch(p) {
    const q = String(p.q === undefined || p.q === null || p.q === "" ? "沪深300" : p.q).trim();
    if (!q) throw new ProviderError("INVALID_PARAM", "q 不能为空");
    const limit = clampInt(p.limit, 1, 100, 20);
    let result;
    try {
      result = await this._bridge({ action: "search_universe", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare search_universe bridge 返回格式不符合预期");
    }
    const qLower = q.toLowerCase();
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const code = String(row.code || "").trim().toLowerCase();
      const name = String(row.name || "").trim();
      const type = String(row.type || "").trim();
      if (!code || !name || !["GP-A", "ZS", "ETF"].includes(type) || seen.has(code)) continue;
      if (!(name.toLowerCase().includes(qLower) || code.includes(qLower) || code.slice(2).includes(qLower))) continue;
      seen.add(code);
      rows.push({ code, name, type });
    }
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        query: q,
        count: sliced.length,
        fields: SEARCH_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchStockList(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "stock_list_sources", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare stock_list_sources bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const code = String(row.code || "").trim().toLowerCase();
      const name = String(row.name || "").trim();
      if (!/^(sh|sz|bj)\d{6}$/.test(code) || !name || seen.has(code)) continue;
      const market = code.slice(0, 2);
      const rawDate = row.listedDate === null || row.listedDate === undefined ? "" : String(row.listedDate).trim().slice(0, 10);
      const listedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
      const industry = row.industry === null || row.industry === undefined || String(row.industry).trim() === "" ? null : String(row.industry).trim();
      const sector = row.sector === null || row.sector === undefined || String(row.sector).trim() === "" ? null : String(row.sector).trim();
      seen.add(code);
      rows.push({ code, name, market, listedDate, industry, sector });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: STOCK_LIST_FIELDS.slice(),
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchNewIpo(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "new_ipo" });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare new_ipo bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["证劵代码"]) || textOrNull(row["证券代码"]);
      if (!rawCode) continue;
      rows.push({
        code: normalizeCode(rawCode),
        name: textOrNull(row["证券简称"]),
        listing_date: dateOrNull(row["上市日期"]),
        subscription_date: dateOrNull(row["申购日期"]),
        issue_price: num(row["发行价"]),
        total_issue_shares: num(row["总发行数量"]),
        issue_pe: num(row["发行市盈率"]),
        online_win_rate: num(row["上网发行中签率"]),
        lottery_result_date: dateOrNull(row["摇号结果公告日"]),
        allotment_announcement_date: dateOrNull(row["中签公告日"]),
        payment_date: dateOrNull(row["中签缴款日"]),
        online_subscription_limit: num(row["网上申购上限"]),
        online_issue_shares: num(row["上网发行数量"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    unique.sort((a, b) => {
      const da = a.subscription_date || "";
      const db = b.subscription_date || "";
      if (da !== db) return db.localeCompare(da);
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: NEW_IPO_FIELDS.slice(),
        units: {
          issue_price: "元", total_issue_shares: "万股", issue_pe: "倍",
          online_win_rate: "%", online_subscription_limit: "万股",
          online_issue_shares: "万股",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchSouthboundStockStats(p) {
    const dateRaw = String(p.date || "20261215").replace(/-/g, "");
    if (!/^\d{8}$/.test(dateRaw)) {
      throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "southbound_stock_stats",
        params: { date: dateRaw },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare southbound_stock_stats bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["股票代码"]);
      const date = dateOrNull(row["持股日期"]);
      if (!rawCode || !date) continue;
      rows.push({
        trade_date: date,
        code: normalizeCode(rawCode),
        name: textOrNull(row["股票简称"]),
        close_price: num(row["当日收盘价"]),
        change_pct: num(row["当日涨跌幅"]),
        holding_shares: num(row["持股数量"]),
        holding_market_value: num(row["持股市值"]),
        holding_ratio: num(row["持股数量占发行股百分比"]),
        market_value_change_1d: num(row["持股市值变化-1日"]),
        market_value_change_5d: num(row["持股市值变化-5日"]),
        market_value_change_10d: num(row["持股市值变化-10日"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.trade_date || ""}|${row.code || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => {
      const byValue = (b.holding_market_value === null ? -Infinity : b.holding_market_value) - (a.holding_market_value === null ? -Infinity : a.holding_market_value);
      if (byValue !== 0) return byValue;
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: SOUTHBOUND_STOCK_STATS_FIELDS.slice(),
        units: {
          close_price: "港元", change_pct: "%", holding_shares: "股",
          holding_market_value: "港元", holding_ratio: "%",
          market_value_change_1d: "港元", market_value_change_5d: "港元",
          market_value_change_10d: "港元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarketActivity() {
    let result;
    try {
      result = await this._bridge({ action: "market_activity" });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare market_activity bridge 返回格式不符合预期");
    }
    const values = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      const label = String(row.item || "").trim();
      if (!label) continue;
      values.set(label, row.value);
    }
    const rawDate = values.get("统计日期");
    const date = rawDate === undefined || rawDate === null ? null : String(rawDate).trim().slice(0, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return {
        source: this.name,
        data: { count: 0, fields: MARKET_ACTIVITY_FIELDS.slice(), units: {}, rows: [] },
        meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
      };
    }
    const count = (label) => num(values.get(label));
    const rawActivity = values.get("活跃度");
    const activity = rawActivity === undefined || rawActivity === null
      ? null
      : num(String(rawActivity).replace(/%/g, "").trim());
    const upCount = count("上涨");
    const downCount = count("下跌");
    const flatCount = count("平盘");
    const upRatio = upCount === null || downCount === null || flatCount === null || (upCount + downCount + flatCount) <= 0
      ? null : Math.round((upCount / (upCount + downCount + flatCount)) * 100 * 100) / 100;
    const row = {
      trade_date: date,
      up_count: count("上涨"),
      limit_up_count: count("涨停"),
      real_limit_up_count: count("真实涨停"),
      st_limit_up_count: count("st st*涨停"),
      down_count: count("下跌"),
      limit_down_count: count("跌停"),
      real_limit_down_count: count("真实跌停"),
      st_limit_down_count: count("st st*跌停"),
      flat_count: count("平盘"),
      suspension_count: count("停牌"),
      activity_pct: activity,
      up_ratio: upRatio,
    };
    return {
      source: this.name,
      data: {
        count: 1,
        fields: MARKET_ACTIVITY_FIELDS.slice(),
        units: {
          up_count: "家", limit_up_count: "家", real_limit_up_count: "家",
          st_limit_up_count: "家", down_count: "家", limit_down_count: "家",
          real_limit_down_count: "家", st_limit_down_count: "家",
          flat_count: "家", suspension_count: "家", activity_pct: "%", up_ratio: "%",
        },
        rows: [row],
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchHighLowStats(p) {
    const universe = String(p.universe || "all");
    if (!["all", "sz50", "hs300", "zz500"].includes(universe)) {
      throw new ProviderError("INVALID_PARAM", "universe 仅支持 all/sz50/hs300/zz500");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "high_low_stats",
        params: { universe },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare high_low_stats bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row.date);
      if (!date) continue;
      rows.push({
        universe,
        trade_date: date,
        close: num(row.close),
        high20: num(row.high20),
        low20: num(row.low20),
        high60: num(row.high60),
        low60: num(row.low60),
        high120: num(row.high120),
        low120: num(row.low120),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.universe || ""}|${row.trade_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: HIGH_LOW_STATS_FIELDS.slice(),
        units: {
          close: "点", high20: "家", low20: "家", high60: "家",
          low60: "家", high120: "家", low120: "家",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarketValuation(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "market_valuation" });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare market_valuation bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row.date);
      if (!date) continue;
      rows.push({
        trade_date: date,
        middle_pe_ttm: num(row.middlePETTM),
        average_pe_ttm: num(row.averagePETTM),
        middle_pe_lyr: num(row.middlePELYR),
        average_pe_lyr: num(row.averagePELYR),
        index_close: num(row.close),
        q_all_middle_pe_ttm: num(row.quantileInAllHistoryMiddlePeTtm),
        q_10y_middle_pe_ttm: num(row.quantileInRecent10YearsMiddlePeTtm),
        q_all_average_pe_ttm: num(row.quantileInAllHistoryAveragePeTtm),
        q_10y_average_pe_ttm: num(row.quantileInRecent10YearsAveragePeTtm),
        q_all_middle_pe_lyr: num(row.quantileInAllHistoryMiddlePeLyr),
        q_10y_middle_pe_lyr: num(row.quantileInRecent10YearsMiddlePeLyr),
        q_all_average_pe_lyr: num(row.quantileInAllHistoryAveragePeLyr),
        q_10y_average_pe_lyr: num(row.quantileInRecent10YearsAveragePeLyr),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MARKET_VALUATION_FIELDS.slice(),
        units: {
          middle_pe_ttm: "倍", average_pe_ttm: "倍", middle_pe_lyr: "倍",
          average_pe_lyr: "倍", index_close: "点",
          q_all_middle_pe_ttm: "比例（0-1）", q_10y_middle_pe_ttm: "比例（0-1）",
          q_all_average_pe_ttm: "比例（0-1）", q_10y_average_pe_ttm: "比例（0-1）",
          q_all_middle_pe_lyr: "比例（0-1）", q_10y_middle_pe_lyr: "比例（0-1）",
          q_all_average_pe_lyr: "比例（0-1）", q_10y_average_pe_lyr: "比例（0-1）",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarketPb(p) {
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({ action: "market_pb" });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare market_pb bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row.date);
      if (!date) continue;
      rows.push({
        trade_date: date,
        middle_pb: num(row.middlePB),
        equal_weight_average_pb: num(row.equalWeightAveragePB),
        index_close: num(row.close),
        q_all_middle_pb: num(row.quantileInAllHistoryMiddlePB),
        q_10y_middle_pb: num(row.quantileInRecent10YearsMiddlePB),
        q_all_equal_weight_average_pb: num(row.quantileInAllHistoryEqualWeightAveragePB),
        q_10y_equal_weight_average_pb: num(row.quantileInRecent10YearsEqualWeightAveragePB),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: MARKET_PB_FIELDS.slice(),
        units: {
          middle_pb: "倍", equal_weight_average_pb: "倍", index_close: "点",
          q_all_middle_pb: "比例（0-1）", q_10y_middle_pb: "比例（0-1）",
          q_all_equal_weight_average_pb: "比例（0-1）",
          q_10y_equal_weight_average_pb: "比例（0-1）",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexPe(p) {
    const index = String(p.index || "沪深300");
    if (!INDEX_PE_NAMES.includes(index)) {
      throw new ProviderError("INVALID_PARAM", `index 仅支持：${INDEX_PE_NAMES.join("/")}`);
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "index_pe",
        params: { index },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_pe bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      rows.push({
        trade_date: date,
        index_name: index,
        index_level: num(row["指数"]),
        equal_weight_static_pe: num(row["等权静态市盈率"]),
        static_pe: num(row["静态市盈率"]),
        static_pe_median: num(row["静态市盈率中位数"]),
        equal_weight_ttm_pe: num(row["等权滚动市盈率"]),
        ttm_pe: num(row["滚动市盈率"]),
        ttm_pe_median: num(row["滚动市盈率中位数"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.index_name || ""}|${row.trade_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INDEX_PE_FIELDS.slice(),
        units: {
          index_level: "点", equal_weight_static_pe: "倍", static_pe: "倍",
          static_pe_median: "倍", equal_weight_ttm_pe: "倍", ttm_pe: "倍",
          ttm_pe_median: "倍",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexPb(p) {
    const index = String(p.index || "沪深300");
    if (!INDEX_PE_NAMES.includes(index)) {
      throw new ProviderError("INVALID_PARAM", `index 仅支持：${INDEX_PE_NAMES.join("/")}`);
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "index_pb",
        params: { index },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_pb bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      rows.push({
        trade_date: date,
        index_name: index,
        index_level: num(row["指数"]),
        pb: num(row["市净率"]),
        equal_weight_pb: num(row["等权市净率"]),
        pb_median: num(row["市净率中位数"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.index_name || ""}|${row.trade_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INDEX_PB_FIELDS.slice(),
        units: { index_level: "点", pb: "倍", equal_weight_pb: "倍", pb_median: "倍" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarketDividendYield(p) {
    const universe = String(p.universe || "上证A股");
    if (!["上证A股", "深证A股", "创业板", "科创板"].includes(universe)) {
      throw new ProviderError("INVALID_PARAM", "universe 仅支持 上证A股/深证A股/创业板/科创板");
    }
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "dividend_yield",
        params: { universe },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare dividend_yield bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = dateOrNull(row["日期"]);
      if (!date) continue;
      rows.push({ trade_date: date, universe, dividend_yield: num(row["股息率"]) });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.universe || ""}|${row.trade_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: DIVIDEND_YIELD_FIELDS.slice(),
        units: { dividend_yield: "%" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchInstitutionRatings(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 3000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "institution_ratings",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare institution_ratings bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const ratingDate = dateOrNull(row["评级日期"]);
      const institution = textOrNull(row["评级机构"]);
      const rawCode = textOrNull(row["股票代码"]);
      if (!ratingDate || !institution || !rawCode) continue;
      rows.push({
        code: normalizeCode(rawCode),
        name: textOrNull(row["股票名称"]),
        target_price: num(row["目标价"]),
        rating: textOrNull(row["最新评级"]),
        institution,
        analyst: textOrNull(row["分析师"]),
        industry: textOrNull(row["行业"]),
        rating_date: ratingDate,
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code || ""}|${row.rating_date || ""}|${row.institution || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => {
      const byDate = String(b.rating_date || "").localeCompare(String(a.rating_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.institution || "").localeCompare(String(b.institution || ""));
    });
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INSTITUTION_RATINGS_FIELDS.slice(),
        units: { target_price: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchProfitForecast(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "profit_forecast",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare profit_forecast bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const year = textOrNull(row["年度"]);
      if (!year) continue;
      rows.push({
        code,
        year,
        analyst_count: num(row["预测机构数"]),
        min_eps: num(row["最小值"]),
        avg_eps: num(row["均值"]),
        max_eps: num(row["最大值"]),
        industry_avg_eps: num(row["行业平均数"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code || ""}|${row.year || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.year || "").localeCompare(String(a.year || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: PROFIT_FORECAST_FIELDS.slice(),
        units: {
          analyst_count: "家", min_eps: "元", avg_eps: "元", max_eps: "元",
          industry_avg_eps: "元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchProfitForecastNet(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "profit_forecast_net",
        params: { symbol },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare profit_forecast_net bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const year = textOrNull(row["年度"]);
      if (!year) continue;
      rows.push({
        code,
        year,
        analyst_count: num(row["预测机构数"]),
        min_net_profit: num(row["最小值"]),
        avg_net_profit: num(row["均值"]),
        max_net_profit: num(row["最大值"]),
        industry_avg_net_profit: num(row["行业平均数"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code || ""}|${row.year || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.year || "").localeCompare(String(a.year || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: PROFIT_FORECAST_NET_FIELDS.slice(),
        units: {
          analyst_count: "家", min_net_profit: "亿元", avg_net_profit: "亿元",
          max_net_profit: "亿元", industry_avg_net_profit: "亿元",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEsgRating(p) {
    const market = String(p.market || "CN").toUpperCase();
    if (!["CN", "HK", "US", "ALL"].includes(market)) {
      throw new ProviderError("INVALID_PARAM", "market 仅支持 CN/HK/US/ALL");
    }
    const limit = clampInt(p.limit, 1, 6000, 50);
    let result;
    try {
      result = await this._bridge({ action: "esg_rating" });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare esg_rating bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["股票代码"]);
      if (!rawCode) continue;
      const rowMarket = textOrNull(row["交易市场"]);
      if (market !== "ALL" && rowMarket !== market) continue;
      rows.push({
        code: normalizeCode(rawCode),
        esg_rating: textOrNull(row["ESG评分"]),
        environmental_score: num(row["环境总评"]),
        social_score: num(row["社会责任总评"]),
        governance_score: num(row["治理总评"]),
        rating_date: dateOrNull(row["评级日期"]),
        market: rowMarket,
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    unique.sort((a, b) => {
      const byDate = String(b.rating_date || "").localeCompare(String(a.rating_date || ""));
      if (byDate !== 0) return byDate;
      return String(a.code || "").localeCompare(String(b.code || ""));
    });
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ESG_RATING_FIELDS.slice(),
        units: {
          environmental_score: "分（源口径）", social_score: "分（源口径）",
          governance_score: "分（源口径）",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFundHoldings(p) {
    const rawDate = String(p.date || "2026-09-30").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) {
      throw new ProviderError("INVALID_PARAM", "date 需为 YYYY-MM-DD 或 YYYYMMDD");
    }
    const reportDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
    const limit = clampInt(p.limit, 1, 5000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "fund_holdings",
        params: { date: reportDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_holdings bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["股票代码"]);
      if (!rawCode) continue;
      rows.push({
        report_date: reportDate,
        code: normalizeCode(rawCode),
        name: textOrNull(row["股票简称"]),
        fund_count: num(row["持有基金家数"]),
        total_shares: num(row["持股总数"]),
        total_market_value: num(row["持股市值"]),
        holding_change: textOrNull(row["持股变化"]),
        change_shares: num(row["持股变动数值"]),
        change_ratio: num(row["持股变动比例"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code || ""}|${row.report_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => (b.total_market_value || 0) - (a.total_market_value || 0));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: FUND_HOLDINGS_FIELDS.slice(),
        units: {
          fund_count: "家", total_shares: "股", total_market_value: "元",
          change_shares: "股", change_ratio: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFundHoldingsDetail(p) {
    const fundCode = String(p.fund_code || "008286").trim();
    if (!/^\d{6}$/.test(fundCode)) {
      throw new ProviderError("INVALID_PARAM", "fund_code 需为 6 位基金代码");
    }
    const rawDate = String(p.date || "2026-09-30").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) {
      throw new ProviderError("INVALID_PARAM", "date 需为 YYYY-MM-DD 或 YYYYMMDD");
    }
    const reportDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
    const limit = clampInt(p.limit, 1, 1000, 50);
    let result;
    try {
      result = await this._bridge({
        action: "fund_holdings_detail",
        params: { symbol: fundCode, date: reportDate },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_holdings_detail bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["股票代码"]);
      if (!rawCode) continue;
      rows.push({
        report_date: reportDate,
        fund_code: fundCode,
        code: normalizeCode(rawCode),
        name: textOrNull(row["股票简称"]),
        shares: num(row["持股数"]),
        market_value: num(row["持股市值"]),
        total_share_ratio: num(row["占总股本比例"]),
        float_share_ratio: num(row["占流通股本比例"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.fund_code || ""}|${row.code || ""}|${row.report_date || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    unique.sort((a, b) => (b.market_value || 0) - (a.market_value || 0));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: FUND_HOLDINGS_DETAIL_FIELDS.slice(),
        units: {
          shares: "股", market_value: "元", total_share_ratio: "%",
          float_share_ratio: "%",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchBuffettIndex(p) {
    const limit = clampInt(p.limit, 1, 6000, 50);
    let result;
    try {
      result = await this._bridge({ action: "buffett_index", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare buffett_index bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawDate = textOrNull(row["日期"]);
      const date = rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : null;
      if (!date) continue;
      rows.push({
        trade_date: date,
        close: num(row["收盘价"]),
        total_market_value: num(row["总市值"]),
        gdp: num(row["GDP"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: BUFFETT_INDEX_FIELDS.slice(),
        units: { close: "点", total_market_value: "亿元", gdp: "亿元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEquityBondSpread(p) {
    const limit = clampInt(p.limit, 1, 6000, 50);
    let result;
    try {
      result = await this._bridge({ action: "equity_bond_spread", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare equity_bond_spread bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawDate = textOrNull(row["日期"]);
      const date = rawDate && /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : null;
      if (!date) continue;
      rows.push({
        trade_date: date,
        hs300_index: num(row["沪深300指数"]),
        equity_bond_spread: num(row["股债利差"]),
        equity_bond_spread_ma: num(row["股债利差均线"]),
      });
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.trade_date)) continue;
      seen.add(row.trade_date);
      unique.push(row);
    }
    unique.sort((a, b) => String(b.trade_date || "").localeCompare(String(a.trade_date || "")));
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: EQUITY_BOND_SPREAD_FIELDS.slice(),
        units: {
          hs300_index: "点", equity_bond_spread: "比例（0-1）",
          equity_bond_spread_ma: "比例（0-1）",
        },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

/**
 * AKShare 新浪历史行情通道（备用 provider）：与 AKShareProvider 同属 AKShare 学术许可范围
 * （authorizationRef=licenses/akshare/LICENSE.md），仅实现 quote/kline，用于主源失败自动切换与交叉校验。
 * 数据来自 AKShare stock_zh_a_hist_sina（新浪财经历史行情；日线，周/月线由日线本地按自然周/月聚合）。
 */
const EM_FINANCE_METRICS = [
  ["EPSJB", "eps", "元"],
  ["EPSXS", "diluted_eps", "元"],
  ["BPS", "bvps", "元"],
  ["MGJYXJJE", "ocf_per_share", "元"],
  ["MGWFPLR", "undistributed_profit_per_share", "元"],
  ["TOTALOPERATEREVE", "total_revenue", "元"],
  ["PARENTNETPROFIT", "net_profit", "元"],
  ["KCFJCXSYJLR", "net_profit_deducted", "元"],
  ["TOTALOPERATEREVETZ", "revenue_growth", "%"],
  ["PARENTNETPROFITTZ", "net_profit_growth", "%"],
  ["ROEJQ", "roe", "%"],
  ["XSJLL", "net_margin", "%"],
  ["XSMLL", "gross_margin", "%"],
  ["LD", "current_ratio", "倍"],
  ["SD", "quick_ratio", "倍"],
  ["ZCFZL", "debt_to_assets", "%"],
  ["TOAZZL", "asset_turnover", "次"],
  ["CHZZL", "inventory_turnover", "次"],
];

/**
 * AKShare 东方财富财务指标备用通道：同一 AKShare 学术许可范围（同一 authorizationRef），
 * 仅实现 finance；来源 AKShare stock_financial_analysis_indicator_em（东方财富 F10 财务分析-主要指标）。
 * 只覆盖与主通道（新浪 stock_financial_abstract）口径一致的 18 个通用指标（按报告期累计口径）；
 * 其余 10 个指标（net_profit_total/total_equity/operating_cash_flow/operating_cost/roa/
 * period_expense_ratio/operating_margin/equity_multiplier/debt_to_equity/goodwill）不在备用通道输出内。
 */
class AKShareEmProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_em", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["finance"];
  }

  async fetch(capability, params) {
    if (capability === "finance") return this._fetchFinance(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 东方财富备用通道仅支持 finance，不支持能力：${capability}`);
  }

  async _fetchFinance(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = `${code.slice(2)}.${code.slice(0, 2).toUpperCase()}`;
    const limit = clampInt(p.limit, 1, 12, 4);
    let result;
    try {
      result = await this._bridge({
        action: "financial_analysis_em",
        params: {
          symbol,
          indicator: "按报告期",
          fields: ["REPORT_DATE", ...EM_FINANCE_METRICS.map((m) => m[0])],
        },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare finance_em bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const item of result.rows) {
      if (!item) continue;
      const reportDate = String(item.REPORT_DATE || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) continue;
      for (let i = 0; i < EM_FINANCE_METRICS.length; i++) {
        const [field, metric, unit] = EM_FINANCE_METRICS[i];
        const value = num(item[field]);
        if (value === null) continue;
        rows.push({ report_period: reportDate, metric, value, unit, _order: i });
      }
    }
    const periods = [...new Set(rows.map((r) => r.report_period))]
      .sort((a, b) => b.localeCompare(a))
      .slice(0, limit);
    const keep = new Set(periods);
    const out = rows
      .filter((r) => keep.has(r.report_period))
      .sort((a, b) => b.report_period.localeCompare(a.report_period) || a._order - b._order)
      .map((row) => ({
        report_period: row.report_period, metric: row.metric, value: row.value, unit: row.unit,
      }));
    const units = { value: "见 row.unit" };
    for (const [field, metric, unit] of EM_FINANCE_METRICS) units[metric] = unit;
    return {
      source: this.name,
      data: {
        code,
        count: out.length,
        fields: FINANCE_FIELDS.slice(),
        units,
        rows: out,
        covered_metrics: EM_FINANCE_METRICS.map((m) => m[1]),
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

/**
 * AKShare 中证指数成分备用通道（akshare_csindex）：同一 AKShare 学术许可范围（同一 authorizationRef），
 * 仅实现 indexConstituent；来源 AKShare index_stock_cons_csindex（中证指数官网-指数成分）。
 * 仅提供成分成员（index_code/code/name），快照字段 price/change_pct/pe_ttm/pb/market_cap/
 * float_market_cap/turnover_rate 为 null —— 属降级备用通道，交叉校验仅比较成员字段（由 source_policy.fields 配置）。
 */
/**
 * AKShare 同花顺全球财经直播备用频道（akshare_news_ths）：同一 AKShare 学术许可范围（同一 authorizationRef），
 * 仅实现 news；来源 AKShare stock_news_global_ths（同花顺-财经直播-全球财经直播，列：标题/内容/发布时间/链接）。
 * 作为东财全球快讯（akshare 主通道）失败时的备用 feed：不同媒体的快讯条目通常不同，不做逐条一致性比对，仅做自动切换。
 */
/**
 * AKShare 巨潮资讯分红派息实施方案备用通道（akshare_dividend_cninfo）：同一 AKShare 学术许可范围，
 * 仅实现 dividend；来源 AKShare stock_dividend_cninfo（巨潮资讯-分红派息-实施方案）。
 * 与主通道（东财 stock_fhps_detail_em）按 code|report_period 对齐：报告时间（如「2025年报」/「2025三季报」）解析为报告期末日期；
 * 仅实施方案公告已有字段有值（送股/转增/派息比例、股权登记日、除权日、实施公告日），其余字段为 null（降级备用）。
 */
/**
 * AKShare 巨潮资讯股东户数备用通道（akshare_shareholder_cninfo）：同一 AKShare 学术许可，仅实现 shareholderCount；
 * 来源 AKShare stock_hold_num_cninfo(date=YYYYMMDD)（巨潮资讯-股东户数，按变动日期返回全市场），在 Provider 内按个股过滤。
 * 每次只返回指定变动日期（缺省为最近已结束季度末）的 1 条记录；与主通道按 code|report_period 对齐；
 * 仅本期/上期股东人数、股东人数增幅、本期人均持股数量有值，其余字段为 null（降级备用）。
 */
/**
 * AKShare 新浪行业板块实时快照备用频道（akshare_sector_sina）：同一 AKShare 学术许可，仅实现 sector；
 * 来源 AKShare stock_sector_spot(indicator="新浪行业")（49 个新浪行业板块）。
 * 行业分类与主通道（同花顺行业）不同、无主力资金数据：仅用于失败自动切换（failover-only，不逐条交叉校验）。
 */
class AKShareSectorSinaProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_sector_sina", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["sector"];
  }

  async fetch(capability, params) {
    if (capability !== "sector") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 新浪行业板块备用频道仅支持 sector，不支持能力：${capability}`);
    }
    return this._fetchSector(params || {});
  }

  async _fetchSector(p) {
    const limit = clampInt(p.limit, 1, 200, 20);
    let result;
    try {
      result = await this._bridge({ action: "sector_spot_sina", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare sector_spot_sina bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const name = String(row["板块"] || "").trim();
      if (!name) continue;
      const labelRaw = row["label"] === null || row["label"] === undefined ? "" : String(row["label"]).trim();
      rows.push({
        code: labelRaw || null,
        name,
        change_pct: num(row["涨跌幅"]),
        main_flow: null,
        main_flow_pct: null,
        total_amount: num(row["总成交额"]),
        up_count: null,
        down_count: null,
        avg_price: num(row["平均价格"]),
        leader: row["股票名称"] === null || row["股票名称"] === undefined ? null : String(row["股票名称"]),
        leader_price: num(row["个股-当前价"]),
        leader_pct: num(row["个股-涨跌幅"]),
      });
    }
    rows.sort((a, b) => {
      const av = a.change_pct === null ? -Infinity : a.change_pct;
      const bv = b.change_pct === null ? -Infinity : b.change_pct;
      return bv - av;
    });
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: SECTOR_FIELDS.slice(),
        units: {
          change_pct: "%", total_amount: "元", avg_price: "元", leader_price: "元", leader_pct: "%",
        },
        degraded: true,
        degraded_note: "仅新浪行业板块实时快照（stock_sector_spot indicator=新浪行业，49 个板块）：code 为新浪 label（非同花顺板块代码）、行业分类口径为新浪行业（与主通道同花顺行业不同）；main_flow/main_flow_pct（主力资金）、up_count/down_count（涨跌家数）为 null；total_amount/avg_price/leader/leader_price/leader_pct 来自新浪快照；仅用于 sector 失败自动切换（failover-only），不用于逐条交叉校验。",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareShareholderCninfoProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_shareholder_cninfo", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["shareholderCount"];
  }

  async fetch(capability, params) {
    if (capability !== "shareholderCount") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 巨潮股东户数备用通道仅支持 shareholderCount，不支持能力：${capability}`);
    }
    return this._fetchShareholderCount(params || {});
  }

  _defaultDate(nowMs) {
    const d = new Date(nowMs + 8 * 60 * 60 * 1000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    if (m <= 3) return `${y - 1}1231`;
    if (m <= 6) return `${y}0331`;
    if (m <= 9) return `${y}0630`;
    return `${y}0930`;
  }

  async _fetchShareholderCount(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const rawDate = p.date === undefined || p.date === null || p.date === ""
      ? this._defaultDate(this._now())
      : String(p.date).trim().replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) {
      throw new ProviderError("INVALID_PARAM", "shareholderCount date 须为 YYYYMMDD 或 YYYY-MM-DD 的季度末日期");
    }
    const limit = clampInt(p.limit, 1, 100, 8);
    let result;
    try {
      result = await this._bridge({ action: "shareholder_count_cninfo", params: { date: rawDate } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare shareholder_count_cninfo bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = String(row["证券代码"] || "").trim();
      if (!/^\d{6}$/.test(rawCode) || rawCode !== symbol) continue;
      const rp = String(row["变动日期"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rp)) continue;
      rows.push({
        report_period: rp,
        notice_date: null,
        holder_count: num(row["本期股东人数"]),
        prev_holder_count: num(row["上期股东人数"]),
        holder_change: null,
        holder_change_pct: num(row["股东人数增幅"]),
        avg_hold_value: null,
        avg_hold_shares: num(row["本期人均持股数量"]),
        total_market_cap: null,
        total_shares: null,
        shares_change: null,
        shares_change_reason: null,
        price_change_pct: null,
      });
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        date: rawDate,
        count: sliced.length,
        fields: SHAREHOLDER_COUNT_FIELDS.slice(),
        units: { holder_count: "户", prev_holder_count: "户", holder_change_pct: "%", avg_hold_shares: "股" },
        degraded: true,
        degraded_note: "仅巨潮资讯-股东户数（按变动日期，缺省最近已结束季度末）：本期/上期股东人数、股东人数增幅（%）、本期人均持股数量（股）有值；公告日期、股东户数增减（绝对户数）、户均持股市值、总市值、总股本、股本变动及原因、区间涨跌幅等字段为 null；每次调用只返回指定变动日期该股的 1 条记录（降级备用）。",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareAnnouncementCninfoProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_announcement_cninfo", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["announcement"];
  }

  async fetch(capability, params) {
    if (capability !== "announcement") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 巨潮公告备用通道仅支持 announcement，不支持能力：${capability}`);
    }
    return this._fetchAnnouncement(params || {});
  }

  async _fetchAnnouncement(p) {
    const category = p.category === undefined || p.category === null || p.category === "" ? "全部" : String(p.category);
    if (category !== "全部") {
      throw new ProviderError("INVALID_PARAM", "AKShare 巨潮公告备用通道不支持 category 过滤（仅 category=全部/缺省），请改用主通道 akshare");
    }
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const endDate = p.date ? normalizeReportDate(p.date) : formatDateUtc(new Date(this._now()));
    if (!endDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const days = clampInt(p.days, 1, 365, 30);
    const startDate = formatDateUtc(new Date(Date.parse(endDate + "T00:00:00Z") - days * DAY_MS));
    const limit = clampInt(p.limit, 1, 500, 50);
    let result;
    try {
      result = await this._bridge({
        action: "announcement_cninfo",
        params: { symbol, market: "沪深京", start_date: startDate.replace(/-/g, ""), end_date: endDate.replace(/-/g, "") },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare announcement_cninfo bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["代码"]);
      const title = textOrNull(row["公告标题"]);
      if (!rawCode || !title) continue;
      let rowCode;
      try {
        rowCode = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      const rawDate = textOrNull(row["公告时间"]);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(rawDate || "").slice(0, 10)) ? String(rawDate).slice(0, 10) : null;
      rows.push({
        code: rowCode,
        name: textOrNull(row["简称"]),
        title,
        notice_type: null,
        date,
        url: textOrNull(row["公告链接"]),
      });
    }
    rows.sort((a, b) => {
      const byDate = (b.date || "").localeCompare(a.date || "");
      if (byDate !== 0) return byDate;
      return a.title.localeCompare(b.title);
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.date || ""}|${row.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: ANNOUNCEMENT_FIELDS.slice(),
        units: {},
        degraded: true,
        degraded_note: "巨潮资讯公告备用通道（akshare stock_zh_a_disclosure_report_cninfo）：按单只股票 + 日期窗口（默认截至 date 的近 30 天）返回 code/name/title/date/url，notice_type 为 null；不按公告类别过滤（category 仅支持 全部/缺省）；与主通道（东方财富按日全市场公告）覆盖口径不同，仅用于 failover，不做交叉校验",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareTopShareholdersSinaProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_topshareholders_sina", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["topShareholders"];
  }

  async fetch(capability, params) {
    if (capability !== "topShareholders") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 新浪十大股东备用通道仅支持 topShareholders，不支持能力：${capability}`);
    }
    return this._fetchTopShareholders(params || {});
  }

  async _fetchTopShareholders(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const explicitDate = normalizeReportDate(p.date);
    if (p.date !== undefined && p.date !== null && p.date !== "" && !explicitDate) {
      throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    }
    const limit = clampInt(p.limit, 1, 100, 50);
    let result;
    try {
      result = await this._bridge({ action: "top_shareholders_sina", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare top_shareholders_sina bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const s = textOrNull(value);
      return s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
    };
    const parsed = [];
    for (const row of result.rows) {
      if (!row) continue;
      const reportPeriod = dateOrNull(row["截至日期"]);
      if (!reportPeriod) continue;
      const rank = num(row["编号"]);
      if (rank === null) continue;
      const shareholderName = textOrNull(row["股东名称"]);
      if (!shareholderName) continue;
      parsed.push({ reportPeriod, row, rank, shareholderName });
    }
    const reportDate = explicitDate || parsed.reduce((max, item) => (item.reportPeriod > max ? item.reportPeriod : max), "");
    const rows = [];
    const seen = new Set();
    for (const item of parsed) {
      if (item.reportPeriod !== reportDate) continue;
      if (seen.has(item.rank)) continue;
      seen.add(item.rank);
      rows.push({
        report_period: reportDate,
        holder_scope: "top10_holders",
        rank: item.rank,
        // 第 53 轮起：新浪股东名称中的全角连字符 "－" 归一为半角 "-"，与主通道东财股东名称对齐（实测 sh600519 5 个名称仅此差异），供 topShareholders 交叉校验
        shareholder_name: item.shareholderName === null || item.shareholderName === undefined ? null : String(item.shareholderName).replace(/－/g, "-"),
        holder_nature: null,
        share_class: textOrNull(item.row["股本性质"]),
        shares: num(item.row["持股数量"]),
        holding_ratio: num(item.row["持股比例"]),
        share_change: null,
        share_change_text: null,
        change_ratio: null,
      });
    }
    if (rows.length === 0) {
      throw new ProviderError("NO_DATA", explicitDate ? `报告期 ${explicitDate} 十大股东数据为空` : "新浪十大股东数据为空");
    }
    rows.sort((a, b) => a.rank - b.rank);
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        report_period: reportDate,
        count: sliced.length,
        fields: TOP_SHAREHOLDER_FIELDS.slice(),
        units: { shares: "股", holding_ratio: "%", share_change: "股", change_ratio: "%" },
        degraded: true,
        degraded_note: "新浪十大股东备用通道（akshare stock_main_stock_holder）：仅 holder_scope=top10_holders（十大股东）；holder_nature/share_change/share_change_text/change_ratio 为 null，share_class ← 股本性质；shareholder_name 第 53 轮起将全角连字符－归一为半角 -（与主通道东财股东名称对齐，实测 sh600519 5 个名称仅此差异）；按 截至日期=report_period 过滤（未给 date 时取返回数据中最新报告期）；第 53 轮起参与 crosscheck.topShareholders（fields 5 字段：report_period/holder_scope/rank/shareholder_name/share_class；shares/holding_ratio 因新浪部分行为 null、share_change 等新浪为 null 不参与比较）；与主通道（东财 top10_holders + top10_float_holders，含变动数据）口径不同，仅 5 字段交叉校验 + failover",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareLhbSinaProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_lhb_sina", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["lhb"];
  }

  async fetch(capability, params) {
    if (capability !== "lhb") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 新浪龙虎榜备用通道仅支持 lhb，不支持能力：${capability}`);
    }
    return this._fetchLhb(params || {});
  }

  async _fetchLhb(p) {
    const explicit = p.date || p.trade_date;
    let queryDate;
    if (explicit !== undefined && explicit !== null && explicit !== "") {
      const value = String(explicit).trim();
      if (/^\d{8}$/.test(value)) queryDate = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) queryDate = value;
      else throw new ProviderError("INVALID_PARAM", "lhb date 格式须为 YYYYMMDD 或 YYYY-MM-DD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    const limit = clampInt(p.limit, 1, 500, 200);
    let result;
    try {
      result = await this._bridge({ action: "lhb_detail_sina", params: { date: queryDate.replace(/-/g, "") } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhb_detail_sina bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = textOrNull(row["股票代码"]);
      if (!rawCode) continue;
      let code;
      try {
        code = normalizeCode(rawCode);
      } catch (err) {
        continue;
      }
      const reason = textOrNull(row["指标"]);
      const key = `${queryDate}|${code}|${reason || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({
        date: queryDate,
        code,
        name: textOrNull(row["股票名称"]),
        reason,
        net_buy: null,
        close: num(row["收盘价"]),
        pct_change: null,
        lhb_buy: null,
        lhb_sell: null,
        lhb_amount: null,
        market_amount: null,
        net_buy_ratio: null,
        amount_ratio: null,
        turnover_rate: null,
        float_market_cap: null,
        interpret: null,
        after_1d: null,
        after_2d: null,
        after_5d: null,
        after_10d: null,
      });
    }
    if (rows.length === 0) {
      throw new ProviderError("NO_DATA", `龙虎榜（新浪）在 ${queryDate} 无数据（可能非交易日）`);
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    const compact = queryDate.replace(/-/g, "");
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: LHB_FIELDS.slice(),
        units: {
          net_buy: "元", close: "元", pct_change: "%", lhb_buy: "元", lhb_sell: "元",
          lhb_amount: "元", market_amount: "元", net_buy_ratio: "%", amount_ratio: "%",
          turnover_rate: "%", float_market_cap: "元",
          after_1d: "%", after_2d: "%", after_5d: "%", after_10d: "%",
        },
        date_range: { start: compact, end: compact },
        degraded: true,
        degraded_note: "新浪龙虎榜每日明细备用通道（akshare stock_lhb_detail_daily_sina）：按单日返回上榜个股的 date/code/name/reason(指标)/close 五个字段；net_buy/lhb_buy/lhb_sell/lhb_amount/market_amount/各比率/换手率/流通市值/解读/上榜后表现等均为 null；与主通道（东财 stock_lhb_detail_em，按日期区间、含龙虎榜买卖额/净买额/上榜后表现）口径不同，仅 failover、不做交叉校验",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareDividendCninfoProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_dividend_cninfo", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["dividend"];
  }

  async fetch(capability, params) {
    if (capability !== "dividend") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 巨潮分红备用通道仅支持 dividend，不支持能力：${capability}`);
    }
    return this._fetchDividend(params || {});
  }

  async _fetchDividend(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 100, 8);
    let result;
    try {
      result = await this._bridge({ action: "dividend_cninfo", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare dividend_cninfo bridge 返回格式不符合预期");
    }
    const dateOrNull = (value) => {
      const s = String(value || "").slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const reportPeriod = (value) => {
      const text = String(value || "").trim();
      const m = /^(\d{4})/.exec(text);
      if (!m) return null;
      const year = m[1];
      if (/半年|中报|半年度/.test(text)) return `${year}-06-30`;
      if (/一季|第一季度/.test(text)) return `${year}-03-31`;
      if (/三季|第三季度/.test(text)) return `${year}-09-30`;
      if (/二季|第二季度/.test(text)) return `${year}-06-30`;
      if (/年报|年度/.test(text)) return `${year}-12-31`;
      return null;
    };
    const textOrNull = (v) => (v === null || v === undefined ? null : String(v));
    const byPeriod = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      const rp = reportPeriod(row["报告时间"]);
      if (!rp) continue;
      const latest = dateOrNull(row["实施方案公告日期"]);
      const existing = byPeriod.get(rp);
      if (existing && existing.__latest && latest && existing.__latest >= latest) continue;
      byPeriod.set(rp, { __latest: latest, row });
    }
    const rows = [];
    for (const [rp, entry] of byPeriod) {
      const row = entry.row;
      rows.push({
        report_period: rp,
        earnings_disclosure_date: null,
        bonus_total_ratio: null,
        bonus_share_ratio: num(row["送股比例"]),
        transfer_share_ratio: num(row["转增比例"]),
        cash_dividend_ratio: num(row["派息比例"]),
        total_cash_dividend: null,
        cash_dividend_desc: textOrNull(row["实施方案分红说明"]),
        dividend_yield: null,
        eps: null,
        bvps: null,
        capital_reserve_per_share: null,
        undistributed_profit_per_share: null,
        net_profit_yoy: null,
        total_shares: null,
        plan_notice_date: null,
        record_date: dateOrNull(row["股权登记日"]),
        ex_dividend_date: dateOrNull(row["除权日"]),
        progress: null,
        latest_notice_date: dateOrNull(row["实施方案公告日期"]),
      });
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: DIVIDEND_FIELDS.slice(),
        units: { cash_dividend_ratio: "元/10股" },
        degraded: true,
        degraded_note: "仅巨潮资讯-分红派息实施方案公告：report_period 由报告时间（如「2025年报」/「2025三季报」）解析为期末日期；仅送股/转增/派息比例、股权登记日、除权除息日、实施公告日有值；预案/预披露、每股指标、股息率、总股本、方案进度等字段为 null（降级备用）。",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareNewsProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_news_ths", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["news"];
  }

  async fetch(capability, params) {
    if (capability === "news") return this._fetchNews(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 同花顺新闻备用频道仅支持 news，不支持能力：${capability}`);
  }

  async _fetchNews(p) {
    const limit = clampInt(p.limit, 1, 100, 5);
    let result;
    try {
      result = await this._bridge({ action: "global_news_ths", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare news_ths bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rawTime = String(row["发布时间"] || "").trim();
      let time = null;
      if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(rawTime)) time = `${rawTime.replace(" ", "T")}+08:00`;
      else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(rawTime)) time = rawTime;
      if (!time) continue;
      const title = row["标题"] === null || row["标题"] === undefined ? "" : String(row["标题"]).trim();
      if (!title) continue;
      const textOrNull = (v) => (v === null || v === undefined ? null : String(v));
      rows.push({
        time,
        title,
        source: "ths",
        url: textOrNull(row["链接"]),
        summary: textOrNull(row["内容"]),
      });
    }
    rows.sort((a, b) => b.time.localeCompare(a.time));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { count: sliced.length, fields: NEWS_FIELDS.slice(), rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareCsindexProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_csindex", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["indexConstituent"];
  }

  async fetch(capability, params) {
    if (capability === "indexConstituent") return this._fetchIndexConstituent(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 中证成分备用通道仅支持 indexConstituent，不支持能力：${capability}`);
  }

  async _fetchIndexConstituent(p) {
    const indexCode = normalizeIndexCode(p.index || p.code || "sh000300");
    if (!indexCode) throw new ProviderError("INVALID_PARAM", "index 须为 sh/sz 前缀的 6 位指数代码或 6 位代码");
    const limit = clampInt(p.limit, 1, 500, 300);
    let result;
    try {
      result = await this._bridge({ action: "index_constituents_csindex", params: { symbol: indexCode.slice(2) } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_constituents_csindex bridge 返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const row of result.rows) {
      if (!row) continue;
      const rawCode = row["成分券代码"];
      if (rawCode === null || rawCode === undefined || String(rawCode).trim() === "") continue;
      let code;
      try {
        code = normalizeCode(String(rawCode).trim());
      } catch (err) {
        continue;
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const rawName = row["成分券名称"];
      rows.push({
        index_code: indexCode,
        code,
        name: rawName === null || rawName === undefined ? null : String(rawName),
        price: null,
        change_pct: null,
        pe_ttm: null,
        pb: null,
        market_cap: null,
        float_market_cap: null,
        turnover_rate: null,
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        index_code: indexCode,
        count: sliced.length,
        fields: INDEX_CONSTITUENT_FIELDS.slice(),
        units: { price: "元", change_pct: "%", pe_ttm: "倍", pb: "倍", market_cap: "万元", float_market_cap: "万元", turnover_rate: "%" },
        rows: sliced,
        degraded: true,
        degraded_note: "中证官网 index_stock_cons_csindex 仅提供成分券代码/名称/日期；price/change_pct/pe_ttm/pb/market_cap/float_market_cap/turnover_rate 为 null（降级备用）",
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

class AKShareSinaProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "akshare_sina", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["quote", "kline"];
  }

  async _history(symbol, startDate, endDate, adjust) {
    let result;
    try {
      result = await this._bridge({
        action: "hist_sina",
        params: { symbol, period: "daily", start_date: startDate, end_date: endDate, adjust },
      });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare bridge 返回格式不符合预期");
    }
    return normalizeHistoryRows(result.rows);
  }

  async fetch(capability, params) {
    if (capability === "quote") return this._fetchQuote(params || {});
    if (capability === "kline") return this._fetchKline(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 新浪通道仅支持 quote/kline，不支持能力：${capability}`);
  }

  async _fetchQuote(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 30, 5);
    const nowMs = this._now();
    const startDate = compactDate(nowMs - Math.max(30, limit * 4) * DAY_MS);
    const endDate = compactDate(nowMs);
    const rows = (await this._history(code, startDate, endDate, ""))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map((row) => ({
        date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
        volume: row.volume, amount: row.amount, turnover: row.turnover,
      }));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: QUOTE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchKline(p) {
    const code = normalizeCode(p.code || "sh600519");
    const period = p.period || "day";
    if (!["day", "week", "month"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 只支持 day/week/month");
    }
    const count = clampInt(p.count, 1, 100, 5);
    const nowMs = this._now();
    const days = period === "month"
      ? Math.max(365, count * 35)
      : (period === "week" ? Math.max(60, count * 10) : Math.max(30, count * 4));
    const startDate = compactDate(nowMs - days * DAY_MS);
    const endDate = compactDate(nowMs);
    let rows = (await this._history(code, startDate, endDate, "qfq")).sort((a, b) => a.date.localeCompare(b.date));
    if (period !== "day") rows = resampleRows(rows, period);
    rows = rows.slice(-count).map((row) => ({
      date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
      volume: row.volume, amount: row.amount, turnover: row.turnover === undefined ? null : row.turnover,
    }));
    return {
      source: this.name,
      data: {
        code,
        period,
        adj: "qfq",
        adj_note: "AKShare stock_zh_a_hist_sina adjust=qfq",
        count: rows.length,
        fields: KLINE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = {
  AKShareProvider,
  AKShareSinaProvider,
  AKShareEmProvider,
  AKShareCsindexProvider,
  AKShareNewsProvider,
  AKShareAnnouncementCninfoProvider,
  AKShareTopShareholdersSinaProvider,
  AKShareLhbSinaProvider,
  AKShareDividendCninfoProvider,
  AKShareShareholderCninfoProvider,
  AKShareSectorSinaProvider,
  EM_FINANCE_METRICS,
  normalizeCode,
  normalizeHistoryRows,
  resampleRows,
  computeTechnicalRows,
  DISCLAIMER,
  LICENSE_REF,
  CAPABILITIES,
};
