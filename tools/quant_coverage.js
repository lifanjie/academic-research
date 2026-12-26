#!/usr/bin/env node
"use strict";

/** P0 覆盖对账（只读已发布快照，不访问上游）。 */
const fs = require("fs");
const path = require("path");
const { getQuantQueryService, resetQuantQueryService } = require("../src/quant_query_service.js");
const { reconcileCoverage } = require("../src/quant_coverage.js");

function parse(argv) {
  const o = { lakeDir: path.resolve(__dirname, "..", "data-lake"), asOf: null, json: false, out: null, details: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--lake-dir") o.lakeDir = path.resolve(argv[++i]);
    else if (a === "--as-of") o.asOf = argv[++i];
    else if (a === "--out") o.out = path.resolve(argv[++i]);
    else if (a === "--summary-only") o.details = false;
    else if (a === "--json") o.json = true;
    else if (a === "--help" || a === "-h") o.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return o;
}

async function coverageReport({ lakeDir, asOf }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(asOf || ""))) throw new Error("as-of 须为 YYYY-MM-DD");
  const { loadManifest } = require("../src/quant_lake.js");
  const manifest = loadManifest(lakeDir);
  const svc = getQuantQueryService({ lakeDir });
  const info = svc._info(null);
  if (info.snapshot_id !== manifest.snapshot_id) {
    throw new Error(`当前 DuckDB 快照 ${info.snapshot_id} 落后于 manifest ${manifest.snapshot_id}；请先 quant_build，避免用旧数据对账`);
  }
  const q = async (sql, params) => (await svc.runSql(null, sql, params)).result.rows;
  const instruments = await q("SELECT code, exchange, status, list_date, delist_date, security_type FROM instruments_history WHERE source = ? ORDER BY code", ["baostock"]);
  const cal = await q("SELECT date FROM trade_calendar WHERE exchange = ? AND is_open = true AND date <= CAST(? AS DATE) ORDER BY date", ["CN", asOf]);
  const openDates = cal.map((r) => String(r.date).slice(0, 10));
  const actual = await q(`SELECT b.code, COUNT(DISTINCT b.trade_date) AS actual, MIN(b.trade_date) AS first_date, MAX(b.trade_date) AS last_date
    FROM bars_daily_raw b JOIN instruments_history i ON i.code = b.code AND i.source = 'baostock'
    WHERE b.source = 'baostock' AND b.adjust = 'none' AND b.trade_date <= CAST(? AS DATE)
      AND b.trade_date >= COALESCE(i.list_date, DATE '1990-01-01')
      AND b.trade_date <= COALESCE(i.delist_date, CAST(? AS DATE))
    GROUP BY b.code`, [asOf, asOf]);
  const report = reconcileCoverage({
    manifest, instruments: instruments.map((r) => ({ ...r, list_date: r.list_date ? String(r.list_date).slice(0, 10) : null, delist_date: r.delist_date ? String(r.delist_date).slice(0, 10) : null })),
    openDates, actualRows: actual.map((r) => ({ code: r.code, actual: Number(r.actual), first_date: r.first_date ? String(r.first_date).slice(0, 10) : null, last_date: r.last_date ? String(r.last_date).slice(0, 10) : null })), asOf,
  });
  return { ...report, snapshot_id: info.snapshot_id, lake_dir: lakeDir, note: "not_requested=尚未抓取，不是市场缺口；missing_rows 仅对已请求 raw+adj 的代码计算。预期交易日按交易日历与证券上市区间估算，不推断停牌/复牌细节。" };
}

async function main() {
  const o = parse(process.argv.slice(2));
  if (o.help) { console.log("用法：node tools/quant_coverage.js --as-of YYYY-MM-DD [--lake-dir data-lake] [--summary-only|--json] [--out file.json]"); return; }
  try {
    const report = await coverageReport(o);
    const output = o.details ? report : { ...report, codes: undefined };
    const text = JSON.stringify(output, null, 2) + "\n";
    if (o.out) { fs.mkdirSync(path.dirname(o.out), { recursive: true }); fs.writeFileSync(o.out, text, "utf8"); }
    if (o.json) console.log(text.trimEnd());
    else {
      const s = report.summary;
      console.log(`[quant_coverage] as_of=${s.as_of} snapshot=${report.snapshot_id}\n- instruments=${s.instruments_total} raw_requested=${s.raw_requested_codes} adj_requested=${s.adj_requested_codes} not_requested=${s.not_requested_codes}\n- requested_complete=${s.requested_complete_codes} with_missing_rows=${s.requested_codes_with_missing_rows} zero_rows=${s.requested_codes_with_zero_rows}\n- expected_rows_for_requested=${s.expected_rows_for_requested} actual=${s.actual_rows_for_requested} missing=${s.missing_rows_for_requested} all_codes_complete=${s.all_codes_complete}`);
      for (const c of report.codes.filter((x) => x.state.startsWith("requested_") && x.missing_rows > 0).slice(0, 10)) console.log(`  gap ${c.code}: expected=${c.expected_sessions} actual=${c.actual_rows} missing=${c.missing_rows} range=${c.window_start}..${c.window_end}`);
    }
  } finally { resetQuantQueryService(); }
}

if (require.main === module) main().catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exitCode = 1; });
module.exports = { coverageReport, parse };
