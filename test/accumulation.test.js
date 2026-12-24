"use strict";

/**
 * 窗口型能力本地累积缓存的行为边界测试。
 *
 * 设计要点（任何改动都必须保持）：
 * 1. 与 LocalArchive 职责分离：只写 <dir>/accumulation 类目录，绝不碰 data/ 归档。
 * 2. row-key 能力按 catalog 主键去重；param-date 能力按「参数 date|主键」复合键去重，
 *    否则主键仅 code 的池类会跨日互相覆盖。
 * 3. 白名单门禁：6 个窗口型能力可累积；历史完整的能力（quote 等）禁止。
 * 4. 裁剪策略：maxRows 行数上限 + maxDays 日期跨度（以数据内最新日期为锚）
 *    + maxAgeDays 严格 TTL（以系统时钟为锚、按 accumulated_at 判过期）
 *    + maxDataAgeDays 严格 TTL（以系统时钟为锚、按 rec.date 数据日期判过期）。
 * 5. 默认取数语义不变：fetchWithFailover 不读累积；只有显式的 fetchAccumulated 才读。
 * 6. 授权隔离：读取累积历史可按 authorization 过滤。
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { DataProvider } = require("../src/provider.js");
const { SourceRouter } = require("../src/source_router.js");
const {
  AccumulationStore, DEFAULT_PRUNING, isAccumulable, normalizeDate, shiftDate,
} = require("../src/accumulation.js");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "academic-accum-test-"));
}

class FakePoolProvider extends DataProvider {
  constructor(name, handler) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/TERMS.md" });
    this._caps = ["limitUp", "limitDown", "marketActivity", "strongPool", "previousLimitUp", "quote"];
    this._handler = handler;
    this.calls = 0;
  }
  capabilities() { return this._caps.slice(); }
  async fetch(capability, params) {
    this.calls += 1;
    return this._handler(capability, params, this);
  }
}

function poolResult(date, codes) {
  return {
    source: "fake",
    data: {
      count: codes.length,
      fields: ["date", "code"],
      units: {},
      rows: codes.map((code) => ({ date, code, name: code })),
    },
    meta: { data_status: "open-licensed" },
  };
}

// 主键仅 code 的能力：行内无 date（贴近真实 _fetchLimitDown 等返回）
function codeOnlyResult(codes) {
  return {
    source: "fake",
    data: {
      count: codes.length,
      fields: ["code", "name"],
      units: {},
      rows: codes.map((code) => ({ code, name: code, change_pct: 10 })),
    },
    meta: { data_status: "open-licensed" },
  };
}

// ——— 工具函数 ———

test("normalizeDate / shiftDate 规范化与跨月计算", () => {
  assert.equal(normalizeDate("20261218"), "2026-12-18");
  assert.equal(normalizeDate("2026-12-18"), "2026-12-18");
  assert.equal(normalizeDate("2026-12-18T09:30:00Z"), "2026-12-18");
  assert.equal(normalizeDate("bad"), null);
  assert.equal(shiftDate("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
});

// ——— 白名单 ———

test("白名单：6 个窗口型能力可累积，历史完整的能力禁止", () => {
  for (const cap of ["limitUp", "brokenBoard", "marketActivity", "limitDown", "strongPool", "previousLimitUp"]) {
    assert.equal(isAccumulable(cap), true, `${cap} 应在白名单`);
  }
  assert.equal(isAccumulable("quote"), false);
  assert.equal(isAccumulable("kline"), false);
  assert.equal(isAccumulable("northboundFlow"), false);
});

// ——— row-key 模式 ———

test("row-key：按主键去重，同键覆盖、异键累计，且只写指定目录", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    const r1 = store.merge("limitUp", {}, poolResult("2026-12-01", ["sh600519", "sz000001"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    assert.equal(r1.ok, true);
    assert.equal(r1.added, 2);
    assert.equal(r1.total, 2);

    const r2 = store.merge("limitUp", {}, poolResult("2026-12-02", ["sh600519", "sh601318"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    assert.equal(r2.added, 2);
    assert.equal(r2.updated, 0);
    assert.equal(r2.total, 4);

    const r3 = store.merge("limitUp", {}, poolResult("2026-12-02", ["sh600519"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    assert.equal(r3.updated, 1);
    assert.equal(r3.total, 4);

    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl"));
    assert.deepEqual(files.sort(), ["limitUp.jsonl"]);
    assert.ok(!fs.existsSync(path.join(dir, "manifest.json")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— param-date 模式（本次新增的核心） ———

test("param-date：同一 code 跨日不覆盖，按 date|主键 保留历史", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    const r1 = store.merge("limitDown", { date: "2026-12-01" }, codeOnlyResult(["sh600519"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    assert.equal(r1.added, 1);
    const r2 = store.merge("limitDown", { date: "2026-12-02" }, codeOnlyResult(["sh600519"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    // 若是按 catalog 主键 code 去重，这里会 updated=1 total=1；复合键则保留两日
    assert.equal(r2.updated, 0);
    assert.equal(r2.added, 1);
    assert.equal(r2.total, 2);
    const recs = store.read("limitDown");
    assert.deepEqual(recs.map((r) => r.date).sort(), ["2026-12-01", "2026-12-02"]);
    assert.ok(recs.every((r) => r.key.startsWith("2026-12-") && r.key.endsWith("|sh600519")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("param-date：同日同 code 覆盖，且累积视图注入 date 字段", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("strongPool", { date: "2026-12-01" }, codeOnlyResult(["sh600519", "sz000001"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    const r2 = store.merge("strongPool", { date: "2026-12-01" }, codeOnlyResult(["sh600519"]).data, {
      source: "akshare", authorization: "open-licensed",
    });
    assert.equal(r2.updated, 1);
    assert.equal(r2.total, 2);

    const env = store.historyEnvelope("strongPool");
    assert.equal(env.date_injected, true);
    assert.equal(env.rows.length, 2);
    assert.ok(env.rows.every((r) => r.date === "2026-12-01"));
    // 原始行本身仍无 date（不污染原始记录）
    assert.equal(store.read("strongPool")[0].row.date, undefined);

    // row-key 能力不注入
    const env2 = store.historyEnvelope("limitUp");
    assert.equal(env2.date_injected, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— 裁剪策略 ———

test("裁剪：maxRows 行数上限，merge 返回 pruned 统计", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 3, maxDays: 0 } });
    const r = store.merge("limitUp", {}, poolResult("2026-12-01", ["a", "b", "c", "d", "e"]).data, {});
    assert.equal(r.added, 5);
    assert.equal(r.total, 3);
    assert.equal(r.pruned, 2);
    assert.equal(store.read("limitUp").length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("裁剪：maxDays 以最新日期为锚，保留最近跨度", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 5 } });
    // 一次性 merge 10 天数据，最新 2026-12-10，跨度 5 天 → cutoff 2026-12-06
    const dates = [];
    for (let d = 1; d <= 10; d += 1) dates.push(`2026-12-${String(d).padStart(2, "0")}`);
    const rows = dates.map((date) => ({ date, code: `code-${date}` }));
    const r = store.merge("limitUp", {}, { rows }, {});
    assert.equal(r.added, 10);
    assert.equal(r.pruned, 5);
    assert.equal(r.total, 5);
    const remaining = store.read("limitUp").map((x) => x.date).sort();
    assert.deepEqual(remaining, ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("裁剪：手动 prune 对已有累积生效", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("limitUp", {}, { rows: ["12-01", "12-02", "12-03"].map((d) => ({ date: `2026-${d}`, code: "x" })) }, {});
    assert.equal(store.read("limitUp").length, 3);
    const prunedStore = new AccumulationStore({ dir, pruning: { maxRows: 2, maxDays: 0 } });
    const r = prunedStore.prune("limitUp");
    assert.equal(r.before, 3);
    assert.equal(r.total, 2);
    assert.equal(r.pruned, 1);
    assert.equal(prunedStore.read("limitUp").length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— 通用门禁 ———

test("merge 拒绝非白名单能力", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir });
    const r = store.merge("quote", {}, poolResult("2026-12-01", ["sh600519"]).data, {});
    assert.equal(r.ok, false);
    assert.equal(r.reason, "NOT_ACCUMULABLE");
    assert.equal(fs.readdirSync(dir).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("授权隔离：read 可按 authorization 过滤", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("limitUp", {}, poolResult("2026-12-01", ["sh600519"]).data, { authorization: "open-licensed" });
    store.merge("limitUp", {}, poolResult("2026-12-02", ["sz000001"]).data, { authorization: "synthetic" });
    assert.equal(store.read("limitUp").length, 2);
    const openOnly = store.read("limitUp", { authorization: "open-licensed" });
    assert.equal(openOnly.length, 1);
    assert.equal(openOnly[0].row.date, "2026-12-01");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("坏行不阻断整份累积历史", () => {
  const dir = tmpDir();
  try {
    const store = new AccumulationStore({ dir });
    store.merge("limitUp", {}, poolResult("2026-12-01", ["sh600519"]).data, {});
    fs.appendFileSync(path.join(dir, "limitUp.jsonl"), "{bad json\n", "utf8");
    assert.equal(store.read("limitUp").length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— SourceRouter 接入 ———

test("默认 fetchWithFailover 不读累积，也不因累积而改变返回语义", async () => {
  const dir = tmpDir();
  try {
    const provider = new FakePoolProvider("fake", (cap, params) => poolResult(params.date || "2026-12-01", ["sh600519"]));
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("limitUp", {}, poolResult("2026-11-01", ["sz000001"]).data, { authorization: "open-licensed" });
    store.merge("limitUp", {}, poolResult("2026-11-02", ["sh601318"]).data, { authorization: "open-licensed" });
    const router = new SourceRouter({
      providers: [provider], policy: { order: { limitUp: ["fake"] } }, accumulation: store,
    });
    const res = await router.fetchWithFailover("limitUp", { date: "2026-12-01" });
    assert.equal(res.ok, true);
    assert.equal(res.data.rows.length, 1);          // 普通 fetch 仍是上游原样
    assert.equal(res.data.rows[0].date, "2026-12-01");
    assert.equal(res.meta.accumulation.added, 1);   // 但旁路已 merge
    assert.equal(res.meta.accumulated, undefined);  // 不注入 accumulated 字段
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fetchAccumulated 返回按主键去重的全部累积历史", async () => {
  const dir = tmpDir();
  try {
    const provider = new FakePoolProvider("fake", (cap, params) => poolResult(params.date || "2026-12-03", ["sh600519"]));
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("limitUp", {}, poolResult("2026-11-01", ["sz000001"]).data, { authorization: "open-licensed" });
    store.merge("limitUp", {}, poolResult("2026-11-02", ["sh601318"]).data, { authorization: "open-licensed" });
    const router = new SourceRouter({
      providers: [provider], policy: { order: { limitUp: ["fake"] } }, accumulation: store,
    });
    const res = await router.fetchAccumulated("limitUp", { date: "2026-12-03" });
    assert.equal(res.ok, true);
    assert.equal(res.meta.accumulated, true);
    assert.equal(res.meta.accumulation.upstream_rows, 1);
    assert.equal(res.meta.accumulation.accumulated_rows, 3);
    assert.equal(res.meta.accumulation.pruned, 0);  // 裁剪统计透传
    assert.equal(res.data.count, 3);
    assert.deepEqual(res.data.rows.map((r) => r.date).sort(), ["2026-11-01", "2026-11-02", "2026-12-03"]);
    assert.equal(res.data.fields[0], "date");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fetchAccumulated 对 param-date 能力返回注入 date 的历史", async () => {
  const dir = tmpDir();
  try {
    const provider = new FakePoolProvider("fake", () => codeOnlyResult(["sh600519"]));
    const store = new AccumulationStore({ dir, pruning: { maxRows: 0, maxDays: 0 } });
    store.merge("limitDown", { date: "2026-11-01" }, codeOnlyResult(["sz000001"]).data, { authorization: "open-licensed" });
    const router = new SourceRouter({
      providers: [provider], policy: { order: { limitDown: ["fake"] } }, accumulation: store,
    });
    const res = await router.fetchAccumulated("limitDown", { date: "2026-12-03" });
    assert.equal(res.ok, true);
    assert.equal(res.meta.accumulation.date_injected, true);
    assert.equal(res.data.count, 2);
    const byDate = {};
    for (const r of res.data.rows) byDate[r.date] = r.code;
    assert.equal(byDate["2026-11-01"], "sz000001");
    assert.equal(byDate["2026-12-03"], "sh600519");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fetchAccumulated 在无累积配置时退化为普通取数并标注原因", async () => {
  const provider = new FakePoolProvider("fake", () => poolResult("2026-12-03", ["sh600519"]));
  const router = new SourceRouter({
    providers: [provider], policy: { order: { limitUp: ["fake"] } },
  });
  const res = await router.fetchAccumulated("limitUp", {});
  assert.equal(res.ok, true);
  assert.equal(res.meta.accumulated, false);
  assert.equal(res.meta.accumulation_reason, "NO_STORE");
  assert.equal(res.data.rows.length, 1);
});

test("fetchAccumulated 对非白名单能力标注 NOT_ACCUMULABLE", async () => {
  const dir = tmpDir();
  try {
    const provider = new FakePoolProvider("fake", () => poolResult("2026-12-03", ["sh600519"]));
    const router = new SourceRouter({
      providers: [provider], policy: { order: { quote: ["fake"] } },
      accumulation: new AccumulationStore({ dir }),
    });
    const res = await router.fetchAccumulated("quote", {});
    assert.equal(res.ok, true);
    assert.equal(res.meta.accumulated, false);
    assert.equal(res.meta.accumulation_reason, "NOT_ACCUMULABLE");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— 严格 TTL（maxAgeDays，以系统时钟为准）———

const TTL_T0 = Date.UTC(2026, 11, 21, 0, 0, 0); // 2026-12-21T00:00:00Z
const TTL_DAY = 24 * 60 * 60 * 1000;

/** 构造可注入时钟的 store，advance(days) 推进系统时钟。 */
function clockStore(dir, pruning, start) {
  let clock = start === undefined ? TTL_T0 : start;
  const store = new AccumulationStore({
    dir,
    now: () => clock,
    nowIso: () => new Date(clock).toISOString(),
    pruning,
  });
  return { store, advance: (days) => { clock += days * TTL_DAY; }, clock: () => clock };
}

test("TTL 默认：maxAgeDays 默认 365 且可显式关闭", () => {
  const dir = tmpDir();
  try {
    assert.equal(DEFAULT_PRUNING.maxAgeDays, 365);
    assert.equal(new AccumulationStore({ dir }).pruning.maxAgeDays, 365);
    assert.equal(new AccumulationStore({ dir, pruning: { maxAgeDays: 0 } }).pruning.maxAgeDays, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TTL：以系统时钟判过期，read 默认过滤、includeExpired 读全、stats 标注", () => {
  const dir = tmpDir();
  try {
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 0, maxAgeDays: 5 });
    const r = store.merge("limitUp", {}, { rows: [
      { date: "2026-12-20", code: "a" }, { date: "2026-12-20", code: "b" },
    ] }, { source: "fake" });
    assert.equal(r.total, 2);
    assert.equal(r.expired, 0);

    // 数据日期仍停在 2026-12-20，但系统时钟推进 10 天（> 5 天 TTL）
    advance(10);
    assert.equal(store.read("limitUp").length, 0, "默认 read 应过滤 TTL 过期行");
    assert.equal(store.read("limitUp", { includeExpired: true }).length, 2, "includeExpired 应读全");
    assert.equal(store.historyEnvelope("limitUp").count, 0, "累积视图也应过滤过期行");
    assert.equal(store.stats().limitUp.expired_in_file, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TTL：prune 物理清理过期行，返回 expired 细分统计", () => {
  const dir = tmpDir();
  try {
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 0, maxAgeDays: 5 });
    store.merge("limitUp", {}, { rows: [
      { date: "2026-12-20", code: "a" }, { date: "2026-12-20", code: "b" },
      { date: "2026-12-20", code: "c" },
    ] }, {});
    advance(6);
    const r = store.prune("limitUp");
    assert.equal(r.before, 3);
    assert.equal(r.total, 0);
    assert.equal(r.pruned, 3);
    assert.equal(r.expired, 3);
    assert.equal(store.read("limitUp", { includeExpired: true }).length, 0, "文件应被物理重写清空");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TTL：merge 时旧行过期被清理、新行保留，expired 统计正确", () => {
  const dir = tmpDir();
  try {
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 0, maxAgeDays: 5 });
    store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "old" }] }, {});
    advance(10);
    const r = store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "fresh" }] }, {});
    assert.equal(r.added, 1);
    assert.equal(r.expired, 1);
    assert.equal(r.pruned, 1);
    assert.equal(r.total, 1);
    assert.deepEqual(store.read("limitUp").map((x) => x.row.code), ["fresh"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TTL：maxAgeDays=0 关闭，时钟大幅推进后历史仍保留", () => {
  const dir = tmpDir();
  try {
    // 两个 TTL 维度都关闭，才能验证「合并时间 TTL 关闭」的独立语义
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 0, maxAgeDays: 0, maxDataAgeDays: 0 });
    store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "a" }] }, {});
    advance(3650);
    assert.equal(store.read("limitUp").length, 1);
    assert.equal(store.prune("limitUp").expired, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TTL 与 maxDays 互补：数据日期新但合并时间旧 → 只有 TTL 清理", () => {
  const dir = tmpDir();
  try {
    // maxDays=365：数据日期 2026-12-20 距锚点 0 天，不会触发跨度裁剪
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 365, maxAgeDays: 5 });
    store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "a" }] }, {});
    advance(10);
    // 系统时钟已到 2026-12-31，数据日期仍是 2026-12-20：只有 TTL 会清理该行
    const r = store.prune("limitUp");
    assert.equal(r.expired, 1);
    assert.equal(r.pruned, 1);
    assert.equal(r.total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ——— 数据日期 TTL（maxDataAgeDays，以系统时钟为准）———

test("maxDataAgeDays 默认 365 且可显式关闭", () => {
  const dir = tmpDir();
  try {
    assert.equal(DEFAULT_PRUNING.maxDataAgeDays, 365);
    assert.equal(new AccumulationStore({ dir }).pruning.maxDataAgeDays, 365);
    assert.equal(
      new AccumulationStore({ dir, pruning: { maxDataAgeDays: 0 } }).pruning.maxDataAgeDays, 0,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maxDataAgeDays：按数据日期判过期，read 默认过滤、includeExpired 读全、stats 标注", () => {
  const dir = tmpDir();
  try {
    // 关闭合并时间 TTL，隔离出「数据日期」维度
    const { store, advance } = clockStore(dir, {
      maxRows: 0, maxDays: 0, maxAgeDays: 0, maxDataAgeDays: 5,
    });
    store.merge("limitUp", {}, { rows: [
      { date: "2026-12-20", code: "a" }, { date: "2026-12-20", code: "b" },
    ] }, { source: "fake" });
    // 时钟推进 10 天；数据日期仍是 2026-12-20 → 超过 5 天数据日期 TTL
    advance(10);
    assert.equal(store.read("limitUp").length, 0, "默认 read 应过滤数据日期过期行");
    assert.equal(store.read("limitUp", { includeExpired: true }).length, 2, "includeExpired 应读全");
    assert.equal(store.historyEnvelope("limitUp").count, 0);
    assert.equal(store.stats().limitUp.expired_by_data_in_file, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maxDataAgeDays：同键反复取数刷新合并时间，但数据日期陈旧仍被清理（maxAgeDays 盲区）", () => {
  const dir = tmpDir();
  try {
    // 关键场景：合并时间 TTL 极宽(100天)永不触发；数据日期 TTL=5 天。
    const { store, advance } = clockStore(dir, {
      maxRows: 0, maxDays: 0, maxAgeDays: 100, maxDataAgeDays: 5,
    });
    // T0(12-21) 合并数据日期 12-20 的行：数据日期距今 1 天，未过期
    store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "stale" }] }, {});
    advance(1);
    // 同键重新合并：accumulated_at 刷新为「现在」，但数据日期仍是 12-20（距今 2 天）
    const r = store.merge("limitUp", {}, { rows: [{ date: "2026-12-20", code: "stale" }] }, {});
    assert.equal(r.updated, 1, "同键覆盖");
    assert.equal(r.expired, 0, "合并时间 TTL 不应触发（刚刷新且阈值很宽）");
    assert.equal(r.expired_by_data, 0, "此时数据日期距今 2 天，未过期");
    assert.equal(r.total, 1, "此刻仍保留");
    // 再推进 5 天：数据日期距今 7 天(>5) 过期；合并时间距今 5 天(<100) 不过期
    advance(5);
    const r2 = store.prune("limitUp");
    assert.equal(r2.expired, 0, "合并时间 TTL 仍不触发 —— 这正是 maxAgeDays 的盲区");
    assert.equal(r2.expired_by_data, 1, "数据日期 TTL 触发");
    assert.equal(r2.total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("maxDataAgeDays=0 关闭，数据日期很旧仍保留", () => {
  const dir = tmpDir();
  try {
    const { store, advance } = clockStore(dir, {
      maxRows: 0, maxDays: 0, maxAgeDays: 0, maxDataAgeDays: 0,
    });
    store.merge("limitUp", {}, { rows: [{ date: "2026-01-01", code: "old" }] }, {});
    advance(3650);
    assert.equal(store.read("limitUp").length, 1);
    assert.equal(store.prune("limitUp").expired_by_data, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("两 TTL 维度独立统计：合并时间与数据日期分别过期不同行", () => {
  const dir = tmpDir();
  try {
    // 起始 2026-01-05；maxAgeDays=8、maxDataAgeDays=10。
    const start = Date.UTC(2026, 0, 5);
    const { store, advance } = clockStore(dir, {
      maxRows: 0, maxDays: 0, maxAgeDays: 8, maxDataAgeDays: 10,
    }, start);
    // a: 数据日期 01-04(新)，先合并 → 期望最终只触发合并时间 TTL
    store.merge("limitUp", {}, { rows: [{ date: "2026-01-04", code: "a" }] }, {});
    advance(1); // 01-06
    // b: 数据日期 2025-12-28(距今 9 天 <10，合并时不过期)，后合并 → 期望最终只触发数据日期 TTL
    store.merge("limitUp", {}, { rows: [{ date: "2025-12-28", code: "b" }] }, {});
    advance(8); // 01-14：a 合并时间距今 9 天(>8)过期、数据日期距今 10 天(=10)不过期；
                //        b 合并时间距今 8 天(=8)不过期、数据日期距今 17 天(>10)过期
    const r = store.prune("limitUp");
    assert.equal(r.before, 2);
    assert.equal(r.expired, 1, "仅 a 的合并时间过期");
    assert.equal(r.expired_by_data, 1, "仅 b 的数据日期过期");
    assert.equal(r.pruned, 2, "两行分别被两个维度清理");
    assert.equal(r.total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("router：fetchAccumulated 透传 expired_by_data，数据日期过期行不进入视图", async () => {
  const dir = tmpDir();
  try {
    // maxDataAgeDays=15：stale 数据日期 12-10 在 T0(12-21) 距今 11 天(未过期)可写入，
    // 时钟推进 10 天到 12-31 后距今 21 天(>15)过期；新取行的日期设为 12-31(当天)不过期。
    const { store, advance } = clockStore(dir, {
      maxRows: 0, maxDays: 0, maxAgeDays: 0, maxDataAgeDays: 15,
    });
    store.merge("limitUp", {}, { rows: [{ date: "2026-12-10", code: "stale" }] }, {});
    advance(10);
    const provider = new FakePoolProvider("fake", () => poolResult("2026-12-31", ["sh600519"]));
    const router = new SourceRouter({
      providers: [provider], policy: { order: { limitUp: ["fake"] } }, accumulation: store,
    });
    const res = await router.fetchAccumulated("limitUp", { date: "2026-12-31" });
    assert.equal(res.ok, true);
    assert.equal(res.meta.accumulation.expired_by_data, 1, "数据日期 TTL 统计应透传到 meta");
    assert.equal(res.meta.accumulation.pruned, 1);
    assert.ok(!res.data.rows.some((r) => r.code === "stale"), "数据日期过期行不应出现在累积视图");
    assert.ok(res.data.rows.some((r) => r.code === "sh600519"), "本次新取的行应在");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("router：fetchAccumulated 透传 expired，且过期行不进入累积视图", async () => {
  const dir = tmpDir();
  try {
    const { store, advance } = clockStore(dir, { maxRows: 0, maxDays: 0, maxAgeDays: 5 });
    store.merge("limitUp", {}, { rows: [{ date: "2026-11-01", code: "stale" }] }, {});
    advance(10);
    const provider = new FakePoolProvider("fake", () => poolResult("2026-12-21", ["sh600519"]));
    const router = new SourceRouter({
      providers: [provider], policy: { order: { limitUp: ["fake"] } }, accumulation: store,
    });
    const res = await router.fetchAccumulated("limitUp", { date: "2026-12-21" });
    assert.equal(res.ok, true);
    assert.equal(res.meta.accumulation.expired, 1, "TTL 过期统计应透传到 meta");
    assert.equal(res.meta.accumulation.pruned, 1);
    assert.ok(!res.data.rows.some((r) => r.code === "stale"), "过期行不应出现在累积视图");
    assert.ok(res.data.rows.some((r) => r.code === "sh600519"), "本次新取的行应在");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
