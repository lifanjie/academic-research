#!/usr/bin/env node
"use strict";
const path = require("path");
const fs = require("fs");
const { LocalArchive } = require("../src/archive");

function args(argv) { const out = { dataDir: path.resolve("data"), target: null }; for (let i = 0; i < argv.length; i++) { if (argv[i] === "--data-dir") out.dataDir = path.resolve(argv[++i]); else if (argv[i] === "--target") out.target = path.resolve(argv[++i]); else if (argv[i] === "--help") out.help = true; } return out; }
async function main(argv) {
  const a = args(argv); if (a.help) { console.log("用法：node tools/migrate_to_duckdb.js [--data-dir data] [--target data-duckdb]"); return 0; }
  const target = a.target || `${a.dataDir}-duckdb`;
  if (fs.existsSync(path.join(target, "archive.duckdb"))) throw new Error(`目标已存在，为避免覆盖请先移走：${target}`);
  const source = new LocalArchive(a.dataDir, { readOnly: true, backend: "jsonl" });
  const dest = new LocalArchive(target, { backend: "duckdb" });
  const caps = Object.keys(source.manifest && source.manifest.capabilities || {});
  let records = 0;
  for (const cap of caps) { const rows = source.read(cap); if (rows.length) { const r = dest.append(cap, rows, { batch_id: `migration-${Date.now()}` }); records += r.written; } }
  const result = { ok: true, source: a.dataDir, target, capabilities: caps.length, records, file: path.join(target, "archive.duckdb") };
  console.log(JSON.stringify(result, null, 2)); return 0;
}
main(process.argv.slice(2)).then((c) => { process.exitCode = c || 0; }).catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
