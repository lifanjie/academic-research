"use strict";

/**
 * SinaFxProvider — 新浪财经 hq.sinajs.cn 外汇实时报价（fxSpot）。
 *
 * 授权依据：licenses/sina_fx/USER-AUTHORIZATION.md —— 用户 2026-12-20 在 ask_user_question 中明确确认：
 *   「允许：把 Sina hq FX 端点注册为 academic 新 provider（用户确认）」；范围 = 仅本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *   该文件是**用户确认记录**，不是第三方许可原文；不宣称交易所/官方授权或开放许可。
 * 端点：https://hq.sinajs.cn/list=fx_susdcnh,fx_susdcny（带 Referer）→ 与 D:\dsh /api/fx 原链路同一上游。
 * 字段（源字符串按逗号分割）：[0]=time(HH:MM:SS)、[3]=price、[8]=prev、[11]=chg；pct = chg / prev * 100。
 */

const https = require("https");
const { DataProvider, ProviderError } = require("./provider");

const AUTH_REF = "licenses/sina_fx/USER-AUTHORIZATION.md";
const DISCLAIMER = "新浪财经 hq.sinajs.cn 外汇实时报价（USD/CNH、USD/CNY）；仅本人非商业学术研究、本地缓存（用户确认，非官方授权或开放许可）；仅为学术研究数据整理，不构成投资建议。";
const PAIRS = [
  ["cnh", "fx_susdcnh", "美元/离岸人民币 USD/CNH"],
  ["cny", "fx_susdcny", "美元/在岸人民币 USD/CNY"],
];
const FIELDS = ["pair", "name", "time", "price", "prev", "chg", "pct"];

function num(v) { const x = parseFloat(v); return isFinite(x) ? x : null; }

function getText(url, headers, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: headers || {} }, (r) => {
      if (r.statusCode !== 200) { r.resume(); reject(new Error("HTTP " + r.statusCode)); return; }
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => resolve(Buffer.concat(chunks).toString("latin1")));
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error("timeout " + timeoutMs + "ms")));
  });
}

class SinaFxProvider extends DataProvider {
  constructor(opts) { // eslint-disable-line no-unused-vars
    super({ name: "sina_fx", authorization: "open-licensed", authorizationRef: AUTH_REF });
  }

  capabilities() { return ["fxSpot"]; }

  async fetch(capability, params) {
    if (capability !== "fxSpot") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `sina_fx provider 不支持能力：${capability}`);
    const p = params || {};
    const tm = Number(p.timeout_ms);
    const timeoutMs = isFinite(tm) && tm >= 500 && tm <= 30000 ? tm : 10000;
    const list = PAIRS.map((x) => x[1]).join(",");
    let text;
    try {
      text = await getText("https://hq.sinajs.cn/list=" + list, { Referer: "https://finance.sina.com.cn/", "User-Agent": "Mozilla/5.0" }, timeoutMs);
    } catch (e) {
      throw new ProviderError("SINA_FX_UPSTREAM_ERROR", "新浪外汇行情请求失败：" + (e && e.message ? e.message : String(e)));
    }
    const rows = [];
    for (const [pair, code, name] of PAIRS) {
      const m = new RegExp(code + '="([^"]*)"').exec(text);
      if (!m || !String(m[1]).trim()) continue;
      const f = m[1].split(",");
      if (f.length < 12) continue;
      const price = num(f[3]); const prev = num(f[8]); const chg = num(f[11]);
      if (price === null || !price) continue;
      rows.push({ pair, name, time: String(f[0] || ""), price, prev, chg, pct: prev !== null && prev > 0 && chg !== null ? (chg / prev) * 100 : null });
    }
    if (!rows.length) throw new ProviderError("SINA_FX_NO_DATA", "新浪外汇行情未返回有效 USD/CNH 或 USD/CNY 报价");
    return {
      source: this.name,
      data: { count: rows.length, fields: FIELDS, units: { pct: "%" }, rows },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { SinaFxProvider };
