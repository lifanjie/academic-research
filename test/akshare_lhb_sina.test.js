"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareLhbSinaProvider } = require("../src/akshare_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16); // 2026-12-16 UTC

test("akshare_lhb_sina metadata and mapping (date/code/name/reason/close; other fields null; sort/dedupe/limit)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [
      { "序号": 1, "股票代码": "000158", "股票名称": "常山北明", "收盘价": 20.39, "对应值": -9.85, "成交量": 31734.429, "成交额": 649152.7616, "指标": "跌幅偏离值达7%的证券" },
      { "序号": 2, "股票代码": "600519", "股票名称": "贵州茅台", "收盘价": 1500.5, "对应值": 10.5, "成交量": 100.0, "成交额": 2000.0, "指标": "振幅值达15%的证券" },
      { "序号": 3, "股票代码": "000158", "股票名称": "常山北明", "收盘价": 20.39, "对应值": -9.85, "成交量": 31734.429, "成交额": 649152.7616, "指标": "跌幅偏离值达7%的证券" },
      { "序号": 4, "股票代码": "", "股票名称": "坏代码", "收盘价": 1, "指标": "x" },
      { "序号": 5, "股票代码": "600519", "股票名称": "贵州茅台", "收盘价": 1500.5, "指标": "换手率达20%的证券" },
    ] };
  };
  const provider = new AKShareLhbSinaProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_lhb_sina");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["lhb"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_lhb_sina");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("lhb", {});
  assert.equal(res.source, "akshare_lhb_sina");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("仅 failover、不做交叉校验"));
  assert.equal(res.data.count, 3, "duplicate row (same date/code/reason) removed");
  assert.equal(res.data.fields.length, 20);
  assert.deepEqual(res.data.date_range, { start: "20261216", end: "20261216" });
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600519", "sh600519", "sz000158"]);
  assert.deepEqual(res.data.rows[2], {
    date: "2026-12-16", code: "sz000158", name: "常山北明", reason: "跌幅偏离值达7%的证券",
    net_buy: null, close: 20.39, pct_change: null, lhb_buy: null, lhb_sell: null, lhb_amount: null,
    market_amount: null, net_buy_ratio: null, amount_ratio: null, turnover_rate: null,
    float_market_cap: null, interpret: null, after_1d: null, after_2d: null, after_5d: null, after_10d: null,
  });
  assert.equal(res.data.rows[0].reason, "振幅值达15%的证券");
  assert.equal(res.data.rows[1].reason, "换手率达20%的证券");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "lhb_detail_sina");
  assert.deepEqual(calls[0].params, { date: "20261216" });

  const explicit = await provider.fetch("lhb", { date: "20261215", limit: 1 });
  assert.equal(explicit.data.count, 1);
  assert.equal(explicit.data.rows[0].date, "2026-12-15");
  assert.deepEqual(explicit.data.date_range, { start: "20261215", end: "20261215" });
  assert.deepEqual(calls[1].params, { date: "20261215" });
  const compact = await provider.fetch("lhb", { trade_date: "20261214" });
  assert.equal(compact.data.rows[0].date, "2026-12-14");
  assert.deepEqual(calls[2].params, { date: "20261214" });
});

test("akshare_lhb_sina policy: failover order kept; crosscheck on 4 aligned fields date/code/name/close", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.lhb, ["akshare", "akshare_lhb_sina"]);
  assert.deepEqual(policy.crosscheck.lhb, ["akshare", "akshare_lhb_sina"]);
  assert.deepEqual(policy.fields.lhb, ["date", "code", "name", "close"]);
  assert.deepEqual(policy.params.lhb, { date: "2026-12-17" }, "pinned sample date for deterministic crosscheck/healthcheck");
  assert.equal(policy.equivalents.lhb, undefined);
});

test("akshare_lhb_sina rejects unsupported capability/invalid date/empty day and maps bridge failures", async () => {
  const unused = new AKShareLhbSinaProvider({ bridge: async () => { throw new Error("bridge should not be called"); } });
  await assert.rejects(() => unused.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => unused.fetch("lhb", { date: "bad-date" }), (err) => err.code === "INVALID_PARAM");
  const noData = new AKShareLhbSinaProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(() => noData.fetch("lhb", { date: "20261213" }), (err) => err.code === "NO_DATA");
  const failed = new AKShareLhbSinaProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }) });
  await assert.rejects(() => failed.fetch("lhb", {}), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareLhbSinaProvider({ bridge: async () => { throw new Error("boom"); } });
  await assert.rejects(() => thrown.fetch("lhb", {}), (err) => err.code === "AKSHARE_BRIDGE_ERROR");
});
