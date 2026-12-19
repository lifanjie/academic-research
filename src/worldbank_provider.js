"use strict";

/**
 * World Bank Open Data Provider（macro）。
 *
 * 许可：licenses/worldbank/LICENSE.md（World Bank 自产 WDI 数据集默认 CC BY 4.0，
 * 需署名 World Bank；其他数据集需逐项核对）。项目使用范围：本人非商业学术研究、
 * 本地缓存/归档、不公开不再分发。
 *
 * 通过 World Bank Data API v2 读取最近若干年观测值；无 API Key、无单独登录。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/worldbank/LICENSE.md";
const DISCLAIMER = "World Bank 开放数据（WDI）按 CC BY 4.0 使用，署名：World Bank, World Development Indicators (CC BY 4.0)；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/worldbank/LICENSE.md";
const ATTRIBUTION = "World Bank, World Development Indicators (CC BY 4.0)";
const CAPABILITIES = ["macro"];
const INDICATORS = [
  { id: "NY.GDP.MKTP.KD.ZG", key: "gdp_growth", unit: "%", name: "GDP growth (annual %)" },
  { id: "NY.GDP.MKTP.CD", key: "gdp_current_usd", unit: "美元", name: "GDP (current US$)" },
  { id: "NY.GDP.PCAP.CD", key: "gdp_per_capita_current_usd", unit: "美元/人", name: "GDP per capita (current US$)" },
  { id: "NY.GDP.PCAP.PP.CD", key: "gdp_per_capita_ppp_usd", unit: "国际元/人", name: "GDP per capita, PPP (current international $)" },
  { id: "FP.CPI.TOTL.ZG", key: "cpi_inflation", unit: "%", name: "Inflation, consumer prices (annual %)" },
  { id: "SP.POP.TOTL", key: "population", unit: "人", name: "Population, total" },
  { id: "SP.POP.GROW", key: "population_growth", unit: "%", name: "Population growth (annual %)" },
  { id: "SP.DYN.LE00.IN", key: "life_expectancy", unit: "年", name: "Life expectancy at birth, total (years)" },
  { id: "SP.DYN.TFRT.IN", key: "fertility_rate", unit: "每名妇女生育数", name: "Fertility rate, total (births per woman)" },
  { id: "SP.URB.TOTL.IN.ZS", key: "urban_population_pct", unit: "%", name: "Urban population (% of total population)" },
  { id: "NE.EXP.GNFS.ZS", key: "exports_pct_gdp", unit: "%", name: "Exports of goods and services (% of GDP)" },
  { id: "NY.GDP.PCAP.KD.ZG", key: "gdp_per_capita_growth", unit: "%", name: "GDP per capita growth (annual %)" },
  { id: "NV.IND.TOTL.ZS", key: "industry_value_added_pct_gdp", unit: "%", name: "Industry (including construction), value added (% of GDP)" },
  { id: "NV.SRV.TOTL.ZS", key: "services_value_added_pct_gdp", unit: "%", name: "Services, value added (% of GDP)" },
  { id: "SL.UEM.TOTL.ZS", key: "unemployment_rate", unit: "%", name: "Unemployment, total (% of total labor force) (modeled ILO estimate)" },
];
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_COUNTRIES = ["CHN", "USA", "JPN", "DEU", "IND"];

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

class WorldBankProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "worldbank", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if (typeof this._fetch !== "function") {
      throw new Error("WorldBankProvider requires fetch");
    }
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `World Bank provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _requestIndicator(country, indicator, limit) {
    const url = `https://api.worldbank.org/v2/country/${encodeURIComponent(country)}/indicator/${encodeURIComponent(indicator.id)}?format=json&per_page=${Math.max(limit * 2, 10)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "WORLDBANK_TIMEOUT" : "WORLDBANK_NETWORK_ERROR",
        aborted ? "World Bank API 请求超时" : `World Bank API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("WORLDBANK_HTTP_ERROR", `World Bank API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let payload;
    try {
      payload = await response.json();
    } catch (err) {
      throw new ProviderError("WORLDBANK_INVALID_RESPONSE", "World Bank API 返回非 JSON 响应");
    }
    const list = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : null;
    if (!list) {
      const detail = Array.isArray(payload) && payload[0] && payload[0].message ? `：${payload[0].message}` : "";
      throw new ProviderError("WORLDBANK_INVALID_RESPONSE", `World Bank API 返回格式不符合预期${detail}`);
    }
    const rows = [];
    for (const item of list) {
      if (!item) continue;
      const value = item.value === null || item.value === undefined || item.value === "" ? null : Number(item.value);
      if (value === null || !Number.isFinite(value)) continue;
      const period = String(item.date || "").trim();
      if (!/^\d{4}$/.test(period)) continue;
      rows.push({
        indicator: `wb:${country}:${indicator.key}`,
        period,
        value,
        unit: indicator.unit,
        indicator_name: indicator.name,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const requested = p.country === undefined || p.country === null || p.country === ""
      ? DEFAULT_COUNTRIES
      : Array.isArray(p.country) ? p.country : [p.country];
    const countries = requested.map((item) => String(item).trim().toUpperCase()).filter((item) => item.length > 0);
    if (countries.length === 0 || countries.some((country) => !/^[A-Z0-9]{3}$/.test(country))) {
      throw new ProviderError("INVALID_PARAM", "worldbank country 须为 3 位国家/地区代码（如 CHN）");
    }
    const limit = clampInt(p.limit, 1, 30, 5);
    const tasks = [];
    for (const country of countries) {
      for (const indicator of INDICATORS) {
        tasks.push(this._requestIndicator(country, indicator, limit));
      }
    }
    const results = await Promise.all(tasks);
    const rows = [];
    for (const rowsForIndicator of results) rows.push(...rowsForIndicator);
    return {
      source: this.name,
      data: {
        ...(countries.length === 1 ? { country: countries[0] } : {}),
        countries,
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: Object.fromEntries(INDICATORS.map((indicator) => [indicator.key, indicator.unit])),
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://datacatalog.worldbank.org/public-licenses",
      },
    };
  }
}

module.exports = { WorldBankProvider, INDICATORS, DEFAULT_COUNTRIES, ATTRIBUTION, LICENSE_REF };
