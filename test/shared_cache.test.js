"use strict";

/**
 * 共享缓存域（cross-source shared cache）的行为边界测试。
 *
 * 设计要点（任何改动都必须保持）：
 * 1. 自有键优先：健康的主源永远用自己的缓存/自己的回源，绝不命中备用源的结果
 *    —— 否则容灾优先级被颠倒（主源明明可用，却返回了备用源的数据）。
 * 2. 共享兜底只在「全部候选源都失败」后触发，且必须如实标注真实写入源。
 * 3. 授权隔离：synthetic 与 open-licensed 绝不互相命中。
 * 4. crossCheck / 多源聚合强制按源隔离，否则一致性校验退化为自我比较。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { DataProvider, ProviderError } = require("../src/provider.js");
const { ProviderService } = require("../src/service.js");
const { SourceRouter } = require("../src/source_router.js");
const { sharedNamespace } = require("../src/cache.js");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "academic-shared-cache-test-"));
}

class FakeProvider extends DataProvider {
  constructor(name, capabilities, handler, authorization) {
    super({
      name,
      authorization: authorization || "open-licensed",
      authorizationRef: authorization === "synthetic" ? undefined : "licenses/test/TERMS.md",
    });
    this._caps = capabilities;
    this._handler = handler;
    this.calls = 0;
  }
  capabilities() { return this._caps.slice(); }
  async fetch(capability, params) {
    this.calls += 1;
    return this._handler(capability, params, this);
  }
}

function rows(close) {
  return [{ code: "sh600519", date: "2026-12-16", open: 1, high: 2, low: 0.5, close, volume: 10, amount: 20, turnover: 0.1 }];
}

function okResult(source, close) {
  return { source, data: { rows: rows(close), count: 1 }, meta: { data_status: "open-licensed" } };
}

test("自有键优先：健康主源不会命中备用源写入的共享缓存", async () => {
  const dir = tmpDir();
  try {
    // 备用源先成功一次，把结果写进共享域
    const backup = new FakeProvider("backup", ["quote"], async () => okResult("backup", 999));
    const backupSvc = new ProviderService({ provider: backup, cacheDir: dir });
    await backupSvc.get("quote", { code: "sh600519" }, { cacheScope: "shared" });
    assert.equal(backup.calls, 1);

    // 主源健康：必须回源拿自己的数据，而不是命中 backup 的共享条目
    const primary = new FakeProvider("primary", ["quote"], async () => okResult("primary", 111));
    const primarySvc = new ProviderService({ provider: primary, cacheDir: dir });
    const res = await primarySvc.get("quote", { code: "sh600519" }, { cacheScope: "shared" });
    assert.equal(res.ok, true);
    assert.equal(primary.calls, 1, "健康主源必须真实回源");
    assert.equal(res.data.rows[0].close, 111, "必须返回主源自己的数据");
    assert.equal(res.source, "primary");
    assert.equal(res.meta.cache, "miss");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("共享兜底：全部源失败后返回共享缓存，并如实标注真实写入源", async () => {
  const dir = tmpDir();
  try {
    // 先让一个「历史源」成功一次，把结果写进共享域。
    // 注意写入者必须与下面两个失败源不同名——否则失败源会命中自己的自有缓存，
    // 根本不会失败，也就测不到兜底路径。
    const writer = new FakeProvider("writer", ["quote"], async () => okResult("writer", 999));
    const writerSvc = new ProviderService({ provider: writer, cacheDir: dir });
    await writerSvc.get("quote", { code: "sh600519" }, { cacheScope: "shared" });
    assert.equal(writer.calls, 1);

    // 两个源都挂了，且各自的自有缓存都是空的（从未成功过）
    const primary = new FakeProvider("primary", ["quote"], async () => {
      throw new ProviderError("UPSTREAM_TIMEOUT", "upstream down");
    });
    const backup = new FakeProvider("backup", ["quote"], async () => {
      throw new ProviderError("UPSTREAM_TIMEOUT", "upstream down");
    });
    const router = new SourceRouter({
      providers: [primary, backup],
      policy: { order: { quote: ["primary", "backup"] } },
      cacheDir: dir,
    });

    const res = await router.fetchWithFailover("quote", { code: "sh600519" });
    assert.equal(res.ok, true, "全链失败后应命中共享缓存兜底");
    assert.equal(res.meta.cache_rescue, true);
    assert.equal(res.meta.degraded, true);
    assert.equal(res.source, "writer", "必须如实标注真实写入源，不得冒名顶替");
    assert.equal(res.data.rows[0].close, 999);
    assert.equal(primary.calls, 1);
    assert.equal(backup.calls, 1, "兜底前必须真实尝试过所有源");
    const rescue = res.meta.attempts.find((a) => a.stage === "cache_rescue");
    assert.ok(rescue, "attempts 中必须记录兜底阶段");
    assert.equal(rescue.cache_origin_provider, "writer");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("自有缓存优先于共享兜底：源自己的缓存命中时不应回源、也不应标记为兜底", async () => {
  const dir = tmpDir();
  try {
    let healthy = true;
    const primary = new FakeProvider("primary", ["quote"], async () => {
      if (!healthy) throw new ProviderError("UPSTREAM_TIMEOUT", "upstream down");
      return okResult("primary", 111);
    });
    const backup = new FakeProvider("backup", ["quote"], async () => {
      throw new ProviderError("UPSTREAM_TIMEOUT", "upstream down");
    });
    const router = new SourceRouter({
      providers: [primary, backup],
      policy: { order: { quote: ["primary", "backup"] } },
      cacheDir: dir,
    });
    const first = await router.fetchWithFailover("quote", { code: "sh600519" });
    assert.equal(first.ok, true);
    assert.equal(first.meta.cache, "miss");

    // 主源此后挂掉，但它的自有缓存仍在 TTL 内：应直接命中自有缓存，
    // 而不是先去试 backup 再走共享兜底。
    healthy = false;
    const second = await router.fetchWithFailover("quote", { code: "sh600519" });
    assert.equal(second.ok, true);
    assert.equal(second.meta.cache, "hit");
    assert.equal(second.meta.cache_scope, "provider");
    assert.equal(second.meta.cache_rescue, undefined, "自有缓存命中不算兜底");
    assert.equal(primary.calls, 1, "不应再次回源");
    assert.equal(backup.calls, 0, "主源自有缓存命中时不应尝试备用源");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("共享兜底不会掩盖请求本身错误（INVALID_PARAM 不兜底）", async () => {
  const dir = tmpDir();
  try {
    // 先让某个源成功写入共享域
    const writer = new FakeProvider("writer", ["quote"], async () => okResult("writer", 222));
    const writerSvc = new ProviderService({ provider: writer, cacheDir: dir });
    await writerSvc.get("quote", { code: "sh600519" }, { cacheScope: "shared" });

    // 请求本身写错（provider 抛 INVALID_PARAM）：这是调用方的问题，
    // 不该用旧缓存兜底掩盖，否则参数错误会被静默吞掉。
    const bad = new FakeProvider("bad", ["quote"], async () => {
      throw new ProviderError("INVALID_PARAM", "bad request");
    });
    const router = new SourceRouter({
      providers: [bad],
      policy: { order: { quote: ["bad"] } },
      cacheDir: dir,
    });
    const res = await router.fetchWithFailover("quote", { code: "sh600519" });
    assert.equal(res.ok, false, "INVALID_PARAM 必须如实失败，不得用缓存兜底掩盖");
    assert.equal(res.error.code, "ALL_SOURCES_FAILED");
    assert.equal(res.meta.cache_rescue, undefined);
    assert.equal(res.meta.attempts[0].error_code, "INVALID_PARAM");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("授权隔离：synthetic 与 open-licensed 的共享域互不命中", async () => {
  const dir = tmpDir();
  try {
    const real = new FakeProvider("real", ["quote"], async () => okResult("real", 111));
    const realSvc = new ProviderService({ provider: real, cacheDir: dir });
    await realSvc.get("quote", { code: "sh600519" }, { cacheScope: "shared" });

    const syn = new FakeProvider("syn", ["quote"], async () => ({
      source: "syn", data: { rows: rows(555), count: 1 }, meta: { data_status: "sample" },
    }), "synthetic");
    const synSvc = new ProviderService({ provider: syn, cacheDir: dir });
    const shared = synSvc.readShared("quote", { code: "sh600519" });
    assert.equal(shared, null, "synthetic 不得命中 open-licensed 的共享缓存");

    // 命名空间本身必须带 authorization
    assert.notEqual(sharedNamespace("synthetic"), sharedNamespace("open-licensed"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("crossCheck 强制按源隔离：共享缓存不得让一致性校验退化为自我比较", async () => {
  const dir = tmpDir();
  try {
    // 两个源返回不同数据；若 crossCheck 用了共享缓存，第二个源会命中第一个源的结果，
    // discrepancies 变成 0 —— 那是假的一致。
    const a = new FakeProvider("src_a", ["quote"], async () => okResult("src_a", 100));
    const b = new FakeProvider("src_b", ["quote"], async () => okResult("src_b", 200));
    const router = new SourceRouter({
      providers: [a, b],
      policy: { crosscheck: { quote: ["src_a", "src_b"] } },
      cacheDir: dir,
    });
    // 先跑一次 failover 把共享域写满
    await router.fetchWithFailover("quote", { code: "sh600519" }, { sources: ["src_a"] });

    const res = await router.crossCheck("quote", { code: "sh600519" });
    assert.equal(a.calls >= 1, true);
    assert.equal(b.calls >= 1, true, "crossCheck 必须真实向两个源取数");
    assert.equal(res.consistent, false, "两源数据不同，必须报告不一致");
    assert.ok(res.discrepancies && res.discrepancies.length > 0, "必须报告具体差异");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("共享写入不改变本次返回的 source，且不写共享域时不影响自有缓存", async () => {
  const dir = tmpDir();
  try {
    const p = new FakeProvider("p", ["quote"], async () => okResult("p", 111));
    const svc = new ProviderService({ provider: p, cacheDir: dir });
    const r1 = await svc.get("quote", { code: "sh600519" });
    assert.equal(r1.source, "p");
    assert.equal(r1.meta.cache, "miss");
    const r2 = await svc.get("quote", { code: "sh600519" });
    assert.equal(r2.meta.cache, "hit");
    assert.equal(r2.meta.cache_scope, "provider");
    assert.equal(r2.source, "p");
    assert.equal(p.calls, 1, "自有缓存命中不应回源");
    // 未用 shared scope 写入 → 共享域应为空
    assert.equal(svc.readShared("quote", { code: "sh600519" }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
