"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

test("sectorFundFlow maps THS industry flow rows and converts 亿 to 元", async () => {
  const requests = [];
  const bridge = async (req) => {
    requests.push(req);
    return { ok: true, rows: [
      { "序号": 1, "行业": "医疗服务", "公司家数": 56, "行业指数": 17698.2, "阶段涨跌幅": "1.85%", "流入资金": 41.61, "流出资金": 40.33, "净额": 1.28 },
      { "序号": 2, "行业": "港口航运", "公司家数": 36, "行业指数": 1207.3, "阶段涨跌幅": "1.58%", "流入资金": 17.31, "流出资金": 16.99, "净额": 0.32 },
    ] };
  };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("sectorFundFlow", { period: "5日排行", limit: 1 });
  assert.equal(requests[0].action, "sector_fund_flow");
  assert.equal(requests[0].params.symbol, "5日排行");
  assert.equal(res.data.count, 1);
  assert.equal(res.data.period, "5日排行");
  assert.equal(res.data.fields.length, 11);
  const r = res.data.rows[0];
  assert.equal(r.name, "医疗服务");
  assert.equal(r.change_pct, 1.85);
  assert.equal(r.company_count, 56);
  assert.equal(r.inflow, 4161000000);
  assert.equal(r.outflow, 4033000000);
  assert.equal(r.net_inflow, 128000000);
  assert.equal(r.leader, null);
  assert.equal(r.leader_pct, null);
  assert.equal(r.leader_price, null);
  assert.equal(res.meta.data_status, "open-licensed");
  await assert.rejects(p.fetch("sectorFundFlow", { period: "无效" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("notSupported", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});

test("sectorFundFlow maps intraday leader fields", async () => {
  const bridge = async () => ({ ok: true, rows: [
    { "序号": 1, "行业": "软件开发", "行业指数": 1713.62, "行业-涨跌幅": "0.47", "流入资金": 0, "流出资金": 0, "净额": 0, "公司家数": 139, "领涨股": "新晨科技", "领涨股-涨跌幅": "6.43", "当前价": 11.58 },
  ] });
  const p = new AKShareProvider({ bridge });
  const r = (await p.fetch("sectorFundFlow", {})).data.rows[0];
  assert.equal(r.period, "即时");
  assert.equal(r.change_pct, 0.47);
  assert.equal(r.leader, "新晨科技");
  assert.equal(r.leader_pct, 6.43);
  assert.equal(r.leader_price, 11.58);
  assert.equal(r.inflow, 0);
});
