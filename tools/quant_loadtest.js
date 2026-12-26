#!/usr/bin/env node
"use strict";

/**
 * 本地量化查询并发基准（回环 HTTP + 真实连接池），只测历史库读取，不访问上游。
 * 用法：node tools/quant_loadtest.js [--lake-dir data-lake] [--clients 64] [--duration 15] [--p95-ms 1000] [--json]
 */
const path = require("path");
const { performance } = require("perf_hooks");
const { createDataApiServer } = require("../api/server.js");
const { getQuantQueryService, resetQuantQueryService } = require("../src/quant_query_service.js");

function args(argv) {
  const o = { lakeDir: path.resolve(__dirname, "..", "data-lake"), clients: 64, duration: 15, p95Ms: 1000, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--lake-dir") o.lakeDir = path.resolve(argv[++i]);
    else if (a === "--clients") o.clients = Math.max(1, Math.min(256, Number(argv[++i]) || o.clients));
    else if (a === "--duration") o.duration = Math.max(1, Math.min(300, Number(argv[++i]) || o.duration));
    else if (a === "--p95-ms") o.p95Ms = Math.max(1, Number(argv[++i]) || o.p95Ms);
    else if (a === "--json") o.json = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return o;
}
function pct(sorted, p) { if (!sorted.length) return null; return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p / 100 * sorted.length) - 1))]; }
function r2(n) { return Math.round(n * 100) / 100; }

async function run(o) {
  const service = getQuantQueryService({ lakeDir: o.lakeDir });
  const info = service._info(null);
  const scope = await service.runSql(info.snapshot_id, "SELECT MIN(trade_date) AS min_date, MAX(trade_date) AS max_date, COUNT(DISTINCT code) AS codes FROM bars_daily_raw", []);
  const bounds = scope.result.rows[0];
  if (!bounds || !bounds.max_date) throw new Error("bars_daily_raw 无数据，无法压测");
  const codesRows = await service.runSql(info.snapshot_id, "SELECT DISTINCT code FROM bars_daily_raw ORDER BY code LIMIT 50", []);
  const codes = codesRows.result.rows.map((r) => r.code).filter(Boolean);
  if (!codes.length) throw new Error("没有可查询证券");
  const maxDate = String(bounds.max_date).slice(0, 10);
  const from = new Date(`${maxDate}T00:00:00.000Z`); from.setUTCDate(from.getUTCDate() - 400); const fromDate = from.toISOString().slice(0, 10);
  const server = createDataApiServer({
    dataDir: path.resolve(__dirname, "..", "data"), quantLakeDir: o.lakeDir, rateLimitPerMinute: 0, dailyQuota: 0,
    keysFile: path.join(require("os").tmpdir(), `academic-loadtest-keys-${process.pid}.json`),
    quotaFile: path.join(require("os").tmpdir(), `academic-loadtest-quota-${process.pid}.jsonl`),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/api/v1/quant`;
  const end = performance.now() + o.duration * 1000;
  const latencies = [];
  const kinds = { point: 0, range: 0, cross_section: 0, repeated: 0, status: 0 };
  const errors = [];
  const snapshots = new Set();
  let total = 0;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  async function one(kind) {
    const code = pick(codes);
    let tool = "quant_query";
    let payload;
    if (kind === "point") payload = { dataset: "bars_daily_raw", fields: ["code", "trade_date", "close", "volume"], codes: [code], date_from: fromDate, date_to: maxDate, order_by: "trade_date:desc", limit: 30 };
    else if (kind === "range") payload = { dataset: "bars_daily_raw", fields: ["code", "trade_date", "close", "pct_chg"], codes: [code], date_from: fromDate, date_to: maxDate, limit: 250 };
    else if (kind === "cross_section") payload = { dataset: "bars_daily_raw", fields: ["code", "trade_date", "close", "amount"], where: [{ field: "trade_date", op: "=", value: maxDate }], order_by: "amount:desc", limit: 500 };
    else if (kind === "repeated") payload = { dataset: "bars_daily_raw", fields: ["code", "trade_date", "close"], codes: [codes[0]], date_from: fromDate, date_to: maxDate, order_by: "trade_date:desc", limit: 30 };
    else { tool = "quant_status"; payload = { details: false }; }
    const t0 = performance.now();
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tool, args: payload }) });
      const body = await res.json();
      const ms = performance.now() - t0;
      latencies.push(ms); total += 1; kinds[kind] += 1;
      if (!res.ok || body.ok !== true) errors.push(`${kind}: HTTP ${res.status} ${body.error ? body.error.code : "not_ok"}`);
      if (body.evidence && body.evidence.snapshot_id) snapshots.add(body.evidence.snapshot_id);
    } catch (err) { errors.push(`${kind}: ${err.message}`); }
  }
  const kindsList = ["point", "range", "cross_section", "repeated", "status"];
  await Promise.all(Array.from({ length: o.clients }, async (_, client) => {
    let i = client;
    while (performance.now() < end) { await one(kindsList[i % kindsList.length]); i += 1; }
  }));
  await new Promise((resolve) => server.close(resolve));
  const sorted = latencies.slice().sort((a, b) => a - b);
  const report = {
    ok: errors.length === 0 && (pct(sorted, 95) || Infinity) <= o.p95Ms,
    generated_at: new Date().toISOString(), lake_dir: o.lakeDir, snapshot_id: info.snapshot_id,
    clients: o.clients, duration_seconds: o.duration, p95_gate_ms: o.p95Ms,
    requests: total, requests_per_second: r2(total / o.duration), errors: errors.slice(0, 20), error_count: errors.length,
    latency_ms: { min: r2(Math.min(...latencies)), p50: r2(pct(sorted, 50)), p95: r2(pct(sorted, 95)), p99: r2(pct(sorted, 99)), max: r2(Math.max(...latencies)) },
    kinds, distinct_response_snapshots: Array.from(snapshots),
    upstream_requests: 0, upstream_note: "被测路由只读本地已发布 DuckDB，不构造 Provider、不访问网络。",
    scope: { codes_in_sample: codes.length, max_trade_date: maxDate, from_date: fromDate, rows_in_lake: Number(bounds.codes) >= 0 ? (await service.runSql(info.snapshot_id, "SELECT COUNT(*) AS n FROM bars_daily_raw", [])).result.rows[0].n : null },
    pool_stats: service.stats(),
  };
  return report;
}

async function main() {
  const o = args(process.argv.slice(2));
  if (o.help) { console.log("用法：node tools/quant_loadtest.js [--lake-dir dir] [--clients 64] [--duration 15] [--p95-ms 1000] [--json]"); return; }
  try {
    const report = await run(o);
    if (o.json) console.log(JSON.stringify(report, null, 2));
    else console.log(`[quant_loadtest] ok=${report.ok} requests=${report.requests} rps=${report.requests_per_second} p50=${report.latency_ms.p50}ms p95=${report.latency_ms.p95}ms p99=${report.latency_ms.p99}ms errors=${report.error_count}`);
    process.exitCode = report.ok ? 0 : 1;
  } finally { resetQuantQueryService(); }
}
if (require.main === module) main().catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exit(1); });
module.exports = { run, pct };
