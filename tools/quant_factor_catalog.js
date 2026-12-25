"use strict";

const { listFactors } = require("../src/quant_factors.js");
const { successEnvelope, startTimer } = require("../src/quant_envelope.js");

function parseArgs(argv) {
  const out = { json: false, domain: null, q: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--domain") out.domain = argv[++i];
    else if (a === "--q") out.q = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function main() {
  const startedAt = startTimer();
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("用法：node tools/quant_factor_catalog.js [--domain <domain>] [--q <keyword>] [--json]");
    return 0;
  }
  const factors = listFactors({ domain: args.domain, q: args.q });
  const result = successEnvelope({ endpoint: "quant.factor_catalog", tier: "local", source: "config/quant_factors.json", data: factors, startedAt, evidence: { parameters: { domain: args.domain, q: args.q }, data_status: "open-licensed" }, meta: { count: factors.length } });
  if (args.json) console.log(JSON.stringify(result, null, 2));
  else for (const f of factors) console.log(`${f.id}\t${f.domain}\t${f.unit}\t${f.formula}`);
  return 0;
}

try { process.exitCode = main(); } catch (err) { console.error(err.message || String(err)); process.exitCode = 1; }
