"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

test("etfProfile maps THS fund info key-value rows", async () => {
  const calls = [];
  const bridge = async (req) => {
    calls.push(req);
    return { ok: true, rows: [
      { "字段": "基金代码", "值": "510300" }, { "字段": "基金简称", "值": "300ETF" },
      { "字段": "基金类型", "值": "ETF" }, { "字段": "基金全称", "值": "华泰柏瑞沪深300ETF" },
      { "字段": "投资类型", "值": "指数型" }, { "字段": "基金经理", "值": "柳军" },
      { "字段": "成立日期", "值": "2012-05-04" }, { "字段": "成立规模", "值": "329.69亿份" },
      { "字段": "管理费", "值": "0.15%" }, { "字段": "托管费", "值": "0.05%" },
      { "字段": "基金管理人", "值": "华泰柏瑞基金管理有限公司" }, { "字段": "基金托管人", "值": "中国工商银行股份有限公司" },
      { "字段": "最高认购费", "值": "1.00%" }, { "字段": "最高申购费", "值": "0.50%" }, { "字段": "最高赎回费", "值": "0.50%" },
      { "字段": "业绩比较基准", "值": "沪深300指数" }, { "字段": "空值", "值": "" },
    ] };
  };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("etfProfile", { code: "sh510300" });
  assert.equal(calls[0].action, "fund_info_ths");
  assert.equal(calls[0].params.symbol, "510300");
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 16);
  const r = res.data.rows[0];
  assert.deepEqual([r.code, r.name, r.full_name, r.fund_type, r.invest_type, r.manager], ["sh510300", "300ETF", "华泰柏瑞沪深300ETF", "ETF", "指数型", "柳军"]);
  assert.deepEqual([r.establish_date, r.establish_size, r.management_fee, r.custody_fee], ["2012-05-04", "329.69亿份", 0.15, 0.05]);
  assert.deepEqual([r.max_subscription_fee, r.max_purchase_fee, r.max_redemption_fee], [1, 0.5, 0.5]);
  assert.deepEqual([r.management_company, r.trustee_institution, r.benchmark], ["华泰柏瑞基金管理有限公司", "中国工商银行股份有限公司", "沪深300指数"]);
  await assert.rejects(p.fetch("etfProfile", { code: "XYZ" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("notSupported", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});

test("etfProfile returns NO_DATA on empty key-values", async () => {
  const p = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(p.fetch("etfProfile", { code: "sh510300" }), (err) => err.code === "NO_DATA");
});
