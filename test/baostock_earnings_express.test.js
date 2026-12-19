"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

// 2026-12-17 04:00 UTC = 2026-12-17 12:00 Asia/Shanghai
const NOW = () => Date.UTC(2026, 11, 17, 4, 0, 0);

test("baostock earningsExpress: metadata and mapping (eps/roe/revenue_yoy%×100/dates; null degraded fields)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { code: "sh.688235", performanceExpPubDate: "2026-11-06", performanceExpStatDate: "2026-09-30", performanceExpUpdateDate: "2026-11-06", performanceExpressTotalAsset: "66654210000.000000", performanceExpressNetAsset: "39486681000.000000", performanceExpressEPSChgPct: "4.135802", performanceExpressROEWa: "17.270000", performanceExpressEPSDiluted: "4.160000", performanceExpressGRYOY: "0.268093", performanceExpressOPYOY: "3.561822" },
      { code: "sh.688235", performanceExpPubDate: "2026-10-30", performanceExpStatDate: "2026-09-30", performanceExpressROEWa: "1", performanceExpressEPSDiluted: "1", performanceExpressGRYOY: "0.01" },
      { code: "sh.688235", performanceExpPubDate: "2026-04-20", performanceExpStatDate: "2026-03-31", performanceExpressROEWa: "3.5", performanceExpressEPSDiluted: "0.9", performanceExpressGRYOY: "-0.004788" },
      { code: "sh.688235", performanceExpPubDate: "2026-01-01", performanceExpStatDate: "bad-date", performanceExpressEPSDiluted: "1" },
      { code: "sh.688235", performanceExpPubDate: "2026-01-02", performanceExpStatDate: "2025-12-31", performanceExpressROEWa: "", performanceExpressEPSDiluted: "", performanceExpressGRYOY: "" },
    ] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  assert.ok(provider.capabilities().includes("earningsExpress"));
  const source = inspectSources().sources.find((s) => s.id === "baostock");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("earningsExpress", { code: "sh688235" });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("×100 转 %"));
  assert.equal(res.data.code, "sh688235");
  assert.equal(res.data.report_date, null);
  assert.deepEqual(res.data.date_range, { start: "2024-12-17", end: "2026-12-17" });
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 16);
  assert.deepEqual(res.data.fields, ["report_date", "code", "name", "eps", "revenue", "revenue_last_year", "revenue_yoy", "revenue_qoq", "net_profit", "net_profit_last_year", "net_profit_yoy", "net_profit_qoq", "bvps", "roe", "industry", "announcement_date"]);
  assert.deepEqual(res.data.rows[0], {
    report_date: "2026-09-30", code: "sh688235", name: null, eps: 4.16,
    revenue: null, revenue_last_year: null, revenue_yoy: 26.8093, revenue_qoq: null,
    net_profit: null, net_profit_last_year: null, net_profit_yoy: null, net_profit_qoq: null,
    bvps: null, roe: 17.27, industry: null, announcement_date: "2026-11-06",
  });
  assert.equal(res.data.rows[1].report_date, "2026-03-31");
  assert.equal(res.data.rows[1].eps, 0.9);
  assert.equal(res.data.rows[1].roe, 3.5);
  assert.equal(res.data.rows[1].revenue_yoy, -0.4788);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "express_report");
  assert.deepEqual(calls[0].params, { code: "sh.688235", start_date: "2024-12-17", end_date: "2026-12-17" });

  const one = await provider.fetch("earningsExpress", { code: "688235", report_date: "20260930" });
  assert.equal(one.data.report_date, "2026-09-30");
  assert.equal(one.data.count, 1);
  assert.equal(one.data.rows[0].eps, 4.16, "latest announcement kept for the same report period");

  const range = await provider.fetch("earningsExpress", { code: "sh688235", report_date: "2026-03-31", start_date: "2026-01-01", end_date: "2026-06-01", limit: 1 });
  assert.equal(range.data.count, 1);
  assert.equal(range.data.rows[0].report_date, "2026-03-31");
  assert.deepEqual(calls[2].params, { code: "sh.688235", start_date: "2026-01-01", end_date: "2026-06-01" });
});

test("baostock earningsExpress policy: failover order akshare -> baostock; crosscheck on 6 aligned fields with pinned params", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.earningsExpress, ["akshare", "baostock"]);
  assert.deepEqual(policy.crosscheck.earningsExpress, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.earningsExpress, ["report_date", "code", "eps", "roe", "revenue_yoy", "announcement_date"]);
  assert.deepEqual(policy.params.earningsExpress, { report_date: "20260930", code: "sh688235", limit: 50 });
  assert.equal(policy.equivalents.earningsExpress, undefined);
});

test("baostock earningsExpress: invalid params, unsupported capability, NO_DATA and bridge error mapping", async () => {
  const noBridge = new BaostockProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => noBridge.fetch("technical", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => noBridge.fetch("earningsExpress", { report_date: "bad" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("earningsExpress", { start_date: "2026-01-01" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("earningsExpress", { start_date: "2026-03-01", end_date: "2026-01-01" }), (err) => err.code === "INVALID_PARAM");
  const empty = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  await assert.rejects(() => empty.fetch("earningsExpress", { code: "sh688235", report_date: "2026-09-30" }), (err) => err.code === "NO_DATA");
  const failed = new BaostockProvider({ bridge: async () => ({ ok: false, error: { code: "BAOSTOCK_USAGE_LIMIT", message: "budget" } }), now: NOW });
  await assert.rejects(() => failed.fetch("earningsExpress", { code: "sh688235" }), (err) => err.code === "BAOSTOCK_USAGE_LIMIT");
  const thrown = new BaostockProvider({ bridge: async () => { throw new Error("boom"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("earningsExpress", { code: "sh688235" }), (err) => err.code === "BAOSTOCK_BRIDGE_ERROR");
});
