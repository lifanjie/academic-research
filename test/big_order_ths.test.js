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

const RANK_ROWS = [
  { "序号": 1, "股票代码": "301550", "股票简称": "斯菱智驱", "最新价": 138.92, "涨跌幅": "20.00%", "换手率": "8.53%", "流入资金": "10.59亿", "流出资金": "12.88亿", "净额": "-2.29亿", "成交额": "23.47亿" },
  { "序号": 2, "股票代码": 2567, "股票简称": "唐人神", "最新价": 3.91, "涨跌幅": "1.00%", "换手率": "3.00%", "流入资金": "3745.79万", "流出资金": "3000.00万", "净额": "745.79万", "成交额": "5.14亿" },
  { "序号": 3, "股票代码": "600519", "股票简称": "贵州茅台", "最新价": 1524.42, "涨跌幅": "-0.74%", "换手率": "0.30%", "流入资金": 550000000, "流出资金": 400000000, "净额": 150000000, "成交额": "23.47亿" },
  { "序号": 4, "股票代码": "000001", "股票简称": "坏行", "流入资金": "n/a", "流出资金": "1亿", "净额": "n/a" },
];

test("bigOrderRank ranks THS individual fund-flow snapshot by net, converts 亿/万 to 元", async () => {
  const requests = [];
  const p = new AKShareProvider({
    bridge: async (req) => { requests.push(req); return { ok: true, rows: RANK_ROWS }; },
    now: () => Date.UTC(2026, 11, 24, 4, 30),
  });
  const res = await p.fetch("bigOrderRank", { limit: 10 });
  assert.equal(requests[0].action, "fund_flow_individual_ths");
  assert.equal(requests[0].params.symbol, "即时");
  assert.equal(res.data.date, "2026-12-24");
  assert.equal(res.data.sort, "net_in");
  assert.equal(res.data.universe, 3, "invalid net row is skipped and codes are deduped");
  assert.equal(res.data.count, 3);
  assert.deepEqual(res.data.fields, ["date", "rank", "code", "name", "net", "buy", "sell"]);
  assert.deepEqual(res.data.rows.map((r) => [r.rank, r.code, r.net]), [
    [1, "sh600519", 150000000],
    [2, "sz002567", 7457900],
    [3, "sz301550", -229000000],
  ]);
  assert.equal(res.data.rows[1].buy, 37457900);
  assert.equal(res.data.rows[1].sell, 30000000);
  assert.equal(res.data.rows[2].buy, 1059000000);
  assert.equal(res.data.rows[2].sell, 1288000000);
  assert.equal(res.data.rows[0].date, "2026-12-24");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /非东财\/ashareapi 主力净额口径/);

  const asc = await p.fetch("bigOrderRank", { sort: "net_out", limit: 2 });
  assert.deepEqual(asc.data.rows.map((r) => [r.rank, r.code]), [[1, "sz301550"], [2, "sz002567"]]);
  await assert.rejects(p.fetch("bigOrderRank", { sort: "gain" }), (err) => err.code === "INVALID_PARAM");
});

test("config/policy: bigOrderFlow and bigOrder route to akshare and are exposed by realtime policy", () => {
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.bigOrderFlow, ["akshare"]);
  assert.deepEqual(policy.order.bigOrder, ["akshare"]);
  assert.deepEqual(policy.order.bigOrderRank, ["akshare"]);
  assert.deepEqual(policy.order.bigOrderHistory, ["akshare"]);
  assert.equal(policy.crosscheck.bigOrderFlow, undefined, "single source: no crosscheck");
  const realtime = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "realtime_policy.json"), "utf8"));
  assert.equal(realtime.capabilities.bigOrderFlow.ttl_ms, 15000);
  assert.equal(realtime.capabilities.bigOrderFlow.params.code, "sz300308");
  assert.equal(realtime.capabilities.bigOrder.params.code, "sz300308");
  assert.equal(realtime.capabilities.bigOrderRank.ttl_ms, 30000);
  assert.equal(realtime.capabilities.bigOrderRank.params.limit, 100);
  assert.equal(realtime.capabilities.bigOrderHistory.ttl_ms, 60000);
  assert.equal(realtime.capabilities.bigOrderHistory.params.code, "sh600519");
  assert.equal(realtime.capabilities.bigOrderHistory.params.limit, 100);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("bigOrderFlow"));
  assert.ok(ak.capabilities.includes("bigOrder"));
  assert.ok(ak.capabilities.includes("bigOrderRank"));
  assert.ok(ak.capabilities.includes("bigOrderHistory"));
  assert.ok(new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities().includes("bigOrderFlow"));
  assert.ok(new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities().includes("bigOrderRank"));
  assert.ok(new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities().includes("bigOrderHistory"));
});

test("bigOrderHistory degrades to daily 大单净流入-净额 via existing fund_flow_individual action", async () => {
  const requests = [];
  const p = new AKShareProvider({ bridge: async (req) => {
    requests.push(req);
    return { ok: true, rows: [
      { "日期": "2026-12-24", "大单净流入-净额": 1234567.5, "主力净流入-净额": 9999 },
      { "日期": "2026-12-23", "大单净流入-净额": -2345678.25 },
      { "日期": "2026-12-24", "大单净流入-净额": 111 },
      { "日期": "bad", "大单净流入-净额": 5 },
      { "日期": "2026-12-22", "大单净流入-净额": null },
    ] };
  } });
  const res = await p.fetch("bigOrderHistory", { code: "600519", limit: 10 });
  assert.equal(requests[0].action, "fund_flow_individual");
  assert.deepEqual(requests[0].params, { symbol: "600519", market: "sh" });
  assert.deepEqual(res.data.fields, ["code", "date", "net", "buy", "sell"]);
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows, [
    { code: "sh600519", date: "2026-12-24", net: 1234567.5, buy: null, sell: null },
    { code: "sh600519", date: "2026-12-23", net: -2345678.25, buy: null, sell: null },
  ]);
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /仅 net=「大单净流入-净额」/);
  const lim = await p.fetch("bigOrderHistory", { code: "sh600519", limit: 1 });
  assert.equal(lim.data.count, 1);
  assert.equal(lim.data.rows[0].date, "2026-12-24", "limit keeps the most recent date (descending)");
  await assert.rejects(p.fetch("bigOrderHistory", { code: "bad" }), (err) => err.code === "INVALID_PARAM");
  const empty = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [{ "日期": "2026-12-24", "大单净流入-净额": null }] }) });
  await assert.rejects(empty.fetch("bigOrderHistory", { code: "sh600519" }), (err) => err.code === "NO_DATA");
});
