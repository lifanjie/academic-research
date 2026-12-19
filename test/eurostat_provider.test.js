"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EurostatProvider, ATTRIBUTION } = require("../src/eurostat_provider.js");

test("eurostat provider maps une_rt_m CSV rows to macro rows with attribution", async () => {
  const requests = [];
  const fetchStub = async (url) => {
    requests.push(String(url));
    if (String(url).includes("/nama_10_gdp/")) {
      const m = /A\.CP_MEUR\.B1GQ\.([A-Z0-9_]+)\?/.exec(String(url));
      const geo = m ? m[1] : "DE";
      const csv = [
        "DATAFLOW,LAST UPDATE,freq,unit,na_item,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
        `ESTAT:NAMA_10_GDP(1.0),09/12/26 23:00:00,A,CP_MEUR,B1GQ,${geo},2025,4254930.0,p,`,
        `ESTAT:NAMA_10_GDP(1.0),09/12/26 23:00:00,A,CP_MEUR,B1GQ,${geo},2024,4386940.0,p,`,
      ].join("\n");
      return { ok: true, status: 200, text: async () => csv };
    }
    if (String(url).includes("/prc_hicp_manr/")) {
      const m = /M\.RCH_A\.CP00\.([A-Z0-9_]+)\?/.exec(String(url));
      const geo = m ? m[1] : "DE";
      const csv = [
        "DATAFLOW,LAST UPDATE,freq,unit,coicop,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
        `ESTAT:PRC_HICP_MANR(1.0),06/02/26 23:00:00,M,RCH_A,CP00,${geo},2026-01,2.5,,`,
        `ESTAT:PRC_HICP_MANR(1.0),06/02/26 23:00:00,M,RCH_A,CP00,${geo},2025-12,2.4,,`,
      ].join("\n");
      return { ok: true, status: 200, text: async () => csv };
    }
    const m = /M\.SA\.TOTAL\.PC_ACT\.T\.([A-Z0-9_]+)\?/.exec(String(url));
    const geo = m ? m[1] : "DE";
    const csv = [
      "DATAFLOW,LAST UPDATE,freq,s_adj,age,unit,sex,geo,TIME_PERIOD,OBS_VALUE,OBS_FLAG,CONF_STATUS",
      `ESTAT:UNE_RT_M(1.0),02/12/26 11:00:00,M,SA,TOTAL,PC_ACT,T,${geo},2026-01,5.1,,`,
      `ESTAT:UNE_RT_M(1.0),02/12/26 11:00:00,M,SA,TOTAL,PC_ACT,T,${geo},2025-12,5.2,,`,
    ].join("\n");
    return { ok: true, status: 200, text: async () => csv };
  };
  const provider = new EurostatProvider({ fetch: fetchStub, now: () => Date.parse("2026-12-16T00:00:00Z") });
  assert.equal(provider.name, "eurostat");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/eurostat/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["macro"]);

  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests.length, 15);
  assert.ok(requests.every((url) => url.includes("format=SDMX-CSV")));
  assert.ok(requests.some((url) => url.includes("une_rt_m/") && url.includes("startPeriod=2024-12") && url.includes("endPeriod=2026-12")));
  assert.ok(requests.some((url) => url.includes("nama_10_gdp/") && url.includes("startPeriod=2002") && url.includes("endPeriod=2026")));
  assert.ok(requests.some((url) => url.includes("prc_hicp_manr/") && url.includes("M.RCH_A.CP00.DE?")));
  assert.ok(requests.some((url) => url.includes("M.SA.TOTAL.PC_ACT.T.EU27_2020?")));
  assert.equal(result.data.count, 15);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit", "indicator_name", "attribution"]);
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.meta.attribution, ATTRIBUTION);
  assert.ok(result.meta.disclaimer.includes("Eurostat"));
  const de = result.data.rows.find((r) => r.indicator === "eurostat:DE:unemployment_rate");
  assert.ok(de);
  assert.equal(de.period, "2026-01");
  assert.equal(de.value, 5.1);
  assert.equal(de.unit, "%");
  assert.equal(de.attribution, ATTRIBUTION);
  const gdp = result.data.rows.find((r) => r.indicator === "eurostat:DE:gdp_current_meur");
  assert.ok(gdp);
  assert.equal(gdp.period, "2025");
  assert.equal(gdp.value, 4254930);
  assert.equal(gdp.unit, "百万欧元");
  const hicp = result.data.rows.find((r) => r.indicator === "eurostat:DE:hicp_annual_rate");
  assert.ok(hicp);
  assert.equal(hicp.period, "2026-01");
  assert.equal(hicp.value, 2.5);
  assert.equal(hicp.unit, "%");
});

test("eurostat provider rejects unsupported capability and HTTP errors", async () => {
  const provider = new EurostatProvider({
    fetch: async () => ({ ok: false, status: 500, text: async () => "" }),
    now: () => Date.parse("2026-12-16T00:00:00Z"),
  });
  await assert.rejects(
    provider.fetch("quote", {}),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
  await assert.rejects(
    provider.fetch("macro", {}),
    (err) => err.code === "EUROSTAT_HTTP_ERROR"
  );
});
