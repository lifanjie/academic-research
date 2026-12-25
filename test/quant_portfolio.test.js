"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { allocatePortfolio } = require("../src/quant_portfolio.js");

test("portfolio equal weight obeys single-name and sector caps", () => {
  const out = allocatePortfolio({ method: "equal_weight", max_weight: 0.4, sector_max: 0.6, assets: [{ code: "a", sector: "x" }, { code: "b", sector: "x" }, { code: "c", sector: "y" }] });
  assert.equal(out.ok, true);
  assert.ok(Math.abs(out.data.diagnostics.weight_sum - 1) < 1e-9);
  assert.ok(out.data.diagnostics.max_weight <= 0.4 + 1e-9);
  assert.ok(out.data.diagnostics.sector_totals.x <= 0.6 + 1e-9);
});

test("inverse volatility and risk budget methods are explicit", () => {
  const inv = allocatePortfolio({ method: "inverse_volatility", assets: [{ code: "a", volatility: 0.1 }, { code: "b", volatility: 0.2 }] });
  assert.ok(inv.data.weights[0].weight > inv.data.weights[1].weight);
  const risk = allocatePortfolio({ method: "risk_budget", risk_budget: { a: 2, b: 1 }, assets: [{ code: "a" }, { code: "b" }] });
  assert.ok(risk.data.weights[0].weight > risk.data.weights[1].weight);
});
