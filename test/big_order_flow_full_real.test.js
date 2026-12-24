"use strict";
/**
 * bigOrderFlowFull —— 基于腾讯历史分时成交（tick_tx -> akshare stock_zh_a_tick_tx）派生的大单逐笔真实源测试。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const TICKS = [
  { "成交时间": "09:25:00", "成交价格": 12.08, "价格变动": 0.01, "成交量": 5607, "成交金额": 6773256, "性质": "买盘" },
  { "成交时间": "09:30:00", "成交价格": 12.08, "成交量": 5718, "成交金额": 6915845, "性质": "卖盘" },
  { "成交时间": "09:30:03", "成交价格": 12.1, "成交量": 100, "成交金额": 121000, "性质": "买盘" },
  { "成交时间": "09:30:03", "成交价格": 12.1, "成交量": 100, "成交金额": 121000, "性质": "买盘" },
  { "成交时间": "bad", "成交价格": 12, "成交量": 1000, "成交金额": 1200000, "性质": "买盘" },
];

test("bigOrderFlowFull maps Tencent tick rows, filters by amount threshold and converts lots to shares", async () => {
  const requests = [];
  const p = new AKShareProvider({ bridge: async (req) => { requests.push(req); return { ok: true, rows: TICKS }; }, now: () => Date.UTC(2026, 11, 24, 2, 0) });
  const res = await p.fetch("bigOrderFlowFull", { code: "sz000001", threshold: 1000000, limit: 10 });
  assert.equal(requests[0].action, "tick_tx");
  assert.deepEqual(requests[0].params, { symbol: "sz000001" });
  assert.deepEqual(res.data.fields, ["code", "time", "price", "volume", "amount", "side"]);
  assert.equal(res.data.threshold, 1000000);
  assert.equal(res.data.total_matched, 2);
  assert.equal(res.data.truncated, false);
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows, [
    { code: "sz000001", time: "2026-12-24 09:25:00", price: 12.08, volume: 560700, amount: 6773256, side: "买盘" },
    { code: "sz000001", time: "2026-12-24 09:30:00", price: 12.08, volume: 571800, amount: 6915845, side: "卖盘" },
  ]);
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /按成交金额≥threshold/);
  assert.match(res.meta.disclaimer, /不是交易所逐笔委托或官方 L2 数据/);

  const limited = await p.fetch("bigOrderFlowFull", { code: "sz000001", threshold: 1000000, limit: 1 });
  assert.equal(limited.data.count, 1);
  assert.equal(limited.data.truncated, true);
  assert.equal(limited.data.rows[0].time, "2026-12-24 09:30:00", "limit keeps the latest rows");
  await assert.rejects(p.fetch("bigOrderFlowFull", { code: "sz000001", threshold: 7000000 }), (e) => e.code === "NO_DATA");
  await assert.rejects(p.fetch("bigOrderFlowFull", { code: "bad" }), (e) => e.code === "INVALID_PARAM");
});

test("bigOrderFlowFull is declared by AKShareProvider and routed through source_policy order", () => {
  const caps = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities();
  assert.ok(caps.includes("bigOrderFlowFull"));
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.bigOrderFlowFull, ["akshare"]);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("bigOrderFlowFull"));
});
