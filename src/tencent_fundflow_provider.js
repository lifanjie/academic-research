"use strict";

/**
 * TencentFundFlowProvider — 腾讯个股资金流备援（fundFlowBatch 的第二 Provider，仅东财失败时由实时网关切换）。
 *
 * 授权依据：licenses/tencent-fundflow/USER-AUTHORIZATION.md（用户 2026-12-23 允许评估其他公开来源；评估后采用腾讯备援）。
 * 口径提醒：腾讯 superFlow 与东财 f66 分档不同，所有行 flow_source="tencent"；DSH 界面按 flowSrc=tencent 标注不可比。
 * 单次最多 60 个代码（并发 4）；失败/缺失代码不补 0，保持缺失，不重试放大。
 */

const https = require("https");
const { DataProvider, ProviderError } = require("./provider");

const AUTH_REF = "licenses/tencent-fundflow/USER-AUTHORIZATION.md";
const DISCLAIMER = "腾讯 proxy.finance.qq.com 个股资金流备援（用户 2026-12-23 允许评估其他公开来源后采用，仅本人非商业学术研究、本地缓存）；腾讯 superFlow 与东财 f66 分档不同，已标 flow_source=tencent，不可与东财口径混比；仅为学术研究数据整理，不构成投资建议。";
const FIELDS = ["code", "name", "main_net", "main_pct", "super_large_net", "flow_source"];
const MAX_CODES = 60;
const CONCURRENCY = 4;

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

function getJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://gu.qq.com/", "Accept": "application/json" } }, (r) => {
      if (r.statusCode !== 200) { r.resume(); reject(new Error("HTTP " + r.statusCode)); return; }
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch (e) { reject(new Error("响应不是合法 JSON")); }
      });
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error("timeout " + timeoutMs + "ms")));
  });
}

class TencentFundFlowProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "tencent_fundflow", authorization: "open-licensed", authorizationRef: AUTH_REF });
    this._fetchJson = options.fetchJson || null;
    this._timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) >= 500 ? Math.min(30000, Number(options.timeoutMs)) : 8000;
  }

  capabilities() { return ["fundFlowBatch"]; }

  async fetch(capability, params) {
    if (capability !== "fundFlowBatch") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `tencent_fundflow provider 不支持能力：${capability}`);
    const p = params || {};
    const rawCodes = Array.isArray(p.codes) ? p.codes : String(p.codes || "").split(",");
    const codes = [];
    const seen = new Set();
    for (const raw of rawCodes) {
      const code = normalizeFullCode(raw);
      if (!code || seen.has(code)) continue;
      if (code.startsWith("bj")) continue; // 腾讯该接口不覆盖北交所
      seen.add(code);
      codes.push(code);
    }
    if (!codes.length) throw new ProviderError("INVALID_PARAM", "codes 须包含至少一个沪深 A 股代码（如 sh600519）");
    if (codes.length > MAX_CODES) throw new ProviderError("INVALID_PARAM", `腾讯资金流备援单次最多 ${MAX_CODES} 个代码，避免逐只扇出`);
    const fetchJson = this._fetchJson || getJson;
    const rows = [];
    let index = 0;
    const worker = async () => {
      while (index < codes.length) {
        const code = codes[index++];
        const url = "https://proxy.finance.qq.com/cgi/cgi-bin/fundflow/hsfundtab?code=" + encodeURIComponent(code) + "&type=historyFundFlow,todayFundFlow,fiveDayFundFlow&klineNeedDay=1";
        try {
          const j = await fetchJson(url, this._timeoutMs);
          const today = j && j.data && j.data.todayFundFlow;
          if (!today || typeof today !== "object" || String(today.stockCode || "").toLowerCase() !== code) continue;
          const mainNet = num(today.mainNetIn);
          const superFlow = num(today.superFlow);
          if (mainNet === null && superFlow === null) continue;
          rows.push({
            code, name: null, main_net: mainNet,
            main_pct: num(today.mainInRate), super_large_net: superFlow,
            flow_source: "tencent",
          });
        } catch (err) { /* 单只失败不补 0，继续其余代码 */ }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, codes.length) }, () => worker()));
    if (!rows.length) throw new ProviderError("NO_DATA", "腾讯资金流备援未返回有效行");
    const order = new Map(codes.map((c, i) => [c, i]));
    rows.sort((a, b) => order.get(a.code) - order.get(b.code));
    return {
      source: this.name,
      data: { count: rows.length, fields: FIELDS.slice(), units: { main_net: "元", main_pct: "%", super_large_net: "元" }, rows, missing: codes.filter((c) => !rows.some((r) => r.code === c)) },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { TencentFundFlowProvider, MAX_CODES };
