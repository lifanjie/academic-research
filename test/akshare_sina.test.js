"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareProvider, AKShareSinaProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16);

function quoteRow(date, close, volumeShares, amount, turnoverRatio) {
  return {
    date, open: 1521.11, high: 1528.85, low: 1503.88, close,
    volume: volumeShares, amount, turnover: turnoverRatio, outstanding_share: 1250081601,
  };
}

test("akshare_sina provider metadata and quote mapping from Sina rows", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        quoteRow("2026-12-15", 1525, 3688737, 5667197701, 0.002950796969613186),
        quoteRow("2026-12-16", 1514.02, 2820869, 4272482854, 0.0022565478907484535),
      ],
    };
  };
  const provider = new AKShareSinaProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_sina");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["quote", "kline", "technical"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_sina");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const result = await provider.fetch("quote", { code: "600519.SH", limit: 2 });
  assert.equal(result.source, "akshare_sina");
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.data.code, "sh600519");
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.fields, ["date", "open", "high", "low", "close", "volume", "amount", "turnover"]);
  assert.equal(result.data.rows[0].date, "2026-12-16", "quote rows sorted by date desc");
  assert.equal(result.data.rows[0].close, 1514.02);
  assert.ok(Math.abs(result.data.rows[0].volume - 28208.69) < 1e-9, "volume shares -> lots (÷100)");
  assert.equal(result.data.rows[0].amount, 4272482854);
  assert.ok(Math.abs(result.data.rows[0].turnover - 0.22565478907484535) < 1e-9, "turnover ratio -> % (×100)");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "hist_sina");
  assert.equal(calls[0].params.symbol, "sh600519");
  assert.equal(calls[0].params.period, "daily");
  assert.equal(calls[0].params.adjust, "");
  assert.equal(calls[0].params.start_date, "20261116");
  assert.equal(calls[0].params.end_date, "20261216");
});

test("akshare_sina kline fetches daily qfq rows and resamples week/month locally", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { date: "2026-11-02", open: 10, high: 11, low: 9.5, close: 10.5, volume: 1000000, amount: 10500000, turnover: 0.01 },
        { date: "2026-11-03", open: 10.5, high: 12, low: 10, close: 11.5, volume: 2000000, amount: 23000000, turnover: 0.02 },
        { date: "2026-11-09", open: 11.5, high: 13, low: 11, close: 12.5, volume: 1500000, amount: 18750000, turnover: 0.015 },
        { date: "2026-11-10", open: 12.5, high: 14, low: 12, close: 13, volume: 500000, amount: 6500000, turnover: 0.005 },
      ],
    };
  };
  const provider = new AKShareSinaProvider({ bridge, now: NOW });
  const week = await provider.fetch("kline", { code: "sh600519", period: "week", count: 2 });
  assert.equal(week.data.period, "week");
  assert.equal(week.data.adj, "qfq");
  assert.match(week.data.adj_note, /stock_zh_a_hist_sina adjust=qfq/);
  assert.equal(week.data.count, 2);
  assert.deepEqual(week.data.fields, ["date", "open", "high", "low", "close", "volume", "amount", "turnover"]);
  assert.deepEqual(week.data.rows, [
    { date: "2026-11-03", open: 10, high: 12, low: 9.5, close: 11.5, volume: 30000, amount: 33500000, turnover: 3 },
    { date: "2026-11-10", open: 11.5, high: 14, low: 11, close: 13, volume: 20000, amount: 25250000, turnover: 2 },
  ]);
  assert.equal(calls[0].action, "hist_sina");
  assert.equal(calls[0].params.adjust, "qfq");
  assert.equal(calls[0].params.period, "daily", "provider always fetches daily and resamples locally");

  const month = await provider.fetch("kline", { code: "sh600519", period: "month", count: 1 });
  assert.deepEqual(month.data.rows, [
    { date: "2026-11-10", open: 10, high: 14, low: 9.5, close: 13, volume: 50000, amount: 58750000, turnover: 5 },
  ]);
});

test("akshare_sina rejects invalid period / unsupported capability / invalid code without calling bridge", async () => {
  const bridge = async () => { throw new Error("bridge should not be called"); };
  const provider = new AKShareSinaProvider({ bridge, now: NOW });
  await assert.rejects(() => provider.fetch("kline", { code: "sh600519", period: "minute" }),
    (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("kline", { code: "bad-code", period: "day" }),
    (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("finance", { code: "sh600519" }),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});

test("akshare_sina maps bridge failures to ProviderError codes", async () => {
  const failed = new AKShareSinaProvider({ bridge: async () => ({ ok: false, error: { code: "INVALID_PARAM", message: "bad" } }), now: NOW });
  await assert.rejects(() => failed.fetch("quote", { code: "sh600519" }),
    (err) => err.code === "INVALID_PARAM" && /bad/.test(err.message));
  const thrown = new AKShareSinaProvider({ bridge: async () => { throw new Error("spawn failed"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("quote", { code: "sh600519" }),
    (err) => err.code === "AKSHARE_BRIDGE_ERROR" && /spawn failed/.test(err.message));
});

test("SourceRouter fails over from akshare (Tencent) to akshare_sina and cross-checks with field tolerances", async () => {
  const txRow = {
    date: "2026-12-16", open: 1521.11, high: 1528.85, low: 1503.88, close: 1514.02,
    volume: 2820900, amount: 4272482900, turnover: 0.0023,
  };
  const sxRow = {
    date: "2026-12-16", open: 1521.11, high: 1528.85, low: 1503.88, close: 1514.02,
    volume: 2820869, amount: 4272482854, turnover: 0.0022565478907484535, outstanding_share: 1250081601,
  };
  const tx = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [txRow] }), now: NOW });
  const sina = new AKShareSinaProvider({ bridge: async () => ({ ok: true, rows: [sxRow] }), now: NOW });
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));

  const router = new SourceRouter({ providers: [tx, sina], policy });
  const check = await router.crossCheck("quote", { code: "sh600519" }, { sources: ["akshare", "akshare_sina"] });
  assert.equal(check.ok, true);
  assert.equal(check.consistent, true, "volume/amount/turnover rounding differences within field tolerances");
  assert.equal(check.overlap_keys, 1);
  assert.equal(check.compared_fields, 8);
  assert.equal(check.discrepancies_count, 0);

  const strict = await router.crossCheck("quote", { code: "sh600519" },
    { sources: ["akshare", "akshare_sina"], fieldTolerances: {} });
  assert.equal(strict.consistent, false, "default 1e-6 tolerance flags volume and turnover rounding");
  assert.equal(strict.discrepancies_count, 2);
  assert.deepEqual(strict.discrepancies.map((d) => d.field).sort(), ["turnover", "volume"]);
  assert.equal(strict.matched_keys, 0);

  const failingTx = new AKShareProvider({
    bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }),
    now: NOW,
  });
  const failover = new SourceRouter({ providers: [failingTx, sina], policy });
  const fetched = await failover.fetchWithFailover("quote", { code: "sh600519", limit: 1 }, { sources: ["akshare", "akshare_sina"] });
  assert.equal(fetched.ok, true);
  assert.equal(fetched.source, "akshare_sina");
  assert.equal(fetched.meta.fallback_used, true);
  assert.deepEqual(fetched.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_sina", true, null]]);
  assert.equal(fetched.data.rows.length, 1);
});
