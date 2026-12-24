"use strict";

/**
 * EastmoneyMinuteProvider — 东方财富个股分钟资金流（fundFlowMinute）。
 *
 * 授权依据：licenses/eastmoney-minute/USER-AUTHORIZATION.md（用户 2026-12-23 在 ask_user_question
 *   「授权新增东财分钟资金流桥接」确认）：仅本人非商业学术研究、本地缓存、不公开不再分发；
 *   经 scripts/akshare_bridge.py 白名单 action `fund_flow_minute` 访问（受统一串行、最小间隔与东财冷却约束）。
 * 数据口径：东方财富 push2 fflow/kline/get?klt=1；金额单位元；主力=超大单+大单等分档以源为准，
 *   不同厂商资金流口径不可直接横比。不宣称交易所/L2/官方授权；不构成投资建议。
 */

const { DataProvider, ProviderError } = require("./provider");
const { runAkshareBridge } = require("./akshare_bridge");

const AUTH_REF = "licenses/eastmoney-minute/USER-AUTHORIZATION.md";
const DISCLAIMER = "东方财富个股分钟资金流（push2 fflow/kline/get klt=1，经用户 2026-12-23 确认的受控桥接）；仅本人非商业学术研究、本地缓存、不公开不再分发；不同厂商分档口径不可直接横比，仅为学术研究数据整理，不构成投资建议。";
const FIELDS = ["time", "main_net", "small_net", "medium_net", "large_net", "super_large_net"];

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

class EastmoneyMinuteProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "eastmoney_minute", authorization: "open-licensed", authorizationRef: AUTH_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
    }));
  }

  capabilities() { return ["fundFlowMinute"]; }

  async fetch(capability, params) {
    if (capability !== "fundFlowMinute") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `eastmoney_minute provider 不支持能力：${capability}`);
    }
    const p = params || {};
    const code = String(p.code || "sh600519").trim().toLowerCase();
    if (!/^(sh|sz|bj)\d{6}$/.test(code)) throw new ProviderError("INVALID_PARAM", "fundFlowMinute 需要带市场前缀的 A 股代码（如 sh600519）");
    const rawLimit = Number(p.limit);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(1000, Math.floor(rawLimit))) : 1000;
    let result;
    try {
      result = await this._bridge({ action: "fund_flow_minute", params: { code } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("EASTMONEY_MINUTE_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "EASTMONEY_MINUTE_UPSTREAM_ERROR", error.message || "东方财富分钟资金流返回格式不符合预期");
    }
    const rows = [];
    const seen = new Set();
    for (const raw of result.rows) {
      if (!raw) continue;
      const time = String(raw.time || "").trim();
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/.test(time) || seen.has(time)) continue;
      const row = { time, main_net: num(raw.main_net), small_net: num(raw.small_net), medium_net: num(raw.medium_net), large_net: num(raw.large_net), super_large_net: num(raw.super_large_net) };
      if (FIELDS.slice(1).every((field) => row[field] === null)) continue;
      seen.add(time);
      rows.push(row);
    }
    rows.sort((a, b) => a.time.localeCompare(b.time));
    const out = rows.slice(-limit);
    if (!out.length) throw new ProviderError("NO_DATA", "东方财富分钟资金流未返回有效分钟行（可能为非交易时段或代码无资金流数据）");
    return {
      source: this.name,
      data: {
        code,
        date: out[out.length - 1].time.slice(0, 10),
        count: out.length,
        fields: FIELDS.slice(),
        units: { main_net: "元", small_net: "元", medium_net: "元", large_net: "元", super_large_net: "元" },
        rows: out,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { EastmoneyMinuteProvider };
