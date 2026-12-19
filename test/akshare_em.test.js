"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareProvider, AKShareEmProvider, EM_FINANCE_METRICS } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16);

test("akshare_em metadata, 18-metric mapping and report-period limit", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { REPORT_DATE: "2026-06-30 00:00:00", EPSJB: "35.57", ROEJQ: "16.75", XSMLL: "89.555212", LD: "5.589543", PARENTNETPROFITTZ: "-1.951594855028" },
        { REPORT_DATE: "2026-09-30 00:00:00", EPSJB: "51.53", ROEJQ: "24.47", XSMLL: "89.581093798", LD: "7.186652766903", PARENTNETPROFITTZ: "-0.246524447439", EPSXS: null },
      ],
    };
  };
  const provider = new AKShareEmProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_em");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["finance"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_em");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("finance", { code: "600519.SH", limit: 2 });
  assert.equal(res.source, "akshare_em");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.fields.length, 4);
  assert.equal(res.data.covered_metrics.length, 18);
  assert.equal(res.data.count, 5 * 2, "5 mapped metrics present per period, EPSXS null skipped");
  const latest = res.data.rows.filter((r) => r.report_period === "2026-09-30");
  assert.deepEqual(latest.map((r) => r.metric), ["eps", "net_profit_growth", "roe", "gross_margin", "current_ratio"]);
  assert.equal(latest.find((r) => r.metric === "eps").value, 51.53);
  assert.equal(latest.find((r) => r.metric === "eps").unit, "元");
  assert.equal(latest.find((r) => r.metric === "roe").unit, "%");
  assert.equal(latest.find((r) => r.metric === "current_ratio").unit, "倍");
  assert.equal(latest.find((r) => r.metric === "gross_margin").value, 89.581093798);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "financial_analysis_em");
  assert.equal(calls[0].params.symbol, "600519.SH");
  assert.equal(calls[0].params.indicator, "按报告期");
  assert.ok(calls[0].params.fields.includes("REPORT_DATE"));
  assert.equal(calls[0].params.fields.length, 1 + EM_FINANCE_METRICS.length);

  const one = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  assert.equal(one.data.count, 5);
  assert.ok(one.data.rows.every((r) => r.report_period === "2026-09-30"), "limit keeps the most recent N report periods");
});

test("akshare_em rejects invalid code / unsupported capability and maps bridge failures without calling bridge when invalid", async () => {
  const bridge = async () => { throw new Error("bridge should not be called"); };
  const provider = new AKShareEmProvider({ bridge, now: NOW });
  await assert.rejects(() => provider.fetch("finance", { code: "bad-code" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("kline", { code: "sh600519" }), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new AKShareEmProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("finance", { code: "sh600519" }), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareEmProvider({ bridge: async () => { throw new Error("spawn failed"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("finance", { code: "sh600519" }), (err) => err.code === "AKSHARE_BRIDGE_ERROR" && /spawn failed/.test(err.message));
});

test("SourceRouter cross-checks finance across akshare (Sina) and akshare_em, and fails over to akshare_em", async () => {
  const sinaRows = [
    { indicator: "基本每股收益", value: 51.53, period: "20260930" },
    { indicator: "净资产收益率(ROE)", value: 24.47, period: "20260930" },
    { indicator: "毛利率", value: 89.581093, period: "20260930" },
    { indicator: "营业总收入", value: 133283652508.95, period: "20260930" },
  ];
  const emRows = [
    { REPORT_DATE: "2026-09-30 00:00:00", EPSJB: "51.53", ROEJQ: "24.47", XSMLL: "89.581093798", TOTALOPERATEREVE: "133283652508.95" },
  ];
  const tx = new AKShareProvider({ bridge: async () => ({ ok: true, rows: sinaRows }), now: NOW });
  const em = new AKShareEmProvider({ bridge: async () => ({ ok: true, rows: emRows }), now: NOW });
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  assert.ok(policy.order.finance.includes("akshare_em"));
  assert.ok(policy.crosscheck.finance.includes("akshare_em"));

  const router = new SourceRouter({ providers: [tx, em], policy });
  const check = await router.crossCheck("finance", { code: "sh600519", limit: 1 }, { sources: ["akshare", "akshare_em"] });
  assert.equal(check.ok, true);
  assert.equal(check.consistent, true);
  assert.equal(check.overlap_keys, 4);
  assert.equal(check.matched_keys, 4);
  assert.equal(check.compared_fields, 16);
  assert.equal(check.agreed_fields, 16);
  assert.equal(check.discrepancies_count, 0);
  assert.equal(check.sources[0].rows, 4);
  assert.equal(check.sources[1].rows, 4);

  const failingPrimary = new AKShareProvider({
    bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }),
    now: NOW,
  });
  const failover = new SourceRouter({ providers: [failingPrimary, em], policy });
  const fetched = await failover.fetchWithFailover("finance", { code: "sh600519", limit: 1 }, { sources: ["akshare", "akshare_em"] });
  assert.equal(fetched.ok, true);
  assert.equal(fetched.source, "akshare_em");
  assert.equal(fetched.meta.fallback_used, true);
  assert.deepEqual(fetched.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_em", true, null]]);
  assert.equal(fetched.data.rows.length, 4);
});
