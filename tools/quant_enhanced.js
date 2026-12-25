"use strict";

const { buildEnhanced } = require("../src/quant_enhanced.js");
const args = process.argv.slice(2);
if (!args.includes("--self-test")) { console.error("用法：node tools/quant_enhanced.js --self-test [--json]"); process.exitCode = 1; } else {
  const base = { authorization: "open-licensed", authorization_ref: "licenses/akshare/LICENSE.md" };
  const result = buildEnhanced({ bigOrder: [{ ...base, code: "sh600519", date: "2026-12-24", buy_amount: 100, sell_amount: 40 }], lhbSeats: [{ ...base, code: "sh600519", date: "2026-12-24", buy_amount: 50, sell_amount: 10 }] });
  console.log(args.includes("--json") ? JSON.stringify(result, null, 2) : JSON.stringify(result.meta, null, 2)); process.exitCode = result.ok ? 0 : 1;
}
