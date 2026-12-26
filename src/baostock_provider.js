"use strict";

/**
 * BaoStock（证券宝）Provider：同一免费公开 API，当前仅实现 quote / kline / tradeCalendar。
 * - 授权：official 免费公开 API；条款与限制记录见 licenses/baostock/TERMS.md
 * - 访问限制：严格串行、相邻请求间隔默认 >=1000ms、每日预算默认 40000（官方上限 50000）；黑名单 fail-closed（见 src/baostock_bridge.js）
 * - 单位换算：BaoStock volume 为股 → 项目 volume 为手（/100）；amount 单位元；turn（换手率）已是 %；adjustflag=2 前复权 / 3 不复权
 */

const { DataProvider, ProviderError } = require("./provider");
const { runBaostockBridge } = require("./baostock_bridge");
const {
  computeTechnicalRows, TECHNICAL_FIELDS, TECHNICAL_UNITS, TECHNICAL_FORMULA,
} = require("./technical_calc");

const LICENSE_REF = "licenses/baostock/TERMS.md";
const DISCLAIMER = "BaoStock（证券宝）公开 API 数据：免费、无需注册；官方访问限制为每日 50,000 次且不支持并发；须注明来源 BaoStock（证券宝），不宣称交易所或 BaoStock 官方背书；不构成投资建议。条款记录：licenses/baostock/TERMS.md";
const QUOTE_FIELDS = ["date", "open", "high", "low", "close", "volume", "amount", "turnover"];
const KLINE_FIELDS = ["date", "open", "high", "low", "close", "volume", "amount", "turnover"];
const TRADE_CALENDAR_FIELDS = ["date", "is_open", "is_last_of_week", "is_last_of_month", "is_last_of_quarter", "is_last_of_year"];
const SUSPENSION_FIELDS = ["date", "code", "name", "suspend_date", "suspend_until", "suspend_period", "suspend_reason", "market", "expected_resume_date"];
const EARNINGS_FORECAST_FIELDS = ["report_date", "code", "name", "indicator", "forecast_change", "forecast_value", "forecast_change_pct", "forecast_reason", "forecast_type", "prior_year_value", "announcement_date"];
const EARNINGS_EXPRESS_FIELDS = ["report_date", "code", "name", "eps", "revenue", "revenue_last_year", "revenue_yoy", "revenue_qoq", "net_profit", "net_profit_last_year", "net_profit_yoy", "net_profit_qoq", "bvps", "roe", "industry", "announcement_date"];
const MINUTE_FIELDS = ["code", "time", "price", "volume", "amount"];
const DAY_MS = 24 * 60 * 60 * 1000;
// BaoStock 分钟线：仅支持 5/15/30/60；frequency=1 实测返回 10004012「请求数据类型不正确」。
const MINUTE_PERIODS = ["5", "15", "30", "60"];
// BaoStock 分钟线历史起点：实测 2020-01-02 起有数据，2016–2019 全年查询均返回 0 行且 error_code=0（静默空）。
const MINUTE_HISTORY_FLOOR = "2020-01-02";
// A 股每个交易日 240 分钟：5→48 根、15→16 根、30→8 根、60→4 根。
const MINUTE_BARS_PER_DAY = { "5": 48, "15": 16, "30": 8, "60": 4 };

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeCode(input) {
  const raw = String(input || "").trim().toLowerCase();
  let m = /^(sh|sz|bj)(\d{6})$/.exec(raw) || /^(sh|sz|bj)\.(\d{6})$/.exec(raw);
  if (m) return `${m[1]}${m[2]}`;
  m = /^(\d{6})$/.exec(raw);
  if (m) {
    const d = m[1];
    if (/^6/.test(d)) return `sh${d}`;
    if (/^[03]/.test(d)) return `sz${d}`;
    if (/^(4|8|92)/.test(d)) return `bj${d}`;
  }
  throw new ProviderError("INVALID_PARAM", `无法识别证券代码：${input}（示例：sh600519 / 600519）`);
}

function toBsCode(code) {
  return `${code.slice(0, 2)}.${code.slice(2)}`;
}

/**
 * BaoStock 分钟线 time（17 位 YYYYMMDDHHMMSSmmm，如 20261218093500000）→ 契约格式 YYYY-MM-DD HH:MM:SS。
 * 非法格式返回 null（由调用方跳过该行），不猜测、不补零。
 */
function bsMinuteTime(raw) {
  const s = String(raw === null || raw === undefined ? "" : raw).trim();
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\d{3}$/.exec(s);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec] = m;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31) return null;
  if (Number(h) > 23 || Number(mi) > 59 || Number(sec) > 59) return null;
  return `${y}-${mo}-${d} ${h}:${mi}:${sec}`;
}

function shanghaiMs(nowMs) {
  return nowMs + 8 * 60 * 60 * 1000;
}

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function addDaysUtc(dt, days) {
  return new Date(dt.getTime() + days * DAY_MS);
}

function weekKey(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const diff = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - diff);
  return dt.toISOString().slice(0, 10);
}

function sumNullable(a, b) {
  if (a === null && b === null) return null;
  return (a === null ? 0 : a) + (b === null ? 0 : b);
}

/** 将日线本地聚合为周线/月线：open 取首日、high/low 取极值、close 取末日、volume/amount 求和、date 取末日。 */
function resampleRows(rows, period) {
  const buckets = new Map();
  for (const row of rows) {
    const key = period === "week" ? weekKey(row.date) : row.date.slice(0, 7);
    const current = buckets.get(key);
    if (!current) {
      buckets.set(key, {
        date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
        volume: row.volume, amount: row.amount,
        turnover: row.turnover,
      });
      continue;
    }
    current.date = row.date;
    if (row.high !== null && (current.high === null || row.high > current.high)) current.high = row.high;
    if (row.low !== null && (current.low === null || row.low < current.low)) current.low = row.low;
    current.close = row.close;
    current.volume = sumNullable(current.volume, row.volume);
    current.amount = sumNullable(current.amount, row.amount);
    current.turnover = sumNullable(current.turnover, row.turnover);
  }
  return [...buckets.values()];
}

function parseBoolParam(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  const s = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(s)) return true;
  if (["0", "false", "no", "n", "off"].includes(s)) return false;
  throw new ProviderError("INVALID_PARAM", "trading_only 须为布尔值（true/false）");
}

class BaostockProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "baostock", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runBaostockBridge(request, {
      pythonPath: options.pythonPath,
      timeoutMs: options.timeoutMs,
      minIntervalMs: options.minIntervalMs,
      dailyCap: options.dailyCap,
      usageFile: options.usageFile,
      blockFile: options.blockFile,
      now: options.now,
    }));
    this._now = typeof options.now === "function" ? options.now : () => Date.now();
  }

  capabilities() {
    return ["quote", "kline", "tradeCalendar", "indexConstituent", "indexMembership", "companyProfile", "valuation", "finance", "suspension", "earningsForecast", "earningsExpress", "minute", "technical"];
  }

  async fetch(capability, params) {
    const p = params || {};
    if (capability === "quote") return this._fetchQuote(p);
    if (capability === "kline") return this._fetchKline(p);
    if (capability === "tradeCalendar") return this._fetchTradeCalendar(p);
    if (capability === "indexConstituent") return this._fetchIndexConstituent(p);
    if (capability === "indexMembership") return this._fetchIndexMembership(p);
    if (capability === "companyProfile") return this._fetchCompanyProfile(p);
    if (capability === "valuation") return this._fetchValuation(p);
    if (capability === "finance") return this._fetchFinance(p);
    if (capability === "suspension") return this._fetchSuspension(p);
    if (capability === "earningsForecast") return this._fetchEarningsForecast(p);
    if (capability === "earningsExpress") return this._fetchEarningsExpress(p);
    if (capability === "minute") return this._fetchMinute(p);
    if (capability === "technical") return this._fetchTechnical(p);
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `BaoStock Provider 当前仅支持 quote/kline/tradeCalendar/indexConstituent/indexMembership/companyProfile/valuation/finance/suspension/earningsForecast/earningsExpress/minute/technical，不支持能力：${capability}`);
  }

  async _call(action, params, what) {
    let result;
    try {
      result = await this._bridge({ action, params });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("BAOSTOCK_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "BAOSTOCK_BRIDGE_ERROR", error.message || `BaoStock ${what} bridge 返回格式不符合预期`);
    }
    return result.rows;
  }

  async _dailyRows(code, startDate, endDate, adjustflag) {
    const raw = await this._call("kline_history", {
      code: toBsCode(code), start_date: startDate, end_date: endDate, frequency: "d", adjustflag,
    }, "kline_history");
    const rows = [];
    for (const r of raw) {
      if (!r) continue;
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const close = num(r.close);
      if (close === null) continue; // 停牌/无成交行无 OHLC，跳过（与主通道只保留有成交的交易日一致）
      const rawVolume = num(r.volume);
      rows.push({
        date,
        open: num(r.open),
        high: num(r.high),
        low: num(r.low),
        close,
        volume: rawVolume === null ? null : rawVolume / 100, // BaoStock: 股 → 项目: 手
        amount: num(r.amount),
        turnover: num(r.turn), // BaoStock turn 已是百分比（%）
      });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return rows;
  }

  /**
   * 个人量化湖用：按显式日期范围取 BaoStock 日线原始行（不经 kline 能力的 count≤100 / 默认 qfq 限制）。
   * volume 保留源单位「股」、amount 元、turnover_rate/pct_chg 为 %；复权口径由 adjustflag 明确标记，
   * 默认 3（不复权）。本方法仍走同一受控 bridge（串行/日预算/冷却/黑名单），不增加绕过路径。
   */
  async fetchDailyHistory(code, options) {
    const p = options || {};
    const normalized = normalizeCode(code || p.code || "sh600519");
    const startDate = String(p.start_date || "");
    const endDate = String(p.end_date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD");
    }
    if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    const adjustflag = String(p.adjustflag === undefined || p.adjustflag === null || p.adjustflag === "" ? "3" : p.adjustflag);
    if (!["1", "2", "3"].includes(adjustflag)) throw new ProviderError("INVALID_PARAM", "adjustflag 只支持 1(后复权)/2(前复权)/3(不复权)");
    const raw = await this._call("kline_history", {
      code: toBsCode(normalized), start_date: startDate, end_date: endDate, frequency: "d", adjustflag,
    }, "kline_history");
    const rows = [];
    for (const r of raw) {
      if (!r) continue;
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const status = r.tradestatus === undefined || r.tradestatus === null || String(r.tradestatus).trim() === "" ? null : Number(r.tradestatus);
      rows.push({
        code: normalized, asset_type: p.asset_type || "stock", date, open: num(r.open), high: num(r.high), low: num(r.low),
        close: num(r.close), pre_close: num(r.preclose), volume: num(r.volume), amount: num(r.amount),
        turnover_rate: num(r.turn), pct_chg: num(r.pctChg),
        tradestatus: status === null || Number.isNaN(status) ? null : status,
        adjust: adjustflag === "3" ? "none" : adjustflag === "2" ? "qfq" : "hfq",
      });
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return rows;
  }

  /**
   * 量化湖用：由同区间的后复权（adjustflag=1）与不复权（adjustflag=3）日线收盘价推导
   * 每个交易日的后复权因子 factor = hfq_close / raw_close。两次调用均走同一受控 bridge；
   * 原始日线与因子分开保存，不修改/覆盖 bars_daily_raw。
   */
  async fetchAdjustFactorHistory(code, options) {
    const p = Object.assign({}, options || {});
    const rawRows = await this.fetchDailyHistory(code, { ...p, adjustflag: "3" });
    const hfqRows = await this.fetchDailyHistory(code, { ...p, adjustflag: "1" });
    const rawByDate = new Map(rawRows.map((r) => [r.date, r]));
    const rows = [];
    for (const h of hfqRows) {
      const r = rawByDate.get(h.date);
      if (!r) continue;
      const rawClose = Number(r.close);
      const hfqClose = Number(h.close);
      if (!Number.isFinite(rawClose) || rawClose === 0 || !Number.isFinite(hfqClose) || hfqClose <= 0) continue;
      rows.push({
        code: h.code, trade_date: h.date, factor: hfqClose / rawClose, factor_type: "hfq", base_adjust: "none",
      });
    }
    rows.sort((a, b) => a.trade_date.localeCompare(b.trade_date));
    return rows;
  }

  /**
   * 量化湖用：一次性取得 BaoStock 证券基本资料（含历史退市证券的 outDate）。
   * 只保留股票（type=1）；返回标准化 sh/sz/bj600519 代码，不推断来源没有的上市状态。
   */
  async fetchInstrumentHistory() {
    const raw = await this._call("stock_basic_all", {}, "stock_basic_all");
    const boardOf = (code) => {
      if (code.startsWith("bj")) return "bse";
      if (code.startsWith("sh688")) return "star";
      if (code.startsWith("sz30")) return "chinext";
      return "main";
    };
    const rows = [];
    for (const r of raw || []) {
      if (!r || String(r.type) !== "1") continue;
      const code = String(r.code || "").trim().toLowerCase().replace(".", "");
      if (!/^(sh|sz|bj)\d{6}$/.test(code)) continue;
      const listDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r.ipoDate || "")) ? String(r.ipoDate) : null;
      const delistDate = /^\d{4}-\d{2}-\d{2}$/.test(String(r.outDate || "")) ? String(r.outDate) : null;
      rows.push({
        code, name: r.code_name === null || r.code_name === undefined ? null : String(r.code_name).trim() || null,
        security_type: "stock", exchange: code.slice(0, 2), board: boardOf(code),
        list_date: listDate, delist_date: delistDate,
        status: String(r.status) === "1" ? "listed" : "delisted",
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    return rows;
  }

  async _fetchQuote(p) {
    const code = normalizeCode(p.code || "sh600519");
    const limit = clampInt(p.limit, 1, 260, 5);
    const endMs = shanghaiMs(this._now());
    const endDate = isoDate(endMs);
    const startDate = isoDate(endMs - Math.max(30, limit * 4) * DAY_MS);
    const rows = (await this._dailyRows(code, startDate, endDate, "3"))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, limit)
      .map((row) => ({
        date: row.date, open: row.open, high: row.high, low: row.low, close: row.close,
        volume: row.volume, amount: row.amount, turnover: row.turnover,
      }));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: QUOTE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        adj: "none",
        adj_note: "BaoStock query_history_k_data_plus adjustflag=3（不复权），日线",
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchKline(p) {
    const code = normalizeCode(p.code || "sh600519");
    const period = p.period || "day";
    if (!["day", "week", "month"].includes(period)) {
      throw new ProviderError("INVALID_PARAM", "period 只支持 day/week/month");
    }
    const count = clampInt(p.count, 1, 100, 5);
    const endMs = shanghaiMs(this._now());
    const endDate = isoDate(endMs);
    const days = period === "month" ? Math.max(400, count * 40) : (period === "week" ? Math.max(120, count * 12) : Math.max(30, count * 4));
    const startDate = isoDate(endMs - days * DAY_MS);
    let rows = await this._dailyRows(code, startDate, endDate, "2"); // 前复权日线
    if (period !== "day") rows = resampleRows(rows, period);
    rows = rows.slice(-count).map((row) => ({
      date: row.date, open: row.open, high: row.high, low: row.low, close: row.close, volume: row.volume, amount: row.amount, turnover: row.turnover,
    }));
    return {
      source: this.name,
      data: {
        code,
        period,
        adj: "qfq",
        adj_note: period === "day"
          ? "BaoStock query_history_k_data_plus adjustflag=2（前复权），日线"
          : "BaoStock adjustflag=2 前复权日线本地聚合为周/月线",
        count: rows.length,
        fields: KLINE_FIELDS.slice(),
        units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  /**
   * 技术指标本地派生（与 akshare provider 共用 computeTechnicalRows）。
   * 输入用 bridge 底层 kline_history 取约 430 天 qfq 日线，不受 kline 能力 count=100 上限约束；
   * 250 日均线需要至少 250 个交易日，430 自然日约 290 交易日，留出缓冲。
   */
  async _fetchTechnical(p) {
    const code = normalizeCode(p.code || "sh600519");
    const count = clampInt(p.count, 1, 100, 5);
    const endMs = shanghaiMs(this._now());
    const endDate = isoDate(endMs);
    const days = Math.max(430, (count + 130) * 2);
    const startDate = isoDate(endMs - days * DAY_MS);
    // _dailyRows 走 bridge 的 kline_history（前复权 adjustflag=2），底层可取 700+ 行，不受 count 上限截断。
    const history = (await this._dailyRows(code, startDate, endDate, "2"))
      .sort((a, b) => a.date.localeCompare(b.date));
    const allRows = computeTechnicalRows(history);
    const rows = allRows.slice(-count).map((row) => ({ ...row, code }));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: TECHNICAL_FIELDS.slice(),
        units: { ...TECHNICAL_UNITS },
        adj: "qfq",
        formula: TECHNICAL_FORMULA,
        rows,
      },
      meta: {
        data_status: "open-licensed",
        disclaimer: `${DISCLAIMER}；技术指标为项目基于 BaoStock 前复权日线按公开公式计算的派生值，与 akshare 通道共用同一计算模块，非数据源直接提供，不保证与第三方终端逐位一致`,
      },
    };
  }

  async _fetchSuspension(p) {
    const code = normalizeCode(p.code || "sh600519");
    const today = isoDate(shanghaiMs(this._now()));
    let startDate;
    let endDate;
    const hasRange = (p.start_date !== undefined && p.start_date !== null && p.start_date !== "")
      || (p.end_date !== undefined && p.end_date !== null && p.end_date !== "");
    if (hasRange) {
      if (!parseDateOnly(p.start_date) || !parseDateOnly(p.end_date)) {
        throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD");
      }
      startDate = String(p.start_date);
      endDate = String(p.end_date);
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    } else if (p.date !== undefined && p.date !== null && p.date !== "") {
      if (!parseDateOnly(p.date)) throw new ProviderError("INVALID_PARAM", "date 须为 YYYY-MM-DD");
      startDate = String(p.date);
      endDate = String(p.date);
    } else {
      endDate = today;
      startDate = isoDate(new Date(parseDateOnly(today).getTime() - 30 * DAY_MS));
    }
    const raw = await this._call("kline_history", {
      code: toBsCode(code), start_date: startDate, end_date: endDate, frequency: "d", adjustflag: "3",
    }, "kline_history");
    const rows = [];
    const seen = new Set();
    for (const r of raw) {
      if (!r) continue;
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const tradeStatus = r.tradestatus === undefined || r.tradestatus === null ? "" : String(r.tradestatus).trim();
      if (tradeStatus !== "0") continue;
      if (seen.has(date)) continue;
      seen.add(date);
      rows.push({
        date,
        code,
        name: null,
        suspend_date: null,
        suspend_until: null,
        suspend_period: null,
        suspend_reason: null,
        market: null,
        expected_resume_date: null,
      });
    }
    if (rows.length === 0) {
      throw new ProviderError("NO_DATA", `BaoStock 在 ${startDate}..${endDate} 未发现 ${code} 的停牌交易日（tradestatus=0）`);
    }
    rows.sort((a, b) => a.date.localeCompare(b.date));
    return {
      source: this.name,
      data: {
        code,
        date_range: { start: startDate, end: endDate },
        count: rows.length,
        fields: SUSPENSION_FIELDS.slice(),
        degraded: true,
        degraded_note: "BaoStock 停牌备用通道（query_history_k_data_plus 日线字段含 tradestatus；按单只股票+日期区间）：仅 date（该交易日，tradestatus=0）与 code 有值；name/suspend_date/suspend_until/suspend_period/suspend_reason/market/expected_resume_date 均为 null（停牌期间无成交，close/volume 为空）；与主通道（东财 stock_tfp_em 按日全市场停牌清单，含停牌时间/期限/原因/预计复牌时间）口径不同，仅 failover、不做交叉校验",
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchMinute(p) {
    const code = normalizeCode(p.code || "sh600519");
    const period = String(p.period === undefined || p.period === null || p.period === "" ? "5" : p.period).trim();
    if (period === "1") {
      // 契约允许 1 分钟，但 BaoStock 不提供（frequency=1 实测 10004012）。
      // 故意不用 INVALID_PARAM：source_router 的 NON_RETRYABLE 含 INVALID_PARAM，会中断整条 failover 链，
      // 使其他本可提供 1 分钟的源不再被尝试。
      throw new ProviderError("UNSUPPORTED_PERIOD", "BaoStock 分钟线不提供 1 分钟（frequency=1 实测返回 10004012「请求数据类型不正确」）；请由其他源提供");
    }
    if (!MINUTE_PERIODS.includes(period)) {
      throw new ProviderError("INVALID_PARAM", `period 只支持 1/5/15/30/60（BaoStock 通道仅支持 ${MINUTE_PERIODS.join("/")}）`);
    }
    if (code.startsWith("bj")) {
      // 北交所实测 10004011「股票代码未标识sh或sz」；同样用非阻塞错误码。
      throw new ProviderError("UNSUPPORTED_MARKET", "BaoStock 分钟线不支持北交所（bj.*）：实测返回 10004011「股票代码未标识sh或sz」；请由其他源提供");
    }
    const limit = clampInt(p.limit, 1, 5000, 50);
    const barsPerDay = MINUTE_BARS_PER_DAY[period];
    // 按 limit 反推需要的交易日数，再放大到自然日（覆盖周末与节假日）。
    const needDays = Math.ceil(limit / barsPerDay);
    const endMs = shanghaiMs(this._now());
    const endDate = isoDate(endMs);
    const startDate = isoDate(endMs - Math.max(15, Math.ceil(needDays * 2.2) + 10) * DAY_MS);
    const raw = await this._call("kline_minute", {
      code: toBsCode(code), start_date: startDate, end_date: endDate, period,
    }, "kline_minute");
    const rows = [];
    const seen = new Set();
    for (const r of raw) {
      if (!r) continue;
      const time = bsMinuteTime(r.time);
      if (!time) continue;
      if (seen.has(time)) continue;
      const price = num(r.close);
      if (price === null) continue; // 无成交 bar 跳过（与主通道只保留有成交 bar 一致）
      seen.add(time);
      rows.push({
        code,
        time,
        price,
        volume: num(r.volume), // BaoStock 分钟线 volume 为股，与 minute 契约单位一致（不做 /100）
        amount: num(r.amount),
      });
    }
    if (rows.length === 0) {
      throw new ProviderError(
        "NO_DATA",
        `BaoStock 在 ${startDate}..${endDate} 未返回 ${code} 的 ${period} 分钟线数据（该通道历史起点为 ${MINUTE_HISTORY_FLOOR}，更早区间会静默返回 0 行）`,
      );
    }
    rows.sort((a, b) => a.time.localeCompare(b.time));
    const sliced = rows.slice(-limit);
    return {
      source: this.name,
      data: {
        code,
        period,
        count: sliced.length,
        fields: MINUTE_FIELDS.slice(),
        units: { price: "元", volume: "股", amount: "元" },
        adj: "none",
        adj_note: "BaoStock query_history_k_data_plus frequency=5/15/30/60、adjustflag=3（不复权）；price 取 bar 收盘价",
        degraded: true,
        degraded_note: "BaoStock 分钟线备用通道（failover-only，不做交叉校验）：仅支持 5/15/30/60，不支持 1 分钟与北交所；与主通道新浪分钟线实测逐 bar 存在差异（2026-12-18 sh600519 period=5：OHLC 73 处、close 7 处最大差 1.44 元、volume 21 处 ±100~±1000 股、amount 最大差约 196 万元），全面超出 source_policy 默认容差，故不可用于 crosscheck；time 由 BaoStock 17 位 YYYYMMDDHHMMSSmmm 转为 YYYY-MM-DD HH:MM:SS；历史起点 2020-01-02",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEarningsForecast(p) {
    const code = normalizeCode(p.code || "sh600519");
    let reportDate = null;
    if (p.report_date !== undefined && p.report_date !== null && p.report_date !== "") {
      const raw = String(p.report_date).trim();
      let iso = null;
      if (/^\d{8}$/.test(raw)) iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) iso = raw;
      if (!iso || !parseDateOnly(iso)) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
      reportDate = iso;
    }
    const today = isoDate(shanghaiMs(this._now()));
    let startDate;
    let endDate;
    const hasRange = (p.start_date !== undefined && p.start_date !== null && p.start_date !== "")
      || (p.end_date !== undefined && p.end_date !== null && p.end_date !== "");
    if (hasRange) {
      if (!parseDateOnly(p.start_date) || !parseDateOnly(p.end_date)) {
        throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD");
      }
      startDate = String(p.start_date);
      endDate = String(p.end_date);
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    } else {
      endDate = today;
      startDate = isoDate(new Date(parseDateOnly(today).getTime() - 730 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 500, 50);
    const raw = await this._call("forecast_report", {
      code: toBsCode(code), start_date: startDate, end_date: endDate,
    }, "forecast_report");
    const textOrNull = (value) => (value === null || value === undefined || String(value).trim() === "" ? null : String(value).trim());
    const dateOrNull = (value) => {
      const s = textOrNull(value);
      return s && parseDateOnly(s.slice(0, 10)) ? s.slice(0, 10) : null;
    };
    const rows = [];
    for (const r of raw) {
      if (!r) continue;
      const statDate = dateOrNull(r.profitForcastExpStatDate);
      if (!statDate) continue;
      if (reportDate && statDate !== reportDate) continue;
      let rowCode;
      try {
        rowCode = normalizeCode(r.code);
      } catch (err) {
        continue;
      }
      const up = num(r.profitForcastChgPctUp);
      const down = num(r.profitForcastChgPctDwn);
      const pct = up !== null && down !== null ? Math.round(((up + down) / 2) * 1e6) / 1e6 : null;
      const forecastType = textOrNull(r.profitForcastType);
      const abstract = textOrNull(r.profitForcastAbstract);
      if (!forecastType && !abstract) continue;
      rows.push({
        report_date: statDate,
        code: rowCode,
        name: null,
        indicator: "归属于上市公司股东的净利润",
    forecast_change: abstract,
        forecast_value: null,
        forecast_change_pct: pct,
        forecast_reason: abstract,
        forecast_type: forecastType,
        prior_year_value: null,
        announcement_date: dateOrNull(r.profitForcastExpPubDate),
      });
    }
    if (rows.length === 0) {
      throw new ProviderError("NO_DATA", reportDate
        ? `BaoStock 业绩预告在报告期 ${reportDate} 对 ${code} 无数据（窗口 ${startDate}..${endDate}）`
        : `BaoStock 业绩预告在 ${startDate}..${endDate} 对 ${code} 无数据`);
    }
    rows.sort((a, b) => String(b.report_date).localeCompare(String(a.report_date))
      || String(b.announcement_date || "").localeCompare(String(a.announcement_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.code}|${row.indicator}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        report_date: reportDate,
        date_range: { start: startDate, end: endDate },
        count: sliced.length,
        fields: EARNINGS_FORECAST_FIELDS.slice(),
        units: { forecast_value: "元", forecast_change_pct: "%", prior_year_value: "元" },
        degraded: true,
        degraded_note: "BaoStock 业绩预告备用通道（query_forecast_report；按单只股票 + 日期窗口）：仅覆盖归属于上市公司股东的净利润预告；indicator 固定「归属于上市公司股东的净利润」；forecast_change_pct=(profitForcastChgPctUp+profitForcastChgPctDwn)/2（上下限中点）；第 50 轮起 forecast_change 与 forecast_reason 均 ← profitForcastAbstract 摘要文本（主通道东财的 forecast_change 同为业绩变动摘要，实测 sh688827 报告期 2026-09-30 文本完全一致）；forecast_type ← profitForcastType；announcement_date ← profitForcastExpPubDate；report_date ← profitForcastExpStatDate；name/forecast_value/prior_year_value 为 null；第 50 轮起参与 crosscheck.earningsForecast（fields 7 字段：report_date/code/indicator/forecast_change/forecast_change_pct/forecast_type/announcement_date；policy.params 固定 report_date=20260930、code=sh688827、limit=50；主通道全市场多行与备用单只行按 report_date|code|indicator 对齐）；其余字段仍是降级备份",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchEarningsExpress(p) {
    const code = normalizeCode(p.code || "sh600519");
    let reportDate = null;
    if (p.report_date !== undefined && p.report_date !== null && p.report_date !== "") {
      const raw = String(p.report_date).trim();
      let iso = null;
      if (/^\d{8}$/.test(raw)) iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) iso = raw;
      if (!iso || !parseDateOnly(iso)) throw new ProviderError("INVALID_PARAM", "report_date 须为 YYYY-MM-DD 或 YYYYMMDD 报告期");
      reportDate = iso;
    }
    const today = isoDate(shanghaiMs(this._now()));
    let startDate;
    let endDate;
    const hasRange = (p.start_date !== undefined && p.start_date !== null && p.start_date !== "")
      || (p.end_date !== undefined && p.end_date !== null && p.end_date !== "");
    if (hasRange) {
      if (!parseDateOnly(p.start_date) || !parseDateOnly(p.end_date)) {
        throw new ProviderError("INVALID_PARAM", "start_date/end_date 须为 YYYY-MM-DD");
      }
      startDate = String(p.start_date);
      endDate = String(p.end_date);
      if (startDate > endDate) throw new ProviderError("INVALID_PARAM", "start_date 不能晚于 end_date");
    } else {
      endDate = today;
      startDate = isoDate(new Date(parseDateOnly(today).getTime() - 730 * DAY_MS));
    }
    const limit = clampInt(p.limit, 1, 500, 50);
    const raw = await this._call("express_report", {
      code: toBsCode(code), start_date: startDate, end_date: endDate,
    }, "express_report");
    const textOrNull = (value) => (value === null || value === undefined || String(value).trim() === "" ? null : String(value).trim());
    const dateOrNull = (value) => {
      const s = textOrNull(value);
      return s && parseDateOnly(s.slice(0, 10)) ? s.slice(0, 10) : null;
    };
    const round6 = (v) => Math.round(v * 1e6) / 1e6;
    const rows = [];
    for (const r of raw) {
      if (!r) continue;
      const statDate = dateOrNull(r.performanceExpStatDate);
      if (!statDate) continue;
      if (reportDate && statDate !== reportDate) continue;
      let rowCode;
      try {
        rowCode = normalizeCode(r.code);
      } catch (err) {
        continue;
      }
      const eps = num(r.performanceExpressEPSDiluted);
      const roe = num(r.performanceExpressROEWa);
      const gryoy = num(r.performanceExpressGRYOY);
      const revenueYoy = gryoy === null ? null : round6(gryoy * 100);
      if (eps === null && roe === null && revenueYoy === null) continue;
      rows.push({
        report_date: statDate,
        code: rowCode,
        name: null,
        eps,
        revenue: null,
        revenue_last_year: null,
        revenue_yoy: revenueYoy,
        revenue_qoq: null,
        net_profit: null,
        net_profit_last_year: null,
        net_profit_yoy: null,
        net_profit_qoq: null,
        bvps: null,
        roe,
        industry: null,
        announcement_date: dateOrNull(r.performanceExpPubDate),
      });
    }
    if (rows.length === 0) {
      throw new ProviderError("NO_DATA", reportDate
        ? `BaoStock 业绩快报在报告期 ${reportDate} 对 ${code} 无数据（窗口 ${startDate}..${endDate}）`
        : `BaoStock 业绩快报在 ${startDate}..${endDate} 对 ${code} 无数据`);
    }
    rows.sort((a, b) => String(b.report_date).localeCompare(String(a.report_date))
      || String(b.announcement_date || "").localeCompare(String(a.announcement_date || "")));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.report_date}|${row.code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        report_date: reportDate,
        date_range: { start: startDate, end: endDate },
        count: sliced.length,
        fields: EARNINGS_EXPRESS_FIELDS.slice(),
        units: { eps: "元/股", revenue_yoy: "%", roe: "%", bvps: "元/股" },
        degraded: true,
        degraded_note: "BaoStock 业绩快报备用通道（query_performance_express_report；按单只股票 + 日期窗口）：仅 eps（performanceExpressEPSDiluted，元/股）、roe（performanceExpressROEWa，%）、revenue_yoy（performanceExpressGRYOY 为比率，×100 转 %，按 BaoStock 6 位小数四舍五入）、report_date（performanceExpStatDate）、announcement_date（performanceExpPubDate）、code 有值；name/revenue/revenue_last_year/revenue_qoq/net_profit/net_profit_last_year/net_profit_yoy/net_profit_qoq/bvps/industry 为 null（BaoStock 业绩快报不含营业收入/净利润绝对值与净利润同比；performanceExpressEPSChgPct 为每股收益同比、performanceExpressOPYOY 为营业利润同比，均不是本契约字段，未映射）；与主通道（东财 stock_yjkb_em 按报告期全市场、含 16 字段）口径不同，仅 failover、不做交叉校验",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchTradeCalendar(p) {
    const now = new Date(this._now());
    const parseDateParam = (value, name) => {
      const dt = parseDateOnly(String(value || ""));
      if (!dt) throw new ProviderError("INVALID_PARAM", `${name} 须为 YYYY-MM-DD`);
      return dt;
    };
    let rangeStart;
    let rangeEnd;
    if (p.date !== undefined && p.date !== null && p.date !== "") {
      rangeStart = rangeEnd = parseDateParam(p.date, "date");
    } else if (p.year !== undefined && p.year !== null && p.year !== "") {
      if (!/^\d{4}$/.test(String(p.year))) throw new ProviderError("INVALID_PARAM", "year 须为 4 位年份");
      const y = Number(p.year);
      rangeStart = new Date(Date.UTC(y, 0, 1));
      rangeEnd = new Date(Date.UTC(y, 11, 31));
    } else if ((p.start !== undefined && p.start !== null && p.start !== "") || (p.end !== undefined && p.end !== null && p.end !== "")) {
      if (!p.start || !p.end) throw new ProviderError("INVALID_PARAM", "start 与 end 须同时提供");
      rangeStart = parseDateParam(p.start, "start");
      rangeEnd = parseDateParam(p.end, "end");
      if (rangeStart > rangeEnd) throw new ProviderError("INVALID_PARAM", "start 不能晚于 end");
    } else {
      rangeStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      rangeEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
    }
    const tradingOnly = parseBoolParam(p.trading_only, false);
    const limit = clampInt(p.limit, 1, 1000, 400);
    const offsetRaw = Number(p.offset);
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.trunc(offsetRaw) : 0;
    const requestedStart = isoDate(rangeStart.getTime());
    const requestedEnd = isoDate(rangeEnd.getTime());
    // 为正确计算 is_last_of_week/month/quarter/year，需要该年完整交易日历（BaoStock 对已排定未来交易日也返回 is_trading_day=1）。
    const calendarEnd = `${requestedEnd.slice(0, 4)}-12-31`;
    const raw = await this._call("trade_dates", { start_date: requestedStart, end_date: calendarEnd }, "trade_dates");
    const openDates = [];
    for (const r of raw) {
      if (!r) continue;
      const d = String(r.calendar_date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      if (String(r.is_trading_day) === "1") openDates.push(d);
    }
    if (openDates.length === 0) throw new ProviderError("NO_DATA", "BaoStock 交易日历返回为空");
    openDates.sort();
    const openSet = new Set(openDates);
    const lastIn = { week: new Map(), month: new Map(), quarter: new Map(), year: new Map() };
    for (const dateStr of openDates) {
      const quarter = `${dateStr.slice(0, 4)}-Q${Math.floor((Number(dateStr.slice(5, 7)) - 1) / 3) + 1}`;
      lastIn.week.set(weekKey(dateStr), dateStr);
      lastIn.month.set(dateStr.slice(0, 7), dateStr);
      lastIn.quarter.set(quarter, dateStr);
      lastIn.year.set(dateStr.slice(0, 4), dateStr);
    }
    const allRows = [];
    let cursor = rangeStart;
    while (cursor && cursor <= rangeEnd) {
      const dateStr = isoDate(cursor.getTime());
      const isOpen = openSet.has(dateStr);
      if (!tradingOnly || isOpen) {
        const quarter = `${dateStr.slice(0, 4)}-Q${Math.floor((Number(dateStr.slice(5, 7)) - 1) / 3) + 1}`;
        allRows.push({
          date: dateStr,
          is_open: isOpen,
          is_last_of_week: isOpen && lastIn.week.get(weekKey(dateStr)) === dateStr,
          is_last_of_month: isOpen && lastIn.month.get(dateStr.slice(0, 7)) === dateStr,
          is_last_of_quarter: isOpen && lastIn.quarter.get(quarter) === dateStr,
          is_last_of_year: isOpen && lastIn.year.get(dateStr.slice(0, 4)) === dateStr,
        });
      }
      cursor = addDaysUtc(cursor, 1);
    }
    const rows = allRows.slice(offset, offset + limit);
    return {
      source: this.name,
      data: {
        count: rows.length,
        total: allRows.length,
        offset,
        limit,
        trading_only: tradingOnly,
        fields: TRADE_CALENDAR_FIELDS.slice(),
        coverage: { start: requestedStart, end: requestedEnd },
        range: { requested_start: requestedStart, requested_end: requestedEnd, effective_start: requestedStart, effective_end: requestedEnd },
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchIndexConstituent(p) {
    const raw = String(p.index === undefined || p.index === null || p.index === "" ? "sh000300" : p.index).trim().toLowerCase().replace(".", "");
    const INDEX_MAP = {
      sh000300: { key: "hs300", code: "sh000300" },
      "000300": { key: "hs300", code: "sh000300" },
      sh000905: { key: "zz500", code: "sh000905" },
      "000905": { key: "zz500", code: "sh000905" },
      sh000016: { key: "sz50", code: "sh000016" },
      "000016": { key: "sz50", code: "sh000016" },
    };
    const target = INDEX_MAP[raw];
    if (!target) {
      throw new ProviderError("INVALID_PARAM", "BaoStock indexConstituent 仅支持 sh000300(沪深300)/sh000905(中证500)/sh000016(上证50)");
    }
    const limit = clampInt(p.limit, 1, 500, 300);
    const rawRows = await this._call("index_stocks", { index: target.key }, "index_stocks");
    const rows = [];
    const seen = new Set();
    let updateDate = null;
    for (const r of rawRows) {
      if (!r) continue;
      let code;
      try {
        code = normalizeCode(r.code);
      } catch (err) {
        continue;
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const name = r.code_name === null || r.code_name === undefined ? null : String(r.code_name);
      const d = String(r.updateDate || "").slice(0, 10);
      if (!updateDate && /^\d{4}-\d{2}-\d{2}$/.test(d)) updateDate = d;
      rows.push({
        index_code: target.code, code, name,
        price: null, change_pct: null, pe_ttm: null, pb: null,
        market_cap: null, float_market_cap: null, turnover_rate: null,
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        index_code: target.code,
        update_date: updateDate,
        count: sliced.length,
        fields: ["index_code", "code", "name", "price", "change_pct", "pe_ttm", "pb", "market_cap", "float_market_cap", "turnover_rate"],
        units: { price: "元", change_pct: "%", pe_ttm: "倍", pb: "倍", market_cap: "万元", float_market_cap: "万元", turnover_rate: "%" },
        degraded: true,
        degraded_note: `BaoStock query_${target.key === "hs300" ? "hs300" : (target.key === "zz500" ? "zz500" : "sz50")}_stocks 仅返回成分名单（updateDate/code/code_name）→ index_code/code/name；price/change_pct/pe_ttm/pb/market_cap/float_market_cap/turnover_rate 为 null（降级备用，仅用于成分名单交叉校验）`,
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  /**
   * indexMembership 的降级备用（failover-only）：BaoStock query_hs300/zz500/sz50_stocks 只返回
   * updateDate/code/code_name → trade_date/index_code/code/name；其余字段为 null。
   * 与中证官网（akshare indexMembership）快照日期口径不同，因此仅用于主源失败时的名单备份，不配置交叉校验。
   */
  async _fetchIndexMembership(p) {
    const raw = String(p.index === undefined || p.index === null || p.index === "" ? "000300" : p.index).trim().toLowerCase().replace(".", "");
    const INDEX_MAP = {
      "000300": { key: "hs300", code: "000300" },
      sh000300: { key: "hs300", code: "000300" },
      "000905": { key: "zz500", code: "000905" },
      sh000905: { key: "zz500", code: "000905" },
      "000016": { key: "sz50", code: "000016" },
      sh000016: { key: "sz50", code: "000016" },
    };
    const target = INDEX_MAP[raw];
    if (!target) {
      throw new ProviderError("INVALID_PARAM", "BaoStock indexMembership 仅支持 000300(沪深300)/000905(中证500)/000016(上证50)");
    }
    const limit = clampInt(p.limit, 1, 500, 300);
    const rawRows = await this._call("index_stocks", { index: target.key }, "index_stocks");
    const rows = [];
    const seen = new Set();
    let updateDate = null;
    for (const r of rawRows) {
      if (!r) continue;
      let code;
      try {
        code = normalizeCode(r.code);
      } catch (err) {
        continue;
      }
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const name = r.code_name === null || r.code_name === undefined ? null : String(r.code_name);
      const d = String(r.updateDate || "").slice(0, 10);
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(d);
      if (!updateDate && valid) updateDate = d;
      rows.push({
        trade_date: valid ? d : null,
        index_code: target.code,
        index_name: null,
        index_name_en: null,
        code,
        name,
        name_en: null,
        exchange: null,
        exchange_en: null,
      });
    }
    rows.sort((a, b) => a.code.localeCompare(b.code));
    const sliced = rows.slice(0, limit);
    return {
      source: this.name,
      data: {
        index_code: target.code,
        update_date: updateDate,
        count: sliced.length,
        fields: ["trade_date", "index_code", "index_name", "index_name_en", "code", "name", "name_en", "exchange", "exchange_en"],
        units: {},
        degraded: true,
        degraded_note: "BaoStock query_*_stocks 仅返回 updateDate/code/code_name → trade_date/index_code(000300/000905/000016)/code/name；index_name/index_name_en/name_en/exchange/exchange_en 为 null；仅作 indexMembership 自动切换的降级备份（BaoStock 的 updateDate 与中证官网快照日期口径不同，不配置交叉校验）",
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  /**
   * companyProfile 的降级备用（failover-only）：BaoStock query_stock_basic 仅返回
   * code/code_name/ipoDate/outDate/type/status → code/short_name/listed_date/listing_status/delisted_date；
   * company_name（全称）、英文名、注册地址等其余字段为 null（不冒充主源口径）。
   */
  async _fetchCompanyProfile(p) {
    const code = normalizeCode(p.code || "sh600519");
    const rawRows = await this._call("stock_basic", { code: toBsCode(code) }, "stock_basic");
    let industry = null;
    try {
      const industryRows = await this._call("stock_industry", { code: toBsCode(code) }, "stock_industry");
      for (const r of industryRows) {
        if (!r) continue;
        let rowCode;
        try {
          rowCode = normalizeCode(r.code);
        } catch (err) {
          continue;
        }
        if (rowCode !== code) continue;
        const rawIndustry = r.industry === null || r.industry === undefined ? "" : String(r.industry).trim();
        if (rawIndustry) industry = rawIndustry.replace(/^[A-Z]\d{2}/, "").trim() || rawIndustry;
        break;
      }
    } catch (err) {
      industry = null; // 行业为可选补充：查询失败不阻塞 short_name/listed_date 的降级返回
    }
    const dateOrNull = (value) => {
      const s = String(value === null || value === undefined ? "" : value).slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    };
    const rows = [];
    for (const r of rawRows) {
      if (!r) continue;
      let rowCode;
      try {
        rowCode = normalizeCode(r.code);
      } catch (err) {
        continue;
      }
      if (rowCode !== code) continue;
      const shortName = r.code_name === null || r.code_name === undefined ? null : String(r.code_name).trim() || null;
      rows.push({
        code,
        company_name: null,
        english_name: null,
        former_names: null,
        short_name: shortName,
        b_share_code: null,
        b_share_name: null,
        h_share_code: null,
        h_share_name: null,
        indices: null,
        market: null,
        industry,
        legal_representative: null,
        registered_capital_wan: null,
        founded_date: null,
        listed_date: dateOrNull(r.ipoDate),
        website: null,
        email: null,
        phone: null,
        fax: null,
        registered_address: null,
        office_address: null,
        postal_code: null,
        main_business: null,
        business_scope: null,
        company_intro: null,
        listing_status: String(r.status) === "0" ? "delisted" : String(r.status) === "1" ? "listed" : null,
        delisted_date: dateOrNull(r.outDate),
      });
      break;
    }
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: [
          "code", "company_name", "english_name", "former_names", "short_name",
          "b_share_code", "b_share_name", "h_share_code", "h_share_name", "indices",
          "market", "industry", "legal_representative", "registered_capital_wan",
          "founded_date", "listed_date", "website", "email", "phone", "fax",
          "registered_address", "office_address", "postal_code", "main_business",
          "business_scope", "company_intro", "listing_status", "delisted_date",
        ],
        units: { registered_capital_wan: "万元" },
        degraded: true,
        degraded_note: "BaoStock query_stock_basic 仅返回 code/code_name/ipoDate/outDate/type/status → code/short_name/listed_date/listing_status/delisted_date；industry 来自 query_stock_industry（证监会行业分类，去掉分类代码前缀如 C15/J66，使其与主通道行业名称一致；查询失败时 industry 为 null 不阻塞其余字段）；company_name（公司全称）等其余字段为 null（降级 failover 备份）",
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  /**
   * valuation 的降级备用（failover-only）：BaoStock 日线估值字段（peTTM、pbMRQ）。
   * 仅覆盖 akshare valuation 四个指标中的两个：市盈率(TTM) ↔ peTTM、市净率 ↔ pbMRQ（单位均为 倍）；
   * 总市值 / 市盈率(静) 与主源口径不同或无对应字段 → INVALID_PARAM（不冒充备份）。
   */
  async _fetchValuation(p) {
    const code = normalizeCode(p.code || "sh600519");
    const indicator = String(p.indicator || "市盈率(TTM)");
    const FIELD_MAP = {
      "市盈率(TTM)": { field: "peTTM", unit: "倍" },
      "市净率": { field: "pbMRQ", unit: "倍" },
    };
    const target = FIELD_MAP[indicator];
    if (!target) {
      throw new ProviderError("INVALID_PARAM", "BaoStock valuation 降级备份仅支持 indicator=市盈率(TTM)/市净率（总市值、市盈率(静) 仅主源 akshare 支持）");
    }
    const period = String(p.period || "近一年");
    const YEARS = { "近一年": 1, "近三年": 3, "近五年": 5, "近十年": 10 };
    const now = new Date(this._now());
    if (Number.isNaN(now.getTime())) throw new ProviderError("INVALID_PARAM", "BaoStock 无法计算日期");
    let startDate;
    if (period === "全部") startDate = new Date(Date.UTC(1990, 0, 1));
    else if (YEARS[period]) startDate = new Date(Date.UTC(now.getUTCFullYear() - YEARS[period], now.getUTCMonth(), now.getUTCDate()));
    else throw new ProviderError("INVALID_PARAM", "period 须为 近一年/近三年/近五年/近十年/全部");
    const fmt = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    const limit = clampInt(p.limit, 1, 1000, 30);
    const rawRows = await this._call("valuation_history", {
      code: toBsCode(code), start_date: fmt(startDate), end_date: fmt(now),
    }, "valuation_history");
    const rows = [];
    for (const r of rawRows) {
      if (!r) continue;
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const rawValue = num(r[target.field]);
      if (rawValue === null) continue;
      // 第 49 轮起：BaoStock 原始值四舍五入到 2 位小数，与主通道（百度估值，2 位小数）精度对齐，供 valuation 交叉校验使用
      const value = Math.round(rawValue * 100) / 100;
      rows.push({ code, indicator, date, value, unit: target.unit });
    }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      const key = `${row.code}|${row.indicator}|${row.date}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        code,
        indicator,
        period,
        count: sliced.length,
        fields: ["code", "indicator", "date", "value", "unit"],
        units: { value: target.unit },
        degraded: true,
        degraded_note: `BaoStock query_history_k_data_plus 估值字段（不复权口径）：${indicator} ← ${target.field}；仅覆盖 akshare valuation 四指标中的市盈率(TTM)/市净率，其余指标仅主源支持；value 为 BaoStock 原始值四舍五入到 2 位小数（第 49 轮起，与主通道百度估值 2 位小数对齐；实测 sh600519 近一年 peTTM/pbMRQ 22 个共同日期全部一致）`,
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }

  async _fetchFinance(p) {
    const code = normalizeCode(p.code || "sh600519");
    const bsCode = toBsCode(code);
    const limit = clampInt(p.limit, 1, 12, 4);
    const round6 = (v) => (v === null ? null : Math.round(v * 1e6) / 1e6);
    // 仅映射与主通道口径一致/可核验的指标：毛利率、净利率、营业总收入、净利润（合计）(query_profit_data)，
    // 第 59 轮起加入的流动比率、速动比率 (query_balance_data，单位「倍」，与主通道 current_ratio/quick_ratio 对齐)，
    // 以及第 60 轮起加入的总资产周转率 (dupontAssetTurn，单位「次」→ asset_turnover) 与权益乘数 (dupontAssetStoEquity，单位「倍」→ equity_multiplier)。
    // 不映射 roeAvg（BaoStock 平均 ROE 与主通道 ROE 口径不同：实测 25 vs 24.47、34.46 vs 32.53 等）
    // 与 YOYNI（净利润同比与主通道归母净利润增长率不同：实测 -0.2715 vs -0.246524 等）。
    // 不映射 liabilityToAsset（BaoStock 比率 6 位小数×100 后与主通道 debt_to_assets 6 位小数存在 3.2e-5 偏差，超出默认容差）等。
    const ORDER = ["gross_margin", "net_margin", "total_revenue", "net_profit_total", "current_ratio", "quick_ratio", "asset_turnover", "equity_multiplier"];
    const nowSh = new Date(shanghaiMs(this._now()));
    let year = nowSh.getUTCFullYear();
    let quarter = Math.floor(nowSh.getUTCMonth() / 3) + 1;
    const rows = [];
    const seenPeriods = new Set();
    let attempts = 0;
    const maxAttempts = limit + 4;
    while (seenPeriods.size < limit && attempts < maxAttempts) {
      attempts++;
      const y = year;
      const q = quarter;
      quarter--; if (quarter < 1) { quarter = 4; year--; }
      const profit = await this._call("profit_data", { code: bsCode, year: y, quarter: q }, "profit_data");
      let reportPeriod = null;
      const mapped = [];
      for (const r of profit) {
        if (!r) continue;
        const sd = String(r.statDate || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sd)) continue;
        reportPeriod = sd;
        const add = (metric, value, unit) => { if (value !== null) mapped.push({ report_period: sd, metric, value, unit }); };
        add("gross_margin", round6(num(r.gpMargin) === null ? null : num(r.gpMargin) * 100), "%");
        add("net_margin", round6(num(r.npMargin) === null ? null : num(r.npMargin) * 100), "%");
        add("total_revenue", num(r.MBRevenue), "元");
        add("net_profit_total", num(r.netProfit), "元");
      }
      if (!reportPeriod || mapped.length === 0 || seenPeriods.has(reportPeriod)) continue;
      // 流动比率/速动比率来自 query_balance_data（同一报告期）；仅在 profit_data 命中报告期时才请求 balance_data，避免空季度额外调用。
      const balance = await this._call("balance_data", { code: bsCode, year: y, quarter: q }, "balance_data");
      const balanceByPeriod = new Map();
      for (const b of balance) {
        if (!b) continue;
        const bsd = String(b.statDate || "").slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(bsd)) balanceByPeriod.set(bsd, b);
      }
      const ratioPeriods = new Set();
      for (const m of mapped.slice()) {
        const sd2 = m.report_period;
        if (ratioPeriods.has(sd2)) continue;
        ratioPeriods.add(sd2);
        const br = balanceByPeriod.get(sd2);
        if (!br) continue;
        const cr = num(br.currentRatio);
        const qr = num(br.quickRatio);
        if (cr !== null) mapped.push({ report_period: sd2, metric: "current_ratio", value: round6(cr), unit: "倍" });
        if (qr !== null) mapped.push({ report_period: sd2, metric: "quick_ratio", value: round6(qr), unit: "倍" });
      }
      // 总资产周转率/权益乘数来自 query_dupont_data（同一报告期）；仅在 profit_data 命中报告期后才请求（与 balance_data 同）。
      const dupont = await this._call("dupont_data", { code: bsCode, year: y, quarter: q }, "dupont_data");
      const dupontByPeriod = new Map();
      for (const d of dupont) {
        if (!d) continue;
        const dsd = String(d.statDate || "").slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dsd)) dupontByPeriod.set(dsd, d);
      }
      const efficiencyPeriods = new Set();
      for (const m of mapped.slice()) {
        const sd3 = m.report_period;
        if (efficiencyPeriods.has(sd3)) continue;
        efficiencyPeriods.add(sd3);
        const dr = dupontByPeriod.get(sd3);
        if (!dr) continue;
        const at = num(dr.dupontAssetTurn);
        const em = num(dr.dupontAssetStoEquity);
        if (at !== null) mapped.push({ report_period: sd3, metric: "asset_turnover", value: round6(at), unit: "次" });
        if (em !== null) mapped.push({ report_period: sd3, metric: "equity_multiplier", value: round6(em), unit: "倍" });
      }
      seenPeriods.add(reportPeriod);
      const seenMetric = new Set();
      for (const m of mapped) {
        if (seenMetric.has(m.metric)) continue;
        seenMetric.add(m.metric);
        rows.push(m);
      }
    }
    rows.sort((a, b) => b.report_period.localeCompare(a.report_period) || ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric));
    return {
      source: this.name,
      data: {
        code,
        count: rows.length,
        fields: ["report_period", "metric", "value", "unit"],
        units: { value: "见 row.unit" },
        degraded: true,
        degraded_note: "BaoStock query_profit_data + query_balance_data（第 59 轮起）+ query_dupont_data（第 60 轮起；按季度循环取最近报告期，最多 limit 个报告期）；仅映射 8 个与主通道口径一致的指标：gross_margin（毛利率，小数×100→%）、net_margin（销售净利率，小数×100→%）、total_revenue（营业总收入，元）、net_profit_total（净利润，元）、current_ratio（流动比率，倍；from currentRatio，第 59 轮新增）、quick_ratio（速动比率，倍；from quickRatio，第 59 轮新增）、asset_turnover（总资产周转率，次；from dupontAssetTurn，第 60 轮新增）、equity_multiplier（权益乘数，倍；from dupontAssetStoEquity，第 60 轮新增）；不映射 roeAvg/dupontROE（平均 ROE 与主通道 ROE 口径不同）、YOYNI（净利润同比与主通道归母净利润增长率不同）、liabilityToAsset（与主通道 debt_to_assets 存在 3.2e-5 偏差，超默认容差）、inventory_turnover（BaoStock INVTurnRatio 与主通道存在 1e-6 边界差，浮点下超出默认 abs_tol=1e-6，不放宽容差）；其余主通道指标不在本通道输出（降级备用）",
        rows,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = {
  BaostockProvider,
  normalizeCode,
  resampleRows,
  LICENSE_REF,
  DISCLAIMER,
  QUOTE_FIELDS,
  KLINE_FIELDS,
  TRADE_CALENDAR_FIELDS,
};
