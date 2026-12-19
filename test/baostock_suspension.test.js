"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

// 2026-12-17 04:00 UTC = 2026-12-17 12:00 Asia/Shanghai
const NOW = () => Date.UTC(2026, 11, 17, 4, 0, 0);

test("baostock suspension: metadata, tradestatus=0 derivation (date/code only), default window, explicit date/range", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { date: "2026-12-10", code: "sh.603183", close: "4.8100", tradestatus: "1", volume: "23185316" },
      { date: "2026-12-15", code: "sh.603183", close: "4.5900", tradestatus: "1", volume: "41028634" },
      { date: "2026-12-16", code: "sh.603183", close: "4.5900", tradestatus: "0", volume: "" },
      { date: "2026-12-16", code: "sh.603183", close: "4.5900", tradestatus: "0", volume: "" },
      { date: "2026-12-17", code: "sh.603183", close: "4.1300", tradestatus: "1", volume: "7485100" },
      { date: "bad-date", code: "sh.603183", tradestatus: "0" },
      { date: "2026-12-14", code: "sh.603183", tradestatus: null },
    ] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  assert.ok(provider.capabilities().includes("suspension"));
  const source = inspectSources().sources.find((s) => s.id === "baostock");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("suspension", { code: "sh603183" });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("tradestatus=0"));
  assert.equal(res.data.code, "sh603183");
  assert.deepEqual(res.data.date_range, { start: "2026-11-17", end: "2026-12-17" });
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 9);
  assert.deepEqual(res.data.fields, ["date", "code", "name", "suspend_date", "suspend_until", "suspend_period", "suspend_reason", "market", "expected_resume_date"]);
  assert.deepEqual(res.data.rows, [
    { date: "2026-12-16", code: "sh603183", name: null, suspend_date: null, suspend_until: null, suspend_period: null, suspend_reason: null, market: null, expected_resume_date: null },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "kline_history");
  assert.deepEqual(calls[0].params, { code: "sh.603183", start_date: "2026-11-17", end_date: "2026-12-17", frequency: "d", adjustflag: "3" });

  const oneDay = await provider.fetch("suspension", { code: "603183", date: "2026-12-16" });
  assert.equal(oneDay.data.count, 1);
  assert.deepEqual(oneDay.data.date_range, { start: "2026-12-16", end: "2026-12-16" });
  assert.deepEqual(calls[1].params, { code: "sh.603183", start_date: "2026-12-16", end_date: "2026-12-16", frequency: "d", adjustflag: "3" });

  const range = await provider.fetch("suspension", { code: "sz000001", start_date: "2026-12-01", end_date: "2026-12-16" });
  assert.equal(range.data.code, "sz000001");
  assert.equal(range.data.count, 1);
  assert.deepEqual(calls[2].params, { code: "sz.000001", start_date: "2026-12-01", end_date: "2026-12-16", frequency: "d", adjustflag: "3" });
});

test("baostock suspension policy: failover order kept; crosscheck on date/code with pinned date+code", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.suspension, ["akshare", "baostock"]);
  assert.deepEqual(policy.crosscheck.suspension, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.suspension, ["date", "code"]);
  assert.deepEqual(policy.params.suspension, { date: "2026-12-17", code: "sh600180" });
  assert.equal(policy.equivalents.suspension, undefined);
});

test("baostock suspension: invalid params, unsupported capability, NO_DATA and bridge error mapping", async () => {
  const noBridge = new BaostockProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => noBridge.fetch("technical", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => noBridge.fetch("suspension", { date: "2026/12/16" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("suspension", { start_date: "2026-12-01" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("suspension", { start_date: "2026-12-16", end_date: "2026-12-01" }), (err) => err.code === "INVALID_PARAM");
  const normalOnly = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [{ date: "2026-12-16", code: "sh.600519", close: "1500", tradestatus: "1" }] }), now: NOW });
  await assert.rejects(() => normalOnly.fetch("suspension", { code: "sh600519" }), (err) => err.code === "NO_DATA");
  const failed = new BaostockProvider({ bridge: async () => ({ ok: false, error: { code: "BAOSTOCK_USAGE_LIMIT", message: "budget" } }), now: NOW });
  await assert.rejects(() => failed.fetch("suspension", { code: "sh600519" }), (err) => err.code === "BAOSTOCK_USAGE_LIMIT");
  const thrown = new BaostockProvider({ bridge: async () => { throw new Error("boom"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("suspension", { code: "sh600519" }), (err) => err.code === "BAOSTOCK_BRIDGE_ERROR");
});
