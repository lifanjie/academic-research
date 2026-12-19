"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider.js");
const { loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 17, 4, 0, 0);

function makeBridge(industryRows) {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    if (request.action === "stock_basic") {
      return { ok: true, rows: [{ code: "sh.600519", code_name: "贵州茅台", ipoDate: "2001-08-27", outDate: "", type: "1", status: "1" }] };
    }
    if (request.action === "stock_industry") {
      return typeof industryRows === "function" ? industryRows(request) : { ok: true, rows: industryRows };
    }
    throw new Error(`unexpected action ${request.action}`);
  };
  return { calls, bridge };
}

test("baostock companyProfile maps industry from query_stock_industry (CSRC code prefix stripped), keeping short_name/listed_date", async () => {
  const { calls, bridge } = makeBridge([{ updateDate: "2026-12-14", code: "sh.600519", code_name: "贵州茅台", industry: "C15酒、饮料和精制茶制造业", industryClassification: "证监会行业分类" }]);
  const provider = new BaostockProvider({ bridge, now: NOW });
  const source = inspectSources().sources.find((s) => s.id === "baostock");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("companyProfile", { code: "sh600519" });
  assert.equal(res.source, "baostock");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.degraded, true);
  assert.ok(res.data.degraded_note.includes("query_stock_industry"));
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 26);
  const row = res.data.rows[0];
  assert.equal(row.code, "sh600519");
  assert.equal(row.short_name, "贵州茅台");
  assert.equal(row.listed_date, "2001-08-27");
  assert.equal(row.industry, "酒、饮料和精制茶制造业");
  assert.equal(row.company_name, null);
  assert.equal(row.registered_capital_wan, null);
  assert.deepEqual(calls.map((c) => c.action), ["stock_basic", "stock_industry"]);
  assert.deepEqual(calls[1].params, { code: "sh.600519" });

  const policy = loadSourcePolicy();
  assert.deepEqual(policy.order.companyProfile, ["akshare", "baostock"]);
});

test("baostock companyProfile industry: J66 prefix stripped for banks; non-matching/short code rows ignored", async () => {
  const { bridge } = makeBridge([
    { code: "sz.000001", industry: "J66货币金融服务", industryClassification: "证监会行业分类" },
  ]);
  const provider = new BaostockProvider({
    now: NOW,
    bridge: async (request) => {
      if (request.action === "stock_basic") return { ok: true, rows: [{ code: "sz.000001", code_name: "平安银行", ipoDate: "1991-04-03" }] };
      if (request.action === "stock_industry") return { ok: true, rows: [{ code: "sz.000001", industry: "J66货币金融服务" }, { code: "sh.600519", industry: "C15酒、饮料和精制茶制造业" }] };
      throw new Error("unexpected");
    },
  });
  const res = await provider.fetch("companyProfile", { code: "sz000001" });
  assert.equal(res.data.rows[0].industry, "货币金融服务");
  assert.equal(res.data.rows[0].short_name, "平安银行");
  void bridge;
});

test("baostock companyProfile industry: stock_industry failure does not block degraded short_name/listed_date", async () => {
  const { bridge } = makeBridge(() => ({ ok: false, error: { code: "BAOSTOCK_USAGE_LIMIT", message: "budget" } }));
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("companyProfile", { code: "sh600519" });
  assert.equal(res.data.count, 1);
  assert.equal(res.data.rows[0].short_name, "贵州茅台");
  assert.equal(res.data.rows[0].listed_date, "2001-08-27");
  assert.equal(res.data.rows[0].industry, null);
  assert.equal(res.data.degraded, true);
});
