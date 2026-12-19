"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BocProvider, ATTRIBUTION } = require("../src/boc_provider.js");

test("boc provider maps Valet observations to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const m = /observations\/([A-Z0-9]+)\/json/.exec(String(url));
    const code = m ? m[1] : "FXUSDCAD";
    const value = code === "FXUSDCAD" ? "1.4418" : "3.25";
    const body = {
      seriesDetail: { [code]: { label: code } },
      observations: [
        { d: "2026-12-14", [code]: { v: value } },
        { d: "2026-12-11", [code]: { v: value } },
      ],
    };
    return { ok: true, status: 200, json: async () => body };
  };
  const provider = new BocProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "boc");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/boc/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 3);
  assert.ok(requests.some((r) => r.url.includes("/valet/observations/FXUSDCAD/json")));
  assert.ok(requests.some((r) => r.url.includes("/valet/observations/V39079/json")));
  assert.ok(requests.some((r) => r.url.includes("/valet/observations/V122514/json")));
  assert.ok(requests.every((r) => r.url.includes("start_date=2024-12-16") && r.url.includes("end_date=2026-12-16")));
  assert.ok(requests.every((r) => r.headers["User-Agent"].includes("academic-research-data")));
  assert.equal(result.data.count, 3);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Bank of Canada"));
  const fx = result.data.rows.find((r) => r.indicator === "boc:FXUSDCAD");
  assert.ok(fx);
  assert.equal(fx.period, "2026-12-14");
  assert.equal(fx.value, 1.4418);
  assert.equal(fx.unit, "加元/美元");
  assert.equal(fx.attribution, ATTRIBUTION);
});

test("boc provider rejects unsupported capability and invalid JSON", async () => {
  const provider = new BocProvider({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "BOC_INVALID_RESPONSE"
  );
});
