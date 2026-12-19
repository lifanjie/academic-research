"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EcbProvider, ATTRIBUTION } = require("../src/ecb_provider.js");

test("ecb provider maps EXR monthly CSV to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url) => {
    requests.push(String(url));
    if (String(url).includes("/FM/")) {
      const csv = [
        "COLLECTION,TIME_PERIOD,OBS_VALUE,TITLE",
        "E,2026-12-16,2.0,Deposit facility - date of changes (raw data) - Level",
        "E,2026-12-15,2.0,Deposit facility - date of changes (raw data) - Level",
      ].join("\n");
      return { ok: true, status: 200, text: async () => csv };
    }
    const m = /\/M\.([A-Z]+)\.EUR\.SP00\.A\?/.exec(String(url));
    const currency = m ? m[1] : "USD";
    const csv = [
      "TIME_PERIOD,OBS_VALUE,TITLE",
      `2026-01,1.1,US dollar/Euro ECB reference exchange rate ${currency}`,
      `2025-12,1.2,US dollar/Euro ECB reference exchange rate ${currency}`,
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new EcbProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "ecb");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/ecb/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 7);
  assert.ok(requests.some((url) => url.includes("/M.USD.EUR.SP00.A?")));
  assert.ok(requests.some((url) => url.includes("/M.CNY.EUR.SP00.A?")));
  assert.ok(requests.some((url) => url.includes("/FM/D.U2.EUR.4F.KR.DFR.LEV?")));
  assert.ok(requests.every((url) => url.includes("startPeriod=2024-12") && url.includes("endPeriod=2026-12")));
  assert.equal(result.data.count, 7);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("ECB"));
  const usd = result.data.rows.find((r) => r.indicator === "ecb:EUR:USD");
  assert.ok(usd);
  assert.equal(usd.period, "2026-01");
  assert.equal(usd.value, 1.1);
  assert.equal(usd.unit, "USD/欧元");
  assert.equal(usd.attribution, ATTRIBUTION);
  const exrRows = result.data.rows.filter((r) => r.indicator.startsWith("ecb:EUR:"));
  assert.ok(exrRows.every((r) => r.period === "2026-01"));
  const dfr = result.data.rows.find((r) => r.indicator === "ecb:deposit_facility_rate");
  assert.ok(dfr);
  assert.equal(dfr.period, "2026-12-16");
  assert.equal(dfr.value, 2.0);
  assert.equal(dfr.unit, "%");
  assert.equal(dfr.attribution, "European Central Bank (ECB), FM");
});

test("ecb provider rejects unsupported capability and HTTP errors", async () => {
  const provider = new EcbProvider({
    fetch: async () => ({ ok: false, status: 503, text: async () => "" }),
    now: () => Date.parse("2026-12-16T00:00:00Z"),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "ECB_HTTP_ERROR"
  );
});
