"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { FedProvider, ATTRIBUTION } = require("../src/fed_provider.js");

test("fed provider maps H.15 federal funds rate monthly rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const csv = [
      '"Series Description","Federal funds effective rate","Prime rate"',
      '"Unit:","Percent:_Per_Year","Percent"',
      '"Multiplier:","1","1"',
      '"Currency:","NA","NA"',
      '"Unique Identifier:","H15/H15/RIFSPFF_N.M","H15/H15/RIFSPBLP_N.M"',
      '"Time Period","RIFSPFF_N.M","RIFSPBLP_N.M"',
      "2026-02,3.64,6.75",
      "2026-01,3.72,6.83",
      "2025-12,,6.83",
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new FedProvider({ fetch: fetchStub });
  assert.equal(provider.name, "fed");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/fed/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 1);
  assert.ok(requests[0].url.includes("rel=H15"));
  assert.ok(requests[0].url.includes("series=d7e27b7b09a3a7feae95b9c61781fcd8"));
  assert.ok(requests[0].url.includes("filetype=csv"));
  assert.ok(requests[0].headers["User-Agent"].includes("academic-research-data"));
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows.length, 1);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("public domain"));
  const row = result.data.rows[0];
  assert.equal(row.indicator, "fed:federal_funds_effective_rate");
  assert.equal(row.period, "2026-02");
  assert.equal(row.value, 3.64);
  assert.equal(row.unit, "%");
  assert.equal(row.attribution, ATTRIBUTION);
});

test("fed provider rejects unsupported capability and invalid CSV", async () => {
  const provider = new FedProvider({
    fetch: async () => ({ ok: true, status: 200, text: async () => "<html>not csv</html>" }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "FED_INVALID_RESPONSE"
  );
});
