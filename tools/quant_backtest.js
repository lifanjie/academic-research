"use strict";

const { backtest } = require("../src/quant_backtest.js");

function selfTest() {
  const bars = [
    { code: "sh600519", trade_date: "2026-12-21", close: 100 },
    { code: "sh600519", trade_date: "2026-12-22", close: 101 },
    { code: "sh600519", trade_date: "2026-12-23", close: 99 },
  ];
  return backtest({ initial_cash: 100000, bars, signals: [{ code: "sh600519", date: "2026-12-21", target_weight: 1 }], fees: { commission_rate: 0.0003, stamp_duty_rate: 0.0005, transfer_fee_rate: 0.00001, slippage_rate: 0.0005 } });
}
function parseArgs(argv) {
  const out = { json: false };
  for (let i = 0; i < argv.length; i += 1) { const a = argv[i]; if (a === "--self-test") out.selfTest = true; else if (a === "--json") out.json = true; else if (a === "--help" || a === "-h") out.help = true; else throw new Error(`未知参数：${a}`); }
  return out;
}
function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log("用法：node tools/quant_backtest.js --self-test [--json]"); return 0; }
  if (!args.selfTest) throw new Error("当前 CLI 只开放 --self-test，研究输入请通过 src/quant_backtest.js 调用");
  const result = selfTest(); if (args.json) console.log(JSON.stringify(result, null, 2)); else console.log(JSON.stringify(result.data.metrics, null, 2)); return result.ok ? 0 : 1;
}
try { process.exitCode = main(); } catch (err) { console.error(err.message || String(err)); process.exitCode = 1; }
