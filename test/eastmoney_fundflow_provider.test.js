"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EastmoneyFundFlowProvider, normalizeFullCode } = require("../src/eastmoney_fundflow_provider.js");

test("eastmoney fundFlowBatch maps rows, preserves zero, sorts by input order", async () => {
  const calls = [];
  const p = new EastmoneyFundFlowProvider({ bridge: async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { code6: "000001", name: "平安银行", main_net: -33281264, main_pct: -1.8, super_large_net: -57822768 },
      { code6: "600519", name: "贵州茅台", main_net: 0, main_pct: 0, super_large_net: 0 },
    ] };
  } });
  const res = await p.fetch("fundFlowBatch", { codes: "sh600519,000001,sh600519" });
  assert.deepEqual(calls[0], { action: "fund_flow_batch", params: { codes: ["sh600519", "sz000001"] } });
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600519", "sz000001"]);
  assert.deepEqual(res.data.rows[0], { code: "sh600519", name: "贵州茅台", main_net: 0, main_pct: 0, super_large_net: 0, flow_source: "eastmoney" });
  assert.equal(res.data.rows[1].super_large_net, -57822768);
  assert.equal(res.source, "eastmoney_fundflow");
  assert.equal(res.data.units.main_net, "元");
  assert.equal(res.meta.data_status, "open-licensed");
});

test("eastmoney fundFlowBatch validates codes and count limit, rejects empty/unsupported", async () => {
  let called = 0;
  const p = new EastmoneyFundFlowProvider({ bridge: async () => { called++; return { ok: true, rows: [] }; } });
  await assert.rejects(p.fetch("fundFlowBatch", { codes: "bad" }), { code: "INVALID_PARAM" });
  const tooMany = Array.from({ length: 1801 }, (_, i) => "sh" + String(600000 + i)).join(",");
  await assert.rejects(p.fetch("fundFlowBatch", { codes: tooMany }), { code: "INVALID_PARAM" });
  assert.equal(called, 0);
  await assert.rejects(p.fetch("fundFlowBatch", { codes: "sh600519" }), { code: "NO_DATA" });
  await assert.rejects(p.fetch("quote", {}), { code: "CAPABILITY_NOT_SUPPORTED" });
  assert.equal(normalizeFullCode("600519"), "sh600519");
  assert.equal(normalizeFullCode("000001"), "sz000001");
  assert.equal(normalizeFullCode("920001"), "bj920001");
});
