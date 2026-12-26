#!/usr/bin/env node
"use strict";

/**
 * 将源归档的 logs 表追加合并到目标归档（记录/值/主键完全不变）。
 *
 * 用于生产归档同步：新归档来自本地，但旧生产的 admin_audit / aggregation_log 仍在旧
 * archive.duckdb 的 logs 表里。本工具只 INSERT 目标中不存在的日志，使用目标
 * archive_seq 重新分配 logs.id，保留 kind/payload/created_at；可重复执行（幂等）。
 *
 * 用法：node tools/merge_archive_logs.js --from <old-archive.duckdb> [--to data/archive.duckdb]
 *                                      [--backup-dir .cache] [--json]
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DuckDBInstance } = require("@duckdb/node-api");

const ROOT = path.resolve(__dirname, "..");

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function parseArgs(argv) {
  const out = { from: "", to: path.join(ROOT, "data", "archive.duckdb"), backupDir: null, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--from") out.from = path.resolve(argv[++i]);
    else if (a === "--to") out.to = path.resolve(argv[++i]);
    else if (a === "--backup-dir") out.backupDir = path.resolve(argv[++i]);
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

async function mergeArchiveLogs(options) {
  const o = options || {};
  if (!o.from) throw new Error("缺少 --from 源归档");
  const from = path.resolve(o.from);
  const to = path.resolve(o.to || path.join(ROOT, "data", "archive.duckdb"));
  if (!fs.existsSync(from)) throw new Error(`源归档不存在：${from}`);
  if (!fs.existsSync(to)) throw new Error(`目标归档不存在：${to}`);
  if (from === to) throw new Error("源归档与目标归档不能是同一文件");
  async function withDb(readOnly, fn) {
    const instance = await DuckDBInstance.create(to, readOnly ? { access_mode: "READ_ONLY" } : undefined);
    const conn = await instance.connect();
    try {
      await conn.run(`ATTACH ${sqlString(from)} AS old_logs (READ_ONLY)`);
      return await fn(conn);
    } finally {
      try { await conn.run("DETACH old_logs"); } catch (err) { /* ignore */ }
      try { conn.closeSync(); } catch (err) { /* ignore */ }
      try { instance.closeSync(); } catch (err) { /* ignore */ }
    }
  }
  const initial = await withDb(true, async (conn) => {
    const missing = Number((await conn.runAndReadAll(
      `SELECT COUNT(*) AS n FROM old_logs.logs s
       WHERE NOT EXISTS (
         SELECT 1 FROM logs t
         WHERE t.kind = s.kind AND t.created_at = s.created_at
           AND CAST(t.payload AS VARCHAR) = CAST(s.payload AS VARCHAR)
       )`, []
    )).getRowObjects()[0].n);
    const before = Number((await conn.runAndReadAll("SELECT COUNT(*) n FROM logs", [])).getRowObjects()[0].n);
    const sourceCount = Number((await conn.runAndReadAll("SELECT COUNT(*) n FROM old_logs.logs", [])).getRowObjects()[0].n);
    const targetRecords = Number((await conn.runAndReadAll("SELECT COUNT(*) n FROM records", [])).getRowObjects()[0].n);
    return { missing, before, sourceCount, targetRecords };
  });
  let backup = null;
  let inserted = 0;
  let after = initial.before;
  if (initial.missing > 0) {
    // DuckDB 在 Windows 上打开文件后不能再复制，必须先备份再开读写实例。
    if (o.backupDir) {
      fs.mkdirSync(o.backupDir, { recursive: true });
      const ts = new Date().toISOString().replace(/[-:.]/g, "");
      backup = path.join(o.backupDir, `archive-before-log-merge-${ts}.duckdb`);
      fs.copyFileSync(to, backup);
    }
    await withDb(false, async (conn) => {
      await conn.run("BEGIN TRANSACTION");
      try {
        const insertedRes = await conn.runAndReadAll(
          `INSERT INTO logs (id, kind, payload, created_at)
           SELECT nextval('archive_seq'), s.kind, s.payload, s.created_at
           FROM old_logs.logs s
           WHERE NOT EXISTS (
             SELECT 1 FROM logs t
             WHERE t.kind = s.kind AND t.created_at = s.created_at
               AND CAST(t.payload AS VARCHAR) = CAST(s.payload AS VARCHAR)
           )
           ORDER BY s.id
           RETURNING id`,
          []
        );
        inserted = insertedRes.getRowObjects().length;
        await conn.run("COMMIT");
      } catch (err) {
        try { await conn.run("ROLLBACK"); } catch (se) { /* ignore */ }
        throw err;
      }
      after = Number((await conn.runAndReadAll("SELECT COUNT(*) n FROM logs", [])).getRowObjects()[0].n);
    });
  }
  return {
    ok: after === initial.before + inserted,
    from, to, source_logs: initial.sourceCount, target_logs_before: initial.before, inserted,
    target_logs_after: after, target_records: initial.targetRecords, missing_before: initial.missing,
    backup, backup_sha256: backup ? sha256File(backup) : null,
  };
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log("用法：node tools/merge_archive_logs.js --from <old.duckdb> [--to data/archive.duckdb] [--backup-dir .cache] [--json]");
    return 0;
  }
  const result = await mergeArchiveLogs({ from: args.from, to: args.to, backupDir: args.backupDir });
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else console.log(`logs merged: ${result.inserted} inserted; target ${result.target_logs_before} -> ${result.target_logs_after}; records=${result.target_records}`);
  return result.ok ? 0 : 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; })
    .catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
}

module.exports = { mergeArchiveLogs };
