"use strict";

/**
 * 数据访问核心（HTTP API / MCP / 后台共用）。
 *
 * 只读归档与只读 provider 调用；不包含任何写归档/聚合能力。
 * 返回结构统一带 disclaimer / data_status，遵循 synthetic / open-licensed 合规边界。
 */

const fs = require("fs");
const path = require("path");

const {
  RECORD_SCHEMA_VERSION, RECORD_SCHEMA_FIELDS, CAPABILITY_CATALOG,
  CAPABILITY_IDS, DEFAULT_PARAMS, getCapability,
} = require("./catalog");
const { LocalArchive } = require("./archive");
const { DuckDBArchive } = require("./duckdb_archive");
const { queryArchiveDuckDB, openDuckDBArchiveStream, closeArchiveQueryPools, getArchiveQueryMetrics, resetArchiveQueryMetrics } = require("./duckdb_archive_query");
const { SyntheticProvider } = require("./synthetic_provider");
const { ProviderService } = require("./service");
const { runCheck, logSummary } = require("./integrity");
const { inspectSources } = require("./source_registry");
const { startTimer, elapsedMs, provenanceEvidence, CONTRACT_VERSION } = require("./quant_envelope");

const ROOT = path.resolve(__dirname, "..");
const PACKAGE = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const API_VERSION = "v1";
const DISCLAIMER = "academic-research 数据：仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization/authorization_ref 为准。";
const ALLOWED_AUTHORIZATIONS = ["synthetic", "open-licensed"];

class DataAccessError extends Error {
  constructor(code, message, status, details) {
    super(message);
    this.name = "DataAccessError";
    this.code = code || "DATA_ACCESS_ERROR";
    this.status = status || 400;
    this.details = details || {};
  }
}

function nowIso() {
  return new Date().toISOString();
}

function readArchiveMeta(dataDir) {
  const dir = path.resolve(dataDir);
  const manifestPath = path.join(dir, "manifest.json");
  const base = {
    dir, exists: false, created_at: null, updated_at: null,
    version: null, record_schema: null, capabilities: {},
  };
  if (!fs.existsSync(manifestPath) && fs.existsSync(path.join(dir, "archive.duckdb"))) {
    const stats = new DuckDBArchive(dir, { readOnly: true }).stats();
    return { ...base, exists: true, storage: "duckdb", updated_at: stats.updated_at || null, version: 1, record_schema: RECORD_SCHEMA_VERSION, capabilities: stats.capabilities || {} };
  }
  if (!fs.existsSync(manifestPath)) return base;
  try {
    const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return {
      ...base,
      exists: true,
      created_at: m.created_at || null,
      updated_at: m.updated_at || null,
      version: m.version || null,
      record_schema: m.record_schema || null,
      capabilities: m.capabilities && typeof m.capabilities === "object" && !Array.isArray(m.capabilities)
        ? m.capabilities
        : {},
    };
  } catch (err) {
    return { ...base, exists: true, error: "manifest.json 解析失败" };
  }
}

function toInteger(value, defaultValue, min, max, name) {
  if (value === undefined || value === null || value === "") return defaultValue;
  let n;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^-?\d+$/.test(value.trim())) n = Number(value.trim());
  else throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 ${min}–${max} 的整数`, 400);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 ${min}–${max} 的整数`, 400);
  }
  return n;
}

function toBoolean(value, defaultValue, name) {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "true" || v === "1") return true;
    if (v === "false" || v === "0") return false;
  }
  throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 true 或 false`, 400);
}

function toText(value, name) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是字符串`, 400);
}

function normalizeProviderParams(raw) {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new DataAccessError("INVALID_PARAM", "params 必须是对象", 400);
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) || typeof v === "object") {
      throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是标量`, 400);
    }
    if (k === "limit" || k === "count") {
      if (typeof v !== "number" && typeof v !== "string") {
        throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是整数`, 400);
      }
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isInteger(n)) throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是整数`, 400);
      out[k] = n;
    } else if (typeof v === "boolean") {
      out[k] = v;
    } else {
      out[k] = String(v);
    }
  }
  return out;
}

function bump(map, key) {
  const k = String(key === undefined || key === null || key === "" ? "unknown" : key);
  map[k] = (map[k] || 0) + 1;
}

function dedupeLatest(rows) {
  const map = new Map();
  for (const item of rows) {
    const dedupeKey = `${item.rec.source}|${item.rec.key}`;
    const prev = map.get(dedupeKey);
    if (!prev) { map.set(dedupeKey, item); continue; }
    const a = String(item.rec.archived_at || "");
    const b = String(prev.rec.archived_at || "");
    if (a > b || (a === b && item.seq > prev.seq)) map.set(dedupeKey, item);
  }
  return Array.from(map.values());
}

/**
 * 归档只读视图缓存（数据 API / MCP / 后台共用）。主存储为 DuckDB，旧 JSONL 仅在迁移兼容目录使用。
 *
 * 以 manifest.json 的 stat 指纹（mtimeNs:size:ino）作为失效依据：任何一次 LocalArchive.append
 * 都会原子替换 manifest.json，指纹随之变化，下一次查询自动重建缓存。
 * 缓存仅保存解析后的记录数组，查询时仍按请求参数过滤/去重/排序，不改变查询语义。
 */
const ARCHIVE_VIEW_CACHE_MAX = 16;
const archiveViewCache = new Map();
// 进程内只读缓存观测计数（供 /api/v1/metrics；不改变查询语义）。
const archiveMetrics = {
  view_builds: 0, view_reuses: 0,
  capability_loads: 0, capability_load_ms: 0,
  query_cache_hits: 0, query_cache_misses: 0,
};

function getArchiveMetrics() {
  return {
    ...archiveMetrics,
    ...getArchiveQueryMetrics(),
    views_cached: archiveViewCache.size,
    view_cache_max: ARCHIVE_VIEW_CACHE_MAX,
  };
}

function resetArchiveMetrics() {
  archiveMetrics.view_builds = 0; archiveMetrics.view_reuses = 0;
  archiveMetrics.capability_loads = 0; archiveMetrics.capability_load_ms = 0;
  archiveMetrics.query_cache_hits = 0; archiveMetrics.query_cache_misses = 0;
  resetArchiveQueryMetrics();
}

function manifestFingerprint(dir) {
  const manifestPath = path.join(dir, "manifest.json");
  const duckPath = path.join(dir, "archive.duckdb");
  try {
    const st = fs.statSync(manifestPath, { bigint: true });
    return { exists: true, stamp: `${st.mtimeNs}:${st.size}:${st.ino}` };
  } catch (err) {
    try {
      const st = fs.statSync(duckPath, { bigint: true });
      return { exists: true, stamp: `duckdb:${st.mtimeNs}:${st.size}:${st.ino}`, duckdb: true };
    } catch (err2) { return { exists: false, stamp: "missing" }; }
  }
}

function getArchiveView(dataDir) {
  const dir = path.resolve(dataDir);
  const fp = manifestFingerprint(dir);
  const cached = archiveViewCache.get(dir);
  if (cached && cached.stamp === fp.stamp) {
    archiveMetrics.view_reuses += 1;
    return cached;
  }
  archiveMetrics.view_builds += 1;
  let view;
  if (fp.exists) {
    const archive = new LocalArchive(dir, { readOnly: true });
    const manifest = archive.manifest || (fp.duckdb ? archive.stats() : null) || { capabilities: {} };
    view = { stamp: fp.stamp, exists: true, archive, manifest, caps: new Map() };
  } else {
    view = {
      stamp: fp.stamp, exists: false, archive: null,
      manifest: { version: null, record_schema: null, created_at: null, updated_at: null, capabilities: {} },
      caps: new Map(),
    };
  }
  archiveViewCache.delete(dir);
  archiveViewCache.set(dir, view);
  while (archiveViewCache.size > ARCHIVE_VIEW_CACHE_MAX) {
    archiveViewCache.delete(archiveViewCache.keys().next().value);
  }
  return view;
}

function readCachedCapability(view, capability) {
  if (!view.archive) return [];
  if (view.caps.has(capability)) return view.caps.get(capability);
  // manifest / DuckDB stats 只列出真实存在的能力；不要让 130 个 catalog 能力中
  // 大量无记录的条目各启动一次 DuckDB worker。
  if (!view.manifest || !view.manifest.capabilities || !Object.prototype.hasOwnProperty.call(view.manifest.capabilities, capability)) {
    view.caps.set(capability, []);
    return [];
  }
  const started = process.hrtime.bigint();
  const rows = view.archive.read(capability);
  archiveMetrics.capability_loads += 1;
  archiveMetrics.capability_load_ms += Number(process.hrtime.bigint() - started) / 1e6;
  view.caps.set(capability, rows);
  return rows;
}

/** 清空进程内归档只读缓存（测试/运维用；正常运行时由 manifest 指纹自动失效）。 */
function clearArchiveCache() {
  archiveViewCache.clear();
  closeArchiveQueryPools();
}

/** 校验并规范化归档查询参数（queryArchive / queryArchiveAsync 共用，保持报错与默认值一致）。 */
function parseArchiveQuery(query) {
  const q = query || {};
  const capability = q.capability ? String(q.capability).trim() : "";
  if (capability && !CAPABILITY_IDS.includes(capability)) {
    throw new DataAccessError("INVALID_PARAM", `未知 capability：${capability}`, 400, { allowed: CAPABILITY_IDS });
  }
  const source = toText(q.source, "source");
  const dataStatus = toText(q.data_status, "data_status");
  const authorization = toText(q.authorization, "authorization");
  if (authorization && !ALLOWED_AUTHORIZATIONS.includes(authorization)) {
    throw new DataAccessError("INVALID_PARAM", `authorization 只支持：${ALLOWED_AUTHORIZATIONS.join(" / ")}`, 400);
  }
  const keyword = toText(q.q, "q").toLowerCase();
  const latest = toBoolean(q.latest, false, "latest");
  let order = q.order === undefined || q.order === null || q.order === "" ? "desc" : String(q.order).trim().toLowerCase();
  if (order !== "asc" && order !== "desc") {
    throw new DataAccessError("INVALID_PARAM", "order 只支持 asc / desc", 400);
  }
  const limit = toInteger(q.limit, 100, 1, 500, "limit");
  const offset = toInteger(q.offset, 0, 0, 1000000000, "offset");
  return { capability, source, dataStatus, authorization, keyword, latest, order, limit, offset };
}

/**
 * 查询本地归档（只读；JSONL + 进程内只读视图缓存；同步，不依赖 DuckDB）。
 * @param {string} dataDir
 * @param {{capability?: string, source?: string, data_status?: string, authorization?: string,
 *          q?: string, latest?: boolean, order?: string, limit?: number, offset?: number}} [query]
 */
function queryArchive(dataDir, query) {
  const parsed = parseArchiveQuery(query);
  const { capability, source, dataStatus, authorization, keyword, latest, order, limit, offset } = parsed;
  const view = getArchiveView(dataDir);
  const stats = {
    dir: path.resolve(dataDir),
    exists: view.exists,
    updated_at: view.manifest.updated_at || null,
    capabilities: view.manifest.capabilities || {},
  };
  // 分页共享筛选与排序结果，manifest 变化时连同视图失效。
  const key = JSON.stringify([capability, source, dataStatus, authorization, keyword, latest, order]);
  const queries = view.queries ||= new Map();
  let result = queries.get(key);
  if (result) {
    archiveMetrics.query_cache_hits += 1;
    queries.delete(key);
    queries.set(key, result);
  } else {
    archiveMetrics.query_cache_misses += 1;
    const manifestCaps = Object.keys(stats.capabilities || {});
    const capsToRead = capability ? [capability] : Array.from(new Set([...CAPABILITY_IDS, ...manifestCaps]));
    const all = [];
    for (const c of capsToRead) {
      for (const rec of readCachedCapability(view, c)) all.push({ rec, seq: all.length });
    }

    const facets = { sources: {}, data_statuses: {}, authorizations: {} };
    for (const { rec } of all) {
      bump(facets.sources, rec.source);
      bump(facets.data_statuses, rec.data_status);
      bump(facets.authorizations, rec.authorization);
    }

    let filtered = all.filter(({ rec }) => {
      if (source && rec.source !== source) return false;
      if (dataStatus && rec.data_status !== dataStatus) return false;
      if (authorization && rec.authorization !== authorization) return false;
      if (keyword) {
        const haystack = [
          rec.capability, rec.key, rec.source, rec.batch_id,
          rec.authorization, rec.data_status, JSON.stringify(rec.value || ""),
        ].join(" ").toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }
      return true;
    });
    if (latest) filtered = dedupeLatest(filtered);
    filtered.sort((a, b) => {
      const c = String(a.rec.archived_at || "").localeCompare(String(b.rec.archived_at || ""));
      if (c !== 0) return order === "asc" ? c : -c;
      return order === "asc" ? a.seq - b.seq : b.seq - a.seq;
    });
    // data_status 反映本次查询结果集（而非仅当前分页），避免 offset 超出范围时误报 none。
    const statuses = new Set(filtered.map((x) => x.rec.data_status).filter(Boolean));
    const responseStatus = filtered.length === 0 ? "none" : (statuses.size === 1 ? Array.from(statuses)[0] : "mixed");

    result = { filtered, facets, responseStatus, totalAll: all.length };
    if (key.length <= 1024 && filtered.length <= 50000) {
      view.cachedRows = (view.cachedRows || 0) + filtered.length;
      queries.set(key, result);
      while (queries.size > 64 || view.cachedRows > 100000) {
        const oldest = queries.keys().next().value;
        view.cachedRows -= queries.get(oldest).filtered.length;
        queries.delete(oldest);
      }
    }
  }
  const { filtered, facets, responseStatus, totalAll } = result;
  const items = filtered.slice(offset, offset + limit).map((x) => x.rec);
  return {
    ok: true,
    api_version: API_VERSION,
    capability: capability || null,
    filters: {
      source: source || null,
      data_status: dataStatus || null,
      authorization: authorization || null,
      q: keyword || null,
      latest,
      order,
    },
    total: filtered.length,
    total_all: totalAll,
    offset,
    limit,
    returned: items.length,
    items,
    facets: structuredClone(facets),
    archive: stats,
    meta: {
      record_schema_version: RECORD_SCHEMA_VERSION,
      data_status: responseStatus,
      generated_at: nowIso(),
      disclaimer: DISCLAIMER,
    },
  };
}

/**
 * 归档查询的异步入口：DuckDB-only 主归档直接走参数化 SQL；旧 JSONL 目录继续使用
 * 可选派生读模型，两者不可用时回退同步 queryArchive。读路径异常绝不外抛。
 */
async function queryArchiveAsync(dataDir, query) {
  const parsed = parseArchiveQuery(query);
  const resolvedDataDir = path.resolve(dataDir);
  if (fs.existsSync(path.join(resolvedDataDir, "archive.duckdb"))) {
    try {
      return await queryArchiveDuckDB(resolvedDataDir, parsed, {
        apiVersion: API_VERSION, disclaimer: DISCLAIMER,
      });
    } catch (err) {
      try { require("./read_model").recordReadModelError(err); } catch (e) { /* ignore */ }
    }
  }
  try {
    // 延迟加载：避免每次启动/测试都加载原生模块。
    const readModel = require("./read_model");
    if (!readModel.readModelEnabled()) return queryArchive(dataDir, query);
    const modelDir = process.env.ACADEMIC_READ_MODEL_DIR || undefined;
    const meta = readArchiveMeta(resolvedDataDir);
    const result = await readModel.queryReadModel(dataDir, parsed, {
      // 与 queryArchive 的 archive 字段保持完全一致（dir/exists/updated_at/capabilities）。
      meta: { dir: meta.dir, exists: meta.exists, updated_at: meta.updated_at || null, capabilities: meta.capabilities || {} },
      apiVersion: API_VERSION, disclaimer: DISCLAIMER, modelDir,
    });
    if (result) return result;
  } catch (err) {
    try { require("./read_model").recordReadModelError(err); } catch (e) { /* ignore */ }
  }
  return queryArchive(dataDir, query);
}

/** 读模型观测指标（供 /api/v1/metrics；任何加载失败都静默返回 null）。 */
function getReadModelMetrics() {
  try { return require("./read_model").getReadModelMetrics(); } catch (err) { return null; }
}

const EXPORT_COLUMNS = [
  "archived_at", "capability", "key", "source", "authorization", "authorization_ref",
  "data_status", "schema_version", "batch_id", "params", "value",
];

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const s = typeof value === "string" ? value : JSON.stringify(value);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * 导出归档查询结果为可下载文本（JSONL 或 CSV），用于「历史数据下载到本地」。
 * 复用 queryArchive 的过滤 / latest 去重 / 排序语义与只读视图缓存；分页 500 条循环取样。
 * 只返回文本，不写文件、不写归档；默认最多导出 200000 行（超出时 truncated=true）。
 * @param {string} dataDir
 * @param {object} query 与 queryArchive 相同（limit/offset 被忽略，由本函数分页）
 * @param {{format?: "jsonl"|"csv", maxRows?: number}} [options]
 */
function exportOptions(options) {
  const opts = options || {};
  const format = opts.format === undefined ? "jsonl" : opts.format;
  if (format !== "jsonl" && format !== "csv") {
    throw new DataAccessError("INVALID_PARAM", "format 只支持 jsonl / csv", 400);
  }
  const maxRows = Number.isInteger(opts.maxRows) && opts.maxRows > 0 ? opts.maxRows : 200000;
  return { format, maxRows };
}

function buildExportResult(format, rows, total, truncated) {
  let body;
  let contentType;
  if (format === "csv") {
    contentType = "text/csv; charset=utf-8";
    const lines = [EXPORT_COLUMNS.join(",")];
    for (const r of rows) lines.push(EXPORT_COLUMNS.map((c) => csvEscape(r[c])).join(","));
    body = lines.join("\n") + "\n";
  } else {
    contentType = "application/x-ndjson; charset=utf-8";
    body = rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "");
  }
  return { format, count: rows.length, total, truncated, body, contentType };
}

function exportArchive(dataDir, query, options) {
  const { format, maxRows } = exportOptions(options);
  const baseQuery = Object.assign({}, query || {});
  const rows = [];
  let total = 0;
  let offset = 0;
  let truncated = false;
  for (;;) {
    const page = queryArchive(dataDir, Object.assign({}, baseQuery, { limit: 500, offset }));
    if (offset === 0) total = page.total;
    if (!page.items.length) break;
    for (const item of page.items) {
      if (rows.length >= maxRows) { truncated = true; break; }
      rows.push(item);
    }
    offset += page.items.length;
    if (offset >= page.total) break;
    if (rows.length >= maxRows) { truncated = true; break; }
  }
  return buildExportResult(format, rows, total, truncated);
}

/** exportArchive 的异步版本：复用流式导出（DuckDB 单流可用时），输出格式与上限语义一致。 */
async function exportArchiveAsync(dataDir, query, options) {
  const { format } = exportOptions(options);
  const out = await createExportStream(dataDir, query, options);
  const chunks = [];
  for await (const chunk of out.chunks) chunks.push(chunk);
  return { format, count: out.count, total: out.total, truncated: out.truncated, body: chunks.join(""), contentType: out.contentType };
}

/** 将主归档单流记录按 500 条聚合为输出块；finally 必须关闭只读 lease。 */
function exportChunksFromStream(stream, format, maxRows) {
  return (async function* exportDirectStream() {
    let emitted = 0;
    let batch = [];
    const flush = () => {
      if (!batch.length) return "";
      const rows = batch;
      batch = [];
      if (format === "csv") return rows.map((r) => EXPORT_COLUMNS.map((c) => csvEscape(r[c])).join(",")).join("\n") + "\n";
      return rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    };
    if (format === "csv") yield EXPORT_COLUMNS.join(",") + "\n";
    try {
      for await (const item of stream.rows) {
        if (emitted >= maxRows) break;
        batch.push(item);
        emitted += 1;
        if (batch.length >= 500) yield flush();
      }
      const last = flush();
      if (last) yield last;
    } finally {
      await stream.close();
    }
  })();
}

/**
 * 导出流式化：DuckDB-only 主归档直接用 READ_ONLY 单流按 chunk 读取；旧 JSONL 目录仍走派生
 * 读模型流，不可用时回退每页 500 条异步分页。调用方逐块写出并等待背压，避免在内存里拼出
 * 整份导出字符串。格式与 exportArchive 完全一致；流计数为导出开始时快照。
 * @returns {Promise<{format:string, contentType:string, total:number, count:number, truncated:boolean, maxRows:number, chunks:AsyncGenerator<string>}>}
 */
async function createExportStream(dataDir, query, options) {
  const { format, maxRows } = exportOptions(options);
  const baseQuery = Object.assign({}, query || {});
  const contentType = format === "csv" ? "text/csv; charset=utf-8" : "application/x-ndjson; charset=utf-8";
  // 优先 DuckDB 单流；任何不可用/过期/异常都自动回退后续 JSONL 分页路径。
  try {
    const parsed = parseArchiveQuery(baseQuery);
    const resolvedDataDir = path.resolve(dataDir);
    if (fs.existsSync(path.join(resolvedDataDir, "archive.duckdb"))) {
      const stream = await openDuckDBArchiveStream(resolvedDataDir, parsed, { maxRows });
      const total = stream.total;
      const count = Math.min(total, maxRows);
      return {
        format, contentType, total, count, truncated: total > maxRows, maxRows,
        chunks: exportChunksFromStream(stream, format, maxRows),
        read_model: stream.model,
      };
    }
    const readModel = require("./read_model");
    if (readModel.readModelEnabled()) {
      const modelDir = process.env.ACADEMIC_READ_MODEL_DIR || undefined;
      const stream = await readModel.openReadModelStream(dataDir, parsed, { modelDir, maxRows });
      if (stream) {
        const total = stream.total;
        const count = Math.min(total, maxRows);
        const truncated = total > maxRows;
        async function* generateModel() {
          let emitted = 0;
          if (format === "csv") yield EXPORT_COLUMNS.join(",") + "\n";
          try {
            for await (const item of stream.rows) {
              if (emitted >= maxRows) break;
              if (format === "csv") yield EXPORT_COLUMNS.map((c) => csvEscape(item[c])).join(",") + "\n";
              else yield JSON.stringify(item) + "\n";
              emitted += 1;
            }
          } finally {
            await stream.close();
          }
        }
        return { format, contentType, total, count, truncated, maxRows, chunks: generateModel(), read_model: stream.model };
      }
    }
  } catch (err) {
    try { require("./read_model").recordReadModelError(err); } catch (e) { /* ignore */ }
  }
  const first = await queryArchiveAsync(dataDir, Object.assign({}, baseQuery, { limit: 500, offset: 0 }));
  const total = first.total;
  const count = Math.min(total, maxRows);
  const truncated = total > maxRows;
  async function* generate() {
    let emitted = 0;
    if (format === "csv") yield EXPORT_COLUMNS.join(",") + "\n";
    let page = first;
    let offset = 0;
    for (;;) {
      const items = page.items || [];
      if (!items.length) break;
      const chunkRows = [];
      for (const item of items) {
        if (emitted >= maxRows) break;
        chunkRows.push(item);
        emitted += 1;
      }
      if (chunkRows.length) {
        if (format === "csv") yield chunkRows.map((r) => EXPORT_COLUMNS.map((c) => csvEscape(r[c])).join(",")).join("\n") + "\n";
        else yield chunkRows.map((r) => JSON.stringify(r)).join("\n") + "\n";
      }
      offset += items.length;
      if (emitted >= maxRows || offset >= total) break;
      page = await queryArchiveAsync(dataDir, Object.assign({}, baseQuery, { limit: 500, offset }));
      if (!page.items || !page.items.length) break;
    }
  }
  return { format, contentType, total, count, truncated, maxRows, chunks: generate() };
}

// 保留原 domain，按查询主题合并历史目录中的同义分类。
const TOPICS = {
  market: ["市场行情", "行情", "技术面", "美股行情", "期货行情", "外汇行情"],
  boards: ["板块题材", "板块", "指数", "市场参考"],
  sentiment: ["市场关注", "市场情绪"],
  finance: ["基本面", "财务事件", "公司财务", "估值", "市场估值", "ESG"],
  flows: ["资金面", "资金动向", "机构动向", "机构持仓", "交易参考"],
  reports: ["资讯", "研报观点", "公告"],
  company: ["公司资料", "股本股东", "股东股本", "股东风险", "新股发行", "新股"],
  funds: ["基金", "ETF", "可转债"],
  macro: ["宏观"],
  reference: ["参考数据", "市场日历"],
  l2: ["L2 微观结构"],
};
function topicOf(c) {
  if (c.id.startsWith("lhb")) return "lhb";
  if (c.id === "sector") return "boards";
  return Object.keys(TOPICS).find(key => TOPICS[key].includes(c.domain));
}
const CATEGORIES = [...new Set(CAPABILITY_CATALOG.map(topicOf))];

function catalogPayload(dataDir, options = {}, gateway) {
  const { category, view = "full" } = options;
  if ((category != null && !CATEGORIES.includes(category)) || !["summary", "full"].includes(view)) {
    throw new DataAccessError("INVALID_PARAM", "目录分类或视图无效", 400, { categories: CATEGORIES });
  }
  const coverage = gateway?.coverage?.() || {};
  const selected = CAPABILITY_CATALOG.filter(c => !category || topicOf(c) === category);
  const meta = view === "summary" ? null : readArchiveMeta(dataDir);
  const provider = new SyntheticProvider();
  return {
    ok: true,
    api_version: API_VERSION,
    record_schema: { version: RECORD_SCHEMA_VERSION, fields: RECORD_SCHEMA_FIELDS },
    provider: {
      name: provider.name,
      authorization: provider.authorization,
      authorization_ref: provider.authorizationRef || null,
    },
    categories: CATEGORIES,
    capabilities: selected.map((c) => {
      const routes = coverage[c.id] || [];
      const realtime = { sources: routes, backup_count: Math.max(0, routes.length - 1) };
      const summary = { id: c.id, label: c.label, domain: c.domain, category: topicOf(c), realtime };
      if (view === "summary") return summary;
      const info = meta.capabilities[c.id];
      return {
        ...c,
        ...summary,
        archive: {
          total_records: info ? Number(info.total_records) || 0 : 0,
          files: info && info.files ? Object.keys(info.files).length : 0,
          last_archived_at: info && info.last_archived_at ? info.last_archived_at : null,
        },
        provider: provider.name,
        authorization: provider.authorization,
        data_status: "sample",
      };
    }),
    disclaimer: DISCLAIMER,
  };
}

async function fetchProviderData(capability, rawParams) {
  const startedAt = startTimer();
  const capId = typeof capability === "string" ? capability.trim() : "";
  const spec = getCapability(capId);
  if (!spec) {
    throw new DataAccessError("INVALID_PARAM", `未知 capability：${capId}`, 400, { allowed: CAPABILITY_IDS });
  }
  const params = normalizeProviderParams(rawParams);
  const provider = new SyntheticProvider();
  const service = new ProviderService({ provider });
  const res = await service.get(capId, params);
  if (!res.ok) {
    const code = res.error && res.error.code ? res.error.code : "PROVIDER_ERROR";
    const clientError = ["INVALID_PARAM", "PARAM_MISSING", "CAPABILITY_NOT_SUPPORTED"].includes(code);
    throw new DataAccessError(
      code,
      res.error && res.error.message ? res.error.message : "provider 调用失败",
      clientError ? 400 : 502,
      res.error && res.error.details
    );
  }
  return {
    ok: true,
    endpoint: `/v1/provider/${capId}`,
    tier: "local-synthetic",
    elapsed_ms: elapsedMs(startedAt),
    api_version: API_VERSION,
    capability: capId,
    params,
    provider: {
      name: provider.name,
      authorization: provider.authorization,
      authorization_ref: provider.authorizationRef || null,
    },
    source: res.source,
    data: res.data,
    evidence: provenanceEvidence({
      contract_version: CONTRACT_VERSION,
      parameters: params,
      data_status: res.meta && res.meta.data_status ? res.meta.data_status : "sample",
      as_of: params.as_of || params.date || null,
    }),
    meta: {
      ...res.meta,
      data_status: res.meta && res.meta.data_status ? res.meta.data_status : "unknown",
      disclaimer: (res.meta && res.meta.disclaimer) || DISCLAIMER,
    },
  };
}

async function statusPayload(dataDir, opts) {
  const options = opts || {};
  const check = await runCheck(dataDir, { projectRoot: options.projectRoot || ROOT });
  const meta = readArchiveMeta(dataDir);
  const s = check.archive.summary;
  return {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    project: { name: PACKAGE.name, version: PACKAGE.version },
    capabilities: { total: CAPABILITY_IDS.length, ids: CAPABILITY_IDS },
    archive: {
      dir: meta.dir,
      exists: meta.exists,
      error: meta.error || null,
      updated_at: meta.updated_at,
      created_at: meta.created_at,
      manifest_version: meta.version,
      manifest_record_schema: meta.record_schema,
      capabilities: Object.keys(meta.capabilities || {}).length,
      files: s.files,
      total_records: s.manifest_records,
      parsed_records: s.parsed_records,
      schema_v2_records: s.schema_v2_records,
      legacy_records: s.legacy_records,
      duplicate_snapshots: s.duplicate_snapshots,
      sources: s.sources,
      data_statuses: s.data_statuses,
      authorizations: s.authorizations,
    },
    quality: {
      ok: check.ok,
      checked_at: check.checked_at,
      provider_ok: check.provider.ok,
      error_count: check.archive.errors.length,
      warning_count: check.archive.warnings.length,
    },
    logs: {
      aggregation: logSummary(path.join(meta.dir, "aggregation_log.jsonl")),
      admin_audit: logSummary(path.join(meta.dir, "admin_audit.jsonl")),
    },
    disclaimer: DISCLAIMER,
  };
}

/**
 * 配置的数据源清单（只读；不访问网络、不加载 Provider 代码）。
 * 返回 source_registry 的摘要与脱敏后的数据源条目，供 HTTP API / MCP 客户端判断当前覆盖范围。
 */
function sourcesPayload(opts) {
  const options = opts || {};
  const root = path.resolve(options.projectRoot || ROOT);
  const info = inspectSources({ root });
  const sources = info.sources.map((source) => ({
    id: source.id,
    name: source.name,
    kind: source.kind,
    category: source.category,
    status: source.status,
    configured_enabled: source.configured_enabled,
    excluded: source.excluded,
    authorization: source.authorization,
    authorization_ref: source.authorization_ref,
    license_file_exists: source.license_file_exists,
    provider_module: source.provider_module,
    provider_class: source.provider_class,
    priority: source.priority,
    license_confirmed_at: source.license_confirmed_at,
    license_scope: source.license_scope,
    terms_url: source.terms_url,
    capabilities: source.capabilities,
    blockers: source.blockers,
    notes: source.notes,
  }));
  const payload = {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    config: {
      version: info.version,
      updated_at: info.updated_at,
    },
    summary: info.summary,
    sources,
    disclaimer: DISCLAIMER,
  };
  if (options.dataDir) {
    try {
      const bySource = {};
      let total = 0;
      for (const cap of sourceBreakdown(options.dataDir)) {
        for (const source of cap.sources || []) {
          bySource[source.source] = (bySource[source.source] || 0) + source.records;
          total += source.records;
        }
      }
      payload.archive = { total_records: total, sources: bySource };
    } catch (err) {
      payload.archive = { error: err && err.message ? err.message : String(err) };
    }
  }
  return payload;
}

/**
 * 机器可读数据字典（供研究脚本/客户端读取 docs/data-dictionary.json）。
 * 只读，不访问网络；字典由 tools/generate_data_docs.js 生成。
 */
function dataDictionaryPayload(opts) {
  const options = opts || {};
  const root = path.resolve(options.projectRoot || ROOT);
  const file = path.join(root, "docs", "data-dictionary.json");
  if (!fs.existsSync(file)) {
    throw new DataAccessError("DATA_DICTIONARY_NOT_FOUND", "数据字典 JSON 不存在", 404, { path: file });
  }
  let dictionary;
  try {
    dictionary = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new DataAccessError("DATA_DICTIONARY_INVALID", "数据字典 JSON 无法解析", 500, { path: file });
  }
  return {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    dictionary,
    disclaimer: DISCLAIMER,
  };
}

/**
 * 按能力 × 来源汇总归档记录（只读），供后台展示“聚合数据来源”。
 * records 为全部历史快照数；latest_records 为按 source+key 去重后的最新快照数。
 */
function sourceBreakdown(dataDir) {
  const view = getArchiveView(dataDir);
  const manifestCaps = view.manifest.capabilities || {};
  const ids = Array.from(new Set([...CAPABILITY_IDS, ...Object.keys(manifestCaps)]));
  return ids.map((cap) => {
    const spec = getCapability(cap);
    const records = readCachedCapability(view, cap);
    const bySource = new Map();
    for (const rec of records) {
      if (!rec || typeof rec !== "object") continue;
      const source = rec.source || "unknown";
      let item = bySource.get(source);
      if (!item) {
        item = {
          source, records: 0, keys: new Map(),
          authorizations: new Set(), authorizationRefs: new Set(), dataStatuses: new Set(),
          lastArchivedAt: null, schemaVersions: {},
        };
        bySource.set(source, item);
      }
      item.records += 1;
      const prev = item.keys.get(rec.key);
      if (prev === undefined || String(rec.archived_at || "") > prev) {
        item.keys.set(rec.key, String(rec.archived_at || ""));
      }
      if (rec.authorization) item.authorizations.add(rec.authorization);
      if (rec.authorization_ref) item.authorizationRefs.add(rec.authorization_ref);
      if (rec.data_status) item.dataStatuses.add(rec.data_status);
      if (rec.archived_at && (!item.lastArchivedAt || rec.archived_at > item.lastArchivedAt)) {
        item.lastArchivedAt = rec.archived_at;
      }
      const sv = rec.schema_version ? `v${rec.schema_version}` : "legacy";
      item.schemaVersions[sv] = (item.schemaVersions[sv] || 0) + 1;
    }
    return {
      capability: cap,
      label: spec ? spec.label : cap,
      exists: Boolean(manifestCaps[cap]),
      total_records: records.length,
      sources: Array.from(bySource.values()).map((item) => ({
        source: item.source,
        records: item.records,
        latest_records: item.keys.size,
        authorizations: Array.from(item.authorizations),
        authorization_refs: Array.from(item.authorizationRefs),
        data_statuses: Array.from(item.dataStatuses),
        last_archived_at: item.lastArchivedAt,
        schema_versions: item.schemaVersions,
      })).sort((a, b) => b.records - a.records || a.source.localeCompare(b.source)),
    };
  });
}

module.exports = {
  API_VERSION,
  DISCLAIMER,
  ALLOWED_AUTHORIZATIONS,
  DEFAULT_PARAMS,
  DataAccessError,
  readArchiveMeta,
  queryArchive,
  queryArchiveAsync,
  exportArchive,
  exportArchiveAsync,
  createExportStream,
  clearArchiveCache,
  getArchiveMetrics,
  resetArchiveMetrics,
  getReadModelMetrics,
  catalogPayload, CATEGORIES,
  fetchProviderData,
  statusPayload,
  sourcesPayload,
  dataDictionaryPayload,
  sourceBreakdown,
};
