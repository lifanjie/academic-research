"use strict";

/**
 * EastmoneyFundFlowProvider — 东方财富 push2 批量资金流（fundFlowBatch，受控 action fund_flow_batch）。
 *
 * 授权依据：licenses/eastmoney-fundflow/USER-AUTHORIZATION.md（用户 2026-12-23 允许评估其他公开来源后采用
 *   DSH 原同源的东财 ulist.np 批量接口）。仅本人非商业学术研究、本地缓存、不公开不再分发。
 * 用法：按代码列表取 f62/f184/f66；单次最多 1800 个代码（实测 3 批×600 稳定），失败保持 null、不混用分档口径。
 */

const { DataProvider, ProviderError } = require("./provider");
const { runAkshareBridge } = require("./akshare_bridge");

const AUTH_REF = "licenses/eastmoney-fundflow/USER-AUTHORIZATION.md";
const DISCLAIMER = "东方财富 push2 批量资金流 f62/f184/f66（用户 2026-12-23 允许评估后采用的受控桥接）；仅本人非商业学术研究、本地缓存、不公开不再分发；不同厂商分档口径不可直接横比，仅为学术研究数据整理，不构成投资建议。";
const FIELDS = ["code", "name", "main_net", "main_pct", "super_large_net", "flow_source"];

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeFullCode(raw) {
  let s = String(raw || "").trim().toLowerCase();
  if (/^\d{6}$/.test(s)) s = (/^92/.test(s) || /^[48]/.test(s) ? "bj" : /^[69]/.test(s) ? "sh" : "sz") + s;
  return /^(sh|sz|bj)\d{6}$/.test(s) ? s : null;
}

class EastmoneyFundFlowProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "eastmoney_fundflow", authorization: "open-licensed", authorizationRef: AUTH_REF });
    this._bridge = options.bridge || ((request) => runAkshareBridge(request, { pythonPath: options.pythonPath, timeoutMs: options.timeoutMs }));
  }

  capabilities() { return ["fundFlowBatch"]; }

  async fetch(capability, params) {
    if (capability !== "fundFlowBatch") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `eastmoney_fundflow provider 不支持能力：${capability}`);
    const p = params || {};
    const rawCodes = Array.isArray(p.codes) ? p.codes : String(p.codes || "").split(",");
    const codes = [];
    const seen = new Set();
    for (const raw of rawCodes) {
      const code = normalizeFullCode(raw);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      codes.push(code);
    }
    if (!codes.length) throw new ProviderError("INVALID_PARAM", "codes 须包含至少一个 A 股代码（如 sh600519）");
    if (codes.length > 1800) throw new ProviderError("INVALID_PARAM", "codes 单次最多 1800 个（避免批量资金流触发上游限流）");
    let result;
    try {
      result = await this._bridge({ action: "fund_flow_batch", params: { codes } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("EASTMONEY_FUNDFLOW_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "EASTMONEY_FUNDFLOW_UPSTREAM_ERROR", error.message || "东财批量资金流返回格式不符合预期");
    }
    const by6 = new Map();
    for (const code of codes) by6.set(code.slice(2), code);
    const rows = [];
    for (const raw of result.rows) {
      if (!raw) continue;
      const code = by6.get(String(raw.code6 || "").padStart(6, "0"));
      if (!code) continue;
      rows.push({
        code,
        name: raw.name === null || raw.name === undefined ? null : String(raw.name),
        main_net: num(raw.main_net),
        main_pct: num(raw.main_pct),
        super_large_net: num(raw.super_large_net),
        flow_source: "eastmoney",
      });
    }
    if (!rows.length) throw new ProviderError("NO_DATA", "东财批量资金流未返回有效行");
    const order = new Map(codes.map((c, i) => [c, i]));
    rows.sort((a, b) => order.get(a.code) - order.get(b.code));
    return {
      source: this.name,
      data: { count: rows.length, fields: FIELDS.slice(), units: { main_net: "元", main_pct: "%", super_large_net: "元" }, rows },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { EastmoneyFundFlowProvider, normalizeFullCode };
