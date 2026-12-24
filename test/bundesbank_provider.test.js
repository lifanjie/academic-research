"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { BundesbankProvider } = require("../src/bundesbank_provider");
const { loadConfiguredProviders } = require("../src/provider_loader");

function sdmx(observations, dates) {
  return {
    data: {
      structure: { dimensions: { observation: [{ id: "TIME_PERIOD", values: dates.map((id) => ({ id })) }] } },
      dataSets: [{ series: { "0:0:0:0:0:0": { observations } } }],
    },
  };
}

test("bundesbank provider maps SDMX-JSON observations, skips empty cells, sorts desc and limits", async () => {
  const calls = [];
  const body = sdmx(
    { "0": [null, 1], "1": ["1.0704", 0], "2": ["", 0], "3": ["1.0678", 0], "4": ["1.0690", 0] },
    ["2026-12-19", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"],
  );
  const provider = new BundesbankProvider({
    now: () => Date.UTC(2026, 11, 24),
    fetch: async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => body }; },
  });
  const res = await provider.fetch("macro", { limit: 2 });
  assert.equal(
    calls[0].url,
    "https://api.statistiken.bundesbank.de/rest/data/BBEX3/D.USD.EUR.BB.AC.000?format=json&startPeriod=2026-11-24&endPeriod=2026-12-24",
  );
  assert.equal(calls[0].init.headers.Accept, "application/json");
  assert.match(calls[0].init.headers["User-Agent"], /academic-research/);
  assert.equal(res.source, "bundesbank");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.deepEqual(res.data.date_range, { start: "2026-11-24", end: "2026-12-24" });
  assert.deepEqual(res.data.rows.map((r) => [r.period, r.value]), [["2026-12-24", 1.069], ["2026-12-23", 1.0678]]);
  assert.equal(res.data.rows[0].indicator, "bundesbank:EUR:USD");
  assert.equal(res.data.rows[0].unit, "USD/欧元");
  assert.match(res.data.rows[0].indicator_name, /US dollar\/Euro/);
  assert.equal(res.data.rows[0].attribution, "Deutsche Bundesbank");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.meta.attribution, "Deutsche Bundesbank");
  assert.match(res.meta.disclaimer, /Source: Deutsche Bundesbank/);
});

test("bundesbank provider maps network/HTTP/JSON/shape errors to ProviderError codes", async () => {
  const mk = (fetch) => new BundesbankProvider({ fetch, now: () => Date.UTC(2026, 11, 24) });
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => sdmx({}, []) })).fetch("macro", {}), (e) => e.code === "NO_DATA");
  await assert.rejects(mk(async () => ({ ok: false, status: 503 })).fetch("macro", {}), (e) => e.code === "BUNDESBANK_HTTP_ERROR");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad json"); } })).fetch("macro", {}), (e) => e.code === "BUNDESBANK_INVALID_RESPONSE");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => ({ data: { dataSets: [{ series: {} }] } }) })).fetch("macro", {}), (e) => e.code === "BUNDESBANK_INVALID_RESPONSE");
  await assert.rejects(mk(async () => { throw new Error("boom"); }).fetch("macro", {}), (e) => e.code === "BUNDESBANK_NETWORK_ERROR");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => sdmx({}, []) })).fetch("kline", {}), (e) => e.code === "CAPABILITY_NOT_SUPPORTED");
});

test("bundesbank source is enabled via provider loader with license ref", () => {
  const loaded = loadConfiguredProviders();
  assert.equal(loaded.ok, true, loaded.issues.map((i) => `${i.source}: ${i.message}`).join("; "));
  const provider = loaded.providers.find((p) => p.name === "bundesbank");
  assert.ok(provider, "bundesbank provider should be loaded");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/bundesbank/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);
});
