"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { SnbProvider, ATTRIBUTION } = require("../src/snb_provider.js");

function series(key, values) {
  return { metadata: { key }, values };
}

test("snb provider maps policy rate and USD/CHF series with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    if (String(url).includes("/snboffzisa/")) {
      return {
        ok: true, status: 200, json: async () => ({
          timeseries: [series("EPB@SNB.snboffzisa{LZ}", [
            { date: "2026-11", value: 0.0 },
            { date: "2026-10", value: 0.0 },
          ])],
        }),
      };
    }
    return {
      ok: true, status: 200, json: async () => ({
        timeseries: [series("EPB@SNB.devkum{M0,USD1}", [
          { date: "2026-11", value: 0.83117 },
          { date: "2026-10", value: 0.825 },
        ])],
      }),
    };
  };
  const provider = new SnbProvider({ fetch: fetchStub });
  assert.equal(provider.name, "snb");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/snb/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 2);
  assert.ok(requests.some((r) => r.url === "https://data.snb.ch/api/cube/snboffzisa/data/json/en"));
  assert.ok(requests.some((r) => r.url === "https://data.snb.ch/api/cube/devkum/data/json/en"));
  assert.ok(requests.every((r) => r.headers["User-Agent"].includes("academic-research-data")));
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Swiss National Bank"));
  const fx = result.data.rows.find((r) => r.indicator === "snb:exchange_rate:usd_chf");
  assert.ok(fx);
  assert.equal(fx.period, "2026-11");
  assert.equal(fx.value, 0.83117);
  assert.equal(fx.unit, "CHF/美元");
  assert.equal(fx.attribution, ATTRIBUTION);
});

test("snb provider rejects unsupported capability and missing series", async () => {
  const provider = new SnbProvider({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ timeseries: [] }) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "SNB_INVALID_RESPONSE"
  );
});
