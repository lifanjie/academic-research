#!/usr/bin/env python
"""AKShare -> JSON bridge for the academic-research project.

Only whitelisted read-only AKShare calls are exposed. Input is JSON on stdin and
output is a single JSON object on stdout. No API keys are handled here.
"""

import contextlib
import json
import re
import sys

import akshare_egress

HIST_ACTION = "hist_tx"
HIST_SINA_ACTION = "hist_sina"
FINANCE_ACTION = "financial_abstract"
FINANCE_ANALYSIS_EM_ACTION = "financial_analysis_em"
FUNDFLOW_ACTION = "fund_flow_individual"
FUND_FLOW_MINUTE_ACTION = "fund_flow_minute"
FUND_FLOW_BATCH_ACTION = "fund_flow_batch"
LHB_ACTION = "lhb_detail"
LHB_SINA_ACTION = "lhb_detail_sina"
MACRO_ACTION = "macro_basic"
NEWS_ACTION = "global_news"
NEWS_THS_ACTION = "global_news_ths"
SECTOR_ACTION = "sector_summary"
SECTOR_SINA_ACTION = "sector_spot_sina"
SECTOR_FUND_FLOW_ACTION = "sector_fund_flow"
BIG_DEAL_THS_ACTION = "big_deal_ths"
FUND_FLOW_INDIVIDUAL_THS_ACTION = "fund_flow_individual_ths"
TICK_TX_ACTION = "tick_tx"
FUND_INFO_THS_ACTION = "fund_info_ths"
ETF_HOLDINGS_TX_ACTION = "etf_holdings_tx"
INDEX_KLINE_SINA_ACTION = "index_kline_sina"
ETF_NAV_HISTORY_ACTION = "etf_nav_history"
HOT_ACTION = "hot_rank"
TRADE_CALENDAR_ACTION = "trade_calendar"
SHAREHOLDER_COUNT_ACTION = "shareholder_count"
SHAREHOLDER_COUNT_CNINFO_ACTION = "shareholder_count_cninfo"
TOP_SHAREHOLDERS_ACTION = "top_shareholders"
DIVIDEND_DETAIL_ACTION = "dividend_detail"
DIVIDEND_CNINFO_ACTION = "dividend_cninfo"
SUSPENSION_LIST_ACTION = "suspension_list"
INDEX_CONSTITUENT_ACTION = "index_constituents"
INDEX_CONSTITUENT_CSINDEX_ACTION = "index_constituents_csindex"
REPURCHASE_LIST_ACTION = "repurchase_list"
BLOCK_TRADE_ACTION = "block_trade_detail"
LIMIT_UP_POOL_ACTION = "limit_up_pool"
BROKEN_BOARD_ACTION = "broken_board_pool"
RESTRICTED_RELEASE_ACTION = "restricted_release_queue"
IPO_REVIEW_LIST_ACTION = "ipo_review_list"
LHB_AGENCY_LIST_ACTION = "lhb_agency_list"
LHB_ACTIVE_SEATS_ACTION = "lhb_active_seats_list"
LHB_STOCK_SEATS_ACTION = "lhb_stock_seats"
LHB_SEAT_RANK_ACTION = "lhb_seat_rank"
RESEARCH_REPORT_ACTION = "research_report_list"
CHINA_BOND_YIELD_ACTION = "china_bond_yield"
CHINA_US_YIELD_ACTION = "china_us_yield_list"
LHB_STOCK_STATS_ACTION = "lhb_stock_statistic"
LHB_TRADER_STATS_ACTION = "lhb_trader_statistic"
NOTICE_REPORT_ACTION = "notice_report_list"
ANNOUNCEMENT_CNINFO_ACTION = "announcement_cninfo"
TOP_SHAREHOLDERS_SINA_ACTION = "top_shareholders_sina"
LIMIT_DOWN_POOL_ACTION = "limit_down_pool"
STRONG_POOL_ACTION = "strong_pool"
PREVIOUS_LIMIT_UP_POOL_ACTION = "previous_limit_up_pool"
COMPANY_PROFILE_ACTION = "company_profile"
BUSINESS_COMPOSITION_ACTION = "business_composition"
ETF_SPOT_ACTION = "etf_spot"
CONVERTIBLE_BOND_SPOT_ACTION = "convertible_bond_spot"
CONVERTIBLE_BOND_LIST_ACTION = "convertible_bond_list"
SHARE_CAPITAL_ACTION = "share_capital"
VALUATION_BAIDU_ACTION = "valuation_baidu"
CONTROLLER_HOLDINGS_ACTION = "controller_holdings"
A_SHARE_SPOT_ACTION = "a_share_spot"
FLOW_RANK_ACTION = "fund_flow_rank"
A_SHARE_TX_ACTION = "a_share_spot_tx"
CONCEPT_SUMMARY_ACTION = "concept_summary"
BOARD_INDEX_ACTION = "board_index"
EARNINGS_FORECAST_ACTION = "earnings_forecast"
DISCLOSURE_SCHEDULE_ACTION = "disclosure_schedule"
EARNINGS_EXPRESS_ACTION = "earnings_express"
EARNINGS_REPORT_ACTION = "earnings_report"
EQUITY_PLEDGE_ACTION = "equity_pledge"
EQUITY_PLEDGE_DETAIL_ACTION = "equity_pledge_detail"
MANAGEMENT_HOLDINGS_ACTION = "management_holdings"
MANAGEMENT_HOLDINGS_BSE_ACTION = "management_holdings_bse"
MANAGEMENT_HOLDINGS_THS_ACTION = "management_holdings_ths"
INSTITUTIONAL_RESEARCH_ACTION = "institutional_research"
INSTITUTIONAL_RESEARCH_DETAIL_ACTION = "institutional_research_detail"
MARGIN_TRADING_ACTION = "margin_trading"
MARGIN_SUMMARY_ACTION = "margin_summary"
NORTHBOUND_FLOW_ACTION = "northbound_flow"
SOUTHBOUND_FLOW_ACTION = "southbound_flow"
NORTHBOUND_HOLDINGS_ACTION = "northbound_holdings"
NORTHBOUND_HOLDINGS_DETAIL_ACTION = "northbound_holdings_detail"
ETF_SHARES_ACTION = "etf_shares"
INDEX_WEIGHTS_ACTION = "index_weights"
NEW_IPO_ACTION = "new_ipo"
SOUTHBOUND_STOCK_STATS_ACTION = "southbound_stock_stats"
MARKET_ACTIVITY_ACTION = "market_activity"
HIGH_LOW_STATS_ACTION = "high_low_stats"
MARKET_VALUATION_ACTION = "market_valuation"
MARKET_PB_ACTION = "market_pb"
INDEX_PE_ACTION = "index_pe"
INDEX_PB_ACTION = "index_pb"
DIVIDEND_YIELD_ACTION = "dividend_yield"
INSTITUTION_RATINGS_ACTION = "institution_ratings"
RATING_SUMMARY_ACTION = "rating_summary"
PROFIT_FORECAST_ACTION = "profit_forecast"
PROFIT_FORECAST_NET_ACTION = "profit_forecast_net"
ESG_RATING_ACTION = "esg_rating"
FUND_HOLDINGS_ACTION = "fund_holdings"
FUND_HOLDINGS_DETAIL_ACTION = "fund_holdings_detail"
BUFFETT_INDEX_ACTION = "buffett_index"
EQUITY_BOND_SPREAD_ACTION = "equity_bond_spread"
INDEX_LIST_ACTION = "index_list"
ETF_HIST_SINA_ACTION = "etf_hist_sina"
HIST_MIN_SINA_ACTION = "hist_min_sina"
SECTOR_LIST_THS_ACTION = "sector_list_ths"
SEARCH_UNIVERSE_ACTION = "search_universe"
STOCK_LIST_SOURCES_ACTION = "stock_list_sources"
INDUSTRY_PE_ACTION = "industry_pe"
PROFIT_SHEET_THS_ACTION = "profit_sheet_ths"
BALANCE_SHEET_THS_ACTION = "balance_sheet_ths"
CASH_FLOW_SHEET_THS_ACTION = "cash_flow_sheet_ths"
ETF_PCF_ACTION = "etf_pcf"
FINANCE_INDICATOR_ACTION = "finance_indicator"
ETF_SPOT_THS_ACTION = "etf_spot_ths"
FINANCE_KEY_INDICATOR_THS_ACTION = "finance_key_indicator_ths"
US_HIST_SINA_ACTION = "us_hist_sina"
FUTURES_FOREIGN_SINA_ACTION = "futures_foreign_sina"
ALLOWED_ACTIONS = {HIST_ACTION, HIST_SINA_ACTION, FINANCE_ACTION, FINANCE_ANALYSIS_EM_ACTION, FUNDFLOW_ACTION, LHB_ACTION, MACRO_ACTION, NEWS_ACTION, NEWS_THS_ACTION, SECTOR_ACTION, SECTOR_SINA_ACTION, HOT_ACTION, TRADE_CALENDAR_ACTION, SHAREHOLDER_COUNT_ACTION, SHAREHOLDER_COUNT_CNINFO_ACTION, TOP_SHAREHOLDERS_ACTION, TOP_SHAREHOLDERS_SINA_ACTION, DIVIDEND_DETAIL_ACTION, DIVIDEND_CNINFO_ACTION, SUSPENSION_LIST_ACTION, INDEX_CONSTITUENT_ACTION, INDEX_CONSTITUENT_CSINDEX_ACTION, REPURCHASE_LIST_ACTION, BLOCK_TRADE_ACTION, LIMIT_UP_POOL_ACTION, BROKEN_BOARD_ACTION, RESTRICTED_RELEASE_ACTION, IPO_REVIEW_LIST_ACTION, LHB_AGENCY_LIST_ACTION, LHB_ACTIVE_SEATS_ACTION, LHB_STOCK_SEATS_ACTION, LHB_SEAT_RANK_ACTION, RESEARCH_REPORT_ACTION, CHINA_BOND_YIELD_ACTION, CHINA_US_YIELD_ACTION, LHB_STOCK_STATS_ACTION, LHB_TRADER_STATS_ACTION, NOTICE_REPORT_ACTION, ANNOUNCEMENT_CNINFO_ACTION, LIMIT_DOWN_POOL_ACTION, STRONG_POOL_ACTION, PREVIOUS_LIMIT_UP_POOL_ACTION, COMPANY_PROFILE_ACTION, BUSINESS_COMPOSITION_ACTION, ETF_SPOT_ACTION, CONVERTIBLE_BOND_SPOT_ACTION, CONVERTIBLE_BOND_LIST_ACTION, SHARE_CAPITAL_ACTION, VALUATION_BAIDU_ACTION, CONTROLLER_HOLDINGS_ACTION, A_SHARE_SPOT_ACTION, A_SHARE_TX_ACTION, FLOW_RANK_ACTION, CONCEPT_SUMMARY_ACTION, BOARD_INDEX_ACTION, EARNINGS_FORECAST_ACTION, DISCLOSURE_SCHEDULE_ACTION, EARNINGS_EXPRESS_ACTION, EARNINGS_REPORT_ACTION, EQUITY_PLEDGE_ACTION, EQUITY_PLEDGE_DETAIL_ACTION, MANAGEMENT_HOLDINGS_ACTION, MANAGEMENT_HOLDINGS_BSE_ACTION, MANAGEMENT_HOLDINGS_THS_ACTION, INSTITUTIONAL_RESEARCH_ACTION, INSTITUTIONAL_RESEARCH_DETAIL_ACTION, MARGIN_TRADING_ACTION, MARGIN_SUMMARY_ACTION, NORTHBOUND_FLOW_ACTION, SOUTHBOUND_FLOW_ACTION, NORTHBOUND_HOLDINGS_ACTION, NORTHBOUND_HOLDINGS_DETAIL_ACTION, ETF_SHARES_ACTION, INDEX_WEIGHTS_ACTION, NEW_IPO_ACTION, SOUTHBOUND_STOCK_STATS_ACTION, MARKET_ACTIVITY_ACTION, HIGH_LOW_STATS_ACTION, MARKET_VALUATION_ACTION, MARKET_PB_ACTION, INDEX_PE_ACTION, INDEX_PB_ACTION, DIVIDEND_YIELD_ACTION, INSTITUTION_RATINGS_ACTION, PROFIT_FORECAST_ACTION, PROFIT_FORECAST_NET_ACTION, ESG_RATING_ACTION, FUND_HOLDINGS_ACTION, FUND_HOLDINGS_DETAIL_ACTION, BUFFETT_INDEX_ACTION, EQUITY_BOND_SPREAD_ACTION, ANNOUNCEMENT_CNINFO_ACTION, TOP_SHAREHOLDERS_SINA_ACTION, LHB_SINA_ACTION, INDEX_LIST_ACTION, ETF_HIST_SINA_ACTION, HIST_MIN_SINA_ACTION, SECTOR_LIST_THS_ACTION, SEARCH_UNIVERSE_ACTION, STOCK_LIST_SOURCES_ACTION, INDUSTRY_PE_ACTION, PROFIT_SHEET_THS_ACTION, BALANCE_SHEET_THS_ACTION, CASH_FLOW_SHEET_THS_ACTION, ETF_PCF_ACTION, FINANCE_INDICATOR_ACTION, ETF_SPOT_THS_ACTION, FINANCE_KEY_INDICATOR_THS_ACTION}
ALLOWED_ACTIONS.add(US_HIST_SINA_ACTION)  # R68 usKline
ALLOWED_ACTIONS.add("futures_zh_listing")
ALLOWED_ACTIONS.add("futures_zh_treasury")
ALLOWED_ACTIONS.add("futures_daily")
ALLOWED_ACTIONS.add(FUTURES_FOREIGN_SINA_ACTION)  # R69 futuresSpot
ALLOWED_ACTIONS.add(FUND_FLOW_MINUTE_ACTION)  # 用户 2026-12-23 确认的东财分钟资金流桥接
ALLOWED_ACTIONS.add(FUND_FLOW_BATCH_ACTION)  # 用户 2026-12-23 允许评估的东财批量资金流补齐
ALLOWED_ACTIONS.add(RATING_SUMMARY_ACTION)  # 2026-12-24：Sina 综合评级 + 目标涨幅排名聚合
ALLOWED_ACTIONS.add(SECTOR_FUND_FLOW_ACTION)  # 2026-12-24：同花顺行业资金流（即时/5日/20日排行）
ALLOWED_ACTIONS.add(BIG_DEAL_THS_ACTION)  # 2026-12-24：同花顺大单追踪（当日最新约 5000 笔全市场大单快照）
ALLOWED_ACTIONS.add(FUND_FLOW_INDIVIDUAL_THS_ACTION)  # 2026-12-24：同花顺个股资金流排行（即时/3日/5日/10日/20日）
ALLOWED_ACTIONS.add(TICK_TX_ACTION)  # 2026-12-24：腾讯历史分时成交（当日/最近交易日逐笔，用于 bigOrderFlowFull 派生）
ALLOWED_ACTIONS.add(FUND_INFO_THS_ACTION)  # 2026-12-24：同花顺基金基本信息（ETF 档案）
ALLOWED_ACTIONS.add(ETF_HOLDINGS_TX_ACTION)  # 2026-12-24：腾讯 ETF 持仓明细
ALLOWED_ACTIONS.add(INDEX_KLINE_SINA_ACTION)  # 2026-12-25：指数历史日线（新浪
ALLOWED_ACTIONS.add(ETF_NAV_HISTORY_ACTION)  # 2026-12-25：ETF 单位/累计净值走势（天天基金 pingzhongdata）
DEFAULT_FINANCE_PERIODS = 4


def emit(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False))
    sys.stdout.write("\n")
    sys.stdout.flush()


def require_symbol(params):
    symbol = params.get("symbol")
    if not isinstance(symbol, str) or not symbol.strip():
        raise ValueError("缺少 symbol")
    return symbol.strip()


def call_global_news_ths(ak, pd, params):
    """同花顺-财经直播-全球财经直播（AKShare stock_news_global_ths），作为 news 的备用频道。"""
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_news_global_ths()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_constituents_csindex(ak, pd, params):
    """中证指数官网-指数成分（AKShare index_stock_cons_csindex）：仅成分券代码/名称/日期，无行情快照字段。"""
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.index_stock_cons_csindex(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_hist_tx(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_hist_tx(
            symbol=symbol,
            start_date=str(params.get("start_date") or "19700101"),
            end_date=str(params.get("end_date") or "20500101"),
            adjust=str(params.get("adjust") or ""),
        )
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_hist_sina(ak, pd, params):
    """新浪财经-A股历史行情（AKShare stock_zh_a_hist_sina），作为腾讯通道的备用/交叉校验通道。"""
    symbol = require_symbol(params)
    period = str(params.get("period") or "daily")
    if period not in ("daily", "weekly", "monthly"):
        raise ValueError("period 只支持 daily/weekly/monthly")
    adjust = str(params.get("adjust") or "")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_hist_sina(
            symbol=symbol,
            period=period,
            start_date=str(params.get("start_date") or "19900101"),
            end_date=str(params.get("end_date") or "21000118"),
            adjust=adjust,
        )
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_financial_analysis_em(ak, pd, params):
    """东方财富-A股-财务分析-主要指标（AKShare stock_financial_analysis_indicator_em），作为 finance 的备用/交叉校验通道。"""
    symbol = require_symbol(params)
    indicator = str(params.get("indicator") or "按报告期")
    if indicator not in ("按报告期", "按单季度"):
        raise ValueError("indicator 只支持 按报告期/按单季度")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_financial_analysis_indicator_em(symbol=symbol, indicator=indicator)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    fields = params.get("fields")
    if isinstance(fields, list) and fields:
        keep = [c for c in columns if c in {str(f) for f in fields}]
        df = df[keep]
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_financial_abstract(ak, pd, params):
    symbol = require_symbol(params)
    indicators = params.get("indicators")
    if not isinstance(indicators, list) or not indicators:
        raise ValueError("financial_abstract 需要非空 indicators 列表")
    indicators = [str(x) for x in indicators]
    try:
        limit = int(params.get("periods") or DEFAULT_FINANCE_PERIODS)
    except Exception:
        limit = DEFAULT_FINANCE_PERIODS
    limit = max(1, min(12, limit))
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_financial_abstract(symbol=symbol)
    if df is None or df.empty:
        return {"rows": [], "periods": [], "indicators": indicators}
    if "指标" not in df.columns:
        raise ValueError("financial_abstract 返回缺少“指标”列")
    period_columns = []
    for column in df.columns:
        name = str(column)
        if name.isdigit() and len(name) == 8:
            period_columns.append(name)
    period_columns = sorted(period_columns, reverse=True)[:limit]
    selected = {}
    for _, row in df.iterrows():
        label = str(row.get("指标", ""))
        if label not in indicators or label in selected:
            continue
        selected[label] = row
    rows = []
    for label in indicators:
        row = selected.get(label)
        if row is None:
            continue
        for period in period_columns:
            value = row.get(period)
            if value is None or pd.isna(value):
                continue
            if hasattr(value, "item"):
                value = value.item()
            rows.append({"indicator": label, "period": period, "value": value})
    return {"rows": rows, "periods": period_columns, "indicators": indicators}


def call_fund_flow_individual(ak, pd, params):
    symbol = require_symbol(params)
    market = str(params.get("market") or "").lower()
    if market not in {"sh", "sz", "bj"}:
        raise ValueError("fund_flow_individual 的 market 必须为 sh/sz/bj")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_fund_flow_individual_hist_em(symbol=symbol, market=market)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_fund_flow_minute(ak, pd, params):
    """东方财富个股分钟资金流（用户 2026-12-23 确认的受控桥接；klt=1）。"""
    import requests
    code = str(params.get("code") or "").strip().lower()
    if len(code) != 8 or code[:2] not in ("sh", "sz", "bj") or not code[2:].isdigit():
        raise ValueError("fund_flow_minute 需要带市场前缀的 A 股代码（如 sh600519）")
    market = {"sh": 1, "sz": 0, "bj": 0}[code[:2]]
    url = "https://push2.eastmoney.com/api/qt/stock/fflow/kline/get"
    query = {
        "lmt": "0", "klt": "1", "secid": f"{market}.{code[2:]}",
        "fields1": "f1,f2,f3,f7", "fields2": "f51,f52,f53,f54,f55,f56,f57",
    }
    try:
        response = akshare_egress.requests_get(url, params=query, headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": "https://quote.eastmoney.com/",
            "Origin": "https://quote.eastmoney.com",
        }, timeout=15)
    except akshare_egress.EgressPoolUnavailable:
        raise
    except Exception as exc:
        raise RuntimeError(f"Push2RateLimitError: 东方财富分钟资金流请求失败：{type(exc).__name__}: {exc}")
    if response.status_code != 200:
        raise RuntimeError(f"Push2RateLimitError: 东方财富分钟资金流 HTTP {response.status_code}")
    try:
        payload = response.json()
    except Exception:
        raise RuntimeError("Push2RateLimitError: 东方财富分钟资金流响应不是合法 JSON")
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, dict):
        raise RuntimeError("Push2RateLimitError: 东方财富分钟资金流 data 为空或受到限流")
    rows = []
    for line in data.get("klines") or []:
        fields = str(line).split(",")
        if len(fields) < 6:
            continue
        try:
            rows.append({
                "time": fields[0].strip(),
                "main_net": float(fields[1]), "small_net": float(fields[2]),
                "medium_net": float(fields[3]), "large_net": float(fields[4]),
                "super_large_net": float(fields[5]),
            })
        except (TypeError, ValueError):
            continue
    return {"rows": rows, "columns": ["time", "main_net", "small_net", "medium_net", "large_net", "super_large_net"], "name": data.get("name"), "code": data.get("code")}


def call_fund_flow_batch(ak, pd, params):
    """东方财富 push2 ulist.np 批量资金流（f62/f66/f184）；供 aShareSpot enrich=dsh 补齐超大单。"""
    import time
    import requests
    raw_codes = params.get("codes")
    if not isinstance(raw_codes, list) or not raw_codes or len(raw_codes) > 6000:
        raise ValueError("fund_flow_batch 需要 1-6000 个带市场前缀的 A 股代码")
    codes = []
    seen = set()
    for raw in raw_codes:
        code = str(raw or "").strip().lower()
        if len(code) != 8 or code[:2] not in ("sh", "sz", "bj") or not code[2:].isdigit():
            raise ValueError("fund_flow_batch 代码须形如 sh600519")
        if code in seen:
            continue
        seen.add(code)
        codes.append(code)
    rows = []
    url = "https://push2.eastmoney.com/api/qt/ulist.np/get"
    headers = {"User-Agent": "Mozilla/5.0", "Referer": "https://quote.eastmoney.com/", "Origin": "https://quote.eastmoney.com"}
    for start in range(0, len(codes), 600):
        chunk = codes[start:start + 600]
        secids = ",".join(f"{1 if code[:2] == 'sh' else 0}.{code[2:]}" for code in chunk)
        try:
            response = akshare_egress.requests_get(url, params={"fltt": 2, "invt": 2, "secids": secids, "fields": "f12,f14,f62,f184,f66"}, headers=headers, timeout=15)
        except akshare_egress.EgressPoolUnavailable:
            raise
        except Exception as exc:
            raise RuntimeError(f"Push2RateLimitError: 东方财富批量资金流请求失败：{type(exc).__name__}: {exc}")
        if response.status_code != 200:
            raise RuntimeError(f"Push2RateLimitError: 东方财富批量资金流 HTTP {response.status_code}")
        try:
            payload = response.json()
        except Exception:
            raise RuntimeError("Push2RateLimitError: 东方财富批量资金流响应不是合法 JSON")
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            raise RuntimeError("Push2RateLimitError: 东方财富批量资金流 data 为空或受到限流")
        diff = data.get("diff") or []
        items = list(diff.values()) if isinstance(diff, dict) else diff
        for item in items:
            if not isinstance(item, dict):
                continue
            code6 = str(item.get("f12") or "")
            if len(code6) != 6 or not code6.isdigit():
                continue
            rows.append({
                "code6": code6, "name": item.get("f14"),
                "main_net": item.get("f62"), "main_pct": item.get("f184"),
                "super_large_net": item.get("f66"),
            })
        if start + 600 < len(codes):
            time.sleep(0.2)
    return {"rows": rows, "columns": ["code6", "name", "main_net", "main_pct", "super_large_net"]}


def call_lhb_detail(ak, pd, params):
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if not (start_date.isdigit() and len(start_date) == 8 and end_date.isdigit() and len(end_date) == 8):
        raise ValueError("lhb_detail 需要 YYYYMMDD 的 start_date/end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_detail_em(start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "上榜日" in df.columns:
        df["上榜日"] = pd.to_datetime(df["上榜日"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_macro_basic(ak, pd, params):
    def frame_payload(df):
        if df is None:
            return {"rows": [], "columns": []}
        columns = [str(c) for c in df.columns]
        rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
        return {"rows": rows, "columns": columns}

    # 每项独立取数：单项失败不阻断其他指标，但全部失败会向上抛错。
    calls = [
        ("gdp", ak.macro_china_gdp),
        ("cpi", ak.macro_china_cpi),
        ("pmi", ak.macro_china_pmi),
        ("ppi", ak.macro_china_ppi),
        ("money_supply", ak.macro_china_money_supply_em),
        ("new_credit", ak.macro_china_new_financial_credit),
        ("lpr", ak.interest_rate_lpr_em),
        ("fiscal_revenue", ak.macro_china_fiscal_revenue),
        ("tax_receipts", ak.macro_china_national_tax_receipts),
        ("fixed_asset_investment", ak.macro_china_fixed_asset_investment),
        ("retail_sales", ak.macro_china_consumer_goods_retail),
        ("industrial_value_added", ak.macro_china_industrial_value_added),
    ]
    payload = {}
    errors = {}
    total_rows = 0
    for key, fn in calls:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                df = fn()
            frame = frame_payload(df)
        except Exception as exc:  # 保留其他指标的可用数据
            errors[key] = f"{type(exc).__name__}: {str(exc)[:300]}"
            frame = {"rows": [], "columns": []}
        total_rows += len(frame.get("rows") or [])
        payload[key] = frame
    if total_rows == 0 and errors:
        raise RuntimeError("全部宏观指标调用失败：" + "; ".join(f"{k}={v}" for k, v in errors.items()))
    payload["errors"] = errors
    return payload


def call_global_news(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_news_global_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_sector_spot_sina(ak, pd, params):
    """新浪行业板块实时快照（AKShare stock_sector_spot indicator=新浪行业），作为 sector 的备用频道（降级）。"""
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_sector_spot(indicator="新浪行业")
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_sector_summary(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        if params.get("board_type") == "concept":
            summary = ak.stock_fund_flow_concept_ths(symbol="即时").rename(columns={
                "行业": "板块", "行业-涨跌幅": "涨跌幅", "净额": "净流入", "当前价": "领涨股-最新价"
            })
            names = ak.stock_board_concept_name_ths()
        else:
            summary = ak.stock_board_industry_summary_ths()
            names = ak.stock_board_industry_name_ths()
    def frame_payload(df):
        if df is None:
            return {"rows": [], "columns": []}
        columns = [str(c) for c in df.columns]
        rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
        return {"rows": rows, "columns": columns}
    return {"summary": frame_payload(summary), "names": frame_payload(names)}


def call_sector_fund_flow(ak, pd, params):
    symbol = str(params.get("symbol") or "即时")
    if symbol not in ("即时", "3日排行", "5日排行", "10日排行", "20日排行"):
        raise ValueError("sector_fund_flow symbol 须为 即时/3日排行/5日排行/10日排行/20日排行")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_fund_flow_industry_ths(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_big_deal_ths(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_fund_flow_big_deal_ths()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_fund_flow_individual_ths(ak, pd, params):
    symbol = str(params.get("symbol") or "即时")
    if symbol not in ("即时", "3日排行", "5日排行", "10日排行", "20日排行"):
        raise ValueError("fund_flow_individual_ths symbol 须为 即时/3日排行/5日排行/10日排行/20日排行")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_fund_flow_individual_ths(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_tick_tx(ak, pd, params):
    symbol = str(params.get("symbol") or "")
    if len(symbol) != 8 or symbol[:2] not in ("sh", "sz", "bj") or not symbol[2:].isdigit():
        raise ValueError("tick_tx 需要带市场前缀的 8 位代码（如 sz000001）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_tick_tx(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_fund_info_ths(ak, pd, params):
    symbol = str(params.get("symbol") or "510300")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("fund_info_ths 需要 6 位基金代码")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_info_ths(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_etf_holdings_tx(ak, pd, params):
    symbol = str(params.get("symbol") or "510300")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("etf_holdings_tx 需要 6 位基金代码")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_holdings_tx(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_kline_sina(ak, pd, params):
    symbol = str(params.get("symbol") or "sh000300").lower()
    if not re.fullmatch(r"(sh|sz|bj)\d{6}", symbol):
        raise ValueError("index_kline_sina 需要带市场前缀的 6 位指数代码，如 sh000300")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.index_zh_daily_sina(symbol=symbol)
    if df is None or df.empty:
        return {"rows": [], "columns": []}
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
        df = df[df["date"].notna()]
    cols = [c for c in ["date", "open", "high", "low", "close", "volume"] if c in df.columns]
    df = df[cols]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": cols}


def call_etf_nav_history(ak, pd, params):
    symbol = str(params.get("symbol") or "510300")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("etf_nav_history 需要 6 位基金代码")
    with contextlib.redirect_stdout(sys.stderr):
        unit_df = ak.fund_open_fund_info_em(symbol=symbol, indicator="单位净值走势")
        acc_df = ak.fund_open_fund_info_em(symbol=symbol, indicator="累计净值走势")
    if unit_df is None or unit_df.empty:
        return {"rows": [], "columns": []}
    unit_rows = json.loads(unit_df.to_json(orient="records", date_format="iso", force_ascii=False))
    acc_map = {}
    if acc_df is not None and not acc_df.empty:
        for r in json.loads(acc_df.to_json(orient="records", date_format="iso", force_ascii=False)):
            d = str(r.get("净值日期") or "")[:10]
            if d:
                acc_map[d] = r.get("累计净值")
    rows = []
    for r in unit_rows:
        d = str(r.get("净值日期") or "")[:10]
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
            continue
        rows.append({
            "date": d,
            "unit_nav": r.get("单位净值"),
            "accumulated_nav": acc_map.get(d),
            "daily_return_pct": r.get("日增长率"),
        })
    rows.sort(key=lambda x: x["date"])
    return {"rows": rows, "columns": ["date", "unit_nav", "accumulated_nav", "daily_return_pct"]}


def call_hot_rank(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hot_rank_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_trade_calendar(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.calendar_trade_date_hist_sina()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "trade_date" in df.columns:
        df["trade_date"] = pd.to_datetime(df["trade_date"], errors="coerce").dt.strftime("%Y-%m-%d")
        df = df[df["trade_date"].notna()]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_shareholder_count(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_gdhs_detail_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["股东户数统计截止日", "股东户数公告日期"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_shareholder_count_cninfo(ak, pd, params):
    """巨潮资讯-股东户数（AKShare stock_hold_num_cninfo），按变动日期取全市场后由 Provider 过滤个股。"""
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("shareholder_count_cninfo 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hold_num_cninfo(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "变动日期" in df.columns:
        df["变动日期"] = pd.to_datetime(df["变动日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_top_shareholders(ak, pd, params):
    symbol = require_symbol(params)
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("top_shareholders 需要 YYYYMMDD 的 date")

    def frame_payload(df):
        if df is None:
            return {"rows": [], "columns": []}
        columns = [str(c) for c in df.columns]
        rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
        return {"rows": rows, "columns": columns}

    payload = {}
    errors = {}
    total_rows = 0
    calls = [
        ("top10_holders", ak.stock_gdfx_top_10_em),
        ("top10_float_holders", ak.stock_gdfx_free_top_10_em),
    ]
    for key, fn in calls:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                df = fn(symbol=symbol, date=date)
            frame = frame_payload(df)
        except Exception as exc:
            errors[key] = f"{type(exc).__name__}: {str(exc)[:300]}"
            frame = {"rows": [], "columns": []}
        total_rows += len(frame.get("rows") or [])
        payload[key] = frame
    if total_rows == 0 and errors:
        raise RuntimeError("十大股东接口调用失败：" + "; ".join(f"{k}={v}" for k, v in errors.items()))
    payload["errors"] = errors
    return payload


def call_lhb_detail_sina(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("lhb_detail_sina 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_detail_daily_sina(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_top_shareholders_sina(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_main_stock_holder(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "截至日期" in df.columns:
        df["截至日期"] = pd.to_datetime(df["截至日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    if "公告日期" in df.columns:
        df["公告日期"] = pd.to_datetime(df["公告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_dividend_detail(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_fhps_detail_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["报告期", "业绩披露日期", "预案公告日", "股权登记日", "除权除息日", "最新公告日期"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_dividend_cninfo(ak, pd, params):
    """巨潮资讯-分红派息实施方案（AKShare stock_dividend_cninfo），作为 dividend 的备用/交叉校验通道。"""
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_dividend_cninfo(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["实施方案公告日期", "股权登记日", "除权日", "派息日", "股份到账日"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_suspension_list(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("suspension_list 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_tfp_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["停牌时间", "停牌截止时间", "预计复牌时间"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_constituents(ak, pd, params):
    symbol = str(params.get("symbol") or "")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("index_constituents 需要 6 位 symbol")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.index_stock_cons_sina(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_repurchase_list(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_repurchase_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["回购起始时间", "最新公告日期"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_block_trade_detail(ak, pd, params):
    if params.get("scope") == "market":
        from datetime import datetime
        start, end = (str(params[k]) for k in ("start_date", "end_date"))
        if not all(len(d) == 8 and d.isdigit() for d in (start, end)):
            raise ValueError("需要 YYYYMMDD 日期")
        if not 0 <= (datetime.strptime(end, "%Y%m%d") - datetime.strptime(start, "%Y%m%d")).days <= 6:
            raise ValueError("每段最多 7 天")
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_dzjy_mrmx(symbol="A股", start_date=start, end_date=end)
    else:
        symbol = require_symbol(params)
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_dzjy_detail_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "交易日期" in df.columns:
        df["交易日期"] = pd.to_datetime(df["交易日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_limit_up_pool(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("limit_up_pool 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zt_pool_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_broken_board_pool(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("broken_board_pool 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zt_pool_zbgc_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_restricted_release_queue(ak, pd, params):
    if params.get("scope") == "market":
        from datetime import datetime
        start, end = (str(params[k]) for k in ("start_date", "end_date"))
        if not all(len(d) == 8 and d.isdigit() for d in (start, end)):
            raise ValueError("需要 YYYYMMDD 日期")
        if not 0 <= (datetime.strptime(end, "%Y%m%d") - datetime.strptime(start, "%Y%m%d")).days <= 180:
            raise ValueError("解禁日期跨度不得超过 180 天")
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_restricted_release_detail_em(start_date=start, end_date=end)
    else:
        symbol = require_symbol(params)
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_restricted_release_queue_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "解禁时间" in df.columns:
        df["解禁时间"] = pd.to_datetime(df["解禁时间"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_ipo_review_list(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_ipo_review_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ["上会日期", "公告日期", "上市日期"]:
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_agency_list(ak, pd, params):
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("lhb_agency_list 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_jgmmtj_em(start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "上榜日期" in df.columns:
        df["上榜日期"] = pd.to_datetime(df["上榜日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_active_seats_list(ak, pd, params):
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("lhb_active_seats_list 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_hyyyb_em(start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "上榜日" in df.columns:
        df["上榜日"] = pd.to_datetime(df["上榜日"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_stock_seats(ak, pd, params):
    symbol = require_symbol(params)
    date = str(params.get("date") or "")
    flag = str(params.get("flag") or "买入")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("lhb_stock_seats 需要 YYYYMMDD 的 date")
    if flag not in ("买入", "卖出"):
        raise ValueError("lhb_stock_seats 的 flag 须为 买入 或 卖出")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_stock_detail_em(symbol=symbol, date=date, flag=flag)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_seat_rank(ak, pd, params):
    period = str(params.get("period") or "近一月")
    if period not in ("近一月", "近三月", "近六月", "近一年"):
        raise ValueError("lhb_seat_rank 的 period 须为 近一月/近三月/近六月/近一年")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_yybph_em(symbol=period)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_research_report_list(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_research_report_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_china_bond_yield(ak, pd, params):
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("china_bond_yield 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.bond_china_yield(start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_china_us_yield_list(ak, pd, params):
    start_date = str(params.get("start_date") or "")
    if len(start_date) != 8 or not start_date.isdigit():
        raise ValueError("china_us_yield_list 需要 YYYYMMDD 的 start_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.bond_zh_us_yield_em(start_date=start_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_stock_statistic(ak, pd, params):
    period = str(params.get("period") or "近一月")
    if period not in ("近一月", "近三月", "近六月", "近一年"):
        raise ValueError("lhb_stock_statistic 的 period 须为 近一月/近三月/近六月/近一年")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_jgstatistic_em(symbol=period)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_lhb_trader_statistic(ak, pd, params):
    period = str(params.get("period") or "近一月")
    if period not in ("近一月", "近三月", "近六月", "近一年"):
        raise ValueError("lhb_trader_statistic 的 period 须为 近一月/近三月/近六月/近一年")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_lhb_traderstatistic_em(symbol=period)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_notice_report_list(ak, pd, params):
    symbol = str(params.get("symbol") or "全部")
    date = str(params.get("date") or "")
    allowed_symbols = ("全部", "重大事项", "财务报告", "融资公告", "风险提示", "资产重组", "信息变更", "持股变动")
    if symbol not in allowed_symbols:
        raise ValueError("notice_report_list 的 symbol 须为 " + "/".join(allowed_symbols))
    if len(date) != 8 or not date.isdigit():
        raise ValueError("notice_report_list 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_notice_report(symbol=symbol, date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "公告日期" in df.columns:
        df["公告日期"] = pd.to_datetime(df["公告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_limit_down_pool(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("limit_down_pool 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zt_pool_dtgc_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_announcement_cninfo(ak, pd, params):
    symbol = str(params.get("symbol") or "").strip()
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("announcement_cninfo 需要 6 位数字 symbol")
    if str(params.get("market") or "沪深京") != "沪深京":
        raise ValueError("announcement_cninfo 的 market 仅支持 沪深京")
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("announcement_cninfo 需要 YYYYMMDD 的 start_date/end_date")
    if start_date > end_date:
        raise ValueError("announcement_cninfo 的 start_date 不能晚于 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_disclosure_report_cninfo(symbol=symbol, market="沪深京", start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "公告时间" in df.columns:
        df["公告时间"] = pd.to_datetime(df["公告时间"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_strong_pool(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("strong_pool 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zt_pool_strong_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_previous_limit_up_pool(ak, pd, params):
    date = str(params.get("date") or "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("previous_limit_up_pool 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zt_pool_previous_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_company_profile(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("company_profile 需要 6 位 A 股代码作为 symbol")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_profile_cninfo(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("成立日期", "上市日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_business_composition(ak, pd, params):
    symbol = require_symbol(params).upper()
    if len(symbol) == 6 and symbol.isdigit():
        symbol = ("SH" if symbol.startswith("6") else "SZ") + symbol
    if len(symbol) != 8 or not symbol[:2] in ("SH", "SZ", "BJ") or not symbol[2:].isdigit():
        raise ValueError("business_composition 需要带 SH/SZ/BJ 前缀的 6 位证券代码（如 SH600519）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zygc_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "报告日期" in df.columns:
        df["报告日期"] = pd.to_datetime(df["报告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_etf_spot(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_category_sina(symbol="ETF基金")
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_convertible_bond_spot(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.bond_cb_realtime_sina()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_convertible_bond_list(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.bond_cb_list_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("申购日期", "原股东配售-股权登记日", "中签号发布日", "上市时间"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_share_capital(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("share_capital 需要 6 位 A 股代码作为 symbol")
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("share_capital 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_share_change_cninfo(symbol=symbol, start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("变动日期", "公告日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_valuation_baidu(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("valuation_baidu 需要 6 位 A 股代码作为 symbol")
    indicator = str(params.get("indicator") or "市盈率(TTM)")
    period = str(params.get("period") or "近一年")
    if indicator not in ("总市值", "市盈率(TTM)", "市盈率(静)", "市净率"):
        raise ValueError("valuation_baidu 的 indicator 须为 总市值/市盈率(TTM)/市盈率(静)/市净率")
    if period not in ("近一年", "近三年", "近五年", "近十年", "全部"):
        raise ValueError("valuation_baidu 的 period 须为 近一年/近三年/近五年/近十年/全部")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_valuation_baidu(symbol=symbol, indicator=indicator, period=period)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_controller_holdings(ak, pd, params):
    symbol = str(params.get("symbol") or "全部")
    allowed = ("单独控制", "实际控制人", "一致行动人", "家族控制", "全部")
    if symbol not in allowed:
        raise ValueError("controller_holdings 的 symbol 须为 " + "/".join(allowed))
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hold_control_cninfo(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "变动日期" in df.columns:
        df["变动日期"] = pd.to_datetime(df["变动日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_a_share_spot(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_spot_sina()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_concept_summary(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_board_concept_summary_ths()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_board_index(ak, pd, params):
    symbol = str(params.get("symbol") or "半导体")
    board_type = str(params.get("board_type") or "industry")
    if board_type not in ("industry", "concept"):
        raise ValueError("board_index 的 board_type 须为 industry 或 concept")
    start_date = str(params.get("start_date") or "")
    end_date = str(params.get("end_date") or "")
    if len(start_date) != 8 or not start_date.isdigit() or len(end_date) != 8 or not end_date.isdigit():
        raise ValueError("board_index 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        if board_type == "concept":
            df = ak.stock_board_concept_index_ths(symbol=symbol, start_date=start_date, end_date=end_date)
        else:
            df = ak.stock_board_industry_index_ths(symbol=symbol, start_date=start_date, end_date=end_date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_earnings_forecast(ak, pd, params):
    date = str(params.get("date") or "20260930")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("earnings_forecast 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_yjyg_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "公告日期" in df.columns:
        df["公告日期"] = pd.to_datetime(df["公告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_disclosure_schedule(ak, pd, params):
    symbol = str(params.get("symbol") or "沪深A股")
    allowed = ("沪深A股", "沪市A股", "科创板", "深市A股", "创业板", "京市A股", "ST板")
    if symbol not in allowed:
        raise ValueError("disclosure_schedule 的 symbol 须为 " + "/".join(allowed))
    date = str(params.get("date") or "20260930")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("disclosure_schedule 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_yysj_em(symbol=symbol, date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("首次预约时间", "一次变更日期", "二次变更日期", "三次变更日期", "实际披露时间"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_earnings_express(ak, pd, params):
    date = str(params.get("date") or "20260930")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("earnings_express 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_yjkb_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "公告日期" in df.columns:
        df["公告日期"] = pd.to_datetime(df["公告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_earnings_report(ak, pd, params):
    date = str(params.get("date") or "20260930")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("earnings_report 需要 YYYYMMDD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_yjbb_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "最新公告日期" in df.columns:
        df["最新公告日期"] = pd.to_datetime(df["最新公告日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_equity_pledge(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_gpzy_profile_em()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "交易日期" in df.columns:
        df["交易日期"] = pd.to_datetime(df["交易日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_equity_pledge_detail(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("equity_pledge_detail 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_gpzy_individual_pledge_ratio_detail_em(symbol=symbol)
    except TypeError as exc:
        # 东财接口在标的无质押记录时不返回 result 数据，AKShare 解析时抛出该异常。
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("质押开始日期", "质押结束日期", "公告日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_management_holdings(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("management_holdings 需要 6 位沪市 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_share_hold_change_sse(symbol=symbol)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("变动日期", "填报日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_management_holdings_bse(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("management_holdings_bse 需要 6 位北交所证券代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_share_hold_change_bse(symbol=symbol)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "变动日期" in df.columns:
        df["变动日期"] = pd.to_datetime(df["变动日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_management_holdings_ths(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("management_holdings_ths 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_management_change_ths(symbol=symbol)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "变动日期" in df.columns:
        df["变动日期"] = pd.to_datetime(df["变动日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_institutional_research(ak, pd, params):
    date = str(params.get("date") or "20261201")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("institutional_research 需要 YYYYMMDD 的 date（起始日期）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_jgdy_tj_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("接待日期", "公告日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_institutional_research_detail(ak, pd, params):
    date = str(params.get("date") or "20261201")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("institutional_research_detail 需要 YYYYMMDD 的 date（起始日期）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_jgdy_detail_em(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for column in ("调研日期", "公告日期"):
        if column in df.columns:
            df[column] = pd.to_datetime(df[column], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_margin_trading(ak, pd, params):
    date = str(params.get("date") or "20261215")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("margin_trading 需要 YYYYMMDD 的 date")
    market = str(params.get("market") or "sh").lower()
    if market not in ("sh", "sz"):
        raise ValueError("margin_trading 的 market 只支持 sh/sz")
    with contextlib.redirect_stdout(sys.stderr):
        if market == "sz":
            df = ak.stock_margin_detail_szse(date=date)
        else:
            df = ak.stock_margin_detail_sse(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "信用交易日期" in df.columns:
        parsed = pd.to_datetime(df["信用交易日期"], format="%Y%m%d", errors="coerce")
        df["信用交易日期"] = parsed.dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_margin_summary(ak, pd, params):
    start = str(params.get("start_date") or "20261201")
    end = str(params.get("end_date") or "20261215")
    if len(start) != 8 or not start.isdigit() or len(end) != 8 or not end.isdigit():
        raise ValueError("margin_summary 需要 YYYYMMDD 的 start_date 与 end_date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_margin_sse(start_date=start, end_date=end)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "信用交易日期" in df.columns:
        parsed = pd.to_datetime(df["信用交易日期"], format="%Y%m%d", errors="coerce")
        df["信用交易日期"] = parsed.dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_northbound_flow(ak, pd, params):
    symbol = str(params.get("symbol") or "北向资金")
    if symbol != "北向资金":
        raise ValueError("northbound_flow 当前仅支持 symbol=北向资金")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hsgt_hist_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_southbound_flow(ak, pd, params):
    symbol = str(params.get("symbol") or "南向资金")
    if symbol != "南向资金":
        raise ValueError("southbound_flow 当前仅支持 symbol=南向资金")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hsgt_hist_em(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_northbound_holdings(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("northbound_holdings 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_hsgt_individual_em(symbol=symbol)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "持股日期" in df.columns:
        df["持股日期"] = pd.to_datetime(df["持股日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_northbound_holdings_detail(ak, pd, params):
    symbol = require_symbol(params)
    start = str(params.get("start_date") or "20240801").replace("-", "")
    end = str(params.get("end_date") or "20240816").replace("-", "")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("northbound_holdings_detail 需要 6 位 A 股代码作为 symbol")
    if len(start) != 8 or not start.isdigit() or len(end) != 8 or not end.isdigit():
        raise ValueError("northbound_holdings_detail 需要 YYYYMMDD 的 start_date 与 end_date")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_hsgt_individual_detail_em(symbol=symbol, start_date=start, end_date=end)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "持股日期" in df.columns:
        df["持股日期"] = pd.to_datetime(df["持股日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_etf_shares(ak, pd, params):
    date = str(params.get("date") or "20261215").replace("-", "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("etf_shares 需要 YYYYMMDD 或 YYYY-MM-DD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_scale_sse(date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "统计日期" in df.columns:
        df["统计日期"] = pd.to_datetime(df["统计日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_ths_sheet(ak, pd, params, func):
    symbol = str(params.get("symbol") or "600519")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("profit_sheet_ths 需要 6 位证券代码")
    indicator = str(params.get("indicator") or "按报告期")
    if indicator not in ("按报告期", "一季度", "二季度", "三季度", "四季度", "按年度"):
        raise ValueError("sheet indicator 须为 按报告期/一季度/二季度/三季度/四季度/按年度")
    with contextlib.redirect_stdout(sys.stderr):
        df = func(symbol=symbol, indicator=indicator)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "report_date" in df.columns:
        df["report_date"] = pd.to_datetime(df["report_date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_profit_sheet_ths(ak, pd, params):
    return call_ths_sheet(ak, pd, params, ak.stock_profit_sheet_ths)


def call_balance_sheet_ths(ak, pd, params):
    return call_ths_sheet(ak, pd, params, ak.stock_balance_sheet_ths)


def call_etf_pcf(ak, pd, params):
    symbol = str(params.get("symbol") or "510300")
    if not (len(symbol) == 6 and symbol.isdigit() and (symbol.startswith("5") or symbol.startswith("15"))):
        raise ValueError("etf_pcf 需要 6 位 ETF 代码（沪市 5 开头或深市 15 开头）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_pcf(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "交易日期" in df.columns:
        df["交易日期"] = pd.to_datetime(df["交易日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_finance_indicator(ak, pd, params):
    symbol = str(params.get("symbol") or "600519")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("finance_indicator 需要 6 位 A 股证券代码")
    start_year = str(params.get("start_year") or "2024")
    if len(start_year) != 4 or not start_year.isdigit():
        raise ValueError("finance_indicator start_year 需要 4 位年份")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_financial_analysis_indicator(symbol=symbol, start_year=start_year)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


# 仅选择源自带的连续合约。月份合约即使成交量最大也不能代填。
ZH_PRODUCTS = {
    "IF0": "沪深300指数期货", "IH0": "上证50指数期货", "IC0": "中证500指数期货",
    "IM0": "中证1000股指期货", "TF0": "5年期国债期货",
    "TS0": "2年期国债期货", "SC0": "原油", "FU0": "燃油",
    "BU0": "沥青", "PG0": "液化石油气", "CU0": "沪铜", "AL0": "沪铝", "AU0": "黄金",
    "AG0": "白银", "RB0": "螺纹钢", "I0": "铁矿石", "JM0": "焦煤", "J0": "焦炭",
    "SA0": "纯碱", "FG0": "玻璃", "TA0": "PTA", "MA0": "郑醇", "PP0": "PP",
    "EG0": "乙二醇", "UR0": "尿素", "LC0": "碳酸锂", "SI0": "工业硅", "M0": "豆粕",
    "P0": "棕榈", "SR0": "白糖", "LH0": "生猪", "JD0": "鸡蛋",
}


def call_futures_zh_treasury(ak, params):
    import os
    import time
    from datetime import datetime, timezone, timedelta
    symbols = params.get("symbols")
    if not isinstance(symbols, list) or not 1 <= len(symbols) <= 2 or any(s not in ("T0", "TL0") for s in symbols):
        raise ValueError("invalid treasury symbols")
    # FF 快照没有日期和昨结。只在收盘后以中金所当日 OHLC、持仓量、成交量全部相同的唯一记录核实。
    now = datetime.now(timezone(timedelta(hours=8)))
    if now.weekday() >= 5 or now.strftime("%H%M") < "1530":
        return {"rows": []}
    date = now.strftime("%Y%m%d")
    delay = max(250, int(os.getenv("AKSHARE_MIN_INTERVAL_MS") or 250)) / 1000
    rows = []
    with contextlib.redirect_stdout(sys.stderr):
        daily = ak.futures_hist_daily_cffex(date=date)
        if daily is None or daily.empty:
            return {"rows": []}
        contracts = json.loads(daily.to_json(orient="records"))
        pairs = (("open", "open"), ("high", "high"), ("low", "low"),
                 ("close", "current_price"), ("volume", "volume"), ("open_interest", "hold"))
        for symbol in sorted(set(symbols)):
            time.sleep(delay)
            spot = ak.futures_zh_contract_realtime_sina(symbol=symbol, market="FF", adjust="0")
            if spot is None or len(spot) != 1:
                continue
            r = json.loads(spot.to_json(orient="records"))[0]
            if not r.get("volume") or not r.get("hold") or r.get("time") != "15:15:00":
                continue
            matched = [c for c in contracts if c.get("variety") == symbol[:-1] and str(c.get("date")) == date
                       and all(c.get(k) is not None and r.get(v) is not None and float(c[k]) == float(r[v]) for k, v in pairs)]
            if len(matched) == 1 and float(matched[0].get("pre_settle") or 0) > 0:
                rows.append({"code": "nf_" + symbol, "name": r["symbol"], "price": r["current_price"],
                             "exchange": "cffex", "date": now.date().isoformat(), "time": r["time"],
                             "prev_settle": matched[0]["pre_settle"], "hold": r["hold"], "volume": r["volume"],
                             "open": r["open"], "high": r["high"], "low": r["low"]})
    return {"rows": rows}


def call_futures_zh_listing(ak, params):
    import os
    import time
    raw = params.get("symbols")
    if not isinstance(raw, list) or not 1 <= len(raw) <= 60 or not all(isinstance(s, str) for s in raw):
        raise ValueError("invalid futures symbols")
    wanted = {s for s in raw if s in ZH_PRODUCTS}
    if not wanted:
        return {"rows": []}
    delay = max(250, int(os.getenv("AKSHARE_MIN_INTERVAL_MS") or 250)) / 1000
    rows = {}
    with contextlib.redirect_stdout(sys.stderr):
        available = set(ak.futures_symbol_mark()["symbol"])
        for symbol in sorted(wanted):
            product = ZH_PRODUCTS[symbol]
            if product not in available or symbol in rows:
                continue
            time.sleep(delay)
            df = ak.futures_zh_realtime_sina(symbol=product)
            if df is None or df.empty:
                continue
            for rec in json.loads(df.to_json(orient="records", date_format="iso")):
                code = rec.get("symbol")
                if code not in wanted:
                    continue
                rows[code] = {
                    "code": "nf_" + code, "name": rec.get("name"), "exchange": rec.get("exchange"),
                    "price": rec.get("trade"), "prev_settle": rec.get("presettlement"),
                    "open": rec.get("open"), "high": rec.get("high"), "low": rec.get("low"),
                    "bid": rec.get("bidprice1"), "ask": rec.get("askprice1"),
                    "hold": rec.get("position"), "volume": rec.get("volume"),
                    "time": rec.get("ticktime"), "date": rec.get("tradedate"),
                }
    return {"rows": list(rows.values())}


def call_futures_foreign_sina(ak, pd, params):
    """外盘期货实时快照（AKShare futures_foreign_realtime_sina，新浪外盘 hf_；R69 futuresSpot / dsh /api/futures 数据源；仅外盘）。"""
    raw = params.get("symbols")
    if isinstance(raw, str):
        raw = raw.split(",")
    if not isinstance(raw, list) or not raw:
        raise ValueError("futures_foreign_sina 需要 symbols 列表（如 [\"CL\",\"GC\"]）")
    symbols = []
    for item in raw:
        s = str(item or "").strip().upper()
        if s.startswith("HF_"):
            s = s[3:]
        if not s or len(s) > 14 or not all(ch.isalnum() for ch in s) or s in symbols:
            continue
        symbols.append(s)
        if len(symbols) > 60:
            break
    if not symbols:
        raise ValueError("futures_foreign_sina 无有效 symbols（字母数字，≤14 字符，≤60 个）")
    with contextlib.redirect_stdout(sys.stderr):
        mp = ak.futures_hq_subscribe_exchange_symbol()
        # AKShare 按这个表替换名称，传入表外代码会让整批 KeyError。
        known = set(mp["code"].astype(str))
        symbols = [s for s in symbols if s in known]
        if not symbols:
            return {"rows": []}
        df = ak.futures_foreign_realtime_sina(symbol=symbols)
    name_to_code = {}
    try:
        for rec in mp.to_dict("records"):
            nm = str(rec.get("symbol") or "").strip()
            cd = str(rec.get("code") or "").strip().upper()
            if nm and cd:
                name_to_code[nm] = cd
    except Exception:
        name_to_code = {}
    out = []
    if df is not None and len(df):
        recs = json.loads(df.to_json(orient="records", force_ascii=False))
        for i, r in enumerate(recs):
            nm = str(r.get("名称") or "").strip()
            code = name_to_code.get(nm)
            if not code and len(recs) == len(symbols):
                code = symbols[i]
            if not code:
                continue
            out.append({
                "code": "hf_" + code, "name": nm,
                "price": r.get("最新价"), "prev_settle": r.get("昨日结算价"),
                "open": r.get("开盘价"), "high": r.get("最高价"), "low": r.get("最低价"),
                "bid": r.get("买价"), "ask": r.get("卖价"), "hold": r.get("持仓量"),
                "time": r.get("行情时间"), "date": r.get("日期"),
            })
    return {"rows": out, "columns": ["code", "name", "price", "prev_settle", "open", "high", "low", "bid", "ask", "hold", "time", "date"]}


def call_us_hist_sina(ak, pd, params):
    """美股历史日K（AKShare stock_us_hist_sina，新浪美股历史数据；R68 usKline 能力 / dsh /api/uskline 数据源）。"""
    symbol = str(params.get("symbol") or "AAPL").strip().upper()
    if not symbol or len(symbol) > 12 or not all(ch.isalnum() or ch in ".-" for ch in symbol):
        raise ValueError("us_hist_sina 需要美股代码（如 AAPL）")
    period = str(params.get("period") or "daily").strip().lower()
    if period not in ("daily", "weekly", "monthly"):
        raise ValueError("us_hist_sina period 须为 daily/weekly/monthly")
    adjust = str(params.get("adjust") or "").strip()
    if adjust not in ("", "qfq", "hfq", "qfq-factor", "hfq-factor"):
        raise ValueError("us_hist_sina adjust 须为空/qfq/hfq/qfq-factor/hfq-factor")
    with contextlib.redirect_stdout(sys.stderr):
        if symbol.startswith("."):
            if symbol not in (".DJI", ".INX", ".IXIC", ".NDX") or period != "daily" or adjust:
                raise ValueError("invalid index or period")
            df = ak.index_us_daily_sina(symbol=symbol)
        else:
            df = ak.stock_us_hist_sina(symbol=symbol, period=period, adjust=adjust)
        if df is not None and "date" in df.columns and "count" in params:
            df = df.sort_values("date").tail(max(1, min(9999, int(params["count"]))))
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_finance_key_indicator_ths(ak, pd, params):
    symbol = str(params.get("symbol") or "600519")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("finance_key_indicator_ths 需要 6 位 A 股证券代码")
    indicator = str(params.get("indicator") or "按报告期")
    if indicator not in ("按报告期", "一季度", "二季度", "三季度", "四季度", "按年度"):
        raise ValueError("finance_key_indicator_ths indicator 须为 按报告期/一季度/二季度/三季度/四季度/按年度")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_financial_key_indicator_ths(symbol=symbol, indicator=indicator)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "report_date" in df.columns:
        df["report_date"] = pd.to_datetime(df["report_date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_etf_spot_ths(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_spot_ths()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for col in ["最新-交易日", "查询日期"]:
        if col in df.columns:
            df[col] = pd.to_datetime(df[col], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_cash_flow_sheet_ths(ak, pd, params):
    return call_ths_sheet(ak, pd, params, ak.stock_cash_flow_sheet_ths)


def call_industry_pe(ak, pd, params):
    symbol = str(params.get("symbol") or "证监会行业分类")
    if symbol not in ("证监会行业分类", "国证行业分类"):
        raise ValueError("industry_pe symbol 须为 证监会行业分类 或 国证行业分类")
    date = str(params.get("date") or "20261218").replace("-", "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("industry_pe 需要 YYYYMMDD 或 YYYY-MM-DD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_industry_pe_ratio_cninfo(symbol=symbol, date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "变动日期" in df.columns:
        df["变动日期"] = pd.to_datetime(df["变动日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_weights(ak, pd, params):
    index = str(params.get("index") or "000300")
    if len(index) != 6 or not index.isdigit():
        raise ValueError("index_weights 需要 6 位指数代码")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.index_stock_cons_weight_csindex(symbol=index)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_new_ipo(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_new_ipo_cninfo()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    for col in ["上市日期", "申购日期", "摇号结果公告日", "中签公告日", "中签缴款日"]:
        if col in df.columns:
            df[col] = pd.to_datetime(df[col], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_southbound_stock_stats(ak, pd, params):
    date = str(params.get("date") or "20261215").replace("-", "")
    if len(date) != 8 or not date.isdigit():
        raise ValueError("southbound_stock_stats 需要 YYYYMMDD 或 YYYY-MM-DD 的 date")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_hsgt_stock_statistics_em(symbol="南向持股", start_date=date, end_date=date)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "持股日期" in df.columns:
        df["持股日期"] = pd.to_datetime(df["持股日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_market_activity(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_market_activity_legu()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_high_low_stats(ak, pd, params):
    universe = str(params.get("universe") or "all")
    if universe not in {"all", "sz50", "hs300", "zz500"}:
        raise ValueError("high_low_stats 的 universe 仅支持 all/sz50/hs300/zz500")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_a_high_low_statistics(symbol=universe)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_market_valuation(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_a_ttm_lyr()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_market_pb(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_a_all_pb()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_pe(ak, pd, params):
    index = str(params.get("index") or "沪深300")
    allowed = {"上证50", "沪深300", "上证380", "创业板50", "中证500", "上证180",
               "深证红利", "深证100", "中证1000", "上证红利", "中证100", "中证800"}
    if index not in allowed:
        raise ValueError("index_pe 的 index 仅支持乐咕乐股指数列表（如 沪深300/上证50/中证500）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_index_pe_lg(symbol=index)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_pb(ak, pd, params):
    index = str(params.get("index") or "沪深300")
    allowed = {"上证50", "沪深300", "上证380", "创业板50", "中证500", "上证180",
               "深证红利", "深证100", "中证1000", "上证红利", "中证100", "中证800"}
    if index not in allowed:
        raise ValueError("index_pb 的 index 仅支持乐咕乐股指数列表（如 沪深300/上证50/中证500）")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_index_pb_lg(symbol=index)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_dividend_yield(ak, pd, params):
    universe = str(params.get("universe") or "上证A股")
    if universe not in {"上证A股", "深证A股", "创业板", "科创板"}:
        raise ValueError("dividend_yield 的 universe 仅支持 上证A股/深证A股/创业板/科创板")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_a_gxl_lg(symbol=universe)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_institution_ratings(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("institution_ratings 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_institute_recommend_detail(symbol=symbol)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "评级日期" in df.columns:
        df["评级日期"] = pd.to_datetime(df["评级日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_rating_summary(ak, pd, params):
    """Sina 综合评级（买入/增持/中性/减持/卖出家数）+ 目标涨幅排名（目标价/评级机构数）按代码合并。"""
    with contextlib.redirect_stdout(sys.stderr):
        ratings = ak.stock_institute_recommend(symbol="股票综合评级")
        targets = ak.stock_institute_recommend(symbol="目标涨幅排名")
    if ratings is None or ratings.empty:
        return {"rows": [], "columns": []}
    def normalize_code_column(df):
        df = df.copy()
        if "股票代码" in df.columns:
            df["股票代码"] = df["股票代码"].astype(str).str.replace(r"\.0$", "", regex=True).str.zfill(6)
        return df
    ratings = normalize_code_column(ratings)
    if targets is not None and not targets.empty:
        targets = normalize_code_column(targets).drop_duplicates(subset=["股票代码"])
        merged = ratings.merge(targets, on="股票代码", how="left", suffixes=("", "_目标"))
        if "股票名称_目标" in merged.columns:
            merged = merged.drop(columns=["股票名称_目标"])
    else:
        merged = ratings
    rows = json.loads(merged.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": [str(c) for c in merged.columns]}


def call_profit_forecast(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("profit_forecast 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_profit_forecast_ths(symbol=symbol, indicator="预测年报每股收益")
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_profit_forecast_net(ak, pd, params):
    symbol = require_symbol(params)
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("profit_forecast_net 需要 6 位 A 股代码作为 symbol")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_profit_forecast_ths(symbol=symbol, indicator="预测年报净利润")
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_esg_rating(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_esg_msci_sina()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "评级日期" in df.columns:
        df["评级日期"] = pd.to_datetime(df["评级日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_fund_holdings(ak, pd, params):
    date = str(params.get("date") or "2026-09-30")
    compact = date.replace("-", "")
    if len(compact) != 8 or not compact.isdigit():
        raise ValueError("fund_holdings 的 date 需为 YYYY-MM-DD 或 YYYYMMDD")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_report_fund_hold(symbol="基金持仓", date=compact)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_fund_holdings_detail(ak, pd, params):
    symbol = str(params.get("symbol") or "008286")
    if len(symbol) != 6 or not symbol.isdigit():
        raise ValueError("fund_holdings_detail 需要 6 位基金代码作为 symbol")
    date = str(params.get("date") or "2026-09-30")
    compact = date.replace("-", "")
    if len(compact) != 8 or not compact.isdigit():
        raise ValueError("fund_holdings_detail 的 date 需为 YYYY-MM-DD 或 YYYYMMDD")
    try:
        with contextlib.redirect_stdout(sys.stderr):
            df = ak.stock_report_fund_hold_detail(symbol=symbol, date=compact)
    except TypeError as exc:
        if "'NoneType' object is not subscriptable" in str(exc):
            return {"rows": [], "columns": []}
        raise
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_buffett_index(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_buffett_index_lg()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_equity_bond_spread(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_ebs_lg()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "日期" in df.columns:
        df["日期"] = pd.to_datetime(df["日期"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_index_list(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.index_stock_info()
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_etf_hist_sina(ak, pd, params):
    symbol = require_symbol(params)
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.fund_etf_hist_sina(symbol=symbol)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_hist_min_sina(ak, pd, params):
    symbol = require_symbol(params)
    period = str(params.get("period") or "5")
    if period not in ("1", "5", "15", "30", "60"):
        raise ValueError("period 只支持 1/5/15/30/60")
    with contextlib.redirect_stdout(sys.stderr):
        df = ak.stock_zh_a_hist_min_sina(symbol=symbol, period=period)
    if df is None:
        return {"rows": [], "columns": []}
    columns = [str(c) for c in df.columns]
    df = df.copy()
    if "day" in df.columns:
        df["day"] = pd.to_datetime(df["day"], errors="coerce").dt.strftime("%Y-%m-%d %H:%M:%S")
    rows = json.loads(df.to_json(orient="records", date_format="iso", force_ascii=False))
    return {"rows": rows, "columns": columns}


def call_sector_list_ths(ak, pd, params):
    rows = []
    with contextlib.redirect_stdout(sys.stderr):
        industry = ak.stock_board_industry_name_ths()
        concept = ak.stock_board_concept_name_ths()
    for df, category in ((industry, "industry"), (concept, "concept")):
        if df is None:
            continue
        for rec in df.to_dict("records"):
            code = str(rec.get("code") or "").strip()
            name = str(rec.get("name") or "").strip()
            if code and name:
                rows.append({"code": code, "name": name, "categories": category})
    return {"rows": rows, "columns": ["code", "name", "categories"]}


def call_search_universe(ak, pd, params):
    rows = []
    seen = set()
    with contextlib.redirect_stdout(sys.stderr):
        stocks = ak.stock_info_a_code_name()
        indices = ak.index_stock_info()
        etfs = ak.fund_etf_category_sina(symbol="ETF基金")
    if stocks is not None:
        for rec in stocks.to_dict("records"):
            code = str(rec.get("code") or "").strip()
            name = str(rec.get("name") or "").strip()
            if not name or len(code) != 6 or not code.isdigit():
                continue
            if code.startswith(("920", "43", "83", "87", "88")):
                prefixed = "bj" + code
            elif code.startswith(("60", "68", "900")):
                prefixed = "sh" + code
            elif code.startswith(("00", "30", "200")):
                prefixed = "sz" + code
            else:
                continue
            if prefixed not in seen:
                seen.add(prefixed)
                rows.append({"code": prefixed, "name": name, "type": "GP-A"})
    if indices is not None:
        for rec in indices.to_dict("records"):
            raw = str(rec.get("index_code") or "").strip()
            name = str(rec.get("display_name") or "").strip()
            if not name or len(raw) != 6 or not raw.isdigit():
                continue
            if raw.startswith("000"):
                prefixed = "sh" + raw
            elif raw.startswith("399"):
                prefixed = "sz" + raw
            else:
                continue
            if prefixed not in seen:
                seen.add(prefixed)
                rows.append({"code": prefixed, "name": name, "type": "ZS"})
    if etfs is not None:
        for rec in etfs.to_dict("records"):
            raw = str(rec.get("代码") or "").strip().lower()
            name = str(rec.get("名称") or "").strip()
            if not name or len(raw) != 8 or raw[:2] not in ("sh", "sz") or not raw[2:].isdigit():
                continue
            if raw not in seen:
                seen.add(raw)
                rows.append({"code": raw, "name": name, "type": "ETF"})
    return {"rows": rows, "columns": ["code", "name", "type"]}


def call_stock_list_sources(ak, pd, params):
    with contextlib.redirect_stdout(sys.stderr):
        base_df = ak.stock_info_a_code_name()
    if base_df is None:
        return {"rows": [], "columns": []}
    base = {}
    for rec in base_df.to_dict("records"):
        code = str(rec.get("code") or "").strip()
        name = str(rec.get("name") or "").strip()
        if len(code) == 6 and code.isdigit() and name:
            base[code] = name
    info = {}

    def put(code, listed, industry, sector):
        code = str(code or "").strip()
        if len(code) != 6 or not code.isdigit():
            return
        cur = info.get(code, {})
        if listed and not cur.get("listedDate"):
            cur["listedDate"] = listed
        if industry and not cur.get("industry"):
            cur["industry"] = industry
        if sector and not cur.get("sector"):
            cur["sector"] = sector
        info[code] = cur

    with contextlib.redirect_stdout(sys.stderr):
        sh_main = ak.stock_info_sh_name_code(symbol="主板A股")
        sh_kc = ak.stock_info_sh_name_code(symbol="科创板")
        sz = ak.stock_info_sz_name_code(symbol="A股列表")
        bj = ak.stock_info_bj_name_code()
    for df, sector in ((sh_main, "主板"), (sh_kc, "科创板")):
        if df is None:
            continue
        for rec in df.to_dict("records"):
            listed = str(rec.get("上市日期") or "")[:10]
            put(rec.get("证券代码"), listed if len(listed) == 10 else None, None, sector)
    if sz is not None:
        for rec in sz.to_dict("records"):
            listed = str(rec.get("A股上市日期") or "")[:10]
            industry = str(rec.get("所属行业") or "").strip() or None
            sector = str(rec.get("板块") or "").strip() or None
            put(rec.get("A股代码"), listed if len(listed) == 10 else None, industry, sector)
    if bj is not None:
        for rec in bj.to_dict("records"):
            listed = str(rec.get("上市日期") or "")[:10]
            industry = str(rec.get("所属行业") or "").strip() or None
            put(rec.get("证券代码"), listed if len(listed) == 10 else None, industry, "北交所")
    rows = []
    for code, name in base.items():
        if code.startswith(("920", "43", "83", "87", "88")):
            market = "bj"
        elif code.startswith(("60", "68", "900")):
            market = "sh"
        elif code.startswith(("00", "30", "200")):
            market = "sz"
        else:
            continue
        ex = info.get(code, {})
        rows.append({
            "code": market + code,
            "name": name,
            "market": market,
            "listedDate": ex.get("listedDate"),
            "industry": ex.get("industry"),
            "sector": ex.get("sector"),
        })
    return {"rows": rows, "columns": ["code", "name", "market", "listedDate", "industry", "sector"]}


def main():
    try:
        request = json.load(sys.stdin)
    except Exception as exc:
        emit({"ok": False, "error": {"code": "INVALID_INPUT", "message": f"无法解析请求 JSON：{type(exc).__name__}"}})
        return 0
    if not isinstance(request, dict) or request.get("action") not in ALLOWED_ACTIONS:
        emit({"ok": False, "error": {"code": "UNSUPPORTED_ACTION", "message": "仅支持 action=hist_tx / financial_abstract / fund_flow_individual / lhb_detail / macro_basic / global_news / sector_summary / hot_rank / trade_calendar / shareholder_count / top_shareholders / dividend_detail / suspension_list / index_constituents / repurchase_list / block_trade_detail / limit_up_pool / broken_board_pool / restricted_release_queue / ipo_review_list / lhb_agency_list / lhb_active_seats_list / lhb_stock_seats / lhb_seat_rank / research_report_list / china_bond_yield / china_us_yield_list / lhb_stock_statistic / lhb_trader_statistic / notice_report_list / limit_down_pool / strong_pool / previous_limit_up_pool / company_profile / business_composition / etf_spot / convertible_bond_spot / convertible_bond_list / share_capital / valuation_baidu / controller_holdings / a_share_spot / concept_summary / board_index / earnings_forecast / disclosure_schedule / earnings_express / earnings_report / equity_pledge / equity_pledge_detail / management_holdings / management_holdings_bse / management_holdings_ths / institutional_research / institutional_research_detail / margin_trading / margin_summary / northbound_flow / southbound_flow / northbound_holdings / northbound_holdings_detail / etf_shares / index_weights / new_ipo / southbound_stock_stats / market_activity / high_low_stats / market_valuation / market_pb / index_pe / index_pb / dividend_yield / institution_ratings / profit_forecast / profit_forecast_net / esg_rating / fund_holdings / fund_holdings_detail / buffett_index / equity_bond_spread"}})
        return 0
    params = request.get("params") if isinstance(request.get("params"), dict) else {}
    try:
        import pandas as pd
        import akshare as ak
    except Exception as exc:
        emit({"ok": False, "error": {"code": "AKSHARE_IMPORT_FAILED", "message": f"无法导入 AKShare：{type(exc).__name__}: {exc}"}})
        return 0
    action = request.get("action")
    egress_client = None
    try:
        if akshare_egress.load_config() is not None:
            egress_client = akshare_egress.install()
    except Exception as exc:
        emit({
            "ok": False,
            "error": {
                "code": "AKSHARE_EGRESS_INIT_FAILED",
                "message": f"Egress Pool 初始化失败：{type(exc).__name__}: {str(exc)[:300]}",
            },
        })
        return 0
    try:
        if action == HIST_ACTION:
            result = call_hist_tx(ak, pd, params)
            source = "akshare.stock_zh_a_hist_tx"
            symbol = params.get("symbol")
        elif action == HIST_SINA_ACTION:
            result = call_hist_sina(ak, pd, params)
            source = "akshare.stock_zh_a_hist_sina"
            symbol = params.get("symbol")
        elif action == FINANCE_ANALYSIS_EM_ACTION:
            result = call_financial_analysis_em(ak, pd, params)
            source = "akshare.stock_financial_analysis_indicator_em"
            symbol = params.get("symbol")
        elif action == FINANCE_ACTION:
            result = call_financial_abstract(ak, pd, params)
            source = "akshare.stock_financial_abstract"
            symbol = params.get("symbol")
        elif action == FUNDFLOW_ACTION:
            result = call_fund_flow_individual(ak, pd, params)
            source = "akshare.stock_fund_flow_individual_hist_em"
            symbol = params.get("symbol")
        elif action == FUND_FLOW_MINUTE_ACTION:
            result = call_fund_flow_minute(ak, pd, params)
            source = "eastmoney.push2.fflow.kline.klt1"
            symbol = params.get("code")
        elif action == FUND_FLOW_BATCH_ACTION:
            result = call_fund_flow_batch(ak, pd, params)
            source = "eastmoney.push2.ulist.fundflow"
            symbol = None
        elif action == LHB_ACTION:
            result = call_lhb_detail(ak, pd, params)
            source = "akshare.stock_lhb_detail_em"
            symbol = None
        elif action == LHB_SINA_ACTION:
            result = call_lhb_detail_sina(ak, pd, params)
            source = "akshare.stock_lhb_detail_daily_sina"
            symbol = None
        elif action == MACRO_ACTION:
            result = call_macro_basic(ak, pd, params)
            source = (
                "akshare.macro_china_gdp+macro_china_cpi+macro_china_pmi+macro_china_ppi"
                "+macro_china_money_supply_em+macro_china_new_financial_credit"
                "+interest_rate_lpr_em+macro_china_fiscal_revenue+macro_china_national_tax_receipts"
                "+macro_china_fixed_asset_investment+macro_china_consumer_goods_retail"
                "+macro_china_industrial_value_added"
            )
            symbol = None
        elif action == NEWS_ACTION:
            result = call_global_news(ak, pd, params)
            source = "akshare.stock_news_global_em"
            symbol = None
        elif action == NEWS_THS_ACTION:
            result = call_global_news_ths(ak, pd, params)
            source = "akshare.stock_news_global_ths"
            symbol = None
        elif action == SECTOR_ACTION:
            result = call_sector_summary(ak, pd, params)
            source = "akshare.stock_board_industry_summary_ths+name_ths"
            symbol = None
        elif action == SECTOR_FUND_FLOW_ACTION:
            result = call_sector_fund_flow(ak, pd, params)
            source = "akshare.stock_fund_flow_industry_ths"
            symbol = None
        elif action == BIG_DEAL_THS_ACTION:
            result = call_big_deal_ths(ak, pd, params)
            source = "akshare.stock_fund_flow_big_deal_ths"
            symbol = None
        elif action == FUND_FLOW_INDIVIDUAL_THS_ACTION:
            result = call_fund_flow_individual_ths(ak, pd, params)
            source = "akshare.stock_fund_flow_individual_ths"
            symbol = None
        elif action == TICK_TX_ACTION:
            result = call_tick_tx(ak, pd, params)
            source = "akshare.stock_zh_a_tick_tx"
            symbol = None
        elif action == FUND_INFO_THS_ACTION:
            result = call_fund_info_ths(ak, pd, params)
            source = "akshare.fund_info_ths"
            symbol = None
        elif action == ETF_HOLDINGS_TX_ACTION:
            result = call_etf_holdings_tx(ak, pd, params)
            source = "akshare.fund_etf_holdings_tx"
            symbol = None
        elif action == INDEX_KLINE_SINA_ACTION:
            result = call_index_kline_sina(ak, pd, params)
            source = "akshare.index_zh_daily_sina"
            symbol = str(params.get("symbol") or "sh000300")
        elif action == ETF_NAV_HISTORY_ACTION:
            result = call_etf_nav_history(ak, pd, params)
            source = "akshare.fund_open_fund_info_em"
            symbol = str(params.get("symbol") or "510300")
        elif action == SECTOR_SINA_ACTION:
            result = call_sector_spot_sina(ak, pd, params)
            source = "akshare.stock_sector_spot(indicator=新浪行业)"
            symbol = None
        elif action == TRADE_CALENDAR_ACTION:
            result = call_trade_calendar(ak, pd, params)
            source = "akshare.calendar_trade_date_hist_sina"
            symbol = None
        elif action == SHAREHOLDER_COUNT_ACTION:
            result = call_shareholder_count(ak, pd, params)
            source = "akshare.stock_zh_a_gdhs_detail_em"
            symbol = params.get("symbol")
        elif action == SHAREHOLDER_COUNT_CNINFO_ACTION:
            result = call_shareholder_count_cninfo(ak, pd, params)
            source = "akshare.stock_hold_num_cninfo"
            symbol = params.get("date")
        elif action == TOP_SHAREHOLDERS_ACTION:
            result = call_top_shareholders(ak, pd, params)
            source = "akshare.stock_gdfx_top_10_em+stock_gdfx_free_top_10_em"
            symbol = params.get("symbol")
        elif action == TOP_SHAREHOLDERS_SINA_ACTION:
            result = call_top_shareholders_sina(ak, pd, params)
            source = "akshare.stock_main_stock_holder"
            symbol = require_symbol(params)
        elif action == DIVIDEND_DETAIL_ACTION:
            result = call_dividend_detail(ak, pd, params)
            source = "akshare.stock_fhps_detail_em"
            symbol = params.get("symbol")
        elif action == DIVIDEND_CNINFO_ACTION:
            result = call_dividend_cninfo(ak, pd, params)
            source = "akshare.stock_dividend_cninfo"
            symbol = params.get("symbol")
        elif action == SUSPENSION_LIST_ACTION:
            result = call_suspension_list(ak, pd, params)
            source = "akshare.stock_tfp_em"
            symbol = None
        elif action == INDEX_CONSTITUENT_ACTION:
            result = call_index_constituents(ak, pd, params)
            source = "akshare.index_stock_cons_sina"
            symbol = params.get("symbol")
        elif action == INDEX_CONSTITUENT_CSINDEX_ACTION:
            result = call_index_constituents_csindex(ak, pd, params)
            source = "akshare.index_stock_cons_csindex"
            symbol = params.get("symbol")
        elif action == REPURCHASE_LIST_ACTION:
            result = call_repurchase_list(ak, pd, params)
            source = "akshare.stock_repurchase_em"
            symbol = None
        elif action == BLOCK_TRADE_ACTION:
            result = call_block_trade_detail(ak, pd, params)
            source = "akshare.stock_dzjy_detail_em"
            symbol = params.get("symbol")
        elif action == LIMIT_UP_POOL_ACTION:
            result = call_limit_up_pool(ak, pd, params)
            source = "akshare.stock_zt_pool_em"
            symbol = None
        elif action == BROKEN_BOARD_ACTION:
            result = call_broken_board_pool(ak, pd, params)
            source = "akshare.stock_zt_pool_zbgc_em"
            symbol = None
        elif action == RESTRICTED_RELEASE_ACTION:
            result = call_restricted_release_queue(ak, pd, params)
            source = "akshare.stock_restricted_release_queue_em"
            symbol = params.get("symbol")
        elif action == IPO_REVIEW_LIST_ACTION:
            result = call_ipo_review_list(ak, pd, params)
            source = "akshare.stock_ipo_review_em"
            symbol = None
        elif action == LHB_AGENCY_LIST_ACTION:
            result = call_lhb_agency_list(ak, pd, params)
            source = "akshare.stock_lhb_jgmmtj_em"
            symbol = None
        elif action == LHB_ACTIVE_SEATS_ACTION:
            result = call_lhb_active_seats_list(ak, pd, params)
            source = "akshare.stock_lhb_hyyyb_em"
            symbol = None
        elif action == LHB_STOCK_SEATS_ACTION:
            result = call_lhb_stock_seats(ak, pd, params)
            source = "akshare.stock_lhb_stock_detail_em"
            symbol = params.get("symbol")
        elif action == LHB_SEAT_RANK_ACTION:
            result = call_lhb_seat_rank(ak, pd, params)
            source = "akshare.stock_lhb_yybph_em"
            symbol = None
        elif action == RESEARCH_REPORT_ACTION:
            result = call_research_report_list(ak, pd, params)
            source = "akshare.stock_research_report_em"
            symbol = params.get("symbol")
        elif action == CHINA_BOND_YIELD_ACTION:
            result = call_china_bond_yield(ak, pd, params)
            source = "akshare.bond_china_yield"
            symbol = None
        elif action == CHINA_US_YIELD_ACTION:
            result = call_china_us_yield_list(ak, pd, params)
            source = "akshare.bond_zh_us_yield_em"
            symbol = None
        elif action == LHB_STOCK_STATS_ACTION:
            result = call_lhb_stock_statistic(ak, pd, params)
            source = "akshare.stock_lhb_jgstatistic_em"
            symbol = None
        elif action == LHB_TRADER_STATS_ACTION:
            result = call_lhb_trader_statistic(ak, pd, params)
            source = "akshare.stock_lhb_traderstatistic_em"
            symbol = None
        elif action == NOTICE_REPORT_ACTION:
            result = call_notice_report_list(ak, pd, params)
            source = "akshare.stock_notice_report"
            symbol = None
        elif action == ANNOUNCEMENT_CNINFO_ACTION:
            result = call_announcement_cninfo(ak, pd, params)
            source = "akshare.stock_zh_a_disclosure_report_cninfo"
            symbol = require_symbol(params)
        elif action == LIMIT_DOWN_POOL_ACTION:
            result = call_limit_down_pool(ak, pd, params)
            source = "akshare.stock_zt_pool_dtgc_em"
            symbol = None
        elif action == STRONG_POOL_ACTION:
            result = call_strong_pool(ak, pd, params)
            source = "akshare.stock_zt_pool_strong_em"
            symbol = None
        elif action == PREVIOUS_LIMIT_UP_POOL_ACTION:
            result = call_previous_limit_up_pool(ak, pd, params)
            source = "akshare.stock_zt_pool_previous_em"
            symbol = None
        elif action == COMPANY_PROFILE_ACTION:
            result = call_company_profile(ak, pd, params)
            source = "akshare.stock_profile_cninfo"
            symbol = require_symbol(params)
        elif action == BUSINESS_COMPOSITION_ACTION:
            result = call_business_composition(ak, pd, params)
            source = "akshare.stock_zygc_em"
            symbol = require_symbol(params)
        elif action == ETF_SPOT_ACTION:
            result = call_etf_spot(ak, pd, params)
            source = "akshare.fund_etf_category_sina"
            symbol = None
        elif action == CONVERTIBLE_BOND_SPOT_ACTION:
            result = call_convertible_bond_spot(ak, pd, params)
            source = "akshare.bond_cb_realtime_sina"
            symbol = None
        elif action == CONVERTIBLE_BOND_LIST_ACTION:
            result = call_convertible_bond_list(ak, pd, params)
            source = "akshare.bond_cb_list_em"
            symbol = None
        elif action == SHARE_CAPITAL_ACTION:
            result = call_share_capital(ak, pd, params)
            source = "akshare.stock_share_change_cninfo"
            symbol = require_symbol(params)
        elif action == VALUATION_BAIDU_ACTION:
            result = call_valuation_baidu(ak, pd, params)
            source = "akshare.stock_zh_valuation_baidu"
            symbol = require_symbol(params)
        elif action == CONTROLLER_HOLDINGS_ACTION:
            result = call_controller_holdings(ak, pd, params)
            source = "akshare.stock_hold_control_cninfo"
            symbol = None
        elif action == FLOW_RANK_ACTION:
            with contextlib.redirect_stdout(sys.stderr):
                df = ak.stock_fund_flow_individual_rank_em(indicator="今日")
            result = {"rows": json.loads(df.to_json(orient="records", force_ascii=False))}
            source = "akshare.stock_fund_flow_individual_rank_em"
            symbol = None
        elif action == A_SHARE_TX_ACTION:
            with contextlib.redirect_stdout(sys.stderr):
                df = ak.stock_zh_a_spot_tx()
            result = {"rows": json.loads(df.to_json(orient="records", force_ascii=False))}
            source = "akshare.stock_zh_a_spot_tx"
            symbol = None
        elif action == A_SHARE_SPOT_ACTION:
            result = call_a_share_spot(ak, pd, params)
            source = "akshare.stock_zh_a_spot_sina"
            symbol = None
        elif action == CONCEPT_SUMMARY_ACTION:
            result = call_concept_summary(ak, pd, params)
            source = "akshare.stock_board_concept_summary_ths"
            symbol = None
        elif action == BOARD_INDEX_ACTION:
            result = call_board_index(ak, pd, params)
            source = "akshare.stock_board_industry_index_ths" if str(params.get("board_type") or "industry") == "industry" else "akshare.stock_board_concept_index_ths"
            symbol = None
        elif action == EARNINGS_FORECAST_ACTION:
            result = call_earnings_forecast(ak, pd, params)
            source = "akshare.stock_yjyg_em"
            symbol = None
        elif action == DISCLOSURE_SCHEDULE_ACTION:
            result = call_disclosure_schedule(ak, pd, params)
            source = "akshare.stock_yysj_em"
            symbol = None
        elif action == EARNINGS_EXPRESS_ACTION:
            result = call_earnings_express(ak, pd, params)
            source = "akshare.stock_yjkb_em"
            symbol = None
        elif action == EARNINGS_REPORT_ACTION:
            result = call_earnings_report(ak, pd, params)
            source = "akshare.stock_yjbb_em"
            symbol = None
        elif action == EQUITY_PLEDGE_ACTION:
            result = call_equity_pledge(ak, pd, params)
            source = "akshare.stock_gpzy_profile_em"
            symbol = None
        elif action == EQUITY_PLEDGE_DETAIL_ACTION:
            result = call_equity_pledge_detail(ak, pd, params)
            source = "akshare.stock_gpzy_individual_pledge_ratio_detail_em"
            symbol = require_symbol(params)
        elif action == MANAGEMENT_HOLDINGS_ACTION:
            result = call_management_holdings(ak, pd, params)
            source = "akshare.stock_share_hold_change_sse"
            symbol = require_symbol(params)
        elif action == MANAGEMENT_HOLDINGS_BSE_ACTION:
            result = call_management_holdings_bse(ak, pd, params)
            source = "akshare.stock_share_hold_change_bse"
            symbol = require_symbol(params)
        elif action == MANAGEMENT_HOLDINGS_THS_ACTION:
            result = call_management_holdings_ths(ak, pd, params)
            source = "akshare.stock_management_change_ths"
            symbol = require_symbol(params)
        elif action == INSTITUTIONAL_RESEARCH_ACTION:
            result = call_institutional_research(ak, pd, params)
            source = "akshare.stock_jgdy_tj_em"
            symbol = None
        elif action == INSTITUTIONAL_RESEARCH_DETAIL_ACTION:
            result = call_institutional_research_detail(ak, pd, params)
            source = "akshare.stock_jgdy_detail_em"
            symbol = None
        elif action == MARGIN_TRADING_ACTION:
            result = call_margin_trading(ak, pd, params)
            source = "akshare.stock_margin_detail_sse"
            symbol = None
        elif action == MARGIN_SUMMARY_ACTION:
            result = call_margin_summary(ak, pd, params)
            source = "akshare.stock_margin_sse"
            symbol = None
        elif action == NORTHBOUND_FLOW_ACTION:
            result = call_northbound_flow(ak, pd, params)
            source = "akshare.stock_hsgt_hist_em"
            symbol = "北向资金"
        elif action == SOUTHBOUND_FLOW_ACTION:
            result = call_southbound_flow(ak, pd, params)
            source = "akshare.stock_hsgt_hist_em"
            symbol = "南向资金"
        elif action == NORTHBOUND_HOLDINGS_ACTION:
            result = call_northbound_holdings(ak, pd, params)
            source = "akshare.stock_hsgt_individual_em"
            symbol = require_symbol(params)
        elif action == NORTHBOUND_HOLDINGS_DETAIL_ACTION:
            result = call_northbound_holdings_detail(ak, pd, params)
            source = "akshare.stock_hsgt_individual_detail_em"
            symbol = require_symbol(params)
        elif action == ETF_SHARES_ACTION:
            result = call_etf_shares(ak, pd, params)
            source = "akshare.fund_etf_scale_sse"
            symbol = None
        elif action == INDUSTRY_PE_ACTION:
            result = call_industry_pe(ak, pd, params)
            source = "akshare.stock_industry_pe_ratio_cninfo"
            symbol = None
        elif action == PROFIT_SHEET_THS_ACTION:
            result = call_profit_sheet_ths(ak, pd, params)
            source = "akshare.stock_profit_sheet_ths"
            symbol = str(params.get("symbol") or "600519")
        elif action == BALANCE_SHEET_THS_ACTION:
            result = call_balance_sheet_ths(ak, pd, params)
            source = "akshare.stock_balance_sheet_ths"
            symbol = str(params.get("symbol") or "600519")
        elif action == CASH_FLOW_SHEET_THS_ACTION:
            result = call_cash_flow_sheet_ths(ak, pd, params)
            source = "akshare.stock_cash_flow_sheet_ths"
            symbol = str(params.get("symbol") or "600519")
        elif action == ETF_PCF_ACTION:
            result = call_etf_pcf(ak, pd, params)
            source = "akshare.fund_etf_pcf"
            symbol = str(params.get("symbol") or "510300")
        elif action == FINANCE_INDICATOR_ACTION:
            result = call_finance_indicator(ak, pd, params)
            source = "akshare.stock_financial_analysis_indicator"
            symbol = str(params.get("symbol") or "600519")
        elif action == ETF_SPOT_THS_ACTION:
            result = call_etf_spot_ths(ak, pd, params)
            source = "akshare.fund_etf_spot_ths"
            symbol = None
        elif action == FINANCE_KEY_INDICATOR_THS_ACTION:
            result = call_finance_key_indicator_ths(ak, pd, params)
            source = "akshare.stock_financial_key_indicator_ths"
            symbol = str(params.get("symbol") or "600519")
        elif action == US_HIST_SINA_ACTION:
            result = call_us_hist_sina(ak, pd, params)
            source = "akshare.index_us_daily_sina" if str(params.get("symbol", "")).startswith(".") else "akshare.stock_us_hist_sina"
            symbol = str(params.get("symbol") or "AAPL")
        elif action == "futures_zh_treasury":
            result = call_futures_zh_treasury(ak, params)
            source = "akshare.futures_zh_contract_realtime_sina+futures_hist_daily_cffex"
            symbol = None
        elif action == "futures_zh_listing":
            result = call_futures_zh_listing(ak, params)
            source = "akshare.futures_zh_realtime_sina"
            symbol = None
        elif action == "futures_daily":
            import re
            code = str(params.get("code", ""))
            count = int(params.get("count", 500))
            if not re.fullmatch(r"(hf|nf)_[A-Z0-9]{1,14}", code) or not 1 <= count <= 2000:
                raise ValueError("invalid futures code or count")
            symbol = code[3:]
            fn = ak.futures_foreign_hist_sina if code.startswith("hf_") else ak.futures_zh_daily_sina
            source = "akshare." + fn.__name__
            df = fn(symbol=symbol).rename(columns=dict(d="date", o="open", h="high", l="low", c="close", v="volume"))
            df["date"] = pd.to_datetime(df["date"], errors="coerce").dt.strftime("%Y-%m-%d")
            df = df.dropna(subset=["date"]).drop_duplicates("date", keep="last").sort_values("date").tail(count)
            result = {"columns": list(df.columns), "rows": json.loads(df.to_json(orient="records"))}
        elif action == FUTURES_FOREIGN_SINA_ACTION:
            result = call_futures_foreign_sina(ak, pd, params)
            source = "akshare.futures_foreign_realtime_sina"
            symbol = None
        elif action == INDEX_WEIGHTS_ACTION:
            result = call_index_weights(ak, pd, params)
            source = "akshare.index_stock_cons_weight_csindex"
            symbol = str(params.get("index") or "000300")
        elif action == NEW_IPO_ACTION:
            result = call_new_ipo(ak, pd, params)
            source = "akshare.stock_new_ipo_cninfo"
            symbol = None
        elif action == SOUTHBOUND_STOCK_STATS_ACTION:
            result = call_southbound_stock_stats(ak, pd, params)
            source = "akshare.stock_hsgt_stock_statistics_em"
            symbol = "南向持股"
        elif action == MARKET_ACTIVITY_ACTION:
            result = call_market_activity(ak, pd, params)
            source = "akshare.stock_market_activity_legu"
            symbol = None
        elif action == HIGH_LOW_STATS_ACTION:
            result = call_high_low_stats(ak, pd, params)
            source = "akshare.stock_a_high_low_statistics"
            symbol = str(params.get("universe") or "all")
        elif action == MARKET_VALUATION_ACTION:
            result = call_market_valuation(ak, pd, params)
            source = "akshare.stock_a_ttm_lyr"
            symbol = None
        elif action == MARKET_PB_ACTION:
            result = call_market_pb(ak, pd, params)
            source = "akshare.stock_a_all_pb"
            symbol = None
        elif action == INDEX_PE_ACTION:
            result = call_index_pe(ak, pd, params)
            source = "akshare.stock_index_pe_lg"
            symbol = str(params.get("index") or "沪深300")
        elif action == INDEX_PB_ACTION:
            result = call_index_pb(ak, pd, params)
            source = "akshare.stock_index_pb_lg"
            symbol = str(params.get("index") or "沪深300")
        elif action == DIVIDEND_YIELD_ACTION:
            result = call_dividend_yield(ak, pd, params)
            source = "akshare.stock_a_gxl_lg"
            symbol = str(params.get("universe") or "上证A股")
        elif action == INSTITUTION_RATINGS_ACTION:
            result = call_institution_ratings(ak, pd, params)
            source = "akshare.stock_institute_recommend_detail"
            symbol = require_symbol(params)
        elif action == RATING_SUMMARY_ACTION:
            result = call_rating_summary(ak, pd, params)
            source = "akshare.stock_institute_recommend"
            symbol = None
        elif action == PROFIT_FORECAST_ACTION:
            result = call_profit_forecast(ak, pd, params)
            source = "akshare.stock_profit_forecast_ths"
            symbol = require_symbol(params)
        elif action == PROFIT_FORECAST_NET_ACTION:
            result = call_profit_forecast_net(ak, pd, params)
            source = "akshare.stock_profit_forecast_ths"
            symbol = require_symbol(params)
        elif action == ESG_RATING_ACTION:
            result = call_esg_rating(ak, pd, params)
            source = "akshare.stock_esg_msci_sina"
            symbol = None
        elif action == FUND_HOLDINGS_ACTION:
            result = call_fund_holdings(ak, pd, params)
            source = "akshare.stock_report_fund_hold"
            symbol = None
        elif action == FUND_HOLDINGS_DETAIL_ACTION:
            result = call_fund_holdings_detail(ak, pd, params)
            source = "akshare.stock_report_fund_hold_detail"
            symbol = str(params.get("symbol") or "008286")
        elif action == BUFFETT_INDEX_ACTION:
            result = call_buffett_index(ak, pd, params)
            source = "akshare.stock_buffett_index_lg"
            symbol = None
        elif action == EQUITY_BOND_SPREAD_ACTION:
            result = call_equity_bond_spread(ak, pd, params)
            source = "akshare.stock_ebs_lg"
            symbol = None
        elif action == INDEX_LIST_ACTION:
            result = call_index_list(ak, pd, params)
            source = "akshare.index_stock_info"
            symbol = None
        elif action == ETF_HIST_SINA_ACTION:
            result = call_etf_hist_sina(ak, pd, params)
            source = "akshare.fund_etf_hist_sina"
            symbol = str(params.get("symbol") or "")
        elif action == HIST_MIN_SINA_ACTION:
            result = call_hist_min_sina(ak, pd, params)
            source = "akshare.stock_zh_a_hist_min_sina"
            symbol = str(params.get("symbol") or "")
        elif action == SECTOR_LIST_THS_ACTION:
            result = call_sector_list_ths(ak, pd, params)
            source = "akshare.stock_board_industry_name_ths+stock_board_concept_name_ths"
            symbol = None
        elif action == SEARCH_UNIVERSE_ACTION:
            result = call_search_universe(ak, pd, params)
            source = "akshare.stock_info_a_code_name+index_stock_info+fund_etf_category_sina"
            symbol = None
        elif action == STOCK_LIST_SOURCES_ACTION:
            result = call_stock_list_sources(ak, pd, params)
            source = "akshare.stock_info_a_code_name+stock_info_sh_name_code+stock_info_sz_name_code+stock_info_bj_name_code"
            symbol = None
        else:
            result = call_hot_rank(ak, pd, params)
            source = "akshare.stock_hot_rank_em"
            symbol = None
        payload = {
            "ok": True,
            "source": source,
            "akshare_version": getattr(ak, "__version__", "unknown"),
            "symbol": symbol,
        }
        payload.update(result)
        emit(payload)
    except Exception as exc:
        code = "AKSHARE_CALL_FAILED"
        message = f"{type(exc).__name__}: {str(exc)[:600]}"
        if egress_client is not None:
            if isinstance(exc, akshare_egress.EgressPoolUnavailable):
                code = "AKSHARE_EGRESS_UNAVAILABLE"
                message = str(exc)[:600] or "Egress Pool 暂时无可用节点"
            elif akshare_egress.is_rate_limit_exception(exc):
                egress_client.report_last_rate_limit(type(exc).__name__)
        error = {"code": code, "message": message}
        if isinstance(exc, akshare_egress.EgressPoolUnavailable) and exc.retry_after_seconds:
            error["retry_after_seconds"] = exc.retry_after_seconds
        emit({"ok": False, "error": error})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
