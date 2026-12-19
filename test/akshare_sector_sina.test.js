"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { AKShareProvider, AKShareSectorSinaProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 17);
const ROWS = [
  { "label": "new_blhy", "板块": "玻璃行业", "公司家数": "19", "平均价格": "12.841052631579", "涨跌额": "0.0094736842105263", "涨跌幅": "0.07383100902379", "总成交量": "265146222", "总成交额": "4120454982", "股票代码": "sz300395", "个股-涨跌幅": "1.832", "个股-当前价": "65.6", "个股-涨跌额": "1.18", "股票名称": "菲利华" },
  { "label": "new_cbzz", "板块": "船舶制造", "公司家数": "8", "平均价格": "13.017142857142", "涨跌额": "-0.10285714285714", "涨跌幅": "-0.78397212543554", "总成交量": "129711881", "总成交额": "1817054933", "股票代码": "sz300123", "个股-涨跌幅": "0.813", "个股-当前价": "2.48", "个股-涨跌额": "0.02", "股票名称": "ST亚光" },
  { "label": "new_bad", "板块": "", "涨跌幅": "5" },
];

test("akshare_sector_sina metadata and sector mapping (Sina industry snapshot -> contract fields, sorted, limited)", async () => {
  const calls = [];
  const bridge = async (request) => { calls.push(request); return { ok: true, rows: ROWS }; };
  const provider = new AKShareSectorSinaProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_sector_sina");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["sector"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_sector_sina");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("sector", { limit: 2 });
  assert.equal(res.source, "akshare_sector_sina");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 12);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["new_blhy", "new_cbzz"]);
  assert.equal(res.data.rows[0].name, "玻璃行业");
  assert.ok(Math.abs(res.data.rows[0].change_pct - 0.07383100902379) < 1e-12);
  assert.equal(res.data.rows[0].main_flow, null);
  assert.equal(res.data.rows[0].main_flow_pct, null);
  assert.equal(res.data.rows[0].up_count, null);
  assert.equal(res.data.rows[0].down_count, null);
  assert.equal(res.data.rows[0].total_amount, 4120454982);
  assert.equal(res.data.rows[0].avg_price, 12.841052631579);
  assert.equal(res.data.rows[0].leader, "菲利华");
  assert.equal(res.data.rows[0].leader_price, 65.6);
  assert.equal(res.data.rows[0].leader_pct, 1.832);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "sector_spot_sina");
});

test("akshare_sector_sina rejects unsupported capability and maps bridge failures", async () => {
  const provider = new AKShareSectorSinaProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  await assert.rejects(() => provider.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new AKShareSectorSinaProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("sector", {}), (err) => err.code === "AKSHARE_CALL_FAILED");
});

test("sector is failover-only in policy (no crosscheck); SourceRouter switches from akshare (THS) to akshare_sector_sina", async () => {
  const policy = loadSourcePolicy(path.resolve(__dirname, ".."));
  assert.deepEqual(policy.order.sector, ["akshare", "akshare_sector_sina", "adata", "qstock"]);
  assert.equal(policy.crosscheck.sector, undefined, "different sector taxonomy (THS vs Sina); no crosscheck policy");
  const failingThs = new AKShareProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }), now: NOW });
  const sina = new AKShareSectorSinaProvider({ bridge: async () => ({ ok: true, rows: ROWS }), now: NOW });
  const router = new SourceRouter({ providers: [failingThs, sina], policy });
  const res = await router.fetchWithFailover("sector", { limit: 1 }, { sources: ["akshare", "akshare_sector_sina"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare_sector_sina");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.data.rows[0].name, "玻璃行业");
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_sector_sina", true, null]]);
});
