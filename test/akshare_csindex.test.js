"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareProvider, AKShareCsindexProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16);

test("akshare_csindex metadata and membership mapping (snapshot fields null, sorted, deduped, limited)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "600000", "成分券名称": "浦发银行", "交易所": "上海证券交易所" },
        { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "000001", "成分券名称": "平安银行", "交易所": "深圳证券交易所" },
        { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "600000", "成分券名称": "浦发银行(重复)", "交易所": "上海证券交易所" },
        { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": null, "成分券名称": "空代码" },
      ],
    };
  };
  const provider = new AKShareCsindexProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_csindex");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["indexConstituent"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_csindex");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("indexConstituent", { index: "000300", limit: 2 });
  assert.equal(res.source, "akshare_csindex");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.index_code, "sh000300");
  assert.equal(res.data.degraded, true);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 10);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600000", "sz000001"]);
  assert.deepEqual(res.data.rows[0], {
    index_code: "sh000300", code: "sh600000", name: "浦发银行",
    price: null, change_pct: null, pe_ttm: null, pb: null,
    market_cap: null, float_market_cap: null, turnover_rate: null,
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "index_constituents_csindex");
  assert.equal(calls[0].params.symbol, "000300");
});

test("akshare_csindex rejects invalid index / unsupported capability without calling bridge", async () => {
  const bridge = async () => { throw new Error("bridge should not be called"); };
  const provider = new AKShareCsindexProvider({ bridge, now: NOW });
  await assert.rejects(() => provider.fetch("indexConstituent", { index: "hk00700" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("finance", { code: "sh600519" }), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new AKShareCsindexProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("indexConstituent", { index: "sh000300" }), (err) => err.code === "AKSHARE_CALL_FAILED");
});

test("SourceRouter crossCheck with fields filter validates membership identity (index_code/code); without filter snapshot nulls are flagged", async () => {
  const sinaRows = [
    { symbol: "sh600000", code: "600000", name: "浦发银行", trade: 10.4, changepercent: 0.775, per: 6.84, pb: 0.456, mktcap: 34638071.8, nmc: 34638071.8, turnoverratio: 0.13 },
    { symbol: "sz000001", code: "000001", name: "平安银行", trade: 11.2, changepercent: -0.2, per: 5.1, pb: 0.55, mktcap: 21000000, nmc: 21000000, turnoverratio: 0.5 },
  ];
  const csRows = [
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "000001", "成分券名称": "平安银行" },
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "600000", "成分券名称": "浦发银行" },
  ];
  const tx = new AKShareProvider({ bridge: async () => ({ ok: true, rows: sinaRows }), now: NOW });
  const cs = new AKShareCsindexProvider({ bridge: async () => ({ ok: true, rows: csRows }), now: NOW });
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  assert.deepEqual(policy.fields.indexConstituent, ["index_code", "code"]);
  assert.ok(policy.order.indexConstituent.includes("akshare_csindex"));
  assert.ok(policy.crosscheck.indexConstituent.includes("akshare_csindex"));

  const router = new SourceRouter({ providers: [tx, cs], policy });
  const res = await router.crossCheck("indexConstituent", { index: "sh000300", limit: 300 }, { sources: ["akshare", "akshare_csindex"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 4, "2 membership identity fields x 2 keys");
  assert.equal(res.agreed_fields, 4);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.fields_filter, ["index_code", "code"]);
  assert.deepEqual(res.compared_field_names, ["code", "index_code"]);

  const strict = await router.crossCheck("indexConstituent", { index: "sh000300", limit: 300 }, { sources: ["akshare", "akshare_csindex"], fields: [] });
  assert.equal(strict.consistent, false, "snapshot fields are null in membership-only backup");
  assert.equal(strict.compared_fields, 20, "10 fields x 2 keys");
  assert.equal(strict.discrepancies_count, 14, "7 snapshot fields x 2 keys are null_mismatch");
  assert.ok(strict.discrepancies.every((d) => d.reason === "null_mismatch"));
  assert.equal(strict.fields_filter, null);
});

test("SourceRouter indexConstituent crossCheck ignores display-name differences (XD prefix/truncation, full-width, spaces) and still validates membership", async () => {
  const sinaRows = [
    { symbol: "sh600372", code: "600372", name: "XD中航机", trade: 10.4, changepercent: 0.775, per: 6.84, pb: 0.456, mktcap: 1, nmc: 1, turnoverratio: 0.13 },
    { symbol: "sz000725", code: "000725", name: "京东方Ａ", trade: 4.1, changepercent: -0.2, per: 5.1, pb: 0.55, mktcap: 2, nmc: 2, turnoverratio: 0.5 },
    { symbol: "sz000858", code: "000858", name: "五 粮 液", trade: 150, changepercent: 0.1, per: 20, pb: 5, mktcap: 3, nmc: 3, turnoverratio: 0.2 },
  ];
  const csRows = [
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "600372", "成分券名称": "中航机载" },
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "000725", "成分券名称": "京东方A" },
    { "日期": "2026-12-17", "指数代码": "000300", "成分券代码": "000858", "成分券名称": "五 粮 液" },
  ];
  const tx = new AKShareProvider({ bridge: async () => ({ ok: true, rows: sinaRows }), now: NOW });
  const cs = new AKShareCsindexProvider({ bridge: async () => ({ ok: true, rows: csRows }), now: NOW });
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  const router = new SourceRouter({ providers: [tx, cs], policy });
  const res = await router.crossCheck("indexConstituent", { index: "sh000300", limit: 300 }, { sources: ["akshare", "akshare_csindex"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 3);
  assert.equal(res.matched_keys, 3);
  assert.equal(res.compared_fields, 6, "2 membership identity fields x 3 keys; name display differences are not compared");
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.compared_field_names, ["code", "index_code"]);
});

test("SourceRouter fails over from akshare to akshare_csindex (degraded, membership only)", async () => {
  const csRows = [
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "000001", "成分券名称": "平安银行" },
    { "日期": "2026-12-16", "指数代码": "000300", "成分券代码": "600000", "成分券名称": "浦发银行" },
  ];
  const failingTx = new AKShareProvider({
    bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }),
    now: NOW,
  });
  const cs = new AKShareCsindexProvider({ bridge: async () => ({ ok: true, rows: csRows }), now: NOW });
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  const router = new SourceRouter({ providers: [failingTx, cs], policy });
  const res = await router.fetchWithFailover("indexConstituent", { index: "sh000300", limit: 300 }, { sources: ["akshare", "akshare_csindex"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare_csindex");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.degraded, true);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600000", "sz000001"]);
  assert.ok(res.data.rows.every((r) => r.price === null && r.pe_ttm === null));
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_csindex", true, null]]);
});

test("akshare provider indexMembership maps official CSI membership rows (9 fields, sorted, deduped, limited)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { "日期": "2026-12-16", "指数代码": "000300", "指数名称": "沪深300", "指数英文名称": "CSI 300", "成分券代码": "600000", "成分券名称": "浦发银行", "成分券英文名称": "Shanghai Pudong Development Bank", "交易所": "上海证券交易所", "交易所英文名称": "Shanghai Stock Exchange" },
        { "日期": "2026-12-16", "指数代码": "000300", "指数名称": "沪深300", "指数英文名称": "CSI 300", "成分券代码": "000001", "成分券名称": "平安银行", "成分券英文名称": "Ping An Bank", "交易所": "深圳证券交易所", "交易所英文名称": "Shenzhen Stock Exchange" },
        { "日期": "2026-12-16", "指数代码": "000300", "指数名称": "沪深300", "指数英文名称": "CSI 300", "成分券代码": "600000", "成分券名称": "浦发银行(重复)", "成分券英文名称": "dup", "交易所": "上海证券交易所", "交易所英文名称": "Shanghai Stock Exchange" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: NOW });
  assert.ok(provider.capabilities().includes("indexMembership"));
  const res = await provider.fetch("indexMembership", { index: "000300", limit: 2 });
  assert.equal(res.source, "akshare");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.fields, ["trade_date", "index_code", "index_name", "index_name_en", "code", "name", "name_en", "exchange", "exchange_en"]);
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600000", "sz000001"]);
  assert.deepEqual(res.data.rows[0], {
    trade_date: "2026-12-16", index_code: "000300", index_name: "沪深300", index_name_en: "CSI 300",
    code: "sh600000", name: "浦发银行", name_en: "Shanghai Pudong Development Bank",
    exchange: "上海证券交易所", exchange_en: "Shanghai Stock Exchange",
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "index_constituents_csindex");
  assert.deepEqual(calls[0].params, { symbol: "000300" });
  await assert.rejects(() => provider.fetch("indexMembership", { index: "hk00700" }), (err) => err.code === "INVALID_PARAM");
});
