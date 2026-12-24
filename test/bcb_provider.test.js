"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { BcbProvider, SERIES } = require("../src/bcb_provider");
const { loadConfiguredProviders } = require("../src/provider_loader");

const BODIES = {
  "432": [
    { data: "24/12/2026", valor: "13.75" },
    { data: "23/12/2026", valor: "13.75" },
    { data: "25/12/2026", valor: "13.75" },
    { data: "27/01/2027", valor: "13.75" },
    { data: "bad-date", valor: "1" },
  ],
  "433": [
    { data: "01/10/2026", valor: "0.14" },
    { data: "01/11/2026", valor: "0.36" },
  ],
  "1": [
    { data: "23/12/2026", valor: "5.6568" },
    { data: "22/12/2026", valor: "5.6635" },
  ],
};

test("bcb provider maps SGS JSON rows, converts dd/mm/yyyy, drops future dates and limits per series", async () => {
  const calls = [];
  const provider = new BcbProvider({
    now: () => Date.UTC(2026, 11, 24),
    fetch: async (url, init) => {
      calls.push({ url, init });
      const code = /bcdata\.sgs\.(\d+)\/dados/.exec(url)[1];
      return { ok: true, status: 200, json: async () => BODIES[code] };
    },
  });
  const res = await provider.fetch("macro", { limit: 2 });
  assert.equal(calls.length, 3, "three series are requested serially");
  assert.deepEqual(calls.map((c) => /bcdata\.sgs\.(\d+)\/dados/.exec(c.url)[1]), ["432", "433", "1"]);
  assert.equal(calls[0].url, "https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=24/11/2026&dataFinal=24/12/2026");
  assert.equal(calls[1].url, "https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json&dataInicial=07/06/2026&dataFinal=24/12/2026");
  assert.equal(calls[2].url, "https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados?formato=json&dataInicial=24/11/2026&dataFinal=24/12/2026");
  assert.equal(calls[0].init.headers.Accept, "application/json");
  assert.match(calls[0].init.headers["User-Agent"], /academic-research/);
  assert.equal(res.source, "bcb");
  assert.equal(res.data.count, 6, "2 rows per series");
  assert.deepEqual(res.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.deepEqual(res.data.rows.slice(0, 2).map((r) => [r.indicator, r.period, r.value]), [
    ["bcb:selic_target_rate", "2026-12-24", 13.75],
    ["bcb:selic_target_rate", "2026-12-23", 13.75],
  ]);
  assert.ok(res.data.rows.every((r) => r.period <= "2026-12-24"), "future-dated source rows are dropped");
  assert.ok(res.data.rows.some((r) => r.indicator === "bcb:ipca_mom" && r.period === "2026-11-01" && r.value === 0.36));
  assert.ok(res.data.rows.some((r) => r.indicator === "bcb:usd_brl_sell" && r.value === 5.6568 && r.unit === "BRL/美元"));
  assert.equal(res.data.rows[0].attribution, "Banco Central do Brasil (BCB), SGS");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.match(res.meta.disclaimer, /ODbL/);
  assert.equal(SERIES.length, 3);
});

test("bcb provider maps error responses to ProviderError codes", async () => {
  const mk = (fetch) => new BcbProvider({ fetch, now: () => Date.UTC(2026, 11, 24) });
  await assert.rejects(mk(async () => ({ ok: false, status: 429 })).fetch("macro", {}), (e) => e.code === "BCB_HTTP_ERROR");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("bad"); } })).fetch("macro", {}), (e) => e.code === "BCB_INVALID_RESPONSE");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => ({ error: "unexpected" }) })).fetch("macro", {}), (e) => e.code === "BCB_INVALID_RESPONSE");
  await assert.rejects(mk(async () => { throw new Error("boom"); }).fetch("macro", {}), (e) => e.code === "BCB_NETWORK_ERROR");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => ([{ data: "27/01/2027", valor: "1" }]) })).fetch("macro", {}), (e) => e.code === "NO_DATA");
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => [] })).fetch("quote", {}), (e) => e.code === "CAPABILITY_NOT_SUPPORTED");
});

test("bcb source is enabled via provider loader with license ref", () => {
  const loaded = loadConfiguredProviders();
  assert.equal(loaded.ok, true, loaded.issues.map((i) => `${i.source}: ${i.message}`).join("; "));
  const provider = loaded.providers.find((p) => p.name === "bcb");
  assert.ok(provider, "bcb provider should be loaded");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/bcb/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);
});
