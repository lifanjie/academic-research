"use strict";

/**
 * OECD Provider（macro）。
 *
 * 许可：licenses/oecd/LICENSE.md（OECD Terms & Conditions；特定数据集/第三方可能另有
 * 限制；使用须按数据引用格式署名）。项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 OECD SDMX API 的 Composite leading indicators（CLI）月度数据。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/oecd/LICENSE.md";
const DISCLAIMER = "OECD 数据按 OECD Terms & Conditions 使用（特定数据集或第三方可能另有附加限制）；须按引用格式署名 OECD；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/oecd/LICENSE.md";
const ATTRIBUTION = "OECD";
const CAPABILITIES = ["macro"];
const AREAS = [
  "G20", "USA", "CHN", "JPN", "DEU", "FRA", "GBR", "AUS",
  "ARG", "BRA", "CAN", "IND", "IDN", "ITA", "KOR", "MEX",
  "RUS", "SAU", "TUR", "ZAF",
];
const BASE_URL = "https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI/.M.LI...AA...H";
const DEFAULT_TIMEOUT_MS = 30000;
const USER_AGENT = "academic-research-data/0.4 (academic research)";
// OECD API 在 2026-12-16 对多数 startPeriod/endPeriod 组合返回 500；2025-01 起可稳定读取。
const START_PERIOD = "2025-01";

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

class OecdProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "oecd", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("OecdProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `OECD provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "OECD 无法计算日期");
    const endPeriod = monthString(now);
    const startPeriod = START_PERIOD;
    const allowed = new Set(AREAS);
    const url = `${BASE_URL}?startPeriod=${startPeriod}&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv,application/xml,*/*", "User-Agent": USER_AGENT },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "OECD_TIMEOUT" : "OECD_NETWORK_ERROR",
        aborted ? "OECD API 请求超时" : `OECD API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("OECD_HTTP_ERROR", `OECD API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("OECD_INVALID_RESPONSE", "OECD API 返回无法读取的 CSV");
    }
    const byArea = new Map();
    for (const item of parseCsv(text)) {
      const area = String(item.REF_AREA || "").trim();
      if (!allowed.has(area)) continue;
      const period = String(item.TIME_PERIOD || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const value = item.OBS_VALUE === undefined || item.OBS_VALUE === "" ? null : Number(item.OBS_VALUE);
      if (value === null || !Number.isFinite(value)) continue;
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area).push({
        indicator: `oecd:${area}:cli`,
        period,
        value,
        unit: "Index",
        indicator_name: `Composite leading indicator (CLI) - ${String(item["Reference area"] || area).trim()}`,
        attribution: ATTRIBUTION,
      });
    }
    const rows = [];
    for (const area of AREAS) {
      const list = byArea.get(area) || [];
      list.sort((a, b) => b.period.localeCompare(a.period));
      rows.push(...list.slice(0, limit));
    }
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { cli: "Index" },
        date_range: { start: startPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.oecd.org/en/about/terms-conditions.html",
      },
    };
  }
}

module.exports = { OecdProvider, AREAS, ATTRIBUTION, LICENSE_REF };
