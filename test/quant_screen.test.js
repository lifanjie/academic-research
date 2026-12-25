"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { screenRows, parseCondition, parseSort } = require("../src/quant_screen.js");

test("screen parser handles conditions and sort", () => {
  assert.deepEqual(parseCondition("momentum_5d>0,pe_ttm_latest<=30"), [{ factor: "momentum_5d", op: ">", value: 0 }, { factor: "pe_ttm_latest", op: "<=", value: 30 }]);
  assert.deepEqual(parseSort("pe_ttm_latest:asc"), { factor: "pe_ttm_latest", direction: "asc" });
});

test("screen returns sorted candidates with query evidence and excludes null factors", () => {
  const result = screenRows({
    as_of: "2026-12-22", universe: "codes:sh600519,sz000001", rows: {
      codes: ["sh600519", "sz000001"],
      bars: [
        ...Array.from({ length: 6 }, (_, i) => ({ code: "sh600519", trade_date: `2026-12-${String(i + 17).padStart(2, "0")}`, close: 100 + i, volume: 1000 })),
        { code: "sz000001", trade_date: "2026-12-22", close: 10, volume: 100 },
      ], valuation_daily: [{ code: "sh600519", trade_date: "2026-12-22", indicator: "PE(TTM)", value: 10 }], fundamentals_pit: [], events: [],
    }, conditions: "momentum_5d>0", sort: "momentum_5d:desc", limit: 10,
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].code, "sh600519");
  assert.ok(result.evidence.query_hash);
  assert.equal(result.meta.scanned, 2);
});
