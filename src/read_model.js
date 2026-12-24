"use strict";

/**
 * DuckDB 派生读模型（derived read model）。
 *
 * 定位：
 * - `data/`（append-only JSONL + manifest.json）是唯一事实来源；本模块只读归档并构建一个
 *   **可随时删除、可重建、可双跑对比**的 DuckDB 文件，用于加速归档查询（尤其是跨能力/过滤查询）。
 * - 模型文件位于 `.cache/readmodel/`（可用 ACADEMIC_READ_MODEL_DIR 覆盖）；不会写入 `data/`。
 * - 版本化文件 `readmodel-<hash>.duckdb` + 指针 `current.json`（含 manifest 指纹 `mtimeNs:size:ino`）。
 *   只有指纹与当前 manifest 一致时才走读模型；否则自动回退 JSONL 内存视图（查询语义永远正确）。
 * - 读取使用 `access_mode=READ_ONLY`，每个查询短连接；多 worker 各持只读实例。
 * - 语义与 `queryArchive` 对齐：过滤字段（capability/source/data_status/authorization/q）、
 *   latest 去重（同一 source+key 取 archived_at 最大、时间相同取全局顺序后者，即 cap_rank/ord 更大者）、
 *   排序（archived_at 文本 + 全局顺序）、分页、facets（按能力范围预计算，与过滤无关）、total/total_all、
 *   data_status 推导；响应额外带 `meta.read_model` 标识本次由 DuckDB 提供。
 *
 * 关闭方式：`ACADEMIC_READMODEL=off`（或 0/false）→ queryArchiveAsync 直接走 JSONL 视图。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { CAPABILITY_IDS } = require("./catalog");
const { LocalArchive } = require("./archive");

const ROOT = path.resolve(__dirname, "..");
const MODEL_VERSION = 2;
const FACET_KINDS = [
  ["sources", "source"],
  ["data_statuses", "data_status"],
  ["authorizations", "authorization"],
];

let duckModule; // undefined = not loaded yet; null = unavailable
function loadDuckDb() {
  if (process.env.ACADEMIC_READMODEL === "off" || process.env.ACADEMIC_READMODEL === "0" || process.env.ACADEMIC_READMODEL === "false") return null;
  if (duckModule !== undefined) return duckModule;
  try {
    // eslint-disable-next-line global-require
    duckModule = require("@duckdb/node-api");
  } catch (err) {
    duckModule = null;
  }
  return duckModule;
}

function readModelEnabled() {
  return loadDuckDb() !== null;
}

function defaultModelDir() {
  return process.env.ACADEMIC_READ_MODEL_DIR
    ? path.resolve(process.env.ACADEMIC_READ_MODEL_DIR)
    : path.join(ROOT, ".cache", "readmodel");
}

function manifestFingerprint(dataDir) {
  const manifestPath = path.join(path.resolve(dataDir), "manifest.json");
  try {
    const st = fs.statSync(manifestPath, { bigint: true });
    return { exists: true, stamp: `${st.mtimeNs}:${st.size}:${st.ino}` };
  } catch (err) {
    return { exists: false, stamp: "missing" };
  }
}

const metrics = { hits: 0, cache_hits: 0, misses: 0, stale: 0, errors: 0, last_error: null, last_query_ms: 0 };
const resultCache = new Map(); // 进程内结果缓存（LRU ≤128 条；键含模型指纹/构建时间，模型更新后不会命中旧结果）
function getReadModelMetrics() {
  return {
    enabled: readModelEnabled(),
    engine: "duckdb",
    ...metrics,
    last_error: metrics.last_error ? String(metrics.last_error).slice(0, 300) : null,
  };
}
function resetReadModelMetrics() {
  metrics.hits = 0; metrics.cache_hits = 0; metrics.misses = 0; metrics.stale = 0; metrics.errors = 0; metrics.last_error = null; metrics.last_query_ms = 0;
  resultCache.clear();
}
function recordReadModelError(err) {
  metrics.errors += 1;
  metrics.last_error = err && err.message ? err.message : String(err);
}

function readCurrentInfo(modelDir) {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(modelDir, "current.json"), "utf8"));
    if (!info || info.version !== MODEL_VERSION || typeof info.file !== "string" || !info.file) return null;
    if (info.file.includes("/") || info.file.includes("\\") || info.file.includes("..")) return null;
    const file = path.join(modelDir, info.file);
    if (!fs.existsSync(file)) return null;
    return { ...info, path: file };
  } catch (err) {
    return null;
  }
}

function currentModelInfo(modelDir) {
  const info = readCurrentInfo(modelDir || defaultModelDir());
  if (!info) return null;
  const { path: modelPath, ...rest } = info;
  return { ...rest, path: modelPath };
}

function toStringValue(v) {
  return typeof v === "string" ? v : null;
}

/**
 * 从 data/ 构建（或复用）DuckDB 派生读模型。返回模型信息。
 * @param {{dataDir?: string, modelDir?: string, force?: boolean, now?: () => number}} [options]
 */
async function buildReadModel(options) {
  const o = options || {};
  const dataDir = path.resolve(o.dataDir || path.join(ROOT, "data"));
  const modelDir = path.resolve(o.modelDir || defaultModelDir());
  const now = o.now || (() => new Date());
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 不可用（缺少 @duckdb/node-api 或被 ACADEMIC_READMODEL=off 关闭）");
  const fp = manifestFingerprint(dataDir);
  if (!fp.exists) throw new Error(`归档 manifest 不存在：${path.join(dataDir, "manifest.json")}`);
  const archive = new LocalArchive(dataDir, { readOnly: true });
  const manifestCaps = Object.keys(archive.manifest.capabilities || {});
  const capsToRead = Array.from(new Set([...CAPABILITY_IDS, ...manifestCaps]));
  const prior = readCurrentInfo(modelDir);
  if (!o.force && prior && prior.fingerprint === fp.stamp && prior.data_dir === dataDir) {
    return { ...currentModelInfo(modelDir), reused: true };
  }

  fs.mkdirSync(modelDir, { recursive: true });
  const hash = crypto.createHash("sha256").update(`${fp.stamp}|${dataDir}`).digest("hex").slice(0, 16);
  const fileName = `readmodel-${hash}-v${MODEL_VERSION}.duckdb`;
  const finalPath = path.join(modelDir, fileName);
  const tmpPath = path.join(modelDir, `.build-${process.pid}-${crypto.randomBytes(4).toString("hex")}.duckdb`);
  let instance = null;
  let conn = null;
  let recAppender = null;
  let droppedTemp = false;
  try {
    instance = await duck.DuckDBInstance.create(tmpPath);
    conn = await instance.connect();
    const ROW_COLUMNS = "capability VARCHAR, cap_rank INTEGER, ord INTEGER, rec_key VARCHAR, src VARCHAR, authz VARCHAR, dstatus VARCHAR, archived_at_text VARCHAR, search_text VARCHAR, record_json VARCHAR";
    await conn.run(`CREATE TABLE records (${ROW_COLUMNS})`);
    // latest_cap: 每个能力内按 source+key 取最新（archived_at 最大，其次全局顺序后者）；
    // latest_all: 跨全部能力按 source+key 取最新（与无 capability 过滤时 queryArchive 的 dedupeLatest 完全一致）。
    await conn.run(`CREATE TABLE latest_cap (${ROW_COLUMNS})`);
    await conn.run(`CREATE TABLE latest_all (${ROW_COLUMNS})`);
    await conn.run("CREATE TABLE cap_counts (capability VARCHAR, total BIGINT)");
    await conn.run("CREATE TABLE facets (cap_scope VARCHAR, kind VARCHAR, name VARCHAR, cnt INTEGER, seq INTEGER)");
    await conn.run("CREATE TABLE meta (k VARCHAR, v VARCHAR)");

    const winnerOrder = (a, b) => {
      if (a.archived !== b.archived) return a.archived > b.archived ? 1 : -1;
      return a.seq > b.seq ? 1 : (a.seq < b.seq ? -1 : 0);
    };
    const latestAll = new Map(); // `${src}|${key}` -> row
    const latestCapRows = [];
    const capCounts = [];
    let globalSeq = 0;
    const appendRow = (appender, row) => {
      appender.appendVarchar(row.capability);
      appender.appendInteger(row.cap_rank);
      appender.appendInteger(row.ord);
      for (const v of [row.rec_key, row.src, row.authz, row.dstatus]) {
        if (v === null || v === undefined) appender.appendNull(); else appender.appendVarchar(v);
      }
      appender.appendVarchar(row.archived_at_text);
      appender.appendVarchar(row.search_text);
      appender.appendVarchar(row.record_json);
      appender.endRow();
    };

    recAppender = await conn.createAppender("records");
    const facetRows = [];
    const allFacets = { sources: new Map(), data_statuses: new Map(), authorizations: new Map() };
    let rowsTotal = 0;
    let capsWithRecords = 0;
    for (let rank = 0; rank < capsToRead.length; rank++) {
      const cap = capsToRead[rank];
      const rows = archive.read(cap);
      if (!rows.length) continue;
      capsWithRecords += 1;
      const capFacets = { sources: new Map(), data_statuses: new Map(), authorizations: new Map() };
      const capLatest = new Map();
      let capRows = 0;
      for (let ord = 0; ord < rows.length; ord++) {
        const rec = rows[ord];
        if (!rec || typeof rec !== "object") continue;
        const bump = (kind, value) => {
          const k = String(value === undefined || value === null || value === "" ? "unknown" : value);
          capFacets[kind].set(k, (capFacets[kind].get(k) || 0) + 1);
          allFacets[kind].set(k, (allFacets[kind].get(k) || 0) + 1);
        };
        bump("sources", rec.source);
        bump("data_statuses", rec.data_status);
        bump("authorizations", rec.authorization);
        const searchText = [
          rec.capability, rec.key, rec.source, rec.batch_id,
          rec.authorization, rec.data_status, JSON.stringify(rec.value || ""),
        ].join(" ").toLowerCase();
        const archivedText = String(rec.archived_at || "");
        const row = {
          capability: cap, cap_rank: rank, ord, rec_key: toStringValue(rec.key), src: toStringValue(rec.source),
          authz: toStringValue(rec.authorization), dstatus: toStringValue(rec.data_status),
          archived_at_text: archivedText, search_text: searchText, record_json: JSON.stringify(rec),
          archived: archivedText, seq: globalSeq,
        };
        appendRow(recAppender, row);
        globalSeq += 1;
        rowsTotal += 1;
        capRows += 1;
        // 同一 source+key 的 latest 胜者：archived_at 更大，或相同 archived_at 时 seq（全局顺序）更大。
        const dedupe = `${rec.source}|${rec.key}`;
        const prevCap = capLatest.get(dedupe);
        if (!prevCap || winnerOrder(row, prevCap) > 0) capLatest.set(dedupe, row);
        const prevAll = latestAll.get(dedupe);
        if (!prevAll || winnerOrder(row, prevAll) > 0) latestAll.set(dedupe, row);
      }
      for (const row of capLatest.values()) latestCapRows.push(row);
      capCounts.push([cap, capRows]);
      for (const [kindKey, kind] of FACET_KINDS) {
        for (const [name, cnt] of capFacets[kindKey]) facetRows.push([cap, kind, name, cnt]);
      }
    }
    recAppender.flushSync();
    recAppender.closeSync();
    recAppender = null;

    const latestCapAppender = await conn.createAppender("latest_cap");
    for (const row of latestCapRows) appendRow(latestCapAppender, row);
    latestCapAppender.flushSync();
    latestCapAppender.closeSync();
    const latestAllAppender = await conn.createAppender("latest_all");
    for (const row of latestAll.values()) appendRow(latestAllAppender, row);
    latestAllAppender.flushSync();
    latestAllAppender.closeSync();
    const capCountAppender = await conn.createAppender("cap_counts");
    for (const [capName, cnt] of capCounts) { capCountAppender.appendVarchar(capName); capCountAppender.appendBigInt(BigInt(cnt)); capCountAppender.endRow(); }
    capCountAppender.flushSync();
    capCountAppender.closeSync();

    for (const [kindKey] of FACET_KINDS) {
      for (const [name, cnt] of allFacets[kindKey]) facetRows.push(["__all__", kindKey === "sources" ? "source" : kindKey === "data_statuses" ? "data_status" : "authorization", name, cnt]);
    }
    const facetAppender = await conn.createAppender("facets");
    for (let i = 0; i < facetRows.length; i++) {
      const [scope, kind, name, cnt] = facetRows[i];
      facetAppender.appendVarchar(scope);
      facetAppender.appendVarchar(kind);
      facetAppender.appendVarchar(name);
      facetAppender.appendInteger(cnt);
      facetAppender.appendInteger(i);
      facetAppender.endRow();
    }
    facetAppender.flushSync();
    facetAppender.closeSync();

    const builtAt = now().toISOString ? now().toISOString() : new Date(now()).toISOString();
    const metaRows = [
      ["version", String(MODEL_VERSION)], ["fingerprint", fp.stamp], ["data_dir", dataDir],
      ["updated_at", archive.manifest.updated_at || ""], ["built_at", builtAt],
      ["rows", String(rowsTotal)], ["capabilities", String(capsToRead.length)],
      ["capabilities_with_records", String(capsWithRecords)],
    ];
    const metaAppender = await conn.createAppender("meta");
    for (const [k, v] of metaRows) { metaAppender.appendVarchar(k); metaAppender.appendVarchar(v); metaAppender.endRow(); }
    metaAppender.flushSync();
    metaAppender.closeSync();

    conn.closeSync(); conn = null;
    instance.closeSync(); instance = null;

    // 发布新版本：同指纹的旧模型可能是旧 schema（或同名文件被其它读者占用），先尝试替换；失败则用带随机后缀的新文件名。
    let outFileName = fileName;
    let outPath = finalPath;
    if (fs.existsSync(finalPath)) { try { fs.unlinkSync(finalPath); } catch (err) { /* 旧读者占用时忽略，走回退文件名 */ } }
    try {
      fs.renameSync(tmpPath, finalPath);
    } catch (err) {
      outFileName = `readmodel-${hash}-v${MODEL_VERSION}-${crypto.randomBytes(3).toString("hex")}.duckdb`;
      outPath = path.join(modelDir, outFileName);
      fs.renameSync(tmpPath, outPath);
    }
    droppedTemp = true; // tmpPath 已移动或不存在，错误处理不再尝试删除原路径
    const sizeBytes = fs.statSync(outPath).size;

    const info = {
      version: MODEL_VERSION, file: outFileName, fingerprint: fp.stamp, data_dir: dataDir,
      built_at: builtAt, rows: rowsTotal, capabilities: capsToRead.length,
      capabilities_with_records: capsWithRecords, size_bytes: sizeBytes, engine: "duckdb",
    };
    const pointer = path.join(modelDir, "current.json");
    const tmpPointer = `${pointer}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
    fs.writeFileSync(tmpPointer, JSON.stringify(info, null, 2), "utf8");
    fs.renameSync(tmpPointer, pointer);
    // 清理未被引用的旧版本（Windows 上仍被读者打开的文件删除会失败，留待下次构建重试）。
    cleanupOldModels(modelDir, outFileName);
    return { ...info, path: outPath, reused: false };
  } catch (err) {
    if (recAppender) { try { recAppender.clear(); recAppender.closeSync(); } catch (e) { /* ignore */ } }
    if (conn) { try { conn.closeSync(); } catch (e) { /* ignore */ } }
    if (instance) { try { instance.closeSync(); } catch (e) { /* ignore */ } }
    if (!droppedTemp) { try { fs.unlinkSync(tmpPath); } catch (e) { /* ignore */ } }
    throw err;
  }
}

function cleanupOldModels(modelDir, keepFile) {
  try {
    for (const name of fs.readdirSync(modelDir)) {
      if (!/^readmodel-[0-9a-f]+.*\.duckdb$/.test(name) || name === keepFile) continue;
      try { fs.unlinkSync(path.join(modelDir, name)); } catch (err) { /* in use by another reader on Windows */ }
    }
  } catch (err) { /* ignore */ }
}

/**
 * 聚合写归档后的自动重建钩子（fail-soft：重建失败不影响聚合结果，下一次查询自动回退 JSONL）。
 * 适用条件：DuckDB 引擎可用且未被 ACADEMIC_READMODEL=off 关闭；并且
 *   - dataDir 是项目默认归档目录，或
 *   - 显式提供了 modelDir / 设置了 ACADEMIC_READ_MODEL_DIR（测试、自定义部署）。
 * 其他数据目录（如测试临时目录、--data-dir 试验目录）默认不写模型，避免在任意目录生成派生文件。
 * @param {string} dataDir
 * @param {{modelDir?: string, force?: boolean}} [options]
 */
async function autoRebuildReadModel(dataDir, options) {
  const o = options || {};
  if (!readModelEnabled()) return { skipped: true, reason: "disabled" };
  const resolved = path.resolve(dataDir || path.join(ROOT, "data"));
  const explicitlyConfigured = Boolean(o.modelDir || process.env.ACADEMIC_READ_MODEL_DIR);
  const modelDir = path.resolve(o.modelDir || process.env.ACADEMIC_READ_MODEL_DIR || defaultModelDir());
  const isDefaultData = resolved === path.join(ROOT, "data");
  if (!isDefaultData && !explicitlyConfigured) return { skipped: true, reason: "non-default-data-dir" };
  try {
    const info = await buildReadModel({ dataDir: resolved, modelDir, force: o.force === true });
    return { ok: true, ...info };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

const instanceCache = new Map(); // model path -> DuckDBInstance (read-only)
async function getReadInstance(filePath) {
  const duck = loadDuckDb();
  let instance = instanceCache.get(filePath);
  if (!instance) {
    instance = await duck.DuckDBInstance.create(filePath, { access_mode: "READ_ONLY" });
    // 只保留最近 4 个模型版本实例，避免多次重建累积文件句柄（被淘汰实例若仍在查询中，close 失败则忽略）。
    while (instanceCache.size >= 4) {
      const oldest = instanceCache.keys().next().value;
      const oldInstance = instanceCache.get(oldest);
      instanceCache.delete(oldest);
      try { oldInstance.closeSync(); } catch (err) { /* still in use */ }
    }
    instanceCache.set(filePath, instance);
  }
  return instance;
}

function quoteIdentifierSafe(name) { return String(name).replace(/[^A-Za-z0-9_]/g, "_"); }

/**
 * 用 DuckDB 读模型执行与 queryArchive 等价的查询；读模型缺失/过期/出错时返回 null，由调用方回退 JSONL。
 * @param {string} dataDir
 * @param {{capability:string, source:string, dataStatus:string, authorization:string, keyword:string, latest:boolean, order:string, limit:number, offset:number}} parsed
 * @param {{meta: object, apiVersion: string, disclaimer: string, modelDir?: string}} context
 */
async function queryReadModel(dataDir, parsed, context) {
  const ctx = context || {};
  const started = process.hrtime.bigint();
  const duck = loadDuckDb();
  if (!duck) { metrics.misses += 1; return null; }
  const modelDir = ctx.modelDir ? path.resolve(ctx.modelDir) : defaultModelDir();
  const info = readCurrentInfo(modelDir);
  const fp = manifestFingerprint(dataDir);
  if (!info || !fp.exists || info.fingerprint !== fp.stamp || info.data_dir !== path.resolve(dataDir)) {
    metrics.stale += 1;
    return null;
  }
  const cacheKey = `${info.fingerprint}|${info.built_at}|${JSON.stringify([parsed.capability, parsed.source, parsed.dataStatus, parsed.authorization, parsed.keyword, parsed.latest, parsed.order, parsed.limit, parsed.offset])}`;
  const cached = resultCache.get(cacheKey);
  if (cached) {
    resultCache.delete(cacheKey);
    resultCache.set(cacheKey, cached);
    metrics.hits += 1;
    metrics.cache_hits = (metrics.cache_hits || 0) + 1;
    metrics.last_query_ms = 0;
    return { ...cached, meta: { ...cached.meta, generated_at: new Date().toISOString() } };
  }
  let conn = null;
  try {
    const instance = await getReadInstance(info.path);
    conn = await instance.connect();
    // latest=true 直接查询构建期预去重的表（latest_cap 按能力内去重；latest_all 跨能力去重），避免每次查询做窗口排序。
    const baseTable = parsed.latest ? (parsed.capability ? "latest_cap" : "latest_all") : "records";
    const filterSql = [];
    const filterParams = [];
    if (parsed.capability) { filterSql.push("capability = ?"); filterParams.push(parsed.capability); }
    if (parsed.source) { filterSql.push("src = ?"); filterParams.push(parsed.source); }
    if (parsed.dataStatus) { filterSql.push("dstatus = ?"); filterParams.push(parsed.dataStatus); }
    if (parsed.authorization) { filterSql.push("authz = ?"); filterParams.push(parsed.authorization); }
    if (parsed.keyword) { filterSql.push("strpos(search_text, ?) > 0"); filterParams.push(parsed.keyword); }
    const whereSql = filterSql.length ? `WHERE ${filterSql.join(" AND ")}` : "";
    const dir = parsed.order === "asc" ? "ASC" : "DESC";

    // 一次小查询同时得到 total 与 data_status 推导所需信息（none / 单值 / mixed）。
    const statsSql = `SELECT COUNT(*) AS n, COUNT(DISTINCT CASE WHEN dstatus IS NOT NULL AND dstatus <> '' THEN dstatus END) AS nd, MIN(CASE WHEN dstatus IS NOT NULL AND dstatus <> '' THEN dstatus END) AS mn FROM ${baseTable} ${whereSql}`;
    const statsRes = await conn.runAndReadAll(statsSql, filterParams);
    const srow = statsRes.getRowObjects()[0];
    const total = Number(srow.n);
    const nd = Number(srow.nd);
    const responseStatus = total === 0 || nd === 0 ? "none" : (nd === 1 ? String(srow.mn) : "mixed");

    // total_all: 能力范围内过滤前全部快照数（cap_counts 预计算；无能力范围时等于模型总行数）。
    let totalAll;
    if (parsed.capability) {
      const r = await conn.runAndReadAll("SELECT COALESCE(SUM(total),0) AS n FROM cap_counts WHERE capability = ?", [parsed.capability]);
      totalAll = Number(r.getRowObjects()[0].n);
    } else {
      totalAll = Number(info.rows);
    }

    // 分页查询（limit/offset 已经过整数校验，直接内联避免绑定差异）
    let items = [];
    if (total > 0 && parsed.offset < total) {
      const pageSql = `SELECT record_json FROM ${baseTable} ${whereSql} ORDER BY archived_at_text ${dir}, cap_rank ${dir}, ord ${dir} LIMIT ${Number(parsed.limit)} OFFSET ${Number(parsed.offset)}`;
      const pageRes = await conn.runAndReadAll(pageSql, filterParams);
      items = pageRes.getRowObjects().map((r) => JSON.parse(r.record_json));
    }

    // facets：按能力范围预计算（与 queryArchive 一致：facets 只随 capability 范围变化，不随其它过滤变化）
    const scopeKey = parsed.capability || "__all__";
    const facetRes = await conn.runAndReadAll("SELECT kind, name, cnt FROM facets WHERE cap_scope = ? ORDER BY seq", [scopeKey]);
    const facets = { sources: {}, data_statuses: {}, authorizations: {} };
    const kindToBucket = { source: "sources", data_status: "data_statuses", authorization: "authorizations" };
    for (const row of facetRes.getRowObjects()) {
      const bucket = kindToBucket[row.kind] || row.kind;
      if (!facets[bucket]) facets[bucket] = {};
      facets[bucket][row.name] = Number(row.cnt);
    }

    metrics.hits += 1;
    metrics.last_query_ms = Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100; // 0.01 ms precision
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
      total_all: totalAll,
      offset: parsed.offset,
      limit: parsed.limit,
      returned: items.length,
      items,
      facets,
      archive: ctx.meta,
      meta: {
        record_schema_version: 2,
        data_status: responseStatus,
        generated_at: new Date().toISOString(),
        disclaimer: ctx.disclaimer || "",
        read_model: {
          engine: "duckdb", model: info.file, fingerprint: info.fingerprint,
          built_at: info.built_at, rows: info.rows,
        },
      },
    };
    // 进程内结果缓存（按指纹+查询参数；指纹/构建变化自动换键），热查询与 JSONL 视图一样是内存命中。
    resultCache.set(cacheKey, result);
    while (resultCache.size > 128) resultCache.delete(resultCache.keys().next().value);
    return result;
  } finally {
    if (conn) { try { conn.closeSync(); } catch (err) { /* ignore */ } }
  }
}

/** 供 verify / 运维查询：对 model 信息与数据目录做一致性检查（不比较查询结果）。 */
function modelStatus(dataDir, options) {
  const modelDir = options && options.modelDir ? path.resolve(options.modelDir) : defaultModelDir();
  const info = currentModelInfo(modelDir);
  const fp = manifestFingerprint(dataDir);
  if (!info) return { ok: true, model: null, fresh: false, engine_available: readModelEnabled(), model_dir: modelDir };
  return {
    ok: true, model: info, fresh: Boolean(fp.exists && info.fingerprint === fp.stamp && info.data_dir === path.resolve(dataDir)),
    engine_available: readModelEnabled(), model_dir: modelDir,
  };
}

module.exports = {
  MODEL_VERSION, loadDuckDb, readModelEnabled, defaultModelDir, manifestFingerprint,
  buildReadModel, autoRebuildReadModel, queryReadModel, currentModelInfo, modelStatus, cleanupOldModels,
  getReadModelMetrics, resetReadModelMetrics, recordReadModelError,
};
