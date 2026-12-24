"use strict";
/**
 * dabanLadder / dabanDaily —— 项目基于东财涨停池/炸板池（limit_up_pool / broken_board_pool）的派生真实源测试。
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { AKShareProvider } = require("../src/akshare_provider.js");

const ROOT = path.join(__dirname, "..");
const LIMIT_UP = [
  { "代码": "600519", "名称": "贵州茅台", "连板数": 3, "涨停统计": "5/3", "所属行业": "白酒" },
  { "代码": "000001", "名称": "平安银行", "连板数": 1, "涨停统计": "1/1", "所属行业": "银行" },
  { "代码": "600000", "名称": "浦发银行", "连板数": 2, "涨停统计": "4/2", "所属行业": "银行" },
  { "代码": "600519", "名称": "duplicate", "连板数": 3 },
  { "代码": "bad", "名称": "bad" },
];
const BROKEN = [
  { "代码": "300750", "名称": "宁德时代" },
  { "代码": "300751", "名称": "迈为股份" },
  { "代码": "300750", "名称": "dup" },
];

function makeProvider(requests) {
  return new AKShareProvider({
    bridge: async (req) => {
      requests.push(req);
      if (req.action === "limit_up_pool") return { ok: true, rows: LIMIT_UP };
      if (req.action === "broken_board_pool") return { ok: true, rows: BROKEN };
      throw new Error("unexpected action " + req.action);
    },
    now: () => Date.UTC(2026, 11, 24),
  });
}

test("dabanLadder derives streak ladder from limit_up_pool rows", async () => {
  const requests = [];
  const res = await makeProvider(requests).fetch("dabanLadder", { date: "2026-12-23", limit: 10 });
  assert.equal(requests[0].action, "limit_up_pool");
  assert.deepEqual(requests[0].params, { date: "20261223" });
  assert.deepEqual(res.data.fields, ["date", "streak", "code", "name", "board_name", "limit_days", "is_repack"]);
  assert.equal(res.data.count, 3);
  assert.deepEqual(res.data.rows, [
    { date: "2026-12-23", streak: 3, code: "sh600519", name: "贵州茅台", board_name: "白酒", limit_days: 5, is_repack: null },
    { date: "2026-12-23", streak: 2, code: "sh600000", name: "浦发银行", board_name: "银行", limit_days: 4, is_repack: null },
    { date: "2026-12-23", streak: 1, code: "sz000001", name: "平安银行", board_name: "银行", limit_days: 1, is_repack: null },
  ]);
  const limited = await makeProvider([]).fetch("dabanLadder", { date: "2026-12-23", limit: 1 });
  assert.equal(limited.data.count, 1);
  assert.equal(limited.data.rows[0].code, "sh600519");
  await assert.rejects(makeProvider([]).fetch("dabanLadder", { date: "bad" }), (e) => e.code === "INVALID_PARAM");
});

test("dabanDaily derives counts/rates from limit_up_pool and broken_board_pool", async () => {
  const requests = [];
  const res = await makeProvider(requests).fetch("dabanDaily", { date: "2026-12-23" });
  assert.deepEqual(requests.map((r) => r.action), ["limit_up_pool", "broken_board_pool"]);
  assert.deepEqual(requests.map((r) => r.params.date), ["20261223", "20261223"]);
  assert.deepEqual(res.data.fields, ["date", "limit_up_count", "broken_count", "break_rate", "seal_rate", "max_streak", "lianban_count", "promotion_rate"]);
  assert.deepEqual(res.data.rows, [{
    date: "2026-12-23", limit_up_count: 3, broken_count: 2, break_rate: 40, seal_rate: 60, max_streak: 3, lianban_count: 2, promotion_rate: null,
  }]);
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /promotion_rate（晋级率）源端未提供口径为 null/);
});

test("dabanDaily returns NO_DATA when both pools are empty", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }), now: () => Date.UTC(2026, 11, 24) });
  await assert.rejects(p.fetch("dabanDaily", { date: "2026-12-23" }), (e) => e.code === "NO_DATA");
  await assert.rejects(p.fetch("dabanLadder", { date: "2026-12-23" }), (e) => e.code === "NO_DATA");
});

test("dabanDaily/dabanLadder are declared by AKShareProvider and routed through source_policy", () => {
  const caps = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) }).capabilities();
  assert.ok(caps.includes("dabanDaily"));
  assert.ok(caps.includes("dabanLadder"));
  const policy = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "source_policy.json"), "utf8"));
  assert.deepEqual(policy.order.dabanDaily, ["akshare"]);
  assert.deepEqual(policy.order.dabanLadder, ["akshare"]);
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "data_sources.json"), "utf8"));
  const ak = sources.sources.find((s) => s.id === "akshare");
  assert.ok(ak.capabilities.includes("dabanDaily"));
  assert.ok(ak.capabilities.includes("dabanLadder"));
});
