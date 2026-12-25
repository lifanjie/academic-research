"use strict";

/**
 * DuckDB 派生读模型（derived read model）v3。
 *
 * 定位：
 * - `data/`（append-only JSONL + manifest.json）是唯一事实来源；本模块只读归档并构建一个
 *   **可随时删除、可重建、可双跑对比**的 DuckDB 文件，用于加速归档查询（尤其是跨能力/过滤查询）。
 * - 模型文件位于 `.cache/readmodel/`（可用 ACADEMIC_READ_MODEL_DIR 覆盖）；不会写入 `data/`。
 * - 版本化文件 `readmodel-<hash>-v3.duckdb` + 指针 `current.json`（含 manifest 指纹 `mtimeNs:size:ino`）。
 *   只有指纹与当前 manifest 一致时才走读模型；否则自动回退 JSONL 内存视图（查询语义永远正确）。
 * - v3：类型化信封列（capability/cap_rank/ord/rec_key/src/authz/dstatus/archived_at_text/search_text/record_json）；
 *   支持在已有 v3 模型上按追加文件增量刷新（不重新解析历史 JSONL），校验后原子切 current.json；
 *   增量失败自动退回全量重建。旧版（v2）指针会被忽略并全量重建为 v3。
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
const MODEL_VERSION = 3;
const FACET_KINDS = [
  ["sources", "source"],
  ["data_statuses", "data_status"],
  ["authorizations", "authorization"],
];
const ROW_COLUMNS = "capability VARCHAR, cap_rank INTEGER, ord INTEGER, rec_key VARCHAR, src VARCHAR, authz VARCHAR, dstatus VARCHAR, archived_at_text VARCHAR, search_text VARCHAR, record_json VARCHAR";
const MODEL_TABLES = ["records", "latest_cap", "latest_all", "cap_counts", "facets", "meta", "source_files"];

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

const metrics = { hits: 0, cache_hits: 0, misses: 0, stale: 0, errors: 0, last_error: null, last_query_ms: 0, builds: 0, incremental_builds: 0, full_builds: 0, last_build_ms: 0, last_write_mode: null };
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
  metrics.builds = 0; metrics.incremental_builds = 0; metrics.full_builds = 0; metrics.last_build_ms = 0; metrics.last_write_mode = null;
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

function sqlPath(p) {
  return `'${String(p).replace(/'/g, "''")}'`;
}

function nowIso(now) {
  return now && now().toISOString ? now().toISOString() : new Date(now ? now() : Date.now()).toISOString();
}

function appendRow(appender, row) {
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
}

function makeRow(rec, cap, capRank, ord, globalSeq) {
  const searchText = [
    rec.capability, rec.key, rec.source, rec.batch_id,
    rec.authorization, rec.data_status, JSON.stringify(rec.value || ""),
  ].join(" ").toLowerCase();
  const archivedText = String(rec.archived_at || "");
  return {
    capability: cap, cap_rank: capRank, ord, rec_key: toStringValue(rec.key), src: toStringValue(rec.source),
    authz: toStringValue(rec.authorization), dstatus: toStringValue(rec.data_status),
    archived_at_text: archivedText, search_text: searchText, record_json: JSON.stringify(rec),
    archived: archivedText, seq: globalSeq,
  };
}

function createSchemaSql() {
  return [
    `CREATE TABLE records (${ROW_COLUMNS})`,
    `CREATE TABLE latest_cap (${ROW_COLUMNS})`,
    `CREATE TABLE latest_all (${ROW_COLUMNS})`,
    "CREATE TABLE cap_counts (capability VARCHAR, total BIGINT)",
    "CREATE TABLE facets (cap_scope VARCHAR, kind VARCHAR, name VARCHAR, cnt INTEGER, seq INTEGER)",
    "CREATE TABLE meta (k VARCHAR, v VARCHAR)",
    "CREATE TABLE source_files (rel VARCHAR, records BIGINT)",
  ];
}

const FACETS_RECOMPUTE_SQL = `
DELETE FROM facets;
INSERT INTO facets
WITH raw AS (
  SELECT capability, cap_rank, ord, src, dstatus, authz FROM records
), scoped AS (
  SELECT capability AS cap_scope, MIN(cap_rank) AS scope_rank, 'source' AS kind, 0 AS kind_order,
         COALESCE(NULLIF(src, ''), 'unknown') AS name, COUNT(*) AS cnt,
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord) AS first_seq
  FROM raw GROUP BY capability, COALESCE(NULLIF(src, ''), 'unknown')
  UNION ALL
  SELECT capability, MIN(cap_rank), 'data_status', 1, COALESCE(NULLIF(dstatus, ''), 'unknown'), COUNT(*),
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord)
  FROM raw GROUP BY capability, COALESCE(NULLIF(dstatus, ''), 'unknown')
  UNION ALL
  SELECT capability, MIN(cap_rank), 'authorization', 2, COALESCE(NULLIF(authz, ''), 'unknown'), COUNT(*),
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord)
  FROM raw GROUP BY capability, COALESCE(NULLIF(authz, ''), 'unknown')
  UNION ALL
  SELECT '__all__', 1000000, 'source', 0, COALESCE(NULLIF(src, ''), 'unknown'), COUNT(*),
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord) FROM raw GROUP BY COALESCE(NULLIF(src, ''), 'unknown')
  UNION ALL
  SELECT '__all__', 1000000, 'data_status', 1, COALESCE(NULLIF(dstatus, ''), 'unknown'), COUNT(*),
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord) FROM raw GROUP BY COALESCE(NULLIF(dstatus, ''), 'unknown')
  UNION ALL
  SELECT '__all__', 1000000, 'authorization', 2, COALESCE(NULLIF(authz, ''), 'unknown'), COUNT(*),
         MIN(CAST(cap_rank AS BIGINT) * 1000000 + ord) FROM raw GROUP BY COALESCE(NULLIF(authz, ''), 'unknown')
)
SELECT cap_scope, kind, name, CAST(cnt AS INTEGER) AS cnt,
       CAST(ROW_NUMBER() OVER (ORDER BY scope_rank, kind_order, first_seq) - 1 AS INTEGER) AS seq
FROM scoped;
`;

const LATEST_ALL_RECOMPUTE_SQL = `
CREATE OR REPLACE TABLE latest_all AS
SELECT capability, cap_rank, ord, rec_key, src, authz, dstatus, archived_at_text, search_text, record_json
FROM (
  SELECT *, ROW_NUMBER() OVER (
    PARTITION BY src, rec_key ORDER BY archived_at_text DESC, cap_rank DESC, ord DESC
  ) AS rn FROM records
) WHERE rn = 1;
`;

async function replaceMeta(conn, rows) {
  await conn.run("DELETE FROM meta");
  const appender = await conn.createAppender("meta");
  for (const [k, v] of rows) {
    appender.appendVarchar(String(k));
    appender.appendVarchar(String(v));
    appender.endRow();
  }
  appender.flushSync();
  appender.closeSync();
}

async function verifyModelCounts(conn, expectedRows, expectedCaps) {
  const r = await conn.runAndReadAll("SELECT COUNT(*) AS n FROM records");
  const n = Number(r.getRowObjects()[0].n);
  if (n !== expectedRows) return false;
  if (expectedCaps) {
    const capRes = await conn.runAndReadAll("SELECT capability, COUNT(*) AS n FROM records GROUP BY capability");
    const actual = new Map(capRes.getRowObjects().map((row) => [String(row.capability), Number(row.n)]));
    for (const [cap, count] of expectedCaps) {
      if ((actual.get(cap) || 0) !== count) return false;
    }
    const countsRes = await conn.runAndReadAll("SELECT capability, total FROM cap_counts");
    const counts = new Map(countsRes.getRowObjects().map((row) => [String(row.capability), Number(row.total)]));
    for (const [cap, count] of actual) {
      if ((counts.get(cap) || 0) !== count) return false;
    }
    for (const [cap, count] of counts) if (count > 0 && (actual.get(cap) || 0) !== count) return false;
  }
  const latestCap = await conn.runAndReadAll("SELECT COUNT(*) AS n FROM latest_cap");
  if (Number(latestCap.getRowObjects()[0].n) < 0) return false;
  return true;
}

function cleanupOldModels(modelDir, keepFile) {
  try {
    for (const name of fs.readdirSync(modelDir)) {
      if (!/^readmodel-[0-9a-f]+.*\.duckdb$/.test(name) || name === keepFile) continue;
      try { fs.unlinkSync(path.join(modelDir, name)); } catch (err) { /* in use by another reader on Windows */ }
    }
  } catch (err) { /* ignore */ }
}

async function publishModel(tmpPath, modelDir, fp, dataDir, infoBase) {
  await fs.promises.mkdir(modelDir, { recursive: true });
  const hash = crypto.createHash("sha256").update(`${fp.stamp}|${dataDir}`).digest("hex").slice(0, 16);
  const fileName = `readmodel-${hash}-v${MODEL_VERSION}.duckdb`;
  const finalPath = path.join(modelDir, fileName);
  let outFileName = fileName;
  let outPath = finalPath;
  if (fs.existsSync(finalPath)) { try { fs.unlinkSync(finalPath); } catch (err) { /* old reader on Windows */ } }
  try {
    await fs.promises.rename(tmpPath, finalPath);
  } catch (err) {
    outFileName = `readmodel-${hash}-v${MODEL_VERSION}-${crypto.randomBytes(3).toString("hex")}.duckdb`;
    outPath = path.join(modelDir, outFileName);
    await fs.promises.rename(tmpPath, outPath);
  }
  const sizeBytes = (await fs.promises.stat(outPath)).size;
  const info = { ...infoBase, version: MODEL_VERSION, file: outFileName, fingerprint: fp.stamp, data_dir: dataDir, size_bytes: sizeBytes, engine: "duckdb" };
  const pointer = path.join(modelDir, "current.json");
  const tmpPointer = `${pointer}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  await fs.promises.writeFile(tmpPointer, JSON.stringify(info, null, 2), "utf8");
  await fs.promises.rename(tmpPointer, pointer);
  cleanupOldModels(modelDir, outFileName);
  return { ...info, path: outPath };
}

/**
 * 尝试从已有 v3 模型增量刷新：读取旧 DB 表结构数据到临时 DB，只解析发生追加的 JSONL 尾部，
 * 追加 `records` 并重算受影响能力的派生表；行数/主键校验通过后才由 publishModel 原子切指针。
 * 任何不满足增量前提/解析异常/旧模型不可读 → 返回 null，由调用方回退全量重建。
 */
async function tryIncrementalBuild({ dataDir, modelDir, fp, archive, capsToRead, prior, now, duck, startedAt }) {
  fs.mkdirSync(modelDir, { recursive: true });
  const tmpPath = path.join(modelDir, `.build-inc-${process.pid}-${crypto.randomBytes(4).toString("hex")}.duckdb`);
  let instance = null;
  let conn = null;
  try {
    instance = await duck.DuckDBInstance.create(tmpPath);
    conn = await instance.connect();
    await conn.run(`ATTACH ${sqlPath(prior.path)} AS prev (READ_ONLY)`);
    let meta;
    try {
      const metaRes = await conn.runAndReadAll("SELECT k, v FROM prev.meta");
      meta = Object.fromEntries(metaRes.getRowObjects().map((r) => [String(r.k), String(r.v)]));
    } catch (err) {
      await conn.run("DETACH prev");
      return null;
    }
    if (meta.version !== String(MODEL_VERSION)) { await conn.run("DETACH prev"); return null; }
    let priorCapOrder;
    try { priorCapOrder = JSON.parse(meta.cap_order || "[]"); } catch (err) { await conn.run("DETACH prev"); return null; }
    if (JSON.stringify(priorCapOrder) !== JSON.stringify(capsToRead)) { await conn.run("DETACH prev"); return null; }
    for (const table of MODEL_TABLES) await conn.run(`CREATE TABLE ${table} AS SELECT * FROM prev.${table}`);
    await conn.run("DETACH prev");

    const priorFileRows = (await conn.runAndReadAll("SELECT rel, records FROM source_files")).getRowObjects();
    const priorFiles = new Map(priorFileRows.map((r) => [String(r.rel), Number(r.records)]));
    const priorCountRows = (await conn.runAndReadAll("SELECT capability, total FROM cap_counts")).getRowObjects();
    const capOrdCounts = new Map(priorCountRows.map((r) => [String(r.capability), Number(r.total)]));
    const priorRows = Number((await conn.runAndReadAll("SELECT COUNT(*) AS n FROM records")).getRowObjects()[0].n);

    const newRows = [];
    const fileUpdates = [];
    const affectedCaps = new Set();
    const ordByCap = new Map();
    let globalSeq = priorRows;
    for (let rank = 0; rank < capsToRead.length; rank++) {
      const cap = capsToRead[rank];
      const capInfo = archive.manifest.capabilities && archive.manifest.capabilities[cap];
      if (!capInfo || !capInfo.files) continue;
      const partKeys = Object.keys(capInfo.files).sort();
      const entries = [];
      for (const part of partKeys) {
        const fi = capInfo.files[part];
        if (!fi || typeof fi.file !== "string") continue;
        entries.push({ rel: fi.file, records: Number(fi.records) || 0 });
      }
      let lastPriorIndex = -1;
      entries.forEach((e, i) => { if (priorFiles.has(e.rel)) lastPriorIndex = i; });
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const priorCount = priorFiles.has(e.rel) ? priorFiles.get(e.rel) : 0;
        if (e.records < priorCount) return null;
        if (priorCount === 0 && i < lastPriorIndex) return null; // 新分区排在旧分区之前，追加顺序会与全量构建不同
        if (e.records === priorCount) continue;
        const fileAbs = path.resolve(dataDir, e.rel);
        const relBack = path.relative(dataDir, fileAbs);
        if (!relBack || relBack === ".." || relBack.startsWith(".." + path.sep) || path.isAbsolute(relBack)) return null;
        if (!fs.existsSync(fileAbs)) return null;
        const lines = fs.readFileSync(fileAbs, "utf8").split("\n").filter((line) => line.trim().length > 0);
        if (lines.length !== e.records) return null;
        if (!ordByCap.has(cap)) ordByCap.set(cap, capOrdCounts.get(cap) || 0);
        for (const line of lines.slice(priorCount)) {
          let rec;
          try { rec = JSON.parse(line); } catch (err) { return null; }
          if (!rec || typeof rec !== "object") return null;
          const ord = ordByCap.get(cap);
          newRows.push(makeRow(rec, cap, rank, ord, globalSeq));
          ordByCap.set(cap, ord + 1);
          globalSeq += 1;
        }
        fileUpdates.push([e.rel, e.records]);
        affectedCaps.add(cap);
      }
    }
    if (newRows.length === 0) return null;

    const recAppender = await conn.createAppender("records");
    for (const row of newRows) appendRow(recAppender, row);
    recAppender.flushSync();
    recAppender.closeSync();

    for (const [rel, records] of fileUpdates) {
      await conn.run("DELETE FROM source_files WHERE rel = ?", [rel]);
      await conn.run("INSERT INTO source_files VALUES (?, ?)", [rel, records]);
    }
    for (const cap of affectedCaps) {
      await conn.run("DELETE FROM cap_counts WHERE capability = ?", [cap]);
      await conn.run("INSERT INTO cap_counts SELECT capability, COUNT(*) FROM records WHERE capability = ? GROUP BY capability", [cap]);
    }
    for (const cap of affectedCaps) {
      await conn.run("DELETE FROM latest_cap WHERE capability = ?", [cap]);
      await conn.run(`INSERT INTO latest_cap SELECT capability, cap_rank, ord, rec_key, src, authz, dstatus, archived_at_text, search_text, record_json
        FROM (
          SELECT *, ROW_NUMBER() OVER (PARTITION BY src, rec_key ORDER BY archived_at_text DESC, cap_rank DESC, ord DESC) AS rn
          FROM records WHERE capability = ?
        ) WHERE rn = 1`, [cap]);
    }
    await conn.run(LATEST_ALL_RECOMPUTE_SQL);
    await conn.run(FACETS_RECOMPUTE_SQL);

    const totalRows = priorRows + newRows.length;
    const capWithRows = Number((await conn.runAndReadAll("SELECT COUNT(DISTINCT capability) AS n FROM records")).getRowObjects()[0].n);
    const expectedCaps = new Map();
    for (const [cap, total] of capOrdCounts) expectedCaps.set(cap, total);
    for (const [cap, count] of ordByCap) expectedCaps.set(cap, count);
    const builtAt = nowIso(now);
    await replaceMeta(conn, [
      ["version", String(MODEL_VERSION)], ["fingerprint", fp.stamp], ["data_dir", dataDir],
      ["updated_at", archive.manifest.updated_at || ""], ["built_at", builtAt],
      ["rows", String(totalRows)], ["capabilities", String(capsToRead.length)],
      ["capabilities_with_records", String(capWithRows)], ["cap_order", JSON.stringify(capsToRead)], ["write_mode", "incremental"],
    ]);
    if (!(await verifyModelCounts(conn, totalRows, expectedCaps))) return null;
    conn.closeSync(); conn = null;
    instance.closeSync(); instance = null;
    const published = await publishModel(tmpPath, modelDir, fp, dataDir, {
      built_at: builtAt, rows: totalRows, capabilities: capsToRead.length,
      capabilities_with_records: capWithRows, write_mode: "incremental", build_ms: Date.now() - startedAt,
    });
    metrics.builds += 1; metrics.incremental_builds += 1; metrics.last_write_mode = "incremental";
    metrics.last_build_ms = Date.now() - startedAt;
    return { ...published, reused: false };
  } catch (err) {
    try { if (conn) conn.closeSync(); } catch (e) { /* ignore */ }
    try { if (instance) instance.closeSync(); } catch (e) { /* ignore */ }
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) { /* ignore */ }
    return null;
  }
}

/**
 * 从 data/ 构建（或复用/增量刷新）DuckDB 派生读模型。返回模型信息。
 * @param {{dataDir?: string, modelDir?: string, force?: boolean, now?: () => number}} [options]
 */
async function buildReadModel(options) {
  const o = options || {};
  const startedAt = Date.now();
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
  if (!o.force && prior && prior.data_dir === dataDir) {
    const inc = await tryIncrementalBuild({ dataDir, modelDir, fp, archive, capsToRead, prior, now, duck, startedAt });
    if (inc) return inc;
  }

  fs.mkdirSync(modelDir, { recursive: true });
  const tmpPath = path.join(modelDir, `.build-${process.pid}-${crypto.randomBytes(4).toString("hex")}.duckdb`);
  let instance = null;
  let conn = null;
  let recAppender = null;
  try {
    instance = await duck.DuckDBInstance.create(tmpPath);
    conn = await instance.connect();
    for (const sql of createSchemaSql()) await conn.run(sql);

    const winnerOrder = (a, b) => {
      if (a.archived !== b.archived) return a.archived > b.archived ? 1 : -1;
      return a.seq > b.seq ? 1 : (a.seq < b.seq ? -1 : 0);
    };
    const latestAll = new Map();
    const latestCapRows = [];
    const capCounts = [];
    let globalSeq = 0;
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
        const row = makeRow(rec, cap, rank, ord, globalSeq);
        appendRow(recAppender, row);
        globalSeq += 1;
        rowsTotal += 1;
        capRows += 1;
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

    const sourceFilePairs = [];
    for (const capName of Object.keys(archive.manifest.capabilities || {})) {
      const capInfo = archive.manifest.capabilities[capName];
      for (const fi of Object.values((capInfo && capInfo.files) || {})) {
        if (fi && typeof fi.file === "string") sourceFilePairs.push([fi.file, Number(fi.records) || 0]);
      }
    }
    const sourceFileAppender = await conn.createAppender("source_files");
    for (const [rel, records] of sourceFilePairs) { sourceFileAppender.appendVarchar(rel); sourceFileAppender.appendBigInt(BigInt(records)); sourceFileAppender.endRow(); }
    sourceFileAppender.flushSync();
    sourceFileAppender.closeSync();

    const builtAt = nowIso(now);
    await replaceMeta(conn, [
      ["version", String(MODEL_VERSION)], ["fingerprint", fp.stamp], ["data_dir", dataDir],
      ["updated_at", archive.manifest.updated_at || ""], ["built_at", builtAt],
      ["rows", String(rowsTotal)], ["capabilities", String(capsToRead.length)],
      ["capabilities_with_records", String(capsWithRecords)], ["cap_order", JSON.stringify(capsToRead)], ["write_mode", "full"],
    ]);
    conn.closeSync(); conn = null;
    instance.closeSync(); instance = null;

    const published = await publishModel(tmpPath, modelDir, fp, dataDir, {
      built_at: builtAt, rows: rowsTotal, capabilities: capsToRead.length,
      capabilities_with_records: capsWithRecords, write_mode: "full", build_ms: Date.now() - startedAt,
    });
    metrics.builds += 1; metrics.full_builds += 1; metrics.last_write_mode = "full";
    metrics.last_build_ms = Date.now() - startedAt;
    return { ...published, reused: false };
  } catch (err) {
    if (recAppender) { try { recAppender.clear(); recAppender.closeSync(); } catch (e) { /* ignore */ } }
    if (conn) { try { conn.closeSync(); } catch (e) { /* ignore */ } }
    if (instance) { try { instance.closeSync(); } catch (e) { /* ignore */ } }
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (e) { /* ignore */ }
    throw err;
  }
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

    const statsSql = `SELECT COUNT(*) AS n, COUNT(DISTINCT CASE WHEN dstatus IS NOT NULL AND dstatus <> '' THEN dstatus END) AS nd, MIN(CASE WHEN dstatus IS NOT NULL AND dstatus <> '' THEN dstatus END) AS mn FROM ${baseTable} ${whereSql}`;
    const statsRes = await conn.runAndReadAll(statsSql, filterParams);
    const srow = statsRes.getRowObjects()[0];
    const total = Number(srow.n);
    const nd = Number(srow.nd);
    const responseStatus = total === 0 || nd === 0 ? "none" : (nd === 1 ? String(srow.mn) : "mixed");

    let totalAll;
    if (parsed.capability) {
      const r = await conn.runAndReadAll("SELECT COALESCE(SUM(total),0) AS n FROM cap_counts WHERE capability = ?", [parsed.capability]);
      totalAll = Number(r.getRowObjects()[0].n);
    } else {
      totalAll = Number(info.rows);
    }

    let items = [];
    if (total > 0 && parsed.offset < total) {
      const pageSql = `SELECT record_json FROM ${baseTable} ${whereSql} ORDER BY archived_at_text ${dir}, cap_rank ${dir}, ord ${dir} LIMIT ${Number(parsed.limit)} OFFSET ${Number(parsed.offset)}`;
      const pageRes = await conn.runAndReadAll(pageSql, filterParams);
      items = pageRes.getRowObjects().map((r) => JSON.parse(r.record_json));
    }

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
    metrics.last_query_ms = Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100;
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
          engine: "duckdb", version: MODEL_VERSION, model: info.file, fingerprint: info.fingerprint,
          built_at: info.built_at, rows: info.rows, write_mode: info.write_mode || null,
        },
      },
    };
    resultCache.set(cacheKey, result);
    while (resultCache.size > 128) resultCache.delete(resultCache.keys().next().value);
    return result;
  } finally {
    if (conn) { try { conn.closeSync(); } catch (err) { /* ignore */ } }
  }
}

/**
 * 为导出提供 DuckDB 流式结果集：读取查询计划后逐批调用 fetchChunk，避免按 500 行反复发起 SQL。
 * 返回 { total, rows: async iterator<record>, close() } 或 null（模型缺失/过期/出错 → 调用方回退 JSONL）。
 * 注意：该流会占用一个连接直到读完或 close；调用方必须在 finally 中 close()。
 */
async function openReadModelStream(dataDir, parsed, context) {
  const ctx = context || {};
  const duck = loadDuckDb();
  if (!duck) return null;
  const modelDir = ctx.modelDir ? path.resolve(ctx.modelDir) : defaultModelDir();
  const info = readCurrentInfo(modelDir);
  const fp = manifestFingerprint(dataDir);
  if (!info || !fp.exists || info.fingerprint !== fp.stamp || info.data_dir !== path.resolve(dataDir)) return null;
  let conn = null;
  let streamResult = null;
  try {
    const instance = await getReadInstance(info.path);
    conn = await instance.connect();
    const baseTable = parsed.latest ? (parsed.capability ? "latest_cap" : "latest_all") : "records";
    const filterSql = [];
    const filterParams = [];
    if (parsed.capability) { filterSql.push("capability = ?"); filterParams.push(parsed.capability); }
    if (parsed.source) { filterSql.push("src = ?"); filterParams.push(parsed.source); }
    if (parsed.dataStatus) { filterSql.push("dstatus = ?"); filterParams.push(parsed.dataStatus); }
    if (parsed.authorization) { filterSql.push("authz = ?"); filterParams.push(parsed.authorization); }
    if (parsed.keyword) { filterSql.push("strpos(search_text, ?) > 0"); filterParams.push(parsed.keyword); }
    const whereSql = filterSql.length ? `WHERE ${filterSql.join(" AND ")}` : "";
    const countRes = await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM ${baseTable} ${whereSql}`, filterParams);
    const total = Number(countRes.getRowObjects()[0].n);
    const maxRows = Number.isInteger(ctx.maxRows) && ctx.maxRows > 0 ? ctx.maxRows : 200000;
    const dir = parsed.order === "asc" ? "ASC" : "DESC";
    const sql = `SELECT record_json FROM ${baseTable} ${whereSql} ORDER BY archived_at_text ${dir}, cap_rank ${dir}, ord ${dir} LIMIT ${Math.min(total, maxRows)}`;
    streamResult = await conn.stream(sql, filterParams);
    const chunkRows = [];
    let done = false;
    const rows = (async function* gen() {
      try {
        while (!done) {
          const chunk = await streamResult.fetchChunk();
          if (!chunk) break;
          const data = chunk.getRows();
          if (!data || data.length === 0) break;
          for (const r of data) yield JSON.parse(r[0]);
        }
      } finally {
        done = true;
        try { if (streamResult) streamResult.closeSync(); } catch (e) { /* ignore */ }
        streamResult = null;
        try { if (conn) conn.closeSync(); } catch (e) { /* ignore */ }
        conn = null;
      }
    })();
    return {
      total,
      model: { engine: "duckdb", version: MODEL_VERSION, model: info.file, fingerprint: info.fingerprint, built_at: info.built_at, rows: info.rows },
      rows,
      async close() {
        // 若尚未消费完，关闭流与连接以释放 DuckDB 锁（gen 的 finally 也会执行）
        try { if (streamResult) streamResult.closeSync(); } catch (e) { /* ignore */ }
        streamResult = null;
        try { if (conn) conn.closeSync(); } catch (e) { /* ignore */ }
        conn = null;
      },
    };
  } catch (err) {
    try { if (streamResult) streamResult.closeSync(); } catch (e) { /* ignore */ }
    try { if (conn) conn.closeSync(); } catch (e) { /* ignore */ }
    return null;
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
  buildReadModel, autoRebuildReadModel, queryReadModel, openReadModelStream, currentModelInfo, modelStatus, cleanupOldModels,
  getReadModelMetrics, resetReadModelMetrics, recordReadModelError,
};
