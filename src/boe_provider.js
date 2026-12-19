"use strict";

/**
 * Bank of England Provider（macro）。
 *
 * 许可：licenses/boe/LICENSE.md（Bank of England Database 数据适用 UK Open Government Licence v3.0；
 * 部分汇率/第三方序列除外）。项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 Bank of England IADB 的 Bank Rate（IUDBEDR）与 SONIA（IUDSOIA）日度序列。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/boe/LICENSE.md";
const DISCLAIMER = "Bank of England Database 数据适用 UK Open Government Licence v3.0；仅使用 Bank Rate（IUDBEDR）与 SONIA（IUDSOIA），不涉及被排除的汇率序列；SONIA 数据按官方要求署名；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/boe/LICENSE.md";
const ATTRIBUTION = "Bank of England";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp";
const SERIES = [
  { code: "IUDBEDR", indicator: "boe:bank_rate", name: "Bank Rate (IUDBEDR)" },
  { code: "IUDSOIA", indicator: "boe:sonia", name: "SONIA (IUDSOIA)" },
];
const DEFAULT_TIMEOUT_MS = 20000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function parseCsv(text) {
  const lines = String(text || "").split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row = {};
    for (let j = 0; j < headers.length; j++) row[headers[j]] = values[j] === undefined ? "" : values[j];
    rows.push(row);
  }
  return rows;
}

function boeDate(date) {
  return `${String(date.getUTCDate()).padStart(2, "0")}/${MONTHS[date.getUTCMonth()]}/${date.getUTCFullYear()}`;
}

function toIsoDate(text) {
  const m = /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/.exec(String(text || "").trim());
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2][0].toUpperCase() + m[2].slice(1).toLowerCase());
  if (mon < 0) return null;
  return `${m[3]}-${String(mon + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

class BoeProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "boe", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BoeProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Bank of England provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 120, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "Bank of England 无法计算日期");
    const endDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, now.getUTCDate()));
    const url = `${BASE_URL}?csv.x=yes&Datefrom=${encodeURIComponent(boeDate(startDate))}&Dateto=${encodeURIComponent(boeDate(endDate))}&SeriesCodes=${SERIES.map((s) => s.code).join(",")}&UsingCodes=Y&CSVF=TN`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv,*/*", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "BOE_TIMEOUT" : "BOE_NETWORK_ERROR",
        aborted ? "Bank of England API 请求超时" : `Bank of England API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BOE_HTTP_ERROR", `Bank of England API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("BOE_INVALID_RESPONSE", "Bank of England API 返回无法读取的 CSV");
    }
    if (!/^DATE,IUDBEDR(,IUDSOIA)?/m.test(text)) {
      throw new ProviderError("BOE_INVALID_RESPONSE", "Bank of England API 返回内容不是预期的 Bank Rate/SONIA CSV");
    }
    const bySeries = new Map(SERIES.map((s) => [s.code, []]));
    for (const item of parseCsv(text)) {
      const period = toIsoDate(item.DATE);
      if (!period) continue;
      for (const series of SERIES) {
        const raw = item[series.code];
        if (raw === undefined || raw === "") continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) continue;
        bySeries.get(series.code).push({
          indicator: series.indicator,
          period,
          value,
          unit: "%",
          indicator_name: series.name,
          attribution: ATTRIBUTION,
        });
      }
    }
    const sliced = [];
    for (const series of SERIES) {
      const list = bySeries.get(series.code);
      list.sort((a, b) => b.period.localeCompare(a.period));
      sliced.push(...list.slice(0, limit));
    }
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { bank_rate: "%", sonia: "%" },
        date_range: { start: boeDate(startDate), end: boeDate(endDate) },
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.bankofengland.co.uk/legal",
      },
    };
  }
}

module.exports = { BoeProvider, SERIES, ATTRIBUTION, LICENSE_REF };
