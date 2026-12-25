"use strict";

const { batchBacktest } = require("../src/quant_batch.js");
function selfTest() {
  const fees = { commission_rate: 0.0003, stamp_duty_rate: 0.0005, transfer_fee_rate: 0.00001, slippage_rate: 0.0005 };
  const bars = [{ code: "sh600519", date: "2026-12-21", close: 100 }, { code: "sh600519", date: "2026-12-22", close: 101 }];
  return batchBacktest({ jobs: [{ initial_cash: 10000, bars, signals: [{ code: "sh600519", date: "2026-12-21", target_weight: 0.5 }], fees }, { initial_cash: 10000, bars, signals: [], fees }], concurrency: 2 });
}
const args = process.argv.slice(2);
if (!args.includes("--self-test")) { console.error("用法：node tools/quant_batch.js --self-test [--json]"); process.exitCode = 1; } else selfTest().then((result) => { console.log(args.includes("--json") ? JSON.stringify(result, null, 2) : JSON.stringify(result.meta, null, 2)); process.exitCode = result.ok ? 0 : 1; });
