"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");
const { DataProvider } = require("../src/provider");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");

const NOW = () => Date.UTC(2026, 11, 17, 4, 0, 0);

class FakeProvider extends DataProvider {
  constructor(name, rows) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/LICENSE.md" });
    this._rows = rows;
  }
  capabilities() { return ["valuation"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

test("baostock valuation rounds peTTM/pbMRQ to 2 decimals (aligns with akshare Baidu valuation)", async () => {
  const bridge = async (req) => {
    assert.equal(req.action, "valuation_history");
    return { ok: true, rows: [
      { date: "2026-12-17", code: "sh.600519", peTTM: "23.005188", pbMRQ: "6.96936" },
      { date: "2026-12-16", code: "sh.600519", peTTM: "23.035922", pbMRQ: "6.978671" },
      { date: "2026-12-15", code: "sh.600519", peTTM: "23.202983", pbMRQ: "7.029281" },
    ] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const pe = await provider.fetch("valuation", { code: "sh600519", indicator: "市盈率(TTM)", period: "近一年", limit: 3 });
  assert.equal(pe.data.degraded, true);
  assert.ok(pe.data.degraded_note.includes("四舍五入到 2 位小数"));
  assert.deepEqual(pe.data.rows.map((r) => [r.date, r.value]), [["2026-12-17", 23.01], ["2026-12-16", 23.04], ["2026-12-15", 23.2]]);
  const pb = await provider.fetch("valuation", { code: "sh600519", indicator: "市净率", period: "近一年", limit: 2 });
  assert.deepEqual(pb.data.rows.map((r) => [r.date, r.value]), [["2026-12-17", 6.97], ["2026-12-16", 6.98]]);
  assert.equal(pb.data.rows[0].unit, "倍");
});

test("valuation policy: crosscheck akshare<->baostock on 5 fields; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.valuation, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.valuation, ["code", "indicator", "date", "value", "unit"]);
  assert.deepEqual(policy.order.valuation, ["akshare", "baostock"]);
});

test("valuation crossCheck: rounded baostock values agree with akshare; value mismatch is flagged", async () => {
  const aksRows = [
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-17", value: 23.01, unit: "倍" },
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-16", value: 23.04, unit: "倍" },
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-15", value: 23.2, unit: "倍" },
  ];
  const baosRows = [
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-17", value: 23.01, unit: "倍" },
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-16", value: 23.04, unit: "倍" },
    { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-15", value: 23.2, unit: "倍" },
  ];
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", aksRows), new FakeProvider("baostock", baosRows)], policy });
  const ok = await router.crossCheck("valuation", { code: "sh600519" }, { sources: ["akshare", "baostock"] });
  assert.equal(ok.ok, true);
  assert.equal(ok.consistent, true);
  assert.equal(ok.overlap_keys, 3);
  assert.equal(ok.compared_fields, 15);
  assert.equal(ok.agreed_fields, 15);
  assert.equal(ok.discrepancies_count, 0);

  const badRows = baosRows.map((r, i) => (i === 0 ? { ...r, value: 23.05 } : r));
  const router2 = new SourceRouter({ providers: [new FakeProvider("akshare", aksRows), new FakeProvider("baostock", badRows)], policy });
  const bad = await router2.crossCheck("valuation", { code: "sh600519" }, { sources: ["akshare", "baostock"] });
  assert.equal(bad.consistent, false);
  assert.equal(bad.discrepancies_count, 1);
  assert.equal(bad.discrepancies[0].field, "value");
  assert.equal(bad.discrepancies[0].reason, "number_mismatch");
});
