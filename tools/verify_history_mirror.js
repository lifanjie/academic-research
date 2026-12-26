#!/usr/bin/env node
"use strict";

/**
 * 全量历史镜像完整性核对：确认本地镜像（.cache/history-full）与归档 manifest 逐能力一致。
 *
 * 检查项：
 *  1) verifyMirror(mirrorDir)：逐文件 rows / bytes / sha256 / JSON 行解析；
 *  2) 镜像为全量快照模式：mirror_manifest.latest=false（且每个文件 latest=false）；
 *  3) 数据归档 manifest 中所有 total_records>0 的能力都存在于镜像，且镜像行数 === 归档记录数；
 *  4) 镜像总行数 === 归档总记录数；镜像无归档中不存在的多余能力；
 *  5) 报告 catalog 中有记录/无记录能力数量（无记录的能力不要求镜像文件）。
 *
 * 只读，不修改镜像或归档。
 * 用法：node tools/verify_history_mirror.js [--mirror .cache/history-full] [--data-dir data] [--json]
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const { verifyMirror } = require(path.join(ROOT, "src", "history_mirror.js"));
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));
let CAPABILITY_CATALOG = null;
try { CAPABILITY_CATALOG = require(path.join(ROOT, "src", "catalog.js")).CAPABILITY_CATALOG; } catch (err) { CAPABILITY_CATALOG = null; }

function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }

function verifyHistoryCompleteness(options) {
  const opts = options || {};
  const mirrorDir = path.resolve(opts.mirrorDir || path.join(ROOT, ".cache", "history-full"));
  const dataDir = path.resolve(opts.dataDir || path.join(ROOT, "data"));
  const requireAllSnapshots = opts.requireAllSnapshots !== false;
  const result = { ok: false, mirror_dir: mirrorDir, data_dir: dataDir, require_all_snapshots: requireAllSnapshots, errors: [], warnings: [] };

  let verified, mirrorManifest, archiveManifest;
  try {
    verified = verifyMirror(mirrorDir);
    result.verified = { ok: verified.ok, files: verified.files, rows: verified.rows, errors: verified.errors || [] };
    if (!verified.ok) result.errors.push(`verifyMirror 失败：${(verified.errors || []).join("；")}`);
    mirrorManifest = verified.manifest || readJson(path.join(mirrorDir, "mirror_manifest.json"));
    const manifestPath = path.join(dataDir, "manifest.json");
    if (fs.existsSync(manifestPath)) archiveManifest = readJson(manifestPath);
    else if (fs.existsSync(path.join(dataDir, "archive.duckdb"))) {
      const stats = new DuckDBArchive(dataDir, { readOnly: true }).stats();
      archiveManifest = { version: 1, record_schema: 2, updated_at: stats.updated_at, capabilities: stats.capabilities };
    } else throw new Error(`归档 DuckDB 文件不存在：${dataDir}`);
  } catch (err) {
    result.errors.push(`读取失败：${err && err.message ? err.message : String(err)}`);
    return result;
  }

  result.mirror = { version: mirrorManifest.version, generated_at: mirrorManifest.generated_at || null, latest: mirrorManifest.latest, total_rows: mirrorManifest.total_rows, total_bytes: mirrorManifest.total_bytes, capabilities: (mirrorManifest.files || []).length };
  result.archive = { updated_at: archiveManifest.updated_at || null, record_schema: archiveManifest.record_schema || null, capabilities: Object.keys(archiveManifest.capabilities || {}).length };
  if (requireAllSnapshots && mirrorManifest.latest !== false) result.errors.push(`镜像不是全量快照模式（mirror_manifest.latest=${mirrorManifest.latest}）`);

  const mirrorByCap = new Map();
  for (const f of mirrorManifest.files || []) mirrorByCap.set(f.capability, f);
  const archiveCaps = archiveManifest.capabilities || {};
  const expected = new Map();
  let archiveRows = 0;
  for (const [cap, info] of Object.entries(archiveCaps)) {
    const n = Number(info && info.total_records) || 0;
    archiveRows += n;
    if (n > 0) expected.set(cap, n);
  }
  const missing = [], rowMismatch = [], nonFullSnapshotFiles = [], unexpected = [];
  for (const [cap, n] of expected) {
    const m = mirrorByCap.get(cap);
    if (!m) { missing.push({ capability: cap, archive_records: n }); continue; }
    if (Number(m.rows) !== n) rowMismatch.push({ capability: cap, archive_records: n, mirror_rows: Number(m.rows) });
    if (requireAllSnapshots && m.latest !== false) nonFullSnapshotFiles.push({ capability: cap, latest: m.latest });
  }
  for (const cap of mirrorByCap.keys()) if (!Object.prototype.hasOwnProperty.call(archiveCaps, cap)) unexpected.push({ capability: cap, mirror_rows: Number(mirrorByCap.get(cap).rows) || 0 });

  const mirrorRows = Number(mirrorManifest.total_rows);
  if (mirrorRows !== archiveRows) result.errors.push(`镜像总行数 ${mirrorRows} 与归档总记录数 ${archiveRows} 不一致`);
  if (missing.length) result.errors.push(`${missing.length} 个有记录能力缺失镜像文件`);
  if (rowMismatch.length) result.errors.push(`${rowMismatch.length} 个能力镜像行数与归档记录数不一致`);
  if (nonFullSnapshotFiles.length) result.errors.push(`${nonFullSnapshotFiles.length} 个镜像文件不是全量快照（latest=false）`);
  if (unexpected.length) result.errors.push(`${unexpected.length} 个镜像能力在归档 manifest 中不存在`);

  let catalogIds = null;
  if (CAPABILITY_CATALOG && Array.isArray(CAPABILITY_CATALOG)) catalogIds = CAPABILITY_CATALOG.map((c) => c.id);
  const emptyArchiveCaps = catalogIds ? catalogIds.filter((id) => !expected.has(id)) : [];
  result.coverage = {
    catalog_capabilities: catalogIds ? catalogIds.length : null,
    archive_capabilities_total: Object.keys(archiveCaps).length,
    archive_capabilities_with_records: expected.size,
    archive_records: archiveRows,
    mirror_rows: mirrorRows,
    mirror_files: mirrorManifest.files ? mirrorManifest.files.length : 0,
    capabilities_without_archive_records: emptyArchiveCaps,
    capabilities_without_archive_records_count: emptyArchiveCaps.length,
    rows_complete: mirrorRows === archiveRows,
    per_capability_complete: missing.length === 0 && rowMismatch.length === 0 && nonFullSnapshotFiles.length === 0 && unexpected.length === 0,
  };
  result.missing = missing;
  result.row_mismatch = rowMismatch;
  result.non_full_snapshot_files = nonFullSnapshotFiles;
  result.unexpected = unexpected;
  result.ok = result.errors.length === 0;
  return result;
}

function parseArgs(argv) {
  const out = { out: path.join(ROOT, ".cache", "history-full"), dataDir: path.join(ROOT, "data"), json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mirror" || a === "--out") out.out = argv[++i];
    else if (a === "--data-dir") out.dataDir = argv[++i];
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function main(argv) {
  const args = parseArgs(argv || []);
  if (args.help) { console.log("用法：node tools/verify_history_mirror.js [--mirror .cache/history-full] [--data-dir data] [--json]"); return 0; }
  const r = verifyHistoryCompleteness({ mirrorDir: args.out, dataDir: args.dataDir, requireAllSnapshots: true });
  if (args.json) console.log(JSON.stringify(r, null, 2));
  else if (r.ok) console.log(`全量历史核对通过：镜像 ${r.coverage.mirror_files} 文件 / ${r.coverage.mirror_rows} 行；归档 ${r.coverage.archive_capabilities_with_records} 个有记录能力 / ${r.coverage.archive_records} 条；catalog ${r.coverage.catalog_capabilities} 能力（${r.coverage.capabilities_without_archive_records_count} 个无归档记录）；latest=false；verifyMirror ok`);
  else console.log(`全量历史核对失败：${r.errors.join("；")}`);
  return r.ok ? 0 : 1;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (err) { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; }
}

module.exports = { verifyHistoryCompleteness, parseArgs };
