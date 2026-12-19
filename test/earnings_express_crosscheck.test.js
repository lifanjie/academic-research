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
  capabilities() { return ["earningsExpress"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

// akshare: full-market report rows (16 fields); here sh688235 plus another stock that baostock backup does not return.
const AK_ROW = {
  report_date: "2026-09-30", code: "sh688235", name: "百济神州", eps: 4.16, revenue: 34993317000, revenue_last_year: 27606291000,
  revenue_yoy: 26.8092826033, revenue_qoq: null, net_profit: 6055116000, net_profit_last_year: 1142067000, net_profit_yoy: 431.8054867574,
  net_profit_qoq: null, bvps: 26.62, roe: 17.27, industry: "化学制药", announcement_date: "2026-11-06",
};
const AK_OTHER = { ...AK_ROW, code: "sh603092", name: "德力佳", eps: 1.5778, revenue_yoy: -0.4787798304, roe: 11.28, announcement_date: "2026-10-21" };
// baostock: degraded backup (only eps/roe/revenue_yoy(revenue_yoy is rounded 6 decimals after x100)/report_date/announcement_date/code; other fields null)
const BS_ROW = {
  report_date: "2026-09-30", code: "sh688235", name: null, eps: 4.16, revenue: null, revenue_last_year: null,
  revenue_yoy: 26.8093, revenue_qoq: null, net_profit: null, net_profit_last_year: null, net_profit_yoy: null,
  net_profit_qoq: null, bvps: null, roe: 17.27, industry: null, announcement_date: "2026-11-06",
};

test("earningsExpress policy: crosscheck akshare<->baostock on 6 fields with pinned params; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.earningsExpress, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.earningsExpress, ["report_date", "code", "eps", "roe", "revenue_yoy", "announcement_date"]);
  assert.deepEqual(policy.params.earningsExpress, { report_date: "20260930", code: "sh688235", limit: 50 });
  assert.deepEqual(policy.order.earningsExpress, ["akshare", "baostock"]);
});

test("earningsExpress crossCheck: overlap at report_date|code; null degraded fields ignored; main-only rows not discrepancies", async () => {
  const a = new FakeProvider("akshare", [AK_ROW, AK_OTHER]);
  const b = new FakeProvider("baostock", [BS_ROW]);
  const router = new SourceRouter({ providers: [a, b], policy: loadSourcePolicy() });
  const res = await router.crossCheck("earningsExpress", loadSourcePolicy().params.earningsExpress, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 6);
  assert.equal(res.agreed_fields, 6);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("earningsExpress crossCheck: eps mismatch and revenue_yoy beyond tolerance are flagged explicitly", async () => {
  const policy = loadSourcePolicy();
  const routerEps = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("baostock", [{ ...BS_ROW, eps: 4.18 }])], policy });
  const eps = await routerEps.crossCheck("earningsExpress", policy.params.earningsExpress, { sources: ["akshare", "baostock"] });
  assert.equal(eps.ok, true);
  assert.equal(eps.consistent, false);
  assert.equal(eps.discrepancies_count, 1);
  assert.equal(eps.discrepancies[0].field, "eps");
  assert.equal(eps.discrepancies[0].reason, "number_mismatch");

  // 源端 6 位小数舍入差（26.8092826033 vs 26.8093）在默认 rel_tol=1e-6 内 → 不报差异；超出容差（27.0）才报
  const routerYoy = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("baostock", [{ ...BS_ROW, revenue_yoy: 26.8093 }])], policy });
  const yoyIn = await routerYoy.crossCheck("earningsExpress", policy.params.earningsExpress, { sources: ["akshare", "baostock"] });
  assert.equal(yoyIn.consistent, true, "26.8092826 vs 26.8093 is inside default 1e-6 relative tolerance");
  const routerYoyBad = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("baostock", [{ ...BS_ROW, revenue_yoy: 27.0 }])], policy });
  const yoyBad = await routerYoyBad.crossCheck("earningsExpress", policy.params.earningsExpress, { sources: ["akshare", "baostock"] });
  assert.equal(yoyBad.consistent, false);
  assert.equal(yoyBad.discrepancies_count, 1);
  assert.equal(yoyBad.discrepancies[0].field, "revenue_yoy");
});
