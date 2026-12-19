"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareAnnouncementCninfoProvider } = require("../src/akshare_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16); // 2026-12-16 UTC

test("akshare_announcement_cninfo metadata and mapping (code/name/title/date/url, notice_type null, sort/dedupe/limit)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { "代码": "600519", "简称": "贵州茅台", "公告标题": "贵州茅台2026年中期利润分配方案公告", "公告时间": "2026-11-28", "公告链接": "http://www.cninfo.com.cn/new/disclosure/detail?announcementId=1" },
      { "代码": "600519", "简称": "贵州茅台", "公告标题": "贵州茅台2026年中期权益分派实施公告", "公告时间": "2026-12-12", "公告链接": "http://www.cninfo.com.cn/new/disclosure/detail?announcementId=2" },
      { "代码": "600519", "简称": "贵州茅台", "公告标题": "贵州茅台2026年中期利润分配方案公告", "公告时间": "2026-11-28", "公告链接": "http://www.cninfo.com.cn/new/disclosure/detail?announcementId=1" },
      { "代码": "600519", "简称": "贵州茅台", "公告标题": "坏日期公告", "公告时间": "not-a-date", "公告链接": "http://x" },
      { "代码": "600519", "简称": "贵州茅台", "公告标题": "", "公告时间": "2026-11-01", "公告链接": "http://y" },
    ] };
  };
  const provider = new AKShareAnnouncementCninfoProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_announcement_cninfo");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["announcement"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_announcement_cninfo");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("announcement", { code: "sh600519", limit: 2 });
  assert.equal(res.source, "akshare_announcement_cninfo");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("notice_type 为 null"));
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.fields, ["code", "name", "title", "notice_type", "date", "url"]);
  assert.deepEqual(res.data.rows, [
    { code: "sh600519", name: "贵州茅台", title: "贵州茅台2026年中期权益分派实施公告", notice_type: null, date: "2026-12-12", url: "http://www.cninfo.com.cn/new/disclosure/detail?announcementId=2" },
    { code: "sh600519", name: "贵州茅台", title: "贵州茅台2026年中期利润分配方案公告", notice_type: null, date: "2026-11-28", url: "http://www.cninfo.com.cn/new/disclosure/detail?announcementId=1" },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "announcement_cninfo");
  // 默认 date = now 的 UTC 日期 2026-12-16，默认 days=30 → 2026-11-16 .. 2026-12-16（YYYYMMDD）
  assert.deepEqual(calls[0].params, { symbol: "600519", market: "沪深京", start_date: "20261116", end_date: "20261216" });

  const res2 = await provider.fetch("announcement", { code: "000001", date: "2026-12-10", days: 7, limit: 10 });
  assert.equal(res2.source, "akshare_announcement_cninfo");
  assert.deepEqual(calls[1].params, { symbol: "000001", market: "沪深京", start_date: "20261203", end_date: "20261210" });
  // 默认 code sh600519；limit 上限 500
  await provider.fetch("announcement", { limit: 9999 });
  assert.deepEqual(calls[2].params.symbol, "600519");
});

test("akshare_announcement_cninfo policy: failover order kept; crosscheck on 4 fields with normalize rules and pinned params", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.announcement, ["akshare", "akshare_announcement_cninfo"]);
  assert.deepEqual(policy.crosscheck.announcement, ["akshare", "akshare_announcement_cninfo"]);
  assert.deepEqual(policy.fields.announcement, ["code", "name", "date", "title"]);
  assert.deepEqual(policy.params.announcement, { date: "2026-12-16", code: "sz000039", days: 1, limit: 20 });
  assert.deepEqual(policy.normalize.announcement, { name: ["fullwidth_to_halfwidth"], title: ["fullwidth_to_halfwidth", "strip_name_colon_prefix"] });
  assert.equal(policy.key_fields.announcement, undefined);
  assert.equal(policy.equivalents.announcement, undefined);
});

test("akshare_announcement_cninfo rejects unsupported capability/category/invalid date and maps bridge failures", async () => {
  const unused = new AKShareAnnouncementCninfoProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => unused.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => unused.fetch("announcement", { category: "财务报告" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => unused.fetch("announcement", { date: "bad-date" }), (err) => err.code === "INVALID_PARAM");
  const failed = new AKShareAnnouncementCninfoProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("announcement", { code: "sh600519" }), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareAnnouncementCninfoProvider({ bridge: async () => { throw new Error("boom"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("announcement", { code: "sh600519" }), (err) => err.code === "AKSHARE_BRIDGE_ERROR");
});
