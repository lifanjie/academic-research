"use strict";

/**
 * 窗口型能力的本地累积缓存（旁路，非归档）。
 *
 * 背景：部分上游接口只返回滚动窗口（如东财涨停池仅约 14 个交易日、乐咕市场活跃度
 * 只有当天快照），更早的历史无法回溯。本模块在每次成功取数后，把返回行合并进本地
 * 累积文件，使历史「越跑越丰富」。
 *
 * 与 LocalArchive 的职责边界（务必保持）：
 * - LocalArchive 写 data/<capability>/*.jsonl，是正式归档，带 schema_version/batch_id/
 *   authorization 信封，由 Aggregator 独占写入；本模块绝不碰 data/。
 * - AccumulationStore 写 <cacheDir>/accumulation/<capability>.jsonl，是旁路缓存，
 *   只存「行 + 去重键 + 来源 + 合并日期 + 合并时间」，不复制归档信封。删 .cache/ 不影响归档。
 *
 * 去重键（两种模式，见 ACCUMULABLE_CAPABILITIES 的 mode）：
 * - row-key：日期已在行内（row.date / row.trade_date），直接用 catalog 主键去重。
 * - param-date：catalog 主键仅 code、行内无日期（limitDown/strongPool/previousLimitUp），
 *   用「取数参数 date | catalog 主键」复合键去重，否则同一 code 跨日互相覆盖。
 *   累积视图（historyEnvelope）为这类行注入 date 字段，便于区分是哪一天的历史；
 *   默认 fetch 的契约字段不受影响。
 *
 * 同键新行覆盖旧行（快照更新）。
 *
 * 不改变取数语义：默认 fetch/fetchWithFailover 不读取本模块，返回结构与从前完全一致；
 * 只有显式调用 fetchAccumulated（或 CLI accumulated）才读取合并历史。
 */

const fs = require("fs");
const path = require("path");
const { keyFor } = require("./aggregator");

/**
 * 允许累积的能力白名单。判定依据见 docs/windowed-capability-screening-20261221.md。
 * mode:
 *  - "row-key"    ：行内自带日期，按 catalog 主键去重；
 *  - "param-date" ：主键仅 code、行内无日期，用「参数 date | 主键」复合键去重并在累积视图注入 date。
 */
const ACCUMULABLE_CAPABILITIES = Object.freeze({
  limitUp: { key: "date|code", mode: "row-key", reason: "东财涨停池仅约 14 交易日窗口；行内带 date" },
  brokenBoard: { key: "date|code", mode: "row-key", reason: "东财炸板池仅约 14 交易日窗口；行内带 date" },
  marketActivity: { key: "trade_date", mode: "row-key", reason: "乐咕市场活跃度仅当天快照；主键 trade_date" },
  limitDown: { key: "code", mode: "param-date", reason: "东财跌停池仅约 14 交易日窗口；主键仅 code，用参数 date 复合键累积" },
  strongPool: { key: "code", mode: "param-date", reason: "东财强势股池仅约 14 交易日窗口；主键仅 code，用参数 date 复合键累积" },
  previousLimitUp: { key: "code", mode: "param-date", reason: "东财昨日涨停池仅约 14 交易日窗口；主键仅 code，用参数 date 复合键累积" },
});

/**
 * 裁剪默认策略（三个维度互补，可在构造/CLI 覆盖）：
 * - maxRows     ：单能力行数上限，按日期降序保留最新。
 * - maxDays     ：数据日期跨度上限，以「累积数据中的最新日期」为锚点保留最近 N 个自然日。
 * - maxAgeDays  ：严格 TTL，以「系统时钟」为锚点、按 accumulated_at（合并时间）判定过期。
 *                 解决 maxDays 的盲区：某能力长期不取数时，其历史不会随系统时间自动过期。
 * - maxDataAgeDays：严格 TTL，以「系统时钟」为锚点、按 rec.date（数据日期）判定过期。
 *                 与 maxAgeDays 互补：同键反复取数会刷新 accumulated_at，但数据日期本身不会变新；
 *                 本维度确保「数据本身过旧」的行即使刚被合并也会被清理。
 * 四者均为 0 时关闭全部裁剪。
 */
const DEFAULT_PRUNING = Object.freeze({
  maxRows: 5000, maxDays: 365, maxAgeDays: 365, maxDataAgeDays: 365,
});

/** 一天的毫秒数（maxAgeDays 按 24h 自然日计）。 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isAccumulable(capability) {
  return Object.prototype.hasOwnProperty.call(ACCUMULABLE_CAPABILITIES, capability);
}

/** 把 YYYYMMDD / YYYY-MM-DD / ISO 时间戳规范化为 YYYY-MM-DD；失败返回 null。 */
function normalizeDate(value) {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

/** 日期字符串加减天数（UTC，避免时区偏移），输入 YYYY-MM-DD。 */
function shiftDate(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

class AccumulationStore {
  /**
   * @param {{dir: string, now?: () => number, nowIso?: () => string,
   *          capabilities?: object, pruning?: {maxRows?: number, maxDays?: number,
   *            maxAgeDays?: number, maxDataAgeDays?: number}}} opts
   *   dir 为缓存根目录（如 .cache/accumulation）；本模块只写该目录及其子目录。
   *   now 可注入以模拟时钟推进（测试 TTL 用），默认 Date.now。
   *   pruning.{maxRows|maxDays|maxAgeDays|maxDataAgeDays}<=0 表示关闭对应维度裁剪。
   */
  constructor(opts) {
    if (!opts || !opts.dir || typeof opts.dir !== "string") {
      throw new Error("AccumulationStore requires dir");
    }
    this.dir = path.resolve(opts.dir);
    this.now = opts.now || (() => Date.now());
    this.nowIso = opts.nowIso || (() => new Date(this.now()).toISOString());
    this.capabilities = opts.capabilities || ACCUMULABLE_CAPABILITIES;
    const pr = opts.pruning || {};
    this.pruning = {
      maxRows: Number.isFinite(pr.maxRows) ? Math.max(0, Math.floor(pr.maxRows)) : DEFAULT_PRUNING.maxRows,
      maxDays: Number.isFinite(pr.maxDays) ? Math.max(0, Math.floor(pr.maxDays)) : DEFAULT_PRUNING.maxDays,
      maxAgeDays: Number.isFinite(pr.maxAgeDays) ? Math.max(0, Math.floor(pr.maxAgeDays)) : DEFAULT_PRUNING.maxAgeDays,
      maxDataAgeDays: Number.isFinite(pr.maxDataAgeDays) ? Math.max(0, Math.floor(pr.maxDataAgeDays)) : DEFAULT_PRUNING.maxDataAgeDays,
    };
    fs.mkdirSync(this.dir, { recursive: true });
  }

  _file(capability) {
    return path.join(this.dir, `${capability}.jsonl`);
  }

  _allowed(capability) {
    return isAccumulable(capability) && Object.prototype.hasOwnProperty.call(this.capabilities, capability);
  }

  /**
   * 严格 TTL 判定：以系统时钟（this.now()）为锚点，accumulated_at 早于 now - maxAgeDays 天即过期。
   * - maxAgeDays<=0 关闭 TTL；
   * - 无有效 accumulated_at 的记录保守保留（不误删历史遗留/手工写入行）。
   */
  _isExpired(rec) {
    const { maxAgeDays } = this.pruning;
    if (!(maxAgeDays > 0)) return false;
    const t = Date.parse(rec && rec.accumulated_at);
    if (!Number.isFinite(t)) return false;
    return t < this.now() - maxAgeDays * MS_PER_DAY;
  }

  /**
   * 数据日期过期判定（maxDataAgeDays）：以系统时钟为锚，按 rec.date（数据日期）判定。
   * 与 _isExpired 的差别：锚相同（系统时钟），但判据是「数据本身多旧」而非「合并进本地多久」。
   * 场景：同键反复取数会刷新 accumulated_at 延长 maxAgeDays 存活期，但数据日期不变；
   *       maxDataAgeDays 保证这种「陈旧数据被反复刷新」的情况仍会过期。
   * - maxDataAgeDays<=0 关闭；无有效数据日期的记录保守保留（不误删）。
   */
  _isDataExpired(rec) {
    const { maxDataAgeDays } = this.pruning;
    if (!(maxDataAgeDays > 0)) return false;
    const d = normalizeDate(rec && rec.date);
    if (!d) return false;
    const t = Date.parse(`${d}T00:00:00Z`);
    if (!Number.isFinite(t)) return false;
    return t < this.now() - maxDataAgeDays * MS_PER_DAY;
  }

  /**
   * 读取某能力的累积行（无文件返回空数组）。记录格式：{key,row,date,source,authorization,accumulated_at}。
   * 默认按两种严格 TTL（合并时间 + 数据日期）过滤过期行；
   * merge/prune 需读全量以便统一裁剪并统计，传 includeExpired:true。
   */
  read(capability, opts) {
    if (!this._allowed(capability)) return [];
    const o = opts || {};
    const includeExpired = o.includeExpired === true;
    const file = this._file(capability);
    if (!fs.existsSync(file)) return [];
    const out = [];
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const rec = JSON.parse(line);
        if (!rec || !rec.key || !rec.row) continue;
        if (o.authorization && rec.authorization && rec.authorization !== o.authorization) continue;
        if (!includeExpired && (this._isExpired(rec) || this._isDataExpired(rec))) continue;
        out.push(rec);
      } catch (err) {
        // 坏行跳过，不让单条损坏阻断整份累积历史
        continue;
      }
    }
    return out;
  }

  /** 计算某行的去重键与归属日期。mode=param-date 时用「参数日期|主键」复合键。 */
  _keyAndDate(capability, params, row) {
    const spec = this.capabilities[capability];
    const catalogKey = keyFor(capability, params, row);
    if (spec.mode === "param-date") {
      const paramDate = normalizeDate(params && params.date) || this.nowIso().slice(0, 10);
      return { key: `${paramDate}|${catalogKey}`, date: paramDate };
    }
    const rowDate = normalizeDate(row && (row.date || row.trade_date)) || this.nowIso().slice(0, 10);
    return { key: catalogKey, date: rowDate };
  }

  /**
   * 合并新数据进累积文件：按去重键合并，同键新行覆盖旧行，随后按裁剪策略裁剪。
   * @returns {{ok, capability, added, updated, total, pruned:number, expired:number,
   *            expired_by_data:number, reason?}}
   */
  merge(capability, params, data, meta) {
    if (!this._allowed(capability)) {
      return {
        ok: false, capability, added: 0, updated: 0, total: 0,
        pruned: 0, expired: 0, expired_by_data: 0, reason: "NOT_ACCUMULABLE",
      };
    }
    const p = params || {};
    const rows = data && Array.isArray(data.rows) ? data.rows : [];
    const m = meta || {};
    // 读全量（含已过期行）：让 _prune 统一裁剪并计入 pruned/expired 统计。
    const existing = this.read(capability, { includeExpired: true });
    const byKey = new Map();
    for (const rec of existing) byKey.set(rec.key, rec);
    let added = 0;
    let updated = 0;
    const stamp = this.nowIso();
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      let kd;
      try {
        kd = this._keyAndDate(capability, p, row);
      } catch (err) {
        continue;
      }
      if (!kd.key || kd.key.endsWith("|")) continue;
      const prev = byKey.get(kd.key);
      byKey.set(kd.key, {
        key: kd.key,
        row,
        date: kd.date,
        source: m.source || (prev && prev.source) || null,
        authorization: m.authorization || (prev && prev.authorization) || null,
        accumulated_at: stamp,
      });
      if (prev) updated += 1;
      else added += 1;
    }
    const before = byKey.size;
    const all = Array.from(byKey.values());
    const expired = all.reduce((n, r) => n + (this._isExpired(r) ? 1 : 0), 0);
    const expiredByData = all.reduce((n, r) => n + (this._isDataExpired(r) ? 1 : 0), 0);
    const records = this._prune(capability, all);
    this._writeAtomic(capability, records);
    return {
      ok: true, capability, added, updated,
      total: records.length, keys: records.length,
      pruned: Math.max(0, before - records.length),
      expired, expired_by_data: expiredByData,
    };
  }

  /**
   * 裁剪策略（顺序执行，四个维度互补）：
   * 1. 严格 TTL（合并时间）：按 accumulated_at 与系统时钟判定（maxAgeDays）；无时间戳者保留。
   * 2. 严格 TTL（数据日期）：按 rec.date 与系统时钟判定（maxDataAgeDays）；无日期者保留。
   * 3. 日期跨度：以当前累积中最新的「数据日期」为锚点，保留最近 maxDays 个自然日；无日期者保留。
   * 4. 行数上限：按日期降序保留最新 maxRows 行。
   */
  _prune(capability, records) {
    const { maxRows, maxDays, maxAgeDays, maxDataAgeDays } = this.pruning;
    if (maxRows <= 0 && maxDays <= 0 && maxAgeDays <= 0 && maxDataAgeDays <= 0) return records;
    let out = records;
    // ① 严格 TTL（合并时间）：以系统时钟为锚，按 accumulated_at 判定。
    if (maxAgeDays > 0) {
      out = out.filter((r) => !this._isExpired(r));
    }
    // ② 严格 TTL（数据日期）：以系统时钟为锚，按 rec.date 判定（同键反复取数也无法延长）。
    if (maxDataAgeDays > 0) {
      out = out.filter((r) => !this._isDataExpired(r));
    }
    // ③ 数据日期跨度（maxDays 语义，锚点是累积中最新数据日期而非系统时钟）。
    if (maxDays > 0) {
      // 锚点取「前两步 TTL 过滤后」的有效数据，避免已被 TTL 清理的更晚日期拉偏跨度。
      const dates = out.map((r) => r.date).filter(Boolean).sort();
      if (dates.length) {
        const cutoff = shiftDate(dates[dates.length - 1], -(maxDays - 1));
        out = out.filter((r) => !r.date || r.date >= cutoff);
      }
    }
    if (maxRows > 0 && out.length > maxRows) {
      out = out.slice().sort((a, b) => {
        const da = a.date || "";
        const db = b.date || "";
        if (da !== db) return db.localeCompare(da);           // 日期新的在前
        return String(b.accumulated_at || "").localeCompare(String(a.accumulated_at || ""));
      }).slice(0, maxRows);
    }
    return out;
  }

  /** 对现有累积文件手动触发一次裁剪（供 CLI/运维调用；不删文件，只重写）。 */
  prune(capability) {
    if (!this._allowed(capability)) {
      return { ok: false, capability, reason: "NOT_ACCUMULABLE", pruned: 0, expired: 0, expired_by_data: 0 };
    }
    const before = this.read(capability, { includeExpired: true });
    const expired = before.reduce((n, r) => n + (this._isExpired(r) ? 1 : 0), 0);
    const expiredByData = before.reduce((n, r) => n + (this._isDataExpired(r) ? 1 : 0), 0);
    const after = this._prune(capability, before);
    const pruned = Math.max(0, before.length - after.length);
    if (pruned > 0 || after.length !== before.length) this._writeAtomic(capability, after);
    return { ok: true, capability, before: before.length, total: after.length, pruned, expired, expired_by_data: expiredByData };
  }

  _writeAtomic(capability, records) {
    const file = this._file(capability);
    const tmp = file + ".tmp";
    fs.mkdirSync(this.dir, { recursive: true });
    const body = records.map((r) => JSON.stringify(r)).join("\n") + (records.length ? "\n" : "");
    fs.writeFileSync(tmp, body, "utf8");
    fs.renameSync(tmp, file);
  }

  /**
   * 读取累积历史，返回与 provider data 同形状的对象（rows/count），供 fetchAccumulated 合并。
   * mode=param-date 的能力为每行注入 date 字段（累积视图专有，便于区分历史日期）。
   */
  historyEnvelope(capability, opts) {
    const recs = this.read(capability, opts);
    const spec = this.capabilities[capability];
    const injectDate = spec && spec.mode === "param-date";
    const rows = recs.map((r) => {
      if (injectDate && r.date && !(r.row && r.row.date)) {
        return { ...r.row, date: r.date };
      }
      return r.row;
    });
    return {
      rows,
      count: rows.length,
      accumulated: true,
      date_injected: Boolean(injectDate),
      accumulated_at: recs.length ? recs[recs.length - 1].accumulated_at : null,
    };
  }

  /** 各能力累积统计（只读）。 */
  stats() {
    const out = {};
    for (const capability of Object.keys(this.capabilities)) {
      const recs = this.read(capability);
      const all = this.read(capability, { includeExpired: true });
      const dates = recs.map((r) => r.date).filter(Boolean).sort();
      out[capability] = {
        rows: recs.length,
        keys: recs.length,
        first_date: dates.length ? dates[0] : null,
        last_date: dates.length ? dates[dates.length - 1] : null,
        // 文件中已被 TTL 判定过期、下次 merge/prune 时会被物理清理的行数（观测用）
        expired_in_file: Math.max(0, all.length - recs.length),
        // 其中按「数据日期」过期（maxDataAgeDays）的行数
        expired_by_data_in_file: all.reduce((n, r) => n + (this._isDataExpired(r) ? 1 : 0), 0),
      };
    }
    return out;
  }

  /** 清空某能力或全部累积（仅删本目录下文件，不碰 data/）。 */
  clear(capability) {
    if (capability) {
      if (!this._allowed(capability)) return { ok: false, reason: "NOT_ACCUMULABLE" };
      const file = this._file(capability);
      try { fs.unlinkSync(file); return { ok: true, removed: 1 }; } catch (err) { return { ok: true, removed: 0 }; }
    }
    let removed = 0;
    for (const cap of Object.keys(this.capabilities)) {
      const file = this._file(cap);
      if (fs.existsSync(file)) { fs.unlinkSync(file); removed += 1; }
    }
    return { ok: true, removed };
  }
}

module.exports = {
  AccumulationStore,
  ACCUMULABLE_CAPABILITIES,
  DEFAULT_PRUNING,
  isAccumulable,
  normalizeDate,
  shiftDate,
};
