"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

test("institution rating summary merges Sina rating counts and target ranking", async () => {
  const raw = [
    { "股票代码": "600519", "股票名称": "贵州茅台", "综合评级↑": "买入", "行业": null, "买入家数": 3, "增持家数": 2, "中性家数": 1, "减持家数": 0, "卖出家数": 0, "平均目标价": 1700, "平均目标涨幅": "12.50%", "最高目标价": "1900.00/24.3%", "最低目标价": "1500/5.2%", "评级机构数": 6 },
    { "股票代码": "000001", "股票名称": "平安银行", "综合评级↓": "增持", "行业": "银行", "买入家数": 2, "增持家数": 3, "中性家数": 4, "减持家数": 1, "卖出家数": 0, "平均目标价": "--", "平均目标涨幅": null, "最高目标价": null, "最低目标价": "暂无", "评级机构数": 9 },
    { "股票代码": "bad", "股票名称": "坏行" },
  ];
  const p = new AKShareProvider({ bridge: async ({ action }) => { assert.equal(action, "rating_summary"); return { ok: true, rows: raw }; } });
  const all = (await p.fetch("institutionRatingSummary", { limit: 50 })).data;
  assert.deepEqual(all.rows.map((r) => r.code), ["sz000001", "sh600519"]);
  const a = all.rows.find((r) => r.code === "sh600519");
  assert.deepEqual([a.rating, a.rating_buy_cnt, a.rating_inc_cnt, a.rating_hold_cnt, a.rating_dec_cnt, a.rating_sell_cnt, a.rating_cnt], ["买入", 3, 2, 1, 0, 0, 6]);
  assert.deepEqual([a.forecast_institution_count, a.avg_target_price, a.max_target_price, a.min_target_price, a.avg_target_upside], [6, 1700, 1900, 1500, 12.5]);
  const b = all.rows.find((r) => r.code === "sz000001");
  assert.deepEqual([b.rating, b.rating_cnt, b.avg_target_price, b.max_target_price, b.min_target_price, b.avg_target_upside], ["增持", 10, null, null, null, null]);
  assert.deepEqual(Object.keys(a).sort(), all.fields.slice().sort());
  const one = (await p.fetch("institutionRatingSummary", { code: "sh600519" })).data;
  assert.equal(one.count, 1);
  assert.equal(one.rows[0].code, "sh600519");
  await assert.rejects(p.fetch("institutionRatingSummary", { code: "XYZ" }), { code: "INVALID_PARAM" });
  await assert.rejects(p.fetch("notSupported", {}), { code: "CAPABILITY_NOT_SUPPORTED" });
});
