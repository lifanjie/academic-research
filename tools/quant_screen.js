"use strict";

const { screenFromLake } = require("../src/quant_screen.js");

function parseArgs(argv) {
  const out = { json: false, lakeDir: null, as_of: null, universe: "all", where: "", sort: null, limit: 100, factors: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--lake-dir") out.lakeDir = argv[++i];
    else if (a === "--as-of") out.as_of = argv[++i];
    else if (a === "--universe") out.universe = argv[++i];
    else if (a === "--where") out.where = argv[++i];
    else if (a === "--sort") out.sort = argv[++i];
    else if (a === "--limit") out.limit = Number(argv[++i]);
    else if (a === "--factors") out.factors = String(argv[++i]).split(",").filter(Boolean);
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { console.log("用法：node tools/quant_screen.js --as-of YYYY-MM-DD [--universe all|index:<code>|codes:<csv>] [--where factor>value,...] [--sort factor:asc|desc] [--limit n] [--json]"); return 0; }
  const result = await screenFromLake(args);
  if (args.json) console.log(JSON.stringify(result, null, 2)); else console.log(JSON.stringify(result.data || [], null, 2));
  return result.ok ? 0 : 1;
}
main().then((code) => { process.exitCode = code; }).catch((err) => { console.error(err.message || String(err)); process.exitCode = 1; });
