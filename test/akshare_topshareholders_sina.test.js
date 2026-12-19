"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareTopShareholdersSinaProvider } = require("../src/akshare_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

test("akshare_topshareholders_sina metadata and mapping (latest report date, top10_holders, degraded nulls, sort/dedupe/limit)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { "编号": 1, "股东名称": "中国贵州茅台酒厂(集团)有限责任公司", "持股数量": 681282935, "持股比例": 54.5, "股本性质": "流通A股", "截至日期": "2026-09-30", "公告日期": "2026-10-31" },
      { "编号": 2, "股东名称": "贵州省国有资本运营有限责任公司", "持股数量": 56996777, "持股比例": 4.56, "股本性质": "流通A股", "截至日期": "2026-09-30", "公告日期": "2026-10-31" },
      { "编号": 2, "股东名称": "重复名次", "持股数量": 1, "持股比例": 0.1, "股本性质": "流通A股", "截至日期": "2026-09-30", "公告日期": "2026-10-31" },
      { "编号": 1, "股东名称": "旧报告期股东", "持股数量": 123, "持股比例": 1.23, "股本性质": "流通A股", "截至日期": "2026-06-30", "公告日期": "2026-08-01" },
      { "编号": null, "股东名称": "无名次", "截至日期": "2026-09-30" },
      { "编号": 3, "股东名称": "", "截至日期": "2026-09-30" },
      { "编号": 4, "股东名称": "坏日期", "截至日期": "bad" },
    ] };
  };
  const provider = new AKShareTopShareholdersSinaProvider({ bridge });
  assert.equal(provider.name, "akshare_topshareholders_sina");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["topShareholders"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_topshareholders_sina");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("topShareholders", { code: "sh600519" });
  assert.equal(res.source, "akshare_topshareholders_sina");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("holder_scope=top10_holders"));
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.report_period, "2026-09-30");
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 11);
  assert.deepEqual(res.data.fields, ["report_period", "holder_scope", "rank", "shareholder_name", "holder_nature", "share_class", "shares", "holding_ratio", "share_change", "share_change_text", "change_ratio"]);
  assert.deepEqual(res.data.rows, [
    { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 1, shareholder_name: "中国贵州茅台酒厂(集团)有限责任公司", holder_nature: null, share_class: "流通A股", shares: 681282935, holding_ratio: 54.5, share_change: null, share_change_text: null, change_ratio: null },
    { report_period: "2026-09-30", holder_scope: "top10_holders", rank: 2, shareholder_name: "贵州省国有资本运营有限责任公司", holder_nature: null, share_class: "流通A股", shares: 56996777, holding_ratio: 4.56, share_change: null, share_change_text: null, change_ratio: null },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "top_shareholders_sina");
  assert.deepEqual(calls[0].params, { symbol: "600519" });

  const old = await provider.fetch("topShareholders", { code: "sh600519", date: "2026-06-30", limit: 1 });
  assert.equal(old.data.report_period, "2026-06-30");
  assert.equal(old.data.count, 1);
  assert.equal(old.data.rows[0].shareholder_name, "旧报告期股东");
  assert.equal(old.data.rows[0].shares, 123);
});

test("akshare_topshareholders_sina policy: failover order kept; crosscheck on 5 aligned fields; no pinned params", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.topShareholders, ["akshare", "akshare_topshareholders_sina"]);
  assert.deepEqual(policy.crosscheck.topShareholders, ["akshare", "akshare_topshareholders_sina"]);
  assert.deepEqual(policy.fields.topShareholders, ["report_period", "holder_scope", "rank", "shareholder_name", "share_class"]);
  assert.equal(policy.params.topShareholders, undefined, "default params {code:sh600519}; both take latest report period");
  assert.equal(policy.equivalents.topShareholders, undefined);
});

test("akshare_topshareholders_sina rejects unsupported capability/invalid date/empty report and maps bridge failures", async () => {
  const unused = new AKShareTopShareholdersSinaProvider({ bridge: async () => { throw new Error("bridge should not be called"); } });
  await assert.rejects(() => unused.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => unused.fetch("topShareholders", { date: "bad-date" }), (err) => err.code === "INVALID_PARAM");
  const noData = new AKShareTopShareholdersSinaProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(() => noData.fetch("topShareholders", { code: "sh600519" }), (err) => err.code === "NO_DATA");
  await assert.rejects(() => noData.fetch("topShareholders", { code: "sh600519", date: "2026-09-30" }), (err) => err.code === "NO_DATA");
  const failed = new AKShareTopShareholdersSinaProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }) });
  await assert.rejects(() => failed.fetch("topShareholders", { code: "sh600519" }), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareTopShareholdersSinaProvider({ bridge: async () => { throw new Error("boom"); } });
  await assert.rejects(() => thrown.fetch("topShareholders", { code: "sh600519" }), (err) => err.code === "AKSHARE_BRIDGE_ERROR");
});
