"use strict";

/**
 * Tushare 官方 HTTP API provider（仅本人非商业学术研究使用，禁止公开/再分发）。
 *
 * 许可依据：licenses/tushare/LICENSE.md（Tushare 用户协议/数据服务协议摘录）。
 * 凭据只从进程环境变量 TUSHARE_TOKEN 读取；禁止写入仓库、日志、错误或报告。
 * 当前已实现：quote（daily + daily_basic）、finance（fina_indicator）、fundFlow（moneyflow）。
 */

const { DataProvider, ProviderError } = require("./provider");

const LICENSE_REF = "licenses/tushare/LICENSE.md";
const BASE_URL = "https://api.tushare.pro";
const DISCLAIMER = "Tushare 数据仅用于本人非商业学术研究，不构成投资建议；不得公开或再分发。许可引用：licenses/tushare/LICENSE.md";
const QUOTE_FIELDS = [
  "date", "open", "high", "low", "close", "volume", "amount", "turnover",
  "pre_close", "change", "pct_chg", "pe_ttm", "pb", "total_mv", "circ_mv",
  "turnover_rate", "volume_ratio",
];
const FINANCE_METRICS = [
  ["eps", "元"],
  ["roe", "%"],
  ["roe_waa", "%"],
  ["netprofit_margin", "%"],
  ["gross_margin", "%"],
  ["debt_to_assets", "%"],
  ["current_ratio", "倍"],
  ["quick_ratio", "倍"],
];
const FINANCE_FIELDS = [
  "ts_code", "ann_date", "end_date", "eps", "roe", "roe_waa",
  "netprofit_margin", "grossprofit_margin", "debt_to_assets", "current_ratio", "quick_ratio",
];
const FUNDFLOW_FIELDS = ["date", "main_net", "small_net", "medium_net", "large_net", "super_large_net"];
const LHB_FIELDS = [
  "date", "code", "name", "reason", "net_buy", "close", "pct_change",
  "turnover_rate", "amount", "l_sell", "l_buy", "l_amount", "net_rate", "amount_rate", "float_values",
];
const CAPABILITIES = ["quote", "finance", "fundFlow", "lhb"];

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function normalizeCode(input) {
  const raw = String(input || "").trim();
  let m = /^(sh|sz|bj)(\d{6})$/i.exec(raw);
  if (m) return { project: `${m[1].toLowerCase()}${m[2]}`, ts: `${m[2]}.${m[1].toUpperCase()}` };
  m = /^(\d{6})\.(SH|SZ|BJ)$/i.exec(raw);
  if (m) return { project: `${m[2].toLowerCase()}${m[1]}`, ts: `${m[1]}.${m[2].toUpperCase()}` };
  m = /^(\d{6})$/.exec(raw);
  if (m) {
    const d = m[1];
    let market;
    if (/^6/.test(d)) market = "SH";
    else if (/^[03]/.test(d)) market = "SZ";
    else if (/^(4|8|92)/.test(d)) market = "BJ";
    if (market) return { project: `${market.toLowerCase()}${d}`, ts: `${d}.${market}` };
  }
  throw new ProviderError("INVALID_PARAM", `无法识别证券代码：${raw || "(空)"}（建议使用 sh600519 或 600519.SH）`);
}

function compactDate(value, fallbackMs) {
  if (typeof value === "string" && /^\d{8}$/.test(value.trim())) return value.trim();
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim().replace(/-/g, "");
  const d = new Date(fallbackMs);
  if (Number.isNaN(d.getTime())) throw new ProviderError("INVALID_PARAM", "无法计算 Tushare 日期范围");
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function formatTradeDate(value) {
  const s = String(value || "");
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  return s;
}

function projectCodeFromTs(tsCode) {
  const m = /^(\d{6})\.(SH|SZ|BJ)$/i.exec(String(tsCode || "").trim());
  return m ? `${m[2].toLowerCase()}${m[1]}` : String(tsCode || "");
}

function explicitCompactDate(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value).trim();
  if (/^\d{8}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.replace(/-/g, "");
  throw new ProviderError("INVALID_PARAM", `${label} 格式须为 YYYYMMDD 或 YYYY-MM-DD`);
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : value;
}

function scaled(value, factor) {
  const n = num(value);
  return n === null ? null : n * factor;
}

function diffScaled(buy, sell) {
  const b = num(buy);
  const s = num(sell);
  return b === null || s === null ? null : (b - s) * 10000;
}

class TushareProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "tushare", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._token = options.token !== undefined ? options.token : (process.env.TUSHARE_TOKEN || "");
    this._fetch = options.fetchImpl || (typeof fetch === "function" ? fetch.bind(globalThis) : null);
    this._baseUrl = options.baseUrl || BASE_URL;
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
    this._timeoutMs = options.timeoutMs || 15000;
  }

  capabilities() {
    return CAPABILITIES.slice();
  }

  _scrub(text) {
    let value = String(text || "");
    if (this._token) value = value.split(this._token).join("[REDACTED]");
    return value;
  }

  async _call(apiName, params, fields) {
    if (!this._token) {
      throw new ProviderError("TUSHARE_TOKEN_MISSING", "未设置环境变量 TUSHARE_TOKEN；请在启动进程的环境中提供 Tushare token");
    }
    if (typeof this._fetch !== "function") {
      throw new ProviderError("FETCH_UNAVAILABLE", "当前 Node 运行时不支持 fetch，无法调用 Tushare HTTP API");
    }
    const init = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_name: apiName, token: this._token, params, fields }),
    };
    if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
      init.signal = AbortSignal.timeout(this._timeoutMs);
    }
    let response;
    try {
      response = await this._fetch(this._baseUrl, init);
    } catch (err) {
      throw new ProviderError("TUSHARE_NETWORK_ERROR", `Tushare 请求失败：${this._scrub(err && err.message ? err.message : err)}`);
    }
    if (!response || (typeof response.ok === "boolean" && !response.ok)) {
      const status = response && response.status ? ` HTTP ${response.status}` : "";
      throw new ProviderError("TUSHARE_HTTP_ERROR", `Tushare 返回 HTTP 错误${status}`);
    }
    let payload;
    try {
      payload = await response.json();
    } catch (err) {
      throw new ProviderError("TUSHARE_INVALID_RESPONSE", "Tushare 返回不是合法 JSON");
    }
    if (!payload || typeof payload !== "object") {
      throw new ProviderError("TUSHARE_INVALID_RESPONSE", "Tushare 返回格式不符合预期");
    }
    if (Number(payload.code) !== 0) {
      const code = payload.code;
      const msg = this._scrub(payload.msg || "");
      if (code === 2002 || /权限|permission|积分/i.test(msg)) {
        throw new ProviderError("TUSHARE_PERMISSION_DENIED", `Tushare 权限不足（code=${code}）：${msg || "请检查账号积分与接口权限"}`);
      }
      throw new ProviderError("TUSHARE_API_ERROR", `Tushare 接口错误（code=${code}）：${msg || "未知错误"}`);
    }
    const data = payload.data || {};
    const fieldsArr = Array.isArray(data.fields) ? data.fields : [];
    const items = Array.isArray(data.items) ? data.items : [];
    return items.map((item) => {
      const row = {};
      fieldsArr.forEach((field, index) => { row[field] = item[index]; });
      return row;
    });
  }

  _envelope(data) {
    return {
      source: this.name,
      data,
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async fetch(capability, params) {
    if (capability === "quote") return this._fetchQuote(params || {});
    if (capability === "finance") return this._fetchFinance(params || {});
    if (capability === "fundFlow") return this._fetchFundFlow(params || {});
    if (capability === "lhb") return this._fetchLhb(params || {});
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `Tushare provider 暂不支持能力：${capability}`);
  }

  async _fetchQuote(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 30, 5);
    const nowMs = this._now();
    const endDate = compactDate(p.end_date, nowMs);
    const startMs = nowMs - (Math.max(30, limit * 4) * 24 * 60 * 60 * 1000);
    const startDate = compactDate(p.start_date, startMs);
    if (startDate > endDate) {
      throw new ProviderError("INVALID_PARAM", "Tushare start_date 不能晚于 end_date");
    }
    const daily = await this._call(
      "daily",
      { ts_code: code.ts, start_date: startDate, end_date: endDate },
      "ts_code,trade_date,open,high,low,close,pre_close,change,pct_chg,vol,amount"
    );
    let basics;
    try {
      basics = await this._call(
        "daily_basic",
        { ts_code: code.ts, start_date: startDate, end_date: endDate },
        "ts_code,trade_date,turnover_rate,volume_ratio,pe_ttm,pb,total_mv,circ_mv"
      );
    } catch (err) {
      if (err && err.code === "TUSHARE_PERMISSION_DENIED") {
        throw new ProviderError(
          "TUSHARE_PERMISSION_DENIED",
          `无法获取估值扩展字段：Tushare daily_basic 需要至少 2000 积分账号权限。${err.message}`
        );
      }
      throw err;
    }
    const basicByDate = new Map(basics.map((row) => [String(row.trade_date || ""), row]));
    const rows = daily.map((row) => {
      const dateKey = String(row.trade_date || "");
      const extra = basicByDate.get(dateKey) || {};
      const amount = num(row.amount);
      return {
        date: formatTradeDate(dateKey),
        open: num(row.open),
        high: num(row.high),
        low: num(row.low),
        close: num(row.close),
        volume: num(row.vol),
        amount: amount === null ? null : amount * 1000,
        turnover: num(extra.turnover_rate),
        pre_close: num(row.pre_close),
        change: num(row.change),
        pct_chg: num(row.pct_chg),
        pe_ttm: num(extra.pe_ttm),
        pb: num(extra.pb),
        total_mv: num(extra.total_mv),
        circ_mv: num(extra.circ_mv),
        turnover_rate: num(extra.turnover_rate),
        volume_ratio: num(extra.volume_ratio),
      };
    }).filter((row) => row.date);
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const sliced = rows.slice(0, limit);
    return this._envelope({
        code: code.project,
        count: sliced.length,
        fields: QUOTE_FIELDS.slice(),
        units: {
          price: "元", volume: "手(100股)", amount: "元", turnover: "%",
          pre_close: "元", change: "元", pct_chg: "%", pe_ttm: "倍", pb: "倍",
          total_mv: "万元", circ_mv: "万元", turnover_rate: "%", volume_ratio: "倍",
        },
        rows: sliced,
    });
  }

  async _fetchFinance(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 12, 4);
    const raw = await this._call("fina_indicator", { ts_code: code.ts }, FINANCE_FIELDS.join(","));
    const periods = new Map();
    for (const row of raw) {
      const period = formatTradeDate(row.end_date);
      if (!period) continue;
      const annDate = String(row.ann_date || "");
      let bucket = periods.get(period);
      if (!bucket) {
        bucket = { ann_date: "", metrics: new Map() };
        periods.set(period, bucket);
      }
      if (annDate > bucket.ann_date) bucket.ann_date = annDate;
      for (const [metric, unit] of FINANCE_METRICS) {
        const sourceField = metric === "gross_margin" ? "grossprofit_margin" : metric;
        const value = num(row[sourceField]);
        if (value === null) continue;
        const existing = bucket.metrics.get(metric);
        if (!existing || annDate >= existing.ann_date) {
          bucket.metrics.set(metric, { value, unit, ann_date: annDate });
        }
      }
    }
    const selectedPeriods = Array.from(periods.keys()).sort((a, b) => b.localeCompare(a)).slice(0, limit);
    const rows = [];
    for (const period of selectedPeriods) {
      const bucket = periods.get(period);
      for (const [metric] of FINANCE_METRICS) {
        const item = bucket.metrics.get(metric);
        if (!item) continue;
        rows.push({
          report_period: period,
          metric,
          value: item.value,
          unit: item.unit,
          ann_date: item.ann_date || bucket.ann_date || null,
        });
      }
    }
    const units = { value: "见 row.unit" };
    for (const [metric, unit] of FINANCE_METRICS) units[metric] = unit;
    return this._envelope({
      code: code.project,
      count: rows.length,
      fields: ["report_period", "metric", "value", "unit", "ann_date"],
      units,
      rows,
    });
  }

  async _fetchFundFlow(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 10, 3);
    const nowMs = this._now();
    const endDate = compactDate(p.end_date, nowMs);
    const startMs = nowMs - (Math.max(30, limit * 4) * 24 * 60 * 60 * 1000);
    const startDate = compactDate(p.start_date, startMs);
    if (startDate > endDate) {
      throw new ProviderError("INVALID_PARAM", "Tushare start_date 不能晚于 end_date");
    }
    const raw = await this._call(
      "moneyflow",
      { ts_code: code.ts, start_date: startDate, end_date: endDate },
      "ts_code,trade_date,buy_sm_amount,sell_sm_amount,buy_md_amount,sell_md_amount,buy_lg_amount,sell_lg_amount,buy_elg_amount,sell_elg_amount,net_mf_amount"
    );
    const rows = raw.map((row) => ({
      date: formatTradeDate(row.trade_date),
      main_net: scaled(row.net_mf_amount, 10000),
      small_net: diffScaled(row.buy_sm_amount, row.sell_sm_amount),
      medium_net: diffScaled(row.buy_md_amount, row.sell_md_amount),
      large_net: diffScaled(row.buy_lg_amount, row.sell_lg_amount),
      super_large_net: diffScaled(row.buy_elg_amount, row.sell_elg_amount),
    })).filter((row) => row.date);
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const sliced = rows.slice(0, limit);
    return this._envelope({
      code: code.project,
      count: sliced.length,
      fields: FUNDFLOW_FIELDS.slice(),
      units: {
        main_net: "元", small_net: "元", medium_net: "元", large_net: "元", super_large_net: "元",
      },
      rows: sliced,
    });
  }

  async _fetchLhb(p) {
    const nowMs = this._now();
    let tradeDate = explicitCompactDate(p.date || p.trade_date, "lhb date");
    if (!tradeDate) {
      const endDate = compactDate(undefined, nowMs);
      const startDate = compactDate(undefined, nowMs - 30 * 24 * 60 * 60 * 1000);
      const calendar = await this._call(
        "trade_cal",
        { exchange: "SSE", start_date: startDate, end_date: endDate, is_open: "1" },
        "exchange,cal_date,is_open,pretrade_date"
      );
      const openDates = calendar
        .filter((row) => String(row.is_open) === "1")
        .map((row) => String(row.cal_date || ""))
        .filter((d) => /^\d{8}$/.test(d));
      if (openDates.length === 0) {
        throw new ProviderError("TUSHARE_NO_TRADE_DATE", "最近 30 天未找到交易日，无法确定龙虎榜日期");
      }
      tradeDate = openDates.sort().pop();
    }
    const query = { trade_date: tradeDate };
    if (p.code) query.ts_code = normalizeCode(p.code).ts;
    const raw = await this._call(
      "top_list",
      query,
      "trade_date,ts_code,name,close,pct_change,turnover_rate,amount,l_sell,l_buy,l_amount,net_amount,net_rate,amount_rate,float_values,reason"
    );
    const limit = clampInt(p.limit, 1, 500, 100);
    const rows = raw.map((row) => ({
      date: formatTradeDate(row.trade_date),
      code: projectCodeFromTs(row.ts_code),
      name: row.name === null || row.name === undefined ? null : String(row.name),
      reason: row.reason === null || row.reason === undefined ? null : String(row.reason),
      net_buy: num(row.net_amount),
      close: num(row.close),
      pct_change: num(row.pct_change),
      turnover_rate: num(row.turnover_rate),
      amount: num(row.amount),
      l_sell: num(row.l_sell),
      l_buy: num(row.l_buy),
      l_amount: num(row.l_amount),
      net_rate: num(row.net_rate),
      amount_rate: num(row.amount_rate),
      float_values: num(row.float_values),
    })).filter((row) => row.date && row.code);
    rows.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.code).localeCompare(String(b.code)));
    const sliced = rows.slice(0, limit);
    return this._envelope({
      count: sliced.length,
      fields: LHB_FIELDS.slice(),
      units: {
        net_buy: "元", close: "元", pct_change: "%", turnover_rate: "%",
        amount: "元", l_sell: "元", l_buy: "元", l_amount: "元",
        net_rate: "%", amount_rate: "%", float_values: "元",
      },
      rows: sliced,
    });
  }
}

module.exports = { TushareProvider, normalizeCode, DISCLAIMER, LICENSE_REF, CAPABILITIES };
