"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SinaUsProvider, normalizeDshCode, toSinaCode } = require("../src/sina_us_provider.js");

const AAPL_LINE = 'var hq_str_gb_aapl="苹果,341.5000,-0.01,2026-12-23 23:17:17,-0.0400,342.4700,342.9600,340.3800,360.8300,242.3500,3090562,54135771,4962740152658,9.01,37.900000,0.00,0.00,0.00,0.00,14532181999,63,0.0000,0.00,0.00,,Dec 23 10:17AM EST,341.5400,0,1,2026,1057143279,0,0,0,0,341.5400,57053,1798016398";';
const DJI_LINE = 'var hq_str_gb_$dji="道琼斯,49873.9414,0.19,2026-12-23 23:17:03,92.7100,49840.1289,49997.8711,49835.5312,54744.3281,45057.2812,75432521,685355583,0,0.00,--,0.00,0.00,0.00,0.00,0,0,0.0000,0.00,0.0000,,Dec 23 10:16AM EST,49781.2305,0,1,2026";';

test("sina_us maps DSH codes to Sina gb symbols and parses quotes", async () => {
  let requested = "";
  const p = new SinaUsProvider({ fetchText: async (url) => { requested = url; return AAPL_LINE + "\n" + DJI_LINE; } });
  const res = await p.fetch("usSpot", { codes: "usAAPL,usDJI,usMISSING" });
  assert.equal(requested, "https://hq.sinajs.cn/list=gb_aapl,gb_$dji,gb_missing");
  assert.deepEqual(res.data.missing, ["usMISSING"]);
  assert.equal(res.source, "sina_us");
  const a = res.data.rows.find((r) => r.code === "usAAPL");
  assert.deepEqual([a.price, a.change_pct, a.change, a.prev_close, a.market_cap, a.volume], [341.5, -0.01, -0.04, 341.54, 49627.401527, 3090562]);
  const d = res.data.rows.find((r) => r.code === "usDJI");
  assert.deepEqual([d.price, d.change_pct, d.market_cap, d.time], [49873.9414, 0.19, null, "2026-12-23 23:17:03"]);
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.units.market_cap, "亿美元");
});

test("sina_us validates codes, rejects empty responses, and maps symbols", async () => {
  assert.equal(normalizeDshCode("AAPL"), "usAAPL");
  assert.equal(normalizeDshCode("usnvda"), "usNVDA");
  assert.equal(toSinaCode("usDJI"), "gb_$dji");
  assert.equal(toSinaCode("usIXIC"), "gb_ixic");
  assert.equal(toSinaCode("usINX"), "gb_$inx");
  const p = new SinaUsProvider({ fetchText: async () => "" });
  await assert.rejects(p.fetch("usSpot", { codes: "not a code" }), { code: "INVALID_PARAM" });
  await assert.rejects(p.fetch("usSpot", { codes: "usAAPL" }), { code: "SINA_US_NO_DATA" });
  await assert.rejects(p.fetch("quote", {}), { code: "CAPABILITY_NOT_SUPPORTED" });
});
