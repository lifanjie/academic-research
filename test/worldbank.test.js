"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { WorldBankProvider, ATTRIBUTION } = require("../src/worldbank_provider.js");

test("worldbank provider maps WDI API observations to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url) => {
    requests.push(String(url));
    const m = /\/indicator\/([^?]+)/.exec(String(url));
    const id = m ? decodeURIComponent(m[1]) : "unknown";
    const base = id.length;
    return {
      ok: true,
      status: 200,
      json: async () => [
        { page: 1, pages: 1, per_page: 10, total: 3 },
        [
          { date: "2025", value: 100 + base },
          { date: "2024", value: 90 + base },
          { date: "2023", value: null },
        ],
      ],
    };
  };
  const provider = new WorldBankProvider({ fetch: fetchStub });
  assert.equal(provider.name, "worldbank");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/worldbank/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { country: "CHN", limit: 2 });
  assert.equal(requests.length, 15);
  assert.ok(requests.every((url) => url.includes("api.worldbank.org/v2/country/CHN/indicator/")));
  assert.ok(requests.every((url) => url.includes("format=json")));
  assert.equal(result.source, "worldbank");
  assert.equal(result.data.count, 30);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("CC BY 4.0"));
  const first = result.data.rows.find((r) => r.indicator === "wb:CHN:gdp_growth" && r.period === "2025");
  assert.ok(first);
  assert.equal(first.unit, "%");
  assert.ok(first.value > 100);
  assert.equal(first.attribution, "World Bank, World Development Indicators (CC BY 4.0)");
  assert.equal(result.data.rows.filter((r) => r.indicator === "wb:CHN:gdp_growth").length, 2);
  const perCapita = result.data.rows.find((r) => r.indicator === "wb:CHN:gdp_per_capita_current_usd");
  assert.ok(perCapita);
  assert.equal(perCapita.unit, "美元/人");
  const urban = result.data.rows.find((r) => r.indicator === "wb:CHN:urban_population_pct");
  assert.ok(urban);
  assert.equal(urban.unit, "%");
  const perCapitaGrowth = result.data.rows.find((r) => r.indicator === "wb:CHN:gdp_per_capita_growth");
  assert.ok(perCapitaGrowth);
  const industry = result.data.rows.find((r) => r.indicator === "wb:CHN:industry_value_added_pct_gdp");
  assert.ok(industry);
  const services = result.data.rows.find((r) => r.indicator === "wb:CHN:services_value_added_pct_gdp");
  assert.ok(services);
  const ppp = result.data.rows.find((r) => r.indicator === "wb:CHN:gdp_per_capita_ppp_usd");
  assert.ok(ppp);
  assert.equal(ppp.unit, "国际元/人");
  const life = result.data.rows.find((r) => r.indicator === "wb:CHN:life_expectancy");
  assert.ok(life);
  assert.equal(life.unit, "年");
  const fertility = result.data.rows.find((r) => r.indicator === "wb:CHN:fertility_rate");
  assert.ok(fertility);
  assert.ok(result.data.rows.every((r) => r.period === "2025" || r.period === "2024"));
});

test("worldbank provider defaults to the configured five-country set", async () => {
  const requests = [];
  const fetchStub = async (url) => {
    requests.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => [
        { page: 1, pages: 1, per_page: 10, total: 1 },
        [{ date: "2025", value: 1.5 }],
      ],
    };
  };
  const provider = new WorldBankProvider({ fetch: fetchStub });
  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 75);
  assert.equal(result.data.count, 75);
  assert.deepEqual(result.data.countries, ["CHN", "USA", "JPN", "DEU", "IND"]);
  assert.equal(result.data.country, undefined);
  assert.ok(result.data.rows.some((r) => r.indicator === "wb:USA:gdp_growth"));
});

test("worldbank provider rejects unsupported capability, invalid country and HTTP errors", async () => {
  const provider = new WorldBankProvider({
    fetch: async () => ({ ok: false, status: 429, json: async () => ({}) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", { country: "CHINA" }),
    (err) => err.code === "INVALID_PARAM"
  );
  await assert.rejects(
    provider.fetch("macro", { country: "CHN" }),
    (err) => err.code === "WORLDBANK_HTTP_ERROR"
  );
});
