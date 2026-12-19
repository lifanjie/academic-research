"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { StatcanProvider } = require("../src/statcan_provider.js");
const { keyFor } = require("../index.js");

const ENDPOINT = "https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods";

function stubBody() {
  return [
    { status: "SUCCESS", object: { vectorId: 41690973, vectorDataPoint: [
      { refPer: "2026-09-01", value: 170.0, frequencyCode: 6 },
      { refPer: "2026-10-01", value: 170.4, frequencyCode: 6 },
      { refPer: "2026-11-01", value: 169.3, frequencyCode: 6 },
      { refPer: "2026-08-01", value: null, frequencyCode: 6 },
      { refPer: "2026-07-01", value: "", frequencyCode: 6 },
    ] } },
    { status: "SUCCESS", object: { vectorId: 2062815, vectorDataPoint: [
      { refPer: "2026-09-01", value: 6.5, frequencyCode: 6 },
      { refPer: "2026-10-01", value: 6.7, frequencyCode: 6 },
      { refPer: "2026-11-01", value: 6.4, frequencyCode: 6 },
    ] } },
  ];
}

test("statcan provider metadata and monthly vector mapping with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => stubBody() };
  };
  const provider = new StatcanProvider({ fetch: fetchStub });
  assert.equal(provider.name, "statcan");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/statcan/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 2 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, ENDPOINT);
  assert.equal(requests[0].options.method, "POST");
  assert.equal(requests[0].options.headers["Content-Type"], "application/json");
  assert.ok(requests[0].options.headers["User-Agent"].includes("academic-research-data"));
  assert.deepEqual(JSON.parse(requests[0].options.body), [
    { vectorId: 41690973, latestN: 2 }, { vectorId: 2062815, latestN: 2 },
  ]);
  assert.equal(result.source, "statcan");
  assert.equal(result.meta.data_status, "open-licensed");
  assert.ok(result.meta.disclaimer.includes("Statistics Canada Open Licence"));
  assert.ok(result.meta.disclaimer.includes("Source: Statistics Canada"));
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.data.count, 4);
  assert.deepEqual(result.data.rows.map((r) => [r.indicator, r.period, r.value]), [
    ["statcan:ca_cpi_all_items", "2026-11", 169.3],
    ["statcan:ca_cpi_all_items", "2026-10", 170.4],
    ["statcan:ca_unemployment_rate", "2026-11", 6.4],
    ["statcan:ca_unemployment_rate", "2026-10", 6.7],
  ]);
  const cpi = result.data.rows[0];
  assert.equal(cpi.unit, "指数（2002=100）");
  assert.equal(cpi.attribution, "Statistics Canada");
  assert.ok(cpi.indicator_name.includes("Consumer Price Index"));
  const ur = result.data.rows[2];
  assert.equal(ur.unit, "%");
  assert.ok(ur.indicator_name.includes("Unemployment rate"));
  assert.equal(keyFor("macro", {}, cpi), "statcan:ca_cpi_all_items|2026-11");
  assert.equal(keyFor("macro", {}, ur), "statcan:ca_unemployment_rate|2026-11");
});

test("statcan provider default/clamped limit, dedupe and non-monthly/invalid rows skipped", async () => {
  const bodies = [];
  const fetchStub = async (url, options) => {
    bodies.push(JSON.parse(options.body));
    return { ok: true, status: 200, json: async () => [
      { status: "SUCCESS", object: { vectorId: 41690973, vectorDataPoint: [
        { refPer: "2026-11-01", value: 169.3, frequencyCode: 6 },
        { refPer: "2026-11-01", value: 999, frequencyCode: 6 },
        { refPer: "2026-Q3", value: 1, frequencyCode: 6 },
        { refPer: "2026-09-01", value: 170.0, frequencyCode: 4 },
        { refPer: "2026-10-01", value: 170.4, frequencyCode: 6 },
      ] } },
      { status: "SUCCESS", object: { vectorId: 2062815, vectorDataPoint: [] } },
    ] };
  };
  const provider = new StatcanProvider({ fetch: fetchStub });
  let res = await provider.fetch("macro", {});
  assert.deepEqual(bodies[0], [{ vectorId: 41690973, latestN: 12 }, { vectorId: 2062815, latestN: 12 }]);
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.rows.map((r) => [r.period, r.value]), [["2026-11", 169.3], ["2026-10", 170.4]]);
  await provider.fetch("macro", { limit: 100 });
  assert.equal(bodies[1][0].latestN, 24, "limit 上限 24");
  await provider.fetch("macro", { limit: "abc" });
  assert.equal(bodies[2][0].latestN, 12, "非法 limit 回退默认 12");
});

test("statcan provider error mapping: unsupported capability, HTTP, network, timeout, invalid JSON, vector status", async () => {
  const okJson = (body) => ({ ok: true, status: 200, json: async () => body });
  const p = new StatcanProvider({ fetch: async () => okJson(stubBody()) });
  await assert.rejects(() => p.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => ({ ok: false, status: 503, json: async () => ({}) }) }).fetch("macro", {}), (err) => err.code === "STATCAN_HTTP_ERROR");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => { throw new Error("boom"); } }).fetch("macro", {}), (err) => err.code === "STATCAN_NETWORK_ERROR");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; } }).fetch("macro", {}), (err) => err.code === "STATCAN_TIMEOUT");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => ({ ok: true, status: 200, json: async () => { throw new Error("bad json"); } }) }).fetch("macro", {}), (err) => err.code === "STATCAN_INVALID_RESPONSE");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => okJson({ error: "x" }) }).fetch("macro", {}), (err) => err.code === "STATCAN_INVALID_RESPONSE");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => okJson([{ status: "FAILED", object: { vectorId: 41690973 } }]) }).fetch("macro", {}), (err) => err.code === "STATCAN_VECTOR_ERROR");
  await assert.rejects(() => new StatcanProvider({ fetch: async () => okJson([{ status: "SUCCESS", object: { vectorId: 41690973, vectorDataPoint: [] } }]) }).fetch("macro", {}), (err) => err.code === "STATCAN_VECTOR_ERROR");
});
