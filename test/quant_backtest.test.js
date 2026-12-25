"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { backtest } = require("../src/quant_backtest.js");

const fees = { commission_rate: 0.0003, stamp_duty_rate: 0.0005, transfer_fee_rate: 0.00001, slippage_rate: 0.0005 };

test("backtest requires explicit fees and returns an error envelope", () => {
  const out = backtest({ initial_cash: 100000, bars: [{ code: "sh600519", date: "2026-12-21", close: 100 }], signals: [], fees: null });
  assert.equal(out.ok, false);
  assert.equal(out.error.code, "BACKTEST_ERROR");
});

test("backtest applies costs and blocks trades on suspension or limit-down", () => {
  const bars = [
    { code: "sh600519", date: "2026-12-21", close: 100 },
    { code: "sh600519", date: "2026-12-22", close: 101 },
    { code: "sh600519", date: "2026-12-23", close: 90 },
  ];
  const out = backtest({ initial_cash: 100000, bars, signals: [
    { code: "sh600519", date: "2026-12-21", target_weight: 1 },
    { code: "sh600519", date: "2026-12-23", target_weight: 0 },
  ], events: [{ code: "sh600519", event_type: "limit_down", event_date: "2026-12-23" }], fees });
  assert.equal(out.ok, true);
  assert.equal(out.data.trades.length, 1);
  assert.equal(out.data.trades[0].side, "buy");
  assert.ok(out.data.trades[0].total_fee > 0);
  assert.equal(out.data.metrics.observations, 3);
  assert.ok(out.data.nav[2].equity < out.data.nav[0].equity);
});

test("backtest produces a reproducible NAV and trade log", () => {
  const input = { initial_cash: 10000, bars: [{ code: "sh600519", date: "2026-12-21", close: 10 }, { code: "sh600519", date: "2026-12-22", close: 11 }], signals: [{ code: "sh600519", date: "2026-12-21", target_weight: 0.5 }], fees };
  const a = backtest(input); const b = backtest(input);
  assert.deepEqual(a.data.nav, b.data.nav);
  assert.deepEqual(a.data.trades, b.data.trades);
  assert.ok(a.evidence.formula_versions.backtest);
});
