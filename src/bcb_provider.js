"use strict";

/**
 * Banco Central do Brasil SGS Provider（macro）。
 *
 * 许可：licenses/bcb/LICENSE.md（BCB 开放数据门户数据集声明 Open Data Commons Open Database License (ODbL) v1.0；
 *   使用须注明来源，衍生数据库有 share-alike 要求；不暗示 BCB 认可）。
 * 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发。
 *
 * 使用 BCB SGS 时间序列 API（https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados，JSON，无 API Key）：
 *   432 = Selic target rate（% p.a., daily）；433 = IPCA monthly inflation（%）；1 = USD/BRL sell rate（BRL per USD, daily）。
 * 通过日期窗口（dataInicial/dataFinal，DD/MM/YYYY）取数，并过滤掉源端可能返回的晚于当天的未来日期。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/bcb/LICENSE.md";
const ATTRIBUTION = "Banco Central do Brasil (BCB), SGS";
const DISCLAIMER = "Banco Central do Brasil 开放数据（SGS）适用 Open Data Commons Open Database License (ODbL) v1.0，须注明来源并保留许可声明；仅用于本人非商业学术研究、本地缓存/归档，不公开不再分发；不构成投资建议。许可：licenses/bcb/LICENSE.md";
const CAPABILITIES = ["macro"];
const BASE_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs";
const SERIES = [
  { code: "432", indicator: "bcb:selic_target_rate", name: "Selic target rate (% p.a., daily)", unit: "%", frequency: "daily" },
  { code: "433", indicator: "bcb:ipca_mom", name: "IPCA monthly inflation (%)", unit: "%", frequency: "monthly" },
  { code: "1", indicator: "bcb:usd_brl_sell", name: "USD/BRL sell exchange rate (BRL per USD, daily)", unit: "BRL/美元", frequency: "daily" },
];
const DEFAULT_TIMEOUT_MS = 20000;

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function toBrDate(iso) {
  const [y, m, d] = String(iso).split("-");
  return `${d}/${m}/${y}`;
}

function parseBrDate(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || "").trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  const iso = `${y}-${mo}-${d}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

class BcbProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "bcb", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._fetch = options.fetch || (typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null);
    this._timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    if (typeof this._fetch !== "function") throw new Error("BcbProvider requires fetch");
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  async fetch(capability, params) {
    if (capability !== "macro") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `BCB provider 暂不支持能力：${capability}`);
    }
    return this._fetchMacro(params || {});
  }

  async _fetchSeries(series, startPeriod, endPeriod, limit) {
    const url = `${BASE_URL}.${series.code}/dados?formato=json&dataInicial=${toBrDate(startPeriod)}&dataFinal=${toBrDate(endPeriod)}`;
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
        aborted ? "BCB_TIMEOUT" : "BCB_NETWORK_ERROR",
        aborted ? "BCB API 请求超时" : `BCB API 请求失败：${err && err.message ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }
    if (!response || !response.ok) {
      throw new ProviderError("BCB_HTTP_ERROR", `BCB API 返回 HTTP ${response ? response.status : "未知"}`);
    }
    let body;
    try {
      body = await response.json();
    } catch (err) {
      throw new ProviderError("BCB_INVALID_RESPONSE", "BCB API 返回无法解析的 JSON");
    }
    if (!Array.isArray(body)) {
      throw new ProviderError("BCB_INVALID_RESPONSE", `BCB 序列 ${series.code} 返回不是数组（可能为错误信息或结构变化）`);
    }
    const rows = [];
    for (const item of body) {
      if (!item) continue;
      const period = parseBrDate(item.data);
      if (!period || period > endPeriod) continue;
      const value = item.valor === undefined || item.valor === null || item.valor === "" ? null : Number(item.valor);
      if (value === null || !Number.isFinite(value)) continue;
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
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "BCB 无法计算日期");
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const endPeriod = isoDate(end);
    const rows = [];
    let earliestStart = null;
    // 逐序列串行请求（不并发）；只做一次尝试，不重试、不绕过源端限流。
    for (const series of SERIES) {
      const days = series.frequency === "monthly" ? Math.max(200, limit * 32 + 80) : Math.max(30, limit * 2 + 14);
      const startPeriod = isoDate(new Date(end.getTime() - days * 86400000));
      if (!earliestStart || startPeriod < earliestStart) earliestStart = startPeriod;
      const seriesRows = await this._fetchSeries(series, startPeriod, endPeriod, limit);
      rows.push(...seriesRows);
    }
    if (!rows.length) {
      throw new ProviderError("NO_DATA", `BCB 未返回 ${SERIES.length} 个序列的有效观测（可能为窗口内无数据或源端结构变化）`);
    }
    return {
      source: this.name,
      data: {
        count: rows.length,
        fields: ["indicator", "period", "value", "unit", "indicator_name", "attribution"],
        units: Object.fromEntries(SERIES.map((series) => [series.indicator, series.unit])),
        date_range: { start: earliestStart || endPeriod, end: endPeriod },
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: DISCLAIMER,
        attribution: ATTRIBUTION,
        license_url: "https://opendatacommons.org/licenses/odbl/1-0/",
      },
    };
  }
}

module.exports = { BcbProvider, SERIES, ATTRIBUTION, LICENSE_REF };
