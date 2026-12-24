"use strict";

/* kline_count_cap.test.js — 第 43 轮：kline count 上限 320 → 1000（默认仍 5；供 640 根底座替换调研/生成）。
 * 用注入的假 bridge（零网络）验证：count=640 能透传并返回 640 行；超过 1000 被钳到 1000；默认仍是 5。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");
const { SyntheticProvider } = require("../src/synthetic_provider.js");

function ymd(ms) { return new Date(ms).toISOString().slice(0, 10); }
function businessDaysEnding(endMs, n) {
  const out = []; let t = endMs;
  while (out.length < n) { const d = new Date(t).getUTCDay(); if (d !== 0 && d !== 6) out.push(ymd(t)); t -= 86400000; }
  return out.reverse();
}
function makeRows(n) {
  const days = businessDaysEnding(Date.UTC(2026, 11, 18), n); /* 2026-12-18 往前 n 个工作日，升序 */
  return days.map((date, i) => ({ date, open: 100 + i, high: 101 + i, low: 99 + i, close: 100 + i, volume: 100000 + i, turnover: 0.01, amount: 1000000 + i }));
}

test("kline count 上限 1000：count=640 透传并返回 640 行（默认参数不变、请求带 qfq 与足够回看区间）", async () => {
  const calls = [];
  const bridge = async (request) => { calls.push(request); return { ok: true, rows: makeRows(700) }; };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 20) });
  const res = await provider.fetch("kline", { code: "sh600519", period: "day", count: 640 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "hist_tx");
  assert.equal(calls[0].params.adjust, "qfq");
  assert.equal(calls[0].params.start_date < "2024-06-01", true, "回看起点应早于 640 根所需的最早日期（实际 " + calls[0].params.start_date + "）");
  assert.equal(res.data.count, 640);
  assert.equal(res.data.rows.length, 640);
  const all = makeRows(700);
  assert.equal(res.data.rows[639].date, all[699].date);
  assert.equal(res.data.rows[0].date, all[60].date); /* 700 行里的第 61 行起 → 取最后 640 行 */
});

test("kline count 超上限被钳到 1000（不再钳到 320）；默认（不传 count）仍为 5", async () => {
  const bridge = async () => ({ ok: true, rows: makeRows(1200) });
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 20) });
  const big = await provider.fetch("kline", { code: "sh600519", period: "day", count: 5000 });
  assert.equal(big.data.count, 1000);
  assert.equal(big.data.rows.length, 1000);
  const dflt = await provider.fetch("kline", { code: "sh600519", period: "day" });
  assert.equal(dflt.data.count, 5);
  assert.equal(dflt.data.rows.length, 5);
  assert.equal(dflt.data.rows[4].date, "2026-12-18");
});

test("synthetic kline 同步放宽上限（接受 count=640 不报错，仍为 sample 数据）", async () => {
  const s = new SyntheticProvider();
  const r = await s.fetch("kline", { code: "sh600519", period: "day", count: 640 });
  assert.equal(r.meta.data_status, "sample");
  assert.ok(r.data.count >= 1 && r.data.count <= 640);
  const r2 = await s.fetch("kline", { code: "sh600519", period: "day" });
  assert.ok(r2.data.count >= 1 && r2.data.count <= 30); /* 合成样例行数固定（比默认 count 少），不因上限变化 */
});
