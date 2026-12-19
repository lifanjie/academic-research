"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { AKShareProvider, AKShareShareholderCninfoProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 17);
const SH_FIELDS = ["report_period", "notice_date", "holder_count", "prev_holder_count", "holder_change", "holder_change_pct", "avg_hold_value", "avg_hold_shares", "total_market_cap", "total_shares", "shares_change", "shares_change_reason", "price_change_pct"];
const CNINFO_ROW = {
  "证券代码": "600519", "证券简称": "贵州茅台", "变动日期": "2026-09-30", "本期股东人数": "150000.0", "上期股东人数": "140000",
  "股东人数增幅": "7.14", "本期人均持股数量": "8000.0", "上期人均持股数量": "7500", "人均持股数量增幅": "6.67",
};

test("akshare_shareholder_cninfo metadata and mapping (default quarter date, filter by code, nulls, degraded)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { ...CNINFO_ROW },
        { ...CNINFO_ROW, "证券代码": "000001", "证券简称": "平安银行", "本期股东人数": "500000" },
        { ...CNINFO_ROW, "证券代码": "600519", "变动日期": "坏日期" },
      ],
    };
  };
  const provider = new AKShareShareholderCninfoProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_shareholder_cninfo");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["shareholderCount"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_shareholder_cninfo");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("shareholderCount", { code: "sh600519", limit: 8 });
  assert.equal(res.source, "akshare_shareholder_cninfo");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.date, "20260930");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 1);
  assert.deepEqual(res.data.fields, SH_FIELDS);
  assert.deepEqual(res.data.rows[0], {
    report_period: "2026-09-30", notice_date: null, holder_count: 150000, prev_holder_count: 140000,
    holder_change: null, holder_change_pct: 7.14, avg_hold_value: null, avg_hold_shares: 8000,
    total_market_cap: null, total_shares: null, shares_change: null, shares_change_reason: null, price_change_pct: null,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "shareholder_count_cninfo");
  assert.deepEqual(calls[0].params, { date: "20260930" });

  await provider.fetch("shareholderCount", { code: "600519", date: "2026-06-30" });
  assert.equal(calls[1].params.date, "20260630");
});

test("akshare_shareholder_cninfo validates date/capability and maps bridge failures", async () => {
  const calls = [];
  const provider = new AKShareShareholderCninfoProvider({ bridge: async (req) => { calls.push(req); return { ok: true, rows: [] }; }, now: NOW });
  await assert.rejects(() => provider.fetch("shareholderCount", { date: "2026-13" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  assert.equal(calls.length, 0);
  const failed = new AKShareShareholderCninfoProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("shareholderCount", {}), (err) => err.code === "AKSHARE_CALL_FAILED");
});

const EM_ROW_A = {
  report_period: "2026-09-30", notice_date: "2026-10-25", holder_count: 150000, prev_holder_count: 140000,
  holder_change: 10000, holder_change_pct: 7.14, avg_hold_value: 1234567, avg_hold_shares: 8000,
  total_market_cap: 1e12, total_shares: 1256197800, shares_change: 0, shares_change_reason: "无", price_change_pct: 3.2,
};
const EM_ROW_B = { ...EM_ROW_A, report_period: "2026-06-30", notice_date: "2026-08-20", holder_count: 140000, prev_holder_count: 130000 };

test("SourceRouter crossCheck compares only policy.fields for shareholderCount; strict mode flags degraded nulls", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.order.shareholderCount, ["akshare", "akshare_shareholder_cninfo"]);
  assert.deepEqual(policy.crosscheck.shareholderCount, ["akshare", "akshare_shareholder_cninfo"]);
  assert.deepEqual(policy.fields.shareholderCount, ["report_period", "holder_count", "prev_holder_count", "holder_change_pct", "avg_hold_shares"]);

  const em = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  em._fetchShareholderCount = async () => ({ source: "akshare", data: { code: "sh600519", count: 2, fields: SH_FIELDS.slice(), rows: [EM_ROW_A, EM_ROW_B] }, meta: { data_status: "open-licensed" } });
  const cn = new AKShareShareholderCninfoProvider({ bridge: async () => ({ ok: true, rows: [CNINFO_ROW] }), now: NOW });
  const router = new SourceRouter({ providers: [em, cn], policy });
  const res = await router.crossCheck("shareholderCount", { code: "sh600519", limit: 8 }, { sources: ["akshare", "akshare_shareholder_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1, "backup returns only the default quarter date (1 row); primary has 2 rows");
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 5, "5 filtered fields x 1 key");
  assert.equal(res.agreed_fields, 5);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.only_in_source, { akshare: 1, akshare_shareholder_cninfo: 0 });
  assert.deepEqual(res.compared_field_names, ["avg_hold_shares", "holder_change_pct", "holder_count", "prev_holder_count", "report_period"]);

  const strict = await router.crossCheck("shareholderCount", { code: "sh600519", limit: 8 }, { sources: ["akshare", "akshare_shareholder_cninfo"], fields: [] });
  assert.equal(strict.consistent, false);
  assert.equal(strict.compared_fields, 13, "13 fields x 1 key");
  assert.equal(strict.discrepancies_count, 8, "8 primary non-null fields are null in degraded backup");
  assert.ok(strict.discrepancies.every((d) => d.reason === "null_mismatch"));
});

test("SourceRouter fails over from akshare shareholderCount to akshare_shareholder_cninfo (degraded)", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  const failingEm = new AKShareProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }), now: NOW });
  const cn = new AKShareShareholderCninfoProvider({ bridge: async () => ({ ok: true, rows: [CNINFO_ROW] }), now: NOW });
  const router = new SourceRouter({ providers: [failingEm, cn], policy });
  const res = await router.fetchWithFailover("shareholderCount", { code: "sh600519", limit: 2 }, { sources: ["akshare", "akshare_shareholder_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare_shareholder_cninfo");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.data.rows[0].report_period, "2026-09-30");
  assert.equal(res.data.rows[0].holder_count, 150000);
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_shareholder_cninfo", true, null]]);
});

test("policy field_tolerances bridge CNINFO rounding; strict fieldTolerances shows the 2 raw numeric differences", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.field_tolerances.avg_hold_shares, { abs_tol: 0.5, rel_tol: 1e-4 });
  assert.deepEqual(policy.field_tolerances.holder_change_pct, { abs_tol: 0.01 });
  const emRow = { ...EM_ROW_A, holder_count: 278364, prev_holder_count: 296404, holder_change: -18040, holder_change_pct: -6.0862876344, avg_hold_shares: 4490.816344786 };
  const cnRow = { ...CNINFO_ROW, "本期股东人数": "278364", "上期股东人数": "296404", "股东人数增幅": "-6.09", "本期人均持股数量": "4491" };
  const em = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  em._fetchShareholderCount = async () => ({ source: "akshare", data: { code: "sh600519", count: 1, fields: SH_FIELDS.slice(), rows: [emRow] }, meta: { data_status: "open-licensed" } });
  const cn = new AKShareShareholderCninfoProvider({ bridge: async () => ({ ok: true, rows: [cnRow] }), now: NOW });
  const router = new SourceRouter({ providers: [em, cn], policy });
  const res = await router.crossCheck("shareholderCount", { code: "sh600519", limit: 8 }, { sources: ["akshare", "akshare_shareholder_cninfo"] });
  assert.equal(res.consistent, true);
  assert.equal(res.compared_fields, 5);
  assert.equal(res.agreed_fields, 5);
  assert.equal(res.discrepancies_count, 0);
  const strict = await router.crossCheck("shareholderCount", { code: "sh600519", limit: 8 }, { sources: ["akshare", "akshare_shareholder_cninfo"], fieldTolerances: {} });
  assert.equal(strict.consistent, false);
  assert.equal(strict.discrepancies_count, 2);
  assert.deepEqual(strict.discrepancies.map((d) => d.field).sort(), ["avg_hold_shares", "holder_change_pct"]);
  assert.ok(strict.discrepancies.every((d) => d.reason === "number_mismatch"));
});
