"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EastmoneyMinuteProvider } = require("../src/eastmoney_minute_provider.js");

test("eastmoney minute flow maps sorted rows, units and limit", async () => {
  const calls = [];
  const p = new EastmoneyMinuteProvider({ bridge: async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { time: "2026-12-23 09:32", main_net: 2500000, small_net: -500000, medium_net: -2000000, large_net: 1400000, super_large_net: 1100000 },
      { time: "2026-12-23 09:31", main_net: 1200000, small_net: -200000, medium_net: -1000000, large_net: 900000, super_large_net: 300000 },
      { time: "2026-12-23 09:32", main_net: 1, small_net: 0, medium_net: 0, large_net: 0, super_large_net: 0 },
    ] };
  } });
  const res = await p.fetch("fundFlowMinute", { code: "sh600519", limit: 2 });
  assert.deepEqual(calls[0], { action: "fund_flow_minute", params: { code: "sh600519" } });
  assert.equal(res.source, "eastmoney_minute");
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows.map((r) => r.time), ["2026-12-23 09:31", "2026-12-23 09:32"]);
  assert.equal(res.data.rows[0].super_large_net, 300000);
  assert.equal(res.data.rows[0].medium_net, -1000000);
  assert.equal(res.data.units.main_net, "元");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /only|仅|不构成投资建议/i);
});

test("eastmoney minute flow rejects invalid codes and empty data", async () => {
  const p = new EastmoneyMinuteProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(p.fetch("fundFlowMinute", { code: "600519" }), { code: "INVALID_PARAM" });
  await assert.rejects(p.fetch("fundFlowMinute", { code: "sh600519" }), { code: "NO_DATA" });
  await assert.rejects(p.fetch("quote", {}), { code: "CAPABILITY_NOT_SUPPORTED" });
});
