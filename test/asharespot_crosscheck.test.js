"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { DataProvider } = require("../src/provider");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router");

class FakeProvider extends DataProvider {
  constructor(name, rows) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/LICENSE.md" });
    this._rows = rows;
  }
  capabilities() { return ["aShareSpot"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

// akshare main spot row for sh600519 (2026-12-17 close snapshot; 3-decimal change_pct, 股 volume, 元 amount).
const AK_ROW = {
  code: "sh600519", name: "贵州茅台", price: 1512, change: -2.02, change_pct: -0.133, bid: 1512, ask: 1512.03,
  prev_close: 1514.02, open: 1508, high: 1524.1, low: 1506.06, volume: 2390963, amount: 3616596255, ticktime: "15:34:58",
};
// easyquotation backup row: same prices to 2 decimals; change_pct rounded to 2 decimals; volume/amount rounded (手/万); different ticktime.
const EQ_ROW = {
  code: "sh600519", name: "贵州茅台", price: 1512, change: -2.02, change_pct: -0.13, bid: 1512, ask: 1512.03,
  prev_close: 1514.02, open: 1508, high: 1524.1, low: 1506.06, volume: 2391000, amount: 3616600000, ticktime: "16:14:55",
};

test("aShareSpot policy: crosscheck akshare<->easyquotation on 10 aligned fields with pinned code; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.aShareSpot, ["akshare", "easyquotation"]);
  assert.deepEqual(policy.fields.aShareSpot, ["code", "name", "price", "change", "bid", "ask", "prev_close", "open", "high", "low"]);
  assert.deepEqual(policy.params.aShareSpot, { code: "sh600519" });
  assert.deepEqual(policy.order.aShareSpot, ["akshare", "easyquotation"]);
  assert.equal(policy.equivalents.aShareSpot, undefined);
});

test("aShareSpot crossCheck: 10 quote fields agree for sh600519; rounded change_pct/volume/amount and differing ticktime are ignored", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("easyquotation", [EQ_ROW])], policy });
  const res = await router.crossCheck("aShareSpot", policy.params.aShareSpot, { sources: ["akshare", "easyquotation"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 10);
  assert.equal(res.agreed_fields, 10);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("aShareSpot crossCheck: price and name mismatches are flagged explicitly", async () => {
  const policy = loadSourcePolicy();
  async function mismatch(overrides, expectedField, expectedReason) {
    const router = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("easyquotation", [{ ...EQ_ROW, ...overrides }])], policy });
    const res = await router.crossCheck("aShareSpot", policy.params.aShareSpot, { sources: ["akshare", "easyquotation"] });
    assert.equal(res.ok, true);
    assert.equal(res.consistent, false);
    assert.equal(res.discrepancies_count, 1);
    assert.equal(res.discrepancies[0].field, expectedField);
    assert.equal(res.discrepancies[0].reason, expectedReason);
  }
  await mismatch({ price: 1512.5 }, "price", "number_mismatch");
  await mismatch({ name: "贵州茅台A" }, "name", "string_mismatch");
});
