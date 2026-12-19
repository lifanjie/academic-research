"use strict";

/**
 * Swiss National Bank (SNB) Data Portal Provider（macro）。
 *
 * 许可：licenses/snb/LICENSE.md（SNB 数据可用于非商业目的并须注明来源；不得商业使用）；
 * 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 SNB data portal 序列：
 * - snboffzisa：Switzerland - SNB policy rate（月频）
 * - devkum：USD/CHF 月均汇率（CHF per USD）
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/snb/LICENSE.md";
const DISCLAIMER = "Swiss National Bank 数据仅用于非商业目的并须注明来源；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/snb/LICENSE.md";
const ATTRIBUTION = "Swiss National Bank";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://data.snb.ch/api/cube";
const DEFAULT_TIMEOUT_MS = 20000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

class SnbProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "snb", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if (typeof this._fetch !== "function") throw new Error("SnbProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `SNB provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchCube(cube) {
    const url = `${BASE_URL}/${cube}/data/json/en`;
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
        aborted ? "SNB_TIMEOUT" : "SNB_NETWORK_ERROR",
        aborted ? "SNB API 请求超时" : `SNB API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("SNB_HTTP_ERROR", `SNB API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("SNB_INVALID_RESPONSE", "SNB API 返回无法解析的 JSON");
    }
    if (!body || !Array.isArray(body.timeseries)) {
      throw new ProviderError("SNB_INVALID_RESPONSE", "SNB API 返回缺少 timeseries");
    }
    return body.timeseries;
  }

  _extract(seriesList, keyFragment, indicator, indicatorName, unit, limit) {
    const series = seriesList.find((item) => item && item.metadata && String(item.metadata.key || "").includes(keyFragment));
    if (!series) {
      throw new ProviderError("SNB_INVALID_RESPONSE", `SNB 返回中找不到序列 ${keyFragment}`);
    }
    const rows = [];
    for (const item of series.values || []) {
      const period = String(item.date || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      if (item.value === null || item.value === undefined || item.value === "") continue;
      const value = Number(item.value);
      if (!Number.isFinite(value)) continue;
      rows.push({
        indicator,
        period,
        value,
        unit,
        indicator_name: indicatorName,
        attribution: ATTRIBUTION,
      });
    }
    rows.sort((a, b) => b.period.localeCompare(a.period));
    return rows.slice(0, limit);
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const [policySeries, fxSeries] = await Promise.all([
      this._fetchCube("snboffzisa"),
      this._fetchCube("devkum"),
    ]);
    const policyRows = this._extract(policySeries, "{LZ}", "snb:policy_rate", "SNB policy rate", "%", limit);
    const fxRows = this._extract(fxSeries, "{M0,USD1}", "snb:exchange_rate:usd_chf", "USD/CHF monthly average (CHF per USD)", "CHF/美元", limit);
    const rows = [...policyRows, ...fxRows];
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: { policy_rate: "%", exchange_rate: "CHF/美元" },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.snb.ch/en/srv/disclaimer_copyright",
      },
    };
  }
}

module.exports = { SnbProvider, ATTRIBUTION, LICENSE_REF };
