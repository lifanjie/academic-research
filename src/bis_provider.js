"use strict";

/**
 * BIS Statistics Provider（macro）。
 *
 * 许可：licenses/bis/LICENSE.md（BIS statistics use unrestricted，须注明 BIS 来源、
 * 不得误导、商业使用另有条件；API 按 as-is 提供）。项目使用范围：本人非商业学术研究、
 * 本地缓存/归档、不公开不再分发。
 *
 * 使用 BIS SDMX API v2 的 WS_XRU（Exchange rates against USD）月度序列。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/bis/LICENSE.md";
const DISCLAIMER = "BIS 统计数据使用须注明 BIS 来源、不得误导；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/bis/LICENSE.md";
const ATTRIBUTION = "Bank for International Settlements (BIS)";
const EXCHANGE_ATTRIBUTION = `${ATTRIBUTION}, WS_XRU`;
const POLICY_ATTRIBUTION = `${ATTRIBUTION}, WS_CBPOL`;
const CAPABILITIES = ["macro"];
const SERIES = [
  { refArea: "CN", currency: "CNY" },
  { refArea: "JP", currency: "JPY" },
  { refArea: "GB", currency: "GBP" },
  { refArea: "XM", currency: "EUR" },
  { refArea: "NO", currency: "NOK" },
];
const POLICY_RATES = [
  { refArea: "CN" },
  { refArea: "US" },
  { refArea: "JP" },
  { refArea: "GB" },
  { refArea: "XM" },
  { refArea: "CA" },
  { refArea: "CH" },
];
const CPI_SERIES = [
  { refArea: "CN" },
  { refArea: "US" },
  { refArea: "JP" },
  { refArea: "GB" },
  { refArea: "XM" },
];
const BASE_URL = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_XRU/1.0";
const POLICY_BASE_URL = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0";
const CPI_BASE_URL = "https://stats.bis.org/api/v2/data/dataflow/BIS/WS_LONG_CPI/1.0";
const DEFAULT_TIMEOUT_MS = 20000;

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

function monthString(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

class BisProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "bis", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BisProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `BIS provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _requestSeries(series, startPeriod, endPeriod, limit) {
    const url = `${BASE_URL}/M.${series.refArea}.${series.currency}?startPeriod=${startPeriod}&endPeriod=${endPeriod}&format=csv`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "BIS_TIMEOUT" : "BIS_NETWORK_ERROR",
        aborted ? "BIS API 请求超时" : `BIS API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BIS_HTTP_ERROR", `BIS API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("BIS_INVALID_RESPONSE", "BIS API 返回无法读取的 CSV");
    }
    // WS_XRU 同一序列可能同时返回 average of observations (A) 与 end-of-period (E)：
    // E 保持原有 indicator（bis:<area>:usd_exchange_rate），A 使用独立的 _avg indicator；
    // 两种口径分别按 limit 截断，互不挤占。指标名以源 TITLE 为准（含 Monthly - End of period / Average of observations）。
    const eRows = [];
    const aRows = [];
    for (const item of parseCsv(text)) {
      const collection = String(item.COLLECTION || "").trim();
      if (collection !== "E" && collection !== "A") continue;
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      const isAverage = collection === "A";
      (isAverage ? aRows : eRows).push({
        indicator: `bis:${series.refArea}:usd_exchange_rate${isAverage ? "_avg" : ""}`,
        period,
        value,
        unit: "本币/美元",
        indicator_name: String(item.TITLE || "Exchange rates against USD (monthly)").trim(),
        attribution: EXCHANGE_ATTRIBUTION,
      });
    }
    eRows.sort((a, b) => b.period.localeCompare(a.period));
    aRows.sort((a, b) => b.period.localeCompare(a.period));
    return eRows.slice(0, limit).concat(aRows.slice(0, limit));
  }

  async _requestPolicyRate(series, startPeriod, endPeriod, limit) {
    const url = `${POLICY_BASE_URL}/M.${series.refArea}?startPeriod=${startPeriod}&endPeriod=${endPeriod}&format=csv`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "BIS_TIMEOUT" : "BIS_NETWORK_ERROR",
        aborted ? "BIS API 请求超时" : `BIS API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BIS_HTTP_ERROR", `BIS API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("BIS_INVALID_RESPONSE", "BIS API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `bis:${series.refArea}:policy_rate`,
        period,
        value,
        unit: "%",
        indicator_name: String(item.TITLE || "Central bank policy rates (monthly)").trim(),
        attribution: POLICY_ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _requestCpi(series, startPeriod, endPeriod, limit) {
    const url = `${CPI_BASE_URL}/A.${series.refArea}.628?startPeriod=${startPeriod}&endPeriod=${endPeriod}&format=csv`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, { method: "GET", headers: { Accept: "text/csv" }, signal: controller.signal });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "BIS_TIMEOUT" : "BIS_NETWORK_ERROR",
        aborted ? "BIS API 请求超时" : `BIS API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BIS_HTTP_ERROR", `BIS API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("BIS_INVALID_RESPONSE", "BIS API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `bis:${series.refArea}:cpi_index`,
        period,
        value,
        unit: "Index",
        indicator_name: `Consumer price index (long series) - ${series.refArea}`,
        attribution: "Bank for International Settlements (BIS), WS_LONG_CPI",
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "BIS 无法计算日期");
    const endPeriod = monthString(now);
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, 1));
    const startPeriod = monthString(startDate);
    const startYear = String(now.getUTCFullYear() - 24);
    const endYear = String(now.getUTCFullYear());
    // 逐序列串行请求（不并发）：BIS 数据门户在并发大量序列请求时容易断开连接/超时；
    // 串行 + 只做一次尝试，遵守来源限流、不重试不绕过。
    const tasks = [
      ...SERIES.map((series) => () => this._requestSeries(series, startPeriod, endPeriod, limit)),
      ...POLICY_RATES.map((series) => () => this._requestPolicyRate(series, startPeriod, endPeriod, limit)),
      ...CPI_SERIES.map((series) => () => this._requestCpi(series, startYear, endYear, limit)),
    ];
    const results = [];
    for (const task of tasks) results.push(await task());
    const rows = [];
    for (const rowsForSeries of results) rows.push(...rowsForSeries);
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { usd_exchange_rate: "本币/美元", policy_rate: "%", cpi_index: "Index" },
        date_range: { start: startPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://data.bis.org/help/legal",
      },
    };
  }
}

module.exports = { BisProvider, SERIES, ATTRIBUTION, EXCHANGE_ATTRIBUTION, POLICY_ATTRIBUTION, LICENSE_REF };
