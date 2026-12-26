#!/usr/bin/env node
"use strict";

/**
 * DuckDB 归档查询基准（只读）。
 * 用法：node tools/duckdb_query_benchmark.js [--data-dir data] [--cold-runs 3] [--warm-runs 20] [--json] [--out reports/evidence/x.json]
 */
const fs = require("fs");
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const da = require(path.join(ROOT, "src", "data_access.js"));
const readModel = require(path.join(ROOT, "src", "read_model.js"));

const SCENARIOS = [
  { name: "all-latest-default", query: { latest: true, limit: 100 } },
  { name: "kline-latest", query: { capability: "kline", latest: true, limit: 100 } },
  { name: "fundFlow-all-asc", query: { capability: "fundFlow", latest: false, order: "asc", limit: 100 } },
  { name: "kline-keyword-600519", query: { capability: "kline", latest: true, q: "600519", limit: 100 } },
  { name: "all-source-akshare", query: { latest: true, source: "akshare", limit: 100 } },
  { name: "all-deep-page", query: { latest: true, offset: 10000, limit: 100 } },
];

function parseArgs(argv) {
  const out = { dataDir: path.join(ROOT, "data"), coldRuns: 3, warmRuns: 20, json: false, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--data-dir") out.dataDir = path.resolve(argv[++i]);
    else if (a === "--cold-runs") out.coldRuns = Math.max(1, Number(argv[++i]) || 1);
    else if (a === "--warm-runs") out.warmRuns = Math.max(1, Number(argv[++i]) || 1);
    else if (a === "--out") out.out = path.resolve(argv[++i]);
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function stats(values) {
  const round = (n) => Math.round(n * 100) / 100;
  return {
    runs: values.length,
    min_ms: round(Math.min(...values)),
    p50_ms: round(percentile(values, 50)),
    p95_ms: round(percentile(values, 95)),
    max_ms: round(Math.max(...values)),
  };
}

async function timed(query) {
  const started = process.hrtime.bigint();
  const result = await da.queryArchiveAsync(process.env.__BENCH_DATA_DIR, query);
  return { ms: Number(process.hrtime.bigint() - started) / 1e6, result };
}

async function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log("用法：node tools/duckdb_query_benchmark.js [--data-dir data] [--cold-runs 3] [--warm-runs 20] [--json] [--out file]");
    return 0;
  }
  process.env.__BENCH_DATA_DIR = args.dataDir;
  const results = [];
  for (const scenario of SCENARIOS) {
    const cold = [];
    let last = null;
    for (let i = 0; i < args.coldRuns; i++) {
      da.clearArchiveCache();
      readModel.resetReadModelMetrics();
      const run = await timed(scenario.query);
      cold.push(run.ms);
      last = run.result;
    }
    const warm = [];
    for (let i = 0; i < args.warmRuns; i++) {
      const run = await timed(scenario.query);
      warm.push(run.ms);
      last = run.result;
    }
    results.push({
      name: scenario.name,
      query: scenario.query,
      total: last.total,
      returned: last.returned,
      engine: last.meta && last.meta.read_model ? last.meta.read_model.engine : "legacy-fallback",
      query_mode: last.meta && last.meta.read_model ? (last.meta.read_model.query_mode || last.meta.read_model.version || null) : null,
      cold: stats(cold),
    });
    results[results.length - 1].warm = stats(warm);
  }
  let bytes = null;
  const dbPath = path.join(args.dataDir, "archive.duckdb");
  try { bytes = fs.statSync(dbPath).size; } catch (err) { /* missing */ }
  const report = {
    ok: true,
    generated_at: new Date().toISOString(),
    data_dir: args.dataDir,
    archive_bytes: bytes,
    cold_runs: args.coldRuns,
    warm_runs: args.warmRuns,
    scenarios: results,
    read_model_metrics: da.getReadModelMetrics(),
  };
  const text = JSON.stringify(report, null, 2);
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, text + "\n", "utf8");
  }
  if (args.json) console.log(text);
  else {
    for (const r of results) {
      console.log(`${r.name}: cold p50=${r.cold.p50_ms}ms p95=${r.cold.p95_ms}ms; warm p50=${r.warm.p50_ms}ms p95=${r.warm.p95_ms}ms; total=${r.total}; engine=${r.engine}/${r.query_mode}`);
    }
    if (args.out) console.log(`saved ${args.out}`);
  }
  return 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; }).catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
