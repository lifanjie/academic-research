"use strict";
/**
 * lhbDetail —— 东财龙虎榜详情（lhb_detail）+ 个股龙虎榜席位（lhb_stock_seats）合成的降级真实源测试。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const REASON = "非S证券连续三个交易日内收盘价格跌幅偏离值累计达到20%的证券";
const DETAIL = [
  { "代码": "600376", "名称": "首开股份", "上榜日": "2026-12-23", "龙虎榜净买额": -65665682.15, "龙虎榜买入额": 245757505.74, "龙虎榜卖出额": 311423187.89, "上榜原因": REASON },
  { "代码": "600376", "名称": "首开股份", "上榜日": "2026-12-23", "龙虎榜净买额": 1, "龙虎榜买入额": 2, "龙虎榜卖出额": 3, "上榜原因": "第二条原因应被忽略" },
  { "代码": "000001", "名称": "平安银行", "上榜日": "2026-12-23", "上榜原因": "其他", "龙虎榜买入额": 1 },
];
const SEATS = {
  "买入": [
    { "序号": 1, "交易营业部名称": "沪股通专用", "买入金额": 80358123.98, "卖出金额": null, "类型": REASON },
    { "序号": 2, "交易营业部名称": "机构专用", "买入金额": 50000000, "卖出金额": 0, "类型": REASON },
  ],
  "卖出": [
    { "序号": 1, "交易营业部名称": "机构专用", "买入金额": null, "卖出金额": 200000000, "类型": REASON },
    { "序号": 2, "交易营业部名称": "某证券营业部", "买入金额": 0, "卖出金额": 100000000, "类型": REASON },
  ],
};

test("lhbDetail combines lhb_detail totals with buy/sell seat lists, deduping seats by name", async () => {
  const requests = [];
  const p = new AKShareProvider({
    bridge: async (req) => {
      requests.push(req);
      if (req.action === "lhb_detail") return { ok: true, rows: DETAIL };
      if (req.action === "lhb_stock_seats") return { ok: true, rows: SEATS[req.params.flag] };
      throw new Error("unexpected action " + req.action);
    },
    now: () => Date.UTC(2026, 11, 24),
  });
  const res = await p.fetch("lhbDetail", { code: "sh600376", date: "2026-12-23" });
  assert.deepEqual(requests.map((r) => r.action), ["lhb_detail", "lhb_stock_seats", "lhb_stock_seats"]);
  assert.deepEqual(requests[0].params, { start_date: "20261223", end_date: "20261223" });
  assert.deepEqual(requests[1].params, { symbol: "600376", date: "20261223", flag: "买入" });
  assert.deepEqual(requests[2].params, { symbol: "600376", date: "20261223", flag: "卖出" });
  assert.deepEqual(res.data.fields, ["date", "code", "name", "group_name", "reason", "buy_total", "sell_total", "net_buy", "seat_name", "buy", "sell"]);
  assert.equal(res.data.count, 3, "机构专用 in the sell list is deduped (first occurrence kept)");
  assert.deepEqual(res.data.rows.map((r) => [r.seat_name, r.buy, r.sell]), [["沪股通专用", 80358123.98, null], ["机构专用", 50000000, 0], ["某证券营业部", 0, 100000000]]);
  const r0 = res.data.rows[0];
  assert.equal(r0.code, "sh600376");
  assert.equal(r0.name, "首开股份");
  assert.equal(r0.group_name, REASON);
  assert.equal(r0.reason, REASON);
  assert.equal(r0.buy_total, 245757505.74);
  assert.equal(r0.sell_total, 311423187.89);
  assert.equal(r0.net_buy, -65665682.15);
  assert.equal(r0.date, "2026-12-23");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /席位按营业部名称去重/);
});

test("lhbDetail returns NO_DATA when the stock is not on the daily list, and validates the date", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: DETAIL }), now: () => Date.UTC(2026, 11, 24) });
  await assert.rejects(p.fetch("lhbDetail", { code: "sz000001", date: "2026-12-22" }), (e) => e.code === "NO_DATA");
  await assert.rejects(p.fetch("lhbDetail", { code: "sh600376", date: "2026/12/23" }), (e) => e.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("lhbDetail", { code: "bad", date: "2026-12-23" }), (e) => e.code === "INVALID_PARAM");
});

test("lhbDetail is declared by AKShareProvider and routed through source_policy order", () => {
  const caps = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities();
  assert.ok(caps.includes("lhbDetail"));
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.lhbDetail, ["akshare"]);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("lhbDetail"));
});
