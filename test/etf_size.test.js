"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

test("etfSize estimates SSE ETF size from shares and THS previous nav", async () => {
  const calls = [];
  const bridge = async (req) => {
    calls.push(req.action);
    if (req.action === "etf_shares") {
      const date = req.params && req.params.date;
      if (date === "20261221") return { ok: true, rows: [
        { "基金代码": "510300", "基金简称": "300ETF", "ETF类型": "跨市", "统计日期": "2026-12-21", "基金份额": 64286587700 },
        { "基金代码": "510050", "基金简称": "50ETF", "ETF类型": "单市", "统计日期": "2026-12-21", "基金份额": 26708166800 },
      ] };
      return { ok: true, rows: [
        { "基金代码": "510300", "基金简称": "300ETF", "ETF类型": "跨市", "统计日期": "2026-12-22", "基金份额": 67333987700 },
        { "基金代码": "510050", "基金简称": "50ETF", "ETF类型": "单市", "统计日期": "2026-12-22", "基金份额": 26708166800 },
      ] };
    }
    if (req.action === "etf_spot_ths") return { ok: true, rows: [
      { "序号": 1, "基金代码": "510300", "基金名称": "华泰柏瑞沪深300ETF", "最新-交易日": "2026-12-23", "最新-单位净值": 4.0072, "前一日-单位净值": 4.0348, "当前-单位净值": 4.0072, "当前-累计净值": 1.8129, "前一日-累计净值": 1.8231, "增长值": -0.013, "增长率": -0.68, "赎回状态": "开放", "申购状态": "开放", "基金类型": "股票型", "查询日期": "2026-12-23" },
      { "序号": 2, "基金代码": "510050", "基金名称": "华夏上证50ETF", "最新-交易日": "2026-12-23", "最新-单位净值": 2.8402, "前一日-单位净值": 2.8408, "当前-单位净值": 2.8402, "当前-累计净值": 4.3674, "前一日-累计净值": 4.3681, "增长值": -0.001, "增长率": -0.02, "赎回状态": "开放", "申购状态": "开放", "基金类型": "股票型", "查询日期": "2026-12-23" },
    ] };
    if (req.action === "etf_spot") return { ok: true, rows: [
      { "代码": "sh510300", "名称": "300ETF", "最新价": 0, "昨收": 4.003, "今开": 0, "最高": 0, "最低": 0, "成交量": 0, "成交额": 707923522, "涨跌额": 0, "涨跌幅": 0, "买入": 4.002, "卖出": 4.004 },
    ] };
    return { ok: false };
  };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("etfSize", { date: "20261222", limit: 10 });
  assert.deepEqual(calls, ["etf_shares", "etf_spot_ths", "etf_spot", "etf_shares"]);
  assert.equal(res.data.count, 2);
  assert.equal(res.data.fields.length, 13);
  const r = res.data.rows.find((x) => x.code === "sh510300");
  assert.equal(r.trade_date, "2026-12-22");
  assert.equal(r.fund_shares, 67333987700);
  assert.equal(r.nav_basis, "prev");
  assert.equal(r.nav, 4.0348);
  assert.equal(r.etf_size, 271679173571.96);
  assert.equal(r.etf_size_yi, 2716.79);
  assert.equal(r.price, 4.003);
  assert.equal(r.discount_rate, -0.1048);
  assert.equal(r.shares_chg, 3047400000);
  assert.equal(r.shares_chg_ratio, 4.5258);
  assert.equal(r.turnover_rate, 0.2606);
  const one = await p.fetch("etfSize", { date: "20261222", code: "sh510300" });
  assert.equal(one.data.count, 1);
  assert.equal(one.data.rows[0].code, "sh510300");
  await assert.rejects(p.fetch("etfSize", { date: "bad" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("etfSize", { code: "XYZ" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(p.fetch("notSupported", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});

test("etfSize returns NO_DATA when no THS nav matches", async () => {
  const bridge = async (req) => req.action === "etf_shares" ? { ok: true, rows: [{ "基金代码": "510300", "基金简称": "300ETF", "统计日期": "2026-12-22", "基金份额": 1 }] } : { ok: true, rows: [] };
  const p = new AKShareProvider({ bridge });
  await assert.rejects(p.fetch("etfSize", { date: "20261222" }), (err) => err.code === "NO_DATA");
});
