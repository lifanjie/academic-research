"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { RbaProvider, ATTRIBUTION } = require("../src/rba_provider.js");

test("rba provider maps Cash Rate Target CSV rows to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const csv = [
      "F1.1 INTEREST RATES AND YIELDS – MONEY MARKET",
      "Title,Cash Rate Target,Interbank Overnight Cash Rate",
      "Description,Cash Rate Target; monthly average,Interbank Overnight Cash Rate; monthly average",
      "Frequency,Monthly,Monthly",
      "Units,Per cent,Per cent",
      "Source,RBA,RBA",
      "Series ID,FIRMMCRT,FIRMMCRI",
      "31/10/2026,4.10,4.09",
      "30/09/2026,4.10,",
      "31/08/2026,4.10,4.08",
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new RbaProvider({ fetch: fetchStub });
  assert.equal(provider.name, "rba");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/rba/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://www.rba.gov.au/statistics/tables/csv/f1.1-data.csv");
  assert.ok(requests[0].headers["User-Agent"].includes("academic-research-data"));
  assert.equal(result.data.count, 1);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Reserve Bank of Australia"));
  const row = result.data.rows[0];
  assert.equal(row.indicator, "rba:cash_rate_target");
  assert.equal(row.period, "2026-10-31");
  assert.equal(row.value, 4.1);
  assert.equal(row.unit, "%");
  assert.equal(row.attribution, ATTRIBUTION);
});

test("rba provider rejects unsupported capability and invalid CSV", async () => {
  const provider = new RbaProvider({
    fetch: async () => ({ ok: true, status: 200, text: async () => "<html>not csv</html>" }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "RBA_INVALID_RESPONSE"
  );
});
