"use strict";

/* realtime_policy_swr_config.test.js — 锁定真实实时策略里的 SWR 开启范围（2026-12-20，第 41 轮）：
 * 只对“日级/历史型”实时能力（aShareSpot 全市场快照、kline 日K、fundFlow 日级资金流）开启
 * stale-while-revalidate；盘中/短时效能力（quote、minute 等）保持默认关闭（TTL 过期后阻塞等待新快照）。 */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadRealtimePolicy } = require("../src/realtime_gateway.js");

const ROOT = path.join(__dirname, "..");

test("realtime_policy: kline / fundFlow / aShareSpot 启用 SWR，且三者 TTL 与 stale 窗口保持原值", () => {
  const p = loadRealtimePolicy(ROOT);
  assert.equal(p.capabilities.kline.stale_while_revalidate, true);
  assert.equal(p.capabilities.fundFlow.stale_while_revalidate, true);
  assert.equal(p.capabilities.aShareSpot.stale_while_revalidate, true);
  assert.equal(p.capabilities.kline.ttl_ms, 60000);
  assert.equal(p.capabilities.kline.stale_ms, 600000);
  assert.equal(p.capabilities.fundFlow.ttl_ms, 30000);
  assert.equal(p.capabilities.fundFlow.stale_ms, 600000);
});

test("realtime_policy: 盘中/短时效能力（quote、minute、sector、hot、limitUp 等）保持 SWR 关闭", () => {
  const p = loadRealtimePolicy(ROOT);
  for (const cap of ["quote", "minute", "sector", "hot", "limitUp", "limitDown", "brokenBoard", "strongPool", "marketActivity", "flash", "boardIndex", "convertibleBond", "etfSpot", "etfThsSpot", "indexConstituent"]) {
    assert.equal(p.capabilities[cap].stale_while_revalidate, false, cap + " 应保持 SWR 关闭");
  }
});

test("realtime_policy: 开启 SWR 的能力集合恰为 aShareSpot / kline / fundFlow", () => {
  const p = loadRealtimePolicy(ROOT);
  const on = Object.keys(p.capabilities).filter((k) => p.capabilities[k].stale_while_revalidate === true).sort();
  assert.deepEqual(on, ["aShareSpot", "fundFlow", "kline"]);
});
