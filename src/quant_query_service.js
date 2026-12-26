"use strict";

/**
 * 本地量化只读查询服务：字段化、参数绑定、快照固定、连接池与有界等待。
 * HTTP/MCP 不接收任意 SQL；原始 SQL 仅留在本机 CLI 并继续经 validateQuantSql。
 */
const crypto = require("crypto");
const {
  DATASETS, defaultLakeDir, loadManifest, currentQuantInfo, quoteIdent, normalizeQueryRows,
} = require("./quant_lake.js");
const { loadDuckDb } = require("./read_model.js");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const SERVICE_VERSION = "quant-query-service@1";
const QUERY_VERSION = "quant-query@1";
const MAX_FIELDS = 64;
const MAX_FILTERS = 20;
const MAX_IN = 200;
const MAX_LIMIT = 1000;
const MAX_OFFSET = 1_000_000;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_WAIT_MS = 2000;
const DEFAULT_POOL_SIZE = 4;
const DEFAULT_MAX_SNAPSHOTS = 3;
const DEFAULT_CURSOR_LEASE_MS = 5 * 60 * 1000;
const OPS = {
  "=": "=", "==": "=", "!=": "!=", "<>": "!=", ">": ">", ">=": ">=", "<": "<", "<=": "<=",
};
const FIELD_UNITS = {
  bars_daily_raw: { open: "CNY", high: "CNY", low: "CNY", close: "CNY", pre_close: "CNY", volume: "share", amount: "CNY", turnover_rate: "%", pct_chg: "%" },
  adj_factors: { factor: "ratio" },
  etf_daily: { open: "CNY", high: "CNY", low: "CNY", close: "CNY", volume: "share", amount: "CNY", unit_nav: "CNY", accumulated_nav: "CNY", daily_return_pct: "%", premium_discount_pct: "%" },
  index_daily: { open: "point", high: "point", low: "point", close: "point", volume: "source_unit" },
  valuation_daily: { value: "source_unit" },
  fund_flow_daily: {
    main_net: "CNY", small_net: "CNY", medium_net: "CNY", large_net: "CNY", super_large_net: "CNY",
    close: "CNY", pct_change: "%", main_net_ratio: "%", super_large_net_ratio: "%",
    large_net_ratio: "%", medium_net_ratio: "%", small_net_ratio: "%",
    total_net: "CNY", retail_net: "CNY", main_net_5d: "CNY", main_net_10d: "CNY", main_net_20d: "CNY",
  },
  etf_holdings: { quantity: "share", latest_price: "CNY", market_value: "CNY", weight_pct: "%", fx_rate: "ratio" },
  fundamentals_pit: { value: "source_unit" },
  events: { value: "source_unit", limit_up: "CNY", limit_down: "CNY" },
};

class QuantQueryError extends Error {
  constructor(code, message, status = 400) { super(message); this.name = "QuantQueryError"; this.code = code; this.status = status; }
}

class SnapshotConnectionPool {
  constructor(file, { size = DEFAULT_POOL_SIZE, queryTimeoutMs = DEFAULT_TIMEOUT_MS, waitTimeoutMs = DEFAULT_WAIT_MS, maxQueued = 64, leaseTtlMs = DEFAULT_CURSOR_LEASE_MS, now = Date.now } = {}) {
    this.file = file;
    this.size = Math.max(1, Math.min(16, Number(size) || DEFAULT_POOL_SIZE));
    this.queryTimeoutMs = Math.max(50, Number(queryTimeoutMs) || DEFAULT_TIMEOUT_MS);
    this.waitTimeoutMs = Math.max(1, Number(waitTimeoutMs) || DEFAULT_WAIT_MS);
    this.maxQueued = Math.max(0, Number(maxQueued) || 64);
    this.leaseTtlMs = Math.max(1000, Number(leaseTtlMs) || DEFAULT_CURSOR_LEASE_MS);
    this.now = typeof now === "function" ? now : Date.now;
    this.leases = new Map();
    this.idle = [];
    this.waiters = [];
    this.total = 0;
    this.inUse = 0;
    this.closed = false;
    this.instancePromise = null;
  }

  async _instance() {
    if (!this.instancePromise) {
      const duck = loadDuckDb();
      if (!duck) throw new QuantQueryError("DUCKDB_UNAVAILABLE", "DuckDB 引擎不可用", 503);
      this.instancePromise = duck.DuckDBInstance.create(this.file, { access_mode: "READ_ONLY" });
    }
    return this.instancePromise;
  }

  async _newConnection() {
    const instance = await this._instance();
    const conn = await instance.connect();
    try { await conn.run("SET enable_external_access = false"); } catch (err) { /* 只读连接 + 字段白名单仍限制外部访问 */ }
    return conn;
  }

  _acquire(waitMs = this.waitTimeoutMs) {
    if (this.closed) return Promise.reject(new QuantQueryError("QUERY_SERVICE_CLOSED", "查询服务已关闭", 503));
    if (this.idle.length) {
      this.inUse += 1;
      return Promise.resolve(this.idle.pop());
    }
    if (this.total < this.size) {
      this.total += 1;
      this.inUse += 1;
      return this._newConnection().catch((err) => { this.total -= 1; this.inUse -= 1; throw err; });
    }
    if (this.waiters.length >= this.maxQueued) return Promise.reject(new QuantQueryError("QUANT_BUSY", "量化查询等待队列已满，请稍后重试", 503));
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new QuantQueryError("QUANT_BUSY", "量化查询连接等待超时，请稍后重试", 503));
      }, Math.max(1, waitMs));
      this.waiters.push(waiter);
    });
  }

  _release(conn) {
    this.inUse -= 1;
    const waiter = this.waiters.shift();
    if (waiter) {
      clearTimeout(waiter.timer);
      this.inUse += 1;
      waiter.resolve(conn);
      return;
    }
    this.idle.push(conn);
  }

  issueLease() {
    const token = crypto.randomBytes(18).toString("base64url");
    const expiresAt = this.now() + this.leaseTtlMs;
    this.leases.set(token, expiresAt);
    return { token, expiresAt };
  }

  renewLease(token) {
    if (!token || !this.leases.has(token)) return null;
    if (this.leases.get(token) <= this.now()) { this.leases.delete(token); return null; }
    const expiresAt = this.now() + this.leaseTtlMs;
    this.leases.set(token, expiresAt);
    return expiresAt;
  }

  releaseLease(token) { if (token) this.leases.delete(token); }
  hasActiveLeases() {
    const now = this.now();
    for (const [token, expiresAt] of this.leases) if (expiresAt <= now) this.leases.delete(token);
    return this.leases.size > 0;
  }

  async run(sql, params = [], { timeoutMs } = {}) {
    const conn = await this._acquire();
    let timedOut = false;
    const requestedTimeout = Number(timeoutMs);
    const effectiveTimeout = Number.isFinite(requestedTimeout) && requestedTimeout > 0
      ? Math.min(this.queryTimeoutMs, Math.max(10, requestedTimeout))
      : this.queryTimeoutMs;
    const timer = setTimeout(() => { timedOut = true; try { conn.interrupt(); } catch (err) { /* ignore */ } }, effectiveTimeout);
    try {
      const result = await conn.runAndReadAll(sql, params);
      const normalized = normalizeQueryRows(result);
      return normalized;
    } catch (err) {
      if (timedOut) throw new QuantQueryError("QUERY_TIMEOUT", "量化查询超过执行时间上限", 503);
      throw err;
    } finally {
      clearTimeout(timer);
      this._release(conn);
    }
  }

  closeIfIdle() {
    if (this.closed || this.inUse > 0 || this.waiters.length || this.hasActiveLeases()) return false;
    this.closed = true;
    for (const conn of this.idle.splice(0)) { try { conn.closeSync(); } catch (err) { /* ignore */ } }
    if (this.instancePromise) this.instancePromise.then((instance) => { try { instance.closeSync(); } catch (err) { /* ignore */ } }, () => {});
    return true;
  }

  stats() { return { size: this.size, total: this.total, idle: this.idle.length, in_use: this.inUse, waiting: this.waiters.length, leases: this.leases.size, closed: this.closed }; }
}

class QuantQueryService {
  constructor({ lakeDir, poolSize = DEFAULT_POOL_SIZE, queryTimeoutMs = DEFAULT_TIMEOUT_MS, waitTimeoutMs = DEFAULT_WAIT_MS, maxSnapshots = DEFAULT_MAX_SNAPSHOTS, cursorLeaseMs = DEFAULT_CURSOR_LEASE_MS, now = Date.now } = {}) {
    this.lakeDir = lakeDir ? require("path").resolve(lakeDir) : defaultLakeDir();
    this.poolSize = Number(process.env.ACADEMIC_QUANT_POOL_SIZE) > 0 ? Number(process.env.ACADEMIC_QUANT_POOL_SIZE) : poolSize;
    this.queryTimeoutMs = process.env.ACADEMIC_QUANT_QUERY_TIMEOUT_MS ? Number(process.env.ACADEMIC_QUANT_QUERY_TIMEOUT_MS) : queryTimeoutMs;
    this.waitTimeoutMs = process.env.ACADEMIC_QUANT_QUEUE_TIMEOUT_MS ? Number(process.env.ACADEMIC_QUANT_QUEUE_TIMEOUT_MS) : waitTimeoutMs;
    this.maxSnapshots = maxSnapshots;
    this.cursorLeaseMs = Math.max(1000, Number(process.env.ACADEMIC_QUANT_CURSOR_LEASE_MS || cursorLeaseMs) || DEFAULT_CURSOR_LEASE_MS);
    this.now = typeof now === "function" ? now : Date.now;
    this.pools = new Map();
    this.statusCache = new Map();
  }

  _info(snapshotId) {
    const info = currentQuantInfo(this.lakeDir, snapshotId || null);
    if (!info) {
      if (snapshotId) throw new QuantQueryError("SNAPSHOT_NOT_BUILT", `快照 ${snapshotId} 没有可读的 DuckDB 构建物`, 410);
      throw new QuantQueryError("QUANT_UNAVAILABLE", "量化读模型尚未构建；请先运行 quant_build", 503);
    }
    return info;
  }

  _pool(info) {
    const key = `${info.snapshot_id}|${info.file}`;
    if (this.pools.has(key)) return this.pools.get(key);
    if (this.pools.size >= this.maxSnapshots) {
      for (const [oldKey, oldPool] of Array.from(this.pools.entries())) {
        if (this.pools.size < this.maxSnapshots) break;
        if (oldPool.closeIfIdle()) this.pools.delete(oldKey);
      }
    }
    const pool = new SnapshotConnectionPool(info.path, { size: this.poolSize, queryTimeoutMs: this.queryTimeoutMs, waitTimeoutMs: this.waitTimeoutMs, leaseTtlMs: this.cursorLeaseMs, now: this.now });
    this.pools.set(key, pool);
    return pool;
  }

  async runSql(snapshotId, sql, params = [], options = {}) {
    const info = this._info(snapshotId);
    return { info, result: await this._pool(info).run(sql, params, options) };
  }

  renewCursorLease(snapshotId, token) {
    const info = this._info(snapshotId);
    const pool = this._pool(info);
    const expiresAt = pool.renewLease(token);
    if (!expiresAt) throw new QuantQueryError("SNAPSHOT_EXPIRED", "分页租约已过期；请从第一页重新查询", 410);
    return { info, pool, expiresAt };
  }

  stats() {
    return { service_version: SERVICE_VERSION, lake_dir: this.lakeDir, pools: Array.from(this.pools.values()).map((p) => p.stats()), cached_status_entries: this.statusCache.size };
  }
}

const DEFAULT_SERVICE = { key: null, service: null };
function getQuantQueryService(context = {}) {
  const dir = context.lakeDir ? require("path").resolve(context.lakeDir) : defaultLakeDir();
  if (context.service) return context.service;
  if (DEFAULT_SERVICE.key !== dir || !DEFAULT_SERVICE.service) {
    DEFAULT_SERVICE.key = dir; DEFAULT_SERVICE.service = new QuantQueryService({ lakeDir: dir });
  }
  return DEFAULT_SERVICE.service;
}

function resetQuantQueryService() { if (DEFAULT_SERVICE.service) for (const p of DEFAULT_SERVICE.service.pools.values()) p.closeIfIdle(); DEFAULT_SERVICE.key = null; DEFAULT_SERVICE.service = null; }

function hash(value) { return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex"); }
function encodeCursor(obj) { return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url"); }
function decodeCursor(token) {
  try {
    const obj = JSON.parse(Buffer.from(String(token), "base64url").toString("utf8"));
    if (!obj || ![1, 2].includes(obj.v) || !Number.isInteger(obj.offset) || obj.offset < 0 || obj.offset > MAX_OFFSET) throw new Error("bad");
    return obj;
  } catch (err) { throw new QuantQueryError("INVALID_CURSOR", "cursor 无效", 400); }
}

function datasetSpec(dataset) {
  const spec = DATASETS[dataset];
  if (!spec) throw new QuantQueryError("UNKNOWN_DATASET", `未知数据集：${dataset}`, 400);
  return spec;
}
function columnType(spec, field) {
  const col = (spec.columns || []).find((c) => c[0] === field);
  if (!col) throw new QuantQueryError("UNKNOWN_FIELD", `字段不在 ${field} 的白名单中`, 400);
  return col[1];
}
function normalizeFields(spec, fields) {
  let list;
  if (fields === undefined || fields === null || fields === "") list = spec.columns.map((c) => c[0]);
  else if (typeof fields === "string") list = fields.split(",").map((s) => s.trim()).filter(Boolean);
  else if (Array.isArray(fields)) list = fields.map((s) => String(s).trim()).filter(Boolean);
  else throw new QuantQueryError("INVALID_FIELDS", "fields 必须是字段名数组或逗号分隔字符串", 400);
  if (!list.length || list.length > MAX_FIELDS) throw new QuantQueryError("INVALID_FIELDS", `fields 需为 1-${MAX_FIELDS} 个白名单字段`, 400);
  list = Array.from(new Set(list));
  for (const f of list) columnType(spec, f);
  return list;
}
function normalizeCodes(codes) {
  let list;
  if (codes === undefined || codes === null || codes === "") return [];
  if (typeof codes === "string") list = codes.split(",");
  else if (Array.isArray(codes)) list = codes;
  else throw new QuantQueryError("INVALID_CODES", "codes 必须是数组或逗号分隔字符串", 400);
  list = Array.from(new Set(list.map((x) => String(x).trim().toLowerCase()).filter(Boolean)));
  if (list.length > MAX_IN) throw new QuantQueryError("INVALID_CODES", `codes 最多 ${MAX_IN} 个`, 400);
  return list;
}
function dateValue(name, value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) throw new QuantQueryError("INVALID_DATE", `${name} 须为 YYYY-MM-DD`, 400);
  return String(value);
}
function normalizeFilters(spec, where) {
  if (where === undefined || where === null || where === "") return [];
  if (!Array.isArray(where) || where.length > MAX_FILTERS) throw new QuantQueryError("INVALID_FILTER", `where 必须是 0-${MAX_FILTERS} 项数组`, 400);
  return where.map((w) => {
    if (!w || typeof w !== "object" || Array.isArray(w)) throw new QuantQueryError("INVALID_FILTER", "where 项须为 {field,op,value}", 400);
    const field = String(w.field || ""); columnType(spec, field);
    const op = String(w.op || "=").toLowerCase();
    if (w.value === null || w.value === undefined) {
      if (op === "=" || op === "==") return { field, op: "is_null", value: null };
      if (op === "!=" || op === "<>") return { field, op: "is_not_null", value: null };
      throw new QuantQueryError("INVALID_FILTER", "null 只支持 = 或 != 比较", 400);
    }
    if (op === "in" || op === "not in") {
      if (!Array.isArray(w.value) || !w.value.length || w.value.length > MAX_IN) throw new QuantQueryError("INVALID_FILTER", `${op} 需要 1-${MAX_IN} 个非空值`, 400);
      return { field, op, value: w.value };
    }
    if (!OPS[op]) throw new QuantQueryError("INVALID_FILTER", `不支持的操作符：${op}`, 400);
    if (typeof w.value === "object") throw new QuantQueryError("INVALID_FILTER", "比较值必须是标量", 400);
    return { field, op: OPS[op], value: w.value };
  });
}
function normalizeOrder(spec, orderBy) {
  let list = [];
  if (typeof orderBy === "string" && orderBy.trim()) {
    list = orderBy.split(",").map((part) => {
      const [field, dir] = part.trim().split(":");
      return { field, direction: (dir || "asc").toLowerCase() };
    });
  } else if (Array.isArray(orderBy)) {
    list = orderBy.map((x) => typeof x === "string" ? (() => { const [field, dir] = x.split(":"); return { field, direction: (dir || "asc").toLowerCase() }; })() : x);
  } else if (orderBy !== undefined && orderBy !== null) throw new QuantQueryError("INVALID_ORDER", "order_by 须为字符串或数组", 400);
  if (!list.length) list = spec.keyColumns.map((field) => ({ field, direction: "asc" }));
  for (const x of list) {
    if (!x || typeof x !== "object") throw new QuantQueryError("INVALID_ORDER", "order_by 项无效", 400);
    columnType(spec, String(x.field || ""));
    x.direction = String(x.direction || "asc").toLowerCase();
    if (!["asc", "desc"].includes(x.direction)) throw new QuantQueryError("INVALID_ORDER", "排序方向只支持 asc/desc", 400);
  }
  if (list.length > 8) throw new QuantQueryError("INVALID_ORDER", "最多 8 个排序字段", 400);
  list = list.map((x) => ({ field: String(x.field), direction: x.direction }));
  for (const k of spec.keyColumns) if (!list.some((x) => x.field === k)) list.push({ field: k, direction: "asc" });
  return list;
}

function adjustedBarsSql(mode, table) {
  if (mode !== "hfq" && mode !== "qfq") return null;
  const price = (col) => `(b.${quoteIdent(col)} * a.factor${mode === "qfq" ? " / lf.latest_factor" : ""})`;
  const factorSource = mode === "qfq"
    ? `LEFT JOIN (SELECT code, source, factor AS latest_factor FROM adj_factors WHERE factor_type = 'hfq' QUALIFY ROW_NUMBER() OVER (PARTITION BY code, source ORDER BY trade_date DESC) = 1) lf ON lf.code = b.code AND lf.source = b.source`
    : "";
  return `SELECT b.code, b.asset_type, b.trade_date, '${mode}' AS adjust, ${price("open")} AS open, ${price("high")} AS high, ${price("low")} AS low, ${price("close")} AS close, ${price("pre_close")} AS pre_close, b.volume, b.amount, b.turnover_rate, b.pct_chg, b.tradestatus, b.source, b.authorization, b.authorization_ref, b.fetched_at, b.revision
    FROM bars_daily_raw b
    JOIN adj_factors a ON a.code = b.code AND a.trade_date = b.trade_date AND a.factor_type = 'hfq' AND a.source = b.source
    ${factorSource}
    WHERE b.adjust = 'none'`;
}

function buildQuery(args, snapshotId) {
  const spec = datasetSpec(args.dataset);
  const fields = normalizeFields(spec, args.fields);
  const filters = normalizeFilters(spec, args.where);
  const order = normalizeOrder(spec, args.order_by);
  const limit = args.limit === undefined || args.limit === null ? 100 : Number(args.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new QuantQueryError("INVALID_LIMIT", `limit 须为 1-${MAX_LIMIT} 的整数`, 400);
  const adjustRaw = args.adjust === undefined || args.adjust === null || args.adjust === "" ? "raw" : String(args.adjust).toLowerCase();
  if (!["raw", "none", "hfq", "qfq"].includes(adjustRaw)) throw new QuantQueryError("INVALID_ADJUST", "adjust 只支持 raw/hfq/qfq", 400);
  if (["hfq", "qfq"].includes(adjustRaw) && args.dataset !== "bars_daily_raw") throw new QuantQueryError("INVALID_ADJUST", "adjust 只适用于 bars_daily_raw", 400);
  const adjust = ["none"].includes(adjustRaw) ? "raw" : adjustRaw;
  const dateField = spec.dateColumn;
  let dateFrom = null, dateTo = null;
  if (args.date_from !== undefined && args.date_from !== null && args.date_from !== "") {
    if (!dateField) throw new QuantQueryError("NO_DATE_COLUMN", `${args.dataset} 没有日期列`, 400);
    dateFrom = dateValue("date_from", args.date_from);
  }
  if (args.date_to !== undefined && args.date_to !== null && args.date_to !== "") {
    if (!dateField) throw new QuantQueryError("NO_DATE_COLUMN", `${args.dataset} 没有日期列`, 400);
    dateTo = dateValue("date_to", args.date_to);
  }
  if (dateFrom && dateTo && dateFrom > dateTo) throw new QuantQueryError("INVALID_DATE_RANGE", "date_from 不能晚于 date_to", 400);
  const codes = normalizeCodes(args.codes ?? args.code);
  if (codes.length && !spec.columns.some((c) => c[0] === "code")) throw new QuantQueryError("NO_CODE_COLUMN", `${args.dataset} 没有 code 列（请用 where）`, 400);
  const base = {
    dataset: args.dataset, fields, filters, order, limit, adjust, date_from: dateFrom, date_to: dateTo, codes,
  };
  const qhash = hash({ snapshot_id: snapshotId, ...base });
  let offset = 0;
  let lease_id = null;
  if (args.cursor !== undefined && args.cursor !== null && args.cursor !== "") {
    const c = decodeCursor(args.cursor);
    if (c.snapshot_id !== snapshotId) throw new QuantQueryError("SNAPSHOT_EXPIRED", "cursor 属于另一个快照；请从第一页重新查询", 410);
    if (c.query_hash !== qhash) throw new QuantQueryError("CURSOR_MISMATCH", "cursor 与本次查询条件不一致", 400);
    offset = c.offset;
    lease_id = c.lease_id || null;
  }
  const params = [];
  const conditions = [];
  const col = (field, alias = "_q") => `${alias}.${quoteIdent(field)}`;
  if (dateField) {
    if (dateFrom) { conditions.push(`${col(dateField)} >= CAST(? AS DATE)`); params.push(dateFrom); }
    if (dateTo) { conditions.push(`${col(dateField)} <= CAST(? AS DATE)`); params.push(dateTo); }
  }
  if (codes.length) {
    conditions.push(`${col("code")} IN (${codes.map(() => "?").join(", ")})`);
    params.push(...codes);
  }
  if (args.dataset === "bars_daily_raw" && adjust === "raw") { conditions.push(`${col("adjust")} = 'none'`); }
  for (const f of filters) {
    if (f.op === "is_null" || f.op === "is_not_null") { conditions.push(`${col(f.field)} ${f.op === "is_null" ? "IS NULL" : "IS NOT NULL"}`); continue; }
    if (f.op === "in" || f.op === "not in") {
      conditions.push(`${col(f.field)} ${f.op === "in" ? "IN" : "NOT IN"} (${f.value.map(() => "?").join(", ")})`);
      params.push(...f.value.map((v) => v));
      continue;
    }
    const type = columnType(spec, f.field);
    conditions.push(`${col(f.field)} ${f.op} ${type === "DATE" ? "CAST(? AS DATE)" : "?"}`);
    params.push(f.value);
  }
  const baseWhere = conditions.length ? conditions.join(" AND ") : "TRUE";
  let sql;
  if (args.dataset === "bars_daily_raw" && adjust !== "raw") {
    const inner = adjustedBarsSql(adjust, "_q");
    sql = `WITH _q AS (${inner}) SELECT ${fields.map((f) => col(f)).join(", ")} FROM _q WHERE ${baseWhere} ORDER BY ${order.map((o) => `${col(o.field)} ${o.direction.toUpperCase()}`).join(", ")} LIMIT ${limit + 1} OFFSET ${offset}`;
  } else {
    sql = `SELECT ${fields.map((f) => col(f)).join(", ")} FROM ${quoteIdent(args.dataset)} AS _q WHERE ${baseWhere} ORDER BY ${order.map((o) => `${col(o.field)} ${o.direction.toUpperCase()}`).join(", ")} LIMIT ${limit + 1} OFFSET ${offset}`;
  }
  return { spec, fields, params, sql, limit, offset, qhash, adjust, dateFrom, dateTo, codes, lease_id };
}

function normalizeTypedRows(result, spec, fields) {
  const wanted = new Set(fields);
  const columns = result.columns.filter((c) => wanted.has(c));
  const rows = result.rows.map((row) => {
    const out = {};
    for (const c of columns) {
      const type = columnType(spec, c);
      const v = row[c];
      if (v === null || v === undefined) out[c] = null;
      else if (type === "DATE") out[c] = String(v).slice(0, 10);
      else out[c] = v;
    }
    return out;
  });
  return { columns, rows };
}

async function runTypedQuery(args = {}, context = {}) {
  const startedAt = startTimer();
  let snapshotId = args.snapshot_id || null;
  try {
    const service = getQuantQueryService(context);
    // A cursor already pins its snapshot. Resolve that pin before consulting
    // the moving current pointer so ordinary page requests do not need to
    // repeat snapshot_id and cannot be misrouted after a newer build.
    if (!snapshotId && args.cursor) snapshotId = decodeCursor(args.cursor).snapshot_id;
    if (!snapshotId) snapshotId = service._info(null).snapshot_id;
    const built = buildQuery(args, snapshotId);
    const requestLease = built.lease_id ? service.renewCursorLease(snapshotId, built.lease_id) : null;
    const { info, result } = await service.runSql(snapshotId, built.sql, built.params, { timeoutMs: args.timeout_ms });
    const normalized = normalizeTypedRows(result, built.spec, built.fields);
    const hasMore = normalized.rows.length > built.limit;
    const rows = hasMore ? normalized.rows.slice(0, built.limit) : normalized.rows;
    const nextOffset = built.offset + rows.length;
    const pool = service._pool(info);
    let lease = null;
    if (hasMore) {
      if (requestLease) lease = { token: built.lease_id, expiresAt: requestLease.expiresAt };
      else lease = pool.issueLease();
    } else if (built.lease_id) pool.releaseLease(built.lease_id);
    const nextCursor = hasMore ? encodeCursor({ v: 2, offset: nextOffset, snapshot_id: info.snapshot_id, query_hash: built.qhash, lease_id: lease.token, lease_expires_at: lease.expiresAt }) : null;
    const units = Object.fromEntries(built.fields.map((f) => [f, (FIELD_UNITS[args.dataset] && FIELD_UNITS[args.dataset][f]) || null]));
    const meta = {
      columns: normalized.columns.map((name) => ({ name, type: columnType(built.spec, name), unit: units[name] })),
      units, returned: rows.length, limit: built.limit, offset: built.offset, truncated: hasMore, next_cursor: nextCursor,
      snapshot_built_at: info.built_at || null,
    };
    if (built.adjust !== "raw") {
      meta.adjust = built.adjust; meta.adjustment = "derived_from_pinned_hfq_factor_snapshot";
      meta.adjust_note = "复权价格由同快照 adj_factors 计算；缺少匹配因子的行不会返回，不静默回退为原始价。qfq 锚定该快照每只证券最后一个可用因子。";
    }
    return successEnvelope({
      endpoint: "quant.query", tier: "local", source: "data-lake", data: rows, startedAt,
      evidence: {
        snapshot_id: info.snapshot_id, as_of: built.dateTo || built.dateFrom || null,
        parameters: { dataset: args.dataset, fields: built.fields, filters: built.filters, order: built.order, limit: built.limit, adjust: built.adjust, codes_count: built.codes.length },
        query_hash: built.qhash, data_status: "open-licensed", formula_versions: { query: QUERY_VERSION, ...(built.adjust !== "raw" ? { adjustment: `hfq-ratio/${built.adjust}@1` } : {}) },
        dataset_versions: { [args.dataset]: { snapshot_id: info.snapshot_id, built_at: info.built_at || null } },
      },
      meta,
    });
  } catch (err) {
    return errorEnvelope({
      endpoint: "quant.query", tier: "local", source: "data-lake",
      error: { code: err.code || "QUANT_QUERY_ERROR", message: err.message || String(err) },
      startedAt, evidence: { snapshot_id: snapshotId, parameters: { dataset: args.dataset || null }, data_status: "open-licensed" },
      meta: err instanceof QuantQueryError ? { status: err.status } : {},
    });
  }
}

async function batchTypedQueries(args = {}, context = {}) {
  const startedAt = startTimer();
  try {
    const queries = args.queries;
    if (!Array.isArray(queries) || !queries.length || queries.length > 20) throw new QuantQueryError("INVALID_BATCH", "queries 需包含 1-20 个查询", 400);
    const results = new Array(queries.length);
    let cursor = 0;
    const conc = Number.isInteger(args.concurrency) ? Math.max(1, Math.min(8, args.concurrency)) : 4;
    const workers = Array.from({ length: Math.min(conc, queries.length) }, async () => {
      for (;;) {
        const i = cursor++;
        if (i >= queries.length) return;
        results[i] = await runTypedQuery(queries[i] || {}, context);
      }
    });
    await Promise.all(workers);
    return successEnvelope({
      endpoint: "quant.batch_query", tier: "local", source: "data-lake", data: results, startedAt,
      evidence: { parameters: { queries: queries.length, concurrency: conc, requested_snapshot: args.snapshot_id || null }, data_status: "open-licensed", formula_versions: { batch: "quant-batch-query@1" } },
      meta: { total: results.length, succeeded: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok).length },
    });
  } catch (err) {
    return errorEnvelope({ endpoint: "quant.batch_query", tier: "local", source: "data-lake", error: { code: err.code || "QUANT_BATCH_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: { queries: Array.isArray(args.queries) ? args.queries.length : 0 } } });
  }
}

async function lakeStatus(args = {}, context = {}) {
  const startedAt = startTimer();
  try {
    const service = getQuantQueryService(context);
    const manifest = loadManifest(service.lakeDir);
    const requested = args.snapshot_id || null;
    const info = requested ? currentQuantInfo(service.lakeDir, requested) : currentQuantInfo(service.lakeDir);
    if (requested && !info) throw new QuantQueryError("SNAPSHOT_NOT_BUILT", `快照 ${requested} 没有可读的 DuckDB 构建物`, 410);
    const cacheKey = `${info ? info.snapshot_id : manifest.snapshot_id}|${args.details === true}`;
    if (!args.no_cache && service.statusCache.has(cacheKey)) return service.statusCache.get(cacheKey);
    const currentBuilt = currentQuantInfo(service.lakeDir);
    const datasets = [];
    for (const [name, ds] of Object.entries(manifest.datasets || {})) {
      if (!DATASETS[name] || !ds.rows) continue;
      const spec = DATASETS[name];
      const entry = {
        dataset: name, rows: ds.rows, date_column: spec.dateColumn || null, key_columns: spec.keyColumns,
        manifest_rows: ds.rows, built_rows: info && info.datasets && info.datasets[name] ? info.datasets[name].rows : null,
        storage_mode: Array.isArray(ds.parts) ? "parts" : "version", parts: Array.isArray(ds.parts) ? ds.parts.length : 0,
        coverage_entries: Array.isArray(ds.coverage) ? ds.coverage.length : 0,
        columns: spec.columns.map(([n, type]) => ({ name: n, type, unit: (FIELD_UNITS[name] && FIELD_UNITS[name][n]) || null })),
      };
      if (requested && entry.built_rows !== null) entry.rows = entry.built_rows;
      if (info && args.details === true && info.datasets && info.datasets[name]) {
        const bounds = await service.runSql(info.snapshot_id, spec.dateColumn
          ? `SELECT COUNT(*) AS rows, MIN(${quoteIdent(spec.dateColumn)}) AS min_date, MAX(${quoteIdent(spec.dateColumn)}) AS max_date FROM ${quoteIdent(name)}`
          : `SELECT COUNT(*) AS rows FROM ${quoteIdent(name)}`, []);
        const r = bounds.result.rows[0] || {};
        entry.rows = Number(r.rows);
        if (spec.dateColumn) { entry.min_date = r.min_date ? String(r.min_date).slice(0, 10) : null; entry.max_date = r.max_date ? String(r.max_date).slice(0, 10) : null; }
      }
      datasets.push(entry);
    }
    const env = successEnvelope({
      endpoint: "quant.status", tier: "local", source: "data-lake", startedAt,
      data: {
        snapshot_id: info ? info.snapshot_id : manifest.snapshot_id,
        manifest_snapshot_id: manifest.snapshot_id, read_model_snapshot_id: currentBuilt ? currentBuilt.snapshot_id : null,
        built: Boolean(info), requested_snapshot: requested || null,
        lake_updated_at: manifest.updated_at || null,
        coverage_note: "rows 是已发布行数；coverage_entries 是来源检查过的区间摘要。空结果需结合 request coverage 判断，不能仅由 rows=0 推断。",
        datasets,
      },
      evidence: { snapshot_id: info ? info.snapshot_id : manifest.snapshot_id, parameters: { details: args.details === true }, data_status: "open-licensed", formula_versions: { status: SERVICE_VERSION } },
      meta: { read_only: true, connection_pools: service.stats().pools.length },
    });
    service.statusCache.set(cacheKey, env);
    if (service.statusCache.size > 32) service.statusCache.delete(service.statusCache.keys().next().value);
    return env;
  } catch (err) {
    return errorEnvelope({ endpoint: "quant.status", tier: "local", source: "data-lake", error: { code: err.code || "QUANT_STATUS_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: { snapshot_id: args.snapshot_id || null } } });
  }
}

module.exports = {
  SERVICE_VERSION, QUERY_VERSION, QuantQueryError, SnapshotConnectionPool, QuantQueryService, getQuantQueryService, resetQuantQueryService,
  runTypedQuery, batchTypedQueries, lakeStatus, buildQuery, normalizeTypedRows, encodeCursor, decodeCursor, FIELD_UNITS, DEFAULT_POOL_SIZE, DEFAULT_CURSOR_LEASE_MS,
};
