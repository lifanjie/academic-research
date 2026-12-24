"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { EventEmitter } = require("events");
const { PassThrough, Writable } = require("stream");

const { BaostockProvider, resampleRows } = require("../src/baostock_provider.js");
const { runBaostockBridge, resetBaostockBridgeState } = require("../src/baostock_bridge.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { AKShareProvider } = require("../src/akshare_provider.js");

const NOW = () => Date.UTC(2026, 11, 17, 2, 0, 0);

test("baostock metadata and enabled registry entry (license record, capability list)", () => {
  const provider = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  assert.equal(provider.name, "baostock");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/baostock/TERMS.md");
  assert.deepEqual(provider.capabilities(), ["quote", "kline", "tradeCalendar", "indexConstituent", "indexMembership", "companyProfile", "valuation", "finance", "suspension", "earningsForecast", "earningsExpress", "minute", "technical"]);
  const source = inspectSources().sources.find((s) => s.id === "baostock");
  assert.equal(source.status, "enabled");
  assert.equal(source.authorization_ref, "licenses/baostock/TERMS.md");
  assert.equal(source.license_file_exists, true);
  assert.doesNotThrow(() => validateProvider(provider, source));
});

test("baostock quote maps BaoStock rows: volume shares→lots(/100), turnover %, adjustflag=3 unadjusted", async () => {
  const calls = [];
  const bridge = async (req) => {
    calls.push(req);
    return {
      ok: true, rows: [
        { date: "2026-12-15", open: "1535.8", high: "1558.73", low: "1520.9", close: "1525.0", volume: "3688737", amount: "5667197700.89", turn: "0.2951", tradestatus: "1" },
        { date: "2026-12-16", open: "1521.11", high: "1528.85", low: "1503.88", close: "1514.02", volume: "2820869", amount: "4272482854.47", turn: "0.2257", tradestatus: "1" },
        { date: "2026-12-14", open: "1535.0", high: "1549.89", low: "1533.01", close: "1539.8", volume: "2760865", amount: "4262662515.32", turn: "0.2197", tradestatus: "1" },
      ],
    };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("quote", { code: "600519", limit: 2 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.fields, ["date", "open", "high", "low", "close", "volume", "amount", "turnover"]);
  assert.deepEqual(res.data.rows.map((r) => r.date), ["2026-12-16", "2026-12-15"]);
  assert.equal(res.data.rows[0].volume, 2820869 / 100);
  assert.equal(res.data.rows[0].turnover, 0.2257);
  assert.equal(res.data.rows[0].amount, 4272482854.47);
  assert.equal(res.data.adj, "none");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "kline_history");
  assert.equal(calls[0].params.code, "sh.600519");
  assert.equal(calls[0].params.frequency, "d");
  assert.equal(calls[0].params.adjustflag, "3");
  assert.equal(calls[0].params.end_date, "2026-12-17");
  assert.equal(calls[0].params.start_date, "2026-11-17");
});

test("baostock kline: qfq daily (adjustflag=2) and local week/month resample (open first, close last, high/low extremes, volume/amount sums)", async () => {
  const rows = [
    { date: "2026-12-07", open: "10", high: "12", low: "9", close: "11", volume: "1000", amount: "10000" },
    { date: "2026-12-08", open: "11", high: "13", low: "8", close: "12", volume: "2000", amount: "20000" },
    { date: "2026-12-11", open: "12", high: "12.5", low: "10", close: "11.5", volume: "500", amount: "5000" },
    { date: "2026-12-14", open: "20", high: "21", low: "19", close: "20.5", volume: "100", amount: "1000" },
    { date: "2026-12-15", open: "20.5", high: "23", low: "20", close: "22", volume: "200", amount: "2000" },
  ];
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const weekly = await provider.fetch("kline", { code: "sh600519", period: "week", count: 2 });
  assert.equal(weekly.data.adj, "qfq");
  assert.equal(weekly.data.period, "week");
  assert.equal(calls[0].params.adjustflag, "2");
  assert.deepEqual(weekly.data.rows, [
    { date: "2026-12-11", open: 10, high: 13, low: 8, close: 11.5, volume: 35, amount: 35000, turnover: null },
    { date: "2026-12-15", open: 20, high: 23, low: 19, close: 22, volume: 3, amount: 3000, turnover: null },
  ]);
  const daily = await provider.fetch("kline", { code: "sh600519", period: "day", count: 2 });
  assert.deepEqual(daily.data.rows.map((r) => r.date), ["2026-12-14", "2026-12-15"]);
  assert.deepEqual(daily.data.rows[0], { date: "2026-12-14", open: 20, high: 21, low: 19, close: 20.5, volume: 1, amount: 1000, turnover: null });
  assert.equal(resampleRows([{ date: "2026-01-05", open: 1, high: 2, low: 0.5, close: 1.5, volume: 10, amount: 100 }, { date: "2026-01-30", open: 1.5, high: 3, low: 1, close: 2, volume: 20, amount: 200 }], "month")[0].close, 2);
});

test("baostock tradeCalendar: full-year calendar for last-of flags, weekends closed, trading_only/limit/offset", async () => {
  const calls = [];
  const openDates = new Set(["2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
  const bridge = async (req) => {
    calls.push(req);
    const rows = [];
    for (let d = 1; d <= 31; d++) {
      const ds = `2026-12-${String(d).padStart(2, "0")}`;
      rows.push({ calendar_date: ds, is_trading_day: openDates.has(ds) ? "1" : "0" });
    }
    return { ok: true, rows: rows.filter((r) => r.calendar_date >= req.params.start_date && r.calendar_date <= req.params.end_date) };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("tradeCalendar", { start: "2026-12-18", end: "2026-12-22" });
  assert.equal(calls[0].action, "trade_dates");
  assert.equal(calls[0].params.start_date, "2026-12-18");
  assert.equal(calls[0].params.end_date, "2026-12-31", "queries to year end to compute last-of-week/month/quarter/year");
  assert.equal(res.data.count, 5);
  const byDate = Object.fromEntries(res.data.rows.map((r) => [r.date, r]));
  assert.deepEqual(byDate["2026-12-18"], { date: "2026-12-18", is_open: true, is_last_of_week: true, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false });
  assert.equal(byDate["2026-12-19"].is_open, false);
  assert.equal(byDate["2026-12-20"].is_open, false);
  assert.equal(byDate["2026-12-21"].is_last_of_week, false, "week still has 12-22");
  const only = await provider.fetch("tradeCalendar", { start: "2026-12-18", end: "2026-12-22", trading_only: true, limit: 2, offset: 1 });
  assert.deepEqual(only.data.rows.map((r) => r.date), ["2026-12-21", "2026-12-22"]);
  assert.equal(only.data.total, 3);
  await assert.rejects(() => provider.fetch("tradeCalendar", { start: "2026-12-18", end: "2026-12-22", trading_only: "maybe" }), (err) => err.code === "INVALID_PARAM");
});

test("baostock unsupported capability and bridge error mapping", async () => {
  const provider = new BaostockProvider({ bridge: async () => { throw new Error("should not be called"); }, now: NOW });
  await assert.rejects(() => provider.fetch("dividend", { code: "sh600519" }), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new BaostockProvider({ bridge: async () => ({ ok: false, error: { code: "BAOSTOCK_QUERY_FAILED", message: "query: error_code=10001000" } }), now: NOW });
  await assert.rejects(() => failed.fetch("quote", { code: "sh600519", limit: 2 }), (err) => err.code === "BAOSTOCK_QUERY_FAILED");
  const thrown = new BaostockProvider({ bridge: async () => { throw new Error("spawn failed"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("quote", { code: "sh600519", limit: 2 }), (err) => err.code === "BAOSTOCK_BRIDGE_ERROR");
});

test("SourceRouter failover: akshare quote fails -> baostock returns mapped rows (policy order includes baostock)", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.order.quote.slice(0, 3), ["akshare", "akshare_sina", "baostock"]);
  assert.ok(policy.crosscheck.kline.includes("baostock"));
  assert.ok(policy.crosscheck.tradeCalendar.includes("baostock"));
  const failingAk = new AKShareProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }), now: NOW });
  const bs = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [{ date: "2026-12-16", open: "1521.11", high: "1528.85", low: "1503.88", close: "1514.02", volume: "2820869", amount: "4272482854.47", turn: "0.2257" }] }), now: NOW });
  const router = new SourceRouter({ providers: [failingAk, bs], policy });
  const res = await router.fetchWithFailover("quote", { code: "sh600519", limit: 1 }, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.rows[0].close, 1514.02);
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok]), [["akshare", false], ["baostock", true]]);
});

function makeFakeSpawn(starts, respond) {
  return () => {
    starts.push(Date.now());
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.input = "";
    child.stdin = new Writable({
      write(chunk, enc, cb) { child.input += chunk.toString(); cb(); },
    });
    child.kill = () => {};
    setImmediate(() => {
      const payload = respond(child.input, starts.length);
      child.stdout.write(JSON.stringify(payload));
      child.stdout.end();
      setImmediate(() => child.emit("close", 0));
    });
    return child;
  };
}

test("baostock bridge: serial queue, minimum interval and daily budget (fail closed without spawning)", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bs-bridge-"));
  const usageFile = path.join(tmp, "usage.json");
  const blockFile = path.join(tmp, "block.json");
  try {
    resetBaostockBridgeState();
    const starts = [];
    const spawnImpl = makeFakeSpawn(starts, () => ({ ok: true, action: "trade_dates", rows: [], fields: [] }));
    const opts = { spawnImpl, minIntervalMs: 70, dailyCap: 2, usageFile, blockFile };
    const p1 = runBaostockBridge({ action: "trade_dates", params: {} }, opts);
    const p2 = runBaostockBridge({ action: "trade_dates", params: {} }, opts);
    await Promise.all([p1, p2]);
    assert.equal(starts.length, 2);
    assert.ok(starts[1] - starts[0] >= 60, `second launch should wait for min interval (gap=${starts[1] - starts[0]}ms)`);
    const third = runBaostockBridge({ action: "trade_dates", params: {} }, opts);
    await assert.rejects(() => third, (err) => err.code === "BAOSTOCK_DAILY_LIMIT");
    assert.equal(starts.length, 2, "over-budget request must not spawn Python");
    const usage = JSON.parse(fs.readFileSync(usageFile, "utf8"));
    assert.equal(usage.count, 2);
    assert.equal(usage.daily_cap, 2);
    assert.match(usage.date, /^\d{4}-\d{2}-\d{2}$/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("baostock bridge: blacklist error 10001011 writes block file and stops all later calls without spawning", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bs-block-"));
  const usageFile = path.join(tmp, "usage.json");
  const blockFile = path.join(tmp, "block.json");
  try {
    resetBaostockBridgeState();
    const starts = [];
    const spawnImpl = makeFakeSpawn(starts, () => ({ ok: false, error: { code: "BAOSTOCK_BLACKLISTED", message: "login: error_code=10001011 黑名单用户，请与管理员联系" } }));
    const opts = { spawnImpl, minIntervalMs: 0, dailyCap: 100, usageFile, blockFile };
    await assert.rejects(() => runBaostockBridge({ action: "trade_dates", params: {} }, opts), (err) => err.code === "BAOSTOCK_BLACKLISTED");
    assert.equal(starts.length, 1);
    const blk = JSON.parse(fs.readFileSync(blockFile, "utf8"));
    assert.equal(blk.blocked, true);
    assert.match(blk.reason, /10001011/);
    await assert.rejects(() => runBaostockBridge({ action: "trade_dates", params: {} }, opts), (err) => err.code === "BAOSTOCK_BLACKLISTED");
    assert.equal(starts.length, 1, "blocked state must fail closed before spawning anything");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});


test("baostock indexConstituent: membership-only degraded mapping (index_code/code/name, null snapshot fields, sorted/deduped/limited)", async () => {
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows: [
    { updateDate: "2026-12-14", code: "sh.600000", code_name: "浦发银行" },
    { updateDate: "2026-12-14", code: "sz.000001", code_name: "平安银行" },
    { updateDate: "2026-12-14", code: "sh.600000", code_name: "浦发银行(重复)" },
    { updateDate: "2026-12-14", code: "bad", code_name: "坏代码" },
  ] }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("indexConstituent", { index: "sh000300", limit: 2 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.index_code, "sh000300");
  assert.equal(res.data.update_date, "2026-12-14");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 10);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600000", "sz000001"]);
  assert.deepEqual(res.data.rows[0], { index_code: "sh000300", code: "sh600000", name: "浦发银行", price: null, change_pct: null, pe_ttm: null, pb: null, market_cap: null, float_market_cap: null, turnover_rate: null });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "index_stocks");
  assert.deepEqual(calls[0].params, { index: "hs300" });
  await provider.fetch("indexConstituent", { index: "000905", limit: 1 });
  assert.deepEqual(calls[1].params, { index: "zz500" });
  await provider.fetch("indexConstituent", { index: "000016", limit: 1 });
  assert.deepEqual(calls[2].params, { index: "sz50" });
  await assert.rejects(() => provider.fetch("indexConstituent", { index: "sh000001" }), (err) => err.code === "INVALID_PARAM");
  assert.equal(calls.length, 3);
});

test("baostock indexMembership: degraded failover backup (trade_date/index_code/code/name only, defaults to 000300, sorted/deduped/limited)", async () => {
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows: [
    { updateDate: "2026-12-14", code: "sh.600000", code_name: "浦发银行" },
    { updateDate: "2026-12-14", code: "sz.000001", code_name: "平安银行" },
    { updateDate: "2026-12-14", code: "sh.600000", code_name: "浦发银行(重复)" },
    { updateDate: "2026-12-14", code: "bad", code_name: "坏代码" },
  ] }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("indexMembership", { limit: 2 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.index_code, "000300");
  assert.equal(res.data.update_date, "2026-12-14");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 9);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600000", "sz000001"]);
  assert.deepEqual(res.data.rows[0], {
    trade_date: "2026-12-14", index_code: "000300", index_name: null, index_name_en: null,
    code: "sh600000", name: "浦发银行", name_en: null, exchange: null, exchange_en: null,
  });
  // keyFor(indexMembership) = trade_date|index_code|code —— 与 akshare indexMembership 的键结构一致（是否重叠取决于快照日期）
  const { keyFor } = require("../index.js");
  assert.equal(keyFor("indexMembership", { index: "000300", limit: 300 }, res.data.rows[0]), "2026-12-14|000300|sh600000");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "index_stocks");
  assert.deepEqual(calls[0].params, { index: "hs300" });
  await provider.fetch("indexMembership", { index: "sh000905", limit: 1 });
  assert.deepEqual(calls[1].params, { index: "zz500" });
  await provider.fetch("indexMembership", { index: "000016", limit: 1 });
  assert.deepEqual(calls[2].params, { index: "sz50" });
  await assert.rejects(() => provider.fetch("indexMembership", { index: "sh000001" }), (err) => err.code === "INVALID_PARAM");
  assert.equal(calls.length, 3);
});

test("baostock valuation: degraded failover backup maps peTTM/pbMRQ to 市盈率(TTM)/市净率 with period window, sorting and limit", async () => {
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows: [
    { date: "2026-12-16", code: "sh.600519", peTTM: "21.5", pbMRQ: "7.8", psTTM: "10", pcfNcfTTM: "" },
    { date: "2026-12-15", code: "sh.600519", peTTM: "", pbMRQ: "7.9", psTTM: "", pcfNcfTTM: "" },
    { date: "2026-12-14", code: "sh.600519", peTTM: "20.9", pbMRQ: "7.5", psTTM: "", pcfNcfTTM: "" },
  ] }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("valuation", { code: "sh600519", indicator: "市盈率(TTM)", period: "近一年", limit: 2 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.indicator, "市盈率(TTM)");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows, [
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-16", value: 21.5, unit: "倍" },
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-14", value: 20.9, unit: "倍" },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "valuation_history");
  assert.deepEqual(calls[0].params, { code: "sh.600519", start_date: "2025-12-17", end_date: "2026-12-17" });
  const { keyFor } = require("../index.js");
  assert.equal(keyFor("valuation", {}, res.data.rows[0]), "sh600519|市盈率(TTM)|2026-12-16");

  const pb = await provider.fetch("valuation", { code: "600519", indicator: "市净率", limit: 1 });
  assert.equal(pb.data.count, 1);
  assert.deepEqual(pb.data.rows[0], { code: "sh600519", indicator: "市净率", date: "2026-12-16", value: 7.8, unit: "倍" });
  assert.deepEqual(calls[1].params, { code: "sh.600519", start_date: "2025-12-17", end_date: "2026-12-17" });
  const older = await provider.fetch("valuation", { code: "sh600519", indicator: "市净率", period: "近三年", limit: 1 });
  assert.equal(older.data.count, 1);
  assert.equal(calls[2].params.start_date, "2023-12-17");

  await assert.rejects(() => provider.fetch("valuation", { code: "sh600519", indicator: "总市值" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("valuation", { code: "sh600519", indicator: "市盈率(静)" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("valuation", { code: "sh600519", indicator: "市盈率(TTM)", period: "近两月" }), (err) => err.code === "INVALID_PARAM");
  assert.equal(calls.length, 3, "不支持的指标/周期不发 bridge 请求");
});

test("baostock companyProfile: degraded failover backup exposes short_name/listed_date and optional industry (company_name etc. null)", async () => {
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows: [
    { code: "sh.600519", code_name: "贵州茅台", ipoDate: "2001-08-27", outDate: "", type: "1", status: "1" },
    { code: "sz.000001", code_name: "平安银行", ipoDate: "1991-04-03", outDate: "", type: "1", status: "1" },
  ] }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("companyProfile", { code: "sh600519" });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 28);
  assert.deepEqual(res.data.fields, require("../src/catalog.js").getCapability("companyProfile").fields.map((f) => f.name));
  const row = res.data.rows[0];
  assert.equal(row.code, "sh600519");
  assert.equal(row.short_name, "贵州茅台");
  assert.equal(row.listed_date, "2001-08-27");
  assert.equal(row.listing_status, "listed");
  assert.equal(row.delisted_date, null);
  assert.equal(row.company_name, null);
  assert.equal(row.english_name, null);
  assert.equal(row.market, null);
  assert.equal(row.industry, null, "stub rows have no industry field → industry null");
  assert.equal(row.registered_capital_wan, null);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].action, "stock_basic");
  assert.deepEqual(calls[0].params, { code: "sh.600519" });
  assert.equal(calls[1].action, "stock_industry");
  assert.deepEqual(calls[1].params, { code: "sh.600519" });
  const { keyFor } = require("../index.js");
  assert.equal(keyFor("companyProfile", { code: "sh600519" }, row), "sh600519");
  // 无匹配记录 → 空列表（不抛错、不伪造公司资料）
  const none = await new BaostockProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW }).fetch("companyProfile", { code: "sh600519" });
  assert.equal(none.data.count, 0);
  assert.deepEqual(none.data.rows, []);
});


test("baostock finance: quarterly profit + balance + dupont mapping (8 degraded metrics, limit periods, units %, 元, 倍 and 次)", async () => {
  const calls = [];
  const bridge = async (req) => {
    calls.push(req);
    const { code, year, quarter } = req.params;
    assert.equal(code, "sh.600519");
    if (req.action === "profit_data") {
      if (year === 2026 && quarter === 3) return { ok: true, rows: [{ statDate: "2026-09-30", pubDate: "2026-10-31", roeAvg: "0.2447", gpMargin: "0.89581093", npMargin: "0.50940493", MBRevenue: "133283652508.95", netProfit: "66717143218.04" }] };
      if (year === 2026 && quarter === 2) return { ok: true, rows: [{ statDate: "2026-06-30", roeAvg: "0.1675", gpMargin: "0.89555212", npMargin: "0.50751571", MBRevenue: "92278072083.21", netProfit: "46033330566.78" }] };
      return { ok: true, rows: [] };
    }
    if (req.action === "growth_data") throw new Error("growth_data should not be called (roeAvg/YOYNI not mapped)");
    if (req.action === "balance_data") {
      if (year === 2026 && quarter === 3) return { ok: true, rows: [{ statDate: "2026-09-30", pubDate: "2026-10-31", currentRatio: "7.186653", quickRatio: "5.550459", liabilityToAsset: "0.119016" }] };
      if (year === 2026 && quarter === 2) return { ok: true, rows: [{ statDate: "2026-06-30", pubDate: "2026-08-31", currentRatio: "5.589543", quickRatio: "4.274995", liabilityToAsset: "0.151931" }] };
      return { ok: true, rows: [] };
    }
    if (req.action === "dupont_data") {
      if (year === 2026 && quarter === 3) return { ok: true, rows: [{ statDate: "2026-09-30", pubDate: "2026-10-31", dupontAssetTurn: "0.428469", dupontAssetStoEquity: "1.206065", dupontROE: "0.249950", dupontNitogr: "0.500565" }] };
      if (year === 2026 && quarter === 2) return { ok: true, rows: [{ statDate: "2026-06-30", pubDate: "2026-08-31", dupontAssetTurn: "0.301127", dupontAssetStoEquity: "1.235927", dupontROE: "0.179543", dupontNitogr: "0.498854" }] };
      return { ok: true, rows: [] };
    }
    throw new Error("unexpected action " + req.action);
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("finance", { code: "sh600519", limit: 2 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.deepEqual(res.data.fields, ["report_period", "metric", "value", "unit"]);
  assert.equal(res.data.count, 16);
  const first = res.data.rows.filter((r) => r.report_period === "2026-09-30");
  assert.deepEqual(first, [
    { report_period: "2026-09-30", metric: "gross_margin", value: 89.581093, unit: "%" },
    { report_period: "2026-09-30", metric: "net_margin", value: 50.940493, unit: "%" },
    { report_period: "2026-09-30", metric: "total_revenue", value: 133283652508.95, unit: "元" },
    { report_period: "2026-09-30", metric: "net_profit_total", value: 66717143218.04, unit: "元" },
    { report_period: "2026-09-30", metric: "current_ratio", value: 7.186653, unit: "倍" },
    { report_period: "2026-09-30", metric: "quick_ratio", value: 5.550459, unit: "倍" },
    { report_period: "2026-09-30", metric: "asset_turnover", value: 0.428469, unit: "次" },
    { report_period: "2026-09-30", metric: "equity_multiplier", value: 1.206065, unit: "倍" },
  ]);
  assert.equal(res.data.rows[8].report_period, "2026-06-30");
  assert.equal(res.data.rows[8].metric, "gross_margin");
  assert.equal(res.data.rows[8].value, 89.555212);
  assert.equal(res.data.rows[13].metric, "quick_ratio");
  assert.equal(res.data.rows[13].value, 4.274995);
  assert.equal(res.data.rows[15].metric, "equity_multiplier");
  assert.equal(res.data.rows[15].value, 1.235927);
  assert.match(res.data.degraded_note, /query_balance_data/);
  assert.match(res.data.degraded_note, /current_ratio/);
  assert.match(res.data.degraded_note, /query_dupont_data/);
  assert.equal(res.data.rows.some((r) => r.metric === "roe" || r.metric === "net_margin" && r.value === 50.0565), false, "dupontROE/dupontNitogr not mapped");
  assert.deepEqual(calls.map((c) => [c.action, c.params.year, c.params.quarter]), [
    ["profit_data", 2026, 4], ["profit_data", 2026, 3], ["balance_data", 2026, 3], ["dupont_data", 2026, 3],
    ["profit_data", 2026, 2], ["balance_data", 2026, 2], ["dupont_data", 2026, 2],
  ]);
});
