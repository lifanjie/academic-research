"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const { RealtimeGateway, loadRealtimePolicy } = require("../src/realtime_gateway.js");

const ROOT = path.resolve(__dirname, "..");

class FakeRouter {
  constructor(handler) {
    this.handler = handler;
    this.policy = { order: {} };
    this.services = [];
    this.calls = [];
  }
  async fetchWithFailover(capability, params, options) {
    this.calls.push({ capability, params: { ...params } });
    return this.handler(capability, params, this.calls.length);
  }
}

function okResult(params, padBytes, counter) {
  return {
    ok: true, source: "akshare",
    data: { rows: [{ code: params.code, price: 1.23 + counter, pad: "x".repeat(padBytes) }], count: 1 },
    error: null,
    meta: { cached: false, data_status: "open-licensed", authorization: "open-licensed", disclaimer: "test", fallback_used: false, attempts: [] },
  };
}

function policy(maxBytes, maxEntries) {
  return {
    version: 1,
    cache: { default_ttl_ms: 60000, default_stale_ms: 60000, max_entries: maxEntries || 64, max_bytes: maxBytes },
    upstream: { max_concurrency: 4, queue_limit: 8, queue_timeout_ms: 500 },
    capabilities: { aShareSpot: { ttl_ms: 60000, stale_ms: 60000 } },
  };
}

test("realtime cache byte budget: policy default + insertion enforced under max_bytes", async () => {
  const p = loadRealtimePolicy(ROOT);
  assert.ok(Number.isInteger(p.cache.max_bytes) && p.cache.max_bytes > 0, "policy exposes cache.max_bytes");
  assert.ok(p.cache.max_bytes <= 512 * 1024 * 1024);

  const router = new FakeRouter((cap, params, n) => okResult(params, 1500, n));
  const gw = new RealtimeGateway({ router, realtimePolicy: policy(6000, 64) }); // each response ~2.1KB -> at most 2 fit
  try {
    for (let i = 0; i < 5; i++) await gw.fetch("aShareSpot", { code: `sh60000${i}` });
    const snap = gw.statsSnapshot();
    assert.equal(snap.max_cache_bytes, 6000);
    assert.ok(snap.cache_bytes <= 6000, `cache_bytes ${snap.cache_bytes} <= 6000`);
    assert.equal(snap.cache_entries, 2, "only two ~2.1KB entries fit in 6000 bytes");
    assert.ok(snap.cache_evictions >= 3);
    assert.equal(snap.cache.max_bytes, 6000);

    // newest entry is still a hit; oldest was evicted -> upstream called again
    const callsBefore = router.calls.length;
    await gw.fetch("aShareSpot", { code: "sh600004" });
    assert.equal(router.calls.length, callsBefore, "newest entry served from memory cache");
    await gw.fetch("aShareSpot", { code: "sh600000" });
    assert.equal(router.calls.length, callsBefore + 1, "oldest entry was evicted by byte budget");
    assert.ok(gw.statsSnapshot().cache_bytes <= 6000);
  } finally { gw.close(); }
});

test("realtime cache byte budget: a single response larger than the budget is not retained", async () => {
  const router = new FakeRouter((cap, params, n) => okResult(params, 6000, n)); // > 4200 budget
  const gw = new RealtimeGateway({ router, realtimePolicy: policy(3000, 64) });
  try {
    const r1 = await gw.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(r1.ok, true);
    assert.equal(router.calls.length, 1);
    const snap = gw.statsSnapshot();
    assert.equal(snap.cache_entries, 0);
    assert.equal(snap.cache_bytes, 0);
    assert.ok(snap.cache_evictions >= 1);
    // second call must go upstream again because the oversized entry was not cached
    await gw.fetch("aShareSpot", { code: "sh600519" });
    assert.equal(router.calls.length, 2);
  } finally { gw.close(); }
});

test("realtime cache byte budget: max_entries still applies independently and max_bytes=0 disables byte cap", async () => {
  const router = new FakeRouter((cap, params, n) => okResult(params, 10, n));
  const gw = new RealtimeGateway({ router, realtimePolicy: policy(0, 2) });
  try {
    for (let i = 0; i < 4; i++) await gw.fetch("aShareSpot", { code: `sz00000${i}` });
    const snap = gw.statsSnapshot();
    assert.equal(snap.max_cache_bytes, 0);
    assert.equal(snap.cache_entries, 2, "entry-count LRU still enforced when max_bytes=0");
    assert.ok(snap.cache_bytes > 0);
  } finally { gw.close(); }
});
