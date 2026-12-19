"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TreasuryProvider, ATTRIBUTION } = require("../src/treasury_provider.js");

test("treasury provider maps average interest rate rows to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url, options) => {
    requests.push({ url: String(url), headers: options.headers });
    if (String(url).includes("debt_to_penny")) {
      return {
        ok: true, status: 200, json: async () => ({
          data: [
            {
              record_date: "2026-12-11",
              tot_pub_debt_out_amt: "40808018192972.59",
              debt_held_public_amt: "33041154390218.56",
              intragov_hold_amt: "7766863802754.03",
            },
            {
              record_date: "2026-12-10",
              tot_pub_debt_out_amt: "40806765587446.26",
              debt_held_public_amt: "33040958290939.96",
              intragov_hold_amt: "7765807296506.30",
            },
          ],
        }),
      };
    }
    if (String(url).includes("daily-treasury-rates.csv")) {
      if (String(url).includes("daily_treasury_bill_rates")) {
        return {
          ok: true, status: 200, text: async () => [
            'Date,"4 WEEKS COUPON EQUIVALENT","13 WEEKS COUPON EQUIVALENT","26 WEEKS COUPON EQUIVALENT"',
            "12/15/2026,4.18,4.39,4.59",
            "12/14/2026,4.18,4.39,4.59",
          ].join("\n"),
        };
      }
      return {
        ok: true, status: 200, text: async () => [
          'Date,"3 Mo","2 Yr","10 Yr"',
          "12/15/2026,4.39,4.67,4.84",
          "12/14/2026,4.39,4.72,4.86",
        ].join("\n"),
      };
    }
    const body = {
      data: [
        { record_date: "2026-11-30", security_desc: "Treasury Bills", avg_interest_rate_amt: "4.101" },
        { record_date: "2026-10-31", security_desc: "Treasury Bills", avg_interest_rate_amt: "4.000" },
        { record_date: "2026-11-30", security_desc: "Treasury Notes", avg_interest_rate_amt: "3.451" },
        { record_date: "2026-11-30", security_desc: "Other", avg_interest_rate_amt: "9.999" },
      ],
    };
    return { ok: true, status: 200, json: async () => body };
  };
  const provider = new TreasuryProvider({ fetch: fetchStub });
  assert.equal(provider.name, "treasury");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/treasury/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 4);
  assert.ok(requests[0].url.includes("sort=-record_date"));
  assert.ok(requests[0].url.includes("page[size]=500"));
  assert.ok(requests[0].headers["User-Agent"].includes("academic-research-data"));
  assert.equal(result.data.count, 11);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Treasury"));
  const bills = result.data.rows.find((r) => r.indicator === "treasury:avg_interest_rate:treasury_bills");
  assert.ok(bills);
  assert.equal(bills.period, "2026-11-30");
  assert.equal(bills.value, 4.101);
  assert.equal(bills.unit, "%");
  assert.equal(bills.attribution, ATTRIBUTION);
  assert.ok(!result.data.rows.some((r) => r.indicator.includes("other")));
  const debt = result.data.rows.find((r) => r.indicator === "treasury:debt_to_penny:total_public_debt");
  assert.ok(debt);
  assert.equal(debt.period, "2026-12-11");
  assert.ok(debt.value > 4e13);
  assert.equal(debt.unit, "美元");
  const yield10 = result.data.rows.find((r) => r.indicator === "treasury:yield_curve:10y");
  assert.ok(yield10);
  assert.equal(yield10.period, "2026-12-15");
  assert.equal(yield10.value, 4.84);
  assert.equal(yield10.unit, "%");
  const bill13 = result.data.rows.find((r) => r.indicator === "treasury:bill_rate:13w");
  assert.ok(bill13);
  assert.equal(bill13.value, 4.39);
  assert.equal(bill13.unit, "%");
});

test("treasury provider rejects unsupported capability and invalid JSON", async () => {
  const provider = new TreasuryProvider({
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) }),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "TREASURY_INVALID_RESPONSE"
  );
});
