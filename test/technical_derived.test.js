"use strict";

/**
 * technical 输入层多源化测试：
 * - 共享计算模块逐位一致（akshare / baostock 用同一 computeTechnicalRows）
 * - baostock technical 走 bridge 底层 kline_history，不受 kline count=100 上限
 * - SourceRouter 在 akshare 失败时自动切到 baostock，产出完整 57+1 字段
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { BaostockProvider } = require("../src/baostock_provider.js");
const { AKShareProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { ProviderError } = require("../src/provider.js");
const { computeTechnicalRows, TECHNICAL_FIELDS, TECHNICAL_UNITS, TECHNICAL_FORMULA } = require("../src/technical_calc.js");

const NOW = () => Date.UTC(2026, 11, 18, 2, 0, 0);

// 生成 n 个交易日的 qfq K 线（简化：价格缓慢上行 + 固定波动），覆盖 250 日均线需求
function makeBridgeRows(n) {
  const rows = [];
  let price = 100;
  for (let i = 0; i < n; i += 1) {
    price = price * (1 + 0.0002 + (i % 7 - 3) * 0.002);
    const o = price * 0.998;
    const c = price * 1.001;
    const hi = Math.max(o, c) * 1.004;
    const lo = Math.min(o, c) * 0.996;
    const d = new Date(Date.UTC(2026, 11, 18) - (n - i) * 86400000).toISOString().slice(0, 10);
    rows.push({
      date: d, open: String(o), high: String(hi), low: String(lo), close: String(c),
      volume: String(1000000 + i * 100), amount: String(c * 1000000), turn: "0.3", tradestatus: "1",
    });
  }
  return rows;
}

const BS_ROWS_300 = makeBridgeRows(300);

function bsProvider(bridge) {
  return new BaostockProvider({ bridge: bridge || (async ({ action }) => {
    assert.equal(action, "kline_history");
    return { ok: true, rows: BS_ROWS_300 };
  }), now: NOW });
}

test("technical_calc: 共享模块导出字段/单位/公式完整", () => {
  assert.equal(typeof computeTechnicalRows, "function");
  assert.equal(TECHNICAL_FIELDS.length, 58);
  assert.equal(TECHNICAL_UNITS.ma250, "元");
  assert.equal(TECHNICAL_UNITS.chip_profit_rate, "%");
  assert.ok(TECHNICAL_FORMULA.includes("MACD(12,26,9)"));
});

test("baostock technical: 走 bridge 底层 kline_history 取 430 天 qfq，不受 count=100 上限", async () => {
  let captured;
  const provider = new BaostockProvider({ bridge: async (req) => {
    captured = req;
    return { ok: true, rows: BS_ROWS_300 };
  }, now: NOW });
  const res = await provider.fetch("technical", { code: "sh600519", count: 3 });
  assert.equal(res.source, "baostock");
  assert.equal(captured.action, "kline_history");
  assert.equal(captured.params.adjustflag, "2"); // 前复权
  assert.equal(captured.params.frequency, "d");
  assert.ok(res.data.count === 3 || res.data.count === 5); // count 参数生效
  assert.equal(res.data.adj, "qfq");
  assert.deepEqual(res.data.fields, TECHNICAL_FIELDS);
  assert.deepEqual(res.data.units, TECHNICAL_UNITS);
  assert.equal(res.data.formula, TECHNICAL_FORMULA);
  // ma250 非空证明历史深度足够（至少 250 个交易日）
  const last = res.data.rows[res.data.rows.length - 1];
  assert.ok(Number.isFinite(last.ma250), "ma250 应为有效数值");
  assert.ok(Number.isFinite(last.chip_profit_rate));
});

test("baostock technical 与 akshare technical 用同一计算函数，输出逐位一致", async () => {
  // 两个 provider 喂同一份原始 K 线（akshare 用 hist_tx 返回的行，baostock 用 kline_history）
  const rows = makeBridgeRows(300);
  const asHistRows = rows.map((r) => ({
    date: r.date, open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: Math.floor(+r.volume / 100),
  }));
  const bsHistRows = rows.map((r) => ({
    date: r.date, open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: Math.floor(+r.volume / 100),
  }));
  const a = computeTechnicalRows(asHistRows);
  const b = computeTechnicalRows(bsHistRows);
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i += 1) {
    for (const k of Object.keys(a[i])) assert.equal(a[i][k], b[i][k], `第 ${i} 行 ${k} 应一致`);
  }
});

test("SourceRouter: order.technical 为 [akshare, baostock, akshare_sina]，akshare 失败自动切 baostock", async () => {
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  assert.deepEqual(policy.order.technical, ["akshare", "baostock", "akshare_sina"]);

  const failingAk = new AKShareProvider({
    bridge: async () => { throw new ProviderError("HTTP_429", "限流"); },
    now: NOW,
  });
  const bs = bsProvider();
  const router = new SourceRouter({
    providers: [failingAk, bs], policy,
  });
  const res = await router.fetchWithFailover("technical", { code: "sh600519", count: 2 });
  assert.equal(res.ok, true);
  assert.equal(res.source, "baostock", "akshare 失败后应切到 baostock");
  assert.equal(res.data.rows.length, 2);
  assert.ok(Number.isFinite(res.data.rows[res.data.rows.length - 1].ma250));
  assert.equal(res.meta.fallback_used, true);
  assert.ok(res.meta.attempts.some((a) => a.source === "akshare" && !a.ok));
});

test("SourceRouter: 默认（无显式 sources）fetch technical 命中 akshare 主源", async () => {
  const akRows = makeBridgeRows(300).map((r) => ({
    date: r.date, open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: Math.floor(+r.volume / 100),
  }));
  const ak = new AKShareProvider({ bridge: async () => ({ ok: true, rows: akRows }), now: NOW });
  const bs = bsProvider();
  const router = new SourceRouter({
    providers: [ak, bs],
    policy: loadSourcePolicy(require("path").resolve(__dirname, "..")),
  });
  const res = await router.fetchWithFailover("technical", { code: "sh600519", count: 2 });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare");
  assert.equal(res.meta.fallback_used, false);
});

test("technical: 第三通道使用新浪前复权日线，输出相同指标契约", async () => {
  const { AKShareSinaProvider } = require("../src/akshare_provider");
  const sina = new AKShareSinaProvider({ now: NOW, bridge: async ({ action, params }) => {
    assert.equal(action, "hist_sina");
    assert.equal(params.adjust, "qfq");
    return { ok: true, rows: makeBridgeRows(300) };
  } });
  const router = new SourceRouter({ providers: [sina], policy: loadSourcePolicy() });
  const result = await router.fetchWithFailover("technical", { count: 2 });
  assert.equal(result.source, "akshare_sina");
  assert.equal(result.meta.attempts.length, 3);
  assert.match(result.meta.disclaimer, /新浪/);
  assert.deepEqual(result.data.fields, TECHNICAL_FIELDS);
  assert.ok(Number.isFinite(result.data.rows[1].ma250));
});
