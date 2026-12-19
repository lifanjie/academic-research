"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { NorgesProvider, ATTRIBUTION } = require("../src/norges_provider.js");

test("norges provider maps USD/NOK and EUR/NOK SDMX observations with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const isUsd = String(url).includes("B.USD.NOK.SP");
    const value = isUsd ? "9.8416" : "11.3729";
    return {
      ok: true, status: 200, json: async () => ({
        data: {
          structure: {
            dimensions: {
              observation: [{ id: "TIME_PERIOD", values: [{ id: "2026-12-15" }, { id: "2026-12-14" }] }],
            },
          },
          dataSets: [{
            series: {
              "0:0:0:0": { observations: { "0": [value], "1": [value] } },
            },
          }],
        },
      }),
    };
  };
  const provider = new NorgesProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "norges");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/norges/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 2);
  assert.ok(requests.some((r) => r.url.includes("/EXR/B.USD.NOK.SP?")));
  assert.ok(requests.some((r) => r.url.includes("/EXR/B.EUR.NOK.SP?")));
  assert.ok(requests.every((r) => r.url.includes("format=sdmx-json")));
  assert.ok(requests.every((r) => r.url.includes("startPeriod=2024-12-16") && r.url.includes("endPeriod=2026-12-16")));
  assert.ok(requests.every((r) => r.headers["User-Agent"].includes("academic-research-data")));
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("NLOD"));
  const usd = result.data.rows.find((r) => r.indicator === "norges:usd_nok");
  assert.ok(usd);
  assert.equal(usd.period, "2026-12-15");
  assert.equal(usd.value, 9.8416);
  assert.equal(usd.unit, "NOK/美元");
  assert.equal(usd.attribution, ATTRIBUTION);
});

test("norges provider rejects unsupported capability and invalid JSON", async () => {
  const provider = new NorgesProvider({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ data: {} }) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "NORGES_INVALID_RESPONSE"
  );
});
