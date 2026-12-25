"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("child_process");
const path = require("path");

test("factor catalog CLI returns discoverable metadata and filters", () => {
  const script = path.join(__dirname, "..", "tools", "quant_factor_catalog.js");
  const r = spawnSync(process.execPath, [script, "--domain", "valuation", "--json"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.ok(out.data.length >= 2);
  assert.ok(out.data.every((f) => f.domain === "valuation"));
  assert.equal(out.evidence.parameters.domain, "valuation");
});
