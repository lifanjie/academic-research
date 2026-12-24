"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

test("etfHoldingsSummary sums top10/top20 weights by 市值占比", async () => {
  const calls = [];
  const weights = [9, 8, 7, 6, 5, 4.5, 4, 3.5, 3, 2.5, 2.4, 2.3, 2.2, 2.1, 2, 1.9, 1.8, 1.7, 1.6, 1.5, 1.4];
  const bridge = async (req) => {
    calls.push(req);
    return { ok: true, rows: weights.map((w, i) => ({ "证券代码": String(600000 + i), "证券简称": "S" + i, "市值占比": w })) };
  };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("etfHoldingsSummary", { code: "sh510300" });
  assert.equal(calls[0].action, "etf_holdings_tx");
  assert.equal(calls[0].params.symbol, "510300");
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 5);
  const r = res.data.rows[0];
  assert.equal(r.code, "sh510300");
  assert.equal(r.holdings_count, 21);
  assert.equal(r.top10_ratio, 52.5);
  assert.equal(r.top20_ratio, 72);
  assert.equal(r.total_weight, 73.4);
  await assert.rejects(p.fetch("etfHoldingsSummary", { code: "XYZ" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("notSupported", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});

test("etfHoldingsSummary returns NO_DATA when weights are missing", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(p.fetch("etfHoldingsSummary", { code: "sh510300" }), (err) => err.code === "NO_DATA");
});
