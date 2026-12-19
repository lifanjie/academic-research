"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BojProvider, ATTRIBUTION } = require("../src/boj_provider.js");

test("boj provider maps USD/JPY and call rate series with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    const m = /[?&]db=([A-Z0-9]+)/.exec(String(url));
    const db = m ? m[1] : "FM08";
    const code = db === "FM08" ? "FXERD04" : "STRDCLUCON";
    const values = db === "FM08" ? [157.5, 157.4, null] : [0.45, 0.45, null];
    return {
      ok: true, status: 200, json: async () => ({
        RESULTSET: [{
          SERIES_CODE: code,
          VALUES: {
            SURVEY_DATES: [20261215, 20261214, 20261213],
            VALUES: values,
          },
        }],
      }),
    };
  };
  const provider = new BojProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "boj");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/boj/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 2);
  assert.ok(requests.some((r) => r.url.includes("db=FM08") && r.url.includes("code=FXERD04")));
  assert.ok(requests.some((r) => r.url.includes("db=FM01") && r.url.includes("code=STRDCLUCON")));
  assert.ok(requests.every((r) => r.url.includes("startDate=202412") && r.url.includes("endDate=202612")));
  assert.ok(requests.every((r) => r.headers["User-Agent"].includes("academic-research-data")));
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Bank of Japan"));
  const fx = result.data.rows.find((r) => r.indicator === "boj:usd_jpy");
  assert.ok(fx);
  assert.equal(fx.period, "2026-12-15");
  assert.equal(fx.value, 157.5);
  assert.equal(fx.unit, "日元/美元");
  assert.equal(fx.attribution, ATTRIBUTION);
});

test("boj provider rejects unsupported capability and missing series", async () => {
  const provider = new BojProvider({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ RESULTSET: [] }) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "BOJ_INVALID_RESPONSE"
  );
});
