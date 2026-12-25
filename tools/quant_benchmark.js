#!/usr/bin/env node
"use strict";

/**
 * 量化湖 DuckDB 只读快照基准（不访问上游、不写 data/ 或 data-lake/）。
 * 用法：node tools/quant_benchmark.js [--lake-dir data-lake] [--runs 20] [--json]
 */

const path = require("path");
const { performance } = require("perf_hooks");
const { queryQuantDb, loadManifest } = require("../src/quant_lake");

const DEFAULT_LAKE = path.resolve(__dirname, "..", "data-lake");

const QUERIES = [
  { name: "macro_count", sql: "SELECT COUNT(*) AS n FROM macro_obs" },
  { name: "macro_group_source", sql: "SELECT source, COUNT(*) AS n FROM macro_obs GROUP BY source ORDER BY n DESC, source" },
  { name: "macro_filter_count", sql: "SELECT COUNT(*) AS n FROM macro_obs WHERE indicator LIKE 'worldbank:%'" },
  { name: "valuation_group_indicator", sql: "SELECT indicator, COUNT(*) AS n, ROUND(AVG(value), 4) AS avg_value FROM valuation_daily GROUP BY indicator ORDER BY indicator" },
  { name: "fundamentals_pit_count", sql: "SELECT COUNT(*) AS n, COUNT(announcement_date) AS with_ann FROM fundamentals_pit" },
  { name: "etf_nav_premium", sql: "SELECT code, trade_date, close, unit_nav, premium_discount_pct FROM etf_daily WHERE unit_nav IS NOT NULL ORDER BY code, trade_date" },
  { name: "etf_holdings_top20", sql: "SELECT code, snapshot_date, security_code, security_name, weight_pct FROM etf_holdings ORDER BY weight_pct DESC LIMIT 20" },
  { name: "index_daily_5", sql: "SELECT index_code, trade_date, open, high, low, close, volume FROM index_daily ORDER BY trade_date DESC LIMIT 5" },
  { name: "wide_rows_500", sql: "SELECT * FROM macro_obs ORDER BY indicator, period LIMIT 500" },
];

function parseArgs(argv) {
  const args = { lakeDir: DEFAULT_LAKE, runs: 20, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--lake-dir") args.lakeDir = path.resolve(argv[++i] || args.lakeDir);
    else if (a === "--runs") args.runs = Math.max(1, Math.min(200, Number.parseInt(argv[++i], 10) || 20));
    else if (a === "--json") args.json = true;
    else if (a === "--help" || a === "-h") {
      console.log("Usage: node tools/quant_benchmark.js [--lake-dir data-lake] [--runs 20] [--json]");
      process.exit(0);
    } else {
      throw new Error(`未知参数：${a}`);
    }
  }
  return args;
}

function round2(v) { return Math.round(v * 100) / 100; }
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function runBenchmark({ lakeDir = DEFAULT_LAKE, runs = 20 } = {}) {
  const manifest = loadManifest(lakeDir);
  const current = manifest && manifest.snapshot_id ? manifest : null;
  if (!current) throw new Error("lake manifest 缺少 snapshot_id（请先运行 quant_build）");
  const results = [];
  for (const q of QUERIES) {
    // 一次 warmup，不计入统计；不吞错误：任何失败都会让基准失败。
    const warm = await queryQuantDb(lakeDir, q.sql, { maxRows: 10000 });
    if (!warm.ok || warm.ok_sql === false) throw new Error(`query ${q.name} failed: ${warm.error || "unknown"}`);
    const times = [];
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      const r = await queryQuantDb(lakeDir, q.sql, { maxRows: 10000 });
      const ms = performance.now() - t0;
      if (!r.ok || r.ok_sql === false) throw new Error(`query ${q.name} failed at run ${i}: ${r.error || "unknown"}`);
      times.push(ms);
    }
    const sorted = times.slice().sort((a, b) => a - b);
    const sum = times.reduce((a, b) => a + b, 0);
    results.push({
      name: q.name, sql: q.sql, rows: warm.returned, columns: warm.columns,
      min_ms: round2(sorted[0]), median_ms: round2(percentile(sorted, 50)), p95_ms: round2(percentile(sorted, 95)),
      mean_ms: round2(sum / times.length), runs,
    });
  }
  const totalMedian = results.reduce((a, r) => a + r.median_ms, 0);
  return {
    generated_at: new Date().toISOString(),
    lake_dir: lakeDir,
    snapshot_id: manifest.snapshot_id,
    duckdb: current.duckdb || null,
    datasets: Object.fromEntries(Object.entries(manifest.datasets || {}).map(([k, v]) => [k, v.rows])),
    runs_per_query: runs,
    note: "单进程顺序只读查询基准，含 JS 包装与行物化；非并发压测，不作为生产 SLA 承诺。",
    queries: results,
    total_median_ms: round2(totalMedian),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const report = await runBenchmark(args);
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`[quant_benchmark] snapshot=${report.snapshot_id} runs=${report.runs_per_query}`);
    for (const r of report.queries) console.log(`${r.name.padEnd(28)} rows=${String(r.rows).padStart(5)} median=${r.median_ms.toFixed(2)}ms p95=${r.p95_ms.toFixed(2)}ms`);
    console.log(`total_median_ms=${report.total_median_ms}`);
  }
}

if (require.main === module) {
  main().catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exit(1); });
}

module.exports = { runBenchmark, QUERIES };
