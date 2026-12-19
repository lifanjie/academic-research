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
  capabilities() { return ["earningsForecast"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

const TEXT = "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。";
// akshare: full-market rows (11 fields); for sh688827 there are 3 indicators (归母净利润 first), plus other stocks.
const AK_ROW = {
  report_date: "2026-09-30", code: "sh688827", name: "钶锐锶", indicator: "归属于上市公司股东的净利润", forecast_change: TEXT,
  forecast_value: 73000000, forecast_change_pct: 47.77, forecast_reason: null, forecast_type: "预增", prior_year_value: 49401300, announcement_date: "2026-11-04",
};
const AK_DEDUCT = { ...AK_ROW, indicator: "扣除非经常性损益后的净利润", forecast_change: "预计2026年1-9月扣除非经常性损益后的净利润盈利:6,900万元至7,900万元,同比上年增长:42.95%至63.67%。", forecast_value: 74000000, forecast_change_pct: 53.31, forecast_type: "预增", prior_year_value: 48269200 };
const AK_OTHER = { ...AK_ROW, code: "sz000001", name: "平安银行", indicator: "营业收入", forecast_change: "其他公司", forecast_value: 1, forecast_change_pct: 1, forecast_type: "略增", prior_year_value: 1 };
// baostock degraded: indicator fixed to 归母净利润; forecast_change and forecast_reason both <- profitForcastAbstract; forecast_value/prior_year_value/name null.
const BS_ROW = {
  report_date: "2026-09-30", code: "sh688827", name: null, indicator: "归属于上市公司股东的净利润", forecast_change: TEXT,
  forecast_value: null, forecast_change_pct: 47.77, forecast_reason: TEXT, forecast_type: "预增", prior_year_value: null, announcement_date: "2026-11-04",
};

test("earningsForecast policy: crosscheck akshare<->baostock on 7 fields with pinned params; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.earningsForecast, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.earningsForecast, ["report_date", "code", "indicator", "forecast_change", "forecast_change_pct", "forecast_type", "announcement_date"]);
  assert.deepEqual(policy.params.earningsForecast, { report_date: "20260930", code: "sh688827", limit: 50 });
  assert.deepEqual(policy.order.earningsForecast, ["akshare", "baostock"]);
  assert.equal(policy.equivalents.earningsForecast, undefined);
});

test("earningsForecast crossCheck: report_date|code|indicator key; forecast_change text aligned; null degraded fields ignored; extra rows not discrepancies", async () => {
  const policy = loadSourcePolicy();
  const a = new FakeProvider("akshare", [AK_ROW, AK_DEDUCT, AK_OTHER]);
  const b = new FakeProvider("baostock", [BS_ROW]);
  const router = new SourceRouter({ providers: [a, b], policy });
  const res = await router.crossCheck("earningsForecast", policy.params.earningsForecast, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 7);
  assert.equal(res.agreed_fields, 7);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("earningsForecast crossCheck: forecast_type / forecast_change text / forecast_change_pct mismatches are flagged explicitly", async () => {
  const policy = loadSourcePolicy();
  async function mismatch(overrides, expectedField, expectedReason) {
    const router = new SourceRouter({ providers: [new FakeProvider("akshare", [AK_ROW]), new FakeProvider("baostock", [{ ...BS_ROW, ...overrides }])], policy });
    const res = await router.crossCheck("earningsForecast", policy.params.earningsForecast, { sources: ["akshare", "baostock"] });
    assert.equal(res.ok, true);
    assert.equal(res.consistent, false);
    assert.equal(res.discrepancies_count, 1);
    assert.equal(res.discrepancies[0].field, expectedField);
    assert.equal(res.discrepancies[0].reason, expectedReason);
  }
  await mismatch({ forecast_type: "略增" }, "forecast_type", "string_mismatch");
  await mismatch({ forecast_change: "预计净利润盈利:6,800万元至7,800万元" }, "forecast_change", "string_mismatch");
  await mismatch({ forecast_change_pct: 47.8 }, "forecast_change_pct", "number_mismatch");
});
