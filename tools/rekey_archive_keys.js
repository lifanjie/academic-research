#!/usr/bin/env node
"use strict";

/**
 * 归档 key 修复工具（只读审计 / --apply 受控修复）。
 *
 * 2026-12-23 之后新增的部分能力曾落入 keyFor 的 stableStringify fallback，导致
 * 归档 key 保存了整行 JSON 而不是 catalog 声明的稳定主键。本工具仅更新 key：
 *   - 只选择 key 以 "{" 开头的行（旧 fallback 的确定特征）；
 *   - 用当前 keyFor(capability, params, value) 计算新 key；
 *   - apply 前复制完整备份并校验 sha256；事务内逐行 UPDATE，行数不符即回滚；
 *   - 提交后对比备份，确认除 key 外所有列完全不变。
 *
 * 用法：
 *   node tools/rekey_archive_keys.js [--data-dir data] [--json]
 *   node tools/rekey_archive_keys.js [--data-dir data] --apply [--backup-dir .cache] [--json]
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DuckDBInstance } = require("@duckdb/node-api");
const { keyFor } = require("../src/aggregator");

const ROOT = path.resolve(__dirname, "..");
const NON_KEY_COLUMNS = [
  "id", "capability", "source", "authz", "authorization_ref", "data_status",
  "archived_at", "batch_id", "CAST(params AS VARCHAR) AS params", "CAST(value AS VARCHAR) AS value",
].join(", ");

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function parseJsonColumn(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch (err) { return fallback; }
}

async function withConnection(dbPath, readOnly, fn) {
  const instance = await DuckDBInstance.create(dbPath, readOnly ? { access_mode: "READ_ONLY" } : undefined);
  const conn = await instance.connect();
  try {
    return await fn(conn);
  } finally {
    try { conn.closeSync(); } catch (err) { /* ignore */ }
    try { instance.closeSync(); } catch (err) { /* ignore */ }
  }
}

async function candidateRows(dbPath) {
  return withConnection(dbPath, true, async (conn) => {
    const res = await conn.runAndReadAll(
      'SELECT id, capability, "key", CAST(params AS VARCHAR) AS params, CAST(value AS VARCHAR) AS value FROM records WHERE "key" LIKE \'{%\' ORDER BY id',
      []
    );
    return res.getRowObjects();
  });
}

async function basicCounts(dbPath) {
  return withConnection(dbPath, true, async (conn) => {
    const res = await conn.runAndReadAll(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE "key" LIKE '{%') AS json_like_keys,
              COUNT(DISTINCT id) AS distinct_ids,
              MIN(id) AS min_id, MAX(id) AS max_id
       FROM records`,
      []
    );
    const row = res.getRowObjects()[0];
    return {
      total_records: Number(row.total),
      json_like_keys: Number(row.json_like_keys),
      distinct_ids: Number(row.distinct_ids),
      min_id: row.min_id === null || row.min_id === undefined ? null : Number(row.min_id),
      max_id: row.max_id === null || row.max_id === undefined ? null : Number(row.max_id),
    };
  });
}

async function compareWithBackup(dbPath, backupPath) {
  return withConnection(dbPath, true, async (conn) => {
    await conn.run(`ATTACH ${sqlString(backupPath)} AS backup (READ_ONLY)`);
    try {
      const forward = await conn.runAndReadAll(
        `SELECT COUNT(*) AS n FROM (
           SELECT ${NON_KEY_COLUMNS} FROM records
           EXCEPT
           SELECT ${NON_KEY_COLUMNS} FROM backup.records
         )`,
        []
      );
      const reverse = await conn.runAndReadAll(
        `SELECT COUNT(*) AS n FROM (
           SELECT ${NON_KEY_COLUMNS} FROM backup.records
           EXCEPT
           SELECT ${NON_KEY_COLUMNS} FROM records
         )`,
        []
      );
      return {
        non_key_changed_forward: Number(forward.getRowObjects()[0].n),
        non_key_changed_reverse: Number(reverse.getRowObjects()[0].n),
      };
    } finally {
      try { await conn.run("DETACH backup"); } catch (err) { /* ignore */ }
    }
  });
}

function backupName(now) {
  const d = now instanceof Date ? now : new Date(typeof now === "function" ? now() : Date.now());
  return `archive-key-rekey-backup-${d.toISOString().replace(/[-:.]/g, "")}.duckdb`;
}

async function rekeyArchiveKeys(options) {
  const opts = options || {};
  const dataDir = path.resolve(opts.dataDir || path.join(ROOT, "data"));
  const dbPath = path.join(dataDir, "archive.duckdb");
  const backupDir = path.resolve(opts.backupDir || path.join(ROOT, ".cache"));
  if (!fs.existsSync(dbPath)) throw new Error(`归档 DuckDB 不存在：${dbPath}`);

  const before = await basicCounts(dbPath);
  const rows = await candidateRows(dbPath);
  const updates = [];
  const byCapability = {};
  const samples = [];
  const skipped = [];
  for (const row of rows) {
    const capability = String(row.capability);
    const oldKey = String(row.key);
    const params = parseJsonColumn(row.params, {});
    const value = parseJsonColumn(row.value, null);
    let newKey;
    try { newKey = keyFor(capability, params, value); } catch (err) { newKey = ""; }
    if (typeof newKey !== "string" || !newKey || newKey.startsWith("{")) {
      skipped.push({ id: Number(row.id), capability, reason: "canonical key 为空或仍为 JSON" });
      continue;
    }
    if (newKey === oldKey) continue;
    updates.push({ id: row.id, capability, oldKey, newKey });
    byCapability[capability] = (byCapability[capability] || 0) + 1;
    if (samples.length < 8) samples.push({ id: Number(row.id), capability, before: oldKey.slice(0, 80), after: newKey });
  }
  const report = {
    ok: skipped.length === 0,
    applied: false,
    data_dir: dataDir,
    backup: null,
    before,
    would_update: updates.length,
    would_update_capabilities: Object.keys(byCapability).length,
    by_capability: byCapability,
    samples,
    skipped,
  };
  if (!opts.apply) return report;
  if (skipped.length) throw new Error(`发现 ${skipped.length} 条无法计算 canonical key 的候选，中止 apply`);
  if (updates.length === 0) return report;

  fs.mkdirSync(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, backupName(opts.now));
  const sourceShaBefore = sha256File(dbPath);
  fs.copyFileSync(dbPath, backupPath);
  const backupSha = sha256File(backupPath);
  if (backupSha !== sourceShaBefore) throw new Error("备份 sha256 与源归档不一致，中止");

  const updated = [];
  await withConnection(dbPath, false, async (conn) => {
    await conn.run("BEGIN TRANSACTION");
    try {
      for (const item of updates) {
        const res = await conn.runAndReadAll(
          'UPDATE records SET "key" = ? WHERE id = ? AND "key" = ? RETURNING id',
          [item.newKey, item.id, item.oldKey]
        );
        if (res.getRowObjects().length !== 1) throw new Error(`key 更新行数异常：id=${item.id}`);
        updated.push(item.id);
      }
      await conn.run("COMMIT");
    } catch (err) {
      try { await conn.run("ROLLBACK"); } catch (rollbackErr) { /* ignore */ }
      throw err;
    }
  });

  const after = await basicCounts(dbPath);
  const diff = await compareWithBackup(dbPath, backupPath);
  const verified = after.total_records === before.total_records
    && after.distinct_ids === before.distinct_ids
    && after.json_like_keys === 0
    && updated.length === updates.length
    && diff.non_key_changed_forward === 0
    && diff.non_key_changed_reverse === 0;
  return {
    ...report,
    ok: verified,
    applied: true,
    backup: backupPath,
    backup_sha256: backupSha,
    source_sha256_before: sourceShaBefore,
    source_sha256_after: sha256File(dbPath),
    updated: updated.length,
    after,
    non_key_changes: diff,
  };
}

function parseArgs(argv) {
  const out = { dataDir: path.join(ROOT, "data"), apply: false, json: false, backupDir: path.join(ROOT, ".cache") };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--data-dir") out.dataDir = path.resolve(argv[++i]);
    else if (a === "--backup-dir") out.backupDir = path.resolve(argv[++i]);
    else if (a === "--apply") out.apply = true;
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log("用法：node tools/rekey_archive_keys.js [--data-dir data] [--apply] [--backup-dir .cache] [--json]");
    return 0;
  }
  const report = await rekeyArchiveKeys({ dataDir: args.dataDir, backupDir: args.backupDir, apply: args.apply });
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else if (!report.applied) {
    console.log(`dry-run: would_update=${report.would_update} capabilities=${report.would_update_capabilities} json_like_keys=${report.before.json_like_keys}`);
    for (const [cap, count] of Object.entries(report.by_capability).sort((a, b) => b[1] - a[1])) {
      console.log(`  ${cap}: ${count}`);
    }
  } else {
    console.log(`applied=${report.ok} updated=${report.updated} json_like_keys=${report.before.json_like_keys}->${report.after.json_like_keys} non_key_changes=${report.non_key_changes.non_key_changed_forward}/${report.non_key_changes.non_key_changed_reverse}`);
    console.log(`backup=${report.backup}`);
  }
  return report.ok ? 0 : 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; })
    .catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
}

module.exports = { rekeyArchiveKeys, candidateRows, basicCounts, compareWithBackup };
