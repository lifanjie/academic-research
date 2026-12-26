"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const lake = require("../src/quant_lake.js");
const { LocalArchive } = require("../src/archive.js");
const { BaostockProvider } = require("../src/baostock_provider.js");

const LICENSE_REF = "licenses/baostock/TERMS.md";

function tmpRoot(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), label));
}

function calendarRow(date, extra) {
  return {
    exchange: "CN", date, is_open: true, is_last_of_week: false, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false,
    source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF,
    fetched_at: "2026-12-25T00:00:00.000Z", revision: 0, ...extra,
  };
}

function barRow(code, date, close, extra) {
  return {
    code, asset_type: "stock", trade_date: date, adjust: "none", open: close - 1, high: close + 1, low: close - 2, close,
    pre_close: close - 0.5, volume: 1000, amount: 100000, turnover_rate: 1.2, pct_chg: 0.5, tradestatus: 1,
    source: "baostock", authorization: "open-licensed", authorization_ref: LICENSE_REF,
    fetched_at: "2026-12-25T00:00:00.000Z", revision: 0, ...extra,
  };
}

test("quant lake: immutable versions, idempotent unchanged write, and fail-closed verification", async () => {
  const root = tmpRoot("ar-quant-lake-ver-");
  const lakeDir = path.join(root, "lake");
  try {
    const rows = [calendarRow("2026-12-24"), calendarRow("2026-12-25", { is_last_of_week: true })];
    const v1 = await lake.writeDatasetVersion(lakeDir, "trade_calendar", rows, { now: () => new Date("2026-12-25T00:00:00Z") });
    assert.equal(v1.written, true);
    assert.equal(v1.rows, 2);
    const manifest1 = lake.loadManifest(lakeDir);
    const file1 = path.join(lakeDir, v1.files[0].file);
    const bytes1 = fs.readFileSync(file1);

    const unchanged = await lake.writeDatasetVersion(lakeDir, "trade_calendar", rows, {});
    assert.equal(unchanged.written, false);
    assert.equal(unchanged.reason, "unchanged");
    assert.equal(unchanged.version, v1.version);

    const changed = await lake.writeDatasetVersion(lakeDir, "trade_calendar", rows.concat([calendarRow("2026-12-28")]), { now: () => new Date("2026-12-25T01:00:00Z") });
    assert.equal(changed.written, true);
    assert.notEqual(changed.version, v1.version);
    assert.equal(changed.rows, 3);
    assert.ok(fs.existsSync(file1), "old version file must remain immutable");
    assert.deepEqual(fs.readFileSync(file1), bytes1, "old version bytes must not change");
    const manifest2 = lake.loadManifest(lakeDir);
    assert.equal(manifest2.datasets.trade_calendar.active_version, changed.version);
    assert.equal(manifest2.datasets.trade_calendar.versions.length, 2);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);

    const read = await lake.readDatasetRows(lakeDir, "trade_calendar");
    assert.deepEqual(read.map((r) => r.date), ["2026-12-24", "2026-12-25", "2026-12-28"]);
    assert.equal(read[1].is_last_of_week, true);

    // tamper with active file -> verify must fail
    fs.appendFileSync(path.join(lakeDir, changed.files[0].file), "tamper");
    const bad = await lake.verifyLake(lakeDir);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => /sha256|字节数/.test(e)));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake: synthetic or missing provenance rows are rejected", async () => {
  const root = tmpRoot("ar-quant-lake-prov-");
  const lakeDir = path.join(root, "lake");
  try {
    await assert.rejects(() => lake.writeDatasetVersion(lakeDir, "trade_calendar", [calendarRow("2026-12-25", { source: "synthetic", authorization: "synthetic", authorization_ref: null })]), /open-licensed/);
    await assert.rejects(() => lake.writeDatasetVersion(lakeDir, "trade_calendar", [calendarRow("2026-12-25", { authorization_ref: null })]), /authorization_ref/);
    await assert.rejects(() => lake.writeDatasetVersion(lakeDir, "trade_calendar", [calendarRow("2026-12-25", { authorization_ref: "licenses/not-exist/file.md" })]), /不存在/);
    await assert.rejects(() => lake.writeDatasetVersion(lakeDir, "trade_calendar", [calendarRow("2026-12-25"), calendarRow("2026-12-25")]), /主键重复/);
    assert.equal(fs.existsSync(path.join(lakeDir, "manifest.json")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake: build typed DuckDB snapshot and run restricted read-only SQL", async () => {
  const root = tmpRoot("ar-quant-lake-sql-");
  const lakeDir = path.join(root, "lake");
  try {
    await lake.writeDatasetVersion(lakeDir, "trade_calendar", [calendarRow("2026-12-24"), calendarRow("2026-12-25")], {});
    await lake.writeDatasetVersion(lakeDir, "bars_daily_raw", [barRow("sh600519", "2026-12-24", 1500), barRow("sh600519", "2026-12-25", 1510), barRow("sz000001", "2026-12-25", 11.2)], {});
    const info = await lake.buildQuantDb(lakeDir, { now: () => new Date("2026-12-25T02:00:00Z") });
    assert.equal(info.schema_version, 1);
    assert.equal(info.datasets.trade_calendar.rows, 2);
    assert.equal(info.datasets.bars_daily_raw.rows, 3);
    assert.ok(fs.existsSync(info.path));
    assert.ok(fs.existsSync(path.join(lakeDir, "current.json")));

    const q = await lake.queryQuantDb(lakeDir, "SELECT code, COUNT(*) AS n, MAX(close) AS max_close FROM bars_daily_raw GROUP BY code ORDER BY code", {});
    assert.equal(q.ok, true);
    assert.deepEqual(q.rows, [{ code: "sh600519", n: 2, max_close: 1510 }, { code: "sz000001", n: 1, max_close: 11.2 }]);
    const cte = await lake.queryQuantDb(lakeDir, "WITH x AS (SELECT code, close FROM bars_daily_raw WHERE close > 100) SELECT COUNT(*) AS n FROM x", {});
    assert.equal(cte.rows[0].n, 2);
    const commented = await lake.queryQuantDb(lakeDir, "-- leading comment\n/* block */\nSELECT COUNT(*) AS n FROM trade_calendar", {});
    assert.equal(commented.rows[0].n, 2);
    const limited = await lake.queryQuantDb(lakeDir, "SELECT code FROM bars_daily_raw ORDER BY code", { maxRows: 2 });
    assert.equal(limited.returned, 2);
    assert.equal(limited.truncated, true);
    assert.equal(limited.rows.length, 2);
    const dateRow = await lake.queryQuantDb(lakeDir, "SELECT MIN(trade_date) AS d FROM bars_daily_raw", {});
    assert.equal(dateRow.rows[0].d, "2026-12-24T00:00:00.000Z");

    for (const badSql of [
      "DELETE FROM bars_daily_raw",
      "DROP TABLE bars_daily_raw",
      "SELECT 1; SELECT 2",
      "PRAGMA database_list",
      "ATTACH 'x.db' AS x",
      `SELECT * FROM read_parquet('${info.path}')`,
    ]) {
      await assert.rejects(() => lake.queryQuantDb(lakeDir, badSql, {}), /只允许|禁止|仅|只读|访问/);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake: archive extraction and provider backfill are idempotent and resumable", async () => {
  const root = tmpRoot("ar-quant-lake-sync-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    archive.append("tradeCalendar", [
      { key: "2026-12-25", source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF, data_status: "open-licensed", value: { date: "2026-12-25", is_open: true, is_last_of_week: true, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false } },
    ]);
    const collected = lake.collectFromArchive(dataDir, ["trade_calendar"]);
    assert.equal(collected.trade_calendar.length, 1);
    assert.equal(collected.trade_calendar[0].exchange, "CN");
    const w = await lake.writeDatasetVersion(lakeDir, "trade_calendar", collected.trade_calendar, {});
    assert.equal(w.written, true);

    const calls = [];
    const fakeProvider = {
      name: "baostock", authorizationRef: LICENSE_REF,
      async fetchDailyHistory(code, opts) {
        calls.push([code, opts.start_date, opts.end_date]);
        return [
          { date: "2026-12-24", open: 1490, high: 1510, low: 1480, close: 1500, pre_close: 1495, volume: 100000, amount: 150000000, turnover_rate: 0.8, pct_chg: 0.3, tradestatus: 1, adjust: "none" },
          { date: "2026-12-25", open: 1501, high: 1520, low: 1495, close: 1510, pre_close: 1500, volume: 110000, amount: 166000000, turnover_rate: 0.9, pct_chg: 0.67, tradestatus: 1, adjust: "none" },
        ];
      },
    };
    const first = await lake.syncBarsFromProvider({ lakeDir, provider: fakeProvider, codes: ["sh600519", "sz000001"], start: "2026-12-24", end: "2026-12-25", maxRequests: 1, resume: true });
    assert.equal(first.ok, true);
    assert.equal(first.fetched_codes, 1);
    assert.equal(first.added_rows, 2);
    assert.equal(first.stopped_reason, "MAX_REQUESTS");
    assert.equal(first.written, true);
    assert.equal(calls.length, 1);

    const second = await lake.syncBarsFromProvider({ lakeDir, provider: fakeProvider, codes: ["sh600519", "sz000001"], start: "2026-12-24", end: "2026-12-25", maxRequests: 2, resume: true });
    assert.equal(second.ok, true);
    assert.equal(second.skipped_covered, 1);
    assert.equal(second.fetched_codes, 1);
    assert.equal(calls.length, 2);
    assert.equal(second.added_rows, 2);
    assert.equal(second.active_rows, 4);

    const third = await lake.syncBarsFromProvider({ lakeDir, provider: fakeProvider, codes: ["sh600519", "sz000001"], start: "2026-12-24", end: "2026-12-25", maxRequests: 5, resume: true });
    assert.equal(third.ok, true);
    assert.equal(third.fetched_codes, 0);
    assert.equal(third.skipped_covered, 2);
    assert.equal(third.written, false);
    assert.equal(calls.length, 2, "covered codes must not hit upstream again");
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant sync CLI: plan, archive run, verify, build, query and exit codes smoke", async () => {
  const root = tmpRoot("ar-quant-lake-cli-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    archive.append("tradeCalendar", [{ key: "2026-12-25", source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF, data_status: "open-licensed", value: { date: "2026-12-25", is_open: true, is_last_of_week: true, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false } }]);
    const run = (script, args) => spawnSync(process.execPath, [path.join(__dirname, "..", "tools", script), ...args], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    let r = run("quant_sync.js", ["plan", "--lake-dir", lakeDir, "--data-dir", dataDir, "--datasets", "trade_calendar", "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).dry_run, true);
    r = run("quant_sync.js", ["run", "--lake-dir", lakeDir, "--data-dir", dataDir, "--datasets", "trade_calendar", "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).results[0].written, true);
    r = run("quant_sync.js", ["run", "--lake-dir", lakeDir, "--data-dir", dataDir, "--datasets", "trade_calendar", "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).results[0].written, false);
    r = run("quant_verify.js", ["--lake-dir", lakeDir, "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).ok, true);
    r = run("quant_build.js", ["--lake-dir", lakeDir, "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).datasets.trade_calendar.rows, 1);
    r = run("quant_query.js", ["--lake-dir", lakeDir, "--sql", "SELECT COUNT(*) AS n FROM trade_calendar", "--json"]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).rows[0].n, 1);
    r = run("quant_query.js", ["--lake-dir", lakeDir, "--sql", "DELETE FROM trade_calendar"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /只允许/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("BaoStock fetchDailyHistory keeps explicit adjustflag and raw share units for quant lake", async () => {
  const calls = [];
  const provider = new BaostockProvider({
    bridge: async (req) => {
      calls.push(req);
      return { ok: true, rows: [
        { date: "2026-12-24", open: "1490", high: "1510", low: "1480", close: "1500", preclose: "1495", volume: "100000", amount: "150000000", adjustflag: "3", turn: "0.8", tradestatus: "1", pctChg: "0.33" },
        { date: "2026-12-25", open: "", high: "", low: "", close: "", preclose: "1500", volume: "", amount: "", adjustflag: "3", turn: "", tradestatus: "0", pctChg: "" },
      ] };
    },
  });
  const rows = await provider.fetchDailyHistory("sh600519", { start_date: "2026-12-24", end_date: "2026-12-25", adjustflag: "3" });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { action: "kline_history", params: { code: "sh.600519", start_date: "2026-12-24", end_date: "2026-12-25", frequency: "d", adjustflag: "3" } });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].adjust, "none");
  assert.equal(rows[0].volume, 100000, "volume stays in raw shares for the lake");
  assert.equal(rows[0].turnover_rate, 0.8);
  assert.equal(rows[0].pct_chg, 0.33);
  assert.equal(rows[1].tradestatus, 0);
  assert.equal(rows[1].close, null);
  await assert.rejects(() => provider.fetchDailyHistory("sh600519", { start_date: "2026-12-25", end_date: "2026-12-24" }), /start_date/);
  await assert.rejects(() => provider.fetchDailyHistory("sh600519", { start_date: "2026-12-24", end_date: "2026-12-25", adjustflag: "9" }), /adjustflag/);
});

test("quant lake Phase 2 collectors: macro_obs, valuation_daily, index_membership and fundamentals_pit", async () => {
  const root = tmpRoot("ar-quant-lake-p2-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    const base = { source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF, data_status: "open-licensed" };
    archive.append("macro", [{ ...base, key: "demo:gdp_yoy|2026-09", value: { indicator: "demo:gdp_yoy", period: "2026-09", value: 5.1, unit: "%", indicator_name: "GDP YoY", attribution: "Demo Statistics Office" } }]);
    archive.append("valuation", [
      { ...base, key: "sh600519|市盈率(TTM)|2026-12-24", value: { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-24", value: 22.5, unit: "倍" } },
      { ...base, key: "sh600519|市净率|2026-12-24", value: { code: "sh600519", indicator: "市净率", date: "2026-12-24", value: 8.1, unit: "倍" } },
    ]);
    archive.append("indexMembership", [{ ...base, key: "2026-12-14|000300|sz000001", value: { trade_date: "2026-12-14", index_code: "000300", code: "sz000001", name: "平安银行" } }]);
    archive.append("indexConstituent", [{ ...base, key: "sh000300|sz000001", value: { index_code: "sh000300", code: "sz000001", name: "平安银行" } }]);
    archive.append("earningsReport", [{ ...base, key: "2025-09-30|sh600519", value: { report_date: "2025-09-30", code: "sh600519", announcement_date: "2025-10-25" } }]);
    archive.append("disclosureSchedule", [{ ...base, key: "2025-06-30|沪深A股|sh600519", value: { report_date: "2025-06-30", code: "sh600519", actual_disclosure: "2025-08-15", first_appointment: "2025-08-20" } }]);
    archive.append("finance", [
      { ...base, key: "sh600519|2025-12-31|roe", value: { report_period: "2025-12-31", metric: "roe", value: 15.2, unit: "%", announcement_date: "2026-03-20" } },
      { ...base, key: "sh600519|2025-12-31|revenue", value: { report_period: "2025-12-31", metric: "revenue", value: 1000, unit: "元" } },
      { ...base, key: "sh600519|2025-09-30|eps", value: { report_period: "2025-09-30", metric: "eps", value: 45.2, unit: "元" } },
      { ...base, key: "sh600519|2025-06-30|net_margin", value: { report_period: "2025-06-30", metric: "net_margin", value: 51.3, unit: "%" } },
    ]);
    archive.append("financeSheet", [{ ...base, key: "sh600519|2025-12-31|revenue", value: { report_date: "2025-12-31", metric_name: "revenue", value: 1000, statement: "profit", announcement_date: "2026-03-25" } }]);

    const datasets = ["macro_obs", "valuation_daily", "index_membership", "fundamentals_pit"];
    const collected = lake.collectFromArchive(dataDir, datasets);
    assert.equal(collected.macro_obs.length, 1);
    assert.equal(collected.valuation_daily.length, 2);
    assert.equal(collected.index_membership.length, 2);
    assert.equal(collected.fundamentals_pit.length, 5);
    assert.equal(collected.fundamentals_pit.find((r) => r.metric === "roe").announcement_date, "2026-03-20");
    assert.equal(collected.fundamentals_pit.find((r) => r.metric === "revenue" && r.statement_type === "finance").announcement_date, null);
    assert.equal(collected.fundamentals_pit.find((r) => r.statement_type === "profit").announcement_date, "2026-03-25");
    assert.equal(collected.fundamentals_pit.find((r) => r.metric === "eps").announcement_date, "2025-10-25");
    assert.equal(collected.fundamentals_pit.find((r) => r.metric === "net_margin").announcement_date, "2025-08-15");

    for (const dataset of datasets) await lake.writeDatasetVersion(lakeDir, dataset, collected[dataset], {});
    const info = await lake.buildQuantDb(lakeDir, {});
    assert.equal(info.datasets.macro_obs.rows, 1);
    assert.equal(info.datasets.valuation_daily.rows, 2);
    assert.equal(info.datasets.index_membership.rows, 2);
    assert.equal(info.datasets.fundamentals_pit.rows, 5);
    const q = await lake.queryQuantDb(lakeDir, "SELECT metric, announcement_date FROM fundamentals_pit WHERE announcement_date IS NOT NULL AND announcement_date <= DATE '2026-03-22' ORDER BY metric, announcement_date", {});
    assert.deepEqual(q.rows.map((r) => r.metric), ["eps", "net_margin", "roe"]);
    assert.equal(q.rows[2].announcement_date, "2026-03-20T00:00:00.000Z");
    const sectorPe = await lake.queryQuantDb(lakeDir, "SELECT indicator, value FROM valuation_daily WHERE code = 'sh600519' AND indicator = '市盈率(TTM)'", {});
    assert.equal(sectorPe.rows[0].value, 22.5);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake: adj_factors provider sync is resumable and BaoStock derives hfq/raw factor", async () => {
  const root = tmpRoot("ar-quant-lake-adj-");
  const lakeDir = path.join(root, "lake");
  try {
    const calls = [];
    const fakeProvider = {
      name: "baostock", authorizationRef: LICENSE_REF,
      async fetchAdjustFactorHistory(code, opts) {
        calls.push(code);
        return [
          { code, trade_date: "2026-12-24", factor: 2.0, factor_type: "hfq", base_adjust: "none" },
          { code, trade_date: "2026-12-25", factor: 2.5, factor_type: "hfq", base_adjust: "none" },
        ];
      },
    };
    const first = await lake.syncAdjFactorsFromProvider({ lakeDir, provider: fakeProvider, codes: ["sh600519"], start: "2026-12-24", end: "2026-12-25", maxRequests: 1, resume: true });
    assert.equal(first.ok, true);
    assert.equal(first.fetched_codes, 1);
    assert.equal(first.added_rows, 2);
    assert.equal(first.written, true);
    const second = await lake.syncAdjFactorsFromProvider({ lakeDir, provider: fakeProvider, codes: ["sh600519"], start: "2026-12-24", end: "2026-12-25", maxRequests: 1, resume: true });
    assert.equal(second.fetched_codes, 0);
    assert.equal(second.skipped_covered, 1);
    assert.equal(second.written, false);
    assert.equal(calls.length, 1);
    const rows = await lake.readDatasetRows(lakeDir, "adj_factors");
    assert.deepEqual(rows.map((r) => [r.trade_date, r.factor]), [["2026-12-24", 2], ["2026-12-25", 2.5]]);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  const bridgeCalls = [];
  const provider = new BaostockProvider({
    bridge: async (req) => {
      bridgeCalls.push(req.params.adjustflag);
      const hfq = req.params.adjustflag === "1";
      return { ok: true, rows: [
        { date: "2026-12-24", open: "9", high: "11", low: "8", close: hfq ? "20" : "10", preclose: "9.8", volume: "1000", amount: "10000", adjustflag: req.params.adjustflag, turn: "1", tradestatus: "1", pctChg: "1" },
        { date: "2026-12-25", open: "10", high: "12", low: "9", close: hfq ? "22" : "11", preclose: "10", volume: "1100", amount: "11000", adjustflag: req.params.adjustflag, turn: "1", tradestatus: "1", pctChg: "1" },
      ] };
    },
  });
  const factors = await provider.fetchAdjustFactorHistory("sh600519", { start_date: "2026-12-24", end_date: "2026-12-25" });
  assert.deepEqual(bridgeCalls, ["3", "1"]);
  assert.deepEqual(factors.map((r) => [r.trade_date, r.factor, r.factor_type]), [["2026-12-24", 2, "hfq"], ["2026-12-25", 2, "hfq"]]);
});


test("quant lake ETF/index collectors: etf_daily merges NAV premium, etf_holdings and index_daily", async () => {
  const root = tmpRoot("ar-quant-lake-etf-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    const base = { source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF, data_status: "open-licensed" };
    archive.append("etfKlineHistory", [{ ...base, key: "sh510300|2026-12-24", params: { code: "sh510300" }, value: { time: "2026-12-24", open: 4.05, high: 4.1, low: 4.04, close: 4.07, volume: 1000, amount: 4070 } }]);
    archive.append("etfNavHistory", [{ ...base, key: "sh510300|2026-12-24", params: { code: "sh510300" }, value: { date: "2026-12-24", unit_nav: 4.0, accumulated_nav: 1.8, daily_return_pct: 0.1 } }]);
    archive.append("etfHoldingsDetail", [{ ...base, key: "etf_holdings_line", params: { code: "sh510300" }, value: { code: "sh510300", security_code: "600519", security_name: "贵州茅台", market_code: "101", quantity: 100, latest_price: 1500, currency: "CNY", fx_rate: 1, market_value: 150000, valuation_method: "行情", weight_pct: 4.2 } }]);
    archive.append("indexKline", [{ ...base, key: "sh000300|2026-12-24", params: { code: "sh000300" }, value: { time: "2026-12-24", open: 4000, high: 4010, low: 3990, close: 4005, volume: 100 } }]);
    const datasets = ["etf_daily", "etf_holdings", "index_daily"];
    const collected = lake.collectFromArchive(dataDir, datasets);
    assert.equal(collected.etf_daily.length, 1);
    assert.equal(collected.etf_daily[0].code, "sh510300");
    assert.equal(collected.etf_daily[0].unit_nav, 4.0);
    assert.equal(collected.etf_daily[0].premium_discount_pct, 1.75);
    assert.equal(collected.etf_holdings.length, 1);
    assert.equal(collected.etf_holdings[0].security_code, "600519");
    assert.equal(collected.etf_holdings[0].weight_pct, 4.2);
    assert.equal(collected.index_daily.length, 1);
    assert.equal(collected.index_daily[0].index_code, "sh000300");
    assert.equal(collected.index_daily[0].close, 4005);
    for (const ds of datasets) await lake.writeDatasetVersion(lakeDir, ds, collected[ds], {});
    const info = await lake.buildQuantDb(lakeDir, {});
    assert.equal(info.datasets.etf_daily.rows, 1);
    const q = await lake.queryQuantDb(lakeDir, "SELECT code, close, unit_nav, premium_discount_pct FROM etf_daily WHERE code = 'sh510300'", {});
    assert.equal(q.rows[0].close, 4.07);
    assert.equal(q.rows[0].premium_discount_pct, 1.75);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake events mart: normalizes event dates, constraints and deduplicates snapshots", async () => {
  const root = tmpRoot("ar-quant-lake-events-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    const base = { source: "test_source", authorization: "open-licensed", authorization_ref: LICENSE_REF, data_status: "open-licensed" };
    archive.append("suspension", [
      { ...base, key: "sh600519|2026-12-24", value: { code: "sh600519", date: "2026-12-24", reason: "停牌" } },
      { ...base, key: "sh600519|2026-12-24", value: { code: "sh600519", date: "2026-12-24", reason: "停牌" } },
    ]);
    archive.append("limitUp", [{ ...base, key: "sh600519|2026-12-24", value: { code: "sh600519", date: "2026-12-24", limit_price: 1600 } }]);
    const collected = lake.collectFromArchive(dataDir, ["events"]);
    assert.equal(collected.events.length, 2);
    const suspended = collected.events.find((r) => r.event_type === "suspension");
    assert.equal(suspended.event_date, "2026-12-24");
    assert.equal(suspended.tradable, false);
    assert.equal(suspended.code, "sh600519");
    await lake.writeDatasetVersion(lakeDir, "events", collected.events, {});
    const info = await lake.buildQuantDb(lakeDir, {});
    assert.equal(info.datasets.events.rows, 2);
    const q = await lake.queryQuantDb(lakeDir, "SELECT event_type, tradable FROM events ORDER BY event_type", {});
    assert.deepEqual(q.rows, [{ event_type: "limit_up", tradable: true }, { event_type: "suspension", tradable: false }]);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("quant lake fund_flow_daily collector keeps open-licensed history and builds typed DuckDB rows", async () => {
  const root = tmpRoot("ar-quant-lake-fundflow-");
  const lakeDir = path.join(root, "lake");
  const dataDir = path.join(root, "data");
  try {
    const archive = new LocalArchive(dataDir);
    const base = {
      source: "akshare",
      authorization: "open-licensed",
      authorization_ref: "licenses/akshare/LICENSE.md",
      data_status: "open-licensed",
    };
    const value = (date, mainNet) => ({
      date, main_net: mainNet, small_net: 1, medium_net: 2, large_net: 3, super_large_net: 4,
      close: 1500.5, pct_change: 1.2, main_net_ratio: -2.3, super_large_net_ratio: -1.1,
      large_net_ratio: -1.2, medium_net_ratio: 0.5, small_net_ratio: 0.1,
      total_net: mainNet, retail_net: 3, main_net_5d: -500, main_net_10d: null, main_net_20d: null,
    });
    archive.append("fundFlow", [
      { ...base, key: "sh600519|2026-12-24", params: { code: "sh600519", limit: 5 }, value: value("2026-12-24", -100) },
      { ...base, key: "sh600519|2026-12-25", params: { code: "sh600519", limit: 5 }, value: value("2026-12-25", 200) },
      {
        ...base, source: "synthetic", authorization: "synthetic", authorization_ref: null,
        data_status: "sample", key: "sh600519|2026-12-26", params: { code: "sh600519" },
        value: value("2026-12-26", 999),
      },
    ]);
    const collected = lake.collectFromArchive(dataDir, ["fund_flow_daily"]);
    assert.equal(collected.fund_flow_daily.length, 2);
    const older = collected.fund_flow_daily.find((r) => r.trade_date === "2026-12-24");
    assert.equal(older.code, "sh600519");
    assert.equal(older.main_net, -100);
    assert.equal(older.close, 1500.5);
    assert.equal(older.pct_change, 1.2);
    assert.equal(older.main_net_5d, -500);
    assert.equal(older.main_net_10d, null);
    assert.equal(older.source, "akshare");
    assert.equal(older.authorization_ref, "licenses/akshare/LICENSE.md");
    assert.equal(collected.fund_flow_daily.some((r) => r.trade_date === "2026-12-26"), false);

    await lake.writeDatasetVersion(lakeDir, "fund_flow_daily", collected.fund_flow_daily, {});
    const info = await lake.buildQuantDb(lakeDir, {});
    assert.equal(info.datasets.fund_flow_daily.rows, 2);
    const q = await lake.queryQuantDb(
      lakeDir,
      "SELECT code, trade_date, main_net, close, pct_change FROM fund_flow_daily WHERE code = 'sh600519' ORDER BY trade_date",
      {}
    );
    assert.equal(q.rows.length, 2);
    assert.equal(q.rows[0].main_net, -100);
    assert.equal(q.rows[0].trade_date, "2026-12-24T00:00:00.000Z");
    assert.equal(q.rows[0].close, 1500.5);
    assert.equal((await lake.verifyLake(lakeDir)).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
