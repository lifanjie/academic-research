#!/usr/bin/env node
"use strict";

/**
 * 校验 data-lake/ manifest、全部版本 Parquet 文件 sha256/字节数/行数，以及 active 数据集主键唯一性。
 * 用法：node tools/quant_verify.js [--lake-dir data-lake] [--json]
 */
const path = require("path");
const lake = require("../src/quant_lake.js");

function main(argv) {
  const args = argv || process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log("用法：node tools/quant_verify.js [--lake-dir data-lake] [--json]");
    return Promise.resolve(0);
  }
  let lakeDir; let json = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--json") json = true;
    else if (args[i] === "--lake-dir") lakeDir = args[++i];
    else if (args[i].startsWith("--lake-dir=")) lakeDir = args[i].slice("--lake-dir=".length);
    else throw new Error(`未知参数：${args[i]}`);
  }
  return lake.verifyLake(path.resolve(lakeDir || lake.defaultLakeDir()), {}).then((r) => {
    if (json) console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`[quant_verify] ${r.ok ? "PASS" : "FAIL"} snapshot=${r.snapshot_id || "-"} errors=${r.errors.length}`);
      for (const [name, d] of Object.entries(r.datasets || {})) console.log(`- ${name}: rows=${d.rows} files=${d.files} active=${d.active_version} versions=${d.versions}`);
      for (const e of r.errors) console.log(`! ${e}`);
    }
    return r.ok ? 0 : 1;
  });
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { main };
