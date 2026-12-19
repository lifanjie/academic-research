"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { BisProvider, ATTRIBUTION, EXCHANGE_ATTRIBUTION, POLICY_ATTRIBUTION } = require("../src/bis_provider.js");

test("bis provider maps WS_XRU and WS_CBPOL CSV rows to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url) => {
    requests.push(String(url));
    if (String(url).includes("/WS_CBPOL/")) {
      const p = /WS_CBPOL\/1\.0\/M\.([A-Z]+)\?/.exec(String(url));
      const refArea = p ? p[1] : "CN";
      const csv = [
        "TIME_PERIOD,OBS_VALUE,TITLE",
        `2026-01,3.1,"Central bank policy rates - ${refArea} - Monthly - End of period"`,
        `2025-12,3.0,"Central bank policy rates - ${refArea} - Monthly - End of period"`,
      ].join("\n");
      return { ok: true, status: 200, text: async () => csv };
    }
    if (String(url).includes("/WS_LONG_CPI/")) {
      const csv = [
        "FREQ,REF_AREA,UNIT_MEASURE,TIME_PERIOD,OBS_VALUE",
        "A,CN,628,2026,132.8",
        "A,CN,628,2025,130.2",
      ].join("\n");
      return { ok: true, status: 200, text: async () => csv };
    }
    const m = /\/M\.([A-Z]+)\.([A-Z]+)\?/.exec(String(url));
    const refArea = m ? m[1] : "CN";
    const currency = m ? m[2] : "CNY";
    const csv = [
      "FREQ,REF_AREA,CURRENCY,COLLECTION,UNIT_MULT,DECIMALS,AVAILABILITY,TITLE,TIME_PERIOD,OBS_VALUE,OBS_STATUS,OBS_PRE_BREAK,OBS_CONF",
      `M,${refArea},${currency},E,0,6,A,"Exchange rates, test",2026-01,7.1,A,,F`,
      `M,${refArea},${currency},E,0,6,A,"Exchange rates, test",2025-12,7.2,A,,F`,
      `M,${refArea},${currency},A,0,6,A,"Exchange rates, test (average)",2026-01,7.0,A,,F`,
      `M,${refArea},${currency},A,0,6,A,"Exchange rates, test (average)",2025-12,7.05,A,,F`,
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new BisProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "bis");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/bis/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 17, "5 个汇率序列 + 7 个政策利率 + 5 个 CPI");
  assert.ok(requests.some((url) => url.includes("/M.CN.CNY?")));
  assert.ok(requests.some((url) => url.includes("/M.JP.JPY?")));
  assert.ok(requests.some((url) => url.includes("/M.NO.NOK?")), "挪威克朗序列用于 USD/NOK 月均等价校验");
  assert.ok(requests.some((url) => url.includes("/WS_CBPOL/1.0/M.CN?")));
  assert.ok(requests.some((url) => url.includes("/WS_CBPOL/1.0/M.CA?")), "加拿大政策利率用于与 BoC 隔夜目标利率对照");
  assert.ok(requests.some((url) => url.includes("/WS_CBPOL/1.0/M.CH?")), "瑞士政策利率用于与 SNB 政策利率对照");
  assert.ok(requests.some((url) => url.includes("/WS_LONG_CPI/1.0/A.CN.628?")));
  assert.ok(requests.some((url) => url.includes("startPeriod=2024-12") && url.includes("endPeriod=2026-12")));
  assert.ok(requests.some((url) => url.includes("startPeriod=2002") && url.includes("endPeriod=2026")));
  assert.equal(result.data.count, 22, "5 汇率序列 × (E 1 行 + A 1 行) + 7 政策利率 + 5 CPI");
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("BIS"));
  const cn = result.data.rows.find((r) => r.indicator === "bis:CN:usd_exchange_rate");
  assert.ok(cn);
  assert.equal(cn.period, "2026-01");
  assert.equal(cn.value, 7.1);
  assert.equal(cn.unit, "本币/美元");
  assert.equal(cn.attribution, EXCHANGE_ATTRIBUTION);
  const cnAvg = result.data.rows.find((r) => r.indicator === "bis:CN:usd_exchange_rate_avg");
  assert.ok(cnAvg, "平均口径使用独立 indicator，不覆盖期末值");
  assert.equal(cnAvg.period, "2026-01");
  assert.equal(cnAvg.value, 7.0);
  assert.equal(cnAvg.unit, "本币/美元");
  assert.equal(cnAvg.attribution, EXCHANGE_ATTRIBUTION);
  assert.match(cnAvg.indicator_name, /average/);
  const caPolicy = result.data.rows.find((r) => r.indicator === "bis:CA:policy_rate");
  assert.ok(caPolicy);
  assert.equal(caPolicy.value, 3.1);
  const chPolicy = result.data.rows.find((r) => r.indicator === "bis:CH:policy_rate");
  assert.ok(chPolicy, "瑞士政策利率用于 macro 等价校验");
  assert.equal(chPolicy.value, 3.1);
  assert.equal(chPolicy.unit, "%");
  const policy = result.data.rows.find((r) => r.indicator === "bis:CN:policy_rate");
  assert.ok(policy);
  assert.equal(policy.period, "2026-01");
  assert.equal(policy.value, 3.1);
  assert.equal(policy.unit, "%");
  assert.equal(policy.attribution, POLICY_ATTRIBUTION);
  const cpi = result.data.rows.find((r) => r.indicator === "bis:CN:cpi_index");
  assert.ok(cpi);
  assert.equal(cpi.period, "2026");
  assert.equal(cpi.value, 132.8);
  assert.equal(cpi.unit, "Index");
});

test("bis provider rejects unsupported capability and HTTP errors", async () => {
  const provider = new BisProvider({
    fetch: async () => ({ ok: false, status: 429, text: async () => "" }),
    now: () => Date.parse("2026-12-16T00:00:00Z"),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "BIS_HTTP_ERROR"
  );
});
