"use strict";

/**
 * Norges Bank open data Provider（macro）。
 *
 * 许可：licenses/norges/LICENSE.md（NLOD 2.0；须注明贡献者/来源）。
 * 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 Norges Bank EXR 数据流：B.USD.NOK.SP 与 B.EUR.NOK.SP。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/norges/LICENSE.md";
const DISCLAIMER = "Norges Bank 开放数据适用 NLOD 2.0，须注明来源；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/norges/LICENSE.md";
const ATTRIBUTION = "Norges Bank";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://data.norges-bank.no/api/data/EXR";
const SERIES = [
  { key: "B.USD.NOK.SP", indicator: "norges:usd_nok", name: "USD/NOK spot rate (NOK per USD)", unit: "NOK/美元" },
  { key: "B.EUR.NOK.SP", indicator: "norges:eur_nok", name: "EUR/NOK spot rate (NOK per EUR)", unit: "NOK/欧元" },
];
const DEFAULT_TIMEOUT_MS = 20000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

class NorgesProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "norges", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("NorgesProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Norges Bank provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchSeries(series, startPeriod, endPeriod, limit) {
    const url = `${BASE_URL}/${series.key}?format=sdmx-json&startPeriod=${startPeriod}&endPeriod=${endPeriod}`;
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
        aborted ? "NORGES_TIMEOUT" : "NORGES_NETWORK_ERROR",
        aborted ? "Norges Bank API 请求超时" : `Norges Bank API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("NORGES_HTTP_ERROR", `Norges Bank API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("NORGES_INVALID_RESPONSE", "Norges Bank API 返回无法解析的 JSON");
    }
    const observationDims = body && body.data && body.data.structure && body.data.structure.dimensions
      ? body.data.structure.dimensions.observation
      : null;
    const timeDim = Array.isArray(observationDims) ? observationDims.find((d) => d && d.id === "TIME_PERIOD") : null;
    const dates = timeDim && Array.isArray(timeDim.values) ? timeDim.values : [];
    const dataSet = body && body.data && Array.isArray(body.data.dataSets) ? body.data.dataSets[0] : null;
    const seriesKeys = dataSet && dataSet.series ? Object.keys(dataSet.series) : [];
    const observations = seriesKeys.length > 0 ? dataSet.series[seriesKeys[0]].observations : null;
    if (!observations || typeof observations !== "object") {
      throw new ProviderError("NORGES_INVALID_RESPONSE", `Norges Bank 返回中找不到序列 ${series.key}`);
    }
    const rows = [];
    for (const [index, cell] of Object.entries(observations)) {
      const date = dates[Number(index)];
      const period = date && date.id ? String(date.id).slice(0, 10) : null;
      if (!period || !/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      const raw = Array.isArray(cell) ? cell[0] : cell;
      if (raw === undefined || raw === null || raw === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      rows.push({
        indicator: series.indicator,
        period,
        value,
        unit: series.unit,
        indicator_name: series.name,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "Norges Bank 无法计算日期");
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, now.getUTCDate()));
    const startPeriod = isoDate(start);
    const endPeriod = isoDate(end);
    const results = await Promise.all(SERIES.map((series) => this._fetchSeries(series, startPeriod, endPeriod, limit)));
    const rows = [];
    for (const seriesRows of results) rows.push(...seriesRows);
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: Object.fromEntries(SERIES.map((series) => [series.indicator.split(":")[1], series.unit])),
        date_range: { start: startPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.norges-bank.no/en/topics/statistics/open-data/",
      },
    };
  }
}

module.exports = { NorgesProvider, SERIES, ATTRIBUTION, LICENSE_REF };
