"use strict";

/**
 * Bank of Japan (BOJ) Time-Series Data Search Provider（macro）。
 *
 * 许可：licenses/boj/LICENSE.md（BOJ 网站信息除商业用途等例外外可复制/转载，
 * 须注明来源 Bank of Japan；API 无需注册/密钥）。项目使用范围：本人非商业学术研究、
 * 本地缓存/归档、不公开不再分发。
 *
 * 使用 BOJ 时间序列：FM08/FXERD04（USD/JPY 即期，日度）与 FM01/STRDCLUCON
 * （无担保隔夜拆借利率，日度）。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/boj/LICENSE.md";
const DISCLAIMER = "Bank of Japan 数据须注明来源；商业用途复制/转载需事先许可；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/boj/LICENSE.md";
const ATTRIBUTION = "Bank of Japan";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://www.stat-search.boj.or.jp/api/v1/getDataCode";
const SERIES = [
  {
    db: "FM08",
    code: "FXERD04",
    indicator: "boj:usd_jpy",
    name: "US.Dollar/Yen Spot Rate at 17:00 in JST, Tokyo Market",
    unit: "日元/美元",
  },
  {
    db: "FM01",
    code: "STRDCLUCON",
    indicator: "boj:uncollateralized_overnight_call_rate",
    name: "Call Rate, Uncollateralized Overnight, Average (Daily)",
    unit: "%",
  },
];
const DEFAULT_TIMEOUT_MS = 20000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function toIsoDate(value) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(value || ""));
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

class BojProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "boj", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BojProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `BOJ provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchSeries(series, startDate, endDate, limit) {
    const url = `${BASE_URL}?format=json&lang=en&db=${series.db}&startDate=${startDate}&endDate=${endDate}&code=${series.code}`;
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
        aborted ? "BOJ_TIMEOUT" : "BOJ_NETWORK_ERROR",
        aborted ? "BOJ API 请求超时" : `BOJ API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BOJ_HTTP_ERROR", `BOJ API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("BOJ_INVALID_RESPONSE", "BOJ API 返回无法解析的 JSON");
    }
    if (!body || !Array.isArray(body.RESULTSET)) {
      throw new ProviderError("BOJ_INVALID_RESPONSE", "BOJ API 返回缺少 RESULTSET");
    }
    const result = body.RESULTSET.find((item) => item && item.SERIES_CODE === series.code);
    if (!result || !result.VALUES || !Array.isArray(result.VALUES.SURVEY_DATES)) {
      throw new ProviderError("BOJ_INVALID_RESPONSE", `BOJ 返回中找不到序列 ${series.code}`);
    }
    const dates = result.VALUES.SURVEY_DATES;
    const values = Array.isArray(result.VALUES.VALUES) ? result.VALUES.VALUES : [];
    const rows = [];
    for (let i = 0; i < dates.length; i++) {
      const period = toIsoDate(dates[i]);
      if (!period) continue;
      const raw = values[i];
      if (raw === null || raw === undefined || raw === "" || raw === "NA") continue;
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
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "BOJ 无法计算日期");
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, 1));
    const startDate = `${start.getUTCFullYear()}${String(start.getUTCMonth() + 1).padStart(2, "0")}`;
    const endDate = `${end.getUTCFullYear()}${String(end.getUTCMonth() + 1).padStart(2, "0")}`;
    const results = await Promise.all(SERIES.map((series) => this._fetchSeries(series, startDate, endDate, limit)));
    const rows = [];
    for (const seriesRows of results) rows.push(...seriesRows);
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
        license_url: "https://www.stat-search.boj.or.jp/info/notice_en.html",
      },
    };
  }
}

module.exports = { BojProvider, SERIES, ATTRIBUTION, LICENSE_REF };
