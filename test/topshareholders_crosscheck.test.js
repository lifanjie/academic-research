"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareTopShareholdersSinaProvider } = require("../src/akshare_provider.js");
const { DataProvider } = require("../src/provider");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router");

class FakeProvider extends DataProvider {
  constructor(name, rows) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/LICENSE.md" });
    this._rows = rows;
  }
  capabilities() { return ["topShareholders"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

// akshare main: top10_holders + top10_float_holders (20 rows for sh600519 latest period); names use half-width "-".
const NAME_5 = "中国人寿保险股份有限公司-传统-普通保险产品-005L-CT001沪";
const AK_ROWS = [
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 1, shareholder_name: "中国贵州茅台酒厂(集团)有限责任公司", holder_nature: null, share_class: "流通A股", shares: 681282935, holding_ratio: 54.5, share_change: 0, share_change_text: "不变", change_ratio: null },
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 3, shareholder_name: "香港中央结算有限公司", holder_nature: null, share_class: "流通A股", shares: 55263682, holding_ratio: 4.42, share_change: 1552026, share_change_text: "1552026", change_ratio: 2.88955157 },
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 5, shareholder_name: NAME_5, holder_nature: null, share_class: "流通A股", shares: 10000000, holding_ratio: 0.8, share_change: -100, share_change_text: "-100", change_ratio: -0.01 },
  { report_period: "2026-09-30", holder_scope: "top10_float_holders", rank: 1, shareholder_name: "中国贵州茅台酒厂(集团)有限责任公司", holder_nature: null, share_class: "流通A股", shares: 681282935, holding_ratio: 54.5, share_change: 0, share_change_text: "不变", change_ratio: null },
];
// Sina backup: top10_holders only; shares/holding_ratio null for rank 3; share_change/change_ratio null; names use full-width "－" (to be normalized by the provider).
const SINA_ROWS = [
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 1, shareholder_name: "中国贵州茅台酒厂(集团)有限责任公司", holder_nature: null, share_class: "流通A股", shares: 681282935, holding_ratio: 54.5, share_change: null, share_change_text: null, change_ratio: null },
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 3, shareholder_name: "香港中央结算有限公司", holder_nature: null, share_class: "流通A股", shares: null, holding_ratio: null, share_change: null, share_change_text: null, change_ratio: null },
  { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 5, shareholder_name: NAME_5, holder_nature: null, share_class: "流通A股", shares: 10000000, holding_ratio: 0.8, share_change: null, share_change_text: null, change_ratio: null },
];

test("topShareholders policy: crosscheck akshare<->akshare_topshareholders_sina on 5 aligned fields; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.topShareholders, ["akshare", "akshare_topshareholders_sina"]);
  assert.deepEqual(policy.fields.topShareholders, ["report_period", "holder_scope", "rank", "shareholder_name", "share_class"]);
  assert.deepEqual(policy.order.topShareholders, ["akshare", "akshare_topshareholders_sina"]);
  assert.equal(policy.params.topShareholders, undefined);
  assert.equal(policy.equivalents.topShareholders, undefined);
});

test("Sina topShareholders provider normalizes full-width '－' to ASCII '-' in shareholder_name", async () => {
  const bridge = async (request) => {
    assert.equal(request.action, "top_shareholders_sina");
    return { ok: true, rows: [
      { "编号": 1, "股东名称": "中国银行股份有限公司－招商中证白酒指数分级证券投资基金", "持股数量": 100, "持股比例": 1.0, "股本性质": "流通A股", "截至日期": "2026-09-30", "公告日期": "2026-10-31" },
    ] };
  };
  const provider = new AKShareTopShareholdersSinaProvider({ bridge });
  const res = await provider.fetch("topShareholders", { code: "sh600519" });
  assert.equal(res.data.rows[0].shareholder_name, "中国银行股份有限公司-招商中证白酒指数分级证券投资基金");
  assert.ok(res.data.degraded_note.includes("全角连字符－归一为半角"));
});

test("topShareholders crossCheck: 10 holder keys x 5 fields consistent; Sina null shares/change fields and main-only float-holder rows ignored", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_topshareholders_sina", SINA_ROWS)], policy });
  const res = await router.crossCheck("topShareholders", { code: "sh600519" }, { sources: ["akshare", "akshare_topshareholders_sina"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 3);
  assert.equal(res.matched_keys, 3);
  assert.equal(res.compared_fields, 15);
  assert.equal(res.agreed_fields, 15);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
});

test("topShareholders crossCheck: shareholder_name and share_class mismatches are flagged explicitly", async () => {
  const policy = loadSourcePolicy();
  async function mismatch(targetRank, overrides, expectedField, expectedReason) {
    const rows = SINA_ROWS.map((r) => (r.rank === targetRank ? { ...r, ...overrides } : r));
    const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_topshareholders_sina", rows)], policy });
    const res = await router.crossCheck("topShareholders", { code: "sh600519" }, { sources: ["akshare", "akshare_topshareholders_sina"] });
    assert.equal(res.ok, true);
    assert.equal(res.consistent, false);
    assert.equal(res.discrepancies_count, 1);
    assert.equal(res.discrepancies[0].field, expectedField);
    assert.equal(res.discrepancies[0].reason, expectedReason);
  }
  await mismatch(5, { shareholder_name: "中国人寿保险股份有限公司-传统-普通保险产品-005L-CT999沪" }, "shareholder_name", "string_mismatch");
  await mismatch(3, { share_class: "限售A股" }, "share_class", "string_mismatch");
});
