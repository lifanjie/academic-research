"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const {
  COVERAGE_FILE, OUTPUTS, CLASSIFICATIONS, loadCoverage, summarizeCoverage, generateAll,
} = require("../tools/generate_coverage_docs.js");

const ROOT = path.resolve(__dirname, "..");

test("ashareapi coverage ledger classifies every field and validates mapped targets", () => {
  const doc = loadCoverage();
  const summary = summarizeCoverage(doc);
  assert.equal(summary.endpoints_total, doc.endpoints.length);
  assert.equal(summary.fields_total, summary.endpoints.reduce((a, e) => a + e.total, 0));
  assert.equal(summary.fields_total, CLASSIFICATIONS.reduce((a, k) => a + summary.classifications[k], 0));
  assert.equal(summary.external_fields, summary.fields_total - summary.classifications.platform);
  assert.equal(summary.external_non_mapped, summary.classifications.derived + summary.classifications.candidate + summary.classifications.unavailable);
  assert.equal(summary.external_raw_gaps, summary.classifications.candidate + summary.classifications.unavailable);
  assert.ok(summary.classifications.mapped > 0);
  assert.ok(summary.classifications.platform > 0, "platform/derived fields should not be counted as external gaps");
  for (const ep of doc.endpoints) {
    assert.ok(ep.slug && ep.path, "endpoint must have slug/path");
    for (const f of ep.fields) {
      assert.ok(CLASSIFICATIONS.includes(f.classification), `${ep.slug}/${f.name}: invalid classification`);
      if (f.classification === "mapped") {
        assert.ok(f.target && f.target.capability && f.target.field, `${ep.slug}/${f.name}: mapped without target`);
      }
    }
  }
});

test("generated coverage and source docs are in sync with the controlled ledger", () => {
  const { summary, files } = generateAll();
  for (const [key, target] of Object.entries(OUTPUTS)) {
    assert.equal(fs.readFileSync(target, "utf8"), files[key], `${path.relative(ROOT, target)} is stale; run npm run docs:coverage`);
  }
  assert.match(files.coverage, /自动生成/);
  assert.match(files.coverage, /请勿手改/);
  assert.match(files.coverage, /mapped/);
  assert.match(files.gaps, /待补源|原始缺口/);
  assert.match(files.sources, /已启用来源/);
  assert.match(files.sources, /已排除来源/);
  assert.ok(!files.sources.includes("待授权（7 个）"), "stale pending-source baseline must not reappear in generated source coverage");
  assert.ok(files.summary.includes(`"fields_total": ${summary.fields_total}`));
});

test("coverage docs CLI --check passes and the canonical ledger stays under config", () => {
  const cli = path.join(ROOT, "tools", "generate_coverage_docs.js");
  const r = spawnSync(process.execPath, [cli, "--check"], { encoding: "utf8", cwd: ROOT });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /覆盖\/来源文档一致/);
  assert.equal(path.dirname(COVERAGE_FILE), path.join(ROOT, "config"));
});

