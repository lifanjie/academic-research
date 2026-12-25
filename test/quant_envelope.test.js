"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const envelope = require("../src/quant_envelope.js");

test("quant envelope has fixed fields and preserves empty-result success", () => {
  const result = envelope.successEnvelope({ endpoint: "quant.fetch", tier: "local", source: "data-lake", data: [], startedAt: envelope.startTimer(), evidence: { as_of: "2026-12-24", parameters: { code: "sh600519" }, data_status: "open-licensed" } });
  assert.equal(result.ok, true);
  assert.deepEqual(Object.keys(result).sort(), ["data", "elapsed_ms", "endpoint", "evidence", "meta", "ok", "source", "tier"].sort());
  assert.deepEqual(result.data, []);
  assert.equal(result.evidence.as_of, "2026-12-24");
  assert.equal(result.evidence.data_status, "open-licensed");
  assert.match(result.evidence.contract_version, /^academic-research-quant-metrics@1$/);
});

test("quant envelope error is explicit and still carries evidence", () => {
  const result = envelope.errorEnvelope({ endpoint: "quant.factor", error: { code: "MISSING_INPUT", message: "close required" }, evidence: { formula_versions: { momentum_20: "1" } } });
  assert.equal(result.ok, false);
  assert.deepEqual(result.data, []);
  assert.equal(result.error.code, "MISSING_INPUT");
  assert.equal(result.evidence.formula_versions.momentum_20, "1");
});
