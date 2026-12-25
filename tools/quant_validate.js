"use strict";

const { validateStudy } = require("../src/quant_validation.js");
function selfTest() {
  const observations = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), return: 0.01 }));
  return validateStudy({ observations, split_date: "2026-01-31", as_of: "2026-03-01", fees_explicit: true, min_samples: 30 });
}
function main(argv) { if (!argv.includes("--self-test")) throw new Error("用法：node tools/quant_validate.js --self-test [--json]"); const result = selfTest(); console.log(argv.includes("--json") ? JSON.stringify(result, null, 2) : JSON.stringify(result.data, null, 2)); return result.ok && result.data.status === "pass" ? 0 : 1; }
try { process.exitCode = main(process.argv.slice(2)); } catch (err) { console.error(err.message || String(err)); process.exitCode = 1; }
