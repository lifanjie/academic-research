#!/usr/bin/env node
"use strict";

/**
 * 只读 SQL 查询个人量化 DuckDB 快照（data-lake/quant.duckdb）。只允许单条 SELECT/WITH；默认最多 10,000 行。
 * 用法：
 *   node tools/quant_query.js --sql "SELECT ... FROM bars_daily_raw LIMIT 5"
 *   node tools/quant_query.js --file sql/factors/momentum.sql --format csv --max-rows 1000
 * 输出：默认 rows 的 JSON 数组；--json 输出完整结果对象（含 snapshot_id/columns/truncated）；--format csv 输出 CSV。
 */
const fs = require("fs");
const path = require("path");
const lake = require("../src/quant_lake.js");

function csvEscape(v) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main(argv) {
  const args = argv || process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`用法：node tools/quant_query.js (--sql "<SELECT/WITH ...>" | --file <file>) [--lake-dir data-lake] [--format json|csv] [--max-rows 10000] [--json]`);
    return 0;
  }
  const opts = { lakeDir: undefined, sql: undefined, file: undefined, format: "json", maxRows: 10000, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") opts.json = true;
    else if (a === "--sql") opts.sql = args[++i];
    else if (a.startsWith("--sql=")) opts.sql = a.slice("--sql=".length);
    else if (a === "--file") opts.file = args[++i];
    else if (a.startsWith("--file=")) opts.file = a.slice("--file=".length);
    else if (a === "--lake-dir") opts.lakeDir = args[++i];
    else if (a.startsWith("--lake-dir=")) opts.lakeDir = a.slice("--lake-dir=".length);
    else if (a === "--format") opts.format = args[++i];
    else if (a.startsWith("--format=")) opts.format = a.slice("--format=".length);
    else if (a === "--max-rows") opts.maxRows = Number(args[++i]);
    else if (a.startsWith("--max-rows=")) opts.maxRows = Number(a.slice("--max-rows=".length));
    else throw new Error(`未知参数：${a}`);
  }
  if (!!opts.sql === !!opts.file) throw new Error("必须且只能提供 --sql 或 --file 之一个");
  if (!["json", "csv"].includes(opts.format)) throw new Error("--format 只支持 json / csv");
  if (!Number.isInteger(opts.maxRows) || opts.maxRows <= 0) throw new Error("--max-rows 必须是正整数");
  const sql = opts.file ? fs.readFileSync(path.resolve(opts.file), "utf8") : opts.sql;
  const result = await lake.queryQuantDb(path.resolve(opts.lakeDir || lake.defaultLakeDir()), sql, { maxRows: opts.maxRows });
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (opts.format === "csv") {
    const lines = [result.columns.map(csvEscape).join(",")];
    for (const row of result.rows) lines.push(result.columns.map((c) => csvEscape(row[c])).join(","));
    console.log(lines.join("\n"));
  } else {
    console.log(JSON.stringify(result.rows, null, 2));
  }
  return 0;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { main, csvEscape };
