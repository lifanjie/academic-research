"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { computeFactors, listFactors } = require("../src/quant_factors.js");

test("factor catalog exposes the first research factor groups", () => {
  const ids = listFactors().map((x) => x.id);
  assert.ok(ids.includes("momentum_5d"));
  assert.ok(ids.includes("volatility_20d"));
  assert.ok(ids.includes("pe_ttm_latest"));
  assert.ok(ids.includes("roe_latest_pit"));
  assert.ok(ids.includes("event_risk_20d"));
});

test("factor engine computes price, valuation, PIT and event factors without lookahead", () => {
  const bars = Array.from({ length: 22 }, (_, i) => ({ code: "sh600519", trade_date: `2026-12-${String(i + 1).padStart(2, "0")}`, close: 100 + i, volume: 1000 + i, turnover_rate: 1.2 }));
  const out = computeFactors({
    as_of: "2026-12-22",
    codes: ["sh600519"],
    bars_daily_raw: bars,
    valuation_daily: [{ code: "sh600519", trade_date: "2026-12-22", indicator: "市盈率(TTM)", value: 20 }, { code: "sh600519", trade_date: "2026-12-23", indicator: "市盈率(TTM)", value: 999 }],
    fundamentals_pit: [{ code: "sh600519", report_period: "2025-12-31", announcement_date: "2026-12-20", metric: "roe", value: 15 }, { code: "sh600519", report_period: "2026-12-31", announcement_date: "2026-12-23", metric: "roe", value: 99 }],
    events: [{ code: "sh600519", event_type: "limit_down", event_date: "2026-12-21" }, { code: "sh600519", event_type: "limit_down", event_date: "2026-12-23" }],
    factorNames: ["momentum_5d", "pe_ttm_latest", "roe_latest_pit", "event_risk_20d"],
  });
  assert.equal(out.ok, true);
  const by = Object.fromEntries(out.data.map((x) => [x.factor, x.value]));
  assert.equal(by.pe_ttm_latest, 20);
  assert.equal(by.roe_latest_pit, 15);
  assert.equal(by.event_risk_20d, 1);
  assert.ok(by.momentum_5d > 0);
  assert.equal(out.evidence.as_of, "2026-12-22");
});

test("factor engine returns null for insufficient history and succeeds with empty data", () => {
  const short = computeFactors({ as_of: "2026-12-22", codes: ["sh600519"], bars_daily_raw: [{ code: "sh600519", trade_date: "2026-12-22", close: 100 }], factorNames: ["momentum_20d"] });
  assert.equal(short.ok, true);
  assert.equal(short.data[0].value, null);
  const empty = computeFactors({ as_of: "2026-12-22", codes: [], factorNames: ["momentum_5d"] });
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.data, []);
});
