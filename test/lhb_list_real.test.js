"use strict";
/**
 * lhbList —— 复用东财龙虎榜详情 action `lhb_detail`（akshare stock_lhb_detail_em）的降级真实源测试。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const ROWS = [
  { "上榜日": "2026-12-23", "代码": "600519", "名称": "贵州茅台", "上榜原因": "日涨幅偏离值达7%的证券", "龙虎榜净买额": 400000000, "收盘价": 1524.42, "涨跌幅": 1.23, "换手率": 0.45, "流通市值": 1900000000000, "总市值": 2000000000000 },
  { "上榜日": "2026-12-23", "代码": "600519", "名称": "贵州茅台", "上榜原因": "第二个上榜原因", "龙虎榜净买额": 1, "收盘价": 1 },
  { "上榜日": "2026-12-22", "代码": "000001", "名称": "平安银行", "上榜原因": "日跌幅偏离值达7%的证券", "龙虎榜净买额": -50000000, "收盘价": 12.5, "涨跌幅": -1.5, "换手率": 1.2, "流通市值": 240000000000 },
  { "上榜日": "bad-date", "代码": "600000", "名称": "bad" },
];

test("lhbList reuses lhb_detail action, maps usable fields, dedupes by date|code and nulls missing ones", async () => {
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
  const res = await p.fetch("lhbList", { date: "2026-12-23", limit: 10 });
  assert.equal(requests[0].action, "lhb_detail");
  assert.deepEqual(requests[0].params, { start_date: "20261223", end_date: "20261223" });
  assert.deepEqual(res.data.fields, ["date", "code", "name", "price", "change_pct", "turnover_rate", "net_buy", "float_market_cap", "total_market_cap", "associated_broker_count", "group_count"]);
  assert.equal(res.data.count, 1, "second 600519 row on the same date is deduped");
  assert.deepEqual(res.data.rows[0], {
    date: "2026-12-23", code: "sh600519", name: "贵州茅台", price: 1524.42, change_pct: 1.23, turnover_rate: 0.45,
    net_buy: 400000000, float_market_cap: 1900000000000, total_market_cap: null, associated_broker_count: null, group_count: null,
  });
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /total_market_cap \/ associated_broker_count \/ group_count 源端不提供为 null/);
  assert.equal(res.data.units.net_buy, "元");

  const all = await p.fetch("lhbList", { limit: 10 });
  assert.deepEqual(requests[1].params, { start_date: "20261216", end_date: "20261223" }, "default window is the last 7 days ending today");
  assert.equal(all.data.count, 2);
  assert.deepEqual(all.data.rows.map((r) => [r.date, r.code]), [["2026-12-23", "sh600519"], ["2026-12-22", "sz000001"]]);
  assert.equal(all.data.rows[1].net_buy, -50000000);
  await assert.rejects(p.fetch("lhbList", { date: "2026/12/23" }), (e) => e.code === "INVALID_PARAM");
});

test("lhbList returns NO_DATA when the source has no valid rows", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: () => Date.UTC(2026, 11, 23) });
  await assert.rejects(p.fetch("lhbList", { date: "2026-12-23" }), (e) => e.code === "NO_DATA");
});

test("lhbList is declared by AKShareProvider and routed through source_policy order", () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  assert.ok(p.capabilities().includes("lhbList"));
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.lhbList, ["akshare"]);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("lhbList"));
});
