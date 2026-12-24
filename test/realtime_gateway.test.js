"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { RealtimeGateway, loadRealtimePolicy, normalizePolicy } = require("../src/realtime_gateway.js");
const { SourceRouter } = require("../src/source_router.js");
const { DataProvider, ProviderError } = require("../src/provider.js");
const { DataAccessError } = require("../src/data_access.js");

const ROOT = path.resolve(__dirname, "..");

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function policy(overrides) {
  return Object.assign({
    version: 1,
    cache: { default_ttl_ms: 1000, default_stale_ms: 5000, max_entries: 64 },
    upstream: { max_concurrency: 2, queue_limit: 8, queue_timeout_ms: 500 },
    capabilities: {
      aShareSpot: { ttl_ms: 1000, stale_ms: 5000, params: { code: "sh600519", limit: 50 } },
    },
  }, overrides || {});
}

function okResult(params, source) {
  return {
    ok: true, source: source || "akshare",
    data: { rows: [{ code: params.code || "sh600519", price: 1.23 }], count: 1 },
    error: null,
    meta: {
      cached: false, data_status: "open-licensed", authorization: "open-licensed",
      disclaimer: "test disclaimer", fallback_used: false, attempts: [{ source: source || "akshare", ok: true }],
    },
  };
}

class FakeRouter {
  constructor(handler, policyObj) {
    this.handler = handler;
    this.policy = policyObj || { order: {} };
    this.services = [];
    this.calls = [];
    this.active = 0;
    this.maxActive = 0;
  }
  async fetchWithFailover(capability, params, options) {
    this.active += 1;
    this.maxActive = Math.max(this.maxActive, this.active);
    this.calls.push({ capability, params: { ...params }, options: options || {} });
    try {
      return await this.handler(capability, params, options, this.calls.length);
    } finally {
      this.active -= 1;
    }
  }
}

test("realtime: default policy config is valid and lists realtime capabilities", () => {
  const p = loadRealtimePolicy(ROOT);
  assert.ok(p.capabilities.aShareSpot);
  assert.ok(p.capabilities.sector);
  assert.ok(p.capabilities.etfSpot);
  assert.ok(p.capabilities.aShareSpot.ttl_ms > 0 && p.capabilities.aShareSpot.ttl_ms <= 60000);
  assert.ok(p.upstream.max_concurrency >= 1);
  assert.ok(p.upstream.queue_limit >= 0);
  assert.throws(() => normalizePolicy({ capabilities: { notACapability: {} } }), /未知能力/);
  assert.throws(() => normalizePolicy({ capabilities: {} }), /非空对象/);
  assert.throws(() => normalizePolicy({ capabilities: { aShareSpot: { ttl_ms: -1 } } }), /ttl_ms/);
});

test("realtime: TTL cache hit, in-flight coalescing (singleflight), and distinct-params isolation", async () => {
  let now = 1_000_000;
  let upstreamCalls = 0;
  const router = new FakeRouter(async (cap, params) => {
    upstreamCalls += 1;
    await sleep(25);
    return okResult(params);
  }, { order: { aShareSpot: ["akshare", "easyquotation"] } });
  const gw = new RealtimeGateway({ router, now: () => now, realtimePolicy: policy() });

  // 12 concurrent identical requests -> exactly 1 upstream call.
  const results = await Promise.all(Array.from({ length: 12 }, () => gw.fetch("aShareSpot", { code: "sh600519", limit: "50" })));
  assert.equal(router.calls.length, 1);
  assert.equal(upstreamCalls, 1);
  assert.ok(results.every((r) => r.ok === true && r.mode === "realtime" && r.source === "akshare"));
  assert.equal(results.filter((r) => r.meta.cache === "miss").length, 1);
  assert.equal(results.filter((r) => r.meta.cache === "coalesced").length, 11);
  assert.ok(results.every((r) => r.meta.authorization === "open-licensed" && r.meta.data_status === "open-licensed"));
  assert.ok(results.every((r) => r.meta.fetched_at && r.meta.expires_at && r.meta.ttl_ms === 1000 && r.meta.stale_ms === 5000));
  assert.ok(results.every((r) => r.meta.disclaimer));
  // Policy default params merged and limit normalized to integer.
  assert.deepEqual(router.calls[0].params, { code: "sh600519", limit: 50 });
  assert.deepEqual(router.calls[0].options.sources, ["akshare", "easyquotation"]);

  // Within TTL -> cache hit, no upstream call.
  now += 999;
  const hit = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(hit.meta.cached, true);
  assert.equal(hit.meta.cache, "hit");
  assert.equal(hit.meta.expires_in_ms, 1);
  assert.equal(router.calls.length, 1);

  // TTL expired -> new upstream call.
  now += 2;
  const miss = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(miss.meta.cache, "miss");
  assert.equal(router.calls.length, 2);

  // Different params do not share cache/inflight entry.
  const other = await gw.fetch("aShareSpot", { code: "sz000001", limit: 50 });
  assert.equal(other.meta.cache, "miss");
  assert.equal(other.params.code, "sz000001");
  assert.equal(router.calls.length, 3);

  const stats = gw.statsSnapshot();
  assert.equal(stats.requests, 15);
  assert.equal(stats.misses, 3);
  assert.equal(stats.coalesced, 11);
  assert.equal(stats.hits, 1);
  assert.equal(stats.cache_entries, 2);
  assert.equal(stats.inflight, 0);
  assert.equal(stats.active_upstream, 0);
});

test("realtime: bounded upstream concurrency + bounded queue (REALTIME_BUSY on full queue and on queue timeout)", async () => {
  let releaseFirst;
  const firstPending = new Promise((resolve) => { releaseFirst = resolve; });
  const router = new FakeRouter(async (cap, params) => {
    if (params.code === "sh600519") await firstPending;
    else await sleep(10);
    return okResult(params);
  }, { order: {} });
  const gw = new RealtimeGateway({
    router, realtimePolicy: policy({
      upstream: { max_concurrency: 1, queue_limit: 1, queue_timeout_ms: 500 },
    }),
  });
  const p1 = gw.fetch("aShareSpot", { code: "sh600519" });
  await sleep(5);
  const p2 = gw.fetch("aShareSpot", { code: "sz000001" }); // queued
  await sleep(5);
  const p3 = gw.fetch("aShareSpot", { code: "sz000002" });   // queue full -> busy
  await assert.rejects(p3, (err) => err instanceof DataAccessError && err.code === "REALTIME_BUSY" && err.status === 503);
  releaseFirst();
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(router.maxActive, 1, "upstream concurrency never exceeds max_concurrency");
  assert.equal(router.calls.length, 2);
  const st = gw.statsSnapshot();
  assert.equal(st.rejected_busy, 1);
  assert.equal(st.active_upstream, 0);
  assert.equal(st.queued, 0);

  // Queue timeout while the only slot is busy.
  let releaseSlow;
  const slow = new Promise((resolve) => { releaseSlow = resolve; });
  const router2 = new FakeRouter(async (cap, params) => {
    if (params.code === "sh600519") await slow;
    return okResult(params);
  }, { order: {} });
  const gw2 = new RealtimeGateway({
    router: router2, realtimePolicy: policy({ upstream: { max_concurrency: 1, queue_limit: 4, queue_timeout_ms: 30 } }),
  });
  const slowP = gw2.fetch("aShareSpot", { code: "sh600519" });
  await sleep(5);
  const queuedP = gw2.fetch("aShareSpot", { code: "sz000001" });
  await assert.rejects(queuedP, (err) => err instanceof DataAccessError && err.code === "REALTIME_BUSY" && err.status === 503 && err.details && err.details.queue_timeout_ms === 30);
  releaseSlow();
  const slowR = await slowP;
  assert.equal(slowR.ok, true);
  assert.equal(router2.calls.length, 1, "timed-out waiter did not reach upstream");
  assert.equal(gw2.statsSnapshot().queued, 0);
});

test("realtime: stale-if-error serves last good snapshot only within stale_ms, then fails explicitly; recovers afterwards", async () => {
  let now = 5_000_000;
  let mode = "ok";
  let calls = 0;
  const router = new FakeRouter(async (cap, params) => {
    calls += 1;
    if (mode === "ok") return okResult(params);
    if (mode === "throw") throw new Error("socket hang up");
    return {
      ok: false, capability: cap, params, source: null, data: null,
      error: { code: "AKSHARE_RATE_LIMITED", message: "upstream rate limited" },
      meta: { fallback_used: true, attempts: [{ source: "akshare", ok: false, error_code: "AKSHARE_RATE_LIMITED" }, { source: "easyquotation", ok: false, error_code: "EASYQUOTATION_TIMEOUT" }] },
    };
  }, { order: {} });
  const gw = new RealtimeGateway({
    router, now: () => now,
    realtimePolicy: policy({ capabilities: { aShareSpot: { ttl_ms: 100, stale_ms: 300, params: { code: "sh600519" } } } }),
  });

  const first = await gw.fetch("aShareSpot", { code: "sh600519" });
  assert.equal(first.ok, true);
  assert.equal(first.meta.cache, "miss");
  assert.equal(first.data.rows[0].price, 1.23);

  // TTL expired, still inside stale window, upstream reports failure -> stale snapshot served.
  now += 150;
  mode = "fail";
  const stale = await gw.fetch("aShareSpot", { code: "sh600519" });
  assert.equal(stale.ok, true);
  assert.equal(stale.meta.cache, "stale");
  assert.equal(stale.meta.stale, true);
  assert.equal(stale.meta.cached, true);
  assert.equal(stale.meta.age_ms, 150);
  assert.equal(stale.meta.upstream_error.code, "REALTIME_UPSTREAM_FAILED");
  assert.equal(stale.meta.upstream_error.details.upstream_error.code, "AKSHARE_RATE_LIMITED");
  assert.equal(stale.meta.upstream_error.details.attempts.length, 2);
  assert.equal(stale.data.rows[0].price, 1.23);
  assert.equal(calls, 2);

  // Beyond stale window -> explicit 502 error, not a fake success.
  now += 151; // total age 301 > stale_ms 300
  await assert.rejects(gw.fetch("aShareSpot", { code: "sh600519" }),
    (err) => err instanceof DataAccessError && err.code === "REALTIME_UPSTREAM_FAILED" && err.status === 502);

  // Thrown upstream error inside fresh window after successful refresh -> stale fallback again; but first recover.
  mode = "ok";
  const recovered = await gw.fetch("aShareSpot", { code: "sh600519" });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.meta.cache, "miss");
  assert.equal(recovered.meta.stale, undefined);
  now += 120;
  mode = "throw";
  const stale2 = await gw.fetch("aShareSpot", { code: "sh600519" });
  assert.equal(stale2.meta.cache, "stale");
  assert.equal(stale2.meta.upstream_error.code, "REALTIME_UPSTREAM_FAILED");
  assert.equal(gw.statsSnapshot().stale_hits, 2);
  assert.equal(gw.statsSnapshot().active_upstream, 0);
});

test("realtime: rejects unknown capability (404), non-realtime capability (400) and invalid params (400)", async () => {
  const router = new FakeRouter(async (cap, params) => okResult(params), { order: {} });
  const gw = new RealtimeGateway({ router, realtimePolicy: policy() });
  await assert.rejects(gw.fetch("notARealCapability", {}), (err) => err instanceof DataAccessError && err.code === "CAPABILITY_NOT_FOUND" && err.status === 404);
  await assert.rejects(gw.fetch("finance", {}), (err) => err instanceof DataAccessError && err.code === "REALTIME_NOT_SUPPORTED" && err.status === 400 && Array.isArray(err.details.realtime_capabilities));
  await assert.rejects(gw.fetch("aShareSpot", { limit: "abc" }), (err) => err instanceof DataAccessError && err.code === "INVALID_PARAM" && err.status === 400);
  await assert.rejects(gw.fetch("aShareSpot", { code: ["sh600519"] }), (err) => err instanceof DataAccessError && err.code === "INVALID_PARAM");
  assert.equal(router.calls.length, 0, "invalid requests never reach upstream");
});

test("realtime: uses only open-licensed providers and fails over in order (never synthetic sample)", async () => {
  class FakeProvider extends DataProvider {
    constructor(name, authorization, ref, handler) {
      super({ name, authorization, authorizationRef: ref });
      this.handler = handler;
      this.calls = 0;
    }
    capabilities() { return ["aShareSpot"]; }
    async fetch(capability, params) {
      this.calls += 1;
      return this.handler(capability, params);
    }
  }
  const synthetic = new FakeProvider("synthetic", "synthetic", "", async () => {
    throw new Error("synthetic must never be used by realtime");
  });
  const primary = new FakeProvider("akshare", "open-licensed", "licenses/akshare/LICENSE.md", async () => {
    throw new ProviderError("AKSHARE_RATE_LIMITED", "primary rate limited");
  });
  const backup = new FakeProvider("easyquotation", "open-licensed", "licenses/easyquotation/LICENSE.md", async (cap, params) => ({
    source: "easyquotation",
    data: { rows: [{ code: params.code || "sh600519", price: 9.99 }], count: 1 },
    meta: { data_status: "open-licensed", disclaimer: "backup disclaimer" },
  }));
  const router = new SourceRouter({
    providers: [synthetic, primary, backup],
    policy: { order: { aShareSpot: ["akshare", "easyquotation"] } },
  });
  const gw = new RealtimeGateway({
    router, realtimePolicy: policy({ capabilities: { aShareSpot: { ttl_ms: 500, stale_ms: 1000, params: { code: "sh600519", limit: 50 } } } }),
  });
  const res = await gw.fetch("aShareSpot", {});
  assert.equal(res.ok, true);
  assert.equal(res.source, "easyquotation");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.meta.attempts.length, 2);
  assert.equal(res.meta.attempts[0].source, "akshare");
  assert.equal(res.meta.attempts[0].ok, false);
  assert.equal(res.meta.attempts[0].error_code, "AKSHARE_RATE_LIMITED");
  assert.equal(res.meta.attempts[1].source, "easyquotation");
  assert.equal(res.meta.attempts[1].ok, true);
  assert.equal(res.meta.authorization, "open-licensed");
  assert.equal(res.data.rows[0].price, 9.99);
  assert.equal(synthetic.calls, 0, "synthetic provider never called for realtime");
  assert.equal(primary.calls, 1);
  assert.equal(backup.calls, 1);
  await gw.fetch("aShareSpot", { code: "sz000001" });
  const reordered = await gw.fetch("aShareSpot", { code: "sz000002" });
  assert.equal(reordered.meta.health_reordered, true);
  assert.equal(primary.calls, 2);
  assert.equal(gw.coverage().aShareSpot[0].demoted, true);
  assert.equal(gw.coverage().aShareSpot[0].last_attempt.error_code, "AKSHARE_RATE_LIMITED");
  assert.equal(gw.coverage().aShareSpot[1].last_attempt.ok, true);
});

test("realtime shared cache: cross-worker fresh hit, one leader refresh under lock, shared stale fallback", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-rt-shared-"));
  try {
    let now = 9_000_000;
    const policyObj = policy({
      cache: { default_ttl_ms: 2000, default_stale_ms: 5000, max_entries: 16, shared_wait_ms: 5000 },
      capabilities: { aShareSpot: { ttl_ms: 2000, stale_ms: 5000, params: { code: "sh600519", limit: 50 } } },
    });
    let callsA = 0, callsB = 0, callsC = 0;
    const mkRouter = (which) => new FakeRouter(async (cap, params) => {
      if (which === "A") callsA++; else callsB++;
      await sleep(30);
      return okResult(params);
    }, { order: {} });
    const gwA = new RealtimeGateway({ router: mkRouter("A"), now: () => now, realtimePolicy: policyObj, sharedCacheDir: dir });
    const gwB = new RealtimeGateway({ router: mkRouter("B"), now: () => now, realtimePolicy: policyObj, sharedCacheDir: dir });

    // Two independent gateways (like two workers) request the same key concurrently -> one upstream call total.
    const [rA, rB] = await Promise.all([
      gwA.fetch("aShareSpot", { code: "sh600519" }),
      gwB.fetch("aShareSpot", { code: "sh600519" }),
    ]);
    assert.equal(rA.ok, true);
    assert.equal(rB.ok, true);
    assert.equal(callsA + callsB, 1, "exactly one upstream call across two gateways");
    assert.equal(rA.meta.cache, "miss");
    assert.equal(rB.meta.cache, "hit");
    assert.equal(rB.meta.shared, true);
    assert.equal(rB.meta.shared_waited, true);
    assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".lock")).length, 0, "no leftover lock dirs");
    assert.ok(gwA.statsSnapshot().shared_writes >= 1);

    // A third gateway with empty memory is served from the shared disk snapshot without touching upstream.
    const gwC = new RealtimeGateway({
      router: new FakeRouter(async (cap, params) => { callsC++; return okResult(params); }, { order: {} }),
      now: () => now, realtimePolicy: policyObj, sharedCacheDir: dir,
    });
    const hitC = await gwC.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(hitC.meta.cache, "hit");
    assert.equal(hitC.meta.shared, true);
    assert.equal(callsC, 0, "shared cache hit avoids upstream");
    assert.equal(gwC.statsSnapshot().shared_hits, 1);

    // After TTL expiry: gwC refreshes once; gwA's expired memory entry is then refreshed from shared disk (hit).
    now += 2500;
    const before = callsA + callsB + callsC;
    const refreshed = await gwC.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(refreshed.meta.cache, "miss");
    assert.equal(callsA + callsB + callsC, before + 1, "exactly one refresh after TTL expiry");
    const hitA = await gwA.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(hitA.meta.cache, "hit");
    assert.equal(hitA.meta.shared, true, "gwA's expired memory entry was refreshed from shared disk cache");
    assert.equal(hitA.meta.age_ms, 0);

    // Shared stale fallback: a gateway with empty memory whose upstream fails serves the stale snapshot from disk within stale_ms.
    now += 2500;
    let callsD = 0;
    const failingRouter = new FakeRouter(async () => {
      callsD++;
      return { ok: false, error: { code: "UPSTREAM_DOWN", message: "upstream down" }, source: null, data: null, meta: { attempts: [] } };
    }, { order: {} });
    const gwD = new RealtimeGateway({ router: failingRouter, now: () => now, realtimePolicy: policyObj, sharedCacheDir: dir });
    const stale = await gwD.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(stale.ok, true);
    assert.equal(stale.meta.cache, "stale");
    assert.equal(stale.meta.stale, true);
    assert.equal(stale.meta.upstream_error.code, "REALTIME_UPSTREAM_FAILED");
    assert.equal(callsD, 1);
    assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith(".lock")).length, 0, "lock released after failed refresh");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("realtime persistent fields: company profile fixed fields survive a new gateway", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-profile-fixed-"));
  try {
    let calls = 0;
    const policyObj = policy({
      cache: { default_ttl_ms: 1000, default_stale_ms: 5000, max_entries: 16, shared_wait_ms: 1000 },
      capabilities: {
        companyProfile: {
          ttl_ms: 1000, stale_ms: 5000, params: { code: "sh600519" },
          persistent_fields: ["code", "founded_date", "listed_date"],
          persistent_ttl_ms: 86400000,
        },
      },
    });
    const router = new FakeRouter(async () => {
      calls += 1;
      return {
        ok: true, source: "akshare",
        data: { count: 1, rows: [{ code: "sh600519", founded_date: "1999-06-16", listed_date: "2001-08-27", short_name: "贵州茅台" }] },
        meta: { authorization: "open-licensed", data_status: "open-licensed", fallback_used: false },
      };
    }, { order: { companyProfile: ["akshare"] } });
    const first = new RealtimeGateway({ router, now: () => 1000, realtimePolicy: policyObj, sharedCacheDir: dir });
    await first.fetch("companyProfile", {});
    const second = new RealtimeGateway({ router, now: () => 1000, realtimePolicy: policyObj, sharedCacheDir: dir });
    const fixed = await second.fetch("companyProfile", { limit: 5 }, ["code", "listed_date"]);
    assert.equal(calls, 1);
    assert.equal(fixed.meta.fixed_fields, true);
    assert.deepEqual(fixed.data.fields, ["code", "listed_date"]);
    assert.deepEqual(fixed.data.rows, [{ code: "sh600519", listed_date: "2001-08-27" }]);
    assert.equal(fixed.meta.ttl_ms, 86400000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("deployment: selected providers and policy isolate disk snapshots, invalid profiles fail closed", async () => {
  const sharedCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-profile-"));
  try {
    const first = new RealtimeGateway({ sharedCacheDir, sourceIds: "baostock,akshare" });
    const other = new RealtimeGateway({ sharedCacheDir, sourceIds: "akshare" });
    assert.deepEqual(first.coverage().quote.map(s => s.source), ["baostock", "akshare"]);
    assert.deepEqual(other.coverage().quote.map(s => s.source), ["akshare"]);
    first.router.fetchWithFailover = async () => okResult({}, "baostock");
    other.router.fetchWithFailover = async () => okResult({}, "akshare");
    await first.fetch("quote");
    assert.equal((await other.fetch("quote")).source, "akshare");
    const offline = new RealtimeGateway({ sharedCacheDir, includeExternal: false });
    await assert.rejects(offline.fetch("quote"), { code: "REALTIME_SOURCE_UNAVAILABLE" });
    const restricted = new RealtimeGateway({ sourceIds: "baostock" });
    await assert.rejects(restricted.fetch("news"), { code: "REALTIME_SOURCE_UNAVAILABLE" });
    for (const sourceIds of ["", "synthetic", "akshare,akshare", "tushare", "unknown"]) {
      assert.throws(() => new RealtimeGateway({ sourceIds }));
    }
  } finally { fs.rmSync(sharedCacheDir, { recursive: true, force: true }); }
});

test("realtime: hot entries survive LRU eviction and 500 cold requests share one load", async () => {
  const router = new FakeRouter(async (_, params) => okResult(params));
  const gw = new RealtimeGateway({ router, realtimePolicy: policy({ cache: { max_entries: 2 } }) });
  const get = code => gw.fetch("aShareSpot", { code });
  await Promise.all(Array.from({ length: 500 }, () => get("sh600519")));
  assert.equal(router.calls.length, 1);
  assert.equal(gw.statsSnapshot().coalesced, 499);
  await get("sz000001");
  await get("sh600519");
  await get("sz000002");
  assert.equal((await get("sh600519")).meta.cache, "hit");
  assert.equal((await get("sz000001")).meta.cache, "miss");
});

test("default deployment: all multi-source routes are exposed with licensed candidates", () => {
  const routes = new RealtimeGateway({ root: ROOT }).coverage();
  const { order } = require("../config/source_policy.json");
  for (const [name, sources] of Object.entries(order)) {
    if (sources.length > 1) assert.deepEqual(routes[name]?.map(r => r.source), sources, name);
  }
  for (const candidates of Object.values(routes)) {
    assert.ok(candidates.length > 0);
    assert.ok(candidates.every(c => c.source !== "synthetic" && c.last_attempt === null));
  }
});

test("kline preference reorders only existing routes without mutating defaults", async () => {
  const order = ["akshare", "akshare_sina"];
  const router = new FakeRouter(async (cap, params, opts) => okResult(params, opts.sources[0]), {order:{kline:order}});
  const gw = new RealtimeGateway({router, realtimePolicy:policy({capabilities:{kline:{ttl_ms:1000,stale_ms:5000}}})});
  for (const prefer of ["akshare_sina", "excluded", null]) {
    await gw.fetch("kline", {code:"sh600519", ...(prefer ? {prefer} : {})});
  }
  assert.deepEqual(router.calls.map(c=>c.options.sources), [["akshare_sina","akshare"],order,order]);
  assert.deepEqual(order, ["akshare","akshare_sina"]);
});
