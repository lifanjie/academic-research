"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BoeProvider, ATTRIBUTION } = require("../src/boe_provider.js");

test("boe provider maps IADB Bank Rate and SONIA CSV rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const csv = [
      "DATE,IUDBEDR,IUDSOIA",
      "16 Dec 2026,4.0,4.1",
      "15 Dec 2026,3.75,3.9",
      "14 Dec 2026,,",
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new BoeProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "boe");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/boe/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes("SeriesCodes=IUDBEDR,IUDSOIA"));
  assert.ok(requests[0].url.includes("CSVF=TN"));
  assert.ok(requests[0].url.includes("UsingCodes=Y"));
  assert.ok(requests[0].url.includes("Datefrom=16%2FDec%2F2024"));
  assert.ok(requests[0].url.includes("Dateto=16%2FDec%2F2026"));
  assert.ok(requests[0].headers["User-Agent"].includes("academic-research-data"));
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows.length, 2);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Bank of England"));
  const row = result.data.rows[0];
  assert.equal(row.indicator, "boe:bank_rate");
  assert.equal(row.period, "2026-12-16");
  assert.equal(row.value, 4.0);
  assert.equal(row.unit, "%");
  assert.equal(row.attribution, ATTRIBUTION);
  const sonia = result.data.rows.find((r) => r.indicator === "boe:sonia");
  assert.ok(sonia);
  assert.equal(sonia.period, "2026-12-16");
  assert.equal(sonia.value, 4.1);
});

test("boe provider rejects unsupported capability and invalid response", async () => {
  const provider = new BoeProvider({
    fetch: async () => ({ ok: true, status: 200, text: async () => "<html>not csv</html>" }),
    now: () => Date.parse("2026-12-16T00:00:00Z"),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "BOE_INVALID_RESPONSE"
  );
});
