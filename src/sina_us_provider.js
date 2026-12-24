"use strict";

/**
 * SinaUsProvider — 新浪财经 hq.sinajs.cn 美股/美股指数实时报价（usSpot）。
 *
 * 授权依据：licenses/sina_us/USER-AUTHORIZATION.md —— 用户 2026-12-23 在 ask_user_question 确认新增
 *   sina_us Provider，复用新浪 hq `gb_*` 实时报价；范围 = 仅本人非商业学术研究、本地缓存、不公开不再分发。
 *   该文件是用户确认记录，不是第三方许可原文；不宣称新浪/交易所/指数编制方官方授权。
 * 字段位置（实测 gb_aapl / gb_$dji）：
 *   f0=名称, f1=最新价, f2=涨跌幅%, f3=行情时间, f4=涨跌额, f5=开盘, f6=最高, f7=最低,
 *   f10=成交量, f12=总市值(美元；指数为 0), f26=昨收。
 *   market_cap 转换为亿美元（f12 / 1e8）以与 DSH 原行情口径一致；缺失保持 null，不补 0。
 */

const https = require("https");
const { DataProvider, ProviderError } = require("./provider");

const AUTH_REF = "licenses/sina_us/USER-AUTHORIZATION.md";
const DISCLAIMER = "新浪财经 hq.sinajs.cn 美股/美股指数实时报价（用户 2026-12-23 确认，仅本人非商业学术研究、本地缓存、不公开不再分发；非官方授权或开放许可）；行情可能延迟，仅为学术研究数据整理，不构成投资建议。";
const FIELDS = ["code", "name", "price", "change_pct", "change", "prev_close", "open", "high", "low", "volume", "market_cap", "time"];
const SINA_SPECIAL = { usDJI: "gb_$dji", usIXIC: "gb_ixic", usINX: "gb_$inx", usNDX: "gb_ndx" };

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeDshCode(raw) {
  let s = String(raw || "").trim().toUpperCase();
  if (!s) return null;
  if (!s.startsWith("US")) s = "US" + s;
  if (!/^US[A-Z0-9.$-]{1,12}$/.test(s)) return null;
  return "us" + s.slice(2);
}

function toSinaCode(dshCode) {
  if (SINA_SPECIAL[dshCode]) return SINA_SPECIAL[dshCode];
  return "gb_" + dshCode.slice(2).toLowerCase().replace(/\./g, "$");
}

function decodeText(buffer) {
  try {
    return new TextDecoder("gbk").decode(buffer);
  } catch (err) {
    return Buffer.from(buffer).toString("latin1");
  }
}

function getText(url, headers, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: headers || {} }, (r) => {
      if (r.statusCode !== 200) { r.resume(); reject(new Error("HTTP " + r.statusCode)); return; }
      const chunks = [];
      r.on("data", (c) => chunks.push(c));
      r.on("end", () => resolve(decodeText(Buffer.concat(chunks))));
    });
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => req.destroy(new Error("timeout " + timeoutMs + "ms")));
  });
}

function parseText(text, codeMap) {
  const rows = [];
  for (const [dshCode, sinaCode] of codeMap) {
    const escaped = sinaCode.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = new RegExp('(?:hq_str_)?' + escaped + '="([^"]*)"').exec(String(text || ""));
    if (!match || !String(match[1]).trim()) continue;
    const f = match[1].split(",");
    if (f.length < 27) continue;
    const price = num(f[1]);
    const prevClose = num(f[26]);
    if (price === null || !(price > 0) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(String(f[3] || "").trim())) continue;
    const rawCap = num(f[12]);
    rows.push({
      code: dshCode,
      name: String(f[0] || "").trim() || null,
      price,
      change_pct: num(f[2]),
      change: num(f[4]),
      prev_close: prevClose,
      open: num(f[5]),
      high: num(f[6]),
      low: num(f[7]),
      volume: num(f[10]),
      market_cap: rawCap !== null && rawCap > 0 ? Math.round((rawCap / 1e8) * 1e6) / 1e6 : null,
      time: String(f[3]).trim(),
    });
  }
  return rows;
}

class SinaUsProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "sina_us", authorization: "open-licensed", authorizationRef: AUTH_REF });
    this._fetchText = options.fetchText || null;
    this._timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) >= 500 ? Math.min(30000, Number(options.timeoutMs)) : 10000;
  }

  capabilities() { return ["usSpot"]; }

  async fetch(capability, params) {
    if (capability !== "usSpot") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `sina_us provider 不支持能力：${capability}`);
    const p = params || {};
    const rawCodes = Array.isArray(p.codes) ? p.codes : String(p.codes || "usAAPL,usNVDA").split(",");
    const wanted = [];
    const seen = new Set();
    for (const raw of rawCodes) {
      const code = normalizeDshCode(raw);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      wanted.push(code);
      if (wanted.length >= 250) break;
    }
    if (!wanted.length) throw new ProviderError("INVALID_PARAM", "codes 须包含至少一个 us 开头的有效美股/指数代码（如 usAAPL,usDJI）");
    const codeMap = wanted.map((code) => [code, toSinaCode(code)]);
    const url = "https://hq.sinajs.cn/list=" + codeMap.map((x) => x[1]).join(",");
    let text;
    try {
      const headers = { Referer: "https://finance.sina.com.cn/", "User-Agent": "Mozilla/5.0" };
      text = this._fetchText ? await this._fetchText(url, headers) : await getText(url, headers, this._timeoutMs);
    } catch (err) {
      throw new ProviderError("SINA_US_UPSTREAM_ERROR", "新浪美股行情请求失败：" + (err && err.message ? err.message : String(err)));
    }
    const rows = parseText(text, codeMap);
    const missing = wanted.filter((code) => !rows.some((row) => row.code === code));
    if (!rows.length) throw new ProviderError("SINA_US_NO_DATA", "新浪美股行情未返回有效报价");
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: FIELDS.slice(),
        units: { price: "美元或指数点", change: "美元或指数点", prev_close: "美元或指数点", open: "美元或指数点", high: "美元或指数点", low: "美元或指数点", change_pct: "%", volume: "股", market_cap: "亿美元" },
        rows,
        missing,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { SinaUsProvider, normalizeDshCode, toSinaCode, parseText };
