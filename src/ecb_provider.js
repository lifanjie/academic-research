"use strict";

/**
 * ECB Data Portal Provider（macro）。
 *
 * 许可：licenses/ecb/LICENSE.md（ESCB statistics 免费复用，须注明来源且不得修改；
 * 第三方数据不适用）。项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 ECB Data Portal SDMX API 的 EXR 月度汇率数据（reference exchange rate）。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/ecb/LICENSE.md";
const DISCLAIMER = "ECB/ESCB 统计数据免费复用，须注明来源且不得修改统计内容；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/ecb/LICENSE.md";
const ATTRIBUTION = "European Central Bank (ECB), EXR";
const CAPABILITIES = ["macro"];
const SERIES = [
  { currency: "USD" },
  { currency: "GBP" },
  { currency: "JPY" },
  { currency: "CNY" },
];
const POLICY_SERIES = [
  { key: "main_refinancing_rate", code: "MRR_FR", label: "Main refinancing operations rate" },
  { key: "deposit_facility_rate", code: "DFR", label: "Deposit facility rate" },
  { key: "marginal_lending_rate", code: "MLFR", label: "Marginal lending facility rate" },
];
const BASE_URL = "https://data-api.ecb.europa.eu/service/data/EXR";
const POLICY_BASE_URL = "https://data-api.ecb.europa.eu/service/data/FM";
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

class EcbProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "ecb", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("EcbProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `ECB provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _requestSeries(series, startPeriod, endPeriod, limit) {
    const url = `${BASE_URL}/M.${series.currency}.EUR.SP00.A?format=csvdata&startPeriod=${startPeriod}&endPeriod=${endPeriod}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, { method: "GET", headers: { Accept: "text/csv" }, signal: controller.signal });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "ECB_TIMEOUT" : "ECB_NETWORK_ERROR",
        aborted ? "ECB API 请求超时" : `ECB API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("ECB_HTTP_ERROR", `ECB API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("ECB_INVALID_RESPONSE", "ECB API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `ecb:EUR:${series.currency}`,
        period,
        value,
        unit: `${series.currency}/欧元`,
        indicator_name: String(item.TITLE || "Euro foreign exchange reference rate").trim(),
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _requestPolicyRate(series, startPeriod, endPeriod, limit) {
    const url = `${POLICY_BASE_URL}/D.U2.EUR.4F.KR.${series.code}.LEV?format=csvdata&startPeriod=${startPeriod}-01&endPeriod=${endPeriod}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, { method: "GET", headers: { Accept: "*/*" }, signal: controller.signal });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "ECB_TIMEOUT" : "ECB_NETWORK_ERROR",
        aborted ? "ECB API 请求超时" : `ECB API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("ECB_HTTP_ERROR", `ECB API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("ECB_INVALID_RESPONSE", "ECB API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      if (item.COLLECTION && String(item.COLLECTION).trim() !== "E") continue;
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `ecb:${series.key}`,
        period,
        value,
        unit: "%",
        indicator_name: String(item.TITLE || series.label).trim(),
        attribution: "European Central Bank (ECB), FM",
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "ECB 无法计算日期");
    const endPeriod = monthString(now);
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, 1));
    const startPeriod = monthString(startDate);
    const endDay = `${endPeriod}-${String(now.getUTCDate()).padStart(2, "0")}`;
    // 逐序列串行请求（不并发）：ECB 数据门户并发序列请求易超时；串行 + 只做一次尝试，不重试不绕过。
    const tasks = [
      ...SERIES.map((series) => () => this._requestSeries(series, startPeriod, endPeriod, limit)),
      ...POLICY_SERIES.map((series) => () => this._requestPolicyRate(series, startPeriod, endDay, limit)),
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
        units: {
          ...Object.fromEntries(SERIES.map((series) => [series.currency, `${series.currency}/欧元`])),
          ...Object.fromEntries(POLICY_SERIES.map((series) => [series.key, "%"])),
        },
        date_range: { start: startPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html",
      },
    };
  }
}

module.exports = { EcbProvider, SERIES, ATTRIBUTION, LICENSE_REF };
