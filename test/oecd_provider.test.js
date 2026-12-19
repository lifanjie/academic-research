"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { OecdProvider, ATTRIBUTION } = require("../src/oecd_provider.js");

test("oecd provider maps CLI CSV rows to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const csv = [
      "REF_AREA,Reference area,TIME_PERIOD,OBS_VALUE,OBS_STATUS",
      "G20,G20,2026-01,100.4,A",
      "G20,G20,2025-12,100.3,A",
      "USA,United States,2026-01,99.8,A",
      "IND,India,2026-01,101.1,A",
      "OTHER,Other,2026-01,1.0,A",
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new OecdProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "oecd");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/oecd/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes("startPeriod=2025-01"));
  assert.ok(!requests[0].url.includes("endPeriod="));
  assert.ok(requests[0].url.includes("format=csvfilewithlabels"));
  assert.ok(requests[0].headers["User-Agent"].includes("academic-research-data"));
  assert.equal(result.data.count, 3);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("OECD"));
  const g20 = result.data.rows.find((r) => r.indicator === "oecd:G20:cli");
  assert.ok(g20);
  assert.equal(g20.period, "2026-01");
  assert.equal(g20.value, 100.4);
  assert.equal(g20.unit, "Index");
  assert.equal(g20.attribution, ATTRIBUTION);
});

test("oecd provider rejects unsupported capability and HTTP errors", async () => {
  const provider = new OecdProvider({
    fetch: async () => ({ ok: false, status: 500, text: async () => "" }),
    now: () => Date.parse("2026-12-16T00:00:00Z"),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "OECD_HTTP_ERROR"
  );
});
