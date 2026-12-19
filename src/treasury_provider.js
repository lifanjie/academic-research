"use strict";

/**
 * U.S. Treasury Fiscal Data Provider（macro）。
 *
 * 许可：licenses/treasury/LICENSE.md（Treasury Fiscal Data 数据可自由复制、适配、
 * 再分发及用于非商业/商业用途；API 无需 token）。项目使用范围：本人非商业学术研究、
 * 本地缓存/归档、不公开不再分发。
 *
 * 使用 Treasury Fiscal Data API 的 Average Interest Rates on U.S. Treasury Securities。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/treasury/LICENSE.md";
const DISCLAIMER = "U.S. Department of the Treasury, Bureau of the Fiscal Service Fiscal Data 为开放数据（可复制/适配/再分发，非商业或商业用途）；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；按 as-is 提供；不构成投资建议。许可：licenses/treasury/LICENSE.md";
const ATTRIBUTION = "U.S. Department of the Treasury, Bureau of the Fiscal Service (Fiscal Data)";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates";
const DEBT_URL = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny";
const YIELD_URL = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv";
const SERIES = [
  { desc: "Treasury Bills", key: "treasury_bills" },
  { desc: "Treasury Notes", key: "treasury_notes" },
  { desc: "Treasury Bonds", key: "treasury_bonds" },
  { desc: "Treasury Inflation-Protected Securities (TIPS)", key: "tips" },
  { desc: "Treasury Floating Rate Notes (FRN)", key: "frn" },
];
const DEBT_SERIES = [
  { key: "total_public_debt", field: "tot_pub_debt_out_amt", label: "Total public debt outstanding" },
  { key: "debt_held_public", field: "debt_held_public_amt", label: "Debt held by the public" },
  { key: "intragovernmental_holdings", field: "intragov_hold_amt", label: "Intragovernmental holdings" },
];
const YIELD_SERIES = [
  { key: "3m", column: "3 Mo" },
  { key: "2y", column: "2 Yr" },
  { key: "10y", column: "10 Yr" },
];
const BILL_SERIES = [
  { key: "4w", column: "4 WEEKS COUPON EQUIVALENT" },
  { key: "13w", column: "13 WEEKS COUPON EQUIVALENT" },
  { key: "26w", column: "26 WEEKS COUPON EQUIVALENT" },
];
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
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

class TreasuryProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "treasury", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("TreasuryProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Treasury provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchDebt(limit) {
    const url = `${DEBT_URL}?sort=-record_date&page[size]=500`;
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
        aborted ? "TREASURY_TIMEOUT" : "TREASURY_NETWORK_ERROR",
        aborted ? "Treasury API 请求超时" : `Treasury API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("TREASURY_HTTP_ERROR", `Treasury API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury API 返回无法解析的 JSON");
    }
    if (!body || !Array.isArray(body.data)) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury API 返回缺少 data 数组");
    }
    const byKey = new Map(DEBT_SERIES.map((s) => [s.key, []]));
    for (const item of body.data) {
      const period = String(item.record_date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      for (const series of DEBT_SERIES) {
        const raw = item[series.field];
        if (raw === undefined || raw === "") continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) continue;
        byKey.get(series.key).push({
          indicator: `treasury:debt_to_penny:${series.key}`,
          period,
          value,
          unit: "美元",
          indicator_name: series.label,
          attribution: ATTRIBUTION,
        });
      }
    }
    const rows = [];
    for (const series of DEBT_SERIES) {
      const list = byKey.get(series.key);
      list.sort((a, b) => b.period.localeCompare(a.period));
      rows.push(...list.slice(0, limit));
    }
    return rows;
  }

  async _fetchYields(limit) {
    const year = new Date(this._now()).getUTCFullYear();
    const url = `${YIELD_URL}/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv,*/*", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "TREASURY_TIMEOUT" : "TREASURY_NETWORK_ERROR",
        aborted ? "Treasury API 请求超时" : `Treasury API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("TREASURY_HTTP_ERROR", `Treasury API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 收益率曲线返回无法读取的 CSV");
    }
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length === 0) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 收益率曲线返回空内容");
    }
    const headers = parseCsvLine(lines[0]).map((h) => h.trim());
    const dateIndex = headers.findIndex((h) => h === "Date");
    if (dateIndex < 0) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 收益率曲线缺少 Date 列");
    }
    const columns = new Map(YIELD_SERIES.map((s) => [s.column, headers.indexOf(s.column)]));
    if ([...columns.values()].some((idx) => idx < 0)) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 收益率曲线缺少目标期限列");
    }
    const byKey = new Map(YIELD_SERIES.map((s) => [s.key, []]));
    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i]);
      const period = toIsoDate(cells[dateIndex]);
      if (!period) continue;
      for (const series of YIELD_SERIES) {
        const raw = cells[columns.get(series.column)];
        if (raw === undefined || raw.trim() === "") continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) continue;
        byKey.get(series.key).push({
          indicator: `treasury:yield_curve:${series.key}`,
          period,
          value,
          unit: "%",
          indicator_name: `Treasury yield curve - ${series.column}`,
          attribution: ATTRIBUTION,
        });
      }
    }
    const rows = [];
    for (const series of YIELD_SERIES) {
      const list = byKey.get(series.key);
      list.sort((a, b) => b.period.localeCompare(a.period));
      rows.push(...list.slice(0, limit));
    }
    return rows;
  }

  async _fetchBills(limit) {
    const year = new Date(this._now()).getUTCFullYear();
    const url = `${YIELD_URL}/${year}/all?type=daily_treasury_bill_rates&field_tdr_date_value=${year}&page&_format=csv`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(url, {
        method: "GET",
        headers: { Accept: "text/csv,*/*", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "TREASURY_TIMEOUT" : "TREASURY_NETWORK_ERROR",
        aborted ? "Treasury API 请求超时" : `Treasury API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("TREASURY_HTTP_ERROR", `Treasury API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 国库券利率返回无法读取的 CSV");
    }
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.length > 0);
    if (lines.length === 0) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 国库券利率返回空内容");
    }
    const headers = parseCsvLine(lines[0]).map((h) => h.trim());
    const dateIndex = headers.findIndex((h) => h === "Date");
    if (dateIndex < 0) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 国库券利率缺少 Date 列");
    }
    const columns = new Map(BILL_SERIES.map((s) => [s.column, headers.indexOf(s.column)]));
    if ([...columns.values()].some((idx) => idx < 0)) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury 国库券利率缺少目标期限列");
    }
    const byKey = new Map(BILL_SERIES.map((s) => [s.name || s.key, []]));
    for (let i = 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i]);
      const period = toIsoDate(cells[dateIndex]);
      if (!period) continue;
      for (const series of BILL_SERIES) {
        const raw = cells[columns.get(series.column)];
        if (raw === undefined || raw.trim() === "") continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) continue;
        byKey.get(series.key).push({
          indicator: `treasury:bill_rate:${series.key}`,
          period,
          value,
          unit: "%",
          indicator_name: `Treasury bill rate - ${series.column}`,
          attribution: ATTRIBUTION,
        });
      }
    }
    const rows = [];
    for (const series of BILL_SERIES) {
      const list = byKey.get(series.key);
      list.sort((a, b) => b.period.localeCompare(a.period));
      rows.push(...list.slice(0, limit));
    }
    return rows;
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const url = `${BASE_URL}?sort=-record_date&page[size]=500`;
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
        aborted ? "TREASURY_TIMEOUT" : "TREASURY_NETWORK_ERROR",
        aborted ? "Treasury API 请求超时" : `Treasury API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("TREASURY_HTTP_ERROR", `Treasury API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury API 返回无法解析的 JSON");
    }
    if (!body || !Array.isArray(body.data)) {
      throw new ProviderError("TREASURY_INVALID_RESPONSE", "Treasury API 返回缺少 data 数组");
    }
    const byKey = new Map(SERIES.map((s) => [s.desc, { key: s.key, rows: [] }]));
    for (const item of body.data) {
      const desc = String(item.security_desc || "").trim();
      const series = byKey.get(desc);
      if (!series) continue;
      const period = String(item.record_date || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(period)) continue;
      const value = item.avg_interest_rate_amt === undefined || item.avg_interest_rate_amt === ""
        ? null : Number(item.avg_interest_rate_amt);
      if (value === null || !Number.isFinite(value)) continue;
      series.rows.push({
        indicator: `treasury:avg_interest_rate:${series.key}`,
        period,
        value,
        unit: "%",
        indicator_name: `Average interest rate - ${desc}`,
        attribution: ATTRIBUTION,
      });
    }
    const rows = [];
    for (const series of SERIES) {
      const list = byKey.get(series.desc).rows;
      list.sort((a, b) => b.period.localeCompare(a.period));
      rows.push(...list.slice(0, limit));
    }
    rows.push(...await this._fetchDebt(limit));
    rows.push(...await this._fetchYields(limit));
    rows.push(...await this._fetchBills(limit));
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { avg_interest_rate: "%", debt_to_penny: "美元", yield_curve: "%", bill_rate: "%" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://fiscaldata.treasury.gov/about-us/",
      },
    };
  }
}

module.exports = { TreasuryProvider, SERIES, ATTRIBUTION, LICENSE_REF };
