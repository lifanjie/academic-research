"use strict";

/**
 * 个人量化不可变本地历史湖（data-lake/）。
 *
 * 定位：
 * - `data/`（JSONL + manifest）仍是运维归档事实来源；本模块不修改 `data/`。
 * - `data-lake/parquet/<dataset>/<version>/year=YYYY/*.parquet` 是不可变的事实分区（zstd Parquet）；
 *   manifest.json 记录 active version、所有版本文件 sha256/rows/bytes，版本只追加不覆盖旧文件。
 * - `data-lake/quant.duckdb`（版本化 + current.json 指针）是从 active Parquet 物化的只读分析快照；
 *   只读 SQL CLI 通过本模块查询，不访问文件系统/网络。
 * - 行级 provenance 保留 source/authorization_ref/fetched_at；本湖只接受真实开放许可数据
 *   （authorization=open-licensed 且 license_ref 指向 licenses/ 项目内文件），合成样例请用临时目录测试。
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { LocalArchive } = require("./archive");
const { loadDuckDb } = require("./read_model");

const ROOT = path.resolve(__dirname, "..");
const LAKE_VERSION = 2;
const QUANT_SCHEMA_VERSION = 1;
const COLUMN_TYPES = new Set(["VARCHAR", "DOUBLE", "INTEGER", "BIGINT", "BOOLEAN", "DATE", "TIMESTAMP"]);

const DATASETS = {
  instruments: {
    schemaVersion: 1,
    keyColumns: ["code"],
    dateColumn: null,
    columns: [
      ["code", "VARCHAR"], ["name", "VARCHAR"], ["asset_type", "VARCHAR"], ["exchange", "VARCHAR"],
      ["board", "VARCHAR"], ["list_date", "DATE"], ["delist_date", "DATE"], ["status", "VARCHAR"],
      ["industry", "VARCHAR"], ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  trade_calendar: {
    schemaVersion: 1,
    keyColumns: ["exchange", "date"],
    dateColumn: "date",
    columns: [
      ["exchange", "VARCHAR"], ["date", "DATE"], ["is_open", "BOOLEAN"], ["is_last_of_week", "BOOLEAN"],
      ["is_last_of_month", "BOOLEAN"], ["is_last_of_quarter", "BOOLEAN"], ["is_last_of_year", "BOOLEAN"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  instruments_history: {
    schemaVersion: 1,
    keyColumns: ["code", "source"],
    dateColumn: null,
    columns: [
      ["code", "VARCHAR"], ["name", "VARCHAR"], ["security_type", "VARCHAR"], ["exchange", "VARCHAR"],
      ["board", "VARCHAR"], ["list_date", "DATE"], ["delist_date", "DATE"], ["status", "VARCHAR"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  bars_daily_raw: {
    schemaVersion: 1,
    keyColumns: ["code", "trade_date", "adjust", "source"],
    dateColumn: "trade_date",
    columns: [
      ["code", "VARCHAR"], ["asset_type", "VARCHAR"], ["trade_date", "DATE"], ["adjust", "VARCHAR"],
      ["open", "DOUBLE"], ["high", "DOUBLE"], ["low", "DOUBLE"], ["close", "DOUBLE"], ["pre_close", "DOUBLE"],
      ["volume", "DOUBLE"], ["amount", "DOUBLE"], ["turnover_rate", "DOUBLE"], ["pct_chg", "DOUBLE"],
      ["tradestatus", "INTEGER"], ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  adj_factors: {
    schemaVersion: 1,
    keyColumns: ["code", "trade_date", "factor_type", "source"],
    dateColumn: "trade_date",
    columns: [
      ["code", "VARCHAR"], ["trade_date", "DATE"], ["factor", "DOUBLE"], ["factor_type", "VARCHAR"], ["base_adjust", "VARCHAR"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  macro_obs: {
    schemaVersion: 1,
    keyColumns: ["indicator", "period", "source"],
    dateColumn: "period",
    columns: [
      ["indicator", "VARCHAR"], ["period", "VARCHAR"], ["value", "DOUBLE"], ["unit", "VARCHAR"],
      ["indicator_name", "VARCHAR"], ["attribution", "VARCHAR"], ["source", "VARCHAR"],
      ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  valuation_daily: {
    schemaVersion: 1,
    keyColumns: ["code", "trade_date", "indicator", "source"],
    dateColumn: "trade_date",
    columns: [
      ["code", "VARCHAR"], ["trade_date", "DATE"], ["indicator", "VARCHAR"], ["value", "DOUBLE"], ["unit", "VARCHAR"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  fund_flow_daily: {
    schemaVersion: 1,
    keyColumns: ["code", "trade_date", "source"],
    dateColumn: "trade_date",
    columns: [
      ["code", "VARCHAR"], ["trade_date", "DATE"], ["main_net", "DOUBLE"], ["small_net", "DOUBLE"],
      ["medium_net", "DOUBLE"], ["large_net", "DOUBLE"], ["super_large_net", "DOUBLE"],
      ["close", "DOUBLE"], ["pct_change", "DOUBLE"], ["main_net_ratio", "DOUBLE"],
      ["super_large_net_ratio", "DOUBLE"], ["large_net_ratio", "DOUBLE"], ["medium_net_ratio", "DOUBLE"],
      ["small_net_ratio", "DOUBLE"], ["total_net", "DOUBLE"], ["retail_net", "DOUBLE"],
      ["main_net_5d", "DOUBLE"], ["main_net_10d", "DOUBLE"], ["main_net_20d", "DOUBLE"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  index_membership: {
    schemaVersion: 1,
    keyColumns: ["index_code", "snapshot_date", "code", "source"],
    dateColumn: "snapshot_date",
    columns: [
      ["index_code", "VARCHAR"], ["snapshot_date", "DATE"], ["code", "VARCHAR"], ["name", "VARCHAR"], ["weight_pct", "DOUBLE"],
      ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  etf_daily: {
    schemaVersion: 1,
    keyColumns: ["code", "trade_date", "source"],
    dateColumn: "trade_date",
    columns: [
      ["code", "VARCHAR"], ["trade_date", "DATE"], ["open", "DOUBLE"], ["high", "DOUBLE"], ["low", "DOUBLE"], ["close", "DOUBLE"],
      ["volume", "DOUBLE"], ["amount", "DOUBLE"], ["unit_nav", "DOUBLE"], ["accumulated_nav", "DOUBLE"], ["daily_return_pct", "DOUBLE"],
      ["premium_discount_pct", "DOUBLE"], ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  etf_holdings: {
    schemaVersion: 1,
    keyColumns: ["code", "snapshot_date", "security_code", "market_code", "source"],
    dateColumn: "snapshot_date",
    columns: [
      ["code", "VARCHAR"], ["snapshot_date", "DATE"], ["security_code", "VARCHAR"], ["security_name", "VARCHAR"], ["market_code", "VARCHAR"],
      ["quantity", "DOUBLE"], ["latest_price", "DOUBLE"], ["currency", "VARCHAR"], ["fx_rate", "DOUBLE"], ["market_value", "DOUBLE"],
      ["valuation_method", "VARCHAR"], ["weight_pct", "DOUBLE"], ["source", "VARCHAR"], ["authorization", "VARCHAR"],
      ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  index_daily: {
    schemaVersion: 1,
    keyColumns: ["index_code", "trade_date", "source"],
    dateColumn: "trade_date",
    columns: [
      ["index_code", "VARCHAR"], ["trade_date", "DATE"], ["open", "DOUBLE"], ["high", "DOUBLE"], ["low", "DOUBLE"], ["close", "DOUBLE"],
      ["volume", "DOUBLE"], ["source", "VARCHAR"], ["authorization", "VARCHAR"], ["authorization_ref", "VARCHAR"],
      ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  fundamentals_pit: {
    schemaVersion: 1,
    keyColumns: ["code", "report_period", "metric", "statement_type", "source"],
    dateColumn: "report_period",
    columns: [
      ["code", "VARCHAR"], ["report_period", "DATE"], ["announcement_date", "DATE"], ["metric", "VARCHAR"], ["value", "DOUBLE"],
      ["unit", "VARCHAR"], ["statement_type", "VARCHAR"], ["source", "VARCHAR"], ["authorization", "VARCHAR"],
      ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
  events: {
    schemaVersion: 1,
    keyColumns: ["event_type", "event_date", "code", "event_key", "source"],
    dateColumn: "event_date",
    columns: [
      ["event_type", "VARCHAR"], ["event_subtype", "VARCHAR"], ["event_key", "VARCHAR"],
      ["code", "VARCHAR"], ["event_date", "DATE"], ["effective_date", "DATE"],
      ["announcement_date", "DATE"], ["status", "VARCHAR"], ["direction", "VARCHAR"],
      ["value", "DOUBLE"], ["unit", "VARCHAR"], ["reason", "VARCHAR"],
      ["limit_up", "DOUBLE"], ["limit_down", "DOUBLE"], ["tradable", "BOOLEAN"],
      ["raw_capability", "VARCHAR"], ["source", "VARCHAR"], ["authorization", "VARCHAR"],
      ["authorization_ref", "VARCHAR"], ["fetched_at", "TIMESTAMP"], ["revision", "BIGINT"],
    ],
  },
};

function defaultLakeDir() {
  return process.env.ACADEMIC_QUANT_LAKE_DIR
    ? path.resolve(process.env.ACADEMIC_QUANT_LAKE_DIR)
    : path.join(ROOT, "data-lake");
}

function sqlPath(p) {
  return `'${String(p).replace(/'/g, "''")}'`;
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function sha256(data) {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function nowIso(now) {
  return now && now().toISOString ? now().toISOString() : new Date().toISOString();
}

function manifestPath(lakeDir) {
  return path.join(lakeDir, "manifest.json");
}

function loadManifest(lakeDir) {
  const file = manifestPath(lakeDir);
  if (!fs.existsSync(file)) return { version: LAKE_VERSION, layout_version: 2, snapshot_id: null, updated_at: null, datasets: {}, snapshots: {} };
  let m;
  try { m = JSON.parse(fs.readFileSync(file, "utf8")); } catch (err) { throw new Error(`无法解析量化湖 manifest：${err.message}`); }
  if (!m || typeof m !== "object" || !m.datasets || typeof m.datasets !== "object") throw new Error("量化湖 manifest 结构不合法");
  if (!m.snapshots || typeof m.snapshots !== "object") m.snapshots = {};
  return m;
}

function saveManifest(lakeDir, manifest) {
  fs.mkdirSync(lakeDir, { recursive: true });
  const file = manifestPath(lakeDir);
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

function datasetSpec(dataset) {
  const spec = DATASETS[dataset];
  if (!spec) throw new Error(`未知量化湖 dataset：${dataset}（允许：${Object.keys(DATASETS).join(", ")}）`);
  return spec;
}

function normalizeTimestamp(v) {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString().replace("T", " ").replace("Z", "");
  const s = String(v);
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().replace("T", " ").replace("Z", "");
  return s;
}

function normalizeCell(type, v) {
  if (v === null || v === undefined) return null;
  if (type === "VARCHAR") return String(v);
  if (v === "") return null;
  if (type === "DATE") {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v).slice(0, 10);
  }
  if (type === "TIMESTAMP") return normalizeTimestamp(v);
  if (type === "BOOLEAN") {
    if (typeof v === "boolean") return v ? "true" : "false";
    const s = String(v).trim().toLowerCase();
    if (["true", "1", "yes", "y", "on"].includes(s)) return "true";
    if (["false", "0", "no", "n", "off"].includes(s)) return "false";
    return null;
  }
  if (type === "DOUBLE" || type === "INTEGER" || type === "BIGINT") {
    const n = Number(v);
    return Number.isFinite(n) ? String(v) : null;
  }
  return String(v);
}

function castExpr(col, type, sourceCol) {
  const c = sourceCol || quoteIdent(col);
  if (type === "VARCHAR") return `${c} AS ${quoteIdent(col)}`;
  if (type === "DATE") return `TRY_CAST(NULLIF(${c}, '') AS DATE) AS ${quoteIdent(col)}`;
  if (type === "TIMESTAMP") return `TRY_CAST(NULLIF(${c}, '') AS TIMESTAMP) AS ${quoteIdent(col)}`;
  if (type === "BOOLEAN") return `TRY_CAST(NULLIF(${c}, '') AS BOOLEAN) AS ${quoteIdent(col)}`;
  return `TRY_CAST(NULLIF(${c}, '') AS ${type}) AS ${quoteIdent(col)}`;
}

function canonicalizeRows(dataset, rows) {
  const spec = datasetSpec(dataset);
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const input = rows[i];
    if (!input || typeof input !== "object") throw new Error(`${dataset} 第 ${i + 1} 行不是对象`);
    const row = {};
    for (const [name, type] of spec.columns) row[name] = normalizeCell(type, input[name]);
    for (const keyCol of spec.keyColumns) {
      if (row[keyCol] === null || row[keyCol] === "") throw new Error(`${dataset} 第 ${i + 1} 行缺少主键字段 ${keyCol}`);
    }
    if (row.source === "synthetic" || row.authorization !== "open-licensed") {
      throw new Error(`${dataset} 第 ${i + 1} 行必须为 open-licensed 真实数据（synthetic 不得进入正式量化湖）`);
    }
    const ref = typeof row.authorization_ref === "string" ? row.authorization_ref.trim().replace(/\\/g, "/") : "";
    if (!ref || ref.includes("..") || !ref.startsWith("licenses/")) {
      throw new Error(`${dataset} 第 ${i + 1} 行缺少指向项目 licenses/ 的 authorization_ref`);
    }
    if (!fs.existsSync(path.resolve(ROOT, ref))) {
      throw new Error(`${dataset} 第 ${i + 1} 行 authorization_ref 指向的许可文件不存在：${ref}`);
    }
    const key = spec.keyColumns.map((k) => row[k]).join("\u001f");
    if (seen.has(key)) throw new Error(`${dataset} 主键重复：${key.replace(/\u001f/g, "|")}`);
    seen.add(key);
    out.push(row);
  }
  out.sort((a, b) => {
    for (const k of spec.keyColumns) {
      const c = String(a[k]).localeCompare(String(b[k]));
      if (c !== 0) return c;
    }
    return 0;
  });
  return out;
}

function stageTableSql(dataset) {
  const spec = datasetSpec(dataset);
  return `CREATE TABLE stage (__year VARCHAR, ${spec.columns.map(([name]) => `${quoteIdent(name)} VARCHAR`).join(", ")})`;
}

async function writeParquetVersion(lakeDir, dataset, rows, spec, version, contentHash, rootName = "parquet") {
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 引擎不可用（缺少 @duckdb/node-api 或被 ACADEMIC_READ_MODEL=off 关闭）");
  const rootNameSafe = rootName === "parts" ? "parts" : "parquet";
  const versionDir = path.join(lakeDir, rootNameSafe, dataset, version);
  fs.mkdirSync(versionDir, { recursive: true });
  const groups = new Map();
  for (const row of rows) {
    let year = "all";
    if (spec.dateColumn) {
      const dv = row[spec.dateColumn];
      year = /^\d{4}/.test(String(dv || "")) ? String(dv).slice(0, 4) : "unknown";
    }
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year).push(row);
  }
  const instance = await duck.DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  const files = [];
  try {
    await conn.run(stageTableSql(dataset));
    const appender = await conn.createAppender("stage");
    for (const row of rows) {
      let year = "all";
      if (spec.dateColumn) year = /^\d{4}/.test(String(row[spec.dateColumn] || "")) ? String(row[spec.dateColumn]).slice(0, 4) : "unknown";
      appender.appendVarchar(year);
      for (const [name] of spec.columns) {
        const v = row[name];
        if (v === null || v === undefined) appender.appendNull(); else appender.appendVarchar(String(v));
      }
      appender.endRow();
    }
    appender.flushSync();
    appender.closeSync();
    for (const [year, groupRows] of groups.entries()) {
      const yearDir = path.join(versionDir, `year=${year}`);
      fs.mkdirSync(yearDir, { recursive: true });
      const rel = path.join(rootNameSafe, dataset, version, `year=${year}`, "part-000.parquet").replace(/\\/g, "/");
      const abs = path.join(lakeDir, rel);
      const selectCols = spec.columns.map(([name, type]) => castExpr(name, type, quoteIdent(name))).join(", ");
      await conn.run(`COPY (SELECT ${selectCols} FROM stage WHERE __year = ${sqlPath(year)}) TO ${sqlPath(abs)} (FORMAT PARQUET, COMPRESSION ZSTD)`);
      const countRes = await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM read_parquet(${sqlPath(abs)})`);
      const count = Number(countRes.getRowObjects()[0].n);
      if (count !== groupRows.length) throw new Error(`${dataset} ${year} 行数不一致：写入 ${groupRows.length}，Parquet 实际 ${count}`);
      files.push({ file: rel, rows: groupRows.length, bytes: fs.statSync(abs).size, sha256: sha256(fs.readFileSync(abs)), year });
    }
  } finally {
    try { conn.closeSync(); } catch (e) { /* ignore */ }
    try { instance.closeSync(); } catch (e) { /* ignore */ }
  }
  files.sort((a, b) => a.file.localeCompare(b.file));
  return files;
}

/** 记录 manifest 当前指针的不可变逻辑快照；不复制文件。 */
function recordActiveSnapshot(manifest) {
  if (!manifest || !manifest.snapshot_id) return;
  if (!manifest.snapshots || typeof manifest.snapshots !== "object") manifest.snapshots = {};
  const snapshotId = manifest.snapshot_id;
  const datasets = {};
  for (const [dataset, ds] of Object.entries(manifest.datasets || {})) {
    if (Array.isArray(ds.parts)) {
      datasets[dataset] = { part_ids: ds.parts.map((p) => p.id), rows: ds.rows, schema_version: ds.schema_version };
    } else if (ds.active_version) {
      datasets[dataset] = { active_version: ds.active_version, rows: ds.rows, schema_version: ds.schema_version };
    }
  }
  if (Object.keys(datasets).length) {
    manifest.snapshots[snapshotId] = { snapshot_id: snapshotId, created_at: manifest.updated_at || null, datasets };
  }
}

/**
 * 写入不可变数据集版本。内容未变化则复用 active version（written=false）；否则新版本目录+原子 manifest。
 * rows 必须包含完整的 provenance；synthetic 行被拒绝（测试请使用 open-licensed 假数据并明确 authorization_ref）。
 */
async function writeDatasetVersion(lakeDir, dataset, rows, options) {
  const o = options || {};
  const spec = datasetSpec(dataset);
  const normalized = canonicalizeRows(dataset, Array.isArray(rows) ? rows : []);
  const contentHash = sha256(JSON.stringify(normalized));
  const manifest = o.manifest || loadManifest(lakeDir);
  const prior = manifest.datasets[dataset];
  if (!o.force && prior && prior.content_hash === contentHash && prior.active_version) {
    return { written: false, reason: "unchanged", dataset, version: prior.active_version, rows: prior.rows, content_hash: contentHash, snapshot_id: manifest.snapshot_id };
  }
  if (normalized.length === 0) return { written: false, reason: "empty", dataset, rows: 0, content_hash: contentHash, snapshot_id: manifest.snapshot_id };
  const priorVersions = (prior && Array.isArray(prior.versions)) ? prior.versions.slice() : [];
  const version = `v${String(priorVersions.length + 1).padStart(4, "0")}-${contentHash.slice(0, 8)}`;
  const files = await writeParquetVersion(lakeDir, dataset, normalized, spec, version, contentHash);
  const createdAt = nowIso(o.now);
  const versionInfo = { version, content_hash: contentHash, rows: normalized.length, schema_version: spec.schemaVersion, created_at: createdAt, files };
  const coverage = Array.isArray(o.coverage) ? o.coverage : (prior && Array.isArray(prior.coverage) ? prior.coverage : []);
  recordActiveSnapshot(manifest);
  manifest.version = LAKE_VERSION;
  manifest.layout_version = 2;
  manifest.updated_at = createdAt;
  manifest.snapshot_id = `snap-${createdAt.replace(/[-:.]/g, "").replace("T", "-").replace("Z", "")}-${contentHash.slice(0, 8)}`;
  manifest.datasets[dataset] = {
    schema_version: spec.schemaVersion, active_version: version, rows: normalized.length, content_hash: contentHash,
    key_columns: spec.keyColumns, date_column: spec.dateColumn || null, files, versions: [...priorVersions, versionInfo], coverage,
    updated_at: createdAt,
  };
  recordActiveSnapshot(manifest);
  if (!o.noSave) saveManifest(lakeDir, manifest);
  return { written: true, dataset, version, rows: normalized.length, files, content_hash: contentHash, snapshot_id: manifest.snapshot_id };
}

/**
 * 追加一个不可变数据部件。用于大历史回填：新发布只引用旧部件 + 新部件，不重写旧文件。
 * 部件用于按证券/日期段互不重叠的增量；同一键的修订应走新版本全量重建或在查询视图去重，
 * 当前入口在写入前拒绝批内重复，verify 会拒绝任何跨部件重复。
 */
async function addDatasetPart(lakeDir, dataset, rows, options) {
  const o = options || {};
  const spec = datasetSpec(dataset);
  const normalized = canonicalizeRows(dataset, Array.isArray(rows) ? rows : []);
  if (normalized.length === 0) return { written: false, reason: "empty", dataset, rows: 0, snapshot_id: loadManifest(lakeDir).snapshot_id };
  const manifest = o.manifest || loadManifest(lakeDir);
  const prior = manifest.datasets[dataset];
  const priorParts = prior && Array.isArray(prior.parts) ? prior.parts.slice() : [];
  const partHash = sha256(JSON.stringify(normalized));
  const seq = priorParts.length + 1;
  let version = `p${String(seq).padStart(5, "0")}-${partHash.slice(0, 8)}`;
  if (priorParts.some((p) => p.version === version) || fs.existsSync(path.join(lakeDir, "parts", dataset, version))) {
    version = `${version}-${crypto.randomBytes(3).toString("hex")}`;
  }
  const files = await writeParquetVersion(lakeDir, dataset, normalized, spec, version, partHash, "parts");
  const createdAt = nowIso(o.now);
  const part = {
    id: `${dataset}:${version}`, version, content_hash: partHash, rows: normalized.length,
    schema_version: spec.schemaVersion, created_at: createdAt, files,
  };
  const parts = [...priorParts, part];
  const totalRows = parts.reduce((n, p) => n + p.rows, 0);
  const aggregateHash = sha256(parts.map((p) => p.content_hash).join("|"));
  const allFiles = parts.flatMap((p) => p.files || []);
  const coverage = [...((prior && Array.isArray(prior.coverage) ? prior.coverage : []).slice()), ...(Array.isArray(o.coverage) ? o.coverage : [])];
  recordActiveSnapshot(manifest);
  manifest.version = LAKE_VERSION;
  manifest.layout_version = 2;
  manifest.updated_at = createdAt;
  manifest.snapshot_id = `snap-${createdAt.replace(/[-:.]/g, "").replace("T", "-").replace("Z", "")}-${aggregateHash.slice(0, 8)}`;
  manifest.datasets[dataset] = {
    schema_version: spec.schemaVersion, storage_mode: "parts", active_version: "parts-v2",
    rows: totalRows, content_hash: aggregateHash, key_columns: spec.keyColumns, date_column: spec.dateColumn || null,
    files: allFiles, versions: prior && Array.isArray(prior.versions) ? prior.versions : [],
    parts, coverage, updated_at: createdAt,
  };
  recordActiveSnapshot(manifest);
  if (!o.noSave) saveManifest(lakeDir, manifest);
  return {
    written: true, dataset, version, part_id: part.id, parts: parts.length, rows: totalRows,
    added_rows: normalized.length, files, content_hash: aggregateHash, snapshot_id: manifest.snapshot_id,
  };
}

/** 追加“已请求检查、但没有产生数据行”的覆盖区间（如区间内无上市日）；不改变行数或数据文件。 */
function addDatasetCoverage(lakeDir, dataset, entries, options) {
  const o = options || {};
  datasetSpec(dataset);
  if (!Array.isArray(entries) || !entries.length) return { updated: false, dataset };
  const manifest = o.manifest || loadManifest(lakeDir);
  const ds = manifest.datasets[dataset];
  if (!ds) throw new Error(`${dataset} 尚无数据集元数据，不能只记录空覆盖`);
  ds.coverage = [...(Array.isArray(ds.coverage) ? ds.coverage : []), ...entries];
  ds.updated_at = nowIso(o.now);
  manifest.updated_at = ds.updated_at;
  if (!o.noSave) saveManifest(lakeDir, manifest);
  return { updated: true, dataset, coverage_entries: ds.coverage.length };
}

function activeFiles(lakeDir, dataset, manifest) {
  const m = manifest || loadManifest(lakeDir);
  const ds = m.datasets[dataset];
  if (!ds) return [];
  if (Array.isArray(ds.parts)) {
    return ds.parts.flatMap((p) => (p.files || []).map((f) => path.resolve(lakeDir, String(f.file || ""))));
  }
  if (!ds.active_version) return [];
  return (ds.files || []).map((f) => path.resolve(lakeDir, String(f.file || "")));
}

async function readDatasetRows(lakeDir, dataset, options) {
  const o = options || {};
  const spec = datasetSpec(dataset);
  const manifest = o.manifest || loadManifest(lakeDir);
  const files = activeFiles(lakeDir, dataset, manifest);
  if (!files.length) return [];
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 引擎不可用");
  const instance = await duck.DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  try {
    const r = await conn.runAndReadAll(`SELECT * FROM read_parquet([${files.map(sqlPath).join(", ")}])`);
    const jsRows = r.getRowObjectsJS();
    return jsRows.map((row) => {
      const out = {};
      for (const [name, type] of spec.columns) {
        const v = row[name];
        if (v === null || v === undefined) out[name] = null;
        else if (type === "DATE" && v instanceof Date) out[name] = v.toISOString().slice(0, 10);
        else if (type === "TIMESTAMP" && v instanceof Date) out[name] = v.toISOString();
        else if (typeof v === "bigint") out[name] = Number(v);
        else out[name] = v;
      }
      return out;
    });
  } finally {
    try { conn.closeSync(); } catch (e) { /* ignore */ }
    try { instance.closeSync(); } catch (e) { /* ignore */ }
  }
}

async function verifyLake(lakeDir, options) {
  const o = options || {};
  const dir = path.resolve(lakeDir || defaultLakeDir());
  const errors = [];
  let manifest;
  try { manifest = loadManifest(dir); } catch (err) { return { ok: false, errors: [err.message], datasets: {} }; }
  if (!manifest.snapshot_id) errors.push("manifest 尚无 snapshot_id（lake 为空）");
  const datasets = {};
  const duck = loadDuckDb();
  if (!duck) return { ok: false, errors: ["DuckDB 引擎不可用"], datasets: {} };
  const instance = await duck.DuckDBInstance.create(":memory:");
  const conn = await instance.connect();
  try {
    for (const [dataset, ds] of Object.entries(manifest.datasets || {})) {
      if (!DATASETS[dataset]) { errors.push(`manifest 含未知 dataset：${dataset}`); continue; }
      const spec = DATASETS[dataset];
      if (Array.isArray(ds.parts)) {
        let totalRows = 0;
        const seenVersions = new Set();
        const partFiles = [];
        for (const part of ds.parts) {
          if (!part || !part.version || seenVersions.has(part.version)) { errors.push(`${dataset}: 部件版本缺失或重复 ${part && part.version}`); continue; }
          seenVersions.add(part.version);
          let partRows = 0;
          for (const f of (part.files || [])) {
            const abs = path.resolve(dir, String(f.file || ""));
            const rel = path.relative(dir, abs);
            if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !rel.replace(/\\/g, "/").startsWith(`parts/${dataset}/`)) {
              errors.push(`${dataset}/${part.version}: 部件路径越界或不属于 parts 目录 ${f.file}`); continue;
            }
            partFiles.push(abs);
            if (!fs.existsSync(abs)) { errors.push(`${dataset}/${part.version}: 缺少部件文件 ${f.file}`); continue; }
            const buf = fs.readFileSync(abs);
            if (buf.length !== f.bytes) errors.push(`${dataset}/${part.version}: ${f.file} 字节数不符（manifest ${f.bytes}，实际 ${buf.length}）`);
            if (sha256(buf) !== f.sha256) errors.push(`${dataset}/${part.version}: ${f.file} sha256 不符`);
            try {
              const r = await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM read_parquet(${sqlPath(abs)})`);
              const n = Number(r.getRowObjects()[0].n);
              if (n !== f.rows) errors.push(`${dataset}/${part.version}: ${f.file} 行数不符（manifest ${f.rows}，实际 ${n}）`);
              partRows += n;
            } catch (err) {
              errors.push(`${dataset}/${part.version}: ${f.file} 无法作为 Parquet 读取（${err && err.message ? err.message.slice(0, 160) : String(err)}）`);
            }
          }
          if (partRows !== part.rows) errors.push(`${dataset}/${part.version}: 部件行数不符（manifest ${part.rows}，实际 ${partRows}）`);
          totalRows += partRows;
        }
        if (!partFiles.length) { errors.push(`${dataset}: parts 模式无部件文件`); continue; }
        if (totalRows !== ds.rows) errors.push(`${dataset}: active rows 不符（manifest ${ds.rows}，实际 ${totalRows}）`);
        const keyExpr = spec.keyColumns.map((k) => `COALESCE(CAST(${quoteIdent(k)} AS VARCHAR), '')`).join(" || '\u001f' || ");
        try {
          const dup = await conn.runAndReadAll(`SELECT COUNT(*) AS n, COUNT(DISTINCT ${keyExpr}) AS d FROM read_parquet([${partFiles.map(sqlPath).join(", ")}])`);
          const row = dup.getRowObjects()[0];
          if (Number(row.n) !== Number(row.d)) errors.push(`${dataset}: parts 主键重复（${Number(row.n) - Number(row.d)} 行）；修订需生成去重新版本，不能静默覆盖`);
        } catch (err) {
          errors.push(`${dataset}: parts Parquet 无法读取（${err && err.message ? err.message.slice(0, 160) : String(err)}）`);
        }
        // 迁到 parts 后仍保留原整版历史文件，校验其不可变性（不计入 active 行数）。
        for (const ver of (Array.isArray(ds.versions) ? ds.versions : [])) {
          for (const f of (ver.files || [])) {
            const abs = path.resolve(dir, String(f.file || ""));
            if (!fs.existsSync(abs)) { errors.push(`${dataset}/${ver.version}: 缺少历史文件 ${f.file}`); continue; }
            const buf = fs.readFileSync(abs);
            if (buf.length !== f.bytes || sha256(buf) !== f.sha256) errors.push(`${dataset}/${ver.version}: 历史文件字节数或 sha256 不符 ${f.file}`);
          }
        }
        datasets[dataset] = { active_version: "parts-v2", storage_mode: "parts", rows: ds.rows, files: partFiles.length, parts: ds.parts.length };
        continue;
      }
      let totalRows = 0;
      const versions = Array.isArray(ds.versions) && ds.versions.length ? ds.versions : [{ version: ds.active_version, files: ds.files }];
      for (const ver of versions) {
        for (const f of (ver.files || [])) {
          const abs = path.resolve(dir, String(f.file || ""));
          const rel = path.relative(dir, abs);
          if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) { errors.push(`${dataset}/${ver.version}: 文件路径越界 ${f.file}`); continue; }
          if (!fs.existsSync(abs)) { errors.push(`${dataset}/${ver.version}: 缺少文件 ${f.file}`); continue; }
          const buf = fs.readFileSync(abs);
          if (buf.length !== f.bytes) errors.push(`${dataset}/${ver.version}: ${f.file} 字节数不符（manifest ${f.bytes}，实际 ${buf.length}）`);
          if (sha256(buf) !== f.sha256) errors.push(`${dataset}/${ver.version}: ${f.file} sha256 不符`);
          try {
            const r = await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM read_parquet(${sqlPath(abs)})`);
            const n = Number(r.getRowObjects()[0].n);
            if (n !== f.rows) errors.push(`${dataset}/${ver.version}: ${f.file} 行数不符（manifest ${f.rows}，实际 ${n}）`);
            if (ver.version === ds.active_version) totalRows += n;
          } catch (err) {
            errors.push(`${dataset}/${ver.version}: ${f.file} 无法作为 Parquet 读取（${err && err.message ? err.message.slice(0, 160) : String(err)}）`);
          }
        }
      }
      const dsFiles = activeFiles(dir, dataset, manifest);
      if (!dsFiles.length) { errors.push(`${dataset}: active version 无文件`); continue; }
      if (totalRows !== ds.rows) errors.push(`${dataset}: active rows 不符（manifest ${ds.rows}，实际 ${totalRows}）`);
      const keyExpr = spec.keyColumns.map((k) => `COALESCE(CAST(${quoteIdent(k)} AS VARCHAR), '')`).join(" || '\u001f' || ");
      try {
        const dup = await conn.runAndReadAll(`SELECT COUNT(*) AS n, COUNT(DISTINCT ${keyExpr}) AS d FROM read_parquet([${dsFiles.map(sqlPath).join(", ")}])`);
        const row = dup.getRowObjects()[0];
        if (Number(row.n) !== Number(row.d)) errors.push(`${dataset}: 主键重复（${Number(row.n) - Number(row.d)} 行）`);
      } catch (err) {
        errors.push(`${dataset}: active Parquet 无法读取（${err && err.message ? err.message.slice(0, 160) : String(err)}）`);
      }
      datasets[dataset] = { active_version: ds.active_version, rows: ds.rows, files: dsFiles.length, versions: versions.length };
    }
  } finally {
    try { conn.closeSync(); } catch (e) { /* ignore */ }
    try { instance.closeSync(); } catch (e) { /* ignore */ }
  }
  return { ok: errors.length === 0, errors, snapshot_id: manifest.snapshot_id, datasets };
}

function snapshotPointerName(snapshotId) {
  const id = String(snapshotId || "");
  if (!/^snap-[A-Za-z0-9-]+$/.test(id)) return null;
  return `${id}.json`;
}

function currentQuantInfo(lakeDir, snapshotId) {
  try {
    const pointer = snapshotId
      ? (snapshotPointerName(snapshotId) ? path.join(lakeDir, "snapshots", snapshotPointerName(snapshotId)) : null)
      : path.join(lakeDir, "current.json");
    if (!pointer) return null;
    const info = JSON.parse(fs.readFileSync(pointer, "utf8"));
    if (!info || typeof info.file !== "string" || info.file.includes("/") || info.file.includes("\\") || info.file.includes("..")) return null;
    if (info.schema_version !== QUANT_SCHEMA_VERSION) return null;
    const file = path.join(lakeDir, info.file);
    if (!fs.existsSync(file)) return null;
    return { ...info, path: file, requested_snapshot_id: snapshotId || info.snapshot_id || null };
  } catch (err) {
    return null;
  }
}

async function buildQuantDb(lakeDir, options) {
  const o = options || {};
  const dir = path.resolve(lakeDir || defaultLakeDir());
  const verification = await verifyLake(dir, {});
  if (!verification.ok) throw new Error(`量化湖校验未通过：${verification.errors.slice(0, 10).join("；")}`);
  const manifest = loadManifest(dir);
  recordActiveSnapshot(manifest);
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 引擎不可用");
  const tmp = path.join(dir, `.quant-build-${process.pid}-${crypto.randomBytes(3).toString("hex")}.duckdb`);
  const instance = await duck.DuckDBInstance.create(tmp);
  const conn = await instance.connect();
  const builtAt = nowIso(o.now);
  const tables = {};
  try {
    for (const dataset of Object.keys(DATASETS)) {
      const ds = manifest.datasets[dataset];
      if (!ds || !ds.active_version) continue;
      const files = activeFiles(dir, dataset, manifest);
      if (!files.length) continue;
      await conn.run(`CREATE TABLE ${quoteIdent(dataset)} AS SELECT * FROM read_parquet([${files.map(sqlPath).join(", ")}])`);
      const n = Number((await conn.runAndReadAll(`SELECT COUNT(*) AS n FROM ${quoteIdent(dataset)}`)).getRowObjects()[0].n);
      tables[dataset] = { rows: n, active_version: ds.active_version, schema_version: ds.schema_version };
    }
    await conn.run("CREATE TABLE _meta (k VARCHAR, v VARCHAR)");
    const metaAppender = await conn.createAppender("_meta");
    for (const [k, v] of [["snapshot_id", manifest.snapshot_id || ""], ["built_at", builtAt], ["schema_version", String(QUANT_SCHEMA_VERSION)], ["datasets", JSON.stringify(tables)]]) {
      metaAppender.appendVarchar(k); metaAppender.appendVarchar(v); metaAppender.endRow();
    }
    metaAppender.flushSync();
    metaAppender.closeSync();
    if (Object.keys(tables).length === 0) throw new Error("量化湖尚无任何 active 数据集，无法构建 quant.duckdb");
  } finally {
    try { conn.closeSync(); } catch (e) { /* ignore */ }
    try { instance.closeSync(); } catch (e) { /* ignore */ }
  }
  const hash = sha256(`${manifest.snapshot_id}|${JSON.stringify(tables)}`).slice(0, 12);
  const fileName = `quant-${hash}-v${QUANT_SCHEMA_VERSION}.duckdb`;
  const finalPath = path.join(dir, fileName);
  if (fs.existsSync(finalPath)) { try { fs.unlinkSync(finalPath); } catch (e) { /* ignore */ } }
  let outName = fileName;
  try { fs.renameSync(tmp, finalPath); } catch (err) {
    outName = `quant-${hash}-v${QUANT_SCHEMA_VERSION}-${crypto.randomBytes(3).toString("hex")}.duckdb`;
    fs.renameSync(tmp, path.join(dir, outName));
  }
  const outPath = path.join(dir, outName);
  const info = {
    schema_version: QUANT_SCHEMA_VERSION, snapshot_id: manifest.snapshot_id, file: outName,
    built_at: builtAt, bytes: fs.statSync(outPath).size, datasets: tables,
  };
  // 快照索引只保存可复现的派生读模型指针；旧 quant-*.duckdb 不自动删除，
  // 这样并发请求仍能按 snapshot_id 读取旧快照。
  const snapDir = path.join(dir, "snapshots");
  fs.mkdirSync(snapDir, { recursive: true });
  const snapName = snapshotPointerName(manifest.snapshot_id);
  if (snapName) {
    const snapPointer = path.join(snapDir, snapName);
    const tmpSnap = `${snapPointer}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
    fs.writeFileSync(tmpSnap, JSON.stringify({ ...info, created_at: builtAt }, null, 2) + "\n", "utf8");
    fs.renameSync(tmpSnap, snapPointer);
  }
  // 如果已有 current.json 指向旧快照，manifest 中已保留旧快照元数据与会话中的旧文件。
  saveManifest(dir, manifest);
  const pointer = path.join(dir, "current.json");
  const tmpPointer = `${pointer}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPointer, JSON.stringify(info, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPointer, pointer);
  return { ...info, path: outPath };
}

function stripSqlCommentsAndLiterals(sql) {
  let out = "";
  let quote = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      if (ch === quote) {
        if (sql[i + 1] === quote) { i++; continue; }
        quote = null;
      }
      out += " ";
    } else if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += " ";
    } else if (ch === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end < 0) throw new Error("SQL 注释未闭合");
      i = end + 1;
      out += " ";
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += " ";
    } else out += ch;
  }
  if (quote) throw new Error("SQL 字符串未闭合");
  return out;
}

function stripLeadingSqlComments(sql) {
  let s = String(sql);
  for (;;) {
    const t = s.trimStart();
    if (t.startsWith("--")) {
      const nl = t.indexOf("\n");
      if (nl < 0) return "";
      s = t.slice(nl + 1);
    } else if (t.startsWith("/*")) {
      const end = t.indexOf("*/");
      if (end < 0) throw new Error("SQL 注释未闭合");
      s = t.slice(end + 2);
    } else {
      return t;
    }
  }
}

function validateQuantSql(sql) {
  if (typeof sql !== "string" || !sql.trim()) throw new Error("SQL 不能为空");
  let q = stripLeadingSqlComments(sql).trim();
  if (q.endsWith(";")) q = q.slice(0, -1).trim();
  if (q.includes(";")) throw new Error("只允许单条 SELECT/WITH 查询");
  if (!/^(select|with)\b/i.test(q)) throw new Error("只允许 SELECT/WITH 只读查询");
  const stripped = stripSqlCommentsAndLiterals(q);
  if (/\b(insert|update|delete|create|drop|alter|attach|detach|copy|export|import|pragma|install|load|call|vacuum|checkpoint|replace|merge|truncate|read_parquet|read_csv|read_csv_auto|read_json|read_json_auto|read_text|read_blob|parquet_scan|glob)\b/i.test(stripped)) {
    throw new Error("查询包含被禁止的写入/外部访问关键字");
  }
  return q;
}

function normalizeQueryRows(result) {
  const columns = result.columnNames();
  const rows = result.getRowObjectsJS().map((row) => {
    const out = {};
    for (const col of columns) {
      const v = row[col];
      if (typeof v === "bigint") out[col] = (v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER)) ? Number(v) : v.toString();
      else if (v instanceof Date) out[col] = v.toISOString();
      else out[col] = v;
    }
    return out;
  });
  return { columns, rows };
}

async function queryQuantDb(lakeDir, sql, options) {
  const o = options || {};
  const dir = path.resolve(lakeDir || defaultLakeDir());
  const info = currentQuantInfo(dir, o.snapshotId || null);
  if (!info) throw new Error(o.snapshotId
    ? `快照 ${o.snapshotId} 没有可读的 quant.duckdb 构建物`
    : "quant.duckdb 尚未构建或 current.json 无效；请先运行 node tools/quant_build.js");
  const q = validateQuantSql(sql);
  const maxRows = Number.isInteger(o.maxRows) && o.maxRows > 0 ? o.maxRows : 10000;
  const duck = loadDuckDb();
  if (!duck) throw new Error("DuckDB 引擎不可用");
  const instance = await duck.DuckDBInstance.create(info.path, { access_mode: "READ_ONLY" });
  const conn = await instance.connect();
  try {
    try { await conn.run("SET enable_external_access = false"); } catch (err) { /* 旧版本/只读连接不支持时保持只读连接；语句校验仍阻止外部访问关键字 */ }
    const wrapped = `SELECT * FROM (${q}) AS _q LIMIT ${maxRows + 1}`;
    const result = await conn.runAndReadAll(wrapped);
    const normalized = normalizeQueryRows(result);
    const truncated = normalized.rows.length > maxRows;
    const rows = truncated ? normalized.rows.slice(0, maxRows) : normalized.rows;
    return { ok: true, ok_sql: true, snapshot_id: info.snapshot_id, columns: normalized.columns, rows, returned: rows.length, truncated, max_rows: maxRows };
  } finally {
    try { conn.closeSync(); } catch (e) { /* ignore */ }
    try { instance.closeSync(); } catch (e) { /* ignore */ }
  }
}

function provenanceFromRecord(rec) {
  return {
    source: rec.source, authorization: rec.authorization,
    authorization_ref: rec.authorization_ref || rec.authorizationRef || null,
    fetched_at: rec.archived_at || new Date().toISOString(),
  };
}

/** 从只读归档抽取 Phase 1 参考数据集（不写 data/）。bars_daily_raw 由于 archive kline 复权口径不显式，不在此转换。 */
function collectFromArchive(dataDir, datasets) {
  const archive = new LocalArchive(dataDir, { readOnly: true });
  const out = {};
  const isOpen = (rec) => rec.authorization === "open-licensed" && typeof rec.authorization_ref === "string" && rec.authorization_ref.trim();
  const numOrNull = (v) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const isoDate = (v) => {
    const s = String(v || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  };
  const announcementDateOf = (v) => {
    for (const k of ["announcement_date", "announce_date", "announceDate", "info_pub_date", "publish_date", "pub_date", "notice_date", "公告日期"]) {
      const d = isoDate(v && v[k]);
      if (d) return d;
    }
    return null;
  };
  const collectLatest = (map, key, row, rec) => {
    const prev = map.get(key);
    if (!prev || String(rec.archived_at || "") >= String(prev._archived_at || "")) {
      map.set(key, { ...row, _archived_at: rec.archived_at || "" });
    }
  };
  for (const dataset of datasets) {
    if (dataset === "trade_calendar") {
      const byDate = new Map();
      for (const rec of archive.read("tradeCalendar")) {
        const v = rec.value || {};
        if (!rec.authorization || rec.authorization === "synthetic") continue; // 正式量化湖不接受 synthetic
        const date = String(v.date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const prev = byDate.get(date);
        if (!prev || String(rec.archived_at || "") >= String(prev.archived_at || "")) {
          byDate.set(date, {
            exchange: "CN", date, is_open: v.is_open, is_last_of_week: v.is_last_of_week,
            is_last_of_month: v.is_last_of_month, is_last_of_quarter: v.is_last_of_quarter, is_last_of_year: v.is_last_of_year,
            ...provenanceFromRecord(rec), revision: 0, _archived_at: rec.archived_at || "",
          });
        }
      }
      out[dataset] = Array.from(byDate.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "instruments") {
      const byCode = new Map();
      for (const cap of ["companyProfile", "stockList"]) {
        for (const rec of archive.read(cap)) {
          if (!rec.authorization || rec.authorization === "synthetic") continue;
          const v = rec.value || {};
          const code = String(v.code || "").toLowerCase();
          if (!code) continue;
          const prev = byCode.get(code);
          if (!prev || String(rec.archived_at || "") >= String(prev.archived_at || "")) {
            const prefix = code.slice(0, 2);
            byCode.set(code, {
              code, name: v.short_name || v.name || null, asset_type: "stock",
              exchange: prefix === "sh" ? "SSE" : prefix === "sz" ? "SZSE" : prefix === "bj" ? "BSE" : null,
              board: v.board || null, list_date: v.listed_date || v.listedDate || null, delist_date: v.delisted_date || v.delistedDate || null,
              status: v.listing_status || "listed", industry: v.industry || null,
              ...provenanceFromRecord(rec), revision: 0, _archived_at: rec.archived_at || "",
            });
          }
        }
      }
      out[dataset] = Array.from(byCode.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "bars_daily_raw") {
      throw new Error("bars_daily_raw 需从 provider 显式 --provider baostock 回填（archive kline 复权口径不显式，不能冒充不复权原始日线）");
    } else if (dataset === "macro_obs") {
      const map = new Map();
      for (const rec of archive.read("macro")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const indicator = String(v.indicator || "").trim();
        const period = String(v.period || "").trim();
        if (!indicator || !period) continue;
        const value = numOrNull(v.value);
        if (value === null) continue;
        const key = `${indicator}\u001f${period}\u001f${rec.source}`;
        collectLatest(map, key, {
          indicator, period, value, unit: v.unit || null, indicator_name: v.indicator_name || null,
          attribution: v.attribution || null, ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "valuation_daily") {
      const map = new Map();
      for (const rec of archive.read("valuation")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || String(rec.key || "").split("|")[0] || "").toLowerCase();
        const tradeDate = isoDate(v.date);
        const indicator = String(v.indicator || "");
        const value = numOrNull(v.value);
        if (!code || !tradeDate || !indicator || value === null) continue;
        const key = `${code}\u001f${tradeDate}\u001f${indicator}\u001f${rec.source}`;
        collectLatest(map, key, {
          code, trade_date: tradeDate, indicator, value, unit: v.unit || null,
          ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "index_membership") {
      const map = new Map();
      for (const rec of archive.read("indexMembership")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const indexCode = String(v.index_code || "");
        const code = String(v.code || "");
        const snapshotDate = isoDate(v.trade_date);
        if (!indexCode || !code || !snapshotDate) continue;
        const key = `${indexCode}\u001f${snapshotDate}\u001f${code}\u001f${rec.source}`;
        collectLatest(map, key, {
          index_code: indexCode, snapshot_date: snapshotDate, code, name: v.name || null,
          weight_pct: numOrNull(v.weight_pct), ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      for (const rec of archive.read("indexConstituent")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const indexCode = String(v.index_code || "");
        const code = String(v.code || "");
        const snapshotDate = isoDate(rec.archived_at);
        if (!indexCode || !code || !snapshotDate) continue;
        const key = `${indexCode}\u001f${snapshotDate}\u001f${code}\u001f${rec.source}`;
        collectLatest(map, key, {
          index_code: indexCode, snapshot_date: snapshotDate, code, name: v.name || null,
          weight_pct: numOrNull(v.weight_pct), ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "etf_daily") {
      const map = new Map();
      for (const rec of archive.read("etfKlineHistory")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || "").toLowerCase();
        const tradeDate = isoDate(v.time);
        const close = numOrNull(v.close);
        if (!code || !tradeDate || close === null) continue;
        const key = `${code}\u001f${tradeDate}\u001f${rec.source}`;
        collectLatest(map, key, {
          code, trade_date: tradeDate, open: numOrNull(v.open), high: numOrNull(v.high), low: numOrNull(v.low), close,
          volume: numOrNull(v.volume), amount: numOrNull(v.amount), unit_nav: null, accumulated_nav: null,
          daily_return_pct: null, premium_discount_pct: null, ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      const navByKey = new Map();
      for (const rec of archive.read("etfNavHistory")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || "").toLowerCase();
        const date = isoDate(v.date);
        const unitNav = numOrNull(v.unit_nav);
        if (!code || !date || unitNav === null) continue;
        const key = `${code}\u001f${date}`;
        const prev = navByKey.get(key);
        if (!prev || String(rec.archived_at || "") >= String(prev._archived_at || "")) {
          navByKey.set(key, { unit_nav: unitNav, accumulated_nav: numOrNull(v.accumulated_nav), daily_return_pct: numOrNull(v.daily_return_pct), _archived_at: rec.archived_at || "" });
        }
      }
      for (const [key, row] of map) {
        const [code, date] = key.split("\u001f");
        const nav = navByKey.get(`${code}\u001f${date}`);
        if (!nav) continue;
        row.unit_nav = nav.unit_nav;
        row.accumulated_nav = nav.accumulated_nav;
        row.daily_return_pct = nav.daily_return_pct;
        row.premium_discount_pct = row.close > 0 && nav.unit_nav > 0 ? Math.round((row.close / nav.unit_nav - 1) * 100 * 1e6) / 1e6 : null;
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "etf_holdings") {
      const map = new Map();
      for (const rec of archive.read("etfHoldingsDetail")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || "").toLowerCase();
        const snapshotDate = isoDate(rec.archived_at);
        const securityCode = String(v.security_code || "").trim();
        const marketCode = String(v.market_code || "").trim();
        if (!code || !snapshotDate || !securityCode) continue;
        const key = `${code}\u001f${snapshotDate}\u001f${securityCode}\u001f${marketCode}\u001f${rec.source}`;
        collectLatest(map, key, {
          code, snapshot_date: snapshotDate, security_code: securityCode, security_name: v.security_name || null, market_code: marketCode || null,
          quantity: numOrNull(v.quantity), latest_price: numOrNull(v.latest_price), currency: v.currency || null, fx_rate: numOrNull(v.fx_rate),
          market_value: numOrNull(v.market_value), valuation_method: v.valuation_method || null, weight_pct: numOrNull(v.weight_pct),
          ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "index_daily") {
      const map = new Map();
      for (const rec of archive.read("indexKline")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const indexCode = String(v.index_code || v.code || (rec.params && rec.params.code) || "").toLowerCase();
        const tradeDate = isoDate(v.time || v.date);
        const close = numOrNull(v.close);
        if (!indexCode || !tradeDate || close === null) continue;
        const key = `${indexCode}\u001f${tradeDate}\u001f${rec.source}`;
        collectLatest(map, key, {
          index_code: indexCode, trade_date: tradeDate, open: numOrNull(v.open), high: numOrNull(v.high), low: numOrNull(v.low), close,
          volume: numOrNull(v.volume), ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "fundamentals_pit") {
      const map = new Map();
      // 公告日期优先取源行自身字段；缺失时用同 code+report_period 的实际披露日补齐
      // （earningsReport.announcement_date / disclosureSchedule.actual_disclosure；不把预约日或预告日冒充正式公告日）。
      const announcementByPeriod = new Map();
      const addAnnouncement = (code, reportPeriod, date) => {
        if (!code || !reportPeriod || !date) return;
        const key = `${code}\u001f${reportPeriod}`;
        const prev = announcementByPeriod.get(key);
        if (!prev || date < prev) announcementByPeriod.set(key, date); // 取最早实际披露日作为可用日
      };
      for (const rec of archive.read("earningsReport")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        addAnnouncement(String(v.code || "").toLowerCase(), isoDate(v.report_date), isoDate(v.announcement_date));
      }
      for (const rec of archive.read("disclosureSchedule")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        addAnnouncement(String(v.code || "").toLowerCase(), isoDate(v.report_date), isoDate(v.actual_disclosure));
      }
      for (const rec of archive.read("finance")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || String(rec.key || "").split("|")[0] || "").toLowerCase();
        const reportPeriod = isoDate(v.report_period);
        const metric = String(v.metric || "");
        const value = numOrNull(v.value);
        if (!code || !reportPeriod || !metric || value === null) continue;
        const statementType = "finance";
        const key = `${code}\u001f${reportPeriod}\u001f${metric}\u001f${statementType}\u001f${rec.source}`;
        collectLatest(map, key, {
          code, report_period: reportPeriod,
          announcement_date: announcementDateOf(v) || announcementByPeriod.get(`${code}\u001f${reportPeriod}`) || null,
          metric, value,
          unit: v.unit || null, statement_type: statementType, ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      for (const rec of archive.read("financeSheet")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(v.code || (rec.params && rec.params.code) || String(rec.key || "").split("|")[0] || "").toLowerCase();
        const reportPeriod = isoDate(v.report_date || v.report_period);
        const metric = String(v.metric_name || "");
        const value = numOrNull(v.value);
        if (!code || !reportPeriod || !metric || value === null) continue;
        const statementType = String(v.statement || "unspecified");
        const key = `${code}\u001f${reportPeriod}\u001f${metric}\u001f${statementType}\u001f${rec.source}`;
        collectLatest(map, key, {
          code, report_period: reportPeriod,
          announcement_date: announcementDateOf(v) || announcementByPeriod.get(`${code}\u001f${reportPeriod}`) || null,
          metric, value,
          unit: v.unit || null, statement_type: statementType, ...provenanceFromRecord(rec), revision: 0,
        }, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else if (dataset === "events") {
      const rowsByKey = new Map();
      const eventSources = [
        ["dividend", "dividend"], ["suspension", "suspension"], ["limitUp", "limit_up"],
        ["limitDown", "limit_down"], ["newIpo", "ipo"], ["restrictedRelease", "restricted_release"],
        ["announcement", "announcement"], ["earningsForecast", "earnings_forecast"],
        ["disclosureSchedule", "disclosure_schedule"], ["earningsExpress", "earnings_express"],
        ["earningsReport", "earnings_report"], ["buyback", "buyback"], ["blockTrade", "block_trade"],
      ];
      const text = (v) => v === undefined || v === null || String(v).trim() === "" ? null : String(v).trim();
      const first = (v, keys) => {
        for (const key of keys) if (v[key] !== undefined && v[key] !== null && String(v[key]).trim() !== "") return v[key];
        return null;
      };
      const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
      for (const [capability, eventType] of eventSources) {
        for (const rec of archive.read(capability)) {
          if (!isOpen(rec)) continue;
          const v = rec.value || {};
          const code = text(first(v, ["code", "stock_code", "security_code"])) || text(rec.params && rec.params.code);
          const eventDate = isoDate(first(v, ["date", "trade_date", "event_date", "change_date", "review_date", "report_date", "announcement_date", "actual_disclosure"])) || isoDate(rec.archived_at);
          if (!eventDate) continue;
          const effectiveDate = isoDate(first(v, ["effective_date", "start_date", "listing_date", "release_date", "change_date", "trade_date"]));
          const announcementDate = isoDate(first(v, ["announcement_date", "filing_date", "actual_disclosure", "notice_date"]));
          const eventKey = `${capability}|${String(rec.key || "")}`;
          const status = text(first(v, ["status", "state", "review_status", "change_reason"]));
          const direction = text(first(v, ["direction", "change_direction", "side"]));
          const reason = text(first(v, ["reason", "limit_reason", "change_reason", "title"]));
          const value = num(first(v, ["value", "amount", "volume", "shares", "release_shares", "change_shares", "limit_price"]));
          const unit = text(first(v, ["unit", "currency", "value_unit"]));
          const limitUp = num(first(v, ["limit_up", "limit_price", "up_limit"]));
          const limitDown = num(first(v, ["limit_down", "down_limit"]));
          const tradable = eventType === "suspension" ? false : (eventType === "announcement" || eventType.startsWith("earnings") || eventType === "dividend" ? null : true);
          const row = {
            event_type: eventType, event_subtype: capability, event_key: eventKey, code,
            event_date: eventDate, effective_date: effectiveDate, announcement_date: announcementDate,
            status, direction, value, unit, reason, limit_up: limitUp, limit_down: limitDown,
            tradable, raw_capability: capability, ...provenanceFromRecord(rec), revision: 0,
          };
          const primaryKey = [row.event_type, row.event_date, row.code || "", row.event_key, row.source].join("\u001f");
          const prior = rowsByKey.get(primaryKey);
          if (!prior || String(row.fetched_at || "") >= String(prior.fetched_at || "")) rowsByKey.set(primaryKey, row);
        }
      }
      out[dataset] = Array.from(rowsByKey.values());
    } else if (dataset === "fund_flow_daily") {
      const map = new Map();
      const numericFields = [
        "main_net", "small_net", "medium_net", "large_net", "super_large_net",
        "close", "pct_change", "main_net_ratio", "super_large_net_ratio",
        "large_net_ratio", "medium_net_ratio", "small_net_ratio",
        "total_net", "retail_net", "main_net_5d", "main_net_10d", "main_net_20d",
      ];
      for (const rec of archive.read("fundFlow")) {
        if (!isOpen(rec)) continue;
        const v = rec.value || {};
        const code = String(
          v.code || (rec.params && rec.params.code) || String(rec.key || "").split("|")[0] || ""
        ).toLowerCase();
        const tradeDate = isoDate(v.date);
        if (!code || !tradeDate) continue;
        const key = `${code}\u001f${tradeDate}\u001f${rec.source}`;
        const row = { code, trade_date: tradeDate };
        for (const field of numericFields) row[field] = numOrNull(v[field]);
        Object.assign(row, provenanceFromRecord(rec), { revision: 0 });
        collectLatest(map, key, row, rec);
      }
      out[dataset] = Array.from(map.values()).map(({ _archived_at, ...r }) => r);
    } else {
      throw new Error(`暂不支持从 archive 生成 ${dataset}`);
    }
  }
  return out;
}

/**
 * 从 provider 直接回填 bars_daily_raw（默认 BaoStock 不复权日线）。支持 resume/coverage 跳过已覆盖区间；
 * 任何上游失败立即停止并保留已成功数据，不重试绕过冷却/限流。
 */
async function syncBarsFromProvider({ lakeDir, provider, codes, start, end, maxRequests, resume = false, dryRun = false, now }) {
  if (!provider || typeof provider.fetchDailyHistory !== "function") throw new Error("provider 缺少 fetchDailyHistory(code, options) 方法");
  const dir = path.resolve(lakeDir || defaultLakeDir());
  if (!Array.isArray(codes) || !codes.length) throw new Error("需要非空 codes（--universe 或 --codes）");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(end || ""))) throw new Error("start/end 须为 YYYY-MM-DD");
  if (start > end) throw new Error("start 不能晚于 end");
  const manifest = loadManifest(dir);
  const prior = manifest.datasets.bars_daily_raw;
  const priorRows = await readDatasetRows(dir, "bars_daily_raw", { manifest });
  const rowsByKey = new Map();
  for (const r of priorRows) {
    const key = `${r.code}\u001f${String(r.trade_date).slice(0, 10)}\u001f${r.adjust}\u001f${r.source}`;
    rowsByKey.set(key, r);
  }
  const coverage = Array.isArray(prior && prior.coverage) ? prior.coverage.slice() : [];
  const limit = Number.isInteger(maxRequests) && maxRequests > 0 ? maxRequests : codes.length;
  let fetched = 0; let skipped = 0; let added = 0; let stoppedReason = null; const errors = [];
  const newCoverage = [];
  const fetchAt = nowIso(now);
  if (dryRun) return { ok: true, dry_run: true, dataset: "bars_daily_raw", requested_codes: codes.length, active_rows: priorRows.length, coverage: coverage.length, limit };
  for (const rawCode of codes) {
    const code = String(rawCode).trim().toLowerCase();
    if (!code) continue;
    const covered = resume && coverage.some((c) => c.source === provider.name && c.code === code && c.start <= start && c.end >= end);
    if (covered) { skipped += 1; continue; }
    if (fetched >= limit) { stoppedReason = "MAX_REQUESTS"; break; }
    let fetchedRows;
    try {
      fetchedRows = await provider.fetchDailyHistory(code, { start_date: start, end_date: end });
    } catch (err) {
      errors.push(`${code}: ${err && err.code ? err.code + " " : ""}${err && err.message ? err.message : String(err)}`);
      break; // 上游限流/错误立即停止，不重试
    }
    fetched += 1;
    for (const r of fetchedRows || []) {
      const date = String(r.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const row = {
        code, asset_type: r.asset_type || "stock", trade_date: date, adjust: r.adjust || "none",
        open: r.open, high: r.high, low: r.low, close: r.close, pre_close: r.pre_close,
        volume: r.volume, amount: r.amount, turnover_rate: r.turnover_rate, pct_chg: r.pct_chg,
        tradestatus: r.tradestatus, source: provider.name, authorization: "open-licensed",
        authorization_ref: provider.authorizationRef || null, fetched_at: fetchAt, revision: 0,
      };
      const key = `${row.code}\u001f${row.trade_date}\u001f${row.adjust}\u001f${row.source}`;
      if (!rowsByKey.has(key)) { rowsByKey.set(key, row); added += 1; }
    }
    newCoverage.push({ source: provider.name, code, start, end, fetched_at: fetchAt });
  }
  const allCoverage = [...coverage, ...newCoverage];
  if (dryRun) return { ok: errors.length === 0, dry_run: true, dataset: "bars_daily_raw", requested_codes: codes.length, active_rows: priorRows.length, limit };
  const allRows = Array.from(rowsByKey.values());
  if (allRows.length === 0) {
    return { ok: errors.length === 0, dataset: "bars_daily_raw", fetched_codes: fetched, skipped_covered: skipped, added_rows: added, active_rows: priorRows.length, written: false, stopped_reason: stoppedReason, errors };
  }
  const written = await writeDatasetVersion(dir, "bars_daily_raw", allRows, { manifest, coverage: allCoverage, now });
  return { ok: errors.length === 0, dataset: "bars_daily_raw", fetched_codes: fetched, skipped_covered: skipped, added_rows: added, active_rows: allRows.length, written: written.written, version: written.version, snapshot_id: written.snapshot_id, stopped_reason: stoppedReason, errors };
}

/**
 * 从 provider 派生回填后复权因子（hfq_close / raw_close），与 bars_daily_raw 分离保存，原始日线永不复写。
 * 与日线相同的 resume/coverage/上游失败即停策略；provider 需实现 fetchAdjustFactorHistory(code, opts)。
 */
async function syncAdjFactorsFromProvider({ lakeDir, provider, codes, start, end, maxRequests, resume = false, dryRun = false, now }) {
  if (!provider || typeof provider.fetchAdjustFactorHistory !== "function") throw new Error("provider 缺少 fetchAdjustFactorHistory(code, options) 方法");
  const dir = path.resolve(lakeDir || defaultLakeDir());
  if (!Array.isArray(codes) || !codes.length) throw new Error("需要非空 codes（--universe 或 --codes）");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(end || ""))) throw new Error("start/end 须为 YYYY-MM-DD");
  if (start > end) throw new Error("start 不能晚于 end");
  const manifest = loadManifest(dir);
  const prior = manifest.datasets.adj_factors;
  const priorRows = await readDatasetRows(dir, "adj_factors", { manifest });
  const rowsByKey = new Map();
  for (const r of priorRows) {
    rowsByKey.set(`${r.code}\u001f${String(r.trade_date).slice(0, 10)}\u001f${r.factor_type}\u001f${r.source}`, r);
  }
  const coverage = Array.isArray(prior && prior.coverage) ? prior.coverage.slice() : [];
  const limit = Number.isInteger(maxRequests) && maxRequests > 0 ? maxRequests : codes.length;
  let fetched = 0; let skipped = 0; let added = 0; let stoppedReason = null; const errors = [];
  const newCoverage = [];
  const fetchAt = nowIso(now);
  if (dryRun) return { ok: true, dry_run: true, dataset: "adj_factors", requested_codes: codes.length, active_rows: priorRows.length, limit };
  for (const rawCode of codes) {
    const code = String(rawCode).trim().toLowerCase();
    if (!code) continue;
    if (resume && coverage.some((c) => c.source === provider.name && c.code === code && c.start <= start && c.end >= end)) { skipped += 1; continue; }
    if (fetched >= limit) { stoppedReason = "MAX_REQUESTS"; break; }
    let rows;
    try {
      rows = await provider.fetchAdjustFactorHistory(code, { start_date: start, end_date: end });
    } catch (err) {
      errors.push(`${code}: ${err && err.code ? err.code + " " : ""}${err && err.message ? err.message : String(err)}`);
      break;
    }
    fetched += 1;
    for (const r of rows || []) {
      const date = String(r.trade_date || r.date || "").slice(0, 10);
      const factor = Number(r.factor);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(factor) || factor <= 0) continue;
      const row = {
        code, trade_date: date, factor, factor_type: r.factor_type || "hfq", base_adjust: r.base_adjust || "none",
        source: provider.name, authorization: "open-licensed", authorization_ref: provider.authorizationRef || null,
        fetched_at: fetchAt, revision: 0,
      };
      const key = `${row.code}\u001f${row.trade_date}\u001f${row.factor_type}\u001f${row.source}`;
      if (!rowsByKey.has(key)) { rowsByKey.set(key, row); added += 1; }
    }
    newCoverage.push({ source: provider.name, code, start, end, fetched_at: fetchAt });
  }
  const allRows = Array.from(rowsByKey.values());
  if (allRows.length === 0) {
    return { ok: errors.length === 0, dataset: "adj_factors", fetched_codes: fetched, skipped_covered: skipped, added_rows: added, active_rows: priorRows.length, written: false, stopped_reason: stoppedReason, errors };
  }
  const written = await writeDatasetVersion(dir, "adj_factors", allRows, { manifest, coverage: [...coverage, ...newCoverage], now });
  return { ok: errors.length === 0, dataset: "adj_factors", fetched_codes: fetched, skipped_covered: skipped, added_rows: added, active_rows: allRows.length, written: written.written, version: written.version, snapshot_id: written.snapshot_id, stopped_reason: stoppedReason, errors };
}

module.exports = {
  ROOT, LAKE_VERSION, QUANT_SCHEMA_VERSION, DATASETS, defaultLakeDir, manifestPath, loadManifest, saveManifest,
  writeDatasetVersion, addDatasetPart, addDatasetCoverage, activeFiles, recordActiveSnapshot, readDatasetRows, verifyLake, buildQuantDb, queryQuantDb, validateQuantSql, currentQuantInfo,
  normalizeQueryRows, quoteIdent,
  collectFromArchive, syncBarsFromProvider, syncAdjFactorsFromProvider, normalizeTimestamp,
};
