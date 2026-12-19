"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { DataProvider } = require("../src/provider");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router");

class FakeProvider extends DataProvider {
  constructor(name, rows) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/LICENSE.md" });
    this._rows = rows;
    this.calls = [];
  }
  capabilities() { return ["companyProfile"]; }
  async fetch(capability, params) {
    this.calls.push({ capability, params });
    return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } };
  }
}

const MAIN_ROW = {
  code: "sh600519", company_name: "贵州茅台酒股份有限公司", english_name: "Kweichow Moutai Co., Ltd.", former_names: null,
  short_name: "贵州茅台", b_share_code: null, b_share_name: null, h_share_code: null, h_share_name: null, indices: null,
  market: "上交所", industry: "酒、饮料和精制茶制造业", legal_representative: "张德芹", registered_capital_wan: 125619.78,
  founded_date: "1999-11-20", listed_date: "2001-08-27", website: "www.moutaichina.com", email: null, phone: null, fax: null,
  registered_address: null, office_address: null, postal_code: null, main_business: null, business_scope: null, company_intro: null,
};
// BaoStock fallback: only code/short_name/listed_date/industry populated; other 22 fields null.
const BACKUP_ROW = {
  code: "sh600519", company_name: null, english_name: null, former_names: null,
  short_name: "贵州茅台", b_share_code: null, b_share_name: null, h_share_code: null, h_share_name: null, indices: null,
  market: null, industry: "酒、饮料和精制茶制造业", legal_representative: null, registered_capital_wan: null,
  founded_date: null, listed_date: "2001-08-27", website: null, email: null, phone: null, fax: null,
  registered_address: null, office_address: null, postal_code: null, main_business: null, business_scope: null, company_intro: null,
};

test("companyProfile policy: crosscheck akshare<->baostock on 4 aligned fields; failover order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.companyProfile, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.companyProfile, ["code", "short_name", "listed_date", "industry"]);
  assert.deepEqual(policy.order.companyProfile, ["akshare", "baostock"]);
});

test("companyProfile crossCheck compares only code/short_name/listed_date/industry (nulls in other fields ignored)", async () => {
  const a = new FakeProvider("akshare", [MAIN_ROW]);
  const b = new FakeProvider("baostock", [BACKUP_ROW]);
  const router = new SourceRouter({ providers: [a, b], policy: loadSourcePolicy() });
  const res = await router.crossCheck("companyProfile", { code: "sh600519" }, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 1);
  assert.equal(res.compared_fields, 4);
  assert.equal(res.agreed_fields, 4);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
  assert.equal(a.calls.length, 1);
  assert.equal(b.calls.length, 1);
  assert.deepEqual(a.calls[0].params, { code: "sh600519" });
});

test("companyProfile crossCheck flags an industry mismatch explicitly", async () => {
  const a = new FakeProvider("akshare", [MAIN_ROW]);
  const b = new FakeProvider("baostock", [{ ...BACKUP_ROW, industry: "货币金融服务" }]);
  const router = new SourceRouter({ providers: [a, b], policy: loadSourcePolicy() });
  const res = await router.crossCheck("companyProfile", { code: "sh600519" }, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, false);
  assert.equal(res.discrepancies_count, 1);
  assert.equal(res.discrepancies[0].field, "industry");
  assert.equal(res.discrepancies[0].reason, "string_mismatch");
});
