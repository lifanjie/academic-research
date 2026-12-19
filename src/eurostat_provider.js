"use strict";

/**
 * Eurostat Provider（macro）。
 *
 * 许可：licenses/eurostat/LICENSE.md（Eurostat 免费复用，须注明来源、如修改须说明；
 * 第三方/微数据等例外另有限制）。项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 Eurostat SDMX 2.1 API 的 une_rt_m（月度失业率）数据。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/eurostat/LICENSE.md";
const DISCLAIMER = "Eurostat 数据可免费复用，须注明来源；如修改须说明；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/eurostat/LICENSE.md";
const ATTRIBUTION = "Eurostat";
const CAPABILITIES = ["macro"];
const GEOS = [
  { code: "EU27_2020", label: "EU27 (2020)" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
  { code: "IT", label: "Italy" },
  { code: "ES", label: "Spain" },
];
const BASE_URL = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/une_rt_m";
const GDP_BASE_URL = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/nama_10_gdp";
const HICP_BASE_URL = "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/prc_hicp_manr";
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

class EurostatProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "eurostat", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("EurostatProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Eurostat provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _requestGeo(geo, startPeriod, endPeriod, limit) {
    const key = `M.SA.TOTAL.PC_ACT.T.${geo.code}`;
    const url = `${BASE_URL}/${key}?format=SDMX-CSV&startPeriod=${startPeriod}&endPeriod=${endPeriod}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "*/*" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "EUROSTAT_TIMEOUT" : "EUROSTAT_NETWORK_ERROR",
        aborted ? "Eurostat API 请求超时" : `Eurostat API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("EUROSTAT_HTTP_ERROR", `Eurostat API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("EUROSTAT_INVALID_RESPONSE", "Eurostat API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `eurostat:${geo.code}:unemployment_rate`,
        period,
        value,
        unit: "%",
        indicator_name: `Unemployment rate (SA) - ${geo.label}`,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _requestGdp(geo, startYear, endYear, limit) {
    const key = `A.CP_MEUR.B1GQ.${geo.code}`;
    const url = `${GDP_BASE_URL}/${key}?format=SDMX-CSV&startPeriod=${startYear}&endPeriod=${endYear}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, { method: "GET", headers: { Accept: "*/*" }, signal: controller.signal });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "EUROSTAT_TIMEOUT" : "EUROSTAT_NETWORK_ERROR",
        aborted ? "Eurostat API 请求超时" : `Eurostat API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("EUROSTAT_HTTP_ERROR", `Eurostat API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("EUROSTAT_INVALID_RESPONSE", "Eurostat API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `eurostat:${geo.code}:gdp_current_meur`,
        period,
        value,
        unit: "百万欧元",
        indicator_name: `GDP at current prices (million EUR) - ${geo.label}`,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _requestHicp(geo, startPeriod, endPeriod, limit) {
    const key = `M.RCH_A.CP00.${geo.code}`;
    const url = `${HICP_BASE_URL}/${key}?format=SDMX-CSV&startPeriod=${startPeriod}&endPeriod=${endPeriod}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, { method: "GET", headers: { Accept: "*/*" }, signal: controller.signal });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "EUROSTAT_TIMEOUT" : "EUROSTAT_NETWORK_ERROR",
        aborted ? "Eurostat API 请求超时" : `Eurostat API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("EUROSTAT_HTTP_ERROR", `Eurostat API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("EUROSTAT_INVALID_RESPONSE", "Eurostat API 返回无法读取的 CSV");
    }
    const rows = [];
    for (const item of parseCsv(text)) {
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      rows.push({
        indicator: `eurostat:${geo.code}:hicp_annual_rate`,
        period,
        value,
        unit: "%",
        indicator_name: `HICP annual rate of change - ${geo.label}`,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "Eurostat 无法计算日期");
    const endPeriod = monthString(now);
    const startDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, 1));
    const startPeriod = monthString(startDate);
    const startYear = String(now.getUTCFullYear() - 24);
    const endYear = String(now.getUTCFullYear());
    const results = await Promise.all([
      ...GEOS.map((geo) => this._requestGeo(geo, startPeriod, endPeriod, limit)),
      ...GEOS.map((geo) => this._requestGdp(geo, startYear, endYear, limit)),
      ...GEOS.map((geo) => this._requestHicp(geo, startPeriod, endPeriod, limit)),
    ]);
    const rows = [];
    for (const rowsForGeo of results) rows.push(...rowsForGeo);
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { unemployment_rate: "%", gdp_current_meur: "百万欧元", hicp_annual_rate: "%" },
        date_range: { start: startPeriod, end: endPeriod },
        gdp_date_range: { start: startYear, end: endYear },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://ec.europa.eu/eurostat/web/main/help/copyright-notice",
      },
    };
  }
}

module.exports = { EurostatProvider, GEOS, ATTRIBUTION, LICENSE_REF };
