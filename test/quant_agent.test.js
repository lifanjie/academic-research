"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { quantCatalog, runQuantTool, runAgentResearch, TOOLS } = require("../src/quant_agent.js");

test("quant agent catalog exposes read-only tools and factor metadata", () => {
  const catalog = quantCatalog();
  assert.deepEqual(catalog.tools, TOOLS);
  assert.equal(catalog.read_only, true);
  assert.ok(catalog.factors.some((x) => x.id === "momentum_5d"));
});

test("quant agent runs a trace and stops on a failed tool", async () => {
  const out = await runAgentResearch({ steps: [{ tool: "quant_catalog", args: {} }, { tool: "unknown", args: {} }, { tool: "quant_catalog", args: {} }] }, {});
  assert.equal(out.ok, true);
  assert.equal(out.data.completed, false);
  assert.equal(out.data.trace.length, 2);
  assert.equal(out.data.trace[1].ok, false);
});

test("quant agent exposes factor tool with the fixed envelope", async () => {
  const out = await runQuantTool("quant_factor", { as_of: "2026-12-22", codes: [], factorNames: ["momentum_5d"] });
  assert.equal(out.ok, true);
  assert.equal(out.endpoint, "quant.factor");
  assert.deepEqual(out.data, []);
});
