"use strict";

const { DataProvider, ProviderError } = require("./provider");

const IMF_URL = "https://www.imf.org/external/datamapper/api/v1";

class IMFProvider extends DataProvider {
  constructor(options) {
    const opts = options || {};
    super({ name: opts.name || "imf", authorization: "open-licensed", authorizationRef: "licenses/imf/LICENSE.md" });
    this.baseUrl = opts.baseUrl || IMF_URL;
    this.fetchImpl = opts.fetchImpl || globalThis.fetch;
  }

  capabilities() { return ["macro"]; }

  async fetch(capability, params) {
    if (capability !== "macro") throw new ProviderError("CAPABILITY_NOT_SUPPORTED", "IMF provider 仅支持 macro");
    const p = params || {};
    const indicator = String(p.imf_indicator || "NGDP_RPCH").trim();
    if (!/^[A-Z0-9_]{2,40}$/.test(indicator)) throw new ProviderError("INVALID_PARAM", "imf_indicator 格式不合法");
    const countries = String(p.countries || "CHN,USA,JPN").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean).slice(0, 20);
    const url = `${this.baseUrl}/${encodeURIComponent(indicator)}`;
    if (typeof this.fetchImpl !== "function") throw new ProviderError("NETWORK_ERROR", "当前 Node 环境不支持 fetch");
    let response;
    try { response = await this.fetchImpl(url, { headers: { Accept: "application/json" } }); } catch (err) { throw new ProviderError("NETWORK_ERROR", `IMF 请求失败：${err.message}`); }
    if (!response || !response.ok) throw new ProviderError("HTTP_ERROR", `IMF HTTP 状态异常：${response ? response.status : "unknown"}`);
    let payload;
    try { payload = await response.json(); } catch (err) { throw new ProviderError("INVALID_RESPONSE", "IMF 返回不是合法 JSON"); }
    const values = payload && payload.values && payload.values[indicator] ? payload.values[indicator] : {};
    const rows = [];
    for (const country of countries) {
      const series = values[country] || {};
      for (const [period, value] of Object.entries(series)) {
        if (value === null || value === undefined || !Number.isFinite(Number(value))) continue;
        rows.push({ indicator: `imf:${indicator}:${country}`, period, value: Number(value), unit: "%", attribution: "International Monetary Fund (IMF)" });
      }
    }
    rows.sort((a, b) => String(a.period).localeCompare(String(b.period)));
    const limit = Math.max(1, Math.min(1000, Number.isInteger(Number(p.limit)) ? Number(p.limit) : 60));
    const selected = rows.slice(-limit);
    return { source: this.name, data: { indicator, countries, count: selected.length, fields: ["indicator", "period", "value", "unit", "attribution"], units: { value: "%" }, rows: selected }, meta: { data_status: "open-licensed", attribution: "International Monetary Fund (IMF)" } };
  }
}

module.exports = { IMFProvider };
