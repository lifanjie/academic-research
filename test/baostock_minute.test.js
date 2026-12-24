"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");

// 2026-12-21 04:00 UTC = 2026-12-21 12:00 Asia/Shanghai
const NOW = () => Date.UTC(2026, 11, 21, 4, 0, 0);

const MINUTE_ROWS = [
  { date: "2026-12-18", time: "20261218150000000", code: "sh.600519", close: "1516.4400", volume: "298383", amount: "452748942.0000" },
  { date: "2026-12-18", time: "20261218093500000", code: "sh.600519", close: "1497.9000", volume: "276356", amount: "412464477.0000" },
  { date: "2026-12-18", time: "20261218094000000", code: "sh.600519", close: "1495.5000", volume: "121130", amount: "181409670.0000" },
  // 重复 time：应去重
  { date: "2026-12-18", time: "20261218094000000", code: "sh.600519", close: "1495.5000", volume: "121130", amount: "181409670.0000" },
  // 非法 time（16 位 / 非数字）：应跳过
  { date: "2026-12-18", time: "2026121809450000", code: "sh.600519", close: "1", volume: "1", amount: "1" },
  { date: "2026-12-18", time: "BADTIME", code: "sh.600519", close: "1", volume: "1", amount: "1" },
  // 非法时分秒（25 时）：应跳过
  { date: "2026-12-18", time: "20261218250000000", code: "sh.600519", close: "1", volume: "1", amount: "1" },
  // 无成交 bar（close 为空）：应跳过
  { date: "2026-12-18", time: "20261218094500000", code: "sh.600519", close: "", volume: "1", amount: "1" },
];

test("baostock minute: 17 位 time 归一、price←close、volume 保持股、去重、非法行跳过、按 time 升序", async () => {
  const calls = [];
  const bridge = async (request) => { calls.push(request); return { ok: true, rows: MINUTE_ROWS }; };
  const provider = new BaostockProvider({ bridge, now: NOW });
  assert.ok(provider.capabilities().includes("minute"));

  const res = await provider.fetch("minute", { code: "sh600519", period: "5", limit: 10 });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("failover-only"));
  assert.ok(res.data.degraded_note.includes("不可用于 crosscheck"));
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.period, "5");
  assert.equal(res.data.adj, "none");
  assert.deepEqual(res.data.fields, ["code", "time", "price", "volume", "amount"]);
  assert.deepEqual(res.data.units, { price: "元", volume: "股", amount: "元" });

  // 3 条唯一有效行，按 time 升序
  assert.equal(res.data.count, 3);
  assert.deepEqual(res.data.rows, [
    { code: "sh600519", time: "2026-12-18 09:35:00", price: 1497.9, volume: 276356, amount: 412464477 },
    { code: "sh600519", time: "2026-12-18 09:40:00", price: 1495.5, volume: 121130, amount: 181409670 },
    { code: "sh600519", time: "2026-12-18 15:00:00", price: 1516.44, volume: 298383, amount: 452748942 },
  ]);
  // 关键：分钟线 volume 为股，不得套用日线的 /100（手）换算
  assert.equal(res.data.rows[0].volume, 276356);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "kline_minute");
  assert.equal(calls[0].params.code, "sh.600519");
  assert.equal(calls[0].params.period, "5");
  assert.equal(calls[0].params.end_date, "2026-12-21");
});

test("baostock minute: limit 截取最近 N 条；裸代码归一", async () => {
  const bridge = async () => ({ ok: true, rows: MINUTE_ROWS });
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("minute", { code: "600519", period: "5", limit: 2 });
  assert.equal(res.data.code, "sh600519");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows.map((r) => r.time), ["2026-12-18 09:40:00", "2026-12-18 15:00:00"]);
});

test("baostock minute: period=1 与北交所用非阻塞错误码（不中断 failover 链）；非法 period 用 INVALID_PARAM", async () => {
  const noBridge = new BaostockProvider({ bridge: async () => { throw new Error("bridge should not be called"); }, now: NOW });
  // period=1：契约允许但 BaoStock 不支持 → 必须允许其他源继续尝试，故不能用 INVALID_PARAM
  await assert.rejects(() => noBridge.fetch("minute", { code: "sh600519", period: "1" }), (err) => err.code === "UNSUPPORTED_PERIOD");
  // 北交所：实测 10004011
  await assert.rejects(() => noBridge.fetch("minute", { code: "bj920001", period: "5" }), (err) => err.code === "UNSUPPORTED_MARKET");
  // 契约外 period：请求本身错误 → INVALID_PARAM（source_router NON_RETRYABLE，中断链是正确的）
  await assert.rejects(() => noBridge.fetch("minute", { code: "sh600519", period: "7" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => noBridge.fetch("minute", { code: "sh600519", period: "2" }), (err) => err.code === "INVALID_PARAM");
});

test("baostock minute: 空结果抛 NO_DATA 并说明历史起点；bridge 错误码透传", async () => {
  const empty = new BaostockProvider({ bridge: async () => ({ ok: true, rows: [] }), now: NOW });
  await assert.rejects(() => empty.fetch("minute", { code: "sh600519", period: "5" }), (err) => {
    assert.equal(err.code, "NO_DATA");
    assert.ok(err.message.includes("2020-01-02"));
    return true;
  });
  const failed = new BaostockProvider({ bridge: async () => ({ ok: false, error: { code: "BAOSTOCK_DAILY_LIMIT", message: "budget" } }), now: NOW });
  await assert.rejects(() => failed.fetch("minute", { code: "sh600519", period: "5" }), (err) => err.code === "BAOSTOCK_DAILY_LIMIT");
  const thrown = new BaostockProvider({ bridge: async () => { throw new Error("boom"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("minute", { code: "sh600519", period: "5" }), (err) => err.code === "BAOSTOCK_BRIDGE_ERROR");
});

test("baostock minute: 四个周期均通过 bridge 且不改动 kline_history", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return { ok: true, rows: [{ date: "2026-12-18", time: "20261218150000000", code: "sh.600519", close: "1516.4400", volume: "298383", amount: "452748942.0000" }] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  for (const period of ["5", "15", "30", "60"]) {
    const res = await provider.fetch("minute", { code: "sh600519", period, limit: 5 });
    assert.equal(res.data.period, period);
    assert.equal(res.data.count, 1);
  }
  assert.deepEqual(calls.map((c) => c.params.period), ["5", "15", "30", "60"]);
  assert.ok(calls.every((c) => c.action === "kline_minute"));
});
