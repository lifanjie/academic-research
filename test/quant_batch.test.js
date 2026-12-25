"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { batchRows, batchBacktest } = require("../src/quant_batch.js");

const fees = { commission_rate: 0.0003, stamp_duty_rate: 0.0005, transfer_fee_rate: 0.00001, slippage_rate: 0.0005 };

test("batch rows enforces unique code limits and returns evidence", () => {
  const out = batchRows({ codes: ["SH600519", "sz000001"], rows: [{ code: "sh600519", trade_date: "2026-12-24", close: 100 }, { code: "sz000001", trade_date: "2026-12-24", close: 10 }] });
  assert.equal(out.ok, true);
  assert.equal(out.data.length, 2);
  assert.equal(out.meta.requested_codes, 2);
  assert.ok(out.evidence.query_hash);
});

test("batch backtest runs multiple jobs with a bounded worker pool", async () => {
  const bars = [{ code: "sh600519", date: "2026-12-21", close: 100 }, { code: "sh600519", date: "2026-12-22", close: 101 }];
  const out = await batchBacktest({ jobs: [{ initial_cash: 10000, bars, signals: [], fees }, { initial_cash: 10000, bars, signals: [], fees }], concurrency: 2, timeout_ms: 5000 });
  assert.equal(out.ok, true);
  assert.equal(out.meta.jobs, 2);
  assert.equal(out.meta.succeeded, 2);
  assert.equal(out.data.length, 2);
});
