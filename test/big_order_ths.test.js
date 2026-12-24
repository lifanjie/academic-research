"use strict";
/**
 * bigOrderFlow / bigOrder —— 同花顺大单追踪（AKShare stock_fund_flow_big_deal_ths）真实源映射测试。
 * 源列：成交时间 / 股票代码 / 股票简称 / 成交价格 / 成交量(股) / 成交额(万元) / 大单性质 / 涨跌幅 / 涨跌额。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const RAW_ROWS = [
  { "成交时间": "2026-12-24 11:27:10", "股票代码": 600519, "股票简称": "贵州茅台", "成交价格": 1524.42, "成交量": 1000, "成交额": 152.5, "大单性质": "卖盘" },
  { "成交时间": "2026-12-24 11:18:00", "股票代码": 600519, "股票简称": "贵州茅台", "成交价格": 1524.42, "成交量": 1100, "成交额": 168.03, "大单性质": "买盘" },
  { "成交时间": "2026-12-24 11:18:03", "股票代码": 600519, "股票简称": "贵州茅台", "成交价格": 1524.42, "成交量": 4800, "成交额": 733.25, "大单性质": "卖盘" },
  { "成交时间": "2026-12-24 11:18:00", "股票代码": 600519, "股票简称": "贵州茅台", "成交价格": 1524.42, "成交量": 1100, "成交额": 168.03, "大单性质": "买盘" },
  { "成交时间": "2026-12-24 11:29:59", "股票代码": 2567, "股票简称": "唐人神", "成交价格": 3.91, "成交量": 299800, "成交额": 117.52, "大单性质": "卖盘" },
  { "成交时间": "bad-time", "股票代码": 600519, "成交价格": 1, "成交量": 1, "成交额": 1, "大单性质": "买盘" },
];

test("bigOrderFlow maps THS big-deal rows: code filter, 万元→元, ascending time, key dedupe, limit", async () => {
  const requests = [];
  const bridge = async (req) => { requests.push(req); return { ok: true, rows: RAW_ROWS }; };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("bigOrderFlow", { code: "600519", limit: 10 });
  assert.equal(requests[0].action, "big_deal_ths");
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.count, 3, "duplicate key row is collapsed; other codes excluded");
  assert.deepEqual(res.data.fields, ["code", "time", "price", "volume", "amount", "side"]);
  assert.deepEqual(res.data.rows.map((r) => r.time), [
    "2026-12-24 11:18:00",
    "2026-12-24 11:18:03",
    "2026-12-24 11:27:10",
  ]);
  const first = res.data.rows[0];
  assert.equal(first.code, "sh600519");
  assert.equal(first.price, 1524.42);
  assert.equal(first.volume, 1100);
  assert.equal(first.amount, 1680300, "成交额 168.03 万元 → 1680300 元");
  assert.equal(first.side, "买盘");
  assert.equal(res.data.units.amount, "元");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /不是交易所逐笔委托或官方 L2/);

  const limited = await p.fetch("bigOrderFlow", { code: "sh600519", limit: 1 });
  assert.equal(limited.data.count, 1);
  assert.equal(limited.data.rows[0].time, "2026-12-24 11:27:10", "limit keeps the latest rows");

  const unfiltered = await p.fetch("bigOrderFlow", { limit: 10 });
  assert.equal(unfiltered.data.code, "all");
  assert.equal(unfiltered.data.count, 4);
  assert.ok(unfiltered.data.rows.some((r) => r.code === "sz002567"), "leading zeros are restored for 6-digit codes");
});

test("bigOrderFlow returns NO_DATA for a code outside the latest snapshot and INVALID_PARAM for bad codes", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: RAW_ROWS }) });
  await assert.rejects(p.fetch("bigOrderFlow", { code: "sz000001" }), (err) => err.code === "NO_DATA");
  await assert.rejects(p.fetch("bigOrderFlow", { code: "not-a-code" }), (err) => err.code === "INVALID_PARAM");
});

test("bigOrder aggregates THS big deals into per-minute buy/sell/net (derived)", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: RAW_ROWS }) });
  const res = await p.fetch("bigOrder", { code: "sh600519" });
  assert.deepEqual(res.data.fields, ["code", "time", "net", "buy", "sell"]);
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows, [
    { code: "sh600519", time: "2026-12-24 11:18", net: -5652200, buy: 1680300, sell: 7332500 },
    { code: "sh600519", time: "2026-12-24 11:27", net: -1525000, buy: 0, sell: 1525000 },
  ]);
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /派生/);
  assert.match(res.meta.disclaimer, /不是全天全量分钟序列/);
  await assert.rejects(p.fetch("bigOrder", { code: "sz000001" }), (err) => err.code === "NO_DATA");
});

test("config/policy: bigOrderFlow and bigOrder route to akshare and are exposed by realtime policy", () => {
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.bigOrderFlow, ["akshare"]);
  assert.deepEqual(policy.order.bigOrder, ["akshare"]);
  assert.equal(policy.crosscheck.bigOrderFlow, undefined, "single source: no crosscheck");
  const realtime = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "realtime_policy.json"), "utf8"));
  assert.equal(realtime.capabilities.bigOrderFlow.ttl_ms, 15000);
  assert.equal(realtime.capabilities.bigOrderFlow.params.code, "sz300308");
  assert.equal(realtime.capabilities.bigOrder.params.code, "sz300308");
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("bigOrderFlow"));
  assert.ok(ak.capabilities.includes("bigOrder"));
  assert.ok(new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities().includes("bigOrderFlow"));
});
