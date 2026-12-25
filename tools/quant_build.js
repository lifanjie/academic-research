#!/usr/bin/env node
"use strict";

/**
 * 从 data-lake/ active Parquet 版本物化版本化只读 quant.duckdb 快照与 current.json。
 * 用法：node tools/quant_build.js [--lake-dir data-lake] [--json]
 */
const path = require("path");
const lake = require("../src/quant_lake.js");

function main(argv) {
  const args = argv || process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log("用法：node tools/quant_build.js [--lake-dir data-lake] [--json]");
    return Promise.resolve(0);
  }
  let lakeDir; let json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json") json = true;
    else if (args[i] === "--lake-dir") lakeDir = args[++i];
    else if (args[i].startsWith("--lake-dir=")) lakeDir = args[i].slice("--lake-dir=".length);
    else throw new Error(`未知参数：${args[i]}`);
  }
  return lake.buildQuantDb(path.resolve(lakeDir || lake.defaultLakeDir()), {}).then((r) => {
    if (json) console.log(JSON.stringify(r, null, 2));
    else console.log(`[quant_build] ok snapshot=${r.snapshot_id} file=${r.file} bytes=${r.bytes} datasets=${Object.entries(r.datasets).map(([k, v]) => `${k}:${v.rows}`).join(",")}`);
    return 0;
  });
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { main };
