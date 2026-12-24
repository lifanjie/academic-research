"use strict";

/**
 * 源健康度记忆与降权（source health memory）的行为测试。
 *
 * 设计要点（任何改动都必须保持）：
 * 1. 只降权、不剔除：被降权的源仍会被尝试（前面的源全失败时）。
 * 2. 首次调用不受影响：没有历史失败时，候选顺序与策略配置完全一致。
 * 3. 成功即清零：一次成功说明源已恢复，不该继续背着历史失败。
 * 4. 显式传 sources 时不重排：尊重调用方明确指定的顺序。
 * 5. 请求本身错误（INVALID_PARAM）、源未加载、源未声明能力都不算「源不健康」。
 * 6. 冷却窗口可注入时钟；反复失败时指数退避并封顶。
 * 7. 失败记忆只在进程内，不落盘——避免一次网络抖动被永久记成坏源。
 *
 * 注意：test/source_health.test.js 测的是 healthcheck 巡检命令，与本文件无关。
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const { DataProvider, ProviderError } = require("../src/provider");
const { SourceRouter } = require("../src/source_router");

class FakeProvider extends DataProvider {
  constructor(name, handler, capabilities) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/TERMS.md" });
    this._handler = handler;
    this._caps = capabilities || ["quote"];
    this.calls = 0;
  }
  capabilities() { return this._caps.slice(); }
  async fetch(capability, params) {
    this.calls += 1;
    return this._handler(capability, params);
  }
}

const ROWS = [{ code: "sh600519", date: "2026-12-16", close: 1514.02 }];

function ok(name) {
  return new FakeProvider(name, async () => ({
    source: name, data: { rows: ROWS, count: 1 }, meta: { data_status: "open-licensed" },
  }));
}

function failing(name, code) {
  return new FakeProvider(name, async () => {
    throw new ProviderError(code || "HTTP_429", "rate limited");
  });
}

function makeClock(start) {
  const state = { t: start || 1_000_000 };
  return { now: () => state.t, advance: (ms) => { state.t += ms; } };
}

test("首次调用不受健康度影响：候选顺序与策略一致", async () => {
  const a = failing("a");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b], policy: { order: { quote: ["a", "b"] } },
  });
  const res = await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res.ok, true);
  assert.equal(res.source, "b");
  assert.equal(res.meta.health_reordered, false, "没有历史失败时不应重排");
  assert.deepEqual(res.meta.attempts.map((x) => x.source), ["a", "b"]);
});

test("连续失败达阈值后降权：后续调用把健康源排到前面", async () => {
  const clock = makeClock();
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: clock.now,
    health: { failure_threshold: 2, cooldown_ms: 60_000 },
  });

  // 前两次：a 连续失败 2 次 → 达到阈值
  await router.fetchWithFailover("quote", { code: "sh600519" });
  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(a.calls, 2);
  const h = router.healthOf("a");
  assert.equal(h.failures, 2);
  assert.equal(h.demoted, true, "连续失败 2 次后应被降权");

  // 第三次：b 应先被尝试，a 排到末尾
  const aCallsBefore = a.calls;
  const res = await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res.ok, true);
  assert.equal(res.source, "b");
  assert.equal(res.meta.health_reordered, true, "应发生健康度重排");
  assert.equal(a.calls, aCallsBefore, "降权后不应先撞已知的坏源");
  assert.equal(res.meta.attempts.length, 1, "健康的 b 一次成功，a 不应被尝试");
});

test("只降权不剔除：前面的源全失败时，被降权的源仍会被尝试", async () => {
  const clock = makeClock();
  const a = failing("a", "HTTP_429");
  const b = failing("b", "HTTP_500");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: clock.now,
    health: { failure_threshold: 1, cooldown_ms: 60_000 },
  });

  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(router.healthOf("a").demoted, true);

  const aBefore = a.calls;
  const bBefore = b.calls;
  const res = await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "ALL_SOURCES_FAILED");
  assert.equal(a.calls, aBefore + 1, "被降权的源仍必须被尝试");
  assert.equal(b.calls, bBefore + 1);
  const demotedAttempt = res.meta.attempts.find((x) => x.source === "a");
  assert.equal(demotedAttempt.demoted, true, "attempts 应记录降权状态");
  assert.ok(demotedAttempt.demoted_reason, "应记录降权原因");
});

test("成功即清零：源恢复并被实际尝试成功后，不再被降权", async () => {
  const clock = makeClock();
  let aHealthy = false;
  let bHealthy = true;
  const a = new FakeProvider("a", async () => {
    if (!aHealthy) throw new ProviderError("HTTP_429", "rate limited");
    return { source: "a", data: { rows: ROWS, count: 1 }, meta: { data_status: "open-licensed" } };
  });
  const b = new FakeProvider("b", async () => {
    if (!bHealthy) throw new ProviderError("HTTP_500", "server error");
    return { source: "b", data: { rows: ROWS, count: 1 }, meta: { data_status: "open-licensed" } };
  });
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: clock.now,
    health: { failure_threshold: 2, cooldown_ms: 60_000 },
  });

  await router.fetchWithFailover("quote", { code: "sh600519" });
  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(router.healthOf("a").demoted, true);

  // 关键语义：a 被降权但未被尝试时，它的失败计数不该被别人的成功清零。
  // 只有 a 自己被实际尝试并成功，才说明它恢复了。
  const res1 = await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res1.source, "b");
  assert.equal(router.healthOf("a").failures, 2, "b 的成功不该清掉 a 的失败计数");

  // 现在 b 也挂了，a 恢复：a 被实际尝试并成功 → 它的失败记忆应清零
  aHealthy = true;
  bHealthy = false;
  const res2 = await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res2.ok, true);
  assert.equal(res2.source, "a", "前面的源全失败时，被降权的源仍会被尝试");
  assert.equal(router.healthOf("a").failures, 0, "a 自己成功后失败计数应清零");
  assert.equal(router.healthOf("a").demoted, false, "a 成功后不应继续降权");
});

test("冷却窗口到期后自动恢复", async () => {
  const clock = makeClock();
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: clock.now,
    health: { failure_threshold: 1, cooldown_ms: 60_000 },
  });

  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(router.healthOf("a").demoted, true);

  clock.advance(61_000);
  assert.equal(router.healthOf("a").demoted, false, "冷却到期后应恢复");
  const aBefore = a.calls;
  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(a.calls, aBefore + 1, "恢复后应重新按原顺序先试 a");
});

test("显式传 sources 时不重排：尊重调用方指定的顺序", async () => {
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: makeClock().now,
    health: { failure_threshold: 1, cooldown_ms: 60_000 },
  });

  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(router.healthOf("a").demoted, true);

  const aBefore = a.calls;
  const res = await router.fetchWithFailover("quote", { code: "sh600519" }, { sources: ["a", "b"] });
  assert.equal(res.ok, true);
  assert.equal(a.calls, aBefore + 1, "显式指定顺序时不应跳过被降权的源");
  assert.equal(res.meta.health_reordered, false);
});

test("请求本身错误与未加载/未声明能力不算源不健康", async () => {
  const miss = new FakeProvider("capMiss", async () => ({ data: { rows: [] } }), ["kline"]);
  const bad = failing("bad", "INVALID_PARAM");
  const router = new SourceRouter({
    providers: [miss, bad],
    policy: { order: { quote: ["ghost", "capMiss", "bad"] } },
    now: makeClock().now,
    health: { failure_threshold: 1, cooldown_ms: 60_000 },
  });

  const res = await router.fetchWithFailover("quote", { code: "bad" });
  assert.equal(res.ok, false);
  assert.equal(router.healthOf("bad").failures, 0, "INVALID_PARAM 是请求错误，不该记为源不健康");
  assert.equal(router.healthOf("bad").demoted, false);
  assert.equal(router.healthOf("capMiss").failures, 0, "未声明能力不算源不健康");
  assert.equal(router.healthOf("ghost").failures, 0, "源未加载不算源不健康");
});

test("反复失败时冷却时间指数退避并封顶", async () => {
  const clock = makeClock();
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: clock.now,
    health: { failure_threshold: 1, cooldown_ms: 10_000, max_cooldown_ms: 40_000 },
  });

  // 每次都推进到冷却期外，让 a 再次失败并再次降权
  const cooldowns = [];
  for (let i = 0; i < 5; i += 1) {
    const before = clock.now();
    await router.fetchWithFailover("quote", { code: "sh600519" });
    const st = router._healthState.get("a");
    if (st && st.demotedUntil > before) cooldowns.push(st.demotedUntil - before);
    clock.advance(60 * 60 * 1000);
  }
  assert.ok(cooldowns.length >= 3, `降权次数不足：${cooldowns.length}`);
  assert.equal(cooldowns[0], 10_000, "首次降权用基础冷却");
  assert.equal(cooldowns[1], 20_000, "第二次翻倍");
  assert.equal(cooldowns[2], 40_000, "第三次翻倍");
  assert.equal(cooldowns[3], 40_000, "应封顶在 max_cooldown_ms");
});

test("health.enabled=false 时完全不做降权", async () => {
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: makeClock().now,
    health: { enabled: false, failure_threshold: 1 },
  });

  await router.fetchWithFailover("quote", { code: "sh600519" });
  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(router.healthOf("a").failures, 0);
  assert.equal(router.healthOf("a").demoted, false);
  const aBefore = a.calls;
  await router.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(a.calls, aBefore + 1, "禁用后应始终按原顺序先试 a");
});

test("healthSnapshot 返回全部源的只读快照", async () => {
  const a = failing("a", "HTTP_429");
  const b = ok("b");
  const router = new SourceRouter({
    providers: [a, b],
    policy: { order: { quote: ["a", "b"] } },
    now: makeClock().now,
    health: { failure_threshold: 1, cooldown_ms: 60_000 },
  });
  await router.fetchWithFailover("quote", { code: "sh600519" });
  const snap = router.healthSnapshot();
  assert.deepEqual(Object.keys(snap).sort(), ["a", "b"]);
  assert.equal(snap.a.demoted, true);
  assert.equal(snap.a.last_error_code, "HTTP_429");
  assert.equal(snap.b.failures, 0);
  assert.equal(snap.b.demoted, false);
});
