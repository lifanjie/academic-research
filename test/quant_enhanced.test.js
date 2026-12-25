"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildEnhanced, checkLicensed, CONFIG } = require("../src/quant_enhanced.js");

const base = { authorization: "open-licensed", authorization_ref: "licenses/akshare/LICENSE.md" };

test("enhanced feature package rejects unlicensed rows and declares blocked capabilities", () => {
  assert.equal(checkLicensed([{ authorization: "synthetic" }]).ok, false);
  assert.ok(CONFIG.blocked_capabilities.includes("bigOrderQueue"));
  assert.ok(CONFIG.blocked_capabilities.includes("northboundSector"));
});

test("enhanced feature package derives L2 and LHB features with provenance", () => {
  const out = buildEnhanced({ bigOrder: [{ ...base, code: "sh600519", date: "2026-12-24", buy_amount: 100, sell_amount: 40 }], lhb: [{ ...base, code: "sh600519", date: "2026-12-24", buy_amount: 50, sell_amount: 10 }] });
  assert.equal(out.ok, true);
  assert.equal(out.data.l2[0].net_amount, 60);
  assert.equal(out.data.lhb[0].net_buy, 40);
  assert.ok(out.evidence.formula_versions.enhanced);
});
