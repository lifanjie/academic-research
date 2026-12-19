"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

// 2026-12-17 04:00 UTC = 2026-12-17 12:00 Asia/Shanghai
const NOW = () => Date.UTC(2026, 11, 17, 4, 0, 0);

test("baostock earningsForecast: metadata and mapping (BaoStock profit forecast → midpoint pct, abstract, type, dates; null degraded fields)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { code: "sh.688827", profitForcastExpPubDate: "2026-11-04", profitForcastExpStatDate: "2026-09-30", profitForcastType: "预增", profitForcastAbstract: "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。", profitForcastChgPctUp: "57.890000", profitForcastChgPctDwn: "37.650000" },
      { code: "sh.688827", profitForcastExpPubDate: "2026-10-20", profitForcastExpStatDate: "2026-09-30", profitForcastType: "预增", profitForcastAbstract: "旧披露", profitForcastChgPctUp: "50", profitForcastChgPctDwn: "30" },
      { code: "sh.688827", profitForcastExpPubDate: "2026-01-20", profitForcastExpStatDate: "2025-12-31", profitForcastType: "预增", profitForcastAbstract: "预计2025年度归母净利润增长", profitForcastChgPctUp: "10", profitForcastChgPctDwn: "5" },
      { code: "sh.688827", profitForcastExpPubDate: "2026-01-21", profitForcastExpStatDate: "bad-date", profitForcastType: "预增", profitForcastAbstract: "坏日期" },
      { code: "sh.688827", profitForcastExpPubDate: "2026-01-22", profitForcastExpStatDate: "2024-12-31", profitForcastType: "", profitForcastAbstract: "" },
    ] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  assert.ok(provider.capabilities().includes("earningsForecast"));
  const source = inspectSources().sources.find((s) => s.id === "baostock");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("earningsForecast", { code: "sh688827" });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("仅覆盖归属于上市公司股东的净利润预告"));
  assert.equal(res.data.code, "sh688827");
  assert.equal(res.data.report_date, null);
  assert.deepEqual(res.data.date_range, { start: "2024-12-17", end: "2026-12-17" });
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 11);
  assert.deepEqual(res.data.fields, ["report_date", "code", "name", "indicator", "forecast_change", "forecast_value", "forecast_change_pct", "forecast_reason", "forecast_type", "prior_year_value", "announcement_date"]);
  assert.deepEqual(res.data.rows[0], {
    report_date: "2026-09-30", code: "sh688827", name: null, indicator: "归属于上市公司股东的净利润",
    forecast_change: "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。",
    forecast_value: null, forecast_change_pct: 47.77,
    forecast_reason: "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。",
    forecast_type: "预增", prior_year_value: null, announcement_date: "2026-11-04",
  });
  assert.equal(res.data.rows[1].report_date, "2025-12-31");
  assert.equal(res.data.rows[1].forecast_change_pct, 7.5);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "forecast_report");
  assert.deepEqual(calls[0].params, { code: "sh.688827", start_date: "2024-12-17", end_date: "2026-12-17" });

  const one = await provider.fetch("earningsForecast", { code: "688827", report_date: "20260930" });
  assert.equal(one.data.report_date, "2026-09-30");
  assert.equal(one.data.count, 1);
  assert.equal(one.data.rows[0].forecast_change_pct, 47.77, "latest announcement kept for the same report period");

  const range = await provider.fetch("earningsForecast", { code: "sh688827", report_date: "2025-12-31", start_date: "2026-01-01", end_date: "2026-03-01", limit: 1 });
  assert.equal(range.data.count, 1);
  assert.equal(range.data.rows[0].report_date, "2025-12-31");
  assert.deepEqual(calls[2].params, { code: "sh.688827", start_date: "2026-01-01", end_date: "2026-03-01" });
});

test("baostock earningsForecast policy: failover order kept; crosscheck on 7 aligned fields with pinned params", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.earningsForecast, ["akshare", "baostock"]);
  assert.deepEqual(policy.crosscheck.earningsForecast, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.earningsForecast, ["report_date", "code", "indicator", "forecast_change", "forecast_change_pct", "forecast_type", "announcement_date"]);
  assert.deepEqual(policy.params.earningsForecast, { report_date: "20260930", code: "sh688827", limit: 50 });
  assert.equal(policy.equivalents.earningsForecast, undefined);
});

test("baostock earningsForecast: invalid params, unsupported capability, NO_DATA and bridge error mapping", async () => {
  const noBridge = new BaostockProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => noBridge.fetch("technical", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => noBridge.fetch("earningsForecast", { report_date: "bad" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("earningsForecast", { start_date: "2026-01-01" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("earningsForecast", { start_date: "2026-03-01", end_date: "2026-01-01" }), (err) => err.code === "INVALID_PARAM");
  const empty = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  await assert.rejects(() => empty.fetch("earningsForecast", { code: "sh688827", report_date: "2026-09-30" }), (err) => err.code === "NO_DATA");
  const failed = new BaostockProvider({ bridge: async () => ({ ok: false, error: { code: "BAOSTOCK_USAGE_LIMIT", message: "budget" } }), now: NOW });
  await assert.rejects(() => failed.fetch("earningsForecast", { code: "sh688827" }), (err) => err.code === "BAOSTOCK_USAGE_LIMIT");
  const thrown = new BaostockProvider({ bridge: async () => { throw new Error("boom"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("earningsForecast", { code: "sh688827" }), (err) => err.code === "BAOSTOCK_BRIDGE_ERROR");
});
