"use strict";

/**
 * Deutsche Bundesbank SDMX REST Provider（macro）。
 *
 * 许可：licenses/bundesbank/LICENSE.md（Bundesbank 网站一般内容可为其个人或职业用途保存/转发/复制，
 *   不得篡改或歪曲，须注明 “Source: Deutsche Bundesbank”；不暗示 Bundesbank 认可）。
 * 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 BBEX3 数据流 USD/EUR 每日参考汇率（key D.USD.EUR.BB.AC.000），SDMX-JSON，无需 API Key。
 * 行 indicator：bundesbank:EUR:USD；unit：USD/欧元；attribution：Deutsche Bundesbank。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/bundesbank/LICENSE.md";
const ATTRIBUTION = "Deutsche Bundesbank";
const DISCLAIMER = "Deutsche Bundesbank 数据使用须注明 “Source: Deutsche Bundesbank”，不得篡改/歪曲；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/bundesbank/LICENSE.md";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://api.statistiken.bundesbank.de/rest/data";
const SERIES = [
  {
    flow: "BBEX3",
    key: "D.USD.EUR.BB.AC.000",
    indicator: "bundesbank:EUR:USD",
    name: "US dollar/Euro exchange rate (Frankfurt daily reference rate)",
    unit: "USD/欧元",
  },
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

class BundesbankProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "bundesbank", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BundesbankProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Bundesbank provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchSeries(series, startPeriod, endPeriod, limit) {
    const url = `${BASE_URL}/${series.flow}/${series.key}?format=json&startPeriod=${startPeriod}&endPeriod=${endPeriod}`;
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
        aborted ? "BUNDESBANK_TIMEOUT" : "BUNDESBANK_NETWORK_ERROR",
        aborted ? "Bundesbank API 请求超时" : `Bundesbank API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BUNDESBANK_HTTP_ERROR", `Bundesbank API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("BUNDESBANK_INVALID_RESPONSE", "Bundesbank API 返回无法解析的 JSON");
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
      throw new ProviderError("BUNDESBANK_INVALID_RESPONSE", `Bundesbank 返回中找不到序列 ${series.flow}/${series.key}`);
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
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "Bundesbank 无法计算日期");
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const days = Math.max(30, limit * 2 + 14);
    const start = new Date(end.getTime() - days * 86400000);
    const startPeriod = isoDate(start);
    const endPeriod = isoDate(end);
    const rows = [];
    // 逐序列串行请求（不并发）；只做一次尝试，不重试、不绕过源端限流。
    for (const series of SERIES) {
      const seriesRows = await this._fetchSeries(series, startPeriod, endPeriod, limit);
      rows.push(...seriesRows);
    }
    if (!rows.length) {
      throw new ProviderError("NO_DATA", `Bundesbank 未返回 ${SERIES.length} 个序列的有效观测（可能为窗口内无数据或源端结构变化）`);
    }
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: Object.fromEntries(SERIES.map((series) => [series.indicator, series.unit])),
        date_range: { start: startPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.bundesbank.de/en/homepage/user-information/conditions-for-the-general-use-of-the-website-764706",
      },
    };
  }
}

module.exports = { BundesbankProvider, SERIES, ATTRIBUTION, LICENSE_REF };
