"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { IMFProvider } = require("../src/imf_provider");
const { DataProvider } = require("../src/provider");
const { loadConfiguredProviders } = require("../src/provider_loader");

test("IMF provider maps public DataMapper response without an API key", async () => {
  const provider = new IMFProvider({ fetchImpl: async () => ({ ok: true, json: async () => ({ values: { NGDP_RPCH: { CHN: { "2025": 5.1, "2026": 4.8 }, USA: { "2026": 2.1 } } } }) }) });
  const result = await provider.fetch("macro", { imf_indicator: "NGDP_RPCH", countries: "CHN,USA", limit: 10 });
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.data.rows.length, 3);
  assert.equal(result.data.rows[0].attribution, "International Monetary Fund (IMF)");
  assert.match(result.data.rows[0].indicator, /^imf:NGDP_RPCH:/);
});

test("IMF provider extends DataProvider and passes the configured provider loader gate", () => {
  const provider = new IMFProvider();
  assert.ok(provider instanceof DataProvider);
  const loaded = loadConfiguredProviders();
  assert.equal(loaded.ok, true, loaded.issues.map((i) => `${i.source}: ${i.message}`).join("; "));
  assert.ok(loaded.providers.some((p) => p.name === "imf"));
});
