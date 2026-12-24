"use strict";
/**
 * youziSeats —— 复用东财活跃营业部 action `lhb_active_seats_list`（akshare stock_lhb_hyyyb_em）的降级真实源测试。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const ROWS = [
  { "上榜日": "2026-12-23", "营业部名称": "机构专用", "营业部代码": "B001", "买入个股数": 3, "卖出个股数": 1, "买入总金额": 50000000, "卖出总金额": 10000000, "总买卖净额": 40000000 },
  { "上榜日": "2026-12-23", "营业部名称": "某证券营业部", "营业部代码": "B002", "买入个股数": 1, "卖出个股数": 2, "买入总金额": 20000000, "卖出总金额": 60000000, "总买卖净额": -40000000 },
  { "上榜日": "2026-12-23", "营业部名称": "某证券营业部", "营业部代码": "B002", "买入总金额": 1, "卖出总金额": 1, "总买卖净额": 0 },
  { "上榜日": "2026-12-22", "营业部名称": "机构专用", "营业部代码": "B001", "买入总金额": 30000000, "卖出总金额": 30000000, "总买卖净额": 0 },
  { "上榜日": "bad-date", "营业部名称": "bad", "营业部代码": "B999" },
];

test("youziSeats reuses lhb_active_seats_list, ranks per date by buy/sell/net and nulls join_num", async () => {
  const requests = [];
  const p = new AKShareProvider({
    bridge: async (req) => {
      requests.push(req);
      const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
      const rows = ROWS.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r["上榜日"]) && r["上榜日"] >= iso(req.params.start_date) && r["上榜日"] <= iso(req.params.end_date));
      return { ok: true, rows };
    },
    now: () => Date.UTC(2026, 11, 23),
  });
  const res = await p.fetch("youziSeats", { date: "2026-12-23", limit: 10 });
  assert.equal(requests[0].action, "lhb_active_seats_list");
  assert.deepEqual(requests[0].params, { start_date: "20261223", end_date: "20261223" });
  assert.deepEqual(res.data.fields, ["date", "rank", "broker_id", "broker_name", "buy", "sell", "net", "join_num"]);
  assert.equal(res.data.count, 2, "duplicate date|broker_id is deduped; bad date skipped");
  assert.deepEqual(res.data.rows.map((r) => [r.rank, r.broker_id, r.buy, r.join_num]), [[1, "B001", 50000000, null], [2, "B002", 20000000, null]]);
  assert.equal(res.data.sort, "buy");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /join_num（上榜家数）源端不提供为 null/);

  const byNet = await p.fetch("youziSeats", { date: "2026-12-23", sort: "net", limit: 10 });
  assert.deepEqual(byNet.data.rows.map((r) => [r.rank, r.broker_id, r.net]), [[1, "B001", 40000000], [2, "B002", -40000000]]);
  const bySell = await p.fetch("youziSeats", { date: "2026-12-23", sort: "sell", limit: 10 });
  assert.deepEqual(bySell.data.rows.map((r) => [r.rank, r.broker_id]), [[1, "B002"], [2, "B001"]]);

  const ranged = await p.fetch("youziSeats", { limit: 10 });
  assert.deepEqual(requests[3].params, { start_date: "20261217", end_date: "20261223" }, "default window is now-6d..now ending today");
  assert.deepEqual(ranged.data.rows.map((r) => [r.date, r.rank, r.broker_id]), [["2026-12-23", 1, "B001"], ["2026-12-23", 2, "B002"], ["2026-12-22", 1, "B001"]]);
  await assert.rejects(p.fetch("youziSeats", { sort: "gain" }), (e) => e.code === "INVALID_PARAM");
});

test("youziSeats returns NO_DATA for empty source rows", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: () => Date.UTC(2026, 11, 23) });
  await assert.rejects(p.fetch("youziSeats", { date: "2026-12-23" }), (e) => e.code === "NO_DATA");
});

test("youziSeats is declared by AKShareProvider and routed through source_policy order", () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  assert.ok(p.capabilities().includes("youziSeats"));
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.youziSeats, ["akshare"]);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("youziSeats"));
});
