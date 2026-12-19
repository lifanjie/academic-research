"use strict";

/**
 * Bank of Canada Valet Provider（macro）。
 *
 * 许可：licenses/boc/LICENSE.md（Bank of Canada Terms of Use；注明来源、说明是否修改；
 * Valet API 无需注册或访问密钥）。项目使用范围：本人非商业学术研究、本地缓存/归档、
 * 不公开不再分发。
 *
 * 使用 Bank of Canada Valet 观测序列：FXUSDCAD、V39079、V122514。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/boc/LICENSE.md";
const DISCLAIMER = "Bank of Canada 数据须注明来源并说明是否修改；Valet API 无需访问密钥；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/boc/LICENSE.md";
const ATTRIBUTION = "Bank of Canada";
const CAPABILITIES = ["macro"];
const SERIES = [
  { code: "FXUSDCAD", key: "FXUSDCAD", folder: "valet/observations", unit: "加元/美元", label: "USD/CAD" },
  { code: "V39079", key: "V39079", folder: "valet/observations", unit: "%", label: "Target for the overnight rate" },
  { code: "V122514", key: "V122514", folder: "valet/observations", unit: "%", label: "Overnight rate" },
];
const BASE_URL = "https://www.bankofcanada.ca";
const DEFAULT_TIMEOUT_MS = 20000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

class BocProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "boc", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BocProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Bank of Canada provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _requestSeries(series, startDate, endDate, limit) {
    const url = `${BASE_URL}/${series.folder}/${series.code}/json?start_date=${startDate}&end_date=${endDate}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "application/json", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "BOC_TIMEOUT" : "BOC_NETWORK_ERROR",
        aborted ? "Bank of Canada API 请求超时" : `Bank of Canada API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BOC_HTTP_ERROR", `Bank of Canada API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("BOC_INVALID_RESPONSE", "Bank of Canada API 返回无法解析的 JSON");
    }
    if (!body || !Array.isArray(body.observations)) {
      throw new ProviderError("BOC_INVALID_RESPONSE", "Bank of Canada API 返回缺少 observations");
    }
    const rows = [];
    for (const observation of body.observations) {
      const period = String(observation.d || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      const cell = observation[series.code];
      const raw = cell && typeof cell === "object" ? cell.v : undefined;
      if (raw === undefined || raw === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      rows.push({
        indicator: `boc:${series.code}`,
        period,
        value,
        unit: series.unit,
        indicator_name: series.label,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "Bank of Canada 无法计算日期");
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, now.getUTCDate()));
    const startDate = isoDate(start);
    const endDate = isoDate(end);
    const results = await Promise.all(SERIES.map((series) => this._requestSeries(series, startDate, endDate, limit)));
    const rows = [];
    for (const rowsForSeries of results) rows.push(...rowsForSeries);
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: Object.fromEntries(SERIES.map((series) => [series.code, series.unit])),
        date_range: { start: startDate, end: endDate },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.bankofcanada.ca/terms/",
      },
    };
  }
}

module.exports = { BocProvider, SERIES, ATTRIBUTION, LICENSE_REF };
