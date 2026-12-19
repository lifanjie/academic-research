"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { EasyQuotationProvider } = require("../src/easyquotation_provider.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROWS = [
  { code: "sh600519", name: "贵州茅台", price: 1507, change: -7.02, change_pct: -0.46, bid: 1506.97, ask: 1507, prev_close: 1514.02, open: 1508, high: 1524.1, low: 1506.06, volume: 1448600, amount: 2194760000, ticktime: "13:34:34", bid2: 1506.96, bid3: 1506.95, bid4: 1506.94, bid5: 1506.93, ask2: 1507.01, ask3: 1507.02, ask4: 1507.03, ask5: 1507.04, bid1_volume: 10000, bid2_volume: 20000, bid3_volume: 30000, bid4_volume: 40000, bid5_volume: 50000, ask1_volume: 5000, ask2_volume: 6000, ask3_volume: 7000, ask4_volume: 8000, ask5_volume: 9000, pe_dynamic: 18.7, float_market_cap: 16000, limit_up: 1650, limit_down: 1350, volume_ratio: 0.92, bid_ask_diff: -10 },
  { code: "sz000001", name: "平安银行", price: 11.75, change: -0.1, change_pct: -0.84, bid: 11.75, ask: 11.76, prev_close: 11.85, open: 11.86, high: 11.86, low: 11.71, volume: 102388500, amount: 1205210000, ticktime: "13:34:36" },
  { code: "sh600000", name: "浦发银行", price: 10.4, change: 0.1, change_pct: 0.97, bid: 10.39, ask: 10.4, prev_close: 10.3, open: 10.31, high: 10.45, low: 10.3, volume: 2000000, amount: 2194760000, ticktime: "13:34:35" },
  { code: "sh600519", name: "贵州茅台", price: 1507, change: -7.02, change_pct: -0.46, bid: 1506.97, ask: 1507, prev_close: 1514.02, open: 1508, high: 1524.1, low: 1506.06, volume: 1448600, amount: 2194760000, ticktime: "13:34:34" },
];

test("easyquotation metadata and enabled registry entry (MIT license record, aShareSpot only)", () => {
  const provider = new EasyQuotationProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  assert.equal(provider.name, "easyquotation");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/easyquotation/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["aShareSpot"]);
  const source = inspectSources().sources.find((s) => s.id === "easyquotation");
  assert.equal(source.status, "enabled");
  assert.equal(source.license_file_exists, true);
  assert.doesNotThrow(() => validateProvider(provider, source));
});

test("easyquotation aShareSpot mapping (code-required single stock query, dedupe, units); full-market query rejected", async () => {
  const calls = [];
  const bridge = async (req) => { calls.push(req); return { ok: true, rows: ROWS }; };
  const provider = new EasyQuotationProvider({ bridge });
  await assert.rejects(() => provider.fetch("aShareSpot", { limit: 2 }), (err) => err.code === "INVALID_PARAM");
  const res = await provider.fetch("aShareSpot", { code: "sh600519", limit: 2 });
  assert.equal(res.source, "easyquotation");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 41);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600519"]);
  assert.equal(res.data.rows[0].name, "贵州茅台");
  assert.equal(res.data.rows[0].price, 1507);
  assert.equal(res.data.rows[0].prev_close, 1514.02);
  assert.equal(res.data.rows[0].volume, 1448600);
  assert.equal(res.data.rows[0].amount, 2194760000);
  assert.equal(res.data.rows[0].ticktime, "13:34:34");
  assert.equal(res.data.rows[0].currency, "CNY");
  assert.equal(res.data.rows[0].bid2, 1506.96);
  assert.equal(res.data.rows[0].ask5, 1507.04);
  assert.equal(res.data.rows[0].bid1_volume, 100);
  assert.equal(res.data.rows[0].ask5_volume, 90);
  assert.equal(res.data.rows[0].pe_dynamic, 18.7);
  assert.equal(res.data.rows[0].volume_ratio, 0.92);
  assert.equal(res.data.units.volume, "股");
  assert.equal(res.data.units.avg_price, "元/股");
  assert.equal(calls[0].action, "a_share_spot");
  assert.deepEqual(calls[0].params, { codes: ["600519"] });

  const filtered = await provider.fetch("aShareSpot", { code: "000001", limit: 50 });
  assert.deepEqual(calls[1].params, { codes: ["000001"] });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sz000001");
  assert.equal(filtered.data.rows[0].bid, 11.75);
  assert.equal(filtered.data.rows[0].ticktime, "13:34:36");
  await assert.rejects(() => provider.fetch("aShareSpot", { code: "bad-code" }), (err) => err.code === "INVALID_PARAM");
});

test("easyquotation rejects unsupported capability and maps bridge errors", async () => {
  const provider = new EasyQuotationProvider({ bridge: async () => { throw new Error("should not be called"); } });
  await assert.rejects(() => provider.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new EasyQuotationProvider({ bridge: async () => ({ ok: false, error: { code: "EASYQUOTATION_BRIDGE_ERROR", message: "upstream" } }) });
  await assert.rejects(() => failed.fetch("aShareSpot", { code: "sh600519" }), (err) => err.code === "EASYQUOTATION_BRIDGE_ERROR");
  const thrown = new EasyQuotationProvider({ bridge: async () => { throw new Error("spawn failed"); } });
  await assert.rejects(() => thrown.fetch("aShareSpot", { code: "sh600519" }), (err) => err.code === "EASYQUOTATION_BRIDGE_ERROR" && /spawn failed/.test(err.message));
});

test("SourceRouter failover: akshare aShareSpot fails -> easyquotation snapshot (policy order; crosscheck on 10 aligned quote fields)", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.order.aShareSpot, ["akshare", "easyquotation"]);
  assert.deepEqual(policy.crosscheck.aShareSpot, ["akshare", "easyquotation"]);
  assert.deepEqual(policy.fields.aShareSpot, ["code", "name", "price", "change", "bid", "ask", "prev_close", "open", "high", "low"]);
  assert.deepEqual(policy.params.aShareSpot, { code: "sh600519" });
  const failingAk = new AKShareProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }), now: () => Date.UTC(2026, 11, 17, 2, 0, 0) });
  const eq = new EasyQuotationProvider({ bridge: async () => ({ ok: true, rows: ROWS }) });
  const router = new SourceRouter({ providers: [failingAk, eq], policy });
  const res = await router.fetchWithFailover("aShareSpot", { code: "sh600519", limit: 1 }, { sources: ["akshare", "easyquotation"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "easyquotation");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.data.rows[0].code, "sh600519");
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok]), [["akshare", false], ["easyquotation", true]]);
});
