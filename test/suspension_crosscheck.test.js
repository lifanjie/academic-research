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
  capabilities() { return ["suspension"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

// akshare main: all suspended stocks on 2026-12-17 (6 rows, sh600180 first); full fields filled.
const AK_ROWS = [
  { date: "2026-12-17", code: "sh600180", name: "*ST瑞茂", suspend_date: "2026-12-15", suspend_until: null, suspend_period: "连续停牌", suspend_reason: "刊登重要公告", market: "上交所风险警示板", expected_resume_date: null },
  { date: "2026-12-17", code: "sh603183", name: "建研院", suspend_date: "2026-12-16", suspend_until: "2026-12-16", suspend_period: "停牌一天", suspend_reason: "刊登重要公告", market: "上交所主板", expected_resume_date: "2026-12-17" },
  ...[
    ["sh603213", "镇洋发展"], ["sh603359", "*ST东珠"], ["sh688311", "盟升电子"], ["sz301611", "珂玛科技"],
  ].map(([code, name]) => ({ date: "2026-12-17", code, name, suspend_date: null, suspend_until: null, suspend_period: "连续停牌", suspend_reason: "刊登重要公告", market: null, expected_resume_date: null })),
];
// baostock backup: only the requested stock on the requested date, only date/code populated.
const BS_ROWS = [{ date: "2026-12-17", code: "sh600180", name: null, suspend_date: null, suspend_until: null, suspend_period: null, suspend_reason: null, market: null, expected_resume_date: null }];

test("suspension policy: crosscheck akshare<->baostock on date/code with pinned date+code; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.suspension, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.suspension, ["date", "code"]);
  assert.deepEqual(policy.params.suspension, { date: "2026-12-17", code: "sh600180" });
  assert.deepEqual(policy.order.suspension, ["akshare", "baostock"]);
  assert.equal(policy.equivalents.suspension, undefined);
});

test("suspension crossCheck: same stock+date overlaps; main-only suspended stocks and null detail fields of backup are ignored", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("baostock", BS_ROWS)], policy });
  const res = await router.crossCheck("suspension", policy.params.suspension, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 2);
  assert.equal(res.agreed_fields, 2);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("suspension crossCheck: only key fields are comparable — a different suspended date yields no overlap (consistent=null), not a silent pass", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({
    providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("baostock", [{ ...BS_ROWS[0], date: "2026-12-16" }])],
    policy,
  });
  const res = await router.crossCheck("suspension", policy.params.suspension, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.overlap_keys, 0);
  assert.equal(res.consistent, null, "no overlapping key => unable to verify (no_overlap), not consistent");
  assert.equal(res.discrepancies_count, 0);
});
