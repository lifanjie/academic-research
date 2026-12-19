"use strict";

/**
 * Statistics Canada（加拿大统计局）Web Data Service Provider（macro）。
 *
 * 许可：licenses/statcan/LICENSE.md（Statistics Canada Open Licence；须注明来源，不得暗示 Statistics Canada 认可）。
 * 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 WDS REST 接口 getDataFromVectorsAndLatestNPeriods（POST JSON；无 API Key）：
 *   - 41690973：Consumer Price Index (CPI), all-items, Canada, monthly, 2002=100, not seasonally adjusted（表 18-10-0004-01）
 *   - 2062815 ：Unemployment rate, 15 years and over, both sexes, Canada, monthly, seasonally adjusted（表 14-10-0287-01）
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/statcan/LICENSE.md";
const SOURCE_NAME = "Statistics Canada";
const DISCLAIMER = "Statistics Canada（加拿大统计局）Web Data Service 公开数据，适用 Statistics Canada Open Licence（须注明来源；不得暗示 Statistics Canada 认可）：Source: Statistics Canada, Table 18-10-0004-01 and Table 14-10-0287-01. Reproduced and distributed on an \"as is\" basis with the permission of Statistics Canada. 仅用于本人非商业学术研究、本地缓存/归档、不公开不再分发；不构成投资建议。许可：licenses/statcan/LICENSE.md";
const CAPABILITIES = ["macro"];
const ENDPOINT = "https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods";
const DEFAULT_TIMEOUT_MS = 20000;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 24;
// WDS 月频序列：frequencyCode 6 = Monthly
const SERIES = [
  {
    vectorId: 41690973,
    indicator: "statcan:ca_cpi_all_items",
    name: "Consumer Price Index (CPI), all-items, Canada, monthly, 2002=100, not seasonally adjusted",
    unit: "指数（2002=100）",
  },
  {
    vectorId: 2062815,
    indicator: "statcan:ca_unemployment_rate",
    name: "Unemployment rate, 15 years and over, both sexes, Canada, monthly, seasonally adjusted",
    unit: "%",
  },
];
const FIELDS = ["indicator", "period", "value", "unit", "indicator_name", "attribution"];

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

class StatcanProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "statcan", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if (typeof this._fetch !== "function") throw new Error("StatcanProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Statistics Canada provider 当前仅支持 macro，不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, MAX_LIMIT, DEFAULT_LIMIT);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "academic-research-data/0.4 (academic research)",
        },
        body: JSON.stringify(SERIES.map((s) => ({ vectorId: s.vectorId, latestN: limit }))),
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "STATCAN_TIMEOUT" : "STATCAN_NETWORK_ERROR",
        aborted ? "Statistics Canada WDS API 请求超时" : `Statistics Canada WDS API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("STATCAN_HTTP_ERROR", `Statistics Canada WDS API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("STATCAN_INVALID_RESPONSE", "Statistics Canada WDS API 返回无法解析的 JSON");
    }
    if (!Array.isArray(body)) {
      throw new ProviderError("STATCAN_INVALID_RESPONSE", "Statistics Canada WDS API 返回格式不符合预期（应为数组）");
    }
    const byVector = new Map();
    for (const item of body) {
      const vectorId = item && item.object && Number(item.object.vectorId);
      if (Number.isFinite(vectorId)) byVector.set(vectorId, item);
    }
    const rows = [];
    for (const series of SERIES) {
      const item = byVector.get(series.vectorId);
      if (!item || item.status !== "SUCCESS") {
        throw new ProviderError("STATCAN_VECTOR_ERROR", `Statistics Canada WDS 序列 ${series.vectorId} 返回异常状态：${item && item.status ? item.status : "缺失"}`);
      }
      const points = Array.isArray(item.object.vectorDataPoint) ? item.object.vectorDataPoint : [];
      const seriesRows = [];
      for (const point of points) {
        if (!point) continue;
        if (point.frequencyCode !== undefined && point.frequencyCode !== null && Number(point.frequencyCode) !== 6) continue;
        const rawPeriod = String(point.refPer || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(rawPeriod)) continue;
        const period = rawPeriod.slice(0, 7);
        if (point.value === null || point.value === undefined || point.value === "") continue;
        const value = Number(point.value);
        if (!Number.isFinite(value)) continue;
        seriesRows.push({
          indicator: series.indicator,
          period,
          value,
          unit: series.unit,
          indicator_name: series.name,
          attribution: SOURCE_NAME,
        });
      }
      // 按 period 倒序（最新在前），同一 indicator 内按 period 去重并截断到 limit
      seriesRows.sort((a, b) => b.period.localeCompare(a.period));
      const seen = new Set();
      const unique = [];
      for (const row of seriesRows) {
        if (seen.has(row.period)) continue;
        seen.add(row.period);
        unique.push(row);
      }
      for (const row of unique.slice(0, limit)) rows.push(row);
    }
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: FIELDS.slice(),
        units: {},
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { StatcanProvider };
