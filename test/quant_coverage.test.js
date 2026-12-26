"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { reconcileCoverage } = require("../src/quant_coverage.js");
const lake = require("../src/quant_lake.js");
const backfill = require("../src/quant_backfill.js");

const LICENSE_REF = "licenses/baostock/TERMS.md";

test("coverage reconciliation distinguishes not requested from requested calendar differences", () => {
  const asOf = "2026-12-24";
  const cov = (code) => ({ source: "baostock", code, start: "1990-01-01", end: asOf, kind: "raw", fetched_at: "2026-12-25T00:00:00Z" });
  const manifest = { datasets: {
    bars_daily_raw: { coverage: [cov("sh600000"), cov("sz000001")] },
    adj_factors: { coverage: [{ ...cov("sh600000"), kind: "adj" }, { ...cov("sz000001"), kind: "adj" }] },
  } };
  const instruments = [
    { code: "sh600000", exchange: "sh", status: "listed", list_date: "2026-12-21", delist_date: null, security_type: "stock" },
    { code: "sz000001", exchange: "sz", status: "listed", list_date: "2026-12-21", delist_date: null, security_type: "stock" },
    { code: "sh600015", exchange: "sh", status: "listed", list_date: "2026-12-21", delist_date: null, security_type: "stock" },
  ];
  const report = reconcileCoverage({
    manifest, instruments, openDates: ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"], asOf,
    actualRows: [{ code: "sh600000", actual: 4 }, { code: "sz000001", actual: 2 }],
  });
  assert.equal(report.summary.raw_requested_codes, 2);
  assert.equal(report.summary.not_requested_codes, 1);
  assert.equal(report.summary.requested_complete_codes, 1);
  assert.equal(report.summary.requested_codes_with_missing_rows, 1);
  assert.equal(report.summary.missing_rows_for_requested, 2);
  assert.equal(report.codes.find((x) => x.code === "sz000001").state, "requested_with_missing_rows");
  assert.equal(report.codes.find((x) => x.code === "sh600015").missing_rows, null);
  assert.equal(report.summary.all_codes_complete, false);
});

test("operator repair fills an observed truncated tail without duplicating existing keys", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-p0-repair-"));
  const lakeDir = path.join(root, "lake");
  try {
    const dates = ["2026-12-23", "2026-12-24"];
    let truncate = true;
    const p = {
      name: "baostock", authorizationRef: LICENSE_REF,
      async fetchInstrumentHistory() { return [{ code: "sh600015", security_type: "stock", exchange: "sh", board: "main", list_date: "2026-12-23", delist_date: null, status: "listed" }]; },
      async fetch() { return { data: { rows: dates.map((d) => ({ date: d, is_open: true, is_last_of_week: d === "2026-12-24", is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false })) } }; },
      async fetchDailyHistory(code, o) {
        let use = dates.filter((d) => d >= o.start_date && d <= o.end_date);
        if (truncate && use.includes("2026-12-24")) use = use.filter((d) => d !== "2026-12-24");
        return use.map((d) => ({ code, date: d, open: 10, high: 11, low: 9, close: o.adjustflag === "1" ? 20 : 10, pre_close: 9, volume: 100, amount: 1000, turnover_rate: 1, pct_chg: 1, tradestatus: 1 }));
      },
    };
    await backfill.prepareP0Base({ lakeDir, provider: p, asOf: "2026-12-24", now: () => new Date("2026-12-25T10:00:00Z"), minYear: 2026 });
    const first = await backfill.runP0({ lakeDir, provider: p, asOf: "2026-12-24", batchSize: 10 });
    assert.equal(first.ok, true);
    let m = lake.loadManifest(lakeDir);
    assert.equal(m.datasets.bars_daily_raw.rows, 1, "provider truncation is visible in actual rows");
    truncate = false;
    const repaired = await backfill.runP0({ lakeDir, provider: p, asOf: "2026-12-24", repairRanges: [{ code: "sh600015", start: "2026-12-24" }], resumeAll: false, batchSize: 10, jobId: "repair-test" });
    assert.equal(repaired.ok, true);
    assert.equal(repaired.codes_processed_this_run, 1);
    assert.equal(repaired.requests_this_run, 2);
    m = lake.loadManifest(lakeDir);
    assert.equal(m.datasets.bars_daily_raw.rows, 2);
    assert.equal(m.datasets.adj_factors.rows, 2);
    const verified = await lake.verifyLake(lakeDir);
    assert.equal(verified.ok, true, JSON.stringify(verified.errors));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
