"use strict";

/**
 * 主归档 DuckDB 只读直接查询。
 *
 * DuckDB-only 归档（data/archive.duckdb）不再需要先构建 50MB 的派生读模型，也不能为
 * 一次查询逐 capability 启动 worker 把全量记录读入内存。本模块在短生命周期 READ_ONLY
 * 实例上执行参数化 SQL，语义与 data_access.queryArchive 对齐。
 *
 * 重要：DuckDB 单文件在 Windows 上不允许“其他进程只读打开”与“写入进程”同时持锁。
 * 因此这里不缓存打开的 DuckDB 实例，只在单次查询期间持有并在 finally 中立即关闭；
 * 仅缓存由文件 stat 指纹（mtimeNs:size:ino）校验的内存结果，不占用文件句柄。
 */

const fs = require("fs");
const path = require("path");
const { CAPABILITY_IDS, RECORD_SCHEMA_VERSION } = require("./catalog");

const DEFAULT_CONCURRENCY = 4;
const DEFAULT_QUEUE_LIMIT = 64;
const RESULT_CACHE_MAX = 128;
let duckModule;

function loadDuckDb() {
  if (duckModule !== undefined) return duckModule;
  try {
    // eslint-disable-next-line global-require
    duckModule = require("@duckdb/node-api");
  } catch (err) {
    duckModule = null;
  }
  return duckModule;
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

// queryArchive 的行序是 CAPABILITY_IDS 顺序 + 各能力内 id 升序；同一 archived_at 时
// latest 去重与排序以该序为最后决胜键，所以 SQL 必须显式复刻。
const CAP_RANK_SQL = `CASE capability ${CAPABILITY_IDS.map((cap, i) => `WHEN ${sqlString(cap)} THEN ${i}`).join(" ")} ELSE ${CAPABILITY_IDS.length} END`;

function statStamp(dbPath) {
  const st = fs.statSync(dbPath, { bigint: true });
  return `duckdb:${st.mtimeNs}:${st.size}:${st.ino}`;
}

const limiterByPath = new Map(); // dbPath -> {active, waiters}
const cacheByPath = new Map(); // dbPath -> {stamp, metaPromise, facets: Map, results: Map}
const queryMetrics = { sql_queries: 0, sql_query_ms: 0, sql_cache_hits: 0, sql_readonly_opens: 0 };

function maxConcurrency() {
  const n = Number(process.env.ACADEMIC_DUCKDB_POOL_SIZE);
  return Number.isInteger(n) && n > 0 ? Math.min(n, 16) : DEFAULT_CONCURRENCY;
}

function acquireSlot(dbPath) {
  let state = limiterByPath.get(dbPath);
  if (!state) { state = { active: 0, waiters: [] }; limiterByPath.set(dbPath, state); }
  if (state.active < maxConcurrency()) {
    state.active += 1;
    return Promise.resolve();
  }
  if (state.waiters.length >= DEFAULT_QUEUE_LIMIT) return Promise.reject(new Error("DuckDB 归档只读查询等待队列已满"));
  return new Promise((resolve) => state.waiters.push(resolve));
}

function releaseSlot(dbPath) {
  const state = limiterByPath.get(dbPath);
  if (!state) return;
  const waiter = state.waiters.shift();
  if (waiter) { waiter(); return; }
  state.active -= 1;
  if (state.active <= 0) limiterByPath.delete(dbPath);
}

/** 获取一个占用并发 slot 的短生命周期只读连接 lease；调用方必须在完成后 close()。 */
async function openReadOnlyLease(dbPath) {
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 引擎不可用（缺少 @duckdb/node-api）");
  await acquireSlot(dbPath);
  let instance = null;
  let conn = null;
  let closed = false;
  try {
    instance = await duck.DuckDBInstance.create(dbPath, { access_mode: "READ_ONLY" });
    queryMetrics.sql_readonly_opens += 1;
    conn = await instance.connect();
  } catch (err) {
    try { if (conn) conn.closeSync(); } catch (err) { /* ignore */ }
    try { if (instance) instance.closeSync(); } catch (err) { /* ignore */ }
    releaseSlot(dbPath);
    throw err;
  }
  return {
    dbPath,
    instance,
    conn,
    run: (sql, params) => conn.runAndReadAll(sql, params || []),
    close() {
      if (closed) return;
      closed = true;
      try { conn.closeSync(); } catch (err) { /* ignore */ }
      try { instance.closeSync(); } catch (err) { /* ignore */ }
      releaseSlot(dbPath);
    },
  };
}

/** 以短生命周期只读实例执行一项查询；退出前关闭连接与实例，避免阻塞后续归档写入。 */
async function withReadOnlyConnection(dbPath, fn) {
  const lease = await openReadOnlyLease(dbPath);
  try {
    return await fn(lease.run);
  } finally {
    lease.close();
  }
}

function getCache(dbPath, stamp) {
  const current = cacheByPath.get(dbPath);
  if (current && current.stamp === stamp) return current;
  const next = { stamp, metaPromise: null, facets: new Map(), results: new Map() };
  cacheByPath.set(dbPath, next);
  return next;
}

function clearArchiveQueryCaches() {
  cacheByPath.clear();
  limiterByPath.clear();
}

// 兼容旧名称：本模块已不持有常驻连接池，只清理 stamp 校验的内存缓存与限流状态。
const closeArchiveQueryPools = clearArchiveQueryCaches;

function getArchiveQueryMetrics() {
  return { ...queryMetrics, sql_cache_entries: cacheByPath.size, sql_readers_active: Array.from(limiterByPath.values()).reduce((n, s) => n + s.active, 0) };
}

function resetArchiveQueryMetrics() {
  queryMetrics.sql_queries = 0; queryMetrics.sql_query_ms = 0;
  queryMetrics.sql_cache_hits = 0; queryMetrics.sql_readonly_opens = 0;
}

function numberValue(v) { return Number(v); }

function parseJsonColumn(v, fallback) {
  if (v === null || v === undefined) return fallback;
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch (err) { return fallback; }
}

function toRecord(row) {
  return {
    schema_version: RECORD_SCHEMA_VERSION,
    capability: String(row.capability),
    key: String(row.key),
    source: String(row.source),
    authorization: String(row.authz),
    authorization_ref: row.authorization_ref == null ? null : String(row.authorization_ref),
    data_status: String(row.data_status),
    archived_at: String(row.archived_at),
    batch_id: String(row.batch_id),
    params: parseJsonColumn(row.params, {}),
    value: parseJsonColumn(row.value, null),
  };
}

function buildArchiveMeta(rows) {
  let updatedAt = null;
  let total = 0;
  const capabilities = {};
  for (const row of rows) {
    const capability = String(row.capability);
    const count = numberValue(row.total_records);
    const last = row.last_archived_at == null ? null : String(row.last_archived_at);
    total += count;
    if (last && (updatedAt === null || last > updatedAt)) updatedAt = last;
    capabilities[capability] = {
      total_records: count,
      last_archived_at: last,
      files: { duckdb: { file: "archive.duckdb", records: count } },
    };
  }
  return { updatedAt, total, capabilities };
}

function facetQuery(scopeWhere) {
  return `WITH scoped AS (SELECT source, data_status, authz FROM records ${scopeWhere})
          SELECT 'source' AS kind, COALESCE(NULLIF(CAST(source AS VARCHAR), ''), 'unknown') AS name, COUNT(*) AS cnt
            FROM scoped
            GROUP BY 1, 2
          UNION ALL
          SELECT 'data_status', COALESCE(NULLIF(CAST(data_status AS VARCHAR), ''), 'unknown'), COUNT(*)
            FROM scoped
            GROUP BY 1, 2
          UNION ALL
          SELECT 'authorization', COALESCE(NULLIF(CAST(authz AS VARCHAR), ''), 'unknown'), COUNT(*)
            FROM scoped
            GROUP BY 1, 2`;
}

function archiveMetaForCache(cache, run) {
  if (!cache.metaPromise) {
    cache.metaPromise = run(
      "SELECT capability, COUNT(*) AS total_records, MAX(archived_at) AS last_archived_at FROM records GROUP BY capability ORDER BY capability",
      []
    ).then((res) => buildArchiveMeta(res.getRowObjects())).catch((err) => {
      cache.metaPromise = null;
      throw err;
    });
  }
  return cache.metaPromise;
}

function facetsForCache(cache, run, capability) {
  const scopeKey = capability || "__all__";
  if (!cache.facets.has(scopeKey)) {
    const promise = (async () => {
      const scopeWhere = capability ? "WHERE capability = ?" : "";
      const scopeParams = capability ? [capability] : [];
      const facetRes = await run(facetQuery(scopeWhere), scopeParams);
      const facets = { sources: {}, data_statuses: {}, authorizations: {} };
      const kindToBucket = { source: "sources", data_status: "data_statuses", authorization: "authorizations" };
      for (const row of facetRes.getRowObjects()) {
        const bucket = kindToBucket[String(row.kind)] || String(row.kind);
        if (!facets[bucket]) facets[bucket] = {};
        facets[bucket][String(row.name)] = numberValue(row.cnt);
      }
      return facets;
    })().catch((err) => { cache.facets.delete(scopeKey); throw err; });
    cache.facets.set(scopeKey, promise);
  }
  return cache.facets.get(scopeKey);
}

/** 构造与 queryArchive 对齐的过滤 / latest 去重 CTE；查询与导出流共用。 */
function buildSelection(parsed) {
  const where = [];
  const params = [];
  if (parsed.capability) { where.push("capability = ?"); params.push(parsed.capability); }
  if (parsed.source) { where.push("source = ?"); params.push(parsed.source); }
  if (parsed.dataStatus) { where.push("data_status = ?"); params.push(parsed.dataStatus); }
  if (parsed.authorization) { where.push("authz = ?"); params.push(parsed.authorization); }
  if (parsed.keyword) {
    // 与 queryArchive 的 search haystack 一致：capability/key/source/batch_id/authorization/
    // data_status/JSON.stringify(value)，空格连接后小写；JSON 列 CAST 为紧凑 JSON 文本。
    where.push(`contains(lower(concat_ws(' ', capability, "key", source, batch_id, authz, data_status, COALESCE(CAST(value AS VARCHAR), 'null'))), ?)`);
    params.push(parsed.keyword);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const filteredSelect = `SELECT id, capability, "key", source, authz, authorization_ref, data_status, archived_at, batch_id, params, value,
    ${CAP_RANK_SQL} AS cap_rank FROM records ${whereSql}`;
  const cte = parsed.latest
    ? `WITH filtered AS (${filteredSelect}), ranked AS (
         SELECT *, ROW_NUMBER() OVER (
           PARTITION BY COALESCE(source, '') || '|' || COALESCE("key", '')
           ORDER BY archived_at DESC, cap_rank DESC, id DESC
         ) AS rn FROM filtered
       )`
    : `WITH filtered AS (${filteredSelect})`;
  const base = parsed.latest ? "ranked" : "filtered";
  const dedupeWhere = parsed.latest ? "WHERE rn = 1" : "";
  return { cte, base, dedupeWhere, params };
}

/**
 * 直接查询主归档，返回与 queryArchive 相同的响应主体。
 * @param {string} dataDir
 * @param {object} parsed 已经过 parseArchiveQuery 规范化
 * @param {{apiVersion?:string, disclaimer?:string}} context
 */
async function queryArchiveDuckDB(dataDir, parsed, context) {
  const started = process.hrtime.bigint();
  const dir = path.resolve(dataDir);
  const dbPath = path.join(dir, "archive.duckdb");
  const stamp = statStamp(dbPath);
  const cache = getCache(dbPath, stamp);
  const ctx = context || {};
  const cacheKey = JSON.stringify([
    parsed.capability, parsed.source, parsed.dataStatus, parsed.authorization,
    parsed.keyword, parsed.latest, parsed.order, parsed.limit, parsed.offset,
  ]);
  const cached = cache.results.get(cacheKey);
  if (cached) {
    cache.results.delete(cacheKey);
    cache.results.set(cacheKey, cached);
    queryMetrics.sql_cache_hits += 1;
    return { ...cached, meta: { ...cached.meta, generated_at: new Date().toISOString() } };
  }

  return withReadOnlyConnection(dbPath, async (run) => {
    const archiveStats = await archiveMetaForCache(cache, run);

    const { cte, base, dedupeWhere, params } = buildSelection(parsed);

    const statRes = await run(
      `${cte} SELECT COUNT(*) AS n,
         COUNT(DISTINCT CASE WHEN data_status IS NOT NULL AND data_status <> '' THEN data_status END) AS nd,
         MIN(CASE WHEN data_status IS NOT NULL AND data_status <> '' THEN data_status END) AS mn
       FROM ${base} ${dedupeWhere}`,
      params
    );
    const stat = statRes.getRowObjects()[0];
    const total = numberValue(stat.n);
    const statusCount = numberValue(stat.nd);
    const responseStatus = total === 0 || statusCount === 0 ? "none" : (statusCount === 1 ? String(stat.mn) : "mixed");

    let items = [];
    if (total > 0 && parsed.offset < total) {
      const dirSql = parsed.order === "asc" ? "ASC" : "DESC";
      const pageSql = `${cte}
        SELECT * FROM ${base} ${dedupeWhere}
        ORDER BY archived_at ${dirSql}, cap_rank ${dirSql}, id ${dirSql}
        LIMIT ${Number(parsed.limit)} OFFSET ${Number(parsed.offset)}`;
      const pageRes = await run(pageSql, params);
      items = pageRes.getRowObjects().map(toRecord);
    }

    const facets = await facetsForCache(cache, run, parsed.capability);
    const capCount = parsed.capability
      ? (archiveStats.capabilities[parsed.capability] ? archiveStats.capabilities[parsed.capability].total_records : 0)
      : archiveStats.total;
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
    queryMetrics.sql_queries += 1;
    queryMetrics.sql_query_ms += elapsed;

    const result = {
      ok: true,
      api_version: ctx.apiVersion || "v1",
      capability: parsed.capability || null,
      filters: {
        source: parsed.source || null,
        data_status: parsed.dataStatus || null,
        authorization: parsed.authorization || null,
        q: parsed.keyword || null,
        latest: parsed.latest,
        order: parsed.order,
      },
      total,
      total_all: capCount,
      offset: parsed.offset,
      limit: parsed.limit,
      returned: items.length,
      items,
      facets,
      archive: {
        dir,
        exists: true,
        updated_at: archiveStats.updatedAt,
        capabilities: archiveStats.capabilities,
      },
      meta: {
        record_schema_version: RECORD_SCHEMA_VERSION,
        data_status: responseStatus,
        generated_at: new Date().toISOString(),
        disclaimer: ctx.disclaimer || "",
        read_model: {
          engine: "duckdb",
          version: 1,
          model: "archive.duckdb",
          storage: "primary-archive",
          query_mode: "direct-sql",
          fingerprint: stamp,
          rows: archiveStats.total,
          built_at: null,
          write_mode: "primary",
        },
      },
    };
    cache.results.set(cacheKey, result);
    while (cache.results.size > RESULT_CACHE_MAX) cache.results.delete(cache.results.keys().next().value);
    return result;
  });
}

/**
 * 主归档单流导出：在一个只读连接上先计算 total，再按导出顺序逐 chunk 读取 records。
 * 调用方必须消费 rows 或调用 close()；生成器 finally 与 close() 都是幂等的。
 * @param {string} dataDir
 * @param {object} parsed parseArchiveQuery 结果（limit/offset 被忽略）
 * @param {{maxRows?:number}} [options]
 */
async function openDuckDBArchiveStream(dataDir, parsed, options) {
  const dir = path.resolve(dataDir);
  const dbPath = path.join(dir, "archive.duckdb");
  const stamp = statStamp(dbPath);
  const opts = options || {};
  const maxRows = Number.isInteger(opts.maxRows) && opts.maxRows > 0 ? opts.maxRows : 200000;
  const lease = await openReadOnlyLease(dbPath);
  let streamResult = null;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    try { if (streamResult) streamResult.closeSync(); } catch (err) { /* ignore */ }
    streamResult = null;
    lease.close();
  }
  try {
    const { cte, base, dedupeWhere, params } = buildSelection(parsed);
    const countRes = await lease.run(`${cte} SELECT COUNT(*) AS n FROM ${base} ${dedupeWhere}`, params);
    const total = numberValue(countRes.getRowObjects()[0].n);
    const count = Math.min(total, maxRows);
    const truncated = total > maxRows;
    const model = {
      engine: "duckdb", version: 1, model: "archive.duckdb", storage: "primary-archive",
      query_mode: "direct-sql-stream", fingerprint: stamp, rows: total, built_at: null, write_mode: "primary",
    };
    if (count === 0) {
      close();
      const emptyRows = (async function* emptyStream() { /* closed above */ })();
      return { total, count, truncated, maxRows, rows: emptyRows, model, close };
    }
    const dirSql = parsed.order === "asc" ? "ASC" : "DESC";
    const sql = `${cte}
      SELECT capability, "key", source, authz, authorization_ref, data_status, archived_at, batch_id,
             CAST(params AS VARCHAR) AS params, CAST(value AS VARCHAR) AS value
      FROM ${base} ${dedupeWhere}
      ORDER BY archived_at ${dirSql}, cap_rank ${dirSql}, id ${dirSql}
      LIMIT ${Number(maxRows)}`;
    streamResult = await lease.conn.stream(sql, params);
    const rows = (async function* recordStream() {
      let emitted = 0;
      try {
        while (emitted < count) {
          const chunk = await streamResult.fetchChunk();
          if (!chunk) break;
          const data = chunk.getRows();
          if (!data || data.length === 0) break;
          for (const value of data) {
            if (emitted >= count) break;
            yield toRecord({
              capability: value[0], key: value[1], source: value[2], authz: value[3],
              authorization_ref: value[4], data_status: value[5], archived_at: value[6],
              batch_id: value[7], params: value[8], value: value[9],
            });
            emitted += 1;
          }
        }
      } finally {
        close();
      }
    })();
    return { total, count, truncated, maxRows, rows, model, close };
  } catch (err) {
    close();
    throw err;
  }
}

module.exports = {
  queryArchiveDuckDB,
  openDuckDBArchiveStream,
  clearArchiveQueryCaches,
  closeArchiveQueryPools,
  getArchiveQueryMetrics,
  resetArchiveQueryMetrics,
  loadDuckDb,
  CAP_RANK_SQL,
};
