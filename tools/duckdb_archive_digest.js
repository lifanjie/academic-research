#!/usr/bin/env node
"use strict";

/**
 * DuckDB 归档 records 逻辑摘要（不包含会随运行时增长的 logs 表）。
 * 用法：node tools/duckdb_archive_digest.js --archive data/archive.duckdb [--counts-only] [--json]
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { DuckDBInstance } = require("@duckdb/node-api");

const RECORD_COLUMNS = [
  "CAST(id AS VARCHAR)", "capability", '"key"', "source", "authz", "authorization_ref",
  "data_status", "archived_at", "batch_id", "CAST(params AS VARCHAR)", "CAST(value AS VARCHAR)",
];

async function inspectArchive(archive, opts) {
  const file = path.resolve(archive);
  if (!fs.existsSync(file)) throw new Error(`归档不存在：${file}`);
  const countsOnly = Boolean(opts && opts.countsOnly);
  const instance = await DuckDBInstance.create(file, { access_mode: "READ_ONLY" });
  const conn = await instance.connect();
  try {
    const capsRes = await conn.runAndReadAll(
      "SELECT capability, COUNT(*) AS n FROM records GROUP BY capability ORDER BY capability",
      []
    );
    const capabilities = {};
    let records = 0;
    for (const row of capsRes.getRowObjects()) {
      const n = Number(row.n);
      capabilities[String(row.capability)] = n;
      records += n;
    }
    let digest = null;
    if (!countsOnly) {
      const hash = crypto.createHash("sha256");
      const stream = await conn.stream(
        `SELECT ${RECORD_COLUMNS.join(", ")} FROM records ORDER BY id`,
        []
      );
      try {
        for (;;) {
          const chunk = await stream.fetchChunk();
          if (!chunk) break;
          const rows = chunk.getRows();
          if (!rows || rows.length === 0) break;
          for (const row of rows) {
            hash.update(JSON.stringify(row) + "\n");
          }
        }
      } finally {
        try { stream.closeSync(); } catch (err) { /* ignore */ }
      }
      digest = hash.digest("hex");
    }
    return { ok: true, archive: file, records, capabilities, digest, counts_only: countsOnly };
  } finally {
    try { conn.closeSync(); } catch (err) { /* ignore */ }
    try { instance.closeSync(); } catch (err) { /* ignore */ }
  }
}

function parseArgs(argv) {
  const out = { archive: "", countsOnly: false, json: false, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--archive") out.archive = argv[++i];
    else if (a === "--counts-only") out.countsOnly = true;
    else if (a === "--json") out.json = true;
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log("用法：node tools/duckdb_archive_digest.js --archive <archive.duckdb> [--counts-only] [--json] [--out file]");
    return 0;
  }
  if (!args.archive) throw new Error("缺少 --archive");
  const result = await inspectArchive(args.archive, { countsOnly: args.countsOnly });
  const text = JSON.stringify(result);
  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(path.resolve(args.out), text + "\n", "utf8");
  }
  console.log(args.json || !args.out ? text : `digest=${result.digest} records=${result.records} capabilities=${Object.keys(result.capabilities).length}`);
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; })
    .catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
}

module.exports = { inspectArchive, RECORD_COLUMNS };
