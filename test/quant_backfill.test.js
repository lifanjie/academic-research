"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const lake = require("../src/quant_lake.js");
const backfill = require("../src/quant_backfill.js");
const { getQuantQueryService, resetQuantQueryService } = require("../src/quant_query_service.js");

const LICENSE_REF = "licenses/baostock/TERMS.md";

function provider(dates, calls) {
  return {
    name: "baostock", authorizationRef: LICENSE_REF,
    async fetchInstrumentHistory() {
      return [
        { code: "sh600519", name: "贵州茅台", security_type: "stock", exchange: "sh", board: "main", list_date: "2001-08-27", delist_date: null, status: "listed" },
        { code: "sz000001", name: "平安银行", security_type: "stock", exchange: "sz", board: "main", list_date: "1991-04-03", delist_date: null, status: "listed" },
      ];
    },
    async fetch(capability, params) {
      assert.equal(capability, "tradeCalendar");
      assert.equal(params.year, "2026");
      return { data: { rows: dates.map((d) => ({ date: d, is_open: true, is_last_of_week: d === dates.at(-1), is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false })) } };
    },
    async fetchDailyHistory(code, opts) {
      calls.push({ code, start: opts.start_date, end: opts.end_date, adjustflag: opts.adjustflag });
      const rows = dates.filter((d) => d >= opts.start_date && d <= opts.end_date).map((d) => {
        const rawClose = 100 + Number(d.slice(-2)) - 23;
        return {
          code, date: d, open: rawClose - 1, high: rawClose + 1, low: rawClose - 2, close: rawClose,
          pre_close: rawClose - 0.5, volume: 1000, amount: 100000, turnover_rate: 1.1, pct_chg: 0.5, tradestatus: 1,
          adjust: opts.adjustflag === "1" ? "hfq" : "none", _hfq: opts.adjustflag === "1" ? rawClose * 2 : null,
        };
      });
      return rows.map((r) => opts.adjustflag === "1" ? { ...r, close: r.close * 2, open: r.open * 2, high: r.high * 2, low: r.low * 2, pre_close: r.pre_close * 2 } : r);
    },
  };
}

test("P0 backfill publishes parts, resumes to the new date range, and verifies without duplicate keys", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-p0-backfill-"));
  const lakeDir = path.join(root, "lake");
  try {
    const dates1 = ["2026-12-23", "2026-12-24"];
    const calls = [];
    const p = provider(dates1, calls);
    const prep = await backfill.prepareP0Base({ lakeDir, provider: p, asOf: "2026-12-24", now: () => new Date("2026-12-25T10:00:00Z"), minYear: 2026 });
    assert.equal(prep.instruments.rows, 2);
    assert.equal(prep.trade_calendar.rows, 2);
    const plan = await backfill.planP0({ lakeDir, asOf: "2026-12-24" });
    assert.equal(plan.pending_codes, 2);
    assert.equal(plan.estimated_upstream_requests, 16, "two codes × four 10-year windows × raw/hfq");

    const first = await backfill.runP0({ lakeDir, provider: p, asOf: "2026-12-24", maxRequests: 8, batchSize: 1 });
    assert.equal(first.ok, true);
    assert.equal(first.codes_processed_this_run, 1);
    assert.equal(first.requests_this_run, 8);
    assert.equal(first.stopped_reason, "MAX_REQUESTS");
    assert.equal(first.datasets.bars_daily_raw.parts, 1);

    const second = await backfill.runP0({ lakeDir, provider: p, asOf: "2026-12-24", batchSize: 10 });
    assert.equal(second.ok, true);
    assert.equal(second.status, "completed");
    assert.equal(second.datasets.bars_daily_raw.rows, 4);
    assert.equal(second.datasets.adj_factors.rows, 4);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);

    // Next completed session: same codes only fetch the incremental date range; no overlap is re-fetched.
    const calls2 = [];
    const dates2 = ["2026-12-23", "2026-12-24", "2026-12-25"];
    const p2 = provider(dates2, calls2);
    await backfill.prepareP0Base({ lakeDir, provider: p2, asOf: "2026-12-25", now: () => new Date("2026-12-26T10:00:00Z"), minYear: 2026 });
    const inc = await backfill.runP0({ lakeDir, provider: p2, asOf: "2026-12-25", batchSize: 10 });
    assert.equal(inc.ok, true);
    assert.equal(inc.datasets.bars_daily_raw.rows, 6);
    assert.deepEqual(calls2.map((c) => [c.start, c.end]), [["2026-12-25", "2026-12-25"], ["2026-12-25", "2026-12-25"], ["2026-12-25", "2026-12-25"], ["2026-12-25", "2026-12-25"]]);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
    const built = await lake.buildQuantDb(lakeDir);
    const service = getQuantQueryService({ lakeDir });
    const q = await service.runSql(null, "SELECT code, trade_date, close FROM bars_daily_raw ORDER BY code, trade_date", []);
    assert.equal(q.result.rows.length, 6);
    const incrementalRow = q.result.rows.find((r) => r.code === "sh600519" && String(r.trade_date).startsWith("2026-12-25"));
    assert.equal(Number(incrementalRow.close), 102, "incremental date has deterministic raw close");
    assert.equal(built.snapshot_id, built.snapshot_id);
  } finally {
    resetQuantQueryService();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("P0 backfill stops on an upstream timeout without publishing a partial code or retrying", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-p0-stop-"));
  const lakeDir = path.join(root, "lake");
  try {
    const calls = [];
    const p = provider(["2026-12-24"], calls);
    await backfill.prepareP0Base({ lakeDir, provider: p, asOf: "2026-12-24", now: () => new Date("2026-12-25T10:00:00Z"), minYear: 2026 });
    let n = 0;
    p.fetchDailyHistory = async (code, opts) => {
      calls.push([code, opts.adjustflag]);
      n += 1;
      if (n === 2) throw Object.assign(new Error("upstream timeout"), { code: "BAOSTOCK_TIMEOUT" });
      return [{ code, date: "2026-12-24", open: 1, high: 2, low: 1, close: 1.5, pre_close: 1, volume: 100, amount: 100, turnover_rate: 1, pct_chg: 1, tradestatus: 1 }];
    };
    const r = await backfill.runP0({ lakeDir, provider: p, asOf: "2026-12-24", batchSize: 10 });
    assert.equal(r.ok, false);
    assert.equal(r.status, "paused");
    assert.equal(r.stopped_reason, "BAOSTOCK_TIMEOUT");
    assert.equal(r.codes_processed_this_run, 0);
    assert.equal(r.requests_this_run, 2, "one raw and one failed hfq request; no retry");
    assert.equal(calls.length, 2);
    const m = lake.loadManifest(lakeDir);
    assert.equal(m.datasets.bars_daily_raw?.parts?.length || 0, 0, "failed code is not published as data");
    assert.equal(m.datasets.bars_daily_raw?.rows || 0, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
