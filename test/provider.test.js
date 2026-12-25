"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  DataProvider, ProviderError, ProviderService, SyntheticProvider, FileCache, cacheKey,
} = require("../index");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "zhidaapi-provider-test-"));
}

test("synthetic quote returns sample envelope with units and date desc", async () => {
  const svc = new ProviderService({ provider: new SyntheticProvider() });
  const res = await svc.get("quote", { code: "sh600519", limit: 3 });
  assert.equal(res.ok, true);
  assert.equal(res.capability, "quote");
  assert.equal(res.source, "synthetic");
  assert.equal(res.meta.data_status, "sample");
  assert.equal(res.data.count, 3);
  assert.deepEqual(res.data.fields, ["date", "open", "high", "low", "close", "volume", "amount", "turnover"]);
  assert.equal(res.data.units.volume, "手(100股)");
  assert.ok(res.data.rows[0].date >= res.data.rows[2].date);
});

test("synthetic hot categories are separated (article has no code)", async () => {
  const svc = new ProviderService({ provider: new SyntheticProvider() });
  const stock = await svc.get("hot", { category: "stock" });
  const article = await svc.get("hot", { category: "article" });
  assert.equal(stock.ok, true);
  assert.equal(article.ok, true);
  assert.ok("code" in stock.data.rows[0]);
  assert.ok(!("code" in article.data.rows[0]));
});

test("invalid params return ok:false error envelope", async () => {
  const svc = new ProviderService({ provider: new SyntheticProvider() });
  const res = await svc.get("kline", { code: "bad", period: "day" });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "INVALID_PARAM");
  const res2 = await svc.get("kline", { code: "sh600519", period: "year" });
  assert.equal(res2.ok, false);
  assert.equal(res2.error.code, "INVALID_PARAM");
});

test("cache miss then hit; second call does not invoke provider; persists across instances", async () => {
  const dir = tmpDir();
  try {
    let calls = 0;
    class CountingProvider extends SyntheticProvider {
      async fetch(cap, params) { calls += 1; return super.fetch(cap, params); }
    }
    const svc = new ProviderService({ provider: new CountingProvider(), cacheDir: dir });
    const a = await svc.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(a.ok, true);
    assert.equal(a.meta.cache, "miss");
    assert.equal(calls, 1);
    const b = await svc.get("quote", { limit: 2, code: "sh600519" });
    assert.equal(b.ok, true);
    assert.equal(b.meta.cache, "hit");
    assert.equal(b.meta.cached, true);
    assert.equal(b.source, "synthetic");
    assert.equal(calls, 1);
    // 新实例读取同一缓存目录（参数顺序不同应命中同一 key）
    const svc2 = new ProviderService({ provider: new SyntheticProvider(), cacheDir: dir });
    const c = await svc2.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(c.meta.cache, "hit");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("provider singleflight merges concurrent cold-cache requests", async () => {
  let calls = 0;
  class SlowProvider extends SyntheticProvider {
    async fetch(capability, params) {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return super.fetch(capability, params);
    }
  }
  const svc = new ProviderService({ provider: new SlowProvider() });
  const results = await Promise.all(Array.from({ length: 8 }, () => svc.get("quote", { code: "sh600519", limit: 2 })));
  assert.equal(calls, 1);
  assert.equal(results.filter((r) => r.meta.cache === "miss").length, 1);
  assert.equal(results.filter((r) => r.meta.cache === "coalesced").length, 7);
  assert.ok(results.every((r) => r.ok && r.data.rows.length === 2));
});

test("TTL expiry uses injected clock", async () => {
  const dir = tmpDir();
  try {
    let now = 1000000;
    const svc = new ProviderService({
      provider: new SyntheticProvider(), cacheDir: dir, now: () => now, ttlMs: { quote: 1000 },
    });
    const a = await svc.get("quote", { code: "sh600519" });
    assert.equal(a.meta.cache, "miss");
    now += 999;
    const b = await svc.get("quote", { code: "sh600519" });
    assert.equal(b.meta.cache, "hit");
    now += 2;
    const c = await svc.get("quote", { code: "sh600519" });
    assert.equal(c.meta.cache, "miss");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("cache is namespaced by provider name", async () => {
  const dir = tmpDir();
  try {
    class ProviderA extends SyntheticProvider {
      constructor() { super(); this.name = "provider_a"; }
      async fetch(capability, params) {
        const res = await super.fetch(capability, params);
        if (capability === "quote") res.data.rows = res.data.rows.map((r, i) => (i === 0 ? { ...r, close: 101 } : r));
        return res;
      }
    }
    class ProviderB extends SyntheticProvider {
      constructor() { super(); this.name = "provider_b"; }
      async fetch(capability, params) {
        const res = await super.fetch(capability, params);
        if (capability === "quote") res.data.rows = res.data.rows.map((r, i) => (i === 0 ? { ...r, close: 201 } : r));
        return res;
      }
    }
    const svcA = new ProviderService({ provider: new ProviderA(), cacheDir: dir });
    const svcB = new ProviderService({ provider: new ProviderB(), cacheDir: dir });
    const a1 = await svcA.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(a1.meta.cache, "miss");
    assert.equal(a1.data.rows[0].close, 101);
    const b1 = await svcB.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(b1.meta.cache, "miss");
    assert.equal(b1.data.rows[0].close, 201);
    const a2 = await svcA.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(a2.meta.cache, "hit");
    assert.equal(a2.data.rows[0].close, 101);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("malformed cache file is treated as miss; cacheKey normalizes undefined params", async () => {
  const dir = tmpDir();
  try {
    const key = cacheKey("quote", { code: "sh600519", limit: 2 }, "synthetic");
    fs.writeFileSync(path.join(dir, key + ".json"), JSON.stringify({ expires_at: Date.now() + 60000 }), "utf8");
    const svc = new ProviderService({ provider: new SyntheticProvider(), cacheDir: dir });
    const res = await svc.get("quote", { code: "sh600519", limit: 2 });
    assert.equal(res.ok, true);
    assert.equal(res.meta.cache, "miss");
    assert.equal(res.data.rows.length, 2);
    assert.equal(
      cacheKey("quote", { code: "sh600519", limit: undefined }, "synthetic"),
      cacheKey("quote", { code: "sh600519" }, "synthetic")
    );
    assert.equal(
      cacheKey("quote", { a: 1, b: 2 }, "synthetic"),
      cacheKey("quote", { b: 2, a: 1 }, "synthetic")
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("provider without authorization is rejected", () => {
  class BadProvider extends DataProvider {
    constructor() { super({ name: "unauthorized-demo", authorization: "unauthorized" }); }
  }
  assert.throws(() => new ProviderService({ provider: new BadProvider() }), (err) => err.code === "PROVIDER_NOT_AUTHORIZED");
  class NoAuth extends DataProvider {
    constructor() { super({ name: "no-auth" }); }
  }
  assert.throws(() => new ProviderService({ provider: new NoAuth() }), (err) => err.code === "PROVIDER_NOT_AUTHORIZED");
  class AuthNoRef extends DataProvider {
    constructor() { super({ name: "auth-no-ref", authorization: "open-licensed" }); }
  }
  assert.throws(() => new ProviderService({ provider: new AuthNoRef() }), (err) => err.code === "AUTHORIZATION_REF_REQUIRED");
  class AuthBlankRef extends DataProvider {
    constructor() { super({ name: "auth-blank-ref", authorization: "open-licensed", authorizationRef: "   " }); }
  }
  assert.throws(() => new ProviderService({ provider: new AuthBlankRef() }), (err) => err.code === "AUTHORIZATION_REF_REQUIRED");
  class ForbiddenAuth extends DataProvider {
    constructor() { super({ name: "authorized-not-allowed", authorization: "authorized", authorizationRef: "x" }); }
  }
  assert.throws(() => new ProviderService({ provider: new ForbiddenAuth() }), (err) => err.code === "PROVIDER_NOT_AUTHORIZED");
});

test("provider failure returns ok:false and does not write cache", async () => {
  const dir = tmpDir();
  try {
    class FailingProvider extends DataProvider {
      constructor() { super({ name: "failing", authorization: "synthetic" }); }
      capabilities() { return ["quote"]; }
      async fetch() { throw new ProviderError("UPSTREAM_TIMEOUT", "模拟超时"); }
    }
    const svc = new ProviderService({ provider: new FailingProvider(), cacheDir: dir });
    const res = await svc.get("quote", { code: "sh600519" });
    assert.equal(res.ok, false);
    assert.equal(res.error.code, "UPSTREAM_TIMEOUT");
    assert.equal(svc.cache.stats().total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("unsupported capability returns CAPABILITY_NOT_SUPPORTED", async () => {
  const svc = new ProviderService({ provider: new SyntheticProvider() });
  const res = await svc.get("unknown_capability", { code: "sh600519" });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "CAPABILITY_NOT_SUPPORTED");
});

test("synthetic provider implements all 127 capability contracts with sample status", async () => {
  const svc = new ProviderService({ provider: new SyntheticProvider() });
  const cases = [
    ["quote", { code: "sh600519", limit: 2 }],
    ["kline", { code: "sh600519", period: "day", count: 2 }],
    ["hot", { category: "stock" }],
    ["finance", { code: "sh600519" }],
    ["sector", {}],
    ["fundFlow", { code: "sh600519" }],
    ["fundFlowMinute", { code: "sh600519", limit: 2 }],
    ["fundFlowBatch", { codes: "sh600519,sz000001" }],
    ["lhb", {}],
    ["news", { limit: 2 }],
    ["macro", {}],
    ["tradeCalendar", {}],
    ["technical", { code: "sh600519", count: 2 }],
    ["shareholderCount", { code: "sh600519", limit: 2 }],
    ["topShareholders", { code: "sh600519" }],
    ["dividend", { code: "sh600519", limit: 2 }],
    ["suspension", {}],
    ["indexConstituent", { index: "sh000300", limit: 2 }],
    ["buyback", { limit: 2 }],
    ["blockTrade", { code: "sh600519", limit: 2 }],
    ["limitUp", { limit: 2 }],
    ["brokenBoard", { limit: 2 }],
    ["restrictedRelease", { code: "sh600000", limit: 2 }],
    ["ipoReview", { limit: 2 }],
    ["lhbAgency", { date: "2026-12-15", limit: 2 }],
    ["lhbActiveSeats", { date: "2026-12-15", limit: 2 }],
    ["lhbSeats", { code: "sh603991", date: "2026-12-15", limit: 2 }],
    ["lhbSeatRank", { period: "近一月", limit: 2 }],
    ["researchReport", { code: "sh600519", limit: 2 }],
    ["chinaBondYield", { limit: 2 }],
    ["chinaUsYield", { limit: 2 }],
    ["lhbStockStats", { period: "近一月", limit: 2 }],
    ["lhbTraderStats", { period: "近一月", limit: 2 }],
    ["announcement", { date: "2026-12-15", limit: 2 }],
    ["limitDown", { date: "2026-12-16", limit: 2 }],
    ["strongPool", { date: "2026-12-16", limit: 2 }],
    ["previousLimitUp", { date: "2026-12-16", limit: 2 }],
    ["companyProfile", { code: "sh600519" }],
    ["businessComposition", { code: "sh600519", limit: 2 }],
    ["etfSpot", { limit: 2 }],
    ["convertibleBond", { limit: 2 }],
    ["convertibleBondTerms", { limit: 2 }],
    ["shareCapital", { code: "sh600519", limit: 2 }],
    ["valuation", { code: "sh600519", limit: 2 }],
    ["controllerHoldings", { limit: 2 }],
    ["aShareSpot", { limit: 2 }],
    ["conceptSummary", { limit: 2 }],
    ["boardIndex", { limit: 2 }],
    ["earningsForecast", { limit: 2 }],
    ["disclosureSchedule", { limit: 2 }],
    ["earningsExpress", { limit: 2 }],
    ["earningsReport", { limit: 2 }],
    ["equityPledge", { limit: 2 }],
    ["equityPledgeDetail", { limit: 2 }],
    ["managementHoldings", { limit: 2 }],
    ["managementHoldingsBse", { limit: 2 }],
    ["managementHoldingsThs", { limit: 2 }],
    ["institutionalResearch", { limit: 2 }],
    ["institutionalResearchDetail", { limit: 2 }],
    ["institutionalResearchObjects", { limit: 2 }],
    ["marginTrading", { limit: 2 }],
    ["marginSummary", { limit: 2 }],
    ["northboundFlow", { limit: 2 }],
    ["southboundFlow", { limit: 2 }],
    ["northboundHoldings", { limit: 2 }],
    ["northboundHoldingsDetail", { limit: 2 }],
    ["etfShares", { limit: 2 }],
    ["indexWeights", { limit: 2 }],
    ["indexMembership", { limit: 2 }],
    ["indexList", { limit: 2 }],
    ["etfKlineHistory", { limit: 2 }],
    ["indexKline", { code: "sh000300", limit: 2 }],
    ["minute", { limit: 2 }],
    ["sectorList", { limit: 2 }],
    ["flash", { limit: 2 }],
    ["search", { q: "沪深300", limit: 2 }],
    ["stockList", { limit: 2 }],
    ["industryPe", { limit: 2 }],
    ["financeSheet", { limit: 2 }],
    ["financeRatios", { limit: 2 }],
    ["sectorFundFlow", { period: "即时", limit: 2 }],
    ["etfSize", { date: "20261222", limit: 2 }],
    ["etfProfile", { code: "sh510300" }],
    ["etfHoldingsSummary", { code: "sh510300" }],
    ["etfHoldingsDetail", { code: "sh510300", limit: 2 }],
    ["etfNavHistory", { code: "sh510300", limit: 2 }],
    ["etfPcf", { limit: 2 }],
    ["financeIndicator", { limit: 2 }],
    ["etfThsSpot", { limit: 2 }],
    ["financeKeyIndicator", { limit: 2 }],
    ["newIpo", { limit: 2 }],
    ["southboundStockStats", { limit: 2 }],
    ["marketActivity", {}],
    ["highLowStats", { limit: 2 }],
    ["marketValuation", { limit: 2 }],
    ["marketPb", { limit: 2 }],
    ["indexPe", { limit: 2 }],
    ["indexPb", { limit: 2 }],
    ["marketDividendYield", { limit: 2 }],
    ["institutionRatings", { limit: 2 }],
    ["institutionRatingSummary", { limit: 2 }],
    ["profitForecast", { limit: 2 }],
    ["profitForecastNet", { limit: 2 }],
    ["esgRating", { limit: 2 }],
    ["fundHoldings", { limit: 2 }],
    ["fundHoldingsDetail", { limit: 2 }],
    ["buffettIndex", { limit: 2 }],
    ["equityBondSpread", { limit: 2 }],
    ["bigOrder", { code: "sh600519" }],
    ["bigOrderFlow", { code: "sh600519", limit: 2 }],
    ["bigOrderQueue", { code: "sh600519", limit: 2 }],
    ["bigOrderHistory", { code: "sh600519", limit: 2 }],
    ["bigOrderSplit", { code: "sh600519" }],
    ["bigOrderRank", { limit: 2 }],
    ["bigOrderFlowFull", { code: "sh600519", limit: 2 }],
    ["marketMood", { limit: 9 }],
    ["newHigh", { date: "2026-12-23", limit: 2 }],
    ["limitReason", { code: "sh600519", limit: 2 }],
    ["tailChase", { limit: 2 }],
    ["dabanDaily", { date: "2026-12-23" }],
    ["dabanLadder", { date: "2026-12-23", limit: 2 }],
    ["lhbDetail", { code: "sh600519", date: "2026-12-23" }],
    ["lhbList", { date: "2026-12-23", limit: 2 }],
    ["youziSeats", { date: "2026-12-23", limit: 2 }],
    ["northboundSector", { report_date: "2026-09-30", limit: 2 }],
    ["usKline", { symbol: "AAPL", count: 2 }],
    ["futuresKline", { code: "nf_RB0" }],
    ["futuresSpot", { codes: "hf_CL,hf_GC" }],
    ["fxSpot", {}],
    ["usSpot", { codes: "usAAPL,usNVDA" }],
  ];
  assert.deepEqual(new Set(svc.capabilities()), new Set(cases.map((c) => c[0])));
  for (const [cap, params] of cases) {
    const res = await svc.get(cap, params);
    assert.equal(res.ok, true, `${cap} should succeed`);
    assert.equal(res.meta.data_status, "sample", `${cap} data_status`);
    assert.ok(Array.isArray(res.data.rows) && res.data.rows.length > 0, `${cap} rows`);
    assert.ok(Object.keys(res.data.rows[0]).length > 0, `${cap} row should have fields`);
  }
});
