"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { AKShareProvider, AKShareDividendCninfoProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16);

test("akshare_dividend_cninfo metadata and mapping (report period parsing, nulls, dedupe, sort, limit)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { "实施方案公告日期": "2026-06-22", "分红类型": "年度分红", "送股比例": null, "转增比例": null, "派息比例": "280.2423", "股权登记日": "2026-06-25", "除权日": "2026-06-26", "派息日": "2026-06-26", "实施方案分红说明": "10派280.2423元(含税)", "报告时间": "2025年报" },
        { "实施方案公告日期": "2025-12-11", "分红类型": "季度分红", "送股比例": "nan", "转增比例": "nan", "派息比例": "239.57", "股权登记日": "2025-12-18", "除权日": "2025-12-19", "派息日": "2025-12-19", "实施方案分红说明": "10派239.57元(含税)", "报告时间": "2025三季报" },
        { "实施方案公告日期": "2024-06-12", "分红类型": "年度分红", "送股比例": "1.0", "转增比例": "2.0", "派息比例": "308.76", "股权登记日": "2024-06-18", "除权日": "2024-06-19", "派息日": "2024-06-19", "实施方案分红说明": "10送1转增2派308.76元(含税)", "报告时间": "2023年报" },
        { "实施方案公告日期": "2024-05-01", "分红类型": "年度分红", "送股比例": "0", "转增比例": "0", "派息比例": "100", "股权登记日": "2024-05-08", "除权日": "2024-05-09", "派息日": null, "实施方案分红说明": "旧方案", "报告时间": "2023年报" },
        { "实施方案公告日期": "2026-01-01", "分红类型": "年度分红", "派息比例": "1", "报告时间": "坏报告期" },
      ],
    };
  };
  const provider = new AKShareDividendCninfoProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_dividend_cninfo");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["dividend"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_dividend_cninfo");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("dividend", { code: "sh600519", limit: 2 });
  assert.equal(res.source, "akshare_dividend_cninfo");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 23);
  assert.deepEqual(res.data.rows.map((r) => r.report_period), ["2025-12-31", "2025-09-30"]);
  assert.deepEqual(res.data.rows[0], {
    report_period: "2025-12-31", earnings_disclosure_date: null, bonus_total_ratio: null,
    bonus_share_ratio: null, transfer_share_ratio: null, cash_dividend_ratio: 280.2423,
    total_cash_dividend: null, dividend_ttm: null,
    cash_dividend_desc: "10派280.2423元(含税)", dividend_yield: null, eps: null, bvps: null,
    capital_reserve_per_share: null, undistributed_profit_per_share: null, net_profit_yoy: null,
    total_shares: null, plan_notice_date: null, record_date: "2026-06-25",
    ex_dividend_date: "2026-06-26", payment_date: "2026-06-26", shares_arrival_date: null,
    progress: null, latest_notice_date: "2026-06-22",
  });
  assert.equal(res.data.rows[1].bonus_share_ratio, null, "nan -> null");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "dividend_cninfo");
  assert.deepEqual(calls[0].params, { symbol: "600519" });

  const all = await provider.fetch("dividend", { code: "sh600519", limit: 10 });
  assert.deepEqual(all.data.rows.map((r) => r.report_period), ["2025-12-31", "2025-09-30", "2023-12-31"]);
  const annual2023 = all.data.rows.find((r) => r.report_period === "2023-12-31");
  assert.equal(annual2023.cash_dividend_ratio, 308.76, "dedupe keeps the row with the latest notice date");
  assert.equal(annual2023.bonus_share_ratio, 1);
  assert.equal(annual2023.transfer_share_ratio, 2);
  assert.equal(annual2023.latest_notice_date, "2024-06-12");
});

test("akshare_dividend_cninfo rejects unsupported capability and maps bridge failures", async () => {
  const provider = new AKShareDividendCninfoProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => provider.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new AKShareDividendCninfoProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("dividend", {}), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareDividendCninfoProvider({ bridge: async () => { throw new Error("spawn failed"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("dividend", {}), (err) => err.code === "AKSHARE_BRIDGE_ERROR" && /spawn failed/.test(err.message));
});

const EM_ROW_2025 = {
  report_period: "2025-12-31", earnings_disclosure_date: "2026-04-17", bonus_total_ratio: null, bonus_share_ratio: null,
  transfer_share_ratio: null, cash_dividend_ratio: 280.2423, cash_dividend_desc: "10派280.2423元(含税)",
  dividend_yield: 2.1, eps: 60, bvps: 200, capital_reserve_per_share: 10, undistributed_profit_per_share: 150,
  net_profit_yoy: 5.2, total_shares: 1256197800, plan_notice_date: "2026-04-17", record_date: "2026-06-25",
  ex_dividend_date: "2026-06-26", progress: "实施分配", latest_notice_date: "2026-06-22",
};
const EM_ROW_2025Q3 = {
  ...EM_ROW_2025, report_period: "2025-09-30", cash_dividend_ratio: 239.57, cash_dividend_desc: "10派239.57元(含税)",
  record_date: "2025-12-18", ex_dividend_date: "2025-12-19", latest_notice_date: "2025-12-11", plan_notice_date: "2025-10-30",
};
const CNINFO_ROWS = [
  { "实施方案公告日期": "2026-06-22", "送股比例": null, "转增比例": null, "派息比例": "280.2423", "股权登记日": "2026-06-25", "除权日": "2026-06-26", "实施方案分红说明": "10派280.2423元(含税)", "报告时间": "2025年报" },
  { "实施方案公告日期": "2025-12-11", "送股比例": null, "转增比例": null, "派息比例": "239.57", "股权登记日": "2025-12-18", "除权日": "2025-12-19", "实施方案分红说明": "10派239.57元(含税)", "报告时间": "2025三季报" },
];

test("SourceRouter crossCheck compares only policy.fields for dividend; strict mode flags degraded nulls", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.order.dividend, ["akshare", "akshare_dividend_cninfo"]);
  assert.deepEqual(policy.crosscheck.dividend, ["akshare", "akshare_dividend_cninfo"]);
  assert.deepEqual(policy.fields.dividend, ["report_period", "bonus_share_ratio", "transfer_share_ratio", "cash_dividend_ratio", "record_date", "ex_dividend_date", "latest_notice_date"]);

  const em = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  em._fetchDividend = async (p) => ({ source: "akshare", data: { code: "sh600519", count: 2, fields: Object.keys(EM_ROW_2025), rows: [EM_ROW_2025, EM_ROW_2025Q3].slice(0, p.limit || 2) }, meta: { data_status: "open-licensed" } });
  const cn = new AKShareDividendCninfoProvider({ bridge: async () => ({ ok: true, rows: CNINFO_ROWS }), now: NOW });
  const router = new SourceRouter({ providers: [em, cn], policy });
  const res = await router.crossCheck("dividend", { code: "sh600519", limit: 2 }, { sources: ["akshare", "akshare_dividend_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 14, "7 filtered fields x 2 keys");
  assert.equal(res.agreed_fields, 14);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.compared_field_names, ["bonus_share_ratio", "cash_dividend_ratio", "ex_dividend_date", "latest_notice_date", "record_date", "report_period", "transfer_share_ratio"]);
  assert.ok(res.fields_filter.includes("cash_dividend_ratio"));

  const strict = await router.crossCheck("dividend", { code: "sh600519", limit: 2 }, { sources: ["akshare", "akshare_dividend_cninfo"], fields: [] });
  assert.equal(strict.consistent, false);
  assert.equal(strict.compared_fields, 38, "19 fields x 2 keys");
  assert.equal(strict.discrepancies_count, 20, "10 fields non-null in primary but null in degraded backup x 2 keys (bonus ratios null on both sides agree)");
  assert.ok(strict.discrepancies.every((d) => d.reason === "null_mismatch"));
});

test("SourceRouter fails over from akshare dividend to akshare_dividend_cninfo (degraded)", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  const failingEm = new AKShareProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }), now: NOW });
  const cn = new AKShareDividendCninfoProvider({ bridge: async () => ({ ok: true, rows: CNINFO_ROWS }), now: NOW });
  const router = new SourceRouter({ providers: [failingEm, cn], policy });
  const res = await router.fetchWithFailover("dividend", { code: "sh600519", limit: 1 }, { sources: ["akshare", "akshare_dividend_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare_dividend_cninfo");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.data.rows[0].report_period, "2025-12-31");
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_dividend_cninfo", true, null]]);
});
