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
  capabilities() { return ["lhb"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

// akshare main: full rows including reason wording (eastmoney) + net_buy etc.
const AK_ROWS = [
  { date: "2026-12-17", code: "bj920023", name: "*ST田野", reason: "当日价格振幅达到30%的前5只股票", close: 0.53, net_buy: -369104.4, lhb_buy: 2650480.04 },
  { date: "2026-12-17", code: "bj920309", name: "菊乐股份", reason: "当日换手率达到20%的前5只股票", close: 38.2, net_buy: -14088479.64, lhb_buy: 14397028.34 },
  { date: "2026-12-17", code: "sh600519", name: "贵州茅台", reason: "当日无价格涨跌幅限制的股票", close: 1500.0, net_buy: 1000, lhb_buy: 2000 }, // main-only row
];
// Sina backup: date/code/name/reason/close only; reason wording differs from eastmoney; other fields null.
const SINA_ROWS = [
  { date: "2026-12-17", code: "bj920023", name: "*ST田野", reason: null, close: 0.53, net_buy: null, lhb_buy: null, lhb_sell: null, pct_change: null },
  { date: "2026-12-17", code: "bj920309", name: "菊乐股份", reason: "换手率达20%的证券", close: 38.2, net_buy: null, lhb_buy: null, lhb_sell: null, pct_change: null },
];

test("lhb policy: crosscheck akshare<->akshare_lhb_sina on 4 aligned fields; failover order kept; pinned date param", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.lhb, ["akshare", "akshare_lhb_sina"]);
  assert.deepEqual(policy.fields.lhb, ["date", "code", "name", "close"]);
  assert.deepEqual(policy.order.lhb, ["akshare", "akshare_lhb_sina"]);
  assert.deepEqual(policy.params.lhb, { date: "2026-12-17" });
  assert.equal(policy.equivalents.lhb, undefined);
});

test("lhb crossCheck: compares date/code/name/close only; differing reason wording and null backup fields are ignored; main-only rows not discrepancies", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_lhb_sina", SINA_ROWS)], policy });
  const res = await router.crossCheck("lhb", {}, { sources: ["akshare", "akshare_lhb_sina"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 8);
  assert.equal(res.agreed_fields, 8);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("lhb crossCheck: name and close mismatches are flagged explicitly", async () => {
  const policy = loadSourcePolicy();
  async function mismatch(sinaRows, expectedField, expectedReason) {
    const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_lhb_sina", sinaRows)], policy });
    const res = await router.crossCheck("lhb", {}, { sources: ["akshare", "akshare_lhb_sina"] });
    assert.equal(res.ok, true);
    assert.equal(res.consistent, false);
    assert.equal(res.discrepancies_count, 1);
    assert.equal(res.discrepancies[0].field, expectedField);
    assert.equal(res.discrepancies[0].reason, expectedReason);
  }
  await mismatch([{ ...SINA_ROWS[0], close: 0.54 }, SINA_ROWS[1]], "close", "number_mismatch");
  await mismatch([{ ...SINA_ROWS[0], name: "*ST田野A" }, SINA_ROWS[1]], "name", "string_mismatch");
});
