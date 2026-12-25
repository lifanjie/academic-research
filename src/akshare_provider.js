"use strict";

/**
 * AKShare Provider（优先数据源）。
 *
 * 通过本机 Python + akshare 的受控 bridge 调用：
 * - quote: stock_zh_a_hist_tx（腾讯源，未复权；limit 默认 5）
 * - kline: stock_zh_a_hist_tx（腾讯源，qfq；period=day/week/month，count 默认 5）
 *
 * 许可与数据声明：licenses/akshare/LICENSE.md（MIT 代码许可；数据条款见许可文件）。
 * 不包含 API Key/Token；所有调用遵守底层来源限流，不绕过验证码/访问控制。
 */

const { DataProvider, ProviderError } = require("./provider");
const { runAkshareBridge } = require("./akshare_bridge");
const {
  computeTechnicalRows, TECHNICAL_FIELDS, TECHNICAL_UNITS, TECHNICAL_FORMULA,
} = require("./technical_calc");

const LICENSE_REF = "licenses/akshare/LICENSE.md";
const DISCLAIMER = "AKShare 数据来源；仅为学术研究数据整理，不构成投资建议。许可与数据声明：licenses/akshare/LICENSE.md";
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
const LHB_LIST_FIELDS = ["date", "code", "name", "price", "change_pct", "turnover_rate", "net_buy", "float_market_cap", "total_market_cap", "associated_broker_count", "group_count"];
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
// TECHNICAL_FIELDS 已抽取到 src/technical_calc.js，见文件顶部 require。
const SHAREHOLDER_COUNT_FIELDS = [
  "report_period", "notice_date", "holder_count", "prev_holder_count", "holder_change",
  "holder_change_pct", "avg_hold_value", "avg_hold_shares", "total_market_cap",
  "total_shares", "shares_change", "shares_change_reason", "price_change_pct",
];
const TOP_SHAREHOLDER_FIELDS = [
  "report_period", "holder_scope", "rank", "shareholder_name", "holder_nature",
  "share_class", "shares", "holding_ratio", "share_change", "share_change_text", "change_ratio",
];
const DIVIDEND_FIELDS = ["report_period", "earnings_disclosure_date", "bonus_total_ratio", "bonus_share_ratio", "transfer_share_ratio", "cash_dividend_ratio", "total_cash_dividend", "dividend_ttm", "cash_dividend_desc", "dividend_yield", "eps", "bvps", "capital_reserve_per_share", "undistributed_profit_per_share", "net_profit_yoy", "total_shares", "plan_notice_date", "record_date", "ex_dividend_date", "payment_date", "shares_arrival_date", "progress", "latest_notice_date"];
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
const FINANCE_SHEET_FIELDS = ["report_date", "statement", "report_name", "report_period", "quarter_name", "metric_name", "value", "single", "yoy", "mom", "single_yoy"];
const FINANCE_RATIOS_FIELDS = ["code", "report_date", "paid_in_capital", "parent_holder_equity", "total_assets", "parent_net_profit", "parent_net_profit_ttm", "deduct_net_profit", "eps", "eps_ttm", "roe_ttm", "roe_q", "roe_cut", "roe_cut_q", "roa_ttm", "main_income_ps", "operating_revenue_ps_ttm", "operating_cashflow_ps_ttm", "cashflow_ps_ttm", "ebit", "roe_yoy_q", "nppcc_grow_rate_3y", "or_com_grow_rate_3y", "interest_bear_debt", "debt_ratio_cut_ad_recp", "oper_cash_in_to_due_debt_q", "net_oper_cycle"];
const ETF_SIZE_FIELDS = ["code", "name", "trade_date", "fund_shares", "nav_basis", "nav", "etf_size", "etf_size_yi", "price", "discount_rate", "shares_chg", "shares_chg_ratio", "turnover_rate"];
const ETF_PROFILE_FIELDS = ["code", "name", "full_name", "fund_type", "invest_type", "manager", "management_company", "trustee_institution", "establish_date", "establish_size", "management_fee", "custody_fee", "max_subscription_fee", "max_purchase_fee", "max_redemption_fee", "benchmark"];
const ETF_HOLDINGS_SUMMARY_FIELDS = ["code", "holdings_count", "top10_ratio", "top20_ratio", "total_weight"];
const ETF_HOLDINGS_DETAIL_FIELDS = ["code", "security_code", "security_name", "market_code", "quantity", "latest_price", "currency", "fx_rate", "market_value", "valuation_method", "weight_pct"];
const ETF_NAV_HISTORY_FIELDS = ["date", "unit_nav", "accumulated_nav", "daily_return_pct"];
const INDEX_KLINE_FIELDS = ["time", "open", "high", "low", "close", "volume"];
const SECTOR_FUND_FLOW_FIELDS = ["period", "name", "industry_index", "change_pct", "inflow", "outflow", "net_inflow", "company_count", "leader", "leader_pct", "leader_price"];
const BIG_ORDER_FLOW_FIELDS = ["code", "time", "price", "volume", "amount", "side"];
const BIG_ORDER_FIELDS = ["code", "time", "net", "buy", "sell"];
const BIG_ORDER_RANK_FIELDS = ["date", "rank", "code", "name", "net", "buy", "sell"];
const BIG_ORDER_HISTORY_FIELDS = ["code", "date", "net", "buy", "sell"];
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
  "business_scope", "company_intro", "listing_status", "delisted_date",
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
"pe_dynamic", "float_market_cap", "limit_up", "limit_down", "volume_ratio", "bid_ask_diff", "turnover_rate", "pe_ttm", "total_market_cap", "main_net", "main_pct", "super_large_net", "flow_source",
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
const INSTITUTIONAL_RESEARCH_OBJECTS_FIELDS = [
  "code", "name", "reception_object", "institution_count",
  "institution_types", "reception_mode", "reception_place",
  "research_date", "announcement_date",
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
  "trade_date", "net_buy", "buy_amount", "sell_amount", "deal_amount",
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
const INSTITUTION_RATING_SUMMARY_FIELDS = [
  "code", "name", "rating", "industry", "rating_buy_cnt",
  "rating_inc_cnt", "rating_hold_cnt", "rating_dec_cnt",
  "rating_sell_cnt", "rating_cnt", "forecast_institution_count",
  "avg_target_price", "max_target_price", "min_target_price",
  "avg_target_upside",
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
const CAPABILITIES = ["quote", "kline", "finance", "fundFlow", "lhb", "lhbList", "macro", "news", "sector", "sectorFundFlow", "bigOrder", "bigOrderFlow", "bigOrderRank", "bigOrderHistory", "hot", "tradeCalendar", "technical", "shareholderCount", "topShareholders", "dividend", "suspension", "indexConstituent", "buyback", "blockTrade", "limitUp", "brokenBoard", "restrictedRelease", "ipoReview", "lhbAgency", "lhbActiveSeats", "lhbSeats", "lhbSeatRank", "researchReport", "chinaBondYield", "chinaUsYield", "lhbStockStats", "lhbTraderStats", "announcement", "limitDown", "strongPool", "previousLimitUp", "companyProfile", "businessComposition", "etfSpot", "convertibleBond", "convertibleBondTerms", "shareCapital", "valuation", "controllerHoldings", "aShareSpot", "conceptSummary", "boardIndex", "earningsForecast", "disclosureSchedule", "earningsExpress", "earningsReport", "equityPledge", "equityPledgeDetail", "managementHoldings", "managementHoldingsBse", "managementHoldingsThs", "institutionalResearch", "institutionalResearchDetail", "institutionalResearchObjects", "marginTrading", "marginSummary", "northboundFlow", "southboundFlow", "northboundHoldings", "northboundHoldingsDetail", "etfShares", "indexWeights", "newIpo", "southboundStockStats", "marketActivity", "highLowStats", "marketValuation", "marketPb", "indexPe", "indexPb", "marketDividendYield", "institutionRatings", "institutionRatingSummary", "profitForecast", "profitForecastNet", "esgRating", "fundHoldings", "fundHoldingsDetail", "buffettIndex", "equityBondSpread", "indexMembership", "indexList", "etfKlineHistory", "minute", "sectorList", "flash", "search", "stockList", "industryPe", "financeSheet", "financeRatios", "etfPcf", "financeIndicator", "etfThsSpot", "etfSize", "etfProfile", "etfHoldingsSummary", "financeKeyIndicator", "usKline", "futuresKline", "futuresSpot", "youziSeats", "dabanDaily", "dabanLadder", "lhbDetail", "bigOrderFlowFull"];
CAPABILITIES.push("indexKline", "etfHoldingsDetail", "etfNavHistory");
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

// computeTechnicalRows 已抽取到 src/technical_calc.js（两个 provider 共用），见文件顶部 require。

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

async function deriveTechnical(provider, p, channel) {
  const code = normalizeCode(p.code || "sh600519");
  const count = clampInt(p.count, 1, 100, 5);
  const nowMs = provider._now();
  const days = Math.max(430, (count + 130) * 2);
  const startDate = compactDate(nowMs - days * DAY_MS);
  const endDate = compactDate(nowMs);
  const history = (await provider._history(code, startDate, endDate, "qfq"))
    .sort((a, b) => a.date.localeCompare(b.date));
  const allRows = computeTechnicalRows(history);
  const rows = allRows.slice(-count).map((row) => ({ ...row, code }));
  return {
    source: provider.name,
    data: {
      code,
      count: rows.length,
      fields: TECHNICAL_FIELDS.slice(),
      units: { ...TECHNICAL_UNITS },
      formula: TECHNICAL_FORMULA,
      rows,
    },
    meta: {
      data_status: "open-licensed",
      disclaimer: `${DISCLAIMER}；技术指标为项目基于 AKShare ${channel}前复权日线按公开公式计算的派生值，非数据源直接提供，不保证与第三方终端逐位一致`,
    },
  };
}

/**
 * 解析同花顺「大单追踪」原始行（akshare stock_fund_flow_big_deal_ths）。
 * 源列：成交时间 / 股票代码 / 股票简称 / 成交价格 / 成交量 / 成交额 / 大单性质 / 涨跌幅 / 涨跌额。
 * 单位：成交价格 元；成交量 股（源列为手数×100 后的股数，实测 21800 股×84.29 元≈183.77 万元）；
 *       成交额 万元 → 转换为元；大单性质 买盘/卖盘（源端大单分档口径，不是交易所逐笔委托）。
 * 按契约主键 code|time|price|volume 去重；同一秒同价同量的多笔源端大单会被合并为一条（快照窗口内）。
 */
function parseThsBigDealRows(rawRows) {
  const rows = [];
  const seen = new Set();
  for (const raw of rawRows || []) {
    if (!raw) continue;
    const rawCode = String(raw["股票代码"] === null || raw["股票代码"] === undefined ? "" : raw["股票代码"]).trim().replace(/\.0+$/, "");
    if (!/^\d{1,6}$/.test(rawCode)) continue;
    let code;
    try { code = normalizeCode(rawCode.padStart(6, "0")); } catch (err) { continue; }
    const time = String(raw["成交时间"] || "").trim();
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)) continue;
    const price = num(raw["成交价格"]);
    const volume = num(raw["成交量"]);
    const amountWan = num(raw["成交额"]);
    if (price === null || volume === null || amountWan === null) continue;
    const side = String(raw["大单性质"] || "").trim() || null;
    const key = `${code}|${time}|${price}|${volume}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ code, time, price, volume, amount: Math.round(amountWan * 10000 * 100) / 100, side });
  }
  rows.sort((a, b) => a.time.localeCompare(b.time) || a.code.localeCompare(b.code) || a.price - b.price || a.volume - b.volume);
  return rows;
}

/**
 * 解析同花顺资金流里的中文金额字符串（如 "10.59亿" / "-2684.19万" / "3745.79万"）为元。
 * 纯数值（无单位）按元处理；空值/无法解析返回 null。
 */
function parseCnAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const s = String(value === null || value === undefined ? "" : value).trim().replace(/,/g, "");
  if (!s) return null;
  const m = /^([+-]?\d+(?:\.\d+)?)\s*(亿|万)?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const mult = m[2] === "亿" ? 1e8 : m[2] === "万" ? 1e4 : 1;
  return Math.round(n * mult * 100) / 100;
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
    if (capability === "lhbList") return this._fetchLhbList(params || {});
    if (capability === "youziSeats") return this._fetchYouziSeats(params || {});
    if (capability === "dabanDaily") return this._fetchDabanDaily(params || {});
    if (capability === "dabanLadder") return this._fetchDabanLadder(params || {});
    if (capability === "lhbDetail") return this._fetchLhbDetail(params || {});
    if (capability === "bigOrderFlowFull") return this._fetchBigOrderFlowFull(params || {});
    if (capability === "macro") return this._fetchMacro(params || {});
    if (capability === "news") return this._fetchNews(params || {});
    if (capability === "sector") return this._fetchSector(params || {});
    if (capability === "sectorFundFlow") return this._fetchSectorFundFlow(params || {});
    if (capability === "bigOrderFlow") return this._fetchBigOrderFlow(params || {});
    if (capability === "bigOrder") return this._fetchBigOrder(params || {});
    if (capability === "bigOrderRank") return this._fetchBigOrderRank(params || {});
    if (capability === "bigOrderHistory") return this._fetchBigOrderHistory(params || {});
    if (capability === "hot") return this._fetchHot(params || {});
    if (capability === "tradeCalendar") return this._fetchTradeCalendar(params || {});
    if (capability === "technical") return deriveTechnical(this, params || {}, "腾讯");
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
    if (capability === "institutionalResearchObjects") return this._fetchInstitutionalResearchObjects(params || {});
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
    if (capability === "institutionRatingSummary") return this._fetchInstitutionRatingSummary(params || {});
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
    if (capability === "financeRatios") return this._fetchFinanceRatios(params || {});
    if (capability === "etfPcf") return this._fetchEtfPcf(params || {});
    if (capability === "financeIndicator") return this._fetchFinanceIndicator(params || {});
    if (capability === "etfThsSpot") return this._fetchEtfThsSpot(params || {});
    if (capability === "etfSize") return this._fetchEtfSize(params || {});
    if (capability === "etfProfile") return this._fetchEtfProfile(params || {});
    if (capability === "etfHoldingsSummary") return this._fetchEtfHoldingsSummary(params || {});
    if (capability === "etfHoldingsDetail") return this._fetchEtfHoldingsDetail(params || {});
    if (capability === "etfNavHistory") return this._fetchEtfNavHistory(params || {});
    if (capability === "indexKline") return this._fetchIndexKline(params || {});
    if (capability === "financeKeyIndicator") return this._fetchFinanceKeyIndicator(params || {});
    if (capability === "usKline") return this._fetchUsKline(params || {});
    if (capability === "futuresKline") {
      const code = params?.code ?? "hf_CL";
      const count = Number(params?.count ?? 500);
      if (typeof code !== "string" || !/^(hf|nf)_[A-Z0-9]{1,14}$/.test(code) || !Number.isInteger(count) || count < 1 || count > 2000)
        throw new ProviderError("INVALID_PARAM", "期货日线要求 hf_ 或 nf_ 合约代码、count 1–2000");
      const result = await this._bridge({ action: "futures_daily", params: { code, count } });
      if (!result?.ok) throw new ProviderError(result?.error?.code || "AKSHARE_BRIDGE_ERROR", result?.error?.message || "期货日线请求失败");
      const byDate = new Map();
      for (const r of result.rows || []) {
        if (!parseDateOnly(r.date) || r.date > formatDateUtc(new Date(this._now() + 8 * 3600000)) || num(r.close) == null) continue;
        byDate.set(r.date, { code, date: r.date, open: num(r.open), high: num(r.high), low: num(r.low), close: num(r.close), volume: num(r.volume) });
      }
      const rows = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-count);
      if (!rows.length) throw new ProviderError("NO_DATA", "合约无有效日线");
      return { source: this.name, data: { count: rows.length, fields: Object.keys(rows[0]), rows }, meta: { data_status: "open-licensed", disclaimer: DISCLAIMER } };
    }
    if (capability === "futuresSpot") return this._fetchFuturesSpot(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare provider 暂不支持能力：${capability}`);
  }

  /* R69：外盘期货实时快照（新浪外盘 hf_，AKShare futures_foreign_realtime_sina；仅外盘，不含 nf_ 国内） */
  async _fetchFuturesSpot(p) {
    const rawList = Array.isArray(p.codes) ? p.codes : String(p.codes === undefined || p.codes === null || p.codes === "" ? "hf_CL,hf_GC" : p.codes).split(",");
    const codes = []; const seen = {};
    for (const r0 of rawList) {
      const r = String(r0 || "").trim();
      if (!r) continue;
      const m = /^(?:(hf|nf)_)?([A-Za-z0-9]{1,14})$/i.exec(r);
      if (!m) throw new ProviderError("INVALID_PARAM", "期货代码须为 hf_ 或 nf_ 加品种或合约");
      const code = (m[1] || "hf").toLowerCase() + "_" + m[2].toUpperCase();
      if (seen[code]) continue; seen[code] = 1; codes.push(code);
    }
    if (!codes.length) throw new ProviderError("INVALID_PARAM", "codes 不能为空");
    if (codes.length > 60) throw new ProviderError("INVALID_PARAM", "codes 最多 60 个");
    const result = {rows:[]};
    const failures = [];
    for (const [prefix, action] of [["nf_", "futures_zh_listing"], ["nf_", "futures_zh_treasury"], ["hf_", "futures_foreign_sina"]]) {
      const symbols = codes.filter(c=>c.startsWith(prefix)).map(c=>c.slice(3))
        .filter(s=>action === "futures_foreign_sina" || (action === "futures_zh_treasury") === ["T0","TL0"].includes(s)).sort();
      if (!symbols.length) continue;
      try {
        const part = await this._bridge({action, params:{symbols}});
        if (!part?.ok || !Array.isArray(part.rows)) {
          throw new ProviderError(part?.error?.code || "AKSHARE_BRIDGE_ERROR", "期货行情响应不完整");
        }
        result.rows.push(...part.rows.filter(r=>r && String(r.code).toLowerCase().startsWith(prefix) && symbols.includes(String(r.code).slice(3).toUpperCase())));
      } catch (err) {
        failures.push({action, code:err.code || "AKSHARE_BRIDGE_ERROR"});
        if (err.code === "AKSHARE_RATE_LIMITED") break;
      }
    }
    if (!result.rows.length && failures.length) throw new ProviderError(failures[0].code, "期货快照通道不可用");
    const want = {}; codes.forEach((c) => { want[c] = 1; });
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const rc = String(row.code || "").trim();
      const code = rc.slice(0,3).toLowerCase() + rc.slice(3).toUpperCase();
      if (!want[code]) continue;
      const price = num(row.price); const prev = num(row.prev_settle);
      if (price === null) continue;
      const chg = prev !== null && prev > 0 ? price - prev : null;
      const pct = prev !== null && prev > 0 ? (price / prev - 1) * 100 : null;
      rows.push({
        code, name: row.name === null || row.name === undefined ? null : String(row.name),
        price, prev_settle: prev, open: num(row.open), high: num(row.high), low: num(row.low),
        bid: num(row.bid), ask: num(row.ask), chg, pct_chg: pct, hold: num(row.hold),
        volume: num(row.volume), exchange: row.exchange || null,
        time: row.time === null || row.time === undefined ? null : String(row.time), date: row.date === null || row.date === undefined ? null : String(row.date).slice(0, 10),
      });
    }
    rows.sort((a, b) => codes.indexOf(a.code) - codes.indexOf(b.code));
    return {
      source: this.name,
      data: { count: rows.length, fields: ["code", "name", "price", "prev_settle", "open", "high", "low", "bid", "ask", "chg", "pct_chg", "hold", "time", "date", "volume", "exchange"],
        units: { pct_chg: "%", volume: "手" }, rows, failures,
        missing: codes.filter(c=>!rows.some(r=>r.code===c)) },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  /* R68：美股日K（新浪美股历史，AKShare stock_us_hist_sina；每日线/周/月，默认不复权） */
  async _fetchUsKline(p) {
    const symbol = String(p.symbol || "AAPL").trim().toUpperCase();
    const index = [".DJI", ".INX", ".IXIC", ".NDX"].includes(symbol);
    if (!index && !/^[A-Z][A-Z0-9.\-]{0,11}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "美股代码或指数不受支持");
    const period = String(p.period || "daily").trim().toLowerCase();
    if (["daily", "weekly", "monthly"].indexOf(period) < 0) throw new ProviderError("INVALID_PARAM", "period 只支持 daily/weekly/monthly");
    const adjust = p.adjust === undefined || p.adjust === null ? "" : String(p.adjust).trim();
    if (["", "qfq", "hfq", "qfq-factor", "hfq-factor"].indexOf(adjust) < 0) throw new ProviderError("INVALID_PARAM", "adjust 只支持 空/qfq/hfq/qfq-factor/hfq-factor");
    if (index && (period !== "daily" || adjust)) throw new ProviderError("INVALID_PARAM", "美股指数仅支持不复权日线");
    const count = clampInt(p.count, 1, 9999, 5);
    let result;
    try {
      result = await this._bridge({ action: "us_hist_sina", params: { symbol, period, adjust, count } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare us_hist_sina bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row.date === null || row.date === undefined ? "" : row.date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      rows.push({ symbol, date, open: num(row.open), high: num(row.high), low: num(row.low), close: num(row.close), volume: num(row.volume) });
    }
    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const out = rows.slice(-count);
    return {
      source: this.name,
      data: { symbol, period, adjust, count: out.length, fields: ["symbol", "date", "open", "high", "low", "close", "volume"], units: { price: index ? "点" : "美元", volume: index ? "源单位" : "股" }, rows: out },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEtfSize(p) {
    const dateRaw = String(p.date || "20261222").replace(/-/g, "");
    if (!/^\d{8}$/.test(dateRaw)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD");
    const limit = clampInt(p.limit, 1, 1000, 50);
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      try { codeFilter = normalizeCode(p.code); } catch (err) { throw new ProviderError("INVALID_PARAM", "code 须为带市场前缀或 6 位 ETF 代码"); }
    }
    let shares;
    let spot;
    let quotes = null;
    try {
      shares = await this._fetchEtfShares({ date: dateRaw, limit: 1000 });
      spot = await this._fetchEtfThsSpot({ limit: 3000 });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    try { quotes = await this._fetchEtfSpot({ limit: 500 }); } catch (err) { quotes = null; }
    const quoteByCode = new Map();
    if (quotes) for (const q of quotes.data.rows) quoteByCode.set(q.code, q);
    let prevShares = null;
    {
      const base = new Date(Date.UTC(Number(dateRaw.slice(0, 4)), Number(dateRaw.slice(4, 6)) - 1, Number(dateRaw.slice(6, 8))));
      for (let back = 1; back <= 15; back++) {
        const d = new Date(base.getTime() - back * 86400000);
        const ds = d.toISOString().slice(0, 10).replace(/-/g, "");
        try {
          const candidate = await this._fetchEtfShares({ date: ds, limit: 1000 });
          if (candidate.data.count > 0) { prevShares = candidate; break; }
        } catch (err) { /* 非交易日/无数据，继续向前找 */ }
      }
    }
    const prevByCode = new Map();
    if (prevShares) for (const p of prevShares.data.rows) prevByCode.set(p.code, p.fund_shares);
    const spotByCode = new Map();
    for (const r of spot.data.rows) {
      if (r && r.fund_code) spotByCode.set(String(r.fund_code).replace(/^(sh|sz)/, ""), r);
    }
    const rows = [];
    for (const r of shares.data.rows) {
      if (!r || !r.code || !r.code.startsWith("sh")) continue;
      if (codeFilter && r.code !== codeFilter) continue;
      const code6 = r.code.replace(/^sh/, "");
      const s = spotByCode.get(code6);
      if (!s) continue;
      const latestTrade = s.latest_trade_date || null;
      let nav = null;
      let basis = null;
      if (latestTrade && r.trade_date === latestTrade) { nav = s.latest_unit_nav; basis = "latest"; }
      else if (latestTrade && r.trade_date && r.trade_date < latestTrade) { nav = s.prev_unit_nav; basis = "prev"; }
      else if (s.latest_unit_nav !== null && s.latest_unit_nav !== undefined) { nav = s.latest_unit_nav; basis = "latest"; }
      if (nav === null || nav === undefined || !Number.isFinite(nav) || r.fund_shares === null || r.fund_shares === undefined) continue;
      const q = quoteByCode.get(r.code) || null;
      const price = q ? (q.price !== null && q.price !== undefined && q.price > 0 ? q.price : q.prev_close) : null;
      const navForDiscount = s.latest_unit_nav !== null && s.latest_unit_nav !== undefined ? s.latest_unit_nav : s.prev_unit_nav;
      const discountRate = price !== null && price !== undefined && navForDiscount && Number.isFinite(navForDiscount) ? Math.round(((price - navForDiscount) / navForDiscount) * 100 * 10000) / 10000 : null;
      const prevFundShares = prevByCode.has(r.code) ? prevByCode.get(r.code) : null;
      const sharesChg = prevFundShares !== null && prevFundShares !== undefined && r.fund_shares !== null && r.fund_shares !== undefined ? Math.round((r.fund_shares - prevFundShares) * 100) / 100 : null;
      const sharesChgRatio = sharesChg !== null && r.fund_shares ? Math.round((sharesChg / r.fund_shares) * 100 * 10000) / 10000 : null;
      const etfSize = Math.round(r.fund_shares * nav * 100) / 100;
      const amount = q && q.amount !== null && q.amount !== undefined ? q.amount : null;
      const turnoverRate = amount !== null && etfSize > 0 ? Math.round((amount / etfSize) * 100 * 10000) / 10000 : null;
      rows.push({
        code: r.code, name: r.name, trade_date: r.trade_date, fund_shares: r.fund_shares,
        nav_basis: basis, nav, etf_size: etfSize,
        etf_size_yi: Math.round((etfSize / 1e8) * 100) / 100,
        price, discount_rate: discountRate,
        shares_chg: sharesChg, shares_chg_ratio: sharesChgRatio,
        turnover_rate: turnoverRate,
      });
    }
    rows.sort((a, b) => b.etf_size - a.etf_size || String(a.code).localeCompare(String(b.code)));
    const sliced = rows.slice(0, limit);
    if (!sliced.length) throw new ProviderError("NO_DATA", "未找到可估算规模的 ETF（仅上交所 sh 开头，且需同时有份额与同花顺净值）");
    return {
      source: this.name,
      data: { date: dateRaw, count: sliced.length, fields: ETF_SIZE_FIELDS.slice(), units: { fund_shares: "份", nav: "元", etf_size: "元", etf_size_yi: "亿元", price: "元", discount_rate: "%", shares_chg: "份", shares_chg_ratio: "%", turnover_rate: "%" }, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；ETF 规模为份额×同花顺单位净值估算，仅上交所 ETF（sh），nav 依据 latest/prev 近似匹配，可能与交易所披露口径/日期有差异" },
    };
  }

  async _fetchEtfProfile(p) {
    const code = normalizeCode(p.code || "sh510300");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "etfProfile 需要 6 位基金代码");
    let result;
    try {
      result = await this._bridge({ action: "fund_info_ths", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_info_ths bridge 返回格式不符合预期");
    }
    const map = {};
    for (const r of result.rows) {
      if (!r) continue;
      const k = r["字段"] === null || r["字段"] === undefined ? "" : String(r["字段"]).trim();
      const v = r["值"] === null || r["值"] === undefined ? null : String(r["值"]).trim();
      if (k && v) map[k] = v;
    }
    if (!Object.keys(map).length) throw new ProviderError("NO_DATA", "同花顺基金基本信息未返回有效键值");
    const pct = (v) => { const n = num(String(v || "").replace(/%/g, "")); return n; };
    const dateOrNull = (v) => { const s = String(v || ""); const m = /^\d{4}-\d{2}-\d{2}/.exec(s); return m ? m[0] : null; };
    const row = {
      code,
      name: map["基金简称"] || null,
      full_name: map["基金全称"] || null,
      fund_type: map["基金类型"] || null,
      invest_type: map["投资类型"] || null,
      manager: map["基金经理"] || null,
      management_company: map["基金管理人"] || null,
      trustee_institution: map["基金托管人"] || null,
      establish_date: dateOrNull(map["成立日期"]),
      establish_size: map["成立规模"] || null,
      management_fee: pct(map["管理费"]),
      custody_fee: pct(map["托管费"]),
      max_subscription_fee: pct(map["最高认购费"]),
      max_purchase_fee: pct(map["最高申购费"]),
      max_redemption_fee: pct(map["最高赎回费"]),
      benchmark: map["业绩比较基准"] || null,
    };
    return {
      source: this.name,
      data: { code, count: 1, fields: ETF_PROFILE_FIELDS.slice(), units: { management_fee: "%", custody_fee: "%", max_subscription_fee: "%", max_purchase_fee: "%", max_redemption_fee: "%" }, rows: [row] },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺基金档案为网页键值解析，费率/日期/规模口径需核对，仅作 ETF 档案字段候选" },
    };
  }

  async _etfHoldingsTxRows(symbol) {
    let result;
    try {
      result = await this._bridge({ action: "etf_holdings_tx", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare etf_holdings_tx bridge 返回格式不符合预期");
    }
    return result.rows;
  }

  async _fetchEtfHoldingsSummary(p) {
    const code = normalizeCode(p.code || "sh510300");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "etfHoldingsSummary 需要 6 位基金代码");
    const rawRows = await this._etfHoldingsTxRows(symbol);
    const weights = rawRows.map((r) => num(r && r["市值占比"])).filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => b - a);
    if (!weights.length) throw new ProviderError("NO_DATA", "腾讯 ETF 持仓明细未返回市值占比");
    const sum = (arr) => Math.round(arr.reduce((s, v) => s + v, 0) * 10000) / 10000;
    const row = { code, holdings_count: weights.length, top10_ratio: sum(weights.slice(0, 10)), top20_ratio: sum(weights.slice(0, 20)), total_weight: sum(weights) };
    return {
      source: this.name,
      data: { code, count: 1, fields: ETF_HOLDINGS_SUMMARY_FIELDS.slice(), units: { holdings_count: "条", top10_ratio: "%", top20_ratio: "%", total_weight: "%" }, rows: [row] },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；持仓集中度由腾讯 ETF 持仓明细汇总，持仓披露时点与 ashareapi 可能不同，仅作近似" },
    };
  }

  async _fetchEtfHoldingsDetail(p) {
    const code = normalizeCode(p.code || "sh510300");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "etfHoldingsDetail 需要 6 位基金代码");
    const limit = clampInt(p.limit, 1, 2000, 300);
    const rawRows = await this._etfHoldingsTxRows(symbol);
    const rows = [];
    for (const r of rawRows) {
      const securityCode = r && r["证券代码"] !== null && r["证券代码"] !== undefined ? String(r["证券代码"]).trim() : "";
      if (!securityCode) continue;
      rows.push({
        code,
        security_code: securityCode,
        security_name: r["证券简称"] !== null && r["证券简称"] !== undefined ? String(r["证券简称"]).trim() : null,
        market_code: r["市场代码"] !== null && r["市场代码"] !== undefined ? String(r["市场代码"]).trim() : null,
        quantity: num(r["证券数量"]),
        latest_price: num(r["最新价"]),
        currency: r["币种"] !== null && r["币种"] !== undefined ? String(r["币种"]).trim() : null,
        fx_rate: num(r["人民币汇率"]),
        market_value: num(r["市值"]),
        valuation_method: r["估值方式"] !== null && r["估值方式"] !== undefined ? String(r["估值方式"]).trim() : null,
        weight_pct: num(r["市值占比"]),
      });
    }
    rows.sort((a, b) => (Number(b.weight_pct) || 0) - (Number(a.weight_pct) || 0) || String(a.security_code).localeCompare(String(b.security_code)));
    if (!rows.length) throw new ProviderError("NO_DATA", "腾讯 ETF 持仓明细为空");
    return {
      source: this.name,
      data: {
        code, count: Math.min(rows.length, limit), fields: ETF_HOLDINGS_DETAIL_FIELDS.slice(),
        units: { quantity: "股/份（源单位）", latest_price: "元（或源币种）", fx_rate: "人民币/外币", market_value: "元", weight_pct: "%" },
        rows: rows.slice(0, limit),
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；明细为腾讯 ETF 申赎篮子估值（按最新价与人民币汇率估算，含现金替代），不是基金定期报告持仓，时点/口径需核对" },
    };
  }

  async _fetchEtfNavHistory(p) {
    const code = normalizeCode(p.code || "sh510300");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "etfNavHistory 需要 6 位基金代码");
    const limit = clampInt(p.limit, 1, 5000, 60);
    let result;
    try {
      result = await this._bridge({ action: "etf_nav_history", params: { symbol } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare etf_nav_history bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const r of result.rows) {
      const date = String(r && r.date || "").slice(0, 10);
      const unit = num(r && r.unit_nav);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || unit === null) continue;
      rows.push({ date, unit_nav: unit, accumulated_nav: num(r.accumulated_nav), daily_return_pct: num(r.daily_return_pct) });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) throw new ProviderError("NO_DATA", "ETF 净值历史为空");
    const sliced = rows.slice(-limit);
    return {
      source: this.name,
      data: { code, count: sliced.length, fields: ETF_NAV_HISTORY_FIELDS.slice(), units: { unit_nav: "元", accumulated_nav: "元", daily_return_pct: "%" }, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；ETF 单位/累计净值来自天天基金 pingzhongdata（fund_open_fund_info_em），日增长率为源值（%）；净值披露时点以源为准，非实时" },
    };
  }

  async _fetchIndexKline(p) {
    const code = String(p.code || p.symbol || "sh000300").trim().toLowerCase();
    if (!/^(sh|sz|bj)\d{6}$/.test(code)) throw new ProviderError("INVALID_PARAM", "indexKline 需要带市场前缀的 6 位指数代码，如 sh000300");
    const limit = clampInt(p.limit, 1, 5000, 60);
    let result;
    try {
      result = await this._bridge({ action: "index_kline_sina", params: { symbol: code } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare index_kline_sina bridge 返回格式不符合预期");
    }
    const rows = [];
    for (const r of result.rows) {
      const time = String(r && r.date || "").slice(0, 10);
      const close = num(r && r.close);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(time) || close === null) continue;
      rows.push({ time, open: num(r.open), high: num(r.high), low: num(r.low), close, volume: num(r.volume) });
    }
    rows.sort((a, b) => a.time.localeCompare(b.time));
    if (!rows.length) throw new ProviderError("NO_DATA", "指数历史日线为空");
    const sliced = rows.slice(-limit);
    return {
      source: this.name,
      data: { code, count: sliced.length, fields: INDEX_KLINE_FIELDS.slice(), units: { open: "点", high: "点", low: "点", close: "点", volume: "源单位（未核实）" }, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；指数历史日线来自新浪 index_zh_daily_sina（date/open/high/low/close/volume）；源未提供成交额，volume 单位以源为准未换算，非交易所官方授权数据" },
    };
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
    for (const row of rows) row.statement = statement;
    rows.sort((a, b) => b.report_date.localeCompare(a.report_date) || String(a.metric_name).localeCompare(String(b.metric_name)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: { code, statement, indicator, count: sliced.length, fields: FINANCE_SHEET_FIELDS.slice(), units: {}, rows: sliced },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺利润表/资产负债表/现金流量表指标为源数据，单位随 metric_name 不同（未统一），仅作 finance 剩余 raw 字段的候选抽取，口径需核对" },
    };
  }

  async _fetchFinanceRatios(p) {
    const code = normalizeCode(p.code || "sh600519");
    const symbol = code.replace(/^(sh|sz|bj)/, "");
    if (!/^\d{6}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "financeRatios 需要 A 股 6 位代码");
    const limit = clampInt(p.limit, 1, 60, 8);
    const opts = { code, indicator: "按报告期", limit: 3000 };
    let profit;
    let balance;
    let cashflow;
    let keyInd;
    try {
      [profit, balance, cashflow, keyInd] = await Promise.all([
        this._fetchFinanceSheet(Object.assign({}, opts, { statement: "profit" })),
        this._fetchFinanceSheet(Object.assign({}, opts, { statement: "balance" })),
        this._fetchFinanceSheet(Object.assign({}, opts, { statement: "cashflow" })),
        this._fetchFinanceKeyIndicator({ code, indicator: "按报告期", limit: 3000 }),
      ]);
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    const index = (res) => {
      const map = new Map();
      for (const row of res.data.rows) {
        if (!map.has(row.report_date)) map.set(row.report_date, {});
        const bucket = map.get(row.report_date);
        const prev = bucket[row.metric_name];
        if (!prev || (prev.value === null && row.value !== null)) bucket[row.metric_name] = row;
      }
      return map;
    };
    const K = new Map();
    for (const row of keyInd.data.rows) {
      if (!K.has(row.report_date)) K.set(row.report_date, {});
      K.get(row.report_date)[row.metric_name] = row;
    }
    const P = index(profit);
    const B = index(balance);
    const C = index(cashflow);
    const val = (bucket, metric, field) => {
      const row = bucket && bucket[metric];
      const v = row ? row[field || "value"] : null;
      return typeof v === "number" && Number.isFinite(v) ? v : null;
    };
    const ratio = (a, b, mult) => {
      if (a === null || b === null || b === 0) return null;
      return Math.round((a / b) * (mult || 1) * 1e6) / 1e6;
    };
    const rows = [];
    const rawOps = new Map();
    const dates = [...P.keys()].filter((d) => B.has(d) && C.has(d)).sort((a, b) => b.localeCompare(a));
    for (const date of dates) {
      const pm = P.get(date);
      const bm = B.get(date);
      const cm = C.get(date);
      const shares = val(bm, "equity");
      const equity = val(bm, "parent_holder_equity_total");
      const assets = val(bm, "assets_total");
      const parentNet = val(pm, "parent_holder_net_profit");
      const parentNetQ = val(pm, "parent_holder_net_profit", "single");
      const parentNetTtm = val(pm, "parent_holder_net_profit_ttm");
      const deductNet = val(pm, "index_deduct_holder_net_profit");
      const deductNetQ = val(pm, "index_deduct_holder_net_profit", "single");
      const totalNetTtm = val(pm, "net_profit_ttm");
      const opIncome = val(pm, "operating_income");
      const opIncomeTtm = val(pm, "operating_income_ttm");
      const ocfTtm = val(cm, "act_cash_flow_net_ttm");
      const netCashTtm = val(cm, "cash_net_addition_ttm");
      const shortLoans = val(bm, "short_term_loans");
      const notesPayable = val(bm, "notes_payable");
      const yearDueDebt = val(bm, "year_non_current_debt");
      const dueParts = [shortLoans, notesPayable, yearDueDebt].filter((v) => v !== null);
      const dueDebtTotal = dueParts.length ? dueParts.reduce((s, v) => s + v, 0) : null;
      const ocfSingle = val(cm, "act_cash_flow_net", "single");
      const operCashToDueQ = ocfSingle !== null && dueDebtTotal !== null && dueDebtTotal !== 0 ? Math.round((ocfSingle / dueDebtTotal) * 100 * 10000) / 10000 : null;
      const totalDebt = val(bm, "total_debt");
      const contractDebtForRatio = val(bm, "contract_debt");
      const cutDenom = assets !== null && contractDebtForRatio !== null ? assets - contractDebtForRatio : null;
      const debtRatioCut = totalDebt !== null && contractDebtForRatio !== null && cutDenom !== null && cutDenom !== 0 ? Math.round(((totalDebt - contractDebtForRatio) / cutDenom) * 100 * 1000000) / 1000000 : null;
      const debtKeys = ["short_term_loans", "long_term_loan", "bonds_payable", "payable_short_term_bonds", "lease_debt", "year_non_current_debt", "deposits_and_deposits", "borrow_center_bank", "borrowing_funds", "trade_finance_debt"];
      const debtParts = debtKeys.map((k) => val(bm, k)).filter((v) => v !== null);
      const interestBearDebt = debtParts.length ? Math.round(debtParts.reduce((s, v) => s + v, 0) * 100) / 100 : null;
      const totalProfit = val(pm, "profit_total");
      const finInterestExpenses = val(pm, "financial_interest_expenses");
      const finInterestIncome = val(pm, "financial_interest_income");
      rawOps.set(date, opIncome);
      const row = {
        code,
        report_date: date,
        paid_in_capital: shares,
        parent_holder_equity: equity,
        total_assets: assets,
        parent_net_profit: parentNet,
        parent_net_profit_ttm: parentNetTtm,
        deduct_net_profit: deductNet,
        eps: ratio(parentNet, shares),
        eps_ttm: ratio(parentNetTtm, shares),
        roe_ttm: ratio(parentNetTtm, equity, 100),
        roe_q: ratio(parentNetQ, equity, 100),
        roe_cut: ratio(deductNet, equity, 100),
        roe_cut_q: ratio(deductNetQ, equity, 100),
        roa_ttm: ratio(totalNetTtm, assets, 100),
        main_income_ps: ratio(opIncome, shares),
        operating_revenue_ps_ttm: ratio(opIncomeTtm, shares),
        operating_cashflow_ps_ttm: ratio(ocfTtm, shares),
        cashflow_ps_ttm: ratio(netCashTtm, shares),
        ebit: totalProfit !== null && finInterestExpenses !== null && finInterestIncome !== null ? Math.round((totalProfit + finInterestExpenses - finInterestIncome) * 100) / 100 : null,
        roe_yoy_q: null,
        nppcc_grow_rate_3y: null,
        or_com_grow_rate_3y: null,
        interest_bear_debt: interestBearDebt,
        debt_ratio_cut_ad_recp: debtRatioCut,
        oper_cash_in_to_due_debt_q: operCashToDueQ,
        net_oper_cycle: null,
      };
      if (["eps", "eps_ttm", "roe_ttm", "roe_cut", "roe_q", "roe_cut_q", "roa_ttm", "main_income_ps", "operating_revenue_ps_ttm", "operating_cashflow_ps_ttm", "cashflow_ps_ttm", "ebit"].some((k) => row[k] !== null)) rows.push(row);
    }
    const byDate = new Map(rows.map((r) => [r.report_date, r]));
    const round4 = (v) => Math.round(v * 10000) / 10000;
    for (const row of rows) {
      const date = row.report_date;
      const key = K.get(date) || {};
      const businessCycle = val(key, "business_cycle");
      const opCost = val(P.get(date), "operating_costs");
      const apNow = val(B.get(date), "accounts_payable");
      const prevYearEnd = String(Number(date.slice(0, 4)) - 1) + "-12-31";
      const apPrev = B.get(prevYearEnd) ? val(B.get(prevYearEnd), "accounts_payable") : null;
      const quarterDays = date.endsWith("-03-31") ? 90 : date.endsWith("-06-30") ? 180 : date.endsWith("-09-30") ? 270 : date.endsWith("-12-31") ? 360 : null;
      if (businessCycle !== null && opCost !== null && opCost > 0 && apNow !== null && apPrev !== null && quarterDays) {
        const payableDays = quarterDays * (apNow + apPrev) / (2 * opCost);
        row.net_oper_cycle = round4(businessCycle - payableDays);
      }
    }
    for (const row of rows) {
      const d = row.report_date;
      const py = byDate.get(String(Number(d.slice(0, 4)) - 1) + d.slice(4));
      if (py && row.roe_q !== null && py.roe_q !== null && py.roe_q !== 0) row.roe_yoy_q = round4(((row.roe_q - py.roe_q) / py.roe_q) * 100);
      const baseDate = String(Number(d.slice(0, 4)) - 3) + d.slice(4);
      const base = byDate.get(baseDate);
      if (base && row.parent_net_profit > 0 && base.parent_net_profit > 0) row.nppcc_grow_rate_3y = round4((Math.pow(row.parent_net_profit / base.parent_net_profit, 1 / 3) - 1) * 100);
      const opNow = rawOps.get(d);
      const opBase = rawOps.get(baseDate);
      if (opNow > 0 && opBase > 0) row.or_com_grow_rate_3y = round4((Math.pow(opNow / opBase, 1 / 3) - 1) * 100);
    }
    rows.sort((a, b) => b.report_date.localeCompare(a.report_date));
    const sliced = rows.slice(0, limit);
    if (!sliced.length) throw new ProviderError("NO_DATA", "同花顺三表未返回可计算财务派生比率的报告期");
    return {
      source: this.name,
      data: {
        code,
        count: sliced.length,
        fields: FINANCE_RATIOS_FIELDS.slice(),
        units: { paid_in_capital: "股", parent_holder_equity: "元", total_assets: "元", parent_net_profit: "元", parent_net_profit_ttm: "元", deduct_net_profit: "元", eps: "元", eps_ttm: "元", roe_ttm: "%", roe_q: "%", roe_cut: "%", roe_cut_q: "%", roa_ttm: "%", main_income_ps: "元", operating_revenue_ps_ttm: "元", operating_cashflow_ps_ttm: "元", cashflow_ps_ttm: "元", ebit: "元", roe_yoy_q: "%", nppcc_grow_rate_3y: "%", or_com_grow_rate_3y: "%", interest_bear_debt: "元", debt_ratio_cut_ad_recp: "%", oper_cash_in_to_due_debt_q: "%", net_oper_cycle: "天" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；财务派生比率由同花顺三表按报告期合并计算，非 ashareapi 官方口径，仅作学术研究" },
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
    const limit = clampInt(p.limit, 1, 260, 5);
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
        adj: "none",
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
    const count = clampInt(p.count, 1, 1000, 5);   /* 第 43 轮：上限 320 → 1000（默认仍 5；日K可传 640 等取更长历史，供 640 根底座替换调研/生成） */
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
    const limit = clampInt(p.limit, 1, 110, 3);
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
    if (p.start_date != null || p.end_date != null) {
      const start = normalizeReportDate(p.start_date), end = normalizeReportDate(p.end_date);
      if (explicit || !start || !end || start > end || parseDateOnly(end) - parseDateOnly(start) > 60 * DAY_MS)
        throw new ProviderError("INVALID_PARAM", "lhb 区间必须完整、跨度不超过 60 天且不可与 date 混用");
      startDate = start.replace(/-/g, "");
      endDate = end.replace(/-/g, "");
    } else if (explicit !== undefined && explicit !== null && explicit !== "") {
      const value = String(explicit).trim();
      if (/^\d{8}$/.test(value)) startDate = value;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) startDate = value.replace(/-/g, "");
      else throw new ProviderError("INVALID_PARAM", "lhb date 格式须为 YYYYMMDD 或 YYYY-MM-DD");
      endDate = startDate;
    } else {
      endDate = compactDate(nowMs);
      startDate = compactDate(nowMs - 7 * DAY_MS);
    }
    const limit = clampInt(p.limit, 1, p.start_date ? 6000 : 500, 200);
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
        truncated: rows.length > limit,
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

  /**
   * lhbList：每日全市场龙虎榜个股清单（降级实现，复用 lhb 能力的东财 action `lhb_detail` → stock_lhb_detail_em）。
   * price=收盘价、change_pct=涨跌幅、turnover_rate=换手率、net_buy=龙虎榜净买额、float_market_cap=流通市值（元）；
   * total_market_cap / associated_broker_count / group_count 源端不提供 → null。
   * 按 date|code 去重（同一股票多条上榜原因只保留首条）；date 倒序、code 升序；limit 1–500 默认 100。
   * 属东财作用域：受 AKShare 桥接的东财冷却约束，冷却期返回 AKSHARE_RATE_LIMITED，不重试、不绕过限流。
   */
  async _fetchLhbList(p) {
    const nowMs = this._now();
    let startDate;
    let endDate;
    const explicit = p.date || p.trade_date;
    if (p.start_date != null || p.end_date != null) {
      const start = normalizeReportDate(p.start_date), end = normalizeReportDate(p.end_date);
      if (explicit || !start || !end || start > end || parseDateOnly(end) - parseDateOnly(start) > 60 * DAY_MS)
        throw new ProviderError("INVALID_PARAM", "lhbList 区间必须完整、跨度不超过 60 天且不可与 date 混用");
      startDate = start.replace(/-/g, "");
      endDate = end.replace(/-/g, "");
    } else if (explicit !== undefined && explicit !== null && explicit !== "") {
      const value = String(explicit).trim();
      if (/^\d{8}$/.test(value)) startDate = value;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(value)) startDate = value.replace(/-/g, "");
      else throw new ProviderError("INVALID_PARAM", "lhbList date 格式须为 YYYYMMDD 或 YYYY-MM-DD");
      endDate = startDate;
    } else {
      endDate = compactDate(nowMs);
      startDate = compactDate(nowMs - 7 * DAY_MS);
    }
    const limit = clampInt(p.limit, 1, p.start_date ? 6000 : 500, 100);
    let result;
    try {
      result = await this._bridge({ action: "lhb_detail", params: { start_date: startDate, end_date: endDate } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhbList（lhb_detail）bridge 返回格式不符合预期");
    }
    const byKey = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row["上榜日"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      let code;
      try { code = normalizeCode(String(row["代码"] || "").trim()); } catch (err) { continue; }
      const key = `${date}|${code}`;
      if (byKey.has(key)) continue;
      byKey.set(key, {
        date,
        code,
        name: row["名称"] === null || row["名称"] === undefined ? null : String(row["名称"]),
        price: num(row["收盘价"]),
        change_pct: num(row["涨跌幅"]),
        turnover_rate: num(row["换手率"]),
        net_buy: num(row["龙虎榜净买额"]),
        float_market_cap: num(row["流通市值"]),
        total_market_cap: null,
        associated_broker_count: null,
        group_count: null,
      });
    }
    const rows = Array.from(byKey.values())
      .sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code))
      .slice(0, limit);
    if (!rows.length) {
      throw new ProviderError("NO_DATA", `东财龙虎榜详情在 ${startDate}–${endDate} 未返回有效的 ${"lhbList"} 行（可能为非交易日或源端无数据）`);
    }
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: LHB_LIST_FIELDS.slice(),
        units: { price: "元", change_pct: "%", turnover_rate: "%", net_buy: "元", float_market_cap: "元" },
        date_range: { start: startDate, end: endDate },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；lhbList 为降级实现：复用东财龙虎榜详情（AKShare stock_lhb_detail_em，与 lhb 能力同源），price=收盘价、change_pct=涨跌幅、turnover_rate=换手率、net_buy=龙虎榜净买额、float_market_cap=流通市值（元）；total_market_cap / associated_broker_count / group_count 源端不提供为 null；同一 date|code 多条上榜原因只保留首条",
      },
    };
  }

  /**
   * youziSeats：营业部龙虎榜排行（降级实现：复用 lhbActiveSeats 的东财 action `lhb_active_seats_list` → stock_lhb_hyyyb_em）。
   * 每交易日按所选维度（buy 默认 / sell / net）降序重新排名：rank 从 1 起；
   * broker_id=营业部代码、broker_name=营业部名称、buy=买入总金额、sell=卖出总金额、net=总买卖净额（元）；
   * join_num（上榜家数）源端不提供 → null。date 倒序、同日 rank 升序；limit 1–500 默认 100。
   * 属东财作用域：受东财冷却约束，冷却期返回 AKSHARE_RATE_LIMITED，不重试、不绕过限流。
   */
  async _fetchYouziSeats(p) {
    const sort = String(p.sort || "buy").trim();
    if (!["buy", "sell", "net"].includes(sort)) {
      throw new ProviderError("INVALID_PARAM", "youziSeats 的 sort 仅支持 buy（默认）/ sell / net");
    }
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
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare youziSeats（lhb_active_seats_list）bridge 返回格式不符合预期");
    }
    const byKey = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row["上榜日"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const brokerName = String(row["营业部名称"] || "").trim();
      if (!brokerName) continue;
      const brokerId = row["营业部代码"] === null || row["营业部代码"] === undefined || String(row["营业部代码"]).trim() === "" ? null : String(row["营业部代码"]).trim();
      const key = `${date}|${brokerId || brokerName}`;
      if (byKey.has(key)) continue;
      byKey.set(key, {
        date,
        rank: 0,
        broker_id: brokerId,
        broker_name: brokerName,
        buy: num(row["买入总金额"]),
        sell: num(row["卖出总金额"]),
        net: num(row["总买卖净额"]),
        join_num: null,
      });
    }
    const byDate = new Map();
    for (const row of byKey.values()) {
      if (!byDate.has(row.date)) byDate.set(row.date, []);
      byDate.get(row.date).push(row);
    }
    const out = [];
    for (const rows of byDate.values()) {
      rows.sort((a, b) => {
        const av = a[sort] === null || a[sort] === undefined ? -Infinity : a[sort];
        const bv = b[sort] === null || b[sort] === undefined ? -Infinity : b[sort];
        if (bv !== av) return bv - av;
        return String(a.broker_id || a.broker_name).localeCompare(String(b.broker_id || b.broker_name));
      });
      rows.forEach((row, i) => out.push({ ...row, rank: i + 1 }));
    }
    out.sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank);
    const sliced = out.slice(0, limit);
    if (!sliced.length) {
      throw new ProviderError("NO_DATA", `东财活跃营业部在 ${startDate}–${endDate} 未返回有效行（可能为非交易日或源端无数据）`);
    }
    return {
      source: this.name,
      data: {
        sort,
        count: sliced.length,
        fields: ["date", "rank", "broker_id", "broker_name", "buy", "sell", "net", "join_num"],
        units: { buy: "元", sell: "元", net: "元" },
        date_range: { start: startDate, end: endDate },
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；youziSeats 为降级实现：复用东财活跃营业部（AKShare stock_lhb_hyyyb_em，与 lhbActiveSeats 同源），rank 为项目在同一交易日内按所选维度（buy/sell/net）降序重新排名（1 起）；broker_id=营业部代码、buy=买入总金额、sell=卖出总金额、net=总买卖净额（元）；join_num（上榜家数）源端不提供为 null",
      },
    };
  }

  /**
   * dabanLadder：连板梯队（项目派生）：复用东财涨停池 action `limit_up_pool`（AKShare stock_zt_pool_em）。
   * 每只涨停股一行：streak=源「连板数」；board_name=源「所属行业」；limit_days=源「涨停统计」首个整数（如 5/3 → 5）；
   * is_repack 源端不提供反包标记 → null；按连板数降序、code 升序；limit 1–500 默认 100。
   * 属东财作用域：受冷却约束，冷却期返回 AKSHARE_RATE_LIMITED，不重试、不绕过限流。
   */
  async _fetchDabanLadder(p) {
    let queryDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      queryDate = normalizeReportDate(p.date);
      if (!queryDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    const limit = clampInt(p.limit, 1, 500, 100);
    let result;
    try {
      result = await this._bridge({ action: "limit_up_pool", params: { date: queryDate.replace(/-/g, "") } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare dabanLadder（limit_up_pool）bridge 返回格式不符合预期");
    }
    const seen = new Set();
    const rows = [];
    for (const raw of result.rows) {
      if (!raw) continue;
      let code;
      try { code = normalizeCode(String(raw["代码"] || "").trim()); } catch (err) { continue; }
      if (seen.has(code)) continue;
      seen.add(code);
      const stat = String(raw["涨停统计"] || "");
      const m = /^(\d+)\s*\/\s*\d+/.exec(stat.trim());
      const streak = num(raw["连板数"]);
      rows.push({
        date: queryDate,
        streak,
        code,
        name: raw["名称"] === null || raw["名称"] === undefined ? null : String(raw["名称"]).trim(),
        board_name: raw["所属行业"] === null || raw["所属行业"] === undefined ? null : String(raw["所属行业"]).trim(),
        limit_days: m ? Number(m[1]) : null,
        is_repack: null,
      });
    }
    rows.sort((a, b) => {
      const av = a.streak === null ? -Infinity : a.streak;
      const bv = b.streak === null ? -Infinity : b.streak;
      if (bv !== av) return bv - av;
      return a.code.localeCompare(b.code);
    });
    const sliced = rows.slice(0, limit);
    if (!sliced.length) throw new ProviderError("NO_DATA", `东财涨停池在 ${queryDate} 未返回有效行（可能为非交易日、非交易日无涨停或源端无数据）`);
    return {
      source: this.name,
      data: {
        date: queryDate,
        count: sliced.length,
        fields: ["date", "streak", "code", "name", "board_name", "limit_days", "is_repack"],
        units: {},
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；dabanLadder 为项目基于东财涨停池（AKShare stock_zt_pool_em，action limit_up_pool）派生的连板梯队：streak=连板数、board_name=所属行业、limit_days=「涨停统计」首个整数（区间涨停天数）；is_repack（是否反包）源端不提供为 null；口径与 ashareapi 连板梯队可能不同，仅为学术研究数据整理，不构成投资建议",
      },
    };
  }

  /**
   * dabanDaily：打板历史日报（项目派生）：东财涨停池 action `limit_up_pool` + 炸板池 action `broken_board_pool`。
   * limit_up_count / broken_count 为两池去重代码数；break_rate=broken/(limit_up+broken)*100；seal_rate=limit_up/(limit_up+broken)*100；
   * max_streak=涨停池最大连板数；lianban_count=连板数>=2 家数；promotion_rate 需昨日涨停对照/官方口径，源端不直接提供 → null。
   * 不宣称与 ashareapi 打板日报字段口径完全一致；东财冷却约束同前。
   */
  async _fetchDabanDaily(p) {
    let queryDate;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      queryDate = normalizeReportDate(p.date);
      if (!queryDate) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD 或 YYYYMMDD");
    } else {
      queryDate = formatDateUtc(new Date(this._now()));
    }
    const compact = queryDate.replace(/-/g, "");
    const callPool = async (action) => {
      let result;
      try {
        result = await this._bridge({ action, params: { date: compact } });
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
      }
      if (!result || result.ok !== true || !Array.isArray(result.rows)) {
        const error = result && result.error ? result.error : {};
        throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || `AKShare dabanDaily（${action}）bridge 返回格式不符合预期`);
      }
      return result.rows;
    };
    const limitUpRows = await callPool("limit_up_pool");
    const brokenRows = await callPool("broken_board_pool");
    const codes = (rawRows) => {
      const set = new Set();
      for (const raw of rawRows || []) {
        if (!raw) continue;
        try { set.add(normalizeCode(String(raw["代码"] || "").trim())); } catch (err) { /* skip invalid */ }
      }
      return set;
    };
    const limitUpCodes = codes(limitUpRows);
    const brokenCodes = codes(brokenRows);
    const limitUpCount = limitUpCodes.size;
    const brokenCount = brokenCodes.size;
    const total = limitUpCount + brokenCount;
    if (total === 0) throw new ProviderError("NO_DATA", `东财涨停池/炸板池在 ${queryDate} 均无有效行（可能为非交易日或源端无数据）`);
    const round2 = (v) => Math.round(v * 100) / 100;
    let maxStreak = null;
    let lianbanCount = 0;
    const countedCodes = new Set();
    for (const raw of limitUpRows || []) {
      if (!raw) continue;
      let code;
      try { code = normalizeCode(String(raw["代码"] || "").trim()); } catch (err) { continue; }
      if (!limitUpCodes.has(code)) continue;
      if (countedCodes.has(code)) continue;
      countedCodes.add(code);
      const s = num(raw["连板数"]);
      if (s === null) continue;
      if (maxStreak === null || s > maxStreak) maxStreak = s;
      if (s >= 2) lianbanCount += 1;
    }
    const rows = [{
      date: queryDate,
      limit_up_count: limitUpCount,
      broken_count: brokenCount,
      break_rate: round2((brokenCount / total) * 100),
      seal_rate: round2((limitUpCount / total) * 100),
      max_streak: maxStreak,
      lianban_count: lianbanCount,
      promotion_rate: null,
    }];
    return {
      source: this.name,
      data: {
        date: queryDate,
        count: rows.length,
        fields: ["date", "limit_up_count", "broken_count", "break_rate", "seal_rate", "max_streak", "lianban_count", "promotion_rate"],
        units: { break_rate: "%", seal_rate: "%", promotion_rate: "%" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；dabanDaily 为项目基于东财涨停池/炸板池（AKShare stock_zt_pool_em / stock_zt_pool_zbgc_em，action limit_up_pool / broken_board_pool）派生的打板日报：limit_up_count=涨停池去重代码数、broken_count=炸板池去重代码数、break_rate=broken/(limit_up+broken)*100、seal_rate=limit_up/(limit_up+broken)*100、max_streak=最大连板数、lianban_count=连板数≥2 家数；promotion_rate（晋级率）源端未提供口径为 null；与 ashareapi 打板日报口径可能不同，仅为学术研究数据整理，不构成投资建议",
      },
    };
  }

  /**
   * lhbDetail：龙虎榜个股详情（降级实现）：复用东财龙虎榜详情 action `lhb_detail`（stock_lhb_detail_em）
   * 取名称/上榜原因/买入合计/卖出合计/净买入；并对该股票当日调用 `lhb_stock_seats`（stock_lhb_stock_detail_em，买入与卖出前五席位）。
   * 每行一个席位：seat_name/buy/sell 来自席位 action；date/code/name/group_name/reason/buy_total/sell_total/net_buy 来自详情。
   * 同一股票多条上榜原因时仅取首条；席位按营业部名称去重（同一营业部同时出现在买入与卖出前五时只保留首次出现行）。
   * 属东财作用域：受冷却约束，冷却期返回 AKSHARE_RATE_LIMITED，不重试、不绕过限流。
   */
  async _fetchLhbDetail(p) {
    const code = normalizeCode(p.code || "sh600519");
    const dateStr = normalizeReportDate(p.date || formatDateUtc(new Date(this._now())));
    if (!dateStr) throw new ProviderError("INVALID_PARAM", "lhbDetail date 须为 YYYY-MM-DD 或 YYYYMMDD");
    const compact = dateStr.replace(/-/g, "");
    const limit = clampInt(p.limit, 1, 100, 50);
    let detail;
    try {
      detail = await this._bridge({ action: "lhb_detail", params: { start_date: compact, end_date: compact } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!detail || detail.ok !== true || !Array.isArray(detail.rows)) {
      const error = detail && detail.error ? detail.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhbDetail（lhb_detail）bridge 返回格式不符合预期");
    }
    let hit = null;
    for (const row of detail.rows) {
      if (!row) continue;
      let rowCode;
      try { rowCode = normalizeCode(String(row["代码"] || "").trim()); } catch (err) { continue; }
      if (rowCode === code && String(row["上榜日"] || "").slice(0, 10) === dateStr) { hit = row; break; }
    }
    if (!hit) throw new ProviderError("NO_DATA", `东财龙虎榜详情在 ${dateStr} 未找到 ${code}（该股票当日未上榜或源端无数据）`);
    const name = hit["名称"] === null || hit["名称"] === undefined ? null : String(hit["名称"]).trim();
    const reason = hit["上榜原因"] === null || hit["上榜原因"] === undefined ? null : String(hit["上榜原因"]).trim() || null;
    const buyTotal = num(hit["龙虎榜买入额"]);
    const sellTotal = num(hit["龙虎榜卖出额"]);
    const netBuy = num(hit["龙虎榜净买额"]);
    const seen = new Set();
    const seatRows = [];
    for (const side of ["买入", "卖出"]) {
      let result;
      try {
        result = await this._bridge({ action: "lhb_stock_seats", params: { symbol: code.slice(2), date: compact, flag: side } });
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
      }
      if (!result || result.ok !== true || !Array.isArray(result.rows)) {
        const error = result && result.error ? result.error : {};
        throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare lhbDetail（lhb_stock_seats）bridge 返回格式不符合预期");
      }
      for (const row of result.rows) {
        if (!row) continue;
        const seatName = String(row["交易营业部名称"] || "").trim();
        if (!seatName || seen.has(seatName)) continue;
        seen.add(seatName);
        const typeText = row["类型"] === null || row["类型"] === undefined ? "" : String(row["类型"]).trim();
        seatRows.push({
          date: dateStr,
          code,
          name,
          group_name: typeText || reason,
          reason: typeText || reason,
          buy_total: buyTotal,
          sell_total: sellTotal,
          net_buy: netBuy,
          seat_name: seatName,
          buy: num(row["买入金额"]),
          sell: num(row["卖出金额"]),
        });
      }
    }
    if (!seatRows.length) throw new ProviderError("NO_DATA", `东财龙虎榜席位在 ${dateStr} ${code} 未返回有效席位行`);
    const rows = seatRows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["date", "code", "name", "group_name", "reason", "buy_total", "sell_total", "net_buy", "seat_name", "buy", "sell"],
        units: { buy_total: "元", sell_total: "元", net_buy: "元", buy: "元", sell: "元" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；lhbDetail 为降级实现：上榜信息/买入合计/卖出合计/净买入来自东财龙虎榜详情（AKShare stock_lhb_detail_em，action lhb_detail，与 lhb/lhbList 同源），席位来自东财个股龙虎榜席位（AKShare stock_lhb_stock_detail_em，action lhb_stock_seats，买入/卖出前五）；group_name 与 reason 取源「类型/上榜原因」文案；同一股票多条上榜原因时仅取首条；席位按营业部名称去重（同一营业部同时出现在买入与卖出前五时只保留首次出现行）；与 ashareapi /v1/lhb-detail 的分榜单/昨日排名等字段不等价",
      },
    };
  }

  /**
   * bigOrderFlowFull：全天大单逐笔（项目派生）：基于腾讯历史分时成交（AKShare stock_zh_a_tick_tx，action tick_tx）。
   * 源返回当日（或最近交易日）开市至抓取时刻的逐笔成交：成交时间(HH:MM:SS)、成交价格、成交量(手)、成交金额(元)、性质(买盘/卖盘)。
   * 按成交金额 ≥ threshold（默认 1000000 元）过滤为大单；volume=成交量(手)×100 股；side=源性质；time 前缀抓取时刻北京日期；
   * 按契约主键 code|time|price|volume 去重；时间升序；超过 limit（1–5000 默认 2000）时保留最新 limit 条。
   * 注意：不是交易所逐笔委托/逐笔成交，也不是主动/被动四方向口径；盘中抓取为当日截至抓取时刻的部分数据；不重试不绕过限流。
   */
  async _fetchBigOrderFlowFull(p) {
    const code = normalizeCode(p.code || "sh600519");
    const threshold = Number.isFinite(Number(p.threshold)) && Number(p.threshold) >= 0 ? Number(p.threshold) : 1000000;
    const limit = clampInt(p.limit, 1, 5000, 2000);
    let result;
    try {
      result = await this._bridge({ action: "tick_tx", params: { symbol: code } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare tick_tx bridge 返回格式不符合预期");
    }
    const dateStr = new Date(this._now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const seen = new Set();
    const all = [];
    for (const raw of result.rows) {
      if (!raw) continue;
      const clock = String(raw["成交时间"] || "").trim();
      if (!/^\d{2}:\d{2}:\d{2}$/.test(clock)) continue;
      const price = num(raw["成交价格"]);
      const lots = num(raw["成交量"]);
      const amount = num(raw["成交金额"]);
      if (price === null || lots === null || amount === null) continue;
      if (amount < threshold) continue;
      const volume = Math.round(lots * 100 * 100) / 100;
      const time = `${dateStr} ${clock}`;
      const key = `${code}|${time}|${price}|${volume}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const side = raw["性质"] === null || raw["性质"] === undefined ? null : String(raw["性质"]).trim() || null;
      all.push({ code, time, price, volume, amount, side });
    }
    all.sort((a, b) => a.time.localeCompare(b.time));
    if (!all.length) {
      throw new ProviderError("NO_DATA", `腾讯分时成交未返回达到阈值 ${threshold} 元的 ${code} 大单（可能为非交易时段、金额阈值过高或源端无数据）`);
    }
    const rows = all.slice(-limit);
    return {
      source: this.name,
      data: {
        code,
        threshold,
        total_matched: all.length,
        truncated: all.length > rows.length,
        count: rows.length,
        fields: ["code", "time", "price", "volume", "amount", "side"],
        units: { price: "元", volume: "股", amount: "元" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；bigOrderFlowFull 为项目基于腾讯历史分时成交（AKShare stock_zh_a_tick_tx，action tick_tx）派生的大单逐笔：按成交金额≥threshold（默认 1000000 元）过滤，volume=成交量(手)×100 股，side=源「性质」（买盘/卖盘/中性盘，非主动/被动四方向），time 前缀抓取时刻北京日期；源返回当日（或最近交易日）开市至抓取时刻的数据，盘中为部分日；按 code|time|price|volume 去重；不是交易所逐笔委托或官方 L2 数据，不构成投资建议",
      },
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
    const concept = p.board_type === "concept";
    const limit = clampInt(p.limit, 1, concept ? 2000 : 200, 20);
    let result;
    try {
      result = await this._bridge({ action: "sector_summary", params: concept ? { board_type: "concept" } : {} });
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
        board_type: p.board_type || "industry",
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

  async _fetchSectorFundFlow(p) {
    const period = String(p.period || "即时").trim();
    if (!["即时", "3日排行", "5日排行", "10日排行", "20日排行"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 须为 即时/3日排行/5日排行/10日排行/20日排行");
    }
    const limit = clampInt(p.limit, 1, 200, 90);
    let result;
    try {
      result = await this._bridge({ action: "sector_fund_flow", params: { symbol: period } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare sector_fund_flow bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim() || null);
    const pctOrNull = (value) => {
      if (value === null || value === undefined) return null;
      const s = String(value).trim().replace(/%$/, "");
      return s ? num(s) : null;
    };
    const yiToYuan = (value) => {
      const n = num(value);
      return n === null ? null : Math.round(n * 1e8 * 100) / 100;
    };
    const rows = [];
    for (const row of result.rows) {
      if (!row) continue;
      const name = textOrNull(row["行业"]);
      if (!name) continue;
      rows.push({
        period,
        name,
        industry_index: num(row["行业指数"]),
        change_pct: pctOrNull(row["行业-涨跌幅"] !== undefined ? row["行业-涨跌幅"] : row["阶段涨跌幅"]),
        inflow: yiToYuan(row["流入资金"]),
        outflow: yiToYuan(row["流出资金"]),
        net_inflow: yiToYuan(row["净额"]),
        company_count: num(row["公司家数"]),
        leader: textOrNull(row["领涨股"]),
        leader_pct: pctOrNull(row["领涨股-涨跌幅"]),
        leader_price: num(row["当前价"]),
      });
    }
    rows.sort((a, b) => {
      const av = a.change_pct === null ? -Infinity : a.change_pct;
      const bv = b.change_pct === null ? -Infinity : b.change_pct;
      if (bv !== av) return bv - av;
      return String(a.name).localeCompare(String(b.name));
    });
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        period,
        count: sliced.length,
        fields: SECTOR_FUND_FLOW_FIELDS.slice(),
        units: { change_pct: "%", inflow: "元", outflow: "元", net_inflow: "元", company_count: "家", leader_pct: "%", leader_price: "元" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER + "；同花顺行业资金流排行，行业归类与资金口径可能与 ashareapi 不同，需按名称关联并核对" },
    };
  }

  async _bigDealSnapshot() {
    let result;
    try {
      result = await this._bridge({ action: "big_deal_ths", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare big_deal_ths bridge 返回格式不符合预期");
    }
    return result.rows;
  }

  /**
   * bigOrderFlow：同花顺「大单追踪」逐笔大单成交明细（最新的全市场约 5000 笔快照，按代码过滤）。
   * 注意：不是交易所 L2 逐笔委托/逐笔成交，也不是 ashareapi 四方向口径；来源为同花顺公开页面的大单分档。
   */
  async _fetchBigOrderFlow(p) {
    const codeFilter = p.code === undefined || p.code === null || p.code === "" ? null : normalizeCode(p.code);
    const limit = clampInt(p.limit, 1, 5000, 200);
    const rows = parseThsBigDealRows(await this._bigDealSnapshot()).filter((row) => !codeFilter || row.code === codeFilter);
    const sliced = rows.slice(-limit);
    if (!sliced.length) {
      throw new ProviderError("NO_DATA", `同花顺大单追踪最新快照中未找到 ${codeFilter || "任何代码"} 的大单记录（仅覆盖最新约 5000 笔全市场大单，可能为非交易时段或该股近期无大单）`);
    }
    return {
      source: this.name,
      data: {
        code: codeFilter || "all",
        count: sliced.length,
        fields: BIG_ORDER_FLOW_FIELDS.slice(),
        units: { price: "元", volume: "股", amount: "元" },
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；同花顺大单追踪（AKShare stock_fund_flow_big_deal_ths）最新约 5000 笔全市场大单快照按代码过滤，成交额由万元换算为元、按契约主键去重；大单分档与买卖方向为同花顺口径（买盘/卖盘），不是交易所逐笔委托或官方 L2 数据，不可与 ashareapi 四方向逐笔大单直接等同",
      },
    };
  }

  /**
   * bigOrder：由同花顺大单追踪最新快照按分钟聚合的派生分钟净额（buy=买盘大单成交额合计，sell=卖盘合计，net=buy-sell）。
   * 注意：只覆盖该快照（约最新 5000 笔全市场大单）内的时间窗口，不是全天全量分钟序列。
   */
  async _fetchBigOrder(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 240, 240);
    const rows = parseThsBigDealRows(await this._bigDealSnapshot()).filter((row) => row.code === code);
    const buckets = new Map();
    for (const row of rows) {
      const minute = row.time.slice(0, 16);
      let b = buckets.get(minute);
      if (!b) { b = { code, time: minute, buy: 0, sell: 0 }; buckets.set(minute, b); }
      if (row.side === "买盘") b.buy += row.amount;
      else if (row.side === "卖盘") b.sell += row.amount;
    }
    const out = Array.from(buckets.values())
      .map((b) => ({ code: b.code, time: b.time, net: Math.round((b.buy - b.sell) * 100) / 100, buy: Math.round(b.buy * 100) / 100, sell: Math.round(b.sell * 100) / 100 }))
      .filter((row) => row.buy !== 0 || row.sell !== 0)
      .sort((a, b) => a.time.localeCompare(b.time))
      .slice(-limit);
    if (!out.length) {
      throw new ProviderError("NO_DATA", `同花顺大单追踪最新快照中未找到 ${code} 的大单记录（仅覆盖最新约 5000 笔全市场大单，可能为非交易时段或该股近期无大单）`);
    }
    return {
      source: this.name,
      data: {
        code,
        count: out.length,
        fields: BIG_ORDER_FIELDS.slice(),
        units: { net: "元", buy: "元", sell: "元" },
        rows: out,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；bigOrder 为项目基于同花顺大单追踪最新约 5000 笔全市场快照按分钟聚合的派生值（buy=该分钟买盘大单成交额合计，sell=卖盘合计，net=buy-sell，单位元），仅覆盖快照窗口、不是全天全量分钟序列，非交易所或 ashareapi 官方 L2 数据",
      },
    };
  }

  /**
   * bigOrderRank：同花顺「个股资金流」即时全市场快照（约 5200 只沪深京个股），项目按净额重排并生成 rank。
   * 口径说明：同花顺个股资金流 = 流入资金/流出资金/净额（同花顺自身口径），不是东财 f62 主力净额口径；
   * date 为抓取时刻的北京时间日期（源不返回交易日）。仅为学术研究数据整理，不构成投资建议。
   */
  async _fetchBigOrderRank(p) {
    const sort = String(p.sort || "net_in").trim();
    if (!["net_in", "net_out"].includes(sort)) {
      throw new ProviderError("INVALID_PARAM", "bigOrderRank 的 sort 仅支持 net_in（净额降序，默认）或 net_out（净额升序）");
    }
    const limit = clampInt(p.limit, 1, 6000, 100);
    let result;
    try {
      result = await this._bridge({ action: "fund_flow_individual_ths", params: { symbol: "即时" } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare fund_flow_individual_ths bridge 返回格式不符合预期");
    }
    const byCode = new Map();
    for (const raw of result.rows) {
      if (!raw) continue;
      const rawCode = String(raw["股票代码"] === null || raw["股票代码"] === undefined ? "" : raw["股票代码"]).trim().replace(/\.0+$/, "");
      if (!/^\d{1,6}$/.test(rawCode)) continue;
      let code;
      try { code = normalizeCode(rawCode.padStart(6, "0")); } catch (err) { continue; }
      if (byCode.has(code)) continue;
      const buy = parseCnAmount(raw["流入资金"]);
      const sell = parseCnAmount(raw["流出资金"]);
      const net = parseCnAmount(raw["净额"]);
      if (net === null || (buy === null && sell === null)) continue;
      const name = String(raw["股票简称"] || "").trim() || null;
      byCode.set(code, { code, name, net, buy, sell });
    }
    const all = Array.from(byCode.values());
    if (!all.length) throw new ProviderError("NO_DATA", "同花顺个股资金流即时排行未返回有效行（可能为非交易时段或源页面结构变化）");
    all.sort((a, b) => {
      const diff = sort === "net_in" ? b.net - a.net : a.net - b.net;
      return diff !== 0 ? diff : a.code.localeCompare(b.code);
    });
    const date = new Date(this._now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const rows = all.slice(0, limit).map((row, i) => ({
      date,
      rank: i + 1,
      code: row.code,
      name: row.name,
      net: row.net,
      buy: row.buy,
      sell: row.sell,
    }));
    return {
      source: this.name,
      data: {
        date,
        sort,
        universe: all.length,
        count: rows.length,
        fields: BIG_ORDER_RANK_FIELDS.slice(),
        units: { net: "元", buy: "元", sell: "元" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；bigOrderRank 为同花顺个股资金流即时全市场快照（AKShare stock_fund_flow_individual_ths，约 5200 只沪深京个股）经项目按「净额」重排并生成 rank 的派生排行：buy=流入资金、sell=流出资金、net=净额（元，同花顺口径，非东财/ashareapi 主力净额口径，不可直接横比）；源端金额字符串仅保留亿/万 2 位小数，buy−sell 与 net 可能存在舍入差；date 为抓取时刻的北京时间日期（源不返回交易日）",
      },
    };
  }

  /**
   * bigOrderHistory：逐日「大单净额」历史（降级实现：仅 net 有值）。
   * 复用已有 fundFlow 能力的东财 action `fund_flow_individual`（AKShare stock_fund_flow_individual_hist_em）：
   *   net = 源列「大单净流入-净额」（元，正=净流入负=净流出）；buy/sell 源端不提供 → null；
   * 源返回按日期倒序（最新在前），limit 取最近 N 个交易日（1–100，默认 100）。
   * 该 action 属东财作用域：受 AKShare 桥接的东财串行/冷却约束，不重试、不绕过限流。
   */
  async _fetchBigOrderHistory(p) {
    const code = normalizeCode(p.code || "sh600519");
    const market = code.slice(0, 2);
    const symbol = code.slice(2);
    const limit = clampInt(p.limit, 1, 100, 100);
    let result;
    try {
      result = await this._bridge({ action: "fund_flow_individual", params: { symbol, market } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare bigOrderHistory（fund_flow_individual）bridge 返回格式不符合预期");
    }
    const byDate = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      const date = String(row["日期"] || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || byDate.has(date)) continue;
      const net = num(row["大单净流入-净额"]);
      if (net === null) continue;
      byDate.set(date, { code, date, net, buy: null, sell: null });
    }
    const rows = Array.from(byDate.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit);
    if (!rows.length) {
      throw new ProviderError("NO_DATA", `未找到 ${code} 的逐日大单净额记录（源端可能未返回「大单净流入-净额」列或该股无历史资金流数据）`);
    }
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: BIG_ORDER_HISTORY_FIELDS.slice(),
        units: { net: "元" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER + "；bigOrderHistory 为降级实现：复用东财历史个股资金流（AKShare stock_fund_flow_individual_hist_em，action fund_flow_individual），仅 net=「大单净流入-净额」（元，逐日，最新在前，最多 100 个交易日），buy/sell 源端不提供为 null；大单口径与 ashareapi L2 历史大单净额可能不同，不可直接横比",
      },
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
        payment_date: null,
        shares_arrival_date: null,
        progress: progress === null || progress === undefined ? null : String(progress),
        latest_notice_date: dateOrNull(row["最新公告日期"]),
      });
    }
    const nowMs = this._now ? this._now() : Date.now();
    const today = new Date(nowMs).toISOString().slice(0, 10);
    const cutoff = new Date(nowMs - 365 * 86400000).toISOString().slice(0, 10);
    const ttmRows = rows.filter((r) => r.ex_dividend_date && r.ex_dividend_date >= cutoff && r.ex_dividend_date <= today && typeof r.total_cash_dividend === "number" && Number.isFinite(r.total_cash_dividend));
    const dividendTtm = ttmRows.length ? Math.round(ttmRows.reduce((s, r) => s + r.total_cash_dividend, 0) * 100) / 100 : null;
    for (const row of rows) row.dividend_ttm = dividendTtm;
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
    const market = p.scope === "market";
    const start = normalizeReportDate(p.start_date), end = normalizeReportDate(p.end_date);
    if (market && (!start || !end || start > end || parseDateOnly(end) - parseDateOnly(start) > 6 * DAY_MS))
      throw new ProviderError("INVALID_PARAM", "全市场大宗交易每段最多 7 个自然日");
    const code = market ? null : normalizeCode(p.code || "sh600519");
    const symbol = code?.replace(/^(sh|sz|bj)/, "");
    const limit = market ? 5000 : clampInt(p.limit, 1, 500, 20);
    let result;
    try {
      result = await this._bridge({ action: "block_trade_detail", params: market ? {
        scope: "market", start_date: start.replace(/-/g, ""), end_date: end.replace(/-/g, "")
      } : { symbol } });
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
      if (market && (!rowCode || date < start || date > end)) continue;
      const rawPremium = num(row["折溢率"]);
      rows.push({
        date,
        code: rowCode,
        name: textOrNull(row["证券简称"]),
        change_pct: num(row["涨跌幅"]),
        close_price: num(row["收盘价"]),
        trade_price: num(row["成交价"]),
        premium_discount: rawPremium === null ? null : (market ? rawPremium * 100 : round6(rawPremium * 100)),
        volume: num(row["成交量"]),
        amount: num(row["成交额"]),
        amount_float_ratio: num(row["成交额/流通市值"]),
        buyer: textOrNull(row["买方营业部"]),
        seller: textOrNull(row["卖方营业部"]),
      });
    }
    if (market) rows.sort((a,b) => b.date.localeCompare(a.date));
    else rows.sort((a, b) => {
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
    const sliced = market ? rows : unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        ...(market ? { date_range: { start, end }, truncated: result.rows.length >= limit || rows.length !== result.rows.length } : {}),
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
    const market = p.scope === "market";
    const start = normalizeReportDate(p.start_date), end = normalizeReportDate(p.end_date);
    if (market && (!start || !end || start > end || parseDateOnly(end) - parseDateOnly(start) > 180 * DAY_MS))
      throw new ProviderError("INVALID_PARAM", "全市场解禁日期跨度不得超过 180 天");
    const code = market ? null : normalizeCode(p.code || "sh600000");
    const symbol = code?.replace(/^(sh|sz|bj)/, "");
    const limit = clampInt(p.limit, 1, 100, 20);
    let result;
    try {
      result = await this._bridge({ action: "restricted_release_queue", params: market ? {
        scope: "market", start_date: start.replace(/-/g, ""), end_date: end.replace(/-/g, "")
      } : { symbol } });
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
      if (market && (date < start || date > end || !/^\d{6}$/.test(row["股票代码"]))) continue;
      const totalRatio = num(row["占总市值比例"]);
      const floatRatio = num(row[market ? "占解禁前流通市值比例" : "占流通市值比例"]);
      rows.push({
        date,
        code: market ? normalizeCode(row["股票代码"]) : code,
        shareholder_count: num(row["解禁股东数"]),
        release_shares: num(row["解禁数量"]),
        actual_release_shares: num(row["实际解禁数量"]),
        unreleased_shares: num(row["未解禁数量"]),
        actual_release_market_value: num(row[market ? "实际解禁市值" : "实际解禁数量市值"]),
        total_market_cap_ratio: totalRatio === null ? null : round6(totalRatio * 100),
        float_market_cap_ratio: floatRatio === null ? null : (market ? floatRatio * 100 : round6(floatRatio * 100)),
        pre_release_close: num(row["解禁前一交易日收盘价"]),
        share_type: textOrNull(row["限售股类型"]),
        change_20d_before: num(row["解禁前20日涨跌幅"]),
        change_20d_after: num(row["解禁后20日涨跌幅"]),
      });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    let sliced = rows;
    if (!market) {
      const seen = new Set();
      sliced = rows.filter(row => {
        if (seen.has(row.date)) return false;
        seen.add(row.date);
        return true;
      }).slice(0, limit);
    }
    return {
      source: this.name,
      data: {
        code,
        ...(market ? { date_range: { start, end }, truncated: rows.length !== result.rows.length } : {}),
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
        listing_status: null, delisted_date: null,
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
    const limit = clampInt(p.limit, 1, 6000, 50);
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
        turnover_rate: null, pe_ttm: null, total_market_cap: null, main_net: null, main_pct: null, super_large_net: null, flow_source: null,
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
    const supplements = {};
    if (p.enrich === "dsh" && sliced.length) {
      // 仅对主动申请的全市场补充查询取数，一次一批，绝不按个股扇出。
      const lookup = async (action, key) => {
        const index = new Map();
        try {
          const response = await this._bridge({ action, params: {} });
          if (!response?.ok || !Array.isArray(response.rows)) throw new ProviderError("NO_DATA", action);
          for (const raw of response.rows) {
            try { index.set(normalizeCode(raw[key]), raw); } catch { /* 非 A 股 */ }
          }
          supplements[action] = { count: index.size };
        } catch (err) { supplements[action] = { error: err.code || "UPSTREAM_FAILED" }; }
        return index;
      };
      const tx = await lookup("a_share_spot_tx", "code");
      const em = new Map();
      // 东财批量接口实测 3 批×600（1300 代码）稳定；超过 1800 代码（接近全市场）时分批过多会触发限流，
      // 此时不强行扇出，保留腾讯主力口径并让超大单为 null，避免反复冷却。
      if (sliced.length <= 1800) {
        try {
          // 东财 push2 批量资金流：一次性按已选代码取 f62/f184/f66，替代逐页全市场排名（后者易触发限流）。
          const response = await this._bridge({ action: "fund_flow_batch", params: { codes: sliced.map((row) => row.code) } });
          if (!response || response.ok !== true || !Array.isArray(response.rows)) throw new ProviderError("FUND_FLOW_BATCH_FAILED", "fund_flow_batch 返回格式不符合预期");
          const fullBy6 = new Map(sliced.map((row) => [row.code.slice(2), row.code]));
          for (const raw of response.rows) {
            if (!raw) continue;
            const full = fullBy6.get(String(raw.code6 || ""));
            if (!full) continue;
            em.set(full, { main_net: num(raw.main_net), main_pct: num(raw.main_pct), super_large_net: num(raw.super_large_net) });
          }
          supplements.fund_flow_batch = { count: em.size, rows: response.rows.length };
        } catch (err) {
          supplements.fund_flow_batch = { error: err.code || "UPSTREAM_FAILED" };
        }
      } else {
        supplements.fund_flow_batch = { error: "BATCH_SIZE_LIMIT", max_codes: 1800 };
      }
      for (const row of sliced) {
        const q = tx.get(row.code);
        const f = em.get(row.code);
        if (q) {
          row.turnover_rate = num(q.hsl);
          row.pe_ttm = num(q.pe_ttm);
          row.total_market_cap = num(q.zsz);
          row.float_market_cap = num(q.ltsz);
          row.volume_ratio = num(q.lb);
        }
        // 金额、占比、超大单必须同源。腾讯排名的净流入与成交额均以万元计。
        if (f && f.main_net !== null) {
          row.main_net = f.main_net;
          row.main_pct = f.main_pct;
          row.super_large_net = f.super_large_net;
          row.flow_source = "eastmoney";
        } else if (q && num(q.zljlr) !== null && num(q.turnover) > 0) {
          row.main_net = Math.round(num(q.zljlr) * 10000);
          row.main_pct = round6(100 * num(q.zljlr) / num(q.turnover));
          row.flow_source = "tencent";
        }
      }
    }
    return {
      source: this.name,
      data: {
        count: sliced.length,
        supplements,
        fields: A_SHARE_SPOT_FIELDS.slice(),
        units: {
          price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
          prev_close: "元", open: "元", high: "元", low: "元",
          volume: "股", amount: "元",
          amplitude: "%", avg_price: "元/股", turnover_rate: "%", pe_ttm: "倍",
          total_market_cap: "亿元", float_market_cap: "亿元", main_net: "元", main_pct: "%", super_large_net: "元",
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
    const limit = clampInt(p.limit, 1, 6000, 50);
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
        truncated: unique.length > limit,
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

  async _fetchInstitutionalResearchObjects(p) {
    const rawDate = String(p.date || "20261201").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD 起始日期");
    const limit = clampInt(p.limit, 1, 20000, 50);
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
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim() || null);
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const groups = new Map();
    for (const row of result.rows) {
      if (!row) continue;
      let code;
      try {
        code = normalizeCode(row["代码"]);
      } catch (err) {
        continue;
      }
      if (!code || !row["名称"]) continue;
      const researchDate = dateOrNull(row["调研日期"]);
      const announcementDate = dateOrNull(row["公告日期"]);
      if (!researchDate || !announcementDate) continue;
      const key = `${code}|${researchDate}|${announcementDate}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          code, name: textOrNull(row["名称"]), research_date: researchDate, announcement_date: announcementDate,
          institutions: new Set(), types: new Set(), modes: new Set(), places: new Set(),
        };
        groups.set(key, group);
      }
      for (const [column, set] of [["调研机构", group.institutions], ["机构类型", group.types], ["接待方式", group.modes], ["接待地点", group.places]]) {
        const value = textOrNull(row[column]);
        if (value) set.add(value);
      }
    }
    const rows = Array.from(groups.values()).map((group) => ({
      code: group.code,
      name: group.name,
      reception_object: group.institutions.size ? Array.from(group.institutions).join("、") : null,
      institution_count: group.institutions.size,
      institution_types: group.types.size ? Array.from(group.types).join("、") : null,
      reception_mode: group.modes.size ? Array.from(group.modes).join("、") : null,
      reception_place: group.places.size ? Array.from(group.places).join("；") : null,
      research_date: group.research_date,
      announcement_date: group.announcement_date,
    }));
    rows.sort((a, b) => {
      const byAnnouncement = String(b.announcement_date || "").localeCompare(String(a.announcement_date || ""));
      if (byAnnouncement !== 0) return byAnnouncement;
      const byResearch = String(b.research_date || "").localeCompare(String(a.research_date || ""));
      if (byResearch !== 0) return byResearch;
      return String(a.code).localeCompare(String(b.code));
    });
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        raw_count: result.rows.length,
        fields: INSTITUTIONAL_RESEARCH_OBJECTS_FIELDS.slice(),
        units: { institution_count: "家" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMarginTrading(p) {
    const rawDate = String(p.date || "20261215").replace(/-/g, "");
    if (!/^\d{8}$/.test(rawDate)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYYMMDD 或 YYYY-MM-DD 交易日");
    const rawMarket = String(p.market || "sh").toLowerCase();
    if (!["sh", "sz", "all"].includes(rawMarket)) throw new ProviderError("INVALID_PARAM", "market 只支持 sh/sz/all");
    const limit = clampInt(p.limit, 1, rawMarket === "all" ? 8000 : 3000, 50);
    const markets = rawMarket === "all" ? ["sh", "sz"] : [rawMarket];
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim());
    const dateOrNull = (value) => {
      const raw = textOrNull(value);
      return raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
    };
    const rows = [];
    for (const market of markets) {
      let result;
      try {
        result = await this._bridge({
          action: "margin_trading",
          params: { date: rawDate, market },
        });
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
      }
      if (!result || result.ok !== true || !Array.isArray(result.rows)) {
        const error = result && result.error ? result.error : {};
        throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare margin_trading bridge 返回格式不符合预期");
      }
      for (const row of result.rows) {
        if (!row) continue;
        const isSz = market === "sz";
        let code;
        try {
          code = normalizeCode(isSz ? row["证券代码"] : row["标的证券代码"]);
        } catch (err) {
          continue;
        }
        const rawName = isSz ? row["证券简称"] : row["标的证券简称"];
        if (!code || !rawName) continue;
        const szDate = rawDate.slice(0, 4) + "-" + rawDate.slice(4, 6) + "-" + rawDate.slice(6);
        rows.push({
          trade_date: dateOrNull(isSz ? (row["信用交易日期"] || szDate) : row["信用交易日期"]),
          code,
          name: textOrNull(rawName),
          financing_balance: num(row["融资余额"]),
          financing_buy: num(row["融资买入额"]),
          financing_repay: isSz ? null : num(row["融资偿还额"]),
          securities_lending_balance: num(row["融券余量"]),
          securities_lending_sell: num(row["融券卖出量"]),
          securities_lending_repay: isSz ? null : num(row["融券偿还量"]),
        });
      }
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
      const buyAmount = num(row["买入成交额"]), sellAmount = num(row["卖出成交额"]);
      const mapped = {
        trade_date: date,
        net_buy: num(row["当日成交净买额"]),
        buy_amount: buyAmount,
        sell_amount: sellAmount,
        deal_amount: buyAmount === null || sellAmount === null ? null : round6(buyAmount + sellAmount),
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
      if (mapped.net_buy === null && mapped.deal_amount === null) continue;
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
          net_buy: "亿元", buy_amount: "亿元", sell_amount: "亿元", deal_amount: "亿元",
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
      const buyAmount = num(row["买入成交额"]), sellAmount = num(row["卖出成交额"]);
      const mapped = {
        trade_date: date,
        net_buy: num(row["当日成交净买额"]),
        buy_amount: buyAmount,
        sell_amount: sellAmount,
        deal_amount: buyAmount === null || sellAmount === null ? null : round6(buyAmount + sellAmount),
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
      if (mapped.net_buy === null && mapped.deal_amount === null) continue;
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

  async _fetchInstitutionRatingSummary(p) {
    const limit = clampInt(p.limit, 1, 5000, 50);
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
      result = await this._bridge({ action: "rating_summary", params: {} });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("AKSHARE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "AKSHARE_BRIDGE_ERROR", error.message || "AKShare rating_summary bridge 返回格式不符合预期");
    }
    const textOrNull = (value) => (value === null || value === undefined ? null : String(value).trim() || null);
    const firstNum = (value) => {
      if (value === null || value === undefined || value === "") return null;
      if (typeof value === "number") return Number.isFinite(value) ? value : null;
      const raw = String(value).trim();
      if (!raw || raw === "--" || raw === "-" || raw === "暂无") return null;
      const m = /-?\d[\d,]*(?:\.\d+)?/.exec(raw);
      return m ? num(m[0].replace(/,/g, "")) : null;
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
      if (!code || !row["股票名称"]) continue;
      if (codeFilter && code !== codeFilter) continue;
      const ratingKey = Object.keys(row).find((k) => k.indexOf("综合评级") === 0);
      const counts = ["买入家数", "增持家数", "中性家数", "减持家数", "卖出家数"].map((k) => num(row[k]));
      const known = counts.filter((v) => v !== null);
      rows.push({
        code,
        name: textOrNull(row["股票名称"]),
        rating: textOrNull(ratingKey ? row[ratingKey] : null),
        industry: textOrNull(row["行业"]),
        rating_buy_cnt: counts[0],
        rating_inc_cnt: counts[1],
        rating_hold_cnt: counts[2],
        rating_dec_cnt: counts[3],
        rating_sell_cnt: counts[4],
        rating_cnt: known.length ? known.reduce((a, b) => a + b, 0) : null,
        forecast_institution_count: num(row["评级机构数"]),
        avg_target_price: num(row["平均目标价"]),
        max_target_price: firstNum(row["最高目标价"]),
        min_target_price: firstNum(row["最低目标价"]),
        avg_target_upside: firstNum(row["平均目标涨幅"]),
      });
    }
    rows.sort((a, b) => (b.rating_cnt || 0) - (a.rating_cnt || 0) || String(a.code).localeCompare(String(b.code)));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: INSTITUTION_RATING_SUMMARY_FIELDS.slice(),
        units: { rating_buy_cnt: "家", rating_inc_cnt: "家", rating_hold_cnt: "家", rating_dec_cnt: "家", rating_sell_cnt: "家", rating_cnt: "家", forecast_institution_count: "家", avg_target_price: "元", max_target_price: "元", min_target_price: "元", avg_target_upside: "%" },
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
      if (p.board_type === "concept") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", "新浪行业列表不能替代概念板块");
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
        dividend_ttm: null,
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
        payment_date: dateOrNull(row["派息日"]),
        shares_arrival_date: dateOrNull(row["股份到账日"]),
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

/**
 * AKShare 新浪历史行情通道（备用 provider）：与 AKShareProvider 同属 AKShare 学术许可范围
 * （authorizationRef=licenses/akshare/LICENSE.md），实现 quote/kline 及本地派生 technical，用于主源失败自动切换，quote/kline 另用于交叉校验。
 * 数据来自 AKShare stock_zh_a_hist_sina（新浪财经历史行情；日线，周/月线由日线本地按自然周/月聚合）。
 */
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
    return ["quote", "kline", "technical"];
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
    if (capability === "technical") return deriveTechnical(this, params || {}, "新浪");
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `AKShare 新浪通道仅支持 quote/kline/technical，不支持能力：${capability}`);
  }

  async _fetchQuote(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 260, 5);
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
        adj: "none",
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
    const count = clampInt(p.count, 1, 1000, 5);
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
