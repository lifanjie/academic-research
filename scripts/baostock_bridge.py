#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BaoStock 受控 bridge（白名单 action：kline_history / valuation_history / stock_basic / stock_industry / trade_dates / index_stocks / profit_data / growth_data / forecast_report / express_report / kline_minute）。

请求 JSON 从 stdin 读取；结果 JSON 写到 stdout（baostock 的打印重定向到 stderr）。
不拼接 shell、不重试、不并发（串行、最小间隔与每日预算由 Node 侧 src/baostock_bridge.js 控制）。
"""

import contextlib
import json
import re
import sys

import baostock as bs

ALLOWED_ACTIONS = {"kline_history", "valuation_history", "stock_basic", "stock_basic_all", "stock_industry", "trade_dates", "index_stocks", "profit_data", "growth_data", "balance_data", "dupont_data", "forecast_report", "express_report", "kline_minute"}
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CODE_RE = re.compile(r"^(sh|sz|bj)\.\d{6}$")
KLINE_FIELDS = "date,code,open,high,low,close,preclose,volume,amount,adjustflag,turn,tradestatus,pctChg"
VALUATION_FIELDS = "date,code,peTTM,pbMRQ,psTTM,pcfNcfTTM"
MINUTE_FIELDS = "date,time,code,open,high,low,close,volume,amount,adjustflag"
# BaoStock 分钟线仅支持 5/15/30/60；frequency=1/2/3 实测返回 10004012「请求数据类型不正确」。
MINUTE_PERIODS = ("5", "15", "30", "60")


class BridgeError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.message = message


def _quiet(fn, *args, **kwargs):
    with contextlib.redirect_stdout(sys.stderr):
        return fn(*args, **kwargs)


def _check(rs, what):
    code = str(getattr(rs, "error_code", "0") or "0")
    msg = str(getattr(rs, "error_msg", "") or "")
    if code != "0":
        text = f"{what}: error_code={code} {msg}".strip()
        if code == "10001011" or "黑名单" in msg:
            raise BridgeError("BAOSTOCK_BLACKLISTED", text)
        raise BridgeError("BAOSTOCK_QUERY_FAILED", text)


def _rows(rs):
    out = []
    while True:
        _check(rs, "query")
        if not rs.next():
            break
        out.append(rs.get_row_data())
    return out


def _validate_range(params):
    start = str(params.get("start_date") or "")
    end = str(params.get("end_date") or "")
    if not DATE_RE.match(start) or not DATE_RE.match(end):
        raise BridgeError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD")
    if start > end:
        raise BridgeError("INVALID_PARAM", "start_date 不能晚于 end_date")
    return start, end


def _kline_history(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "kline_history 需要形如 sh.600519 的 code")
    start, end = _validate_range(params)
    frequency = str(params.get("frequency") or "d").lower()
    if frequency not in ("d", "w", "m"):
        raise BridgeError("INVALID_PARAM", "frequency 只支持 d/w/m")
    adjustflag = str(params.get("adjustflag") or "2")
    if adjustflag not in ("1", "2", "3"):
        raise BridgeError("INVALID_PARAM", "adjustflag 只支持 1(后复权)/2(前复权)/3(不复权)")
    rs = _quiet(
        bs.query_history_k_data_plus,
        code,
        KLINE_FIELDS,
        start_date=start,
        end_date=end,
        frequency=frequency,
        adjustflag=adjustflag,
    )
    _check(rs, "query_history_k_data_plus")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _kline_minute(params):
    """分钟线（failover-only 备用通道，独立于 kline_history，不放宽其 d/w/m 限制）。

    约束：
    - period 仅 5/15/30/60；BaoStock 不支持 1 分钟（frequency=1 实测 10004012），故在 bridge 层显式拒绝，
      避免上游返回「请求数据类型不正确」被误读为「无数据」。
    - code 仅 sh/sz；北交所（bj.*）实测返回 10004011「股票代码未标识sh或sz」，此处显式拒绝，
      避免静默空结果。
    - adjustflag 固定 3（不复权）：分钟线无复权口径，与主通道新浪分钟线一致。
    """
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "kline_minute 需要形如 sh.600519 的 code")
    if code.startswith("bj."):
        # 北交所实测 10004011「股票代码未标识sh或sz」。不用 INVALID_PARAM（同上，避免中断 failover 链）。
        raise BridgeError("UNSUPPORTED_MARKET", "BaoStock 分钟线不支持北交所（bj.*）：实测返回 10004011「股票代码未标识sh或sz」；请由其他源提供")
    start, end = _validate_range(params)
    period = str(params.get("period") or "5").strip()
    if period == "1":
        # 契约允许 period=1，但 BaoStock 不提供 1 分钟线。不用 INVALID_PARAM：
        # source_router 的 NON_RETRYABLE 含 INVALID_PARAM，会中断整条 failover 链、阻止其他源被尝试。
        raise BridgeError("UNSUPPORTED_PERIOD", "BaoStock 分钟线不提供 1 分钟（frequency=1 实测返回 10004012「请求数据类型不正确」）；请由其他源提供")
    if period not in MINUTE_PERIODS:
        raise BridgeError("INVALID_PARAM", f"kline_minute period 只支持 {'/'.join(MINUTE_PERIODS)}")
    rs = _quiet(
        bs.query_history_k_data_plus,
        code,
        MINUTE_FIELDS,
        start_date=start,
        end_date=end,
        frequency=period,
        adjustflag="3",
    )
    _check(rs, "query_history_k_data_plus(minute)")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _trade_dates(params):
    start, end = _validate_range(params)
    rs = _quiet(bs.query_trade_dates, start_date=start, end_date=end)
    _check(rs, "query_trade_dates")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _valuation_history(params):
    """估值日频序列（降级备用）：仅 date/code/peTTM/pbMRQ/psTTM/pcfNcfTTM（不复权口径）。"""
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "valuation_history 需要形如 sh.600519 的 code")
    start, end = _validate_range(params)
    rs = _quiet(
        bs.query_history_k_data_plus,
        code,
        VALUATION_FIELDS,
        start_date=start,
        end_date=end,
        frequency="d",
        adjustflag="3",
    )
    _check(rs, "query_history_k_data_plus(valuation)")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _stock_basic(params):
    """证券基本资料（降级备用）：BaoStock 仅返回 code/code_name/ipoDate/outDate/type/status。"""
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "stock_basic 需要形如 sh.600519 的 code")
    rs = _quiet(bs.query_stock_basic, code=code)
    _check(rs, "query_stock_basic")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _stock_basic_all(params):
    """全量证券基本资料（含退市证券）：仅用于历史研究证券主数据，不用于实时列表。"""
    rs = _quiet(bs.query_stock_basic)
    _check(rs, "query_stock_basic(all)")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _stock_industry(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "stock_industry 需要形如 sh.600519 的 code")
    rs = _quiet(bs.query_stock_industry, code=code)
    _check(rs, "query_stock_industry")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _index_stocks(params):
    """指数成分名单（仅名单，无行情快照）：沪深300 / 中证500 / 上证50。"""
    index = str(params.get("index") or "").strip().lower()
    if index in ("hs300", "sh000300", "sh.000300", "000300"):
        fn = bs.query_hs300_stocks
    elif index in ("zz500", "sh000905", "sh.000905", "000905"):
        fn = bs.query_zz500_stocks
    elif index in ("sz50", "sh000016", "sh.000016", "000016"):
        fn = bs.query_sz50_stocks
    else:
        raise BridgeError("INVALID_PARAM", "index_stocks 仅支持 sh000300(沪深300)/sh000905(中证500)/sh000016(上证50)")
    rs = _quiet(fn)
    _check(rs, "query_index_stocks")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _forecast_report(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "forecast_report 需要形如 sh.600519 的 code")
    start, end = _validate_range(params)
    rs = _quiet(bs.query_forecast_report, code, start_date=start, end_date=end)
    _check(rs, "query_forecast_report")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _express_report(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "express_report 需要形如 sh.600519 的 code")
    start, end = _validate_range(params)
    rs = _quiet(bs.query_performance_express_report, code, start_date=start, end_date=end)
    _check(rs, "query_performance_express_report")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _year_quarter(params):
    try:
        year = int(params.get("year"))
        quarter = int(params.get("quarter"))
    except Exception:
        raise BridgeError("INVALID_PARAM", "year/quarter 须为整数")
    if year < 1990 or year > 2100 or quarter not in (1, 2, 3, 4):
        raise BridgeError("INVALID_PARAM", "year 须在 1990..2100，quarter 须为 1..4")
    return year, quarter


def _profit_data(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "profit_data 需要形如 sh.600519 的 code")
    year, quarter = _year_quarter(params)
    rs = _quiet(bs.query_profit_data, code=code, year=year, quarter=quarter)
    _check(rs, "query_profit_data")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _growth_data(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "growth_data 需要形如 sh.600519 的 code")
    year, quarter = _year_quarter(params)
    rs = _quiet(bs.query_growth_data, code=code, year=year, quarter=quarter)
    _check(rs, "query_growth_data")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _balance_data(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "balance_data 需要形如 sh.600519 的 code")
    year, quarter = _year_quarter(params)
    rs = _quiet(bs.query_balance_data, code=code, year=year, quarter=quarter)
    _check(rs, "query_balance_data")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def _dupont_data(params):
    code = str(params.get("code") or "").strip().lower()
    if not CODE_RE.match(code):
        raise BridgeError("INVALID_PARAM", "dupont_data 需要形如 sh.600519 的 code")
    year, quarter = _year_quarter(params)
    rs = _quiet(bs.query_dupont_data, code=code, year=year, quarter=quarter)
    _check(rs, "query_dupont_data")
    fields = [str(f) for f in rs.fields]
    out = []
    for row in _rows(rs):
        out.append({fields[i]: (row[i] if i < len(row) else None) for i in range(len(fields))})
    return fields, out


def main():
    try:
        raw = sys.stdin.read()
        req = json.loads(raw) if raw.strip() else {}
    except Exception as exc:
        print(json.dumps({"ok": False, "error": {"code": "INVALID_REQUEST", "message": f"无法解析 JSON 请求: {exc}"}}, ensure_ascii=False))
        return
    action = str((req or {}).get("action") or "")
    params = (req or {}).get("params") or {}
    if action not in ALLOWED_ACTIONS:
        print(json.dumps({"ok": False, "error": {"code": "INVALID_ACTION", "message": f"不在白名单的 action：{action}"}}, ensure_ascii=False))
        return
    logged = False
    try:
        lg = _quiet(bs.login)
        lg_code = str(getattr(lg, "error_code", "0") or "0")
        if lg_code != "0":
            msg = f"login: error_code={lg_code} {getattr(lg, 'error_msg', '')}".strip()
            if lg_code == "10001011" or "黑名单" in msg:
                raise BridgeError("BAOSTOCK_BLACKLISTED", msg)
            raise BridgeError("BAOSTOCK_LOGIN_FAILED", msg)
        logged = True
        if action == "kline_history":
            fields, rows = _kline_history(params)
        elif action == "valuation_history":
            fields, rows = _valuation_history(params)
        elif action == "stock_basic":
            fields, rows = _stock_basic(params)
        elif action == "stock_basic_all":
            fields, rows = _stock_basic_all(params)
        elif action == "stock_industry":
            fields, rows = _stock_industry(params)
        elif action == "index_stocks":
            fields, rows = _index_stocks(params)
        elif action == "profit_data":
            fields, rows = _profit_data(params)
        elif action == "growth_data":
            fields, rows = _growth_data(params)
        elif action == "balance_data":
            fields, rows = _balance_data(params)
        elif action == "dupont_data":
            fields, rows = _dupont_data(params)
        elif action == "forecast_report":
            fields, rows = _forecast_report(params)
        elif action == "express_report":
            fields, rows = _express_report(params)
        elif action == "kline_minute":
            fields, rows = _kline_minute(params)
        else:
            fields, rows = _trade_dates(params)
        print(json.dumps({"ok": True, "action": action, "fields": fields, "rows": rows}, ensure_ascii=False))
    except BridgeError as exc:
        print(json.dumps({"ok": False, "error": {"code": exc.code, "message": exc.message}}, ensure_ascii=False))
    except Exception as exc:  # noqa: BLE001
        print(json.dumps({"ok": False, "error": {"code": "BAOSTOCK_BRIDGE_ERROR", "message": f"{type(exc).__name__}: {exc}"[:400]}}, ensure_ascii=False))
    finally:
        if logged:
            try:
                _quiet(bs.logout)
            except Exception:  # noqa: BLE001
                pass


if __name__ == "__main__":
    main()
