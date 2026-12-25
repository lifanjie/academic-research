"use strict";

const { allocatePortfolio } = require("../src/quant_portfolio.js");
const args = process.argv.slice(2);
if (!args.includes("--self-test")) { console.error("用法：node tools/quant_portfolio.js --self-test [--json]"); process.exitCode = 1; } else {
  const result = allocatePortfolio({ method: "inverse_volatility", max_weight: 0.6, sector_max: 0.7, assets: [{ code: "sh600519", sector: "consumer", volatility: 0.2 }, { code: "sz000001", sector: "finance", volatility: 0.3 }, { code: "sz000002", sector: "consumer", volatility: 0.25 }] });
  console.log(args.includes("--json") ? JSON.stringify(result, null, 2) : JSON.stringify(result.data.diagnostics, null, 2)); process.exitCode = result.ok ? 0 : 1;
}
