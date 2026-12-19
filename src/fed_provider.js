"use strict";

/**
 * Federal Reserve Board H.15 Provider（macro）。
 *
 * 许可：licenses/fed/LICENSE.md（Board 网站信息除另有说明外为 public domain，可复制/分发，
 * 须注明来源；不暗示 Board 认可）。项目使用范围：本人非商业学术研究、本地缓存/归档、
 * 不公开不再分发。
 *
 * 使用 H.15 Selected Interest Rates 月度平均值，Series ID RIFSPFF_N.M
 * （Federal funds effective rate），通过 Data Download Program package CSV 读取。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/fed/LICENSE.md";
const DISCLAIMER = "Federal Reserve Board 网站信息除另有说明外为 public domain，可复制/分发并请注明来源；不暗示 Board 认可；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/fed/LICENSE.md";
const ATTRIBUTION = "Board of Governors of the Federal Reserve System";
const CAPABILITIES = ["macro"];
const PACKAGE_URL = "https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=d7e27b7b09a3a7feae95b9c61781fcd8&lastobs=60&filetype=csv&label=include&layout=seriescolumn&type=package";
const SERIES_ID = "RIFSPFF_N.M";
const SERIES = {
  id: SERIES_ID,
  indicator: "fed:federal_funds_effective_rate",
  name: "Federal funds effective rate (monthly average)",
  unit: "%",
};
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

class FedProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "fed", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    if (typeof this._fetch !== "function") throw new Error("FedProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Federal Reserve provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchMacro(p) {
    const limit = clampInt(p.limit, 1, 60, 12);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);
    let response;
    try {
      response = await this._fetch(PACKAGE_URL, {
        method: "GET",
        headers: { Accept: "text/csv,*/*", "User-Agent": "academic-research-data/0.4 (academic research)" },
        signal: controller.signal,
      });
    } catch (err) {
      const aborted = err && (err.name === "AbortError" || err.name === "TimeoutError");
      throw new ProviderError(
        aborted ? "FED_TIMEOUT" : "FED_NETWORK_ERROR",
        aborted ? "Federal Reserve API 请求超时" : `Federal Reserve API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("FED_HTTP_ERROR", `Federal Reserve API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new ProviderError("FED_INVALID_RESPONSE", "Federal Reserve 返回无法读取的 CSV");
    }
    const lines = String(text || "").split(/\r?\n/).filter((line) => line.length > 0);
    const headerIndex = lines.findIndex((line) => parseCsvLine(line)[0].replace(/^\uFEFF/, "").trim() === "Time Period");
    if (headerIndex < 0) {
      throw new ProviderError("FED_INVALID_RESPONSE", "Federal Reserve CSV 缺少 Time Period 表头");
    }
    const headers = parseCsvLine(lines[headerIndex]).map((h) => h.trim());
    const seriesIndex = headers.indexOf(SERIES.id);
    if (seriesIndex < 0) {
      throw new ProviderError("FED_INVALID_RESPONSE", `Federal Reserve CSV 缺少序列 ${SERIES.id}`);
    }
    const rows = [];
    for (let i = headerIndex + 1; i < lines.length; i++) {
      const cells = parseCsvLine(lines[i]);
      const period = String(cells[0] || "").trim();
      if (!/^\d{4}-\d{2}$/.test(period)) continue;
      const raw = cells[seriesIndex];
      if (raw === undefined || raw.trim() === "") continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      rows.push({
        indicator: SERIES.indicator,
        period,
        value,
        unit: SERIES.unit,
        indicator_name: SERIES.name,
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
        units: { federal_funds_effective_rate: "%" },
        rows: sliced,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://www.federalreserve.gov/disclaimer.htm",
      },
    };
  }
}

module.exports = { FedProvider, SERIES, ATTRIBUTION, LICENSE_REF };
