#!/usr/bin/env node
"use strict";

const path = require("path");
const { runAgentResearch } = require("../src/quant_agent");
const { createResearchReport, writeResearchReport } = require("../src/quant_report");

async function main(argv = process.argv.slice(2)) {
  const selfTest = argv.includes("--self-test");
  const outputDir = argv[argv.indexOf("--out") + 1] || path.join(__dirname, "..", "reports", "quant");
  const research = await runAgentResearch({ steps: selfTest ? [{ tool: "quant_catalog", args: {} }] : [] }, { lakeDir: path.join(__dirname, "..", "data-lake"), projectRoot: path.join(__dirname, "..") });
  const report = createResearchReport({ research, lakeSnapshot: null, formulaVersions: { report: "quant-report@1" } });
  if (selfTest) console.log(JSON.stringify(writeResearchReport(report, outputDir), null, 2));
  else console.log(JSON.stringify(report.manifest, null, 2));
  return report;
}

if (require.main === module) main().catch((err) => { console.error(err.stack || err); process.exitCode = 1; });
module.exports = { main };
