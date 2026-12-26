"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { keyFor, SyntheticProvider } = require("../index.js");
const { CAPABILITY_CATALOG } = require("../src/catalog.js");

function keyPart(row, params, field) {
  for (const value of [row[field], params[field]]) {
    if (value !== undefined && value !== null && value !== "") return String(value);
  }
  return "";
}

test("keyFor follows every catalog key contract and never falls back to full-row JSON", async () => {
  const provider = new SyntheticProvider();
  for (const cap of CAPABILITY_CATALOG) {
    const params = cap.defaultParams || {};
    const res = await provider.fetch(cap.id, params);
    const rows = res && res.data && Array.isArray(res.data.rows) ? res.data.rows : [];
    if (!rows.length) continue;
    for (const row of rows) {
      let expected;
      if (cap.id === "sector") {
        // catalog key_description：code 优先，缺省时使用 name（旧的稳定键契约）。
        expected = keyPart(row, params, "code") || keyPart(row, params, "name");
      } else {
        expected = cap.key.split("|").map((field) => keyPart(row, params, field)).join("|");
      }
      const actual = keyFor(cap.id, params, row);
      assert.equal(actual, expected, `${cap.id}: key contract mismatch`);
      assert.ok(actual && !actual.startsWith("{"), `${cap.id}: key fell back to full-row JSON`);
    }
  }
});

test("keyFor: representative new capabilities use their declared composite keys", () => {
  assert.equal(keyFor("etfKlineHistory", { code: "sh510300" }, { time: "2026-12-16", close: 1 }), "sh510300|2026-12-16");
  assert.equal(keyFor("indexKline", { code: "sh000300" }, { time: "2026-12-16", close: 1 }), "sh000300|2026-12-16");
  assert.equal(keyFor("fundFlowMinute", { code: "sh600519" }, { time: "2026-12-16 09:31", main_net: 1 }), "sh600519|2026-12-16 09:31");
  assert.equal(keyFor("etfNavHistory", { code: "sh510300" }, { date: "2026-12-16", unit_nav: 1 }), "sh510300|2026-12-16");
  assert.equal(keyFor("lhbDetail", { date: "2026-12-16", code: "sh600000" }, {
    date: "2026-12-16", code: "sh600000", group_name: "涨幅偏离", seat_name: "营业部",
  }), "2026-12-16|sh600000|涨幅偏离|营业部");
  assert.equal(keyFor("bigOrderRank", {}, { date: "2026-12-16", rank: 0 }), "2026-12-16|0");
});
