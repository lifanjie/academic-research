#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""easyquotation 受控 bridge（白名单 action：a_share_spot）。

请求 JSON 从 stdin 读取；仅使用 easyquotation 的腾讯实时行情源（use('tencent')），不抓取网页、不绕过限制。
全市场模式使用 q.all（easyquotation 初始化时一次性获取的实时快照，约 5500 条）；指定 codes 时用 q.stocks(codes)。
单位说明（经真实样本核对）：volume 为股；'成交额(万)' 键的值为元（源标签如此，实测 600519：now 1507 × volume 1,448,600 ≈ amount 2.19e9）；datetime 为 'YYYY-MM-DD HH:MM:SS'。
"""

import json
import re
import sys


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, default=str) + "\n")


ACTION = "a_share_spot"


def _float(value):
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value))
    except Exception:
        return None


def main():
    try:
        raw = sys.stdin.read()
        req = json.loads(raw) if raw.strip() else {}
    except Exception as exc:
        emit({"ok": False, "error": {"code": "INVALID_REQUEST", "message": f"无法解析 JSON 请求: {exc}"}})
        return
    action = str((req or {}).get("action") or "")
    if action != ACTION:
        emit({"ok": False, "error": {"code": "INVALID_ACTION", "message": f"不在白名单的 action：{action}"}})
        return
    params = (req or {}).get("params") or {}
    try:
        import easyquotation
        q = easyquotation.use("tencent")
        codes = params.get("codes")
        if isinstance(codes, list) and len(codes) > 0:
            data = q.stocks([str(c) for c in codes])
        else:
            data = q.all
        rows = []
        for key, v in (data or {}).items():
            if not isinstance(v, dict):
                continue
            code6 = str(key).strip()
            if not re.match(r"^\d{6}$", code6):
                continue
            if code6.startswith("6"):
                code = "sh" + code6
            elif code6.startswith(("0", "3")):
                code = "sz" + code6
            elif code6.startswith(("4", "8", "92")):
                code = "bj" + code6
            else:
                continue
            dt = str(v.get("datetime") or "")
            ticktime = dt[11:19] if len(dt) >= 19 else None
            rows.append({
                "code": code,
                "name": v.get("name"),
                "price": _float(v.get("now")),
                "change": _float(v.get("涨跌")),
                "change_pct": _float(v.get("涨跌(%)")),
                "bid": _float(v.get("bid1")),
                "ask": _float(v.get("ask1")),
                "prev_close": _float(v.get("close")),
                "open": _float(v.get("open")),
                "high": _float(v.get("high")),
                "low": _float(v.get("low")),
                "volume": _float(v.get("volume")),
                "amount": _float(v.get("成交额(万)")),
                "ticktime": ticktime,
                "bid2": _float(v.get("bid2")),
                "bid3": _float(v.get("bid3")),
                "bid4": _float(v.get("bid4")),
                "bid5": _float(v.get("bid5")),
                "ask2": _float(v.get("ask2")),
                "ask3": _float(v.get("ask3")),
                "ask4": _float(v.get("ask4")),
                "ask5": _float(v.get("ask5")),
                "bid1_volume": _float(v.get("bid1_volume")),
                "bid2_volume": _float(v.get("bid2_volume")),
                "bid3_volume": _float(v.get("bid3_volume")),
                "bid4_volume": _float(v.get("bid4_volume")),
                "bid5_volume": _float(v.get("bid5_volume")),
                "ask1_volume": _float(v.get("ask1_volume")),
                "ask2_volume": _float(v.get("ask2_volume")),
                "ask3_volume": _float(v.get("ask3_volume")),
                "ask4_volume": _float(v.get("ask4_volume")),
                "ask5_volume": _float(v.get("ask5_volume")),
                "pe_dynamic": _float(v.get("市盈(动)")),
                "float_market_cap": _float(v.get("流通市值")),
                "limit_up": _float(v.get("涨停价")),
                "limit_down": _float(v.get("跌停价")),
                "volume_ratio": _float(v.get("量比")),
                "bid_ask_diff": _float(v.get("委差")),
            })
        emit({"ok": True, "action": action, "rows": rows})
    except Exception as exc:  # noqa: BLE001
        emit({"ok": False, "error": {"code": "EASYQUOTATION_BRIDGE_ERROR", "message": f"{type(exc).__name__}: {exc}"[:400]}})


if __name__ == "__main__":
    main()
