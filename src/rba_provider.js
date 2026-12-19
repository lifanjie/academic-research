"use strict";

/**
 * Reserve Bank of Australia Provider（macro）。
 *
 * 许可：licenses/rba/LICENSE.md（RBA 材料除 Excluded Material 外适用 CC BY 4.0；
 * Cash Rate 另受 RBA Copyright Notice 第 4 节特别条款约束，允许个人/商业使用并须署名，
 * 不得暗示 RBA 认可）。项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 RBA F1.1 表的 Cash Rate Target（月均）列，Series ID FIRMMCRT。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/rba/LICENSE.md";
const DISCLAIMER = "RBA 数据适用其 Copyright and Disclaimer Notice（多数材料 CC BY 4.0；Cash Rate 另有特别条款）；须署名 Reserve Bank of Australia，不得暗示 RBA 认可；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/rba/LICENSE.md";
const ATTRIBUTION = "Reserve Bank of Australia";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://www.rba.gov.au/statistics/tables/csv/f1.1-data.csv";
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

function toIsoDate(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || "").trim());
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

class RbaProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "rba", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if (typeof this._fetch !== "function") throw new Error("RbaProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `RBA provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(BASE_URL, {
        method: "GET",
        headers: { Accept: "text/csv,*/*", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "RBA_TIMEOUT" : "RBA_NETWORK_ERROR",
        aborted ? "RBA API 请求超时" : `RBA API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("RBA_HTTP_ERROR", `RBA 数据请求返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("RBA_INVALID_RESPONSE", "RBA 返回无法读取的 CSV");
    }
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.length > 0);
    const headerIndex = lines.findIndex((line) => line.startsWith("Title,"));
    if (headerIndex < 0) {
      throw new ProviderError("RBA_INVALID_RESPONSE", "RBA CSV 缺少 Title 表头行");
    }
    const headers = parseCsvLine(lines[headerIndex]).map((h) => h.trim());
    const dateIndex = headers.findIndex((h) => h.toLowerCase() === "title" || h.toLowerCase() === "date");
    const rateIndex = headers.findIndex((h) => h === "Cash Rate Target");
    if (dateIndex < 0 || rateIndex < 0) {
      throw new ProviderError("RBA_INVALID_RESPONSE", "RBA CSV 缺少日期或 Cash Rate Target 列");
    }
    const rows = [];
    for (let i = headerIndex + 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i]);
      if (cells.length <= Math.max(dateIndex, rateIndex)) continue;
      const period = toIsoDate(cells[dateIndex]);
      if (!period) continue;
      const raw = cells[rateIndex];
      if (raw === undefined || raw.trim() === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      rows.push({
        indicator: "rba:cash_rate_target",
        period,
        value,
        unit: "%",
        indicator_name: "Cash Rate Target (monthly average)",
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { cash_rate_target: "%" },
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.rba.gov.au/copyright/",
      },
    };
  }
}

module.exports = { RbaProvider, ATTRIBUTION, LICENSE_REF };
