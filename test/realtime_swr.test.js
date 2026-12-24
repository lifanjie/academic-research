"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { RealtimeGateway, normalizePolicy } = require("../src/realtime_gateway.js");

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function policy(swr) {
  return {
    version: 1,
    cache: { default_ttl_ms: 1000, default_stale_ms: 5000, max_entries: 64 },
    upstream: { max_concurrency: 2, queue_limit: 8, queue_timeout_ms: 500 },
    capabilities: {
      aShareSpot: Object.assign({ ttl_ms: 1000, stale_ms: 5000, params: { code: "sh600519", limit: 50 } },
        swr === undefined ? {} : { stale_while_revalidate: swr }),
    },
  };
}
function okResult(params, price) {
  return {
    ok: true, source: "akshare",
    data: { rows: [{ code: params.code || "sh600519", price: price }], count: 1 },
    error: null,
    meta: {
      cached: false, data_status: "open-licensed", authorization: "open-licensed",
      disclaimer: "test disclaimer", fallback_used: false, attempts: [{ source: "akshare", ok: true }],
    },
  };
}
class FakeRouter {
  constructor(handler) { this.handler = handler; this.calls = 0; }
  async fetchWithFailover(capability, params, options) { this.calls += 1; return this.handler(capability, params, this.calls); }
}

test("realtime SWR: 策略开关透传（默认 false）", () => {
  assert.equal(normalizePolicy(policy()).capabilities.aShareSpot.stale_while_revalidate, false);
  assert.equal(normalizePolicy(policy(true)).capabilities.aShareSpot.stale_while_revalidate, true);
  assert.equal(normalizePolicy(policy(false)).capabilities.aShareSpot.stale_while_revalidate, false);
});

test("realtime SWR: TTL 过期仍在 stale 窗口 → 立即返回旧快照并只后台刷新一次，刷新完成后下次请求命中新快照", async () => {
  let now = 1_000_000;
  const router = new FakeRouter(async (cap, params, n) => { await sleep(30); return okResult(params, n); });
  const gw = new RealtimeGateway({ router, now: () => now, realtimePolicy: policy(true) });

  const first = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(first.meta.cache, "miss");
  assert.equal(first.data.rows[0].price, 1);
  assert.equal(router.calls, 1);

  now += 1500; // 超过 ttl 1000，仍在 stale 5000 内
  const t0 = Date.now();
  const results = await Promise.all(Array.from({ length: 5 }, () => gw.fetch("aShareSpot", { code: "sh600519", limit: 50 })));
  const elapsed = Date.now() - t0;
  assert.ok(results.every((r) => r.ok === true && r.meta.cache === "stale" && r.meta.stale === true && r.meta.cached === true &&
    r.meta.stale_while_revalidate === true && r.meta.refreshing === true && r.data.rows[0].price === 1));
  assert.ok(results.every((r) => typeof r.meta.age_ms === "number" && r.meta.age_ms >= 1500));
  assert.ok(elapsed < 25, "stale 响应应立即返回，不等 30ms 的后台刷新（实际 " + elapsed + "ms）");
  assert.equal(router.calls, 2, "5 个并发请求只触发 1 次后台刷新（+1）");
  assert.equal(gw.statsSnapshot().swr_served, 5);

  await sleep(70); // 等后台刷新完成
  const after = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(after.meta.cache, "hit");
  assert.equal(after.meta.stale, undefined);
  assert.equal(after.data.rows[0].price, 2, "后台刷新已把新快照写入缓存");
  assert.equal(router.calls, 2, "新快照在 TTL 内 → 不再回源");
});

test("realtime SWR: 未开启该开关的能力 TTL 过期后仍按原逻辑阻塞等待新快照（行为不变）", async () => {
  let now = 1_000_000;
  const router = new FakeRouter(async (cap, params, n) => { await sleep(30); return okResult(params, n); });
  const gw = new RealtimeGateway({ router, now: () => now, realtimePolicy: policy(false) });
  const first = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(first.meta.cache, "miss");
  now += 1500;
  const miss = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(miss.meta.cache, "miss");
  assert.equal(miss.meta.stale, undefined);
  assert.equal(miss.data.rows[0].price, 2);
  assert.equal(router.calls, 2);
});

test("realtime SWR: 后台刷新失败时仍返回旧快照（不抛错），下一次请求会再次尝试后台刷新", async () => {
  let now = 1_000_000;
  let fail = false;
  const router = new FakeRouter(async (cap, params, n) => {
    if (fail) throw new Error("upstream down");
    await sleep(10);
    return okResult(params, n);
  });
  const gw = new RealtimeGateway({ router, now: () => now, realtimePolicy: policy(true), sharedCacheDir: undefined });
  const first = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(first.data.rows[0].price, 1);
  fail = true;
  now += 1500;
  const stale1 = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(stale1.meta.cache, "stale");
  assert.equal(stale1.data.rows[0].price, 1);
  await sleep(40);
  const callsAfterFail = router.calls;
  assert.ok(callsAfterFail >= 2, "后台刷新已尝试（失败被吞掉）");
  const stale2 = await gw.fetch("aShareSpot", { code: "sh600519", limit: 50 });
  assert.equal(stale2.meta.cache, "stale");
  assert.equal(stale2.data.rows[0].price, 1);
  await sleep(40);
  assert.ok(router.calls > callsAfterFail, "下一次请求再次触发后台刷新尝试");
  assert.equal(stale2.meta.stale_while_revalidate, true);
});
