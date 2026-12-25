"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createResearchReport } = require("../src/quant_report");

test("quant report includes manifest hash, failure reasons and disclaimer", () => {
  const report = createResearchReport({ research: { ok: false, error: { code: "TEST_FAILURE" } }, lakeSnapshot: "snap-1", formulaVersions: { factors: "v1" } });
  assert.equal(report.manifest.ok, false);
  assert.equal(report.manifest.lake_snapshot, "snap-1");
  assert.match(report.manifest.data_snapshot_hash, /^[a-f0-9]{64}$/);
  assert.equal(report.manifest.failure_reasons[0].code, "TEST_FAILURE");
  assert.match(report.markdown, /不构成投资建议/);
});
