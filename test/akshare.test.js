"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider, normalizeCode } = require("../src/akshare_provider.js");
const { validateProvider } = require("../src/provider_loader.js");
const { inspectSources } = require("../src/source_registry.js");

test("akshare provider maps Tencent history rows to quote units/fields and calls whitelist action", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { date: "2026-12-15", open: 1535, high: 1549.89, low: 1533.01, close: 1539.8, volume: 2760900, turnover: 0.0022, amount: 4262662500 },
        { date: "2026-12-14", open: 1520, high: 1530, low: 1510, close: 1525, volume: 3688700, turnover: 0.003, amount: 5667197700 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  assert.deepEqual(provider.capabilities(), ["quote", "kline", "finance", "fundFlow", "lhb", "lhbList", "macro", "news", "sector", "sectorFundFlow", "bigOrder", "bigOrderFlow", "bigOrderRank", "bigOrderHistory", "hot", "tradeCalendar", "technical", "shareholderCount", "topShareholders", "dividend", "suspension", "indexConstituent", "buyback", "blockTrade", "limitUp", "brokenBoard", "restrictedRelease", "ipoReview", "lhbAgency", "lhbActiveSeats", "lhbSeats", "lhbSeatRank", "researchReport", "chinaBondYield", "chinaUsYield", "lhbStockStats", "lhbTraderStats", "announcement", "limitDown", "strongPool", "previousLimitUp", "companyProfile", "businessComposition", "etfSpot", "convertibleBond", "convertibleBondTerms", "shareCapital", "valuation", "controllerHoldings", "aShareSpot", "conceptSummary", "boardIndex", "earningsForecast", "disclosureSchedule", "earningsExpress", "earningsReport", "equityPledge", "equityPledgeDetail", "managementHoldings", "managementHoldingsBse", "managementHoldingsThs", "institutionalResearch", "institutionalResearchDetail", "institutionalResearchObjects", "marginTrading", "marginSummary", "northboundFlow", "southboundFlow", "northboundHoldings", "northboundHoldingsDetail", "etfShares", "indexWeights", "newIpo", "southboundStockStats", "marketActivity", "highLowStats", "marketValuation", "marketPb", "indexPe", "indexPb", "marketDividendYield", "institutionRatings", "institutionRatingSummary", "profitForecast", "profitForecastNet", "esgRating", "fundHoldings", "fundHoldingsDetail", "buffettIndex", "equityBondSpread", "indexMembership", "indexList", "etfKlineHistory", "minute", "sectorList", "flash", "search", "stockList", "industryPe", "financeSheet", "financeRatios", "etfPcf", "financeIndicator", "etfThsSpot", "etfSize", "etfProfile", "etfHoldingsSummary", "financeKeyIndicator", "usKline", "futuresKline", "futuresSpot", "youziSeats", "dabanDaily", "dabanLadder", "lhbDetail", "bigOrderFlowFull", "indexKline", "etfHoldingsDetail", "etfNavHistory"]);
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  const source = inspectSources().sources.find((s) => s.id === "akshare");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const result = await provider.fetch("quote", { code: "sh600519", limit: 2 });
  assert.equal(result.source, "akshare");
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.data.code, "sh600519");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].close, 1539.8);
  assert.equal(result.data.rows[0].volume, 27609);
  assert.equal(result.data.rows[0].amount, 4262662500);
  assert.ok(Math.abs(result.data.rows[0].turnover - 0.22) < 1e-9);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "hist_tx");
  assert.equal(calls[0].params.symbol, "sh600519");
  assert.equal(calls[0].params.adjust, "");
});

test("akshare provider resamples daily qfq data to weekly bars and normalizes codes", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { date: "2026-12-01", open: 10, high: 12, low: 9, close: 11, volume: 1000000, turnover: 0.01, amount: 100000 },
        { date: "2026-12-02", open: 11, high: 13, low: 10, close: 12, volume: 2000000, turnover: 0.02, amount: 200000 },
        { date: "2026-12-07", open: 12, high: 15, low: 11, close: 14, volume: 3000000, turnover: 0.03, amount: 300000 },
        { date: "2026-12-08", open: 14, high: 16, low: 13, close: 15, volume: 4000000, turnover: 0.04, amount: 400000 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("kline", { code: "600519.SH", period: "week", count: 2 });
  assert.equal(requests[0].params.adjust, "qfq");
  assert.equal(result.data.period, "week");
  assert.equal(result.data.adj, "qfq");
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows.map((r) => r.date), ["2026-12-02", "2026-12-08"]);
  assert.equal(result.data.rows[0].open, 10);
  assert.equal(result.data.rows[0].high, 13);
  assert.equal(result.data.rows[0].low, 9);
  assert.equal(result.data.rows[0].close, 12);
  assert.equal(result.data.rows[0].volume, 30000);
  assert.equal(result.data.rows[0].amount, 300000);
  assert.equal(result.data.rows[1].high, 16);
  assert.equal(result.data.rows[1].close, 15);
  assert.deepEqual(normalizeCode("sh600519"), "sh600519");
  assert.deepEqual(normalizeCode("600519.SH"), "sh600519");
  assert.deepEqual(normalizeCode("000001"), "sz000001");
  assert.deepEqual(normalizeCode("920001"), "bj920001");
  assert.throws(() => normalizeCode("bad"), (err) => err.code === "INVALID_PARAM");
});

test("akshare provider wraps bridge errors and rejects unsupported capabilities", async () => {
  const bridge = async () => { throw new Error("python boom"); };
  const provider = new AKShareProvider({ bridge });
  await assert.rejects(
    provider.fetch("quote", { code: "sh600519" }),
    (err) => err.code === "AKSHARE_BRIDGE_ERROR" && /python boom/.test(err.message)
  );
  const okProvider = new AKShareProvider({ bridge: async () => ({ ok: true, rows: [] }) });
  await assert.rejects(
    okProvider.fetch("unknown", { code: "sh600519" }),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
});

test("akshare provider maps financial_abstract long rows to finance metrics and units", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { indicator: "营业总收入", period: "20260930", value: 1000 },
        { indicator: "营业总收入", period: "20260630", value: 900 },
        { indicator: "归母净利润", period: "20260930", value: 400 },
        { indicator: "净资产收益率(ROE)", period: "20260930", value: 12.5 },
        { indicator: "流动比率", period: "20260930", value: 2.1 },
        { indicator: "营业成本", period: "20260930", value: 600 },
        { indicator: "净利润", period: "20260930", value: 420 },
        { indicator: "每股净资产", period: "20260930", value: 25.5 },
        { indicator: "总资产报酬率(ROA)", period: "20260930", value: 8.8 },
        { indicator: "营业总收入增长率", period: "20260930", value: 1.8 },
        { indicator: "商誉", period: "20260930", value: null },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("finance", { code: "sh600519", limit: 2 });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].action, "financial_abstract");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(requests[0].params.periods, 2);
  assert.ok(requests[0].params.indicators.includes("营业总收入"));
  assert.ok(requests[0].params.indicators.includes("营业成本"));
  assert.ok(requests[0].params.indicators.includes("产权比率"));
  assert.ok(requests[0].params.indicators.includes("商誉"));
  assert.equal(result.data.count, 10);
  assert.deepEqual(result.data.fields, ["report_period", "metric", "value", "unit"]);
  assert.equal(result.data.rows[0].report_period, "2026-09-30");
  const byKey = Object.fromEntries(result.data.rows.map((r) => [`${r.report_period}|${r.metric}`, r]));
  assert.equal(byKey["2026-09-30|total_revenue"].value, 1000);
  assert.equal(byKey["2026-09-30|total_revenue"].unit, "元");
  assert.equal(byKey["2026-09-30|net_profit"].value, 400);
  assert.equal(byKey["2026-09-30|roe"].value, 12.5);
  assert.equal(byKey["2026-09-30|roe"].unit, "%");
  assert.equal(byKey["2026-09-30|current_ratio"].unit, "倍");
  assert.equal(byKey["2026-06-30|total_revenue"].value, 900);
  assert.equal(byKey["2026-09-30|operating_cost"].value, 600);
  assert.equal(byKey["2026-09-30|operating_cost"].unit, "元");
  assert.equal(byKey["2026-09-30|net_profit_total"].value, 420);
  assert.equal(byKey["2026-09-30|bvps"].value, 25.5);
  assert.equal(byKey["2026-09-30|bvps"].unit, "元");
  assert.equal(byKey["2026-09-30|roa"].value, 8.8);
  assert.equal(byKey["2026-09-30|roa"].unit, "%");
  assert.equal(byKey["2026-09-30|revenue_growth"].value, 1.8);
  assert.equal(byKey["2026-09-30|revenue_growth"].unit, "%");
  assert.equal(byKey["2026-09-30|goodwill"], undefined);
});

test("akshare provider maps individual fund-flow rows to yuan nets and extras", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-14", "收盘价": 1539.8, "涨跌幅": -0.14,
          "主力净流入-净额": -332713760, "主力净流入-净占比": -7.81,
          "超大单净流入-净额": 2422128, "超大单净流入-净占比": 0.06,
          "大单净流入-净额": -335135888, "大单净流入-净占比": -7.86,
          "中单净流入-净额": 332982240, "中单净流入-净占比": 7.81,
          "小单净流入-净额": -268490, "小单净流入-净占比": -0.01,
        },
        {
          "日期": "2026-12-15", "收盘价": 1525, "涨跌幅": -0.96,
          "主力净流入-净额": -88531136, "主力净流入-净占比": -1.56,
          "超大单净流入-净额": 7590640, "超大单净流入-净占比": 0.13,
          "大单净流入-净额": -96121776, "大单净流入-净占比": -1.7,
          "中单净流入-净额": 88890256, "中单净流入-净占比": 1.57,
          "小单净流入-净额": -359134, "小单净流入-净占比": -0.01,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("fundFlow", { code: "sh600519", limit: 2 });
  assert.equal(requests[0].action, "fund_flow_individual");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(requests[0].params.market, "sh");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].main_net, -88531136);
  assert.equal(result.data.rows[0].small_net, -359134);
  assert.equal(result.data.rows[0].medium_net, 88890256);
  assert.equal(result.data.rows[0].large_net, -96121776);
  assert.equal(result.data.rows[0].super_large_net, 7590640);
  assert.equal(result.data.rows[0].close, 1525);
  assert.equal(result.data.rows[0].pct_change, -0.96);
  assert.equal(result.data.rows[0].main_net_ratio, -1.56);
  assert.equal(result.data.rows[0].retail_net, 88531122);
  assert.equal(result.data.rows[0].total_net, -14);
  assert.equal(result.data.rows[0].main_net_5d, null);
  assert.equal(result.data.rows[1].date, "2026-12-14");
});

test("akshare provider maps lhb_detail rows to project lhb fields and code/date formats", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "代码": "000158", "名称": "常山北明", "上榜日": "2026-12-15", "解读": "主力做T，成功率17.15%",
          "收盘价": 22.66, "涨跌幅": -10.0079, "龙虎榜净买额": -308956931.45,
          "龙虎榜买入额": 477118854.64, "龙虎榜卖出额": 786075786.09, "龙虎榜成交额": 1263194640.73,
          "市场总成交额": 4836915886, "净买额占总成交比": -6.3874778626,
          "成交额占总成交比": 26.1157041078, "换手率": 12.9453, "流通市值": 36043984995.7,
          "上榜原因": "日跌幅偏离值达到7%的前5只证券", "上榜后1日": null,
          "上榜后2日": null, "上榜后5日": null, "上榜后10日": null,
        },
        {
          "代码": "600519", "名称": "贵州茅台", "上榜日": "2026-12-14", "解读": "示例",
          "收盘价": 1539.8, "涨跌幅": 1.2, "龙虎榜净买额": 123456.78,
          "龙虎榜买入额": 200000, "龙虎榜卖出额": 76543.22, "龙虎榜成交额": 276543.22,
          "市场总成交额": 4262662500, "净买额占总成交比": 0.01,
          "成交额占总成交比": 0.006, "换手率": 0.22, "流通市值": 2000000000000,
          "上榜原因": "日涨幅偏离值达到7%的前5只证券", "上榜后1日": 1.1,
          "上榜后2日": null, "上榜后5日": null, "上榜后10日": null,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("lhb", { date: "2026-12-15", limit: 5 });
  assert.equal(requests[0].action, "lhb_detail");
  assert.equal(requests[0].params.start_date, "20261215");
  assert.equal(requests[0].params.end_date, "20261215");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz000158");
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].name, "常山北明");
  assert.equal(result.data.rows[0].net_buy, -308956931.45);
  assert.match(result.data.rows[0].reason, /跌幅偏离值/);
  assert.equal(result.data.rows[0].lhb_buy, 477118854.64);
  assert.equal(result.data.rows[0].turnover_rate, 12.9453);
  assert.equal(result.data.rows[1].code, "sh600519");
  assert.equal(result.data.rows[1].after_1d, 1.1);
  assert.deepEqual(result.data.date_range, { start: "20261215", end: "20261215" });
});

test("akshare provider maps GDP/CPI/PMI/PPI/money supply/new credit macro rows with parsed periods and latest limit", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      gdp: {
        rows: [
          { "季度": "2026年第1-2季度", "国内生产总值-绝对值": 100, "国内生产总值-同比增长": 5.0 },
          { "季度": "2026年第1季度", "国内生产总值-绝对值": 50, "国内生产总值-同比增长": 4.8 },
          { "季度": "2025年第1-4季度", "国内生产总值-绝对值": 90, "国内生产总值-同比增长": 4.6 },
        ],
      },
      cpi: {
        rows: [
          { "月份": "2026年11月份", "全国-同比增长": 0.5, "全国-环比增长": 0.1 },
          { "月份": "2026年10月份", "全国-同比增长": 0.4, "全国-环比增长": 0.0 },
        ],
      },
      pmi: {
        rows: [
          { "月份": "2026年11月份", "制造业-指数": 49.4, "制造业-同比增长": 0.40650407, "非制造业-指数": 49.7, "非制造业-同比增长": 0.4040404 },
          { "月份": "2026年10月份", "制造业-指数": 49.3, "制造业-同比增长": 0.6122449, "非制造业-指数": 49.7, "非制造业-同比增长": -0.79840319 },
        ],
      },
      ppi: {
        rows: [
          { "月份": "2026年11月份", "当月": 105.3, "当月同比增长": 5.3, "累计": 102.9 },
          { "月份": "2026年10月份", "当月": 105.7, "当月同比增长": 5.7, "累计": 102.7 },
        ],
      },
      money_supply: {
        rows: [
          {
            "月份": "2026年11月份",
            "货币和准货币(M2)-数量(亿元)": 3610439.85, "货币和准货币(M2)-同比增长": 7.1, "货币和准货币(M2)-环比增长": 0.55,
            "货币(M1)-数量(亿元)": 1176742.12, "货币(M1)-同比增长": 4.2, "货币(M1)-环比增长": 0.66,
            "流通中的现金(M0)-数量(亿元)": 151276.12, "流通中的现金(M0)-同比增长": 10.1, "流通中的现金(M0)-环比增长": 0.87,
          },
          {
            "月份": "2026年10月份",
            "货币和准货币(M2)-数量(亿元)": 3590550.61, "货币和准货币(M2)-同比增长": 7.0, "货币和准货币(M2)-环比增长": -0.15,
            "货币(M1)-数量(亿元)": 1168959.97, "货币(M1)-同比增长": 4.4, "货币(M1)-环比增长": 0.11,
            "流通中的现金(M0)-数量(亿元)": 149971.13, "流通中的现金(M0)-同比增长": 10.7, "流通中的现金(M0)-环比增长": -0.13,
          },
        ],
      },
      new_credit: {
        rows: [
          { "月份": "2026年11月份", "当月": 713.0, "当月-同比增长": -82.59, "当月-环比增长": 112.19, "累计": 109862.0, "累计-同比增长": -26.43 },
          { "月份": "2026年10月份", "当月": -5846.0, "当月-同比增长": -3696.1, "当月-环比增长": -145.9, "累计": 109149.0, "累计-同比增长": -24.85 },
        ],
      },
      lpr: {
        rows: [
          { "日期": "2026-11-20T00:00:00.000", "1年期LPR": 3.0, "5年期以上LPR": 3.5 },
          { "日期": "2026-10-20T00:00:00.000", "1年期LPR": 3.0, "5年期以上LPR": 3.5 },
        ],
      },
      fiscal_revenue: {
        rows: [
          { "月份": "2026年10月份", "当月": 23379.0, "当月-同比增长": 3.38286018, "当月-环比增长": 49.30072163, "累计": 195671.0, "累计-同比增长": 4.9 },
          { "月份": "2026年09月份", "当月": 15659.0, "当月-同比增长": -0.12118893, "当月-环比增长": 21.04042668, "累计": 172292.0, "累计-同比增长": 5.1 },
        ],
      },
      tax_receipts: {
        rows: [
          { "季度": "2026年第1-3季度", "税收收入合计": 140706.0, "较上年同期": 6.1, "季度环比": -0.1320705 },
          { "季度": "2026年第1-2季度", "税收收入合计": 97865.0, "较上年同期": 5.3, "季度环比": 0.01762705 },
        ],
      },
      fixed_asset_investment: {
        rows: [
          { "月份": "2026年11月份", "当月": 30283.0, "同比增长": -13.78, "环比增长": -1.39, "自年初累计": 395107.0 },
          { "月份": "2026年10月份", "当月": 30709.0, "同比增长": -17.84, "环比增长": -25.14, "自年初累计": 364824.0 },
        ],
      },
      retail_sales: {
        rows: [
          { "月份": "2026年11月份", "当月": 44096.0, "同比增长": 0.5, "环比增长": -5.09335486, "累计": 460560.0, "累计-同比增长": 1.0 },
          { "月份": "2026年10月份", "当月": 46462.5, "同比增长": 0.4, "环比增长": 9.49743711, "累计": 416463.8, "累计-同比增长": 1.0 },
        ],
      },
      industrial_value_added: {
        rows: [
          { "月份": "2026年11月份", "同比增长": 4.6, "累计增长": 5.2, "发布时间": "2026-11-01T00:00:00.000" },
          { "月份": "2026年10月份", "同比增长": 4.8, "累计增长": 5.3, "发布时间": "2026-10-01T00:00:00.000" },
        ],
      },
      errors: {},
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(requests[0].action, "macro_basic");
  assert.equal(result.data.count, 46);
  assert.deepEqual(result.data.fields, ["indicator", "period", "value", "unit"]);
  const byKey = Object.fromEntries(result.data.rows.map((r) => [`${r.indicator}|${r.period}`, r]));
  assert.equal(byKey["gdp_absolute|2026-Q2"].value, 100);
  assert.equal(byKey["gdp_absolute|2026-Q2"].unit, "亿元");
  assert.equal(byKey["gdp_yoy|2026-Q2"].value, 5.0);
  assert.equal(byKey["gdp_yoy|2026-Q2"].unit, "%");
  assert.equal(byKey["cpi_yoy|2026-11"].value, 0.5);
  assert.equal(byKey["cpi_mom|2026-11"].value, 0.1);
  assert.equal(byKey["pmi_manufacturing|2026-11"].value, 49.4);
  assert.equal(byKey["pmi_manufacturing|2026-11"].unit, "指数");
  assert.equal(byKey["pmi_non_manufacturing|2026-11"].value, 49.7);
  assert.equal(byKey["pmi_non_manufacturing_yoy|2026-11"].value, 0.4040404);
  assert.equal(byKey["ppi|2026-11"].value, 105.3);
  assert.equal(byKey["ppi_yoy|2026-11"].value, 5.3);
  assert.equal(byKey["ppi_yoy|2026-11"].unit, "%");
  assert.equal(byKey["m2|2026-11"].value, 3610439.85);
  assert.equal(byKey["m2|2026-11"].unit, "亿元");
  assert.equal(byKey["m2_yoy|2026-11"].value, 7.1);
  assert.equal(byKey["m1_mom|2026-11"].value, 0.66);
  assert.equal(byKey["m0_yoy|2026-11"].value, 10.1);
  assert.equal(byKey["new_credit|2026-11"].value, 713.0);
  assert.equal(byKey["new_credit_cumulative|2026-11"].value, 109862.0);
  assert.equal(byKey["new_credit_cumulative_yoy|2026-11"].value, -26.43);
  assert.equal(byKey["new_credit_cumulative_yoy|2026-11"].unit, "%");
  assert.equal(byKey["lpr_1y|2026-11-20"].value, 3.0);
  assert.equal(byKey["lpr_1y|2026-11-20"].unit, "%");
  assert.equal(byKey["lpr_5y|2026-11-20"].value, 3.5);
  assert.equal(byKey["fiscal_revenue|2026-10"].value, 23379.0);
  assert.equal(byKey["fiscal_revenue|2026-10"].unit, "亿元");
  assert.equal(byKey["fiscal_revenue_yoy|2026-10"].value, 3.38286018);
  assert.equal(byKey["fiscal_revenue_cumulative_yoy|2026-10"].value, 4.9);
  assert.equal(byKey["tax_revenue|2026-Q3"].value, 140706.0);
  assert.equal(byKey["tax_revenue|2026-Q3"].unit, "亿元");
  assert.equal(byKey["tax_revenue_yoy|2026-Q3"].value, 6.1);
  assert.equal(byKey["fixed_asset_investment|2026-11"].value, 30283.0);
  assert.equal(byKey["fixed_asset_investment_yoy|2026-11"].value, -13.78);
  assert.equal(byKey["retail_sales|2026-11"].value, 44096.0);
  assert.equal(byKey["retail_sales_cumulative_yoy|2026-11"].value, 1.0);
  assert.equal(byKey["industrial_value_added_yoy|2026-11"].value, 4.6);
  assert.equal(byKey["industrial_value_added_cumulative_yoy|2026-11"].value, 5.2);
  assert.equal(result.data.warnings, undefined);
});

test("akshare provider keeps partial macro rows and surfaces per-indicator errors", async () => {
  const bridge = async () => ({
    ok: true,
    gdp: {
      rows: [
        { "季度": "2026年第1季度", "国内生产总值-绝对值": 50, "国内生产总值-同比增长": 4.8 },
      ],
    },
    cpi: { rows: [] },
    pmi: { rows: [] },
    ppi: { rows: [] },
    money_supply: { rows: [] },
    new_credit: { rows: [] },
    errors: { ppi: "TimeoutError: read timed out", new_credit: "ConnectionError: reset" },
  });
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("macro", { limit: 1 });
  assert.equal(result.data.count, 2);
  assert.ok(result.data.rows.every((r) => r.indicator.startsWith("gdp_")));
  assert.deepEqual(result.data.warnings, [
    "ppi: TimeoutError: read timed out",
    "new_credit: ConnectionError: reset",
  ]);
});

test("akshare provider maps global news rows to ISO time plus summary and applies limit", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "标题": "纳指、道指年内转跌",
          "摘要": "【纳指、道指年内转跌】纳指、道指年内转跌。",
          "发布时间": "2026-12-16 02:51:54",
          "链接": "https://finance.eastmoney.com/a/202612163956175417.html",
        },
        {
          "标题": "美联储威廉姆斯：预计人工智能建设将持续推进",
          "摘要": "美联储威廉姆斯表示。",
          "发布时间": "2026-12-16 02:36:54",
          "链接": "https://finance.eastmoney.com/a/202612163956175283.html",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("news", { limit: 1 });
  assert.equal(requests[0].action, "global_news");
  assert.equal(result.data.count, 1);
  assert.deepEqual(result.data.fields, ["time", "title", "source", "url", "summary"]);
  assert.equal(result.data.rows[0].time, "2026-12-16T02:51:54+08:00");
  assert.equal(result.data.rows[0].title, "纳指、道指年内转跌");
  assert.equal(result.data.rows[0].source, "eastmoney");
  assert.match(result.data.rows[0].url, /^https:\/\/finance\.eastmoney\.com/);
  assert.ok(result.data.rows[0].summary.includes("纳指"));
});

test("akshare provider maps THS sector summary to sector fields and code map", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      summary: {
        rows: [
          {
            "板块": "电机", "涨跌幅": 3.42, "净流入": 2.68, "总成交额": 65.87,
            "上涨家数": 24, "下跌家数": 2, "均价": 18.06,
            "领涨股": "华阳智能", "领涨股-最新价": 62.92, "领涨股-涨跌幅": 20.01,
          },
          {
            "板块": "燃气", "涨跌幅": 2.59, "净流入": -0.62, "总成交额": 47.99,
            "上涨家数": 24, "下跌家数": 3, "均价": 8.12,
            "领涨股": "德龙汇能", "领涨股-最新价": 20.53, "领涨股-涨跌幅": 10.02,
          },
        ],
      },
      names: {
        rows: [
          { name: "电机", code: "881121" },
          { name: "燃气", code: "881273" },
        ],
      },
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("sector", { limit: 1 });
  assert.equal(requests[0].action, "sector_summary");
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows[0].code, "881121");
  assert.equal(result.data.rows[0].name, "电机");
  assert.equal(result.data.rows[0].change_pct, 3.42);
  assert.ok(Math.abs(result.data.rows[0].main_flow - 268000000) < 1e-6);
  assert.ok(Math.abs(result.data.rows[0].main_flow_pct - (2.68 / 65.87) * 100) < 1e-9);
  assert.ok(Math.abs(result.data.rows[0].total_amount - 6587000000) < 1e-6);
  assert.equal(result.data.rows[0].leader, "华阳智能");
});

test("akshare provider maps Eastmoney hot rank to hot fields with lowercase codes", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "当前排名": 1, "代码": "SZ002031", "股票名称": "巨轮智能", "最新价": 5.1, "涨跌额": 0.50541, "涨跌幅": 9.91 },
        { "当前排名": 2, "代码": "SH601127", "股票名称": "赛力斯", "最新价": 45.38, "涨跌额": 4.542538, "涨跌幅": 10.01 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("hot", { limit: 1 });
  assert.equal(requests[0].action, "hot_rank");
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows[0].rank, 1);
  assert.equal(result.data.rows[0].code, "sz002031");
  assert.equal(result.data.rows[0].name, "巨轮智能");
  assert.equal(result.data.rows[0].change_pct, 9.91);
  assert.equal(result.data.rows[0].price, 5.1);
  assert.equal(result.data.rows[0].change_amount, 0.50541);
  assert.equal(result.data.rows[0].heat, null);
});

test("akshare provider builds trade calendar rows and derives period-end flags", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    const tradeDates = [
      "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18",
      "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25",
      "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
    ];
    return { ok: true, rows: tradeDates.map((d) => ({ trade_date: d })) };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  assert.ok(provider.capabilities().includes("tradeCalendar"));

  const result = await provider.fetch("tradeCalendar", { start: "2026-12-14", end: "2026-12-31" });
  assert.equal(requests[0].action, "trade_calendar");
  assert.deepEqual(result.data.fields, [
    "date", "is_open", "is_last_of_week", "is_last_of_month", "is_last_of_quarter", "is_last_of_year",
  ]);
  assert.equal(result.data.total, 18);
  assert.equal(result.data.count, 18);
  assert.equal(result.data.rows[0].date, "2026-12-14");
  const byDate = Object.fromEntries(result.data.rows.map((r) => [r.date, r]));
  assert.equal(byDate["2026-12-19"].is_open, false);
  assert.equal(byDate["2026-12-19"].is_last_of_week, false);
  assert.equal(byDate["2026-12-18"].is_last_of_week, true);
  assert.equal(byDate["2026-12-18"].is_last_of_year, false);
  assert.equal(byDate["2026-12-25"].is_last_of_week, true);
  assert.equal(byDate["2026-12-31"].is_last_of_week, true);
  assert.equal(byDate["2026-12-31"].is_last_of_month, true);
  assert.equal(byDate["2026-12-31"].is_last_of_quarter, true);
  assert.equal(byDate["2026-12-31"].is_last_of_year, true);
  assert.equal(byDate["2026-12-30"].is_last_of_year, false);
  assert.equal(result.data.coverage.start, "2026-12-14");
  assert.equal(result.data.coverage.end, "2026-12-31");

  const tradingOnly = await provider.fetch("tradeCalendar", {
    start: "2026-12-14", end: "2026-12-18", trading_only: true,
  });
  assert.equal(tradingOnly.data.count, 5);
  assert.ok(tradingOnly.data.rows.every((r) => r.is_open));

  const paged = await provider.fetch("tradeCalendar", {
    start: "2026-12-14", end: "2026-12-31", limit: 2, offset: 1,
  });
  assert.equal(paged.data.count, 2);
  assert.equal(paged.data.rows[0].date, "2026-12-15");
  assert.equal(paged.data.total, 18);

  const currentMonth = await provider.fetch("tradeCalendar", {});
  assert.equal(currentMonth.data.range.requested_start, "2026-12-01");
  assert.equal(currentMonth.data.range.requested_end, "2026-12-31");
  assert.equal(currentMonth.data.range.effective_start, "2026-12-14");
  assert.equal(currentMonth.data.count, 18);

  await assert.rejects(
    () => provider.fetch("tradeCalendar", { year: "2030" }),
    (err) => err.code === "OUT_OF_RANGE"
  );
});

test("akshare provider derives technical indicators from qfq history", async () => {
  const requests = [];
  const history = [];
  const start = new Date(Date.UTC(2026, 8, 1));
  for (let i = 0; i < 70; i += 1) {
    const d = new Date(start.getTime());
    d.setUTCDate(d.getUTCDate() + i);
    const close = 100 + i;
    history.push({
      date: d.toISOString().slice(0, 10),
      open: close, high: close + 1, low: close - 1, close,
      volume: 100000, amount: 100000 * close, turnover: 0.01,
    });
  }
  const bridge = async (request) => {
    requests.push(request);
    return { ok: true, rows: history };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("technical", { code: "sh600519", count: 5 });
  assert.equal(requests[0].action, "hist_tx");
  assert.equal(requests[0].params.adjust, "qfq");
  assert.deepEqual(result.data.fields, [
    "date", "close", "ma5", "ma10", "ma20", "ma60", "ema12", "ema26",
    "macd_dif", "macd_dea", "macd_hist", "kdj_k", "kdj_d", "kdj_j",
    "rsi6", "rsi12", "rsi24", "boll_upper", "boll_mid", "boll_lower",
    "bias6", "bias12", "bias24", "wr6", "wr10",
    "ma30", "ma120", "ma250", "ema50", "rsi2",
    "bbi", "psy", "psy_ma", "cci_14", "obv",
    "sar", "pdi", "mdi", "adx", "adxr", "ar", "br", "vr", "vr_ma",
    "trix", "trix_ma", "dpo", "dpo_ma", "ene", "ene_upper", "ene_lower",
    "dma_ddd", "dma_ama",
    "code",
    "chip_profit_rate", "chip_avg_cost", "chip_concentration_90", "chip_concentration_70",
  ]);
  assert.equal(result.data.count, 5);
  const last = result.data.rows[4];
  assert.equal(last.close, 169);
  assert.equal(last.ma5, 167);
  assert.equal(last.ma10, 164.5);
  assert.equal(last.ma60, 139.5);
  assert.equal(last.ma30, 154.5);
  assert.equal(last.ma120, null);
  assert.equal(last.ma250, null);
  assert.equal(last.rsi2, 100);
  assert.ok(Number.isFinite(last.bbi));
  assert.ok(Number.isFinite(last.psy));
  assert.ok(last.cci_14 !== null && Number.isFinite(last.cci_14));
  assert.ok(Number.isFinite(last.obv));
  assert.ok(Number.isFinite(last.sar));
  assert.ok(Number.isFinite(last.pdi));
  assert.ok(Number.isFinite(last.adx));
  assert.ok(Number.isFinite(last.ar));
  assert.ok(Number.isFinite(last.trix));
  assert.ok(Number.isFinite(last.dpo));
  assert.ok(Number.isFinite(last.ene));
  assert.ok(Number.isFinite(last.dma_ddd));
  assert.ok(Number.isFinite(last.dma_ama));
  assert.equal(last.code, "sh600519");
  assert.ok(last.chip_profit_rate > 0 && last.chip_profit_rate <= 100);
  assert.ok(Number.isFinite(last.chip_avg_cost));
  assert.ok(Number.isFinite(last.chip_concentration_90));
  assert.ok(Number.isFinite(last.chip_concentration_70));
  assert.equal(last.rsi6, 100);
  assert.equal(last.wr6, 14.285714);
  assert.equal(last.bias6, 1.501502);
  assert.equal(last.boll_mid, 159.5);
  assert.ok(Math.abs(last.boll_upper - 171.032563) < 0.001);
  assert.ok(Math.abs(last.boll_lower - 147.967437) < 0.001);
  assert.ok(last.ema12 > last.ema26);
  assert.ok(last.macd_dif > 0);
  assert.ok(last.kdj_k > 50 && last.kdj_k <= 100);
  assert.ok(result.meta.disclaimer.includes("派生"));
});

test("akshare provider maps shareholder count rows with dates, dedupe and limit", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "股东户数统计截止日": "2026-06-30T00:00:00.000", "区间涨跌幅": -1.5,
          "股东户数-本次": 160000, "股东户数-上次": 165000, "股东户数-增减": -5000,
          "股东户数-增减比例": -3.03, "户均持股市值": 1900000, "户均持股数量": 11800,
          "总市值": 290000000000, "总股本": 1250000000, "股本变动": 0, "股本变动原因": null,
          "股东户数公告日期": "2026-08-20T00:00:00.000", "代码": "600519", "名称": "贵州茅台",
        },
        {
          "股东户数统计截止日": "2026-09-30T00:00:00.000", "区间涨跌幅": 2.5,
          "股东户数-本次": 150000, "股东户数-上次": 160000, "股东户数-增减": -10000,
          "股东户数-增减比例": -6.25, "户均持股市值": 2000000, "户均持股数量": 12000,
          "总市值": 300000000000, "总股本": 1250000000, "股本变动": 125000, "股本变动原因": "送转股",
          "股东户数公告日期": "2026-10-14T00:00:00.000", "代码": "600519", "名称": "贵州茅台",
        },
        {
          "股东户数统计截止日": "2026-09-30T00:00:00.000", "区间涨跌幅": 2.5,
          "股东户数-本次": 150000, "股东户数-上次": 160000, "股东户数-增减": -10000,
          "股东户数-增减比例": -6.25, "户均持股市值": 2000000, "户均持股数量": 12000,
          "总市值": 300000000000, "总股本": 1250000000, "股本变动": 125000, "股本变动原因": "送转股",
          "股东户数公告日期": "2026-10-14T00:00:00.000", "代码": "600519", "名称": "贵州茅台",
        },
        { "股东户数统计截止日": "invalid-date", "股东户数-本次": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("shareholderCount", { code: "sh600519", limit: 1 });
  assert.equal(requests[0].action, "shareholder_count");
  assert.equal(requests[0].params.symbol, "600519");
  assert.deepEqual(result.data.fields, [
    "report_period", "notice_date", "holder_count", "prev_holder_count", "holder_change",
    "holder_change_pct", "avg_hold_value", "avg_hold_shares", "total_market_cap",
    "total_shares", "shares_change", "shares_change_reason", "price_change_pct",
  ]);
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows[0].report_period, "2026-09-30");
  assert.equal(result.data.rows[0].notice_date, "2026-10-14");
  assert.equal(result.data.rows[0].holder_count, 150000);
  assert.equal(result.data.rows[0].holder_change_pct, -6.25);
  assert.equal(result.data.rows[0].shares_change_reason, "送转股");
  assert.equal(result.data.rows[0].price_change_pct, 2.5);

  const all = await provider.fetch("shareholderCount", { code: "600519", limit: 10 });
  assert.equal(all.data.count, 2);
  assert.equal(all.data.rows[1].report_period, "2026-06-30");
  assert.equal(all.data.rows[1].shares_change_reason, null);
  assert.equal(all.data.rows[1].shares_change, 0);
});

test("akshare provider maps top shareholders tables with default latest quarter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      top10_holders: {
        rows: [
          {
            "名次": 1, "股东名称": "股东甲", "股份类型": "流通A股", "持股数": 680000000,
            "占总股本持股比例": 54.4, "增减": "不变", "变动比率": null,
          },
          {
            "名次": 2, "股东名称": "股东乙", "股份类型": "流通A股", "持股数": 56000000,
            "占总股本持股比例": 4.48, "增减": "1552026", "变动比率": 2.88955157,
          },
        ],
      },
      top10_float_holders: {
        rows: [
          {
            "名次": 1, "股东名称": "股东甲", "股东性质": "其它", "股份类型": "A股",
            "持股数": 680000000, "占总流通股本持股比例": 54.4990770567,
            "增减": "不变", "变动比率": null,
          },
        ],
      },
      errors: {},
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("topShareholders", { code: "sh600519" });
  assert.equal(requests[0].action, "top_shareholders");
  assert.equal(requests[0].params.symbol, "sh600519");
  assert.equal(requests[0].params.date, "20260930");
  assert.equal(result.data.report_period, "2026-09-30");
  assert.deepEqual(result.data.fields, [
    "report_period", "holder_scope", "rank", "shareholder_name", "holder_nature",
    "share_class", "shares", "holding_ratio", "share_change", "share_change_text", "change_ratio",
  ]);
  assert.equal(result.data.count, 3);
  assert.equal(result.data.rows[0].holder_scope, "top10_holders");
  assert.equal(result.data.rows[0].rank, 1);
  assert.equal(result.data.rows[0].shareholder_name, "股东甲");
  assert.equal(result.data.rows[0].holder_nature, null);
  assert.equal(result.data.rows[0].holding_ratio, 54.4);
  assert.equal(result.data.rows[0].share_change, 0);
  assert.equal(result.data.rows[0].share_change_text, "不变");
  assert.equal(result.data.rows[1].share_change, 1552026);
  assert.equal(result.data.rows[1].change_ratio, 2.88955157);
  assert.equal(result.data.rows[2].holder_scope, "top10_float_holders");
  assert.equal(result.data.rows[2].holder_nature, "其它");
  assert.equal(result.data.rows[2].holding_ratio, 54.4990770567);
  assert.equal(result.data.warnings, undefined);

  const explicit = await provider.fetch("topShareholders", { code: "sh600519", date: "2026-06-30" });
  assert.equal(requests[1].params.date, "20260630");
  assert.equal(explicit.data.report_period, "2026-06-30");
});

test("akshare provider maps dividend rows to normalized fields and percent yield", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "报告期": "2025-12-31T00:00:00.000", "业绩披露日期": "2026-03-28T00:00:00.000",
          "送转股份-送转总比例": 2, "送转股份-送股比例": 0, "送转股份-转股比例": 2,
          "现金分红-现金分红比例": 5, "现金分红-现金分红比例描述": "10转2.00派5.00元(含税)",
          "现金分红-股息率": 0.0164835165, "每股收益": 3.1, "每股净资产": 18.9,
          "每股公积金": 2.5, "每股未分配利润": 10.4, "净利润同比增长": 3.2,
          "总股本": 1250000000, "预案公告日": null, "股权登记日": "2026-06-18T00:00:00.000",
          "除权除息日": "2026-06-19T00:00:00.000", "方案进度": "实施分配",
          "最新公告日期": "2026-06-12T00:00:00.000",
        },
        {
          "报告期": "2026-09-30T00:00:00.000", "业绩披露日期": null,
          "送转股份-送转总比例": null, "送转股份-送股比例": null, "送转股份-转股比例": null,
          "现金分红-现金分红比例": 2, "现金分红-现金分红比例描述": "10派2.00元(含税)",
          "现金分红-股息率": null, "每股收益": 3.5, "每股净资产": 20.1,
          "每股公积金": 2.5, "每股未分配利润": 12.3, "净利润同比增长": 5.1,
          "总股本": 1250000000, "预案公告日": "2026-10-25T00:00:00.000",
          "股权登记日": null, "除权除息日": null, "方案进度": "董事会预案",
          "最新公告日期": "2026-10-25T00:00:00.000",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("dividend", { code: "sh600519", limit: 2 });
  assert.equal(requests[0].action, "dividend_detail");
  assert.equal(requests[0].params.symbol, "600519");
  assert.deepEqual(result.data.fields, [
    "report_period", "earnings_disclosure_date", "bonus_total_ratio", "bonus_share_ratio",
    "transfer_share_ratio", "cash_dividend_ratio", "total_cash_dividend", "dividend_ttm", "cash_dividend_desc", "dividend_yield",
    "eps", "bvps", "capital_reserve_per_share", "undistributed_profit_per_share",
    "net_profit_yoy", "total_shares", "plan_notice_date", "record_date",
    "ex_dividend_date", "payment_date", "shares_arrival_date", "progress", "latest_notice_date",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].report_period, "2026-09-30");
  assert.equal(result.data.rows[0].dividend_yield, null);
  assert.equal(result.data.rows[0].earnings_disclosure_date, null);
  assert.equal(result.data.rows[0].plan_notice_date, "2026-10-25");
  assert.equal(result.data.rows[0].progress, "董事会预案");
  assert.equal(result.data.rows[1].report_period, "2025-12-31");
  assert.equal(result.data.rows[1].dividend_yield, 1.648352);
  assert.equal(result.data.rows[1].bonus_total_ratio, 2);
  assert.equal(result.data.rows[1].cash_dividend_ratio, 5);
  assert.equal(result.data.rows[1].record_date, "2026-06-18");
  assert.equal(result.data.rows[1].ex_dividend_date, "2026-06-19");
  assert.equal(result.data.rows[1].net_profit_yoy, 3.2);
  assert.equal(result.data.rows[1].total_shares, 1250000000);
  assert.equal(result.data.rows[1].total_cash_dividend, 625000000);
});

test("akshare provider maps suspension list rows with default current date and code normalization", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 0, "代码": "603183", "名称": "建研院",
          "停牌时间": "2026-12-16T00:00:00.000", "停牌截止时间": "2026-12-16T00:00:00.000",
          "停牌期限": "停牌一天", "停牌原因": "刊登重要公告",
          "所属市场": "上交所主板", "预计复牌时间": "2026-12-17T00:00:00.000",
        },
        {
          "序号": 1, "代码": "688311", "名称": "盟升电子",
          "停牌时间": "2026-12-16T00:00:00.000", "停牌截止时间": null,
          "停牌期限": "连续停牌", "停牌原因": "拟筹划重大资产重组",
          "所属市场": "上交所科创板", "预计复牌时间": null,
        },
        {
          "序号": 2, "代码": "001234", "名称": "样例深市",
          "停牌时间": "2026-12-16T00:00:00.000", "停牌截止时间": null,
          "停牌期限": "连续停牌", "停牌原因": "其他",
          "所属市场": "深交所主板", "预计复牌时间": null,
        },
        { "序号": 3, "代码": "bad-code", "名称": "无效" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("suspension", {});
  assert.equal(requests[0].action, "suspension_list");
  assert.equal(requests[0].params.date, "20261216");
  assert.equal(result.data.date, "2026-12-16");
  assert.deepEqual(result.data.fields, [
    "date", "code", "name", "suspend_date", "suspend_until",
    "suspend_period", "suspend_reason", "market", "expected_resume_date",
  ]);
  assert.equal(result.data.count, 3);
  assert.deepEqual(result.data.rows.map((r) => r.code), ["sh603183", "sh688311", "sz001234"]);
  const row = result.data.rows.find((r) => r.code === "sh603183");
  assert.equal(row.date, "2026-12-16");
  assert.equal(row.suspend_date, "2026-12-16");
  assert.equal(row.suspend_period, "停牌一天");
  assert.equal(row.expected_resume_date, "2026-12-17");
  const continuous = result.data.rows.find((r) => r.code === "sh688311");
  assert.equal(continuous.suspend_until, null);
  assert.equal(continuous.expected_resume_date, null);
  assert.equal(continuous.suspend_reason, "拟筹划重大资产重组");

  const explicit = await provider.fetch("suspension", { date: "2026-12-15" });
  assert.equal(requests[1].params.date, "20261215");
  assert.equal(explicit.data.date, "2026-12-15");
  assert.ok(explicit.data.rows.every((r) => r.date === "2026-12-15"));
});

test("akshare provider maps index constituents with code normalization and units", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          symbol: "sh600000", code: "600000", name: "浦发银行", trade: "10.340",
          changepercent: 0.194, per: 6.803, pb: 0.454, mktcap: 34438236.8022,
          nmc: 34438236.8022, turnoverratio: 0.06271,
        },
        {
          symbol: "sh600009", code: "600009", name: "上海机场", trade: "24.840",
          changepercent: -1.585, per: 29.224, pb: 1.434, mktcap: 6180969.59136,
          nmc: 6168674.248416, turnoverratio: 0.18219,
        },
        {
          symbol: "sz000001", code: "000001", name: "平安银行", trade: "11.500",
          changepercent: 0.0, per: 5.0, pb: 0.5, mktcap: 22300000.0,
          nmc: 22300000.0, turnoverratio: 0.3,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("indexConstituent", { index: "sh000300", limit: 2 });
  assert.equal(requests[0].action, "index_constituents");
  assert.equal(requests[0].params.symbol, "000300");
  assert.equal(result.data.index_code, "sh000300");
  assert.deepEqual(result.data.fields, [
    "index_code", "code", "name", "price", "change_pct",
    "pe_ttm", "pb", "market_cap", "float_market_cap", "turnover_rate",
  ]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows.map((r) => r.code), ["sh600000", "sh600009"]);
  assert.equal(result.data.rows[0].price, 10.34);
  assert.equal(result.data.rows[0].change_pct, 0.194);
  assert.equal(result.data.rows[0].pe_ttm, 6.803);
  assert.equal(result.data.rows[0].pb, 0.454);
  assert.equal(result.data.rows[0].market_cap, 34438236.8022);
  assert.equal(result.data.rows[0].float_market_cap, 34438236.8022);
  assert.equal(result.data.rows[0].turnover_rate, 0.06271);
  assert.equal(result.data.rows[0].index_code, "sh000300");

  const bare = await provider.fetch("indexConstituent", { index: "399006", limit: 1 });
  assert.equal(requests[1].params.symbol, "399006");
  assert.equal(bare.data.index_code, "sz399006");
  assert.equal(bare.data.count, 1);
});

test("akshare provider maps buyback rows with latest notice sort, dedupe and code filter", async () => {
  const requests = [];
  const makeRow = (overrides) => ({
    "股票代码": "688328", "股票简称": "深科达", "最新价": 48.8,
    "计划回购价格区间": 72.23, "计划回购数量区间-下限": 692200,
    "计划回购数量区间-上限": 1384500,
    "占公告前一日总股本比例-下限": 0.7282000629,
    "占公告前一日总股本比例-上限": 1.4565053267,
    "计划回购金额区间-下限": 50000000, "计划回购金额区间-上限": 100000000,
    "回购起始时间": "2026-12-15T00:00:00.000", "实施进度": "董事会预案",
    "已回购股份价格区间-下限": null, "已回购股份价格区间-上限": null,
    "已回购股份数量": null, "已回购金额": null,
    "最新公告日期": "2026-12-16T00:00:00.000",
    ...overrides,
  });
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        makeRow({}),
        makeRow({
          "股票代码": "688255", "股票简称": "凯尔达", "最新价": 21.57,
          "计划回购价格区间": 31.0, "计划回购数量区间-下限": 3225800,
          "计划回购数量区间-上限": 4838700,
          "占公告前一日总股本比例-下限": 2.9363127438,
          "占公告前一日总股本比例-上限": 4.4044691157,
          "计划回购金额区间-下限": 100000000, "计划回购金额区间-上限": 150000000,
        }),
        makeRow({
          "最新公告日期": "2026-12-14T00:00:00.000", "实施进度": "股东大会通过",
        }),
        makeRow({
          "股票代码": "600519", "股票简称": "贵州茅台", "最新价": 1500.0,
          "计划回购价格区间": 1800.0, "计划回购数量区间-下限": 100000,
          "计划回购数量区间-上限": 200000,
          "占公告前一日总股本比例-下限": 0.01,
          "占公告前一日总股本比例-上限": 0.02,
          "计划回购金额区间-下限": 150000000, "计划回购金额区间-上限": 300000000,
          "回购起始时间": "2026-12-01T00:00:00.000", "实施进度": "实施中",
          "已回购股份价格区间-下限": 1480.0, "已回购股份价格区间-上限": 1510.0,
          "已回购股份数量": 50000, "已回购金额": 75000000,
          "最新公告日期": "2026-12-10T00:00:00.000",
        }),
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("buyback", { limit: 2 });
  assert.equal(requests[0].action, "repurchase_list");
  assert.deepEqual(result.data.fields, [
    "code", "name", "latest_price", "planned_price_cap", "planned_shares_min",
    "planned_shares_max", "planned_ratio_min", "planned_ratio_max",
    "planned_amount_min", "planned_amount_max", "start_date", "progress",
    "repurchased_price_min", "repurchased_price_max", "repurchased_shares",
    "repurchased_amount", "latest_notice_date",
  ]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows.map((r) => r.code), ["sh688255", "sh688328"]);
  const row = result.data.rows.find((r) => r.code === "sh688328");
  assert.equal(row.name, "深科达");
  assert.equal(row.latest_price, 48.8);
  assert.equal(row.planned_price_cap, 72.23);
  assert.equal(row.planned_shares_min, 692200);
  assert.equal(row.planned_ratio_min, 0.7282000629);
  assert.equal(row.planned_amount_max, 100000000);
  assert.equal(row.progress, "董事会预案");
  assert.equal(row.start_date, "2026-12-15");
  assert.equal(row.latest_notice_date, "2026-12-16");
  assert.equal(row.repurchased_shares, null);

  const filtered = await provider.fetch("buyback", { code: "600519", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sh600519");
  assert.equal(filtered.data.rows[0].repurchased_shares, 50000);
  assert.equal(filtered.data.rows[0].repurchased_amount, 75000000);
});

test("akshare provider maps block trade rows with premium conversion and trimming", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "交易日期": "2026-12-15T00:00:00.000", "证券代码": "600519",
          "证券简称": "贵州茅台", "涨跌幅": 0.5, "收盘价": 1525.0, "成交价": 1500.0,
          "折溢率": -0.0163934426, "成交量": 10000.0, "成交额": 15000000.0,
          "成交额/流通市值": 0.0012, "买方营业部": "机构专用   ", "卖方营业部": "某证券营业部  ",
        },
        {
          "序号": 2, "交易日期": "2026-12-16T00:00:00.000", "证券代码": "600519",
          "证券简称": "贵州茅台", "涨跌幅": -0.2, "收盘价": 1520.0, "成交价": 1510.0,
          "折溢率": -0.0065789474, "成交量": 5000.0, "成交额": 7550000.0,
          "成交额/流通市值": 0.0006, "买方营业部": "某证券营业部", "卖方营业部": "机构专用",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("blockTrade", { code: "sh600519", limit: 2 });
  assert.equal(requests[0].action, "block_trade_detail");
  assert.equal(requests[0].params.symbol, "600519");
  assert.deepEqual(result.data.fields, [
    "date", "code", "name", "change_pct", "close_price", "trade_price",
    "premium_discount", "volume", "amount", "amount_float_ratio", "buyer", "seller",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-12-16");
  assert.equal(result.data.rows[0].trade_price, 1510);
  assert.equal(result.data.rows[0].premium_discount, -0.657895);
  assert.equal(result.data.rows[1].date, "2026-12-15");
  assert.equal(result.data.rows[1].premium_discount, -1.639344);
  assert.equal(result.data.rows[1].buyer, "机构专用");
  assert.equal(result.data.rows[1].seller, "某证券营业部");
  assert.equal(result.data.rows[1].volume, 10000);
  assert.equal(result.data.rows[1].amount, 15000000);
  assert.equal(result.data.rows[1].amount_float_ratio, 0.0012);
  assert.equal(result.data.rows[1].code, "sh600519");
});

test("akshare provider maps limit-up pool rows with time normalization and default date", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "600376", "名称": "首开股份", "涨跌幅": 10.0694446564,
          "最新价": 3.17, "成交额": 147023164, "流通市值": 8177221817.14,
          "总市值": 8177221836.16, "换手率": 1.7979598045, "封板资金": 112049685,
          "首次封板时间": "092501", "最后封板时间": "092501", "炸板次数": 0,
          "涨停统计": "3/3", "连板数": 3, "所属行业": "房地产开发",
        },
        {
          "序号": 2, "代码": "001259", "名称": "利仁科技", "涨跌幅": 10.0081148148,
          "最新价": 40.67, "成交额": 25129617, "流通市值": 1933634774.33,
          "总市值": 2992860074.96, "换手率": 1.2996245623, "封板资金": 45635807,
          "首次封板时间": "093000", "最后封板时间": "093000", "炸板次数": 1,
          "涨停统计": "2/2", "连板数": 2, "所属行业": "小家电",
        },
        {
          "序号": 3, "代码": "600376", "名称": "重复代码", "涨跌幅": 1, "最新价": 1,
          "首次封板时间": "100000", "最后封板时间": "100000",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("limitUp", { limit: 1 });
  assert.equal(requests[0].action, "limit_up_pool");
  assert.equal(requests[0].params.date, "20261216");
  assert.equal(result.data.date, "2026-12-16");
  assert.deepEqual(result.data.fields, [
    "date", "code", "name", "change_pct", "price", "amount",
    "float_market_cap", "total_market_cap", "turnover_rate", "seal_amount",
    "first_seal_time", "last_seal_time", "broken_count", "limit_stat",
    "streak", "industry",
  ]);
  assert.equal(result.data.count, 1);
  const row = result.data.rows[0];
  assert.equal(row.date, "2026-12-16");
  assert.equal(row.code, "sh600376");
  assert.equal(row.first_seal_time, "09:25:01");
  assert.equal(row.last_seal_time, "09:25:01");
  assert.equal(row.change_pct, 10.0694446564);
  assert.equal(row.amount, 147023164);
  assert.equal(row.broken_count, 0);
  assert.equal(row.limit_stat, "3/3");
  assert.equal(row.streak, 3);
  assert.equal(row.industry, "房地产开发");

  const two = await provider.fetch("limitUp", { limit: 2 });
  assert.equal(two.data.count, 2);
  assert.deepEqual(two.data.rows.map((r) => r.code), ["sh600376", "sz001259"]);
  assert.equal(two.data.rows[1].first_seal_time, "09:30:00");
  assert.equal(two.data.rows[1].broken_count, 1);

  const explicit = await provider.fetch("limitUp", { date: "2026-12-15", limit: 1 });
  assert.equal(requests[2].params.date, "20261215");
  assert.equal(explicit.data.date, "2026-12-15");
});

test("akshare provider maps broken-board pool rows with limit price, speed and amplitude", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "603400", "名称": "华之杰", "涨跌幅": 6.686217308,
          "最新价": 36.38, "涨停价": 37.51, "成交额": 280915680,
          "流通市值": 1318050128.5, "总市值": 4723218128.5,
          "换手率": 21.1776561737, "涨速": 0.6084070802, "首次封板时间": "093004",
          "炸板次数": 1, "涨停统计": "2/1", "振幅": 8.5630502701, "所属行业": "通用设备",
        },
        {
          "序号": 2, "代码": "600719", "名称": "大连热电", "涨跌幅": 1.4745308161,
          "最新价": 7.57, "涨停价": 8.21, "成交额": 848061216,
          "流通市值": 3062818972.0, "总市值": 3062818972.0,
          "换手率": 26.6186408997, "涨速": -0.3947368264, "首次封板时间": "093038",
          "炸板次数": 1, "涨停统计": "4/3", "振幅": 13.5388746262, "所属行业": "电力",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("brokenBoard", { limit: 1 });
  assert.equal(requests[0].action, "broken_board_pool");
  assert.equal(requests[0].params.date, "20261216");
  assert.equal(result.data.date, "2026-12-16");
  assert.deepEqual(result.data.fields, [
    "date", "code", "name", "change_pct", "price", "limit_price", "amount",
    "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
    "first_seal_time", "broken_count", "limit_stat", "amplitude", "industry",
  ]);
  assert.equal(result.data.count, 1);
  const row = result.data.rows[0];
  assert.equal(row.date, "2026-12-16");
  assert.equal(row.code, "sh603400");
  assert.equal(row.price, 36.38);
  assert.equal(row.limit_price, 37.51);
  assert.equal(row.speed_pct, 0.6084070802);
  assert.equal(row.first_seal_time, "09:30:04");
  assert.equal(row.amplitude, 8.5630502701);
  assert.equal(row.limit_stat, "2/1");
  assert.equal(row.industry, "通用设备");

  const two = await provider.fetch("brokenBoard", { limit: 2 });
  assert.equal(two.data.count, 2);
  assert.equal(two.data.rows[1].code, "sh600719");
  assert.equal(two.data.rows[1].speed_pct, -0.3947368264);
  assert.equal(two.data.rows[1].amplitude, 13.5388746262);

  const explicit = await provider.fetch("brokenBoard", { date: "2026-12-15", limit: 1 });
  assert.equal(requests[2].params.date, "20261215");
  assert.equal(explicit.data.date, "2026-12-15");
});

test("akshare provider maps restricted release rows with ratio conversion and date sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "解禁时间": "2017-03-20T00:00:00.000", "解禁股东数": 11,
          "解禁数量": 1099461365.0, "实际解禁数量": 1099461365.0, "未解禁数量": 0,
          "实际解禁数量市值": 17745306431.1, "占总市值比例": 0.0508579484,
          "占流通市值比例": 0.0508579484, "解禁前一交易日收盘价": 16.14,
          "限售股类型": "定向增发机构配售股份", "解禁前20日涨跌幅": -2.64423077,
          "解禁后20日涨跌幅": -5.55555556,
        },
        {
          "序号": 1, "解禁时间": "2020-09-04T00:00:00.000", "解禁股东数": 2,
          "解禁数量": 1248316498.0, "实际解禁数量": 1248316498.0, "未解禁数量": 0,
          "实际解禁数量市值": 12570547134.86, "占总市值比例": 0.0425289894,
          "占流通市值比例": 0.0425289894, "解禁前一交易日收盘价": 10.07,
          "限售股类型": "定向增发机构配售股份", "解禁前20日涨跌幅": -3.89363723,
          "解禁后20日涨跌幅": -6.91699605,
        },
        {
          "序号": 3, "解禁时间": "2015-10-14T00:00:00.000", "解禁股东数": 1,
          "解禁数量": 3730694283.0, "实际解禁数量": 3730694283.0, "未解禁数量": 0,
          "实际解禁数量市值": 59318039099.7, "占总市值比例": 0.2,
          "占流通市值比例": 0.2, "解禁前一交易日收盘价": 15.9,
          "限售股类型": "定向增发机构配售股份", "解禁前20日涨跌幅": 6.04249668,
          "解禁后20日涨跌幅": 12.08515967,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("restrictedRelease", { code: "sh600000", limit: 2 });
  assert.equal(requests[0].action, "restricted_release_queue");
  assert.equal(requests[0].params.symbol, "600000");
  assert.deepEqual(result.data.fields, [
    "date", "code", "shareholder_count", "release_shares", "actual_release_shares",
    "unreleased_shares", "actual_release_market_value", "total_market_cap_ratio",
    "float_market_cap_ratio", "pre_release_close", "share_type",
    "change_20d_before", "change_20d_after",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2020-09-04");
  assert.equal(result.data.rows[0].code, "sh600000");
  assert.equal(result.data.rows[0].total_market_cap_ratio, 4.252899);
  assert.equal(result.data.rows[0].float_market_cap_ratio, 4.252899);
  assert.equal(result.data.rows[0].pre_release_close, 10.07);
  assert.equal(result.data.rows[0].change_20d_before, -3.89363723);
  assert.equal(result.data.rows[1].date, "2017-03-20");
  assert.equal(result.data.rows[1].shareholder_count, 11);
  assert.equal(result.data.rows[1].release_shares, 1099461365);
  assert.equal(result.data.rows[1].actual_release_market_value, 17745306431.1);
  assert.equal(result.data.rows[1].share_type, "定向增发机构配售股份");
});

test("akshare provider maps IPO review rows with date sort, dedupe and funding fields", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "企业名称": "江苏点夺技术股份有限公司", "股票简称": "点夺技术",
          "股票代码": "A26199", "上市板块": "深交所创业板",
          "上会日期": "2026-12-17T00:00:00.000", "审核状态": "未上会",
          "发审委委员": "王琨,李岚,贾蕊,高丁丁,黄路", "主承销商": "兴业证券",
          "发行数量(股)": 23000000, "拟融资额(元)": 987100000.0,
          "公告日期": "2026-09-30T00:00:00.000", "上市日期": null,
        },
        {
          "序号": 1, "企业名称": "深圳市柳鑫实业股份有限公司", "股票简称": "柳鑫股份",
          "股票代码": "A26161", "上市板块": "深交所创业板",
          "上会日期": "2026-12-18T00:00:00.000", "审核状态": "未上会",
          "发审委委员": "王靓,杨莉莉,钟文芳,高丁丁,喻婕", "主承销商": "中信建投证券",
          "发行数量(股)": 28477400, "拟融资额(元)": 568591000.0,
          "公告日期": "2026-11-13T00:00:00.000", "上市日期": null,
        },
        {
          "序号": 3, "企业名称": "深圳市柳鑫实业股份有限公司", "股票简称": "柳鑫股份",
          "股票代码": "A26161", "上市板块": "深交所创业板",
          "上会日期": "2026-12-18T00:00:00.000", "审核状态": "重复行",
          "主承销商": "重复", "发行数量(股)": 1, "拟融资额(元)": 1,
          "公告日期": "2026-11-13T00:00:00.000", "上市日期": null,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("ipoReview", { limit: 2 });
  assert.equal(requests[0].action, "ipo_review_list");
  assert.deepEqual(result.data.fields, [
    "company_name", "stock_short_name", "stock_code", "board", "review_date",
    "review_status", "committee", "lead_underwriter", "issue_shares",
    "planned_funding", "announcement_date", "listing_date",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].company_name, "深圳市柳鑫实业股份有限公司");
  assert.equal(result.data.rows[0].review_date, "2026-12-18");
  assert.equal(result.data.rows[0].review_status, "未上会");
  assert.equal(result.data.rows[0].stock_code, "A26161");
  assert.equal(result.data.rows[0].board, "深交所创业板");
  assert.equal(result.data.rows[0].issue_shares, 28477400);
  assert.equal(result.data.rows[0].planned_funding, 568591000);
  assert.equal(result.data.rows[0].announcement_date, "2026-11-13");
  assert.equal(result.data.rows[0].listing_date, null);
  assert.equal(result.data.rows[1].company_name, "江苏点夺技术股份有限公司");
  assert.equal(result.data.rows[1].review_date, "2026-12-17");
});

test("akshare provider maps LHB agency rows with institution net buy sort and default date range", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "代码": "301661", "名称": "猎奇智能", "收盘价": 499.0,
          "涨跌幅": 13.5924, "买方机构数": 4, "卖方机构数": 2,
          "机构买入总额": 264137189.59, "机构卖出总额": 64219026.6,
          "机构买入净额": 199918162.99, "市场总成交额": 2037393373,
          "机构净买额占总成交额比": 9.8124478875, "换手率": 46.6439,
          "流通市值": 45.61, "上榜原因": "日换手率达到30%的前5只证券",
          "上榜日期": "2026-12-15T00:00:00.000",
        },
        {
          "序号": 1, "代码": "603991", "名称": "领先股份", "收盘价": 136.0,
          "涨跌幅": 4.0153, "买方机构数": 3, "卖方机构数": 0,
          "机构买入总额": 379560596.32, "机构卖出总额": 0.0,
          "机构买入净额": 379560596.32, "市场总成交额": 2329762768,
          "机构净买额占总成交额比": 16.2918131208, "换手率": 3.6578,
          "流通市值": 179.99,
          "上榜原因": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
          "上榜日期": "2026-12-15T00:00:00.000",
        },
        {
          "序号": 3, "代码": "603991", "名称": "领先股份", "收盘价": 136.0,
          "涨跌幅": 4.0153, "买方机构数": 3, "卖方机构数": 0,
          "机构买入总额": 1, "机构卖出总额": 0.0, "机构买入净额": 1,
          "市场总成交额": 1, "机构净买额占总成交额比": 1, "换手率": 1,
          "流通市值": 1,
          "上榜原因": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
          "上榜日期": "2026-12-15T00:00:00.000",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("lhbAgency", { date: "2026-12-15", limit: 2 });
  assert.equal(requests[0].action, "lhb_agency_list");
  assert.equal(requests[0].params.start_date, "20261215");
  assert.equal(requests[0].params.end_date, "20261215");
  assert.deepEqual(result.data.fields, [
    "date", "code", "name", "close_price", "change_pct",
    "buyer_institution_count", "seller_institution_count",
    "institution_buy_amount", "institution_sell_amount", "institution_net_buy",
    "market_amount", "net_buy_ratio", "turnover_rate", "float_market_cap", "reason",
  ]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows.map((r) => r.code), ["sh603991", "sz301661"]);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].close_price, 136);
  assert.equal(result.data.rows[0].buyer_institution_count, 3);
  assert.equal(result.data.rows[0].institution_net_buy, 379560596.32);
  assert.equal(result.data.rows[0].net_buy_ratio, 16.2918131208);
  assert.equal(result.data.rows[0].float_market_cap, 179.99);
  assert.equal(result.data.rows[1].institution_sell_amount, 64219026.6);
  assert.equal(result.data.rows[1].turnover_rate, 46.6439);

  const defaults = await provider.fetch("lhbAgency", { limit: 2 });
  assert.equal(requests[1].params.start_date, "20261210");
  assert.equal(requests[1].params.end_date, "20261216");
  assert.equal(defaults.data.count, 2);
});

test("akshare provider maps LHB active seats rows with net amount sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "营业部名称": "开源证券股份有限公司西安西大街证券营业部",
          "上榜日": "2026-12-15T00:00:00.000", "买入个股数": 8, "卖出个股数": 1,
          "买入总金额": 494586473.5, "卖出总金额": 54582860.61,
          "总买卖净额": 440003612.89, "买入股票": "万向钱潮 海马汽车 中旗新材 巨轮智能",
          "营业部代码": "10046745",
        },
        {
          "序号": 1, "营业部名称": "高盛(中国)证券有限责任公司上海浦东新区世纪大道证券营业部",
          "上榜日": "2026-12-15T00:00:00.000", "买入个股数": 11, "卖出个股数": 9,
          "买入总金额": 784342046.02, "卖出总金额": 231364532.92,
          "总买卖净额": 552977513.1, "买入股票": "华升股份 鑫科材料 华胜天成",
          "营业部代码": "10000399618",
        },
        {
          "序号": 3, "营业部名称": "高盛(中国)证券有限责任公司上海浦东新区世纪大道证券营业部",
          "上榜日": "2026-12-15T00:00:00.000", "买入个股数": 1, "卖出个股数": 1,
          "买入总金额": 1, "卖出总金额": 1, "总买卖净额": 1,
          "买入股票": "重复", "营业部代码": "10000399618",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("lhbActiveSeats", { date: "2026-12-15", limit: 2 });
  assert.equal(requests[0].action, "lhb_active_seats_list");
  assert.equal(requests[0].params.start_date, "20261215");
  assert.equal(requests[0].params.end_date, "20261215");
  assert.deepEqual(result.data.fields, [
    "date", "seat_name", "seat_code", "buy_stock_count", "sell_stock_count",
    "buy_amount", "sell_amount", "net_amount", "stocks_bought",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].seat_code, "10000399618");
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].buy_stock_count, 11);
  assert.equal(result.data.rows[0].buy_amount, 784342046.02);
  assert.equal(result.data.rows[0].sell_amount, 231364532.92);
  assert.equal(result.data.rows[0].net_amount, 552977513.1);
  assert.equal(result.data.rows[0].stocks_bought, "华升股份 鑫科材料 华胜天成");
  assert.equal(result.data.rows[1].seat_code, "10046745");
  assert.equal(result.data.rows[1].net_amount, 440003612.89);

  const defaults = await provider.fetch("lhbActiveSeats", { limit: 2 });
  assert.equal(requests[1].params.start_date, "20261210");
  assert.equal(requests[1].params.end_date, "20261216");
  assert.equal(defaults.data.count, 2);
});

test("akshare provider maps LHB stock seat rows for both sides with ratio conversion", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    if (request.params.flag === "买入") {
      return {
        ok: true,
        rows: [
          {
            "序号": 1, "交易营业部名称": "机构专用", "买入金额": 206273237.0,
            "买入金额-占总成交比例": 0.0885383009, "卖出金额": null,
            "卖出金额-占总成交比例": null, "净额": 206273237.0,
            "类型": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
          },
          {
            "序号": 2, "交易营业部名称": "国泰海通证券股份有限公司总部",
            "买入金额": 84158969.08, "买入金额-占总成交比例": 0.0361234072,
            "卖出金额": null, "卖出金额-占总成交比例": null, "净额": 84158969.08,
            "类型": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
          },
        ],
      };
    }
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "交易营业部名称": "沪股通专用", "买入金额": null,
          "买入金额-占总成交比例": null, "卖出金额": 160521317.1,
          "卖出金额-占总成交比例": 0.0689002843, "净额": -160521317.1,
          "类型": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
        },
        {
          "序号": 2, "交易营业部名称": "国泰海通证券股份有限公司总部",
          "买入金额": null, "买入金额-占总成交比例": null,
          "卖出金额": 81670567.88, "卖出金额-占总成交比例": 0.0350553151,
          "净额": -81670567.88,
          "类型": "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("lhbSeats", { code: "sh603991", date: "2026-12-15", limit: 4 });
  assert.equal(requests.length, 2);
  assert.equal(requests[0].action, "lhb_stock_seats");
  assert.equal(requests[0].params.symbol, "603991");
  assert.equal(requests[0].params.date, "20261215");
  assert.equal(requests[0].params.flag, "买入");
  assert.equal(requests[1].params.flag, "卖出");
  assert.deepEqual(result.data.fields, [
    "date", "code", "side", "rank", "seat_name", "buy_amount", "buy_ratio",
    "sell_amount", "sell_ratio", "net_amount", "reason",
  ]);
  assert.equal(result.data.count, 4);
  assert.deepEqual(result.data.rows.map((r) => r.side), ["买入", "买入", "卖出", "卖出"]);
  assert.equal(result.data.rows[0].seat_name, "机构专用");
  assert.equal(result.data.rows[0].rank, 1);
  assert.equal(result.data.rows[0].buy_amount, 206273237);
  assert.equal(result.data.rows[0].buy_ratio, 8.85383);
  assert.equal(result.data.rows[0].sell_amount, null);
  assert.equal(result.data.rows[0].net_amount, 206273237);
  assert.equal(result.data.rows[2].seat_name, "沪股通专用");
  assert.equal(result.data.rows[2].buy_amount, null);
  assert.equal(result.data.rows[2].sell_amount, 160521317.1);
  assert.equal(result.data.rows[2].sell_ratio, 6.890028);
  assert.equal(result.data.rows[2].net_amount, -160521317.1);
  assert.equal(result.data.rows[1].rank, 2);

  const defaults = await provider.fetch("lhbSeats", { limit: 1 });
  assert.equal(requests[2].params.symbol, "603991");
  assert.equal(requests[2].params.date, "20261215");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps LHB seat win-rank rows with horizon stats and probability sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "营业部名称": "深股通专用",
          "上榜后1天-买入次数": 364, "上榜后1天-平均涨幅": 0.187466497,
          "上榜后1天-上涨概率": 48.9010989011,
          "上榜后2天-买入次数": 350, "上榜后2天-平均涨幅": -0.0846969603,
          "上榜后2天-上涨概率": 43.1428571429,
          "上榜后3天-买入次数": 334, "上榜后3天-平均涨幅": 0.5825979854,
          "上榜后3天-上涨概率": 46.1077844311,
          "上榜后5天-买入次数": 305, "上榜后5天-平均涨幅": 1.5465641435,
          "上榜后5天-上涨概率": 48.5245901639,
          "上榜后10天-买入次数": 205, "上榜后10天-平均涨幅": 3.7024245527,
          "上榜后10天-上涨概率": 47.3170731707,
        },
        {
          "序号": 2, "营业部名称": "知名游资席位",
          "上榜后1天-买入次数": 5, "上榜后1天-平均涨幅": 4.5,
          "上榜后1天-上涨概率": 60.0,
          "上榜后2天-买入次数": 5, "上榜后2天-平均涨幅": 1.5,
          "上榜后2天-上涨概率": 55.0,
          "上榜后3天-买入次数": 4, "上榜后3天-平均涨幅": 2.5,
          "上榜后3天-上涨概率": 65.0,
          "上榜后5天-买入次数": 3, "上榜后5天-平均涨幅": 3.5,
          "上榜后5天-上涨概率": 70.0,
          "上榜后10天-买入次数": 2, "上榜后10天-平均涨幅": 8.5,
          "上榜后10天-上涨概率": 80.0,
        },
        {
          "序号": 3, "营业部名称": "样本不足席位",
          "上榜后1天-买入次数": 3, "上榜后1天-平均涨幅": -1.2,
          "上榜后1天-上涨概率": 40.0,
          "上榜后2天-买入次数": 3, "上榜后2天-平均涨幅": null,
          "上榜后2天-上涨概率": null,
          "上榜后3天-买入次数": null, "上榜后3天-平均涨幅": null,
          "上榜后3天-上涨概率": null,
          "上榜后5天-买入次数": null, "上榜后5天-平均涨幅": null,
          "上榜后5天-上涨概率": null,
          "上榜后10天-买入次数": null, "上榜后10天-平均涨幅": null,
          "上榜后10天-上涨概率": null,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("lhbSeatRank", { period: "近一月", limit: 2 });
  assert.equal(requests[0].action, "lhb_seat_rank");
  assert.equal(requests[0].params.period, "近一月");
  assert.equal(result.data.fields.length, 17);
  assert.deepEqual(result.data.fields, [
    "period", "seat_name", "buy_count_1d", "avg_return_1d", "win_probability_1d",
    "buy_count_2d", "avg_return_2d", "win_probability_2d",
    "buy_count_3d", "avg_return_3d", "win_probability_3d",
    "buy_count_5d", "avg_return_5d", "win_probability_5d",
    "buy_count_10d", "avg_return_10d", "win_probability_10d",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].seat_name, "知名游资席位");
  assert.equal(result.data.rows[0].win_probability_1d, 60);
  assert.equal(result.data.rows[0].buy_count_10d, 2);
  assert.equal(result.data.rows[0].avg_return_10d, 8.5);
  assert.equal(result.data.rows[0].win_probability_10d, 80);
  assert.equal(result.data.rows[1].seat_name, "深股通专用");
  assert.equal(result.data.rows[1].win_probability_1d, 48.9010989011);
  assert.equal(result.data.rows[1].avg_return_10d, 3.7024245527);

  const defaults = await provider.fetch("lhbSeatRank", { limit: 1 });
  assert.equal(requests[1].params.period, "近一月");
  assert.equal(defaults.data.count, 1);
  assert.equal(defaults.data.rows[0].seat_name, "知名游资席位");
});

test("akshare provider maps research reports with dynamic forecast years and date sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      columns: [
        "序号", "股票代码", "股票简称", "报告名称", "东财评级", "机构", "近一月个股研报数",
        "2026-盈利预测-收益", "2026-盈利预测-市盈率",
        "2027-盈利预测-收益", "2027-盈利预测-市盈率",
        "2028-盈利预测-收益", "2028-盈利预测-市盈率",
        "行业", "日期", "报告PDF链接",
      ],
      rows: [
        {
          "序号": 2, "股票代码": "600519", "股票简称": "贵州茅台",
          "报告名称": "三季度业绩增速转正，市场化改革重塑渠道和价格体系",
          "东财评级": "增持", "机构": "太平洋", "近一月个股研报数": 1,
          "2026-盈利预测-收益": 67.03, "2026-盈利预测-市盈率": 20.92,
          "2027-盈利预测-收益": 69.45, "2027-盈利预测-市盈率": 20.19,
          "2028-盈利预测-收益": 72.09, "2028-盈利预测-市盈率": 19.45,
          "行业": "白酒Ⅱ", "日期": "2026-11-13",
          "报告PDF链接": "https://pdf.dfcfw.com/pdf/H3_AP202611131831700667_1.pdf",
        },
        {
          "序号": 1, "股票代码": "600519", "股票简称": "贵州茅台",
          "报告名称": "利润略超预期，盈利筑底企稳",
          "东财评级": "买入", "机构": "中邮证券", "近一月个股研报数": 1,
          "2026-盈利预测-收益": 66.87, "2026-盈利预测-市盈率": 21.57,
          "2027-盈利预测-收益": 70.66, "2027-盈利预测-市盈率": 20.42,
          "2028-盈利预测-收益": 75.16, "2028-盈利预测-市盈率": 19.19,
          "行业": "白酒Ⅱ", "日期": "2026-11-19",
          "报告PDF链接": "https://pdf.dfcfw.com/pdf/H3_AP202611191831864270_1.pdf",
        },
        {
          "序号": 3, "股票代码": "600519", "股票简称": "贵州茅台",
          "报告名称": "利润略超预期，盈利筑底企稳",
          "东财评级": "买入", "机构": "中邮证券", "近一月个股研报数": 1,
          "2026-盈利预测-收益": 1, "2026-盈利预测-市盈率": 1,
          "2027-盈利预测-收益": 1, "2027-盈利预测-市盈率": 1,
          "2028-盈利预测-收益": 1, "2028-盈利预测-市盈率": 1,
          "行业": "白酒Ⅱ", "日期": "2026-11-19",
          "报告PDF链接": "https://pdf.dfcfw.com/pdf/dup.pdf",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("researchReport", { code: "sh600519", limit: 2 });
  assert.equal(requests[0].action, "research_report_list");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.fields.length, 18);
  assert.deepEqual(result.data.fields, [
    "stock_code", "stock_name", "report_title", "rating", "institution",
    "report_count_1m", "forecast_year_1", "forecast_eps_1", "forecast_pe_1",
    "forecast_year_2", "forecast_eps_2", "forecast_pe_2",
    "forecast_year_3", "forecast_eps_3", "forecast_pe_3",
    "industry", "date", "pdf_url",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].stock_code, "sh600519");
  assert.equal(result.data.rows[0].report_title, "利润略超预期，盈利筑底企稳");
  assert.equal(result.data.rows[0].institution, "中邮证券");
  assert.equal(result.data.rows[0].rating, "买入");
  assert.equal(result.data.rows[0].date, "2026-11-19");
  assert.equal(result.data.rows[0].forecast_year_1, "2026");
  assert.equal(result.data.rows[0].forecast_eps_1, 66.87);
  assert.equal(result.data.rows[0].forecast_pe_1, 21.57);
  assert.equal(result.data.rows[0].forecast_year_2, "2027");
  assert.equal(result.data.rows[0].forecast_eps_2, 70.66);
  assert.equal(result.data.rows[0].forecast_pe_2, 20.42);
  assert.equal(result.data.rows[0].forecast_year_3, "2028");
  assert.equal(result.data.rows[0].forecast_eps_3, 75.16);
  assert.equal(result.data.rows[0].forecast_pe_3, 19.19);
  assert.equal(result.data.rows[0].pdf_url, "https://pdf.dfcfw.com/pdf/H3_AP202611191831864270_1.pdf");
  assert.equal(result.data.rows[1].institution, "太平洋");
  assert.equal(result.data.rows[1].date, "2026-11-13");
});

test("akshare provider maps China bond yield curves with curve filter and default 30-day window", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "曲线名称": "中债中短期票据收益率曲线(AAA)", "日期": "2026-12-01",
          "3月": 1.45, "6月": 1.4598, "1年": 1.4698, "3年": 1.6683,
          "5年": 1.7698, "7年": 1.9049, "10年": 2.0104, "30年": null,
        },
        {
          "曲线名称": "中债国债收益率曲线", "日期": "2026-12-01",
          "3月": 1.19, "6月": 1.19, "1年": 1.1713, "3年": 1.1877,
          "5年": 1.3075, "7年": 1.3833, "10年": 1.5626, "30年": 2.0471,
        },
        {
          "曲线名称": "中债国债收益率曲线", "日期": "2026-12-02",
          "3月": 1.18, "6月": 1.18, "1年": 1.16, "3年": 1.18,
          "5年": 1.30, "7年": 1.38, "10年": 1.56, "30年": 2.04,
        },
        {
          "曲线名称": "中债国债收益率曲线", "日期": "2026-12-02",
          "3月": 9, "6月": 9, "1年": 9, "3年": 9,
          "5年": 9, "7年": 9, "10年": 9, "30年": 9,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("chinaBondYield", {
    curve: "中债国债收益率曲线", start_date: "2026-12-01", end_date: "2026-12-02", limit: 2,
  });
  assert.equal(requests[0].action, "china_bond_yield");
  assert.equal(requests[0].params.start_date, "20261201");
  assert.equal(requests[0].params.end_date, "20261202");
  assert.deepEqual(result.data.fields, [
    "curve_name", "date", "yield_3m", "yield_6m", "yield_1y", "yield_3y",
    "yield_5y", "yield_7y", "yield_10y", "yield_30y",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].curve_name, "中债国债收益率曲线");
  assert.equal(result.data.rows[0].date, "2026-12-02");
  assert.equal(result.data.rows[0].yield_10y, 1.56);
  assert.equal(result.data.rows[0].yield_30y, 2.04);
  assert.equal(result.data.rows[1].date, "2026-12-01");
  assert.equal(result.data.rows[1].yield_1y, 1.1713);
  assert.equal(result.data.rows[1].yield_30y, 2.0471);

  const defaults = await provider.fetch("chinaBondYield", { limit: 1 });
  assert.equal(requests[1].params.start_date, "20261117");
  assert.equal(requests[1].params.end_date, "20261216");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps China/US treasury yields with date filter and default window", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-15",
          "中国国债收益率2年": 1.14, "中国国债收益率5年": 1.238,
          "中国国债收益率10年": 1.501, "中国国债收益率30年": 1.938,
          "中国国债收益率10年-2年": 0.361, "中国GDP年增率": 5.2,
          "美国国债收益率2年": 3.55, "美国国债收益率5年": 3.7,
          "美国国债收益率10年": 4.16, "美国国债收益率30年": 4.74,
          "美国国债收益率10年-2年": 0.61, "美国GDP年增率": 2.4,
        },
        {
          "日期": "2026-12-16",
          "中国国债收益率2年": 1.13, "中国国债收益率5年": 1.2394,
          "中国国债收益率10年": 1.5018, "中国国债收益率30年": 1.9643,
          "中国国债收益率10年-2年": 0.3718, "中国GDP年增率": 5.2,
          "美国国债收益率2年": 3.52, "美国国债收益率5年": 3.68,
          "美国国债收益率10年": 4.14, "美国国债收益率30年": 4.72,
          "美国国债收益率10年-2年": 0.62, "美国GDP年增率": 2.4,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("chinaUsYield", { date: "2026-12-16", limit: 5 });
  assert.equal(requests[0].action, "china_us_yield_list");
  assert.equal(requests[0].params.start_date, "20261216");
  assert.deepEqual(result.data.fields, [
    "date", "cn_yield_2y", "cn_yield_5y", "cn_yield_10y", "cn_yield_30y",
    "cn_yield_spread_10y2y", "cn_gdp_yoy",
    "us_yield_2y", "us_yield_5y", "us_yield_10y", "us_yield_30y",
    "us_yield_spread_10y2y", "us_gdp_yoy",
  ]);
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows[0].date, "2026-12-16");
  assert.equal(result.data.rows[0].cn_yield_10y, 1.5018);
  assert.equal(result.data.rows[0].us_yield_10y, 4.14);
  assert.equal(result.data.rows[0].us_yield_spread_10y2y, 0.62);
  assert.equal(result.data.rows[0].cn_gdp_yoy, 5.2);
  assert.equal(result.data.rows[0].us_yield_30y, 4.72);

  const defaults = await provider.fetch("chinaUsYield", { limit: 1 });
  assert.equal(requests[1].params.start_date, "20261117");
  assert.equal(defaults.data.count, 1);
  assert.equal(defaults.data.rows[0].date, "2026-12-16");
});

test("akshare provider maps LHB stock institution stats with net buy sort and code normalization", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "代码": "920309", "名称": "菊乐股份", "收盘价": 38.29,
          "涨跌幅": -2.3214, "龙虎榜成交金额": 735877997.7, "上榜次数": 18,
          "机构买入额": 96223258.38, "机构买入次数": 25,
          "机构卖出额": 86625258.93, "机构卖出次数": 24,
          "机构净买额": 9597999.45, "近1个月涨跌幅": 19.95614035,
          "近3个月涨跌幅": 19.95614035, "近6个月涨跌幅": 19.95614035,
          "近1年涨跌幅": 19.95614035,
        },
        {
          "序号": 1, "代码": "000530", "名称": "冰山冷热", "收盘价": 12.37,
          "涨跌幅": -9.9709, "龙虎榜成交金额": 15335845639.15, "上榜次数": 22,
          "机构买入额": 4433720821.96, "机构买入次数": 59,
          "机构卖出额": 3790678299.56, "机构卖出次数": 62,
          "机构净买额": 643042522.4, "近1个月涨跌幅": 19.74830591,
          "近3个月涨跌幅": 141.13060429, "近6个月涨跌幅": 126.3669754,
          "近1年涨跌幅": 52.56968305,
        },
        {
          "序号": 3, "代码": "000530", "名称": "冰山冷热", "收盘价": 12.37,
          "涨跌幅": -9.9709, "龙虎榜成交金额": 1, "上榜次数": 1,
          "机构买入额": 1, "机构买入次数": 1, "机构卖出额": 1, "机构卖出次数": 1,
          "机构净买额": 1, "近1个月涨跌幅": 1, "近3个月涨跌幅": 1,
          "近6个月涨跌幅": 1, "近1年涨跌幅": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("lhbStockStats", { period: "近一月", limit: 2 });
  assert.equal(requests[0].action, "lhb_stock_statistic");
  assert.equal(requests[0].params.period, "近一月");
  assert.deepEqual(result.data.fields, [
    "period", "code", "name", "close_price", "change_pct", "lhb_amount", "lhb_count",
    "institution_buy_amount", "institution_buy_count", "institution_sell_amount",
    "institution_sell_count", "institution_net_buy",
    "return_1m", "return_3m", "return_6m", "return_1y",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz000530");
  assert.equal(result.data.rows[0].name, "冰山冷热");
  assert.equal(result.data.rows[0].close_price, 12.37);
  assert.equal(result.data.rows[0].lhb_count, 22);
  assert.equal(result.data.rows[0].institution_buy_count, 59);
  assert.equal(result.data.rows[0].institution_sell_count, 62);
  assert.equal(result.data.rows[0].institution_net_buy, 643042522.4);
  assert.equal(result.data.rows[0].return_1y, 52.56968305);
  assert.equal(result.data.rows[1].code, "bj920309");
  assert.equal(result.data.rows[1].institution_net_buy, 9597999.45);
});

test("akshare provider maps LHB trader stats with amount sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 2, "营业部名称": "沪股通专用", "龙虎榜成交金额": 69076281250.01,
          "上榜次数": 675, "买入额": 35509190033.28, "买入次数": 326,
          "卖出额": 33567091216.73, "卖出次数": 349,
        },
        {
          "序号": 1, "营业部名称": "深股通专用", "龙虎榜成交金额": 81351441772.3501,
          "上榜次数": 465, "买入额": 43176429078.68, "买入次数": 462,
          "卖出额": 38175012693.67, "卖出次数": 464,
        },
        {
          "序号": 3, "营业部名称": "深股通专用", "龙虎榜成交金额": 1,
          "上榜次数": 1, "买入额": 1, "买入次数": 1, "卖出额": 1, "卖出次数": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("lhbTraderStats", { period: "近一月", limit: 2 });
  assert.equal(requests[0].action, "lhb_trader_statistic");
  assert.equal(requests[0].params.period, "近一月");
  assert.deepEqual(result.data.fields, [
    "period", "seat_name", "lhb_amount", "lhb_count",
    "buy_amount", "buy_count", "sell_amount", "sell_count",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].seat_name, "深股通专用");
  assert.equal(result.data.rows[0].lhb_amount, 81351441772.3501);
  assert.equal(result.data.rows[0].lhb_count, 465);
  assert.equal(result.data.rows[0].buy_amount, 43176429078.68);
  assert.equal(result.data.rows[0].buy_count, 462);
  assert.equal(result.data.rows[0].sell_amount, 38175012693.67);
  assert.equal(result.data.rows[0].sell_count, 464);
  assert.equal(result.data.rows[1].seat_name, "沪股通专用");
  assert.equal(result.data.rows[1].lhb_amount, 69076281250.01);
  assert.equal(result.data.rows[1].lhb_count, 675);
});

test("akshare provider maps announcement metadata with code sort, dedupe and code filter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "代码": "300927", "名称": "江天化学",
          "公告标题": "江天化学:2026年第二次临时股东会决议公告",
          "公告类型": "股东大会决议公告", "公告日期": "2026-12-15",
          "网址": "https://data.eastmoney.com/notices/detail/300927/AN202612151832744242.html",
        },
        {
          "代码": "300688", "名称": "创业黑马",
          "公告标题": "创业黑马:关于发行股份及支付现金购买资产的法律意见书",
          "公告类型": "法律意见书", "公告日期": "2026-12-15",
          "网址": "https://data.eastmoney.com/notices/detail/300688/AN202612151832746696.html",
        },
        {
          "代码": "000001", "名称": "平安银行",
          "公告标题": "平安银行:关于召开2026年第一次临时股东大会的通知",
          "公告类型": "股东大会通知", "公告日期": "2026-12-15",
          "网址": "https://data.eastmoney.com/notices/detail/000001/AN202612151000000001.html",
        },
        {
          "代码": "300927", "名称": "江天化学",
          "公告标题": "江天化学:2026年第二次临时股东会决议公告",
          "公告类型": "重复", "公告日期": "2026-12-15",
          "网址": "https://data.eastmoney.com/notices/detail/300927/dup.html",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("announcement", { date: "2026-12-15", limit: 2 });
  assert.equal(requests[0].action, "notice_report_list");
  assert.equal(requests[0].params.symbol, "全部");
  assert.equal(requests[0].params.date, "20261215");
  assert.deepEqual(result.data.fields, ["code", "name", "title", "notice_type", "date", "url"]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz000001");
  assert.equal(result.data.rows[0].name, "平安银行");
  assert.equal(result.data.rows[0].notice_type, "股东大会通知");
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[1].code, "sz300688");
  assert.equal(result.data.rows[1].title, "创业黑马:关于发行股份及支付现金购买资产的法律意见书");

  const filtered = await provider.fetch("announcement", { date: "2026-12-15", code: "300927", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sz300927");
  assert.equal(filtered.data.rows[0].title, "江天化学:2026年第二次临时股东会决议公告");

  const defaults = await provider.fetch("announcement", { limit: 1 });
  assert.equal(requests[2].params.date, "20261215");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps limit-down pool rows with time normalization and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "605255", "名称": "天普股份", "涨跌幅": -10.0018548965,
          "最新价": 48.5, "成交额": 155008678, "流通市值": 6502880000.0,
          "总市值": 6502880000.0, "动态市盈率": -306.0982971191,
          "换手率": 2.3380072117, "封单资金": 1523433,
          "最后封板时间": "150000", "板上成交额": 292458782,
          "连续跌停": 1, "开板次数": 4, "所属行业": "汽车零部",
        },
        {
          "序号": 2, "代码": "600396", "名称": "华电辽能", "涨跌幅": -10.0397615433,
          "最新价": 9.05, "成交额": 1957497744, "流通市值": 13327996693.85,
          "总市值": 13327996684.800001, "动态市盈率": -101.5558853149,
          "换手率": 14.3481807709, "封单资金": 1643480,
          "最后封板时间": "150000", "板上成交额": 3121328809,
          "连续跌停": 1, "开板次数": 22, "所属行业": "电力",
        },
        {
          "序号": 3, "代码": "605255", "名称": "天普股份", "涨跌幅": 0,
          "最新价": 1, "成交额": 1, "流通市值": 1, "总市值": 1,
          "动态市盈率": 1, "换手率": 1, "封单资金": 1,
          "最后封板时间": "150000", "板上成交额": 1,
          "连续跌停": 1, "开板次数": 1, "所属行业": "重复",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("limitDown", { date: "2026-12-16", limit: 2 });
  assert.equal(requests[0].action, "limit_down_pool");
  assert.equal(requests[0].params.date, "20261216");
  assert.deepEqual(result.data.fields, [
    "code", "name", "change_pct", "price", "amount", "float_market_cap",
    "total_market_cap", "dynamic_pe", "turnover_rate", "seal_amount",
    "last_seal_time", "seal_amount_board", "consecutive_limit_down",
    "open_count", "industry",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sh605255");
  assert.equal(result.data.rows[0].name, "天普股份");
  assert.equal(result.data.rows[0].last_seal_time, "15:00:00");
  assert.equal(result.data.rows[0].change_pct, -10.0018548965);
  assert.equal(result.data.rows[0].dynamic_pe, -306.0982971191);
  assert.equal(result.data.rows[0].open_count, 4);
  assert.equal(result.data.rows[1].code, "sh600396");
  assert.equal(result.data.rows[1].open_count, 22);

  const defaults = await provider.fetch("limitDown", { limit: 1 });
  assert.equal(requests[1].params.date, "20261216");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps strong pool rows with numeric fields and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "300508", "名称": "维宏股份", "涨跌幅": 20.0,
          "最新价": 54.96, "涨停价": 54.96, "成交额": 1069820784,
          "流通市值": 4550017103.28, "总市值": 6029770970.4,
          "换手率": 24.5884399414, "涨速": 0.0, "是否新高": "是",
          "量比": 10.5328388214, "涨停统计": "1/1", "入选理由": "60日新高",
          "所属行业": "计算机设",
        },
        {
          "序号": 2, "代码": "300608", "名称": "思特奇", "涨跌幅": 19.977678299,
          "最新价": 10.75, "涨停价": 10.75, "成交额": 474574144,
          "流通市值": 3271935123.5, "总市值": 3741313040.0,
          "换手率": 15.2167377472, "涨速": 0.0, "是否新高": "是",
          "量比": 5.2624526024, "涨停统计": "1/1", "入选理由": "60日新高",
          "所属行业": "软件开发",
        },
        {
          "序号": 3, "代码": "300508", "名称": "维宏股份", "涨跌幅": 0,
          "最新价": 1, "涨停价": 1, "成交额": 1, "流通市值": 1,
          "总市值": 1, "换手率": 1, "涨速": 1, "是否新高": "否",
          "量比": 1, "涨停统计": "0/0", "入选理由": "重复", "所属行业": "重复",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("strongPool", { date: "2026-12-16", limit: 2 });
  assert.equal(requests[0].action, "strong_pool");
  assert.equal(requests[0].params.date, "20261216");
  assert.deepEqual(result.data.fields, [
    "code", "name", "change_pct", "price", "limit_price", "amount",
    "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
    "is_new_high", "volume_ratio", "limit_up_stats", "reason", "industry",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz300508");
  assert.equal(result.data.rows[0].name, "维宏股份");
  assert.equal(result.data.rows[0].limit_price, 54.96);
  assert.equal(result.data.rows[0].volume_ratio, 10.5328388214);
  assert.equal(result.data.rows[0].is_new_high, "是");
  assert.equal(result.data.rows[0].limit_up_stats, "1/1");
  assert.equal(result.data.rows[0].reason, "60日新高");
  assert.equal(result.data.rows[1].code, "sz300608");

  const defaults = await provider.fetch("strongPool", { limit: 1 });
  assert.equal(requests[1].params.date, "20261216");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps previous limit-up pool rows with seal time and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "000559", "名称": "万向钱潮", "涨跌幅": -1.2406947613,
          "最新价": 11.94, "涨停价": 13.3, "成交额": 2590199136,
          "流通市值": 39725324024.159996, "总市值": 39748511217.6,
          "换手率": 6.4117999077, "涨速": 0.0, "振幅": 5.7899093628,
          "昨日封板时间": "102554", "昨日连板数": 1, "涨停统计": "2/1",
          "所属行业": "汽车零部",
        },
        {
          "序号": 2, "代码": "000572", "名称": "海马汽车", "涨跌幅": -5.5718474388,
          "最新价": 3.22, "涨停价": 3.75, "成交额": 712804928,
          "流通市值": 5288054875.740001, "总市值": 5295729311.04,
          "换手率": 13.7060165405, "涨速": 0.0, "振幅": 6.7448682785,
          "昨日封板时间": "095112", "昨日连板数": 2, "涨停统计": "3/2",
          "所属行业": "乘用车",
        },
        {
          "序号": 3, "代码": "000559", "名称": "万向钱潮", "涨跌幅": 0,
          "最新价": 1, "涨停价": 1, "成交额": 1, "流通市值": 1,
          "总市值": 1, "换手率": 1, "涨速": 1, "振幅": 1,
          "昨日封板时间": "102554", "昨日连板数": 1, "涨停统计": "重复",
          "所属行业": "重复",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("previousLimitUp", { date: "2026-12-16", limit: 2 });
  assert.equal(requests[0].action, "previous_limit_up_pool");
  assert.equal(requests[0].params.date, "20261216");
  assert.deepEqual(result.data.fields, [
    "code", "name", "change_pct", "price", "limit_price", "amount",
    "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
    "amplitude", "previous_seal_time", "previous_streak", "limit_up_stats",
    "industry",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz000559");
  assert.equal(result.data.rows[0].name, "万向钱潮");
  assert.equal(result.data.rows[0].previous_seal_time, "10:25:54");
  assert.equal(result.data.rows[0].previous_streak, 1);
  assert.equal(result.data.rows[0].limit_up_stats, "2/1");
  assert.equal(result.data.rows[0].amplitude, 5.7899093628);
  assert.equal(result.data.rows[1].code, "sz000572");
  assert.equal(result.data.rows[1].previous_seal_time, "09:51:12");
  assert.equal(result.data.rows[1].previous_streak, 2);

  const defaults = await provider.fetch("previousLimitUp", { limit: 1 });
  assert.equal(requests[1].params.date, "20261216");
  assert.equal(defaults.data.count, 1);
});

test("akshare provider maps CNINFO company profile with dates and 26 fields", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "公司名称": "贵州茅台酒股份有限公司", "英文名称": "Kweichow Moutai Co., Ltd.",
          "曾用简称": "", "A股代码": "600519", "A股简称": "贵州茅台",
          "B股代码": "", "B股简称": "", "H股代码": "", "H股简称": "",
          "入选指数": "ESG 300,分析师指数,国证A50,国证Ａ指,国证红利,国证治理,巨潮100,巨潮大盘,央视50",
          "所属市场": "上交所", "所属行业": "酒、饮料和精制茶制造业",
          "法人代表": "陈华", "注册资金": "125008.1601",
          "成立日期": "1999-11-20T00:00:00.000", "上市日期": "2001-08-27T00:00:00.000",
          "官方网站": "www.moutaichina.com", "电子邮箱": "mtdm@moutaichina.com",
          "联系电话": "0851-22386002", "传真": "0851-22386193",
          "注册地址": "贵州省仁怀市茅台镇", "办公地址": "贵州省仁怀市茅台镇",
          "邮政编码": "564501",
          "主营业务": "贵州茅台酒系列产品的产品研制、酿造生产、包装和销售。",
          "经营范围": "茅台酒系列产品的生产与销售。",
          "机构简介": "公司于1999年11月20日发起设立。",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("companyProfile", { code: "600519" });
  assert.equal(requests[0].action, "company_profile");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.count, 1);
  assert.equal(result.data.fields.length, 28);
  assert.equal(result.data.fields[0], "code");
  assert.equal(result.data.fields[25], "company_intro");
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[0].company_name, "贵州茅台酒股份有限公司");
  assert.equal(result.data.rows[0].english_name, "Kweichow Moutai Co., Ltd.");
  assert.equal(result.data.rows[0].short_name, "贵州茅台");
  assert.equal(result.data.rows[0].registered_capital_wan, 125008.1601);
  assert.equal(result.data.rows[0].founded_date, "1999-11-20");
  assert.equal(result.data.rows[0].listed_date, "2001-08-27");
  assert.equal(result.data.rows[0].b_share_code, "");
  assert.equal(result.data.rows[0].market, "上交所");
  assert.equal(result.data.rows[0].legal_representative, "陈华");

  const defaults = await provider.fetch("companyProfile", {});
  assert.equal(requests[1].action, "company_profile");
  assert.equal(requests[1].params.symbol, "600519");
});

test("akshare provider maps business composition to latest report date sorted by revenue", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "股票代码": "600519", "报告日期": "2026-06-30", "分类类型": "按产品分类",
          "主营构成": "茅台酒", "主营收入": 90000000000.0, "收入比例": 0.86,
          "主营成本": null, "成本比例": null, "主营利润": null, "利润比例": null,
          "毛利率": null,
        },
        {
          "股票代码": "600519", "报告日期": "2026-09-30", "分类类型": "按产品分类",
          "主营构成": "茅台酒", "主营收入": 112925452300.0, "收入比例": 0.862219,
          "主营成本": null, "成本比例": null, "主营利润": null, "利润比例": null,
          "毛利率": null,
        },
        {
          "股票代码": "600519", "报告日期": "2026-09-30", "分类类型": "按产品分类",
          "主营构成": "系列酒", "主营收入": 17968542700.0, "收入比例": 0.137195,
          "主营成本": null, "成本比例": null, "主营利润": null, "利润比例": null,
          "毛利率": null,
        },
        {
          "股票代码": "600519", "报告日期": "2026-09-30", "分类类型": "按地区分类",
          "主营构成": "国内", "主营收入": 129252586100.0, "收入比例": 0.986881,
          "主营成本": null, "成本比例": null, "主营利润": null, "利润比例": null,
          "毛利率": null,
        },
        {
          "股票代码": "600519", "报告日期": "2026-09-30", "分类类型": "按地区分类",
          "主营构成": "国外", "主营收入": 1641408900.0, "收入比例": 0.012533,
          "主营成本": null, "成本比例": null, "主营利润": null, "利润比例": null,
          "毛利率": null,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("businessComposition", { code: "600519", limit: 2 });
  assert.equal(requests[0].action, "business_composition");
  assert.equal(requests[0].params.symbol, "SH600519");
  assert.deepEqual(result.data.fields, [
    "code", "report_date", "category_type", "composition", "revenue",
    "revenue_ratio", "cost", "cost_ratio", "profit", "profit_ratio",
    "gross_margin",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].composition, "国内");
  assert.equal(result.data.rows[0].revenue, 129252586100);
  assert.equal(result.data.rows[0].category_type, "按地区分类");
  assert.equal(result.data.rows[0].cost, null);
  assert.equal(result.data.rows[1].composition, "茅台酒");
  assert.equal(result.data.rows[1].revenue, 112925452300);
  assert.equal(result.data.rows[1].revenue_ratio, 0.862219);
  assert.equal(result.data.rows.every((row) => row.report_date === "2026-09-30"), true);

  const historical = await provider.fetch("businessComposition", { code: "sh600519", report_date: "2026-06-30" });
  assert.equal(requests[1].params.symbol, "SH600519");
  assert.equal(historical.data.count, 1);
  assert.equal(historical.data.rows[0].report_date, "2026-06-30");
  assert.equal(historical.data.rows[0].revenue, 90000000000);
});

test("akshare provider maps ETF spot rows sorted by amount with code filter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "代码": "sz159998", "名称": "计算机ETF天弘", "最新价": 0.818,
          "涨跌额": 0.001, "涨跌幅": 0.122, "买入": 0.817, "卖出": 0.818,
          "昨收": 0.817, "今开": 0.812, "最高": 0.825, "最低": 0.808,
          "成交量": 81914300, "成交额": 66814729,
        },
        {
          "代码": "sz159997", "名称": "电子ETF天弘", "最新价": 1.565,
          "涨跌额": 0.011, "涨跌幅": 0.708, "买入": 1.565, "卖出": 1.566,
          "昨收": 1.554, "今开": 1.537, "最高": 1.592, "最低": 1.533,
          "成交量": 22390200, "成交额": 34831825,
        },
        {
          "代码": "sh510300", "名称": "沪深300ETF华泰柏瑞", "最新价": 4.28,
          "涨跌额": -0.01, "涨跌幅": -0.233, "买入": 4.279, "卖出": 4.28,
          "昨收": 4.29, "今开": 4.287, "最高": 4.3, "最低": 4.269,
          "成交量": 587000000, "成交额": 2510000000,
        },
        {
          "代码": "sz159998", "名称": "计算机ETF天弘", "最新价": 0.1,
          "涨跌额": 0, "涨跌幅": 0, "买入": 0, "卖出": 0, "昨收": 0,
          "今开": 0, "最高": 0, "最低": 0, "成交量": 1, "成交额": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("etfSpot", { limit: 2 });
  assert.equal(requests[0].action, "etf_spot");
  assert.deepEqual(result.data.fields, [
    "code", "name", "price", "change", "change_pct", "bid", "ask",
    "prev_close", "open", "high", "low", "volume", "amount",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sh510300");
  assert.equal(result.data.rows[0].name, "沪深300ETF华泰柏瑞");
  assert.equal(result.data.rows[0].price, 4.28);
  assert.equal(result.data.rows[0].change_pct, -0.233);
  assert.equal(result.data.rows[0].amount, 2510000000);
  assert.equal(result.data.rows[1].code, "sz159998");
  assert.equal(result.data.rows[1].volume, 81914300);

  const filtered = await provider.fetch("etfSpot", { code: "159997", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sz159997");
  assert.equal(filtered.data.rows[0].name, "电子ETF天弘");
});

test("akshare provider maps convertible bond rows sorted by amount with code filter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          symbol: "sh110084", name: "燃23转债", trade: "118.996",
          pricechange: "2.333", changepercent: "2.000", buy: "118.990",
          sell: "119.000", settlement: "116.663", open: "117.000",
          high: "119.500", low: "116.500", volume: 3663120,
          amount: 439132770, code: "110084", ticktime: "15:00:00",
        },
        {
          symbol: "sz123456", name: "测试转债", trade: "120.500",
          pricechange: "-0.500", changepercent: "-0.413", buy: "120.490",
          sell: "120.500", settlement: "121.000", open: "121.100",
          high: "121.200", low: "120.000", volume: 4000000,
          amount: 500000000, code: "123456", ticktime: "15:00:02",
        },
        {
          symbol: "bj810011", name: "优机定转", trade: "0.000",
          pricechange: "0.000", changepercent: "0.000", buy: "0.000",
          sell: "0.000", settlement: "99.800", open: "0.000",
          high: "0.000", low: "0.000", volume: 0,
          amount: 0, code: "810011", ticktime: "15:30:02",
        },
        {
          symbol: "sh110084", name: "燃23转债", trade: "1.000",
          pricechange: "0.000", changepercent: "0.000", buy: "0.000",
          sell: "0.000", settlement: "1.000", open: "0.000",
          high: "0.000", low: "0.000", volume: 1,
          amount: 1, code: "110084", ticktime: "15:00:00",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("convertibleBond", { limit: 2 });
  assert.equal(requests[0].action, "convertible_bond_spot");
  assert.deepEqual(result.data.fields, [
    "code", "name", "price", "change", "change_pct", "bid", "ask",
    "prev_close", "open", "high", "low", "volume", "amount", "ticktime",
  ]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sz123456");
  assert.equal(result.data.rows[0].name, "测试转债");
  assert.equal(result.data.rows[0].price, 120.5);
  assert.equal(result.data.rows[0].change_pct, -0.413);
  assert.equal(result.data.rows[0].amount, 500000000);
  assert.equal(result.data.rows[2 - 1].code, "sh110084");
  assert.equal(result.data.rows[1].volume, 3663120);
  assert.equal(result.data.rows[1].ticktime, "15:00:00");

  const filtered = await provider.fetch("convertibleBond", { code: "110084", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sh110084");
  assert.equal(filtered.data.rows[0].code, "sh110084");
});

test("akshare provider maps convertible bond terms preserving source order with code filter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "债券代码": "113712", "债券简称": "圣晖转债", "申购日期": "2026-11-23",
          "申购代码": "754163", "申购上限": 100, "正股代码": "603163",
          "正股简称": "圣晖集成", "正股价": 59.86, "转股价": 66.46,
          "转股价值": 90.0692, "债现价": 158.319, "转股溢价率": 75.77,
          "原股东配售-股权登记日": "2026-11-20", "原股东配售-每股配售额": 5.5,
          "发行规模": 5.5, "中签号发布日": "2026-11-25",
          "中签率": 0.00086775, "上市时间": "2026-12-14", "信用评级": "AA-",
        },
        {
          "债券代码": "123291", "债券简称": "佐力转债", "申购日期": "2026-10-29",
          "申购代码": "370181", "申购上限": 100, "正股代码": "300181",
          "正股简称": "佐力药业", "正股价": 12.93, "转股价": 13.13,
          "转股价值": 98.4768, "债现价": 131.25, "转股溢价率": 33.28,
          "原股东配售-股权登记日": "2026-10-28", "原股东配售-每股配售额": 1.9704,
          "发行规模": 13.709297, "中签号发布日": "2026-11-02",
          "中签率": 0.0038604778, "上市时间": "2026-11-13", "信用评级": "AA",
        },
        {
          "债券代码": "113712", "债券简称": "圣晖转债", "申购日期": "2020-01-01",
          "申购代码": "000000", "申购上限": 1, "正股代码": "603163",
          "正股简称": "重复", "正股价": 1, "转股价": 1, "转股价值": 1,
          "债现价": 1, "转股溢价率": 1, "原股东配售-股权登记日": "2020-01-01",
          "原股东配售-每股配售额": 1, "发行规模": 1, "中签号发布日": "2020-01-01",
          "中签率": 1, "上市时间": "2020-01-01", "信用评级": "重复",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("convertibleBondTerms", { limit: 2 });
  assert.equal(requests[0].action, "convertible_bond_list");
  assert.equal(result.data.fields.length, 19);
  assert.equal(result.data.fields[0], "code");
  assert.equal(result.data.fields[18], "credit_rating");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sh113712");
  assert.equal(result.data.rows[0].name, "圣晖转债");
  assert.equal(result.data.rows[0].stock_code, "sh603163");
  assert.equal(result.data.rows[0].conversion_price, 66.46);
  assert.equal(result.data.rows[0].conversion_premium_rate, 75.77);
  assert.equal(result.data.rows[0].lottery_rate, 0.00086775);
  assert.equal(result.data.rows[0].credit_rating, "AA-");
  assert.equal(result.data.rows[1].code, "sz123291");
  assert.equal(result.data.rows[1].stock_code, "sz300181");
  assert.equal(result.data.rows[1].issue_size, 13.709297);

  const filtered = await provider.fetch("convertibleBondTerms", { code: "123291", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sz123291");
});

test("akshare provider maps CNINFO share capital with date range defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "证券简称": "贵州茅台", "机构名称": "贵州茅台酒股份有限公司",
          "总股本": 125008.1601, "已流通股份": 125008.1601, "流通受限股份": null,
          "人民币普通股": 125008.1601, "国家持股": null, "国有法人持股": null,
          "境内法人持股": null, "境外法人持股": null, "自然人持股": null,
          "内部职工股": null, "高管股": null, "优先股": null,
          "境外上市外资股-H股": null, "境内上市外资股-B股": null,
          "其他未流通股": null, "控股股东、实际控制人": null,
          "变动原因": "股份回购", "公告日期": "2026-05-28",
          "证券代码": "600519", "变动日期": "2026-05-28",
        },
        {
          "证券简称": "贵州茅台", "机构名称": "贵州茅台酒股份有限公司",
          "总股本": 125008.1601, "已流通股份": 125008.1601, "流通受限股份": null,
          "人民币普通股": 125008.1601, "国家持股": null, "国有法人持股": null,
          "境内法人持股": null, "境外法人持股": null, "自然人持股": null,
          "内部职工股": null, "高管股": null, "优先股": null,
          "境外上市外资股-H股": null, "境内上市外资股-B股": null,
          "其他未流通股": null, "控股股东、实际控制人": null,
          "变动原因": "定期报告", "公告日期": "2026-08-15",
          "证券代码": "600519", "变动日期": "2026-06-30",
        },
        {
          "证券简称": "贵州茅台", "机构名称": "贵州茅台酒股份有限公司",
          "总股本": 125008.1601, "已流通股份": 125008.1601, "流通受限股份": null,
          "人民币普通股": 125008.1601, "国家持股": null, "国有法人持股": null,
          "境内法人持股": null, "境外法人持股": null, "自然人持股": null,
          "内部职工股": null, "高管股": null, "优先股": null,
          "境外上市外资股-H股": null, "境内上市外资股-B股": null,
          "其他未流通股": null, "控股股东、实际控制人": null,
          "变动原因": "股份回购", "公告日期": "2020-01-01",
          "证券代码": "600519", "变动日期": "2020-01-01",
        },
        {
          "证券简称": "贵州茅台", "机构名称": "贵州茅台酒股份有限公司",
          "总股本": 1, "已流通股份": 1, "流通受限股份": null,
          "人民币普通股": 1, "国家持股": null, "国有法人持股": null,
          "境内法人持股": null, "境外法人持股": null, "自然人持股": null,
          "内部职工股": null, "高管股": null, "优先股": null,
          "境外上市外资股-H股": null, "境内上市外资股-B股": null,
          "其他未流通股": null, "控股股东、实际控制人": null,
          "变动原因": "定期报告", "公告日期": "2026-06-30",
          "证券代码": "600519", "变动日期": "2026-06-30",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("shareCapital", { code: "600519", limit: 2 });
  assert.equal(requests[0].action, "share_capital");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(requests[0].params.start_date, "20161216");
  assert.equal(requests[0].params.end_date, "20261216");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 21);
  assert.equal(result.data.fields[0], "code");
  assert.equal(result.data.fields[20], "controlling_shareholder");
  assert.equal(result.data.rows[0].change_date, "2026-06-30");
  assert.equal(result.data.rows[0].announcement_date, "2026-08-15");
  assert.equal(result.data.rows[0].change_reason, "定期报告");
  assert.equal(result.data.rows[0].total_shares, 125008.1601);
  assert.equal(result.data.rows[1].change_date, "2026-05-28");
  assert.equal(result.data.rows[1].change_reason, "股份回购");
  assert.equal(result.data.rows[1].code, "sh600519");
});

test("akshare provider maps Baidu valuation series sorted by date with indicator units", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { date: "2026-12-15", value: 23.18 },
        { date: "2026-12-16T00:00:00.000", value: 23.04 },
        { date: "2026-12-16", value: 1.0 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("valuation", { code: "600519", limit: 2 });
  assert.equal(requests[0].action, "valuation_baidu");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(requests[0].params.indicator, "市盈率(TTM)");
  assert.equal(requests[0].params.period, "近一年");
  assert.deepEqual(result.data.fields, ["code", "indicator", "date", "value", "unit"]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[0].indicator, "市盈率(TTM)");
  assert.equal(result.data.rows[0].date, "2026-12-16");
  assert.equal(result.data.rows[0].value, 23.04);
  assert.equal(result.data.rows[0].unit, "倍");
  assert.equal(result.data.rows[1].date, "2026-12-15");
  assert.equal(result.data.rows[1].value, 23.18);

  const marketCap = await provider.fetch("valuation", {
    code: "sh600519", indicator: "总市值", period: "近三年", limit: 1,
  });
  assert.equal(requests[1].params.indicator, "总市值");
  assert.equal(requests[1].params.period, "近三年");
  assert.equal(marketCap.data.rows[0].unit, "亿元");
});

test("akshare provider maps CNINFO controller holdings sorted by change date", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "证券代码": "920316", "证券简称": "鑫巨宏", "变动日期": "2026-12-14",
          "实际控制人名称": "孙亮亮", "控股数量": 4198, "控股比例": 66.46,
          "直接控制人名称": "无锡鑫巨宏创业投资有限公司", "控制类型": "单独控制",
        },
        {
          "证券代码": "600529", "证券简称": "山东药玻", "变动日期": "2026-12-11",
          "实际控制人名称": "中国医药集团有限公司", "控股数量": 19909,
          "控股比例": 23.07, "直接控制人名称": "中国国际医药卫生有限公司",
          "控制类型": "实际控制人",
        },
        {
          "证券代码": "600081", "证券简称": "东风科技", "变动日期": "2014-06-30",
          "实际控制人名称": "国务院国有资产监督管理委员会;法国雷诺公司",
          "控股数量": 20381, "控股比例": 65,
          "直接控制人名称": "东风汽车公司;日产自动车株式会社", "控制类型": "实际控制人",
        },
        {
          "证券代码": "920316", "证券简称": "鑫巨宏", "变动日期": "2026-12-14",
          "实际控制人名称": "孙亮亮", "控股数量": 1, "控股比例": 1,
          "直接控制人名称": "重复", "控制类型": "单独控制",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("controllerHoldings", { limit: 2 });
  assert.equal(requests[0].action, "controller_holdings");
  assert.equal(requests[0].params.symbol, "全部");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 8);
  assert.equal(result.data.fields[7], "control_type");
  assert.equal(result.data.rows[0].code, "bj920316");
  assert.equal(result.data.rows[0].change_date, "2026-12-14");
  assert.equal(result.data.rows[0].controller_name, "孙亮亮");
  assert.equal(result.data.rows[0].controlled_shares, 4198);
  assert.equal(result.data.rows[0].controlled_ratio, 66.46);
  assert.equal(result.data.rows[0].control_type, "单独控制");
  assert.equal(result.data.rows[1].code, "sh600529");
  assert.equal(result.data.rows[1].change_date, "2026-12-11");

  const filtered = await provider.fetch("controllerHoldings", {
    control_type: "一致行动人", limit: 1,
  });
  assert.equal(requests[1].params.symbol, "一致行动人");
  assert.equal(filtered.data.count, 1);
});

test("akshare provider maps Sina A-share spot rows sorted by amount with code filter", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "代码": "sz000001", "名称": "平安银行", "最新价": 12.0,
          "涨跌额": 0.1, "涨跌幅": 0.84, "买入": 11.99, "卖出": 12.0,
          "昨收": 11.9, "今开": 11.95, "最高": 12.1, "最低": 11.9,
          "成交量": 50000000, "成交额": 600000000, "时间戳": "15:00:00",
        },
        {
          "代码": "sh600519", "名称": "贵州茅台", "最新价": 1500.0,
          "涨跌额": 10.0, "涨跌幅": 0.67, "买入": 1499.99, "卖出": 1500.0,
          "昨收": 1490.0, "今开": 1495.0, "最高": 1505.0, "最低": 1490.0,
          "成交量": 2500000, "成交额": 3750000000, "时间戳": "15:00:00",
        },
        {
          "代码": "sh600519", "名称": "贵州茅台重复", "最新价": 1,
          "涨跌额": 0, "涨跌幅": 0, "买入": 1, "卖出": 1,
          "昨收": 1, "今开": 1, "最高": 1, "最低": 1,
          "成交量": 1, "成交额": 1, "时间戳": "15:00:00",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("aShareSpot", { limit: 2 });
  assert.equal(requests[0].action, "a_share_spot");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 48);
  assert.equal(result.data.fields[0], "code");
  assert.equal(result.data.fields[13], "ticktime");
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[0].name, "贵州茅台");
  assert.equal(result.data.rows[0].price, 1500);
  assert.equal(result.data.rows[0].bid, 1499.99);
  assert.equal(result.data.rows[0].ask, 1500);
  assert.equal(result.data.rows[0].volume, 2500000);
  assert.equal(result.data.rows[0].amount, 3750000000);
  assert.equal(result.data.rows[0].ticktime, "15:00:00");
  assert.equal(result.data.rows[0].amplitude, 1.006711);
  assert.equal(result.data.rows[0].avg_price, 1500);
  assert.equal(result.data.rows[0].currency, "CNY");
  assert.equal(result.data.rows[0].bid2, null);
  assert.equal(result.data.rows[1].code, "sz000001");
  assert.equal(result.data.rows[1].amplitude, 1.680672);
  assert.equal(result.data.rows[1].avg_price, 12);
  assert.equal(result.data.units.volume, "股");
  assert.equal(result.data.units.amount, "元");

  const filtered = await provider.fetch("aShareSpot", { code: "000001", limit: 10 });
  assert.equal(filtered.data.count, 1);
  assert.equal(filtered.data.rows[0].code, "sz000001");
});

test("akshare provider maps THS concept summary sorted by date with placeholder handling", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-10-09", "概念名称": "2026三季报预增",
          "驱动事件": "概念新服|新建“2026三季报预增”概念指数",
          "龙头股": "--", "成分股数量": 104,
        },
        {
          "日期": "2026-07-31", "概念名称": "MLCC概念",
          "驱动事件": "概念细分|MLCC概念新增MLCC制造、MLCC生产设备、MLCC配套材料、MLCC陶瓷粉体细分方向",
          "龙头股": "--", "成分股数量": 39,
        },
        {
          "日期": "2026-07-01", "概念名称": "玻璃基板",
          "驱动事件": "超声波振荡器在光伏硅片与玻璃基板清洗中的应用研究",
          "龙头股": "--", "成分股数量": 69,
        },
        {
          "日期": "2026-10-09", "概念名称": "2026三季报预增",
          "驱动事件": "重复", "龙头股": "--", "成分股数量": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("conceptSummary", { limit: 2 });
  assert.equal(requests[0].action, "concept_summary");
  assert.deepEqual(result.data.fields, ["date", "concept_name", "driver_event", "leader_stock", "constituent_count"]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-10-09");
  assert.equal(result.data.rows[0].concept_name, "2026三季报预增");
  assert.equal(result.data.rows[0].leader_stock, null);
  assert.equal(result.data.rows[0].constituent_count, 104);
  assert.equal(result.data.rows[1].date, "2026-07-31");
  assert.equal(result.data.rows[1].concept_name, "MLCC概念");
  assert.equal(result.data.units.constituent_count, "只");
});

test("akshare provider maps THS board index history with date range defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-15", "开盘价": 14900, "最高价": 15100,
          "最低价": 14800, "收盘价": 15000, "成交量": 2500000000,
          "成交额": 200000000000,
        },
        {
          "日期": "2026-12-16", "开盘价": 15000, "最高价": 15200,
          "最低价": 14900, "收盘价": 15100, "成交量": 2896959700,
          "成交额": 214635900000,
        },
        {
          "日期": "2026-12-16", "开盘价": 1, "最高价": 1,
          "最低价": 1, "收盘价": 1, "成交量": 1, "成交额": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("boardIndex", { limit: 2 });
  assert.equal(requests[0].action, "board_index");
  assert.equal(requests[0].params.board_type, "industry");
  assert.equal(requests[0].params.symbol, "半导体");
  assert.equal(requests[0].params.start_date, "20261017");
  assert.equal(requests[0].params.end_date, "20261216");
  assert.deepEqual(result.data.fields, ["board_type", "symbol", "date", "open", "high", "low", "close", "volume", "amount"]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].board_type, "industry");
  assert.equal(result.data.rows[0].symbol, "半导体");
  assert.equal(result.data.rows[0].date, "2026-12-16");
  assert.equal(result.data.rows[0].close, 15100);
  assert.equal(result.data.rows[0].volume, 2896959700);
  assert.equal(result.data.rows[0].amount, 214635900000);
  assert.equal(result.data.rows[1].date, "2026-12-15");
  assert.equal(result.data.units.volume, "股");

  const concept = await provider.fetch("boardIndex", {
    board_type: "concept", symbol: "人工智能", limit: 1,
  });
  assert.equal(requests[1].params.board_type, "concept");
  assert.equal(requests[1].params.symbol, "人工智能");
  assert.equal(concept.data.count, 1);
});

test("akshare provider maps Eastmoney earnings forecast rows with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "688827", "股票简称": "钶锐锶",
          "预测指标": "归属于上市公司股东的净利润",
          "业绩变动": "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元",
          "预测数值": 73000000, "业绩变动幅度": 47.77,
          "业绩变动原因": null, "预告类型": "预增", "上年同期值": 49401300,
          "公告日期": "2026-11-04",
        },
        {
          "序号": 2, "股票代码": "688827", "股票简称": "钶锐锶",
          "预测指标": "营业收入",
          "业绩变动": "预计2026年1-9月营业收入:35,000万元至37,000万元",
          "预测数值": 360000000, "业绩变动幅度": 32.19,
          "业绩变动原因": null, "预告类型": "略增", "上年同期值": 272331900,
          "公告日期": "2026-11-04",
        },
        {
          "序号": 3, "股票代码": "600000", "股票简称": "浦发银行",
          "预测指标": "归属于上市公司股东的净利润",
          "业绩变动": "预计增长", "预测数值": 100, "业绩变动幅度": 10,
          "业绩变动原因": "经营改善", "预告类型": "预增", "上年同期值": 90,
          "公告日期": "2026-11-10",
        },
        {
          "序号": 4, "股票代码": "688827", "股票简称": "钶锐锶",
          "预测指标": "归属于上市公司股东的净利润",
          "业绩变动": "重复", "预测数值": 1, "业绩变动幅度": 1,
          "业绩变动原因": null, "预告类型": "预增", "上年同期值": 1,
          "公告日期": "2026-11-04",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("earningsForecast", { limit: 2 });
  assert.equal(requests[0].action, "earnings_forecast");
  assert.equal(requests[0].params.date, "20260930");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 11);
  assert.equal(result.data.fields[0], "report_date");
  assert.equal(result.data.fields[10], "announcement_date");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].code, "sh600000");
  assert.equal(result.data.rows[0].announcement_date, "2026-11-10");
  assert.equal(result.data.rows[0].forecast_type, "预增");
  assert.equal(result.data.rows[1].code, "sh688827");
  assert.equal(result.data.rows[1].indicator, "归属于上市公司股东的净利润");
  assert.equal(result.data.rows[1].forecast_change_pct, 47.77);
  assert.equal(result.data.units.forecast_value, "元");
});

test("akshare provider maps Eastmoney disclosure schedule with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "002107", "股票简称": "沃华医药",
          "首次预约时间": "2026-10-10", "一次变更日期": null,
          "二次变更日期": null, "三次变更日期": null,
          "实际披露时间": "2026-10-10",
        },
        {
          "序号": 2, "股票代码": "000856", "股票简称": "冀东装备",
          "首次预约时间": "2026-10-13", "一次变更日期": "2026-10-20",
          "二次变更日期": null, "三次变更日期": null,
          "实际披露时间": null,
        },
        {
          "序号": 3, "股票代码": "002107", "股票简称": "沃华医药",
          "首次预约时间": "2026-10-10", "一次变更日期": null,
          "二次变更日期": null, "三次变更日期": null,
          "实际披露时间": "重复",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("disclosureSchedule", { limit: 2 });
  assert.equal(requests[0].action, "disclosure_schedule");
  assert.equal(requests[0].params.symbol, "沪深A股");
  assert.equal(requests[0].params.date, "20260930");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.fields[0], "report_date");
  assert.equal(result.data.fields[8], "actual_disclosure");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].market, "沪深A股");
  assert.equal(result.data.rows[0].code, "sz000856");
  assert.equal(result.data.rows[0].first_appointment, "2026-10-13");
  assert.equal(result.data.rows[0].first_change, "2026-10-20");
  assert.equal(result.data.rows[0].actual_disclosure, null);
  assert.equal(result.data.rows[1].code, "sz002107");
  assert.equal(result.data.rows[1].actual_disclosure, "2026-10-10");
});

test("akshare provider maps Eastmoney earnings express rows with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "688235", "股票简称": "百济神州",
          "每股收益": 4.16, "营业收入-营业收入": 34993317000,
          "营业收入-去年同期": 27595233000, "营业收入-同比增长": 26.8092826033,
          "营业收入-季度环比增长": 9.4068436877, "净利润-净利润": 6055116000,
          "净利润-去年同期": 1138596000, "净利润-同比增长": 431.8054867574,
          "净利润-季度环比增长": 67.4587791397, "每股净资产": 26.62,
          "净资产收益率": 17.27, "所处行业": "化学制药", "公告日期": "2026-11-06",
        },
        {
          "序号": 2, "股票代码": "603092", "股票简称": "德力佳",
          "每股收益": 1.5778, "营业收入-营业收入": 4040045382.01,
          "营业收入-去年同期": 4059481359.98, "营业收入-同比增长": -0.4787798304,
          "营业收入-季度环比增长": -2.2919353364, "净利润-净利润": 631114132.36,
          "净利润-去年同期": 629852127.86, "净利润-同比增长": 0.2003652039,
          "净利润-季度环比增长": 10.1020677376, "每股净资产": 14.8,
          "净资产收益率": 11.28, "所处行业": "风电设备", "公告日期": "2026-10-21",
        },
        {
          "序号": 3, "股票代码": "688235", "股票简称": "百济神州",
          "每股收益": 1, "营业收入-营业收入": 1, "营业收入-去年同期": 1,
          "营业收入-同比增长": 1, "营业收入-季度环比增长": 1,
          "净利润-净利润": 1, "净利润-去年同期": 1, "净利润-同比增长": 1,
          "净利润-季度环比增长": 1, "每股净资产": 1, "净资产收益率": 1,
          "所处行业": "重复", "公告日期": "2026-11-06",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("earningsExpress", { limit: 2 });
  assert.equal(requests[0].action, "earnings_express");
  assert.equal(requests[0].params.date, "20260930");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 16);
  assert.equal(result.data.fields[0], "report_date");
  assert.equal(result.data.fields[15], "announcement_date");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].code, "sh688235");
  assert.equal(result.data.rows[0].eps, 4.16);
  assert.equal(result.data.rows[0].revenue, 34993317000);
  assert.equal(result.data.rows[0].net_profit_yoy, 431.8054867574);
  assert.equal(result.data.rows[0].industry, "化学制药");
  assert.equal(result.data.rows[1].code, "sh603092");
  assert.equal(result.data.units.eps, "元/股");
  assert.equal(result.data.units.net_profit_yoy, "%");
});

test("akshare provider maps Eastmoney earnings report rows with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "875158", "股票简称": "应能股份",
          "每股收益": 1.2, "营业总收入-营业总收入": 200955405.75,
          "营业总收入-同比增长": 40.7903212882, "营业总收入-季度环比增长": null,
          "净利润-净利润": 51382616.89, "净利润-同比增长": 38.7776371984,
          "净利润-季度环比增长": null, "每股净资产": 5.3538084115,
          "净资产收益率": 23.9, "每股经营现金流量": 0.8400695639,
          "销售毛利率": 42.0414342151, "所处行业": null,
          "最新公告日期": "2026-12-16",
        },
        {
          "序号": 2, "股票代码": "874969", "股票简称": "嘉拓智能",
          "每股收益": 0.27, "营业总收入-营业总收入": 3794018311.69,
          "营业总收入-同比增长": 31.1176290404, "营业总收入-季度环比增长": -20.4695,
          "净利润-净利润": 96768685.16, "净利润-同比增长": -8.6429191468,
          "净利润-季度环比增长": -44.7771, "每股净资产": 6.2402867436,
          "净资产收益率": 4.5, "每股经营现金流量": 5.8468716609,
          "销售毛利率": 16.6932310271, "所处行业": null,
          "最新公告日期": "2026-12-16",
        },
        {
          "序号": 3, "股票代码": "875158", "股票简称": "应能股份",
          "每股收益": 1, "营业总收入-营业总收入": 1, "营业总收入-同比增长": 1,
          "营业总收入-季度环比增长": 1, "净利润-净利润": 1, "净利润-同比增长": 1,
          "净利润-季度环比增长": 1, "每股净资产": 1, "净资产收益率": 1,
          "每股经营现金流量": 1, "销售毛利率": 1, "所处行业": "重复",
          "最新公告日期": "2026-12-16",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("earningsReport", { limit: 2 });
  assert.equal(requests[0].action, "earnings_report");
  assert.equal(requests[0].params.date, "20260930");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 16);
  assert.equal(result.data.fields[0], "report_date");
  assert.equal(result.data.fields[15], "announcement_date");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].code, "bj874969");
  assert.equal(result.data.rows[0].eps, 0.27);
  assert.equal(result.data.rows[0].operating_cash_flow_per_share, 5.8468716609);
  assert.equal(result.data.rows[0].gross_margin, 16.6932310271);
  assert.equal(result.data.rows[1].code, "bj875158");
  assert.equal(result.data.units.gross_margin, "%");
});

test("akshare provider maps Eastmoney equity pledge profile sorted by trade date", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "交易日期": "2014-03-07", "A股质押总比例": 6.7319480677,
          "质押公司数量": 1609, "质押笔数": 7987,
          "质押总股数": 17506029.46, "质押总市值": 162995584.5491,
          "沪深300指数": 2168.358, "涨跌幅": -0.4871,
        },
        {
          "交易日期": "2026-12-15", "A股质押总比例": 2.45,
          "质押公司数量": 1800, "质押笔数": 9000,
          "质押总股数": 17506029.46, "质押总市值": 162995584.5491,
          "沪深300指数": 3900.0, "涨跌幅": 0.5,
        },
        {
          "交易日期": "2026-12-15", "A股质押总比例": 1,
          "质押公司数量": 1, "质押笔数": 1,
          "质押总股数": 1, "质押总市值": 1,
          "沪深300指数": 1, "涨跌幅": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("equityPledge", { limit: 2 });
  assert.equal(requests[0].action, "equity_pledge");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 8);
  assert.equal(result.data.rows[0].trade_date, "2026-12-15");
  assert.equal(result.data.rows[0].pledge_ratio_pct, 2.45);
  assert.equal(result.data.rows[0].pledge_company_count, 1800);
  assert.equal(result.data.rows[0].pledge_shares, 17506029.46);
  assert.equal(result.data.rows[0].hs300_index, 3900);
  assert.equal(result.data.rows[1].trade_date, "2014-03-07");
  assert.equal(result.data.units.pledge_shares, "万股");
  assert.equal(result.data.units.pledge_market_value, "万元");
});

test("akshare provider maps individual equity pledge detail with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "002008", "股票简称": "大族激光",
          "股东名称": "大族控股集团有限公司", "质押股份数量": 4500000,
          "占所持股份比例": 3.08, "占总股本比例": 0.44,
          "质押机构": "中国民生银行股份有限公司深圳分行", "最新价": 51.43,
          "质押日收盘价": 37.408166598, "预估平仓线": 26.1857166186,
          "质押开始日期": "2025-08-29", "质押结束日期": "2026-12-15",
          "状态": "已解押", "公告日期": "2026-12-17",
        },
        {
          "序号": 2, "股票代码": "002008", "股票简称": "大族激光",
          "股东名称": "大族控股集团有限公司", "质押股份数量": 8340000,
          "占所持股份比例": 5.71, "占总股本比例": 0.81,
          "质押机构": "中国民生银行股份有限公司深圳分行", "最新价": 51.43,
          "质押日收盘价": 51.43, "预估平仓线": 36.001,
          "质押开始日期": "2026-12-16", "质押结束日期": null,
          "状态": "未解押", "公告日期": "2026-12-17",
        },
        {
          "序号": 3, "股票代码": "002008", "股票简称": "大族激光",
          "股东名称": "大族控股集团有限公司", "质押股份数量": 8340000,
          "占所持股份比例": 5.71, "占总股本比例": 0.81,
          "质押机构": "中国民生银行股份有限公司深圳分行", "最新价": 51.43,
          "质押日收盘价": 51.43, "预估平仓线": 36.001,
          "质押开始日期": "2026-12-16", "质押结束日期": null,
          "状态": "未解押", "公告日期": "2026-12-17",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("equityPledgeDetail", { limit: 2 });
  assert.equal(requests[0].action, "equity_pledge_detail");
  assert.equal(requests[0].params.symbol, "002008");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 14);
  assert.equal(result.data.rows[0].code, "sz002008");
  assert.equal(result.data.rows[0].pledge_start_date, "2026-12-16");
  assert.equal(result.data.rows[0].pledge_shares, 8340000);
  assert.equal(result.data.rows[0].status, "未解押");
  assert.equal(result.data.rows[1].pledge_start_date, "2025-08-29");
  assert.equal(result.data.rows[1].pledge_end_date, "2026-12-15");
  assert.equal(result.data.units.pledge_shares, "股");
  assert.equal(result.data.units.estimated_liquidation_price, "元");
});

test("akshare provider maps SSE management holdings with defaults, sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "公司代码": "600000", "公司名称": "浦发银行", "姓名": "康杰",
          "职务": "高级管理人员", "股票种类": "A股", "货币种类": "人民币",
          "本次变动前持股数": 52000, "变动数": 22500,
          "本次变动平均价格": 9.92, "变动后持股数": 74500,
          "变动原因": "二级市场买卖", "变动日期": "2026-11-03",
          "填报日期": "2026-11-04",
        },
        {
          "公司代码": "600000", "公司名称": "浦发银行", "姓名": "崔炳文",
          "职务": "高级管理人员", "股票种类": "A股", "货币种类": "人民币",
          "本次变动前持股数": 206700, "变动数": 72900,
          "本次变动平均价格": 10.01, "变动后持股数": 279600,
          "变动原因": "二级市场买卖", "变动日期": "2026-11-03",
          "填报日期": "2026-11-04",
        },
        {
          "公司代码": "600000", "公司名称": "浦发银行", "姓名": "康杰",
          "职务": "高级管理人员", "股票种类": "A股", "货币种类": "人民币",
          "本次变动前持股数": 52000, "变动数": 22500,
          "本次变动平均价格": 9.92, "变动后持股数": 74500,
          "变动原因": "二级市场买卖", "变动日期": "2026-11-03",
          "填报日期": "2026-11-04",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("managementHoldings", { limit: 2 });
  assert.equal(requests[0].action, "management_holdings");
  assert.equal(requests[0].params.symbol, "600000");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 13);
  assert.equal(result.data.rows[0].code, "sh600000");
  assert.equal(result.data.rows[0].person, "崔炳文");
  assert.equal(result.data.rows[0].change_shares, 72900);
  assert.equal(result.data.rows[0].shares_after, 279600);
  assert.equal(result.data.rows[0].change_date, "2026-11-03");
  assert.equal(result.data.units.change_shares, "股");
  await assert.rejects(
    () => provider.fetch("managementHoldings", { code: "sz002008" }),
    (err) => err.code === "INVALID_PARAM"
  );
});

test("akshare provider maps BSE management holdings with defaults, sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "代码": "430489", "简称": "佳先股份", "姓名": "李平",
          "职务": "高级管理人员", "变动日期": "2023-07-14",
          "变动股数": 2.0, "变动前持股数": 23.0565,
          "变动后持股数": 25.0565, "变动均价": 4.64, "变动原因": "竞价交易",
        },
        {
          "代码": "430489", "简称": "佳先股份", "姓名": "李兑",
          "职务": "董事", "变动日期": "2023-07-28",
          "变动股数": 7.151, "变动前持股数": 0,
          "变动后持股数": 7.151, "变动均价": 4.66, "变动原因": "竞价交易",
        },
        {
          "代码": "430489", "简称": "佳先股份", "姓名": "李兑",
          "职务": "董事", "变动日期": "2023-07-28",
          "变动股数": 7.151, "变动前持股数": 0,
          "变动后持股数": 7.151, "变动均价": 4.66, "变动原因": "竞价交易",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("managementHoldingsBse", { limit: 2 });
  assert.equal(requests[0].action, "management_holdings_bse");
  assert.equal(requests[0].params.symbol, "430489");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 10);
  assert.equal(result.data.rows[0].code, "bj430489");
  assert.equal(result.data.rows[0].person, "李兑");
  assert.equal(result.data.rows[0].change_shares, 7.151);
  assert.equal(result.data.rows[0].shares_after, 7.151);
  assert.equal(result.data.rows[1].change_date, "2023-07-14");
  assert.equal(result.data.units.change_shares, "万股");
  await assert.rejects(
    () => provider.fetch("managementHoldingsBse", { code: "sh600000" }),
    (err) => err.code === "INVALID_PARAM"
  );
});

test("akshare provider maps THS management holdings and normalizes textual quantities", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "变动日期": "2009-03-17", "变动人": "高云峰",
          "与公司高管关系": "董事、高管", "变动数量": "减持496.00万",
          "交易均价": "7.38", "剩余股数": "1.06亿", "股份变动途径": "竞价交易",
        },
        {
          "变动日期": "2009-03-18", "变动人": "陈海清",
          "与公司高管关系": "高管", "变动数量": "增持8.27万",
          "交易均价": "7.87", "剩余股数": "8.27万", "股份变动途径": "竞价交易",
        },
        {
          "变动日期": "2009-05-08", "变动人": "王之佐",
          "与公司高管关系": "监事王磊父母", "变动数量": "增持500.00",
          "交易均价": "9.11", "剩余股数": "未披露", "股份变动途径": "竞价交易",
        },
        {
          "变动日期": "2009-05-08", "变动人": "王之佐",
          "与公司高管关系": "监事王磊父母", "变动数量": "增持500.00",
          "交易均价": "9.11", "剩余股数": "未披露", "股份变动途径": "竞价交易",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("managementHoldingsThs", { limit: 3 });
  assert.equal(requests[0].action, "management_holdings_ths");
  assert.equal(requests[0].params.symbol, "002008");
  assert.equal(result.data.count, 3);
  assert.equal(result.data.fields.length, 10);
  assert.equal(result.data.rows[0].person, "王之佐");
  assert.equal(result.data.rows[0].change_direction, "增持");
  assert.equal(result.data.rows[0].change_shares, 0.05);
  assert.equal(result.data.rows[0].remaining_shares, null);
  assert.equal(result.data.rows[1].person, "陈海清");
  assert.equal(result.data.rows[1].change_shares, 8.27);
  assert.equal(result.data.rows[2].person, "高云峰");
  assert.equal(result.data.rows[2].change_direction, "减持");
  assert.equal(result.data.rows[2].change_shares, 496);
  assert.equal(result.data.rows[2].remaining_shares, 10600);
  assert.equal(result.data.rows[2].name, null);
  assert.equal(result.data.units.change_shares, "万股");
});

test("akshare provider maps Eastmoney institutional research stats with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "001211", "名称": "双枪科技",
          "最新价": 27.7, "涨跌幅": 0.87, "接待机构数量": 8,
          "接待方式": "特定对象调研,路演活动,现场参观",
          "接待人员": "董事会秘书、财务总监 朱卫清,证券事务代表 张驰",
          "接待地点": "双枪科技股份有限公司会议室;路演现场",
          "接待日期": "2026-12-15", "公告日期": "2026-12-17",
        },
        {
          "序号": 2, "代码": "001257", "名称": "盛龙股份",
          "最新价": 16.81, "涨跌幅": -1.0, "接待机构数量": 7,
          "接待方式": "券商策略会,参加策略会",
          "接待人员": "党委副书记、总经理 严俊,董事会秘书、财务总监 黄利娟",
          "接待地点": "中金公司券商策略会(西安)",
          "接待日期": "2026-12-16", "公告日期": "2026-12-17",
        },
        {
          "序号": 3, "代码": "001257", "名称": "盛龙股份",
          "最新价": 16.81, "涨跌幅": -1.0, "接待机构数量": 7,
          "接待方式": "券商策略会,参加策略会",
          "接待人员": "党委副书记、总经理 严俊,董事会秘书、财务总监 黄利娟",
          "接待地点": "中金公司券商策略会(西安)",
          "接待日期": "2026-12-16", "公告日期": "2026-12-17",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("institutionalResearch", { limit: 2 });
  assert.equal(requests[0].action, "institutional_research");
  assert.equal(requests[0].params.date, "20261201");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 10);
  assert.equal(result.data.rows[0].code, "sz001257");
  assert.equal(result.data.rows[0].name, "盛龙股份");
  assert.equal(result.data.rows[0].institution_count, 7);
  assert.equal(result.data.rows[0].reception_date, "2026-12-16");
  assert.equal(result.data.rows[1].code, "sz001211");
  assert.equal(result.data.rows[1].reception_mode, "特定对象调研,路演活动,现场参观");
  assert.equal(result.data.units.institution_count, "家");
});

test("akshare provider maps Eastmoney institutional research detail with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "代码": "000776", "名称": "广发证券",
          "最新价": 19.1, "涨跌幅": -0.52,
          "调研机构": "国泰海通2027年度策略会邀请的投资者", "机构类型": null,
          "调研人员": null, "接待方式": "其他,现场会议",
          "接待人员": "公司董事会秘书 尹中兴,董事会办公室 王强,董事会办公室 李经天",
          "接待地点": "上海嘉里大酒店",
          "调研日期": "2026-12-16", "公告日期": "2026-12-17",
        },
        {
          "序号": 2, "代码": "000813", "名称": "德展健康",
          "最新价": 2.24, "涨跌幅": -2.18,
          "调研机构": "中泰证券", "机构类型": "证券公司",
          "调研人员": "谢利娟", "接待方式": "特定对象调研,现场交流",
          "接待人员": "副总经理、董事会秘书 高涛,证券事务代表 吴金童,投资者关系专员 赵文佳",
          "接待地点": "北京市朝阳区亮马桥路39号第一上海中心C座7层公司会议室",
          "调研日期": "2026-12-16", "公告日期": "2026-12-17",
        },
        {
          "序号": 3, "代码": "000813", "名称": "德展健康",
          "最新价": 2.24, "涨跌幅": -2.18,
          "调研机构": "中泰证券", "机构类型": "证券公司",
          "调研人员": "谢利娟", "接待方式": "特定对象调研,现场交流",
          "接待人员": "副总经理、董事会秘书 高涛,证券事务代表 吴金童,投资者关系专员 赵文佳",
          "接待地点": "北京市朝阳区亮马桥路39号第一上海中心C座7层公司会议室",
          "调研日期": "2026-12-16", "公告日期": "2026-12-17",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("institutionalResearchDetail", { limit: 2 });
  assert.equal(requests[0].action, "institutional_research_detail");
  assert.equal(requests[0].params.date, "20261201");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 12);
  assert.equal(result.data.rows[0].code, "sz000776");
  assert.equal(result.data.rows[0].institution, "国泰海通2027年度策略会邀请的投资者");
  assert.equal(result.data.rows[0].institution_type, null);
  assert.equal(result.data.rows[1].code, "sz000813");
  assert.equal(result.data.rows[1].institution, "中泰证券");
  assert.equal(result.data.rows[1].institution_type, "证券公司");
  assert.equal(result.data.units.latest_price, "元");
});

test("akshare provider maps SSE margin trading detail with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "信用交易日期": "2026-12-15", "标的证券代码": "510050",
          "标的证券简称": "50ETF", "融资余额": 1427241524,
          "融资买入额": 22660383, "融资偿还额": 20621609,
          "融券余量": 23508220, "融券卖出量": 799500, "融券偿还量": 867300,
        },
        {
          "信用交易日期": "2026-12-15", "标的证券代码": "600000",
          "标的证券简称": "浦发银行", "融资余额": 5000000000,
          "融资买入额": 12345678, "融资偿还额": 8765432,
          "融券余量": 100000, "融券卖出量": 0, "融券偿还量": 0,
        },
        {
          "信用交易日期": "2026-12-15", "标的证券代码": "510050",
          "标的证券简称": "50ETF", "融资余额": 1427241524,
          "融资买入额": 22660383, "融资偿还额": 20621609,
          "融券余量": 23508220, "融券卖出量": 799500, "融券偿还量": 867300,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marginTrading", { limit: 2 });
  assert.equal(requests[0].action, "margin_trading");
  assert.equal(requests[0].params.date, "20261215");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.rows[0].code, "sh600000");
  assert.equal(result.data.rows[0].financing_balance, 5000000000);
  assert.equal(result.data.rows[1].code, "sh510050");
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.rows[1].securities_lending_balance, 23508220);
  assert.equal(result.data.units.financing_balance, "元");
  assert.equal(result.data.units.securities_lending_balance, "股");
});

test("akshare marginTrading market=all merges SSE and SZ detail rows", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    if (request.params.market === "sz") return { ok: true, rows: [{
      "证券代码": "000001", "证券简称": "平安银行", "融资买入额": 86456179,
      "融资余额": 4037278562, "融券卖出量": 235400, "融券余量": 19427337,
      "融券余额": 235070778, "融资融券余额": 4272349340,
    }] };
    return { ok: true, rows: [{
      "信用交易日期": "2026-12-23", "标的证券代码": "510050", "标的证券简称": "50ETF",
      "融资余额": 1423445770, "融资买入额": 54636932, "融资偿还额": 63795336,
      "融券余量": 13821620, "融券卖出量": 1616200, "融券偿还量": 2180300,
    }] };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marginTrading", { date: "20261223", market: "all", limit: 10 });
  assert.deepEqual(requests.map((x) => x.params.market), ["sh", "sz"]);
  const sh = result.data.rows.find((x) => x.code === "sh510050");
  const sz = result.data.rows.find((x) => x.code === "sz000001");
  assert.equal(sh.financing_balance, 1423445770);
  assert.equal(sz.financing_balance, 4037278562);
  assert.equal(sz.financing_repay, null);
  assert.equal(sz.securities_lending_balance, 19427337);
  assert.equal(result.data.fields.length, 9);
});

test("akshare provider maps SSE margin summary with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "信用交易日期": "2026-12-15", "融资余额": 1154506663828,
          "融资买入额": 69358111873, "融券余量": 3278743777,
          "融券余量金额": 18817060516, "融券卖出量": 48677300,
          "融资融券余额": 1173323724344,
        },
        {
          "信用交易日期": "2026-12-14", "融资余额": 1153535532551,
          "融资买入额": 72760373908, "融券余量": 3321891818,
          "融券余量金额": 18970250426, "融券卖出量": 78042290,
          "融资融券余额": 1172505782977,
        },
        {
          "信用交易日期": "2026-12-15", "融资余额": 1,
          "融资买入额": 1, "融券余量": 1, "融券余量金额": 1,
          "融券卖出量": 1, "融资融券余额": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marginSummary", { limit: 2 });
  assert.equal(requests[0].action, "margin_summary");
  assert.equal(requests[0].params.start_date, "20261201");
  assert.equal(requests[0].params.end_date, "20261215");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 7);
  assert.equal(result.data.rows[0].trade_date, "2026-12-15");
  assert.equal(result.data.rows[0].financing_balance, 1154506663828);
  assert.equal(result.data.rows[0].margin_total_balance, 1173323724344);
  assert.equal(result.data.rows[1].trade_date, "2026-12-14");
  assert.equal(result.data.units.margin_total_balance, "元");
  assert.equal(result.data.units.securities_lending_balance, "股");
});

test("akshare provider maps northbound flow history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2014-11-17", "当日成交净买额": 120.8233,
          "买入成交额": 120.8233, "卖出成交额": null,
          "历史累计净买额": 0.01208233, "当日资金流入": 130.0,
          "当日余额": null, "持股市值": 0.0, "领涨股": "唐山港",
          "领涨股-涨跌幅": 9.98, "沪深300": 2474.01,
          "沪深300-涨跌幅": -0.19, "领涨股-代码": "601000.SH",
        },
        {
          "日期": "2014-11-18", "当日成交净买额": 47.1967,
          "买入成交额": 49.4367, "卖出成交额": 2.24,
          "历史累计净买额": 0.016802, "当日资金流入": 48.45,
          "当日余额": 81.55, "持股市值": 0.0, "领涨股": "厦门国贸",
          "领涨股-涨跌幅": 10.06, "沪深300": 2456.37,
          "沪深300-涨跌幅": -0.71, "领涨股-代码": "600755.SH",
        },
        {
          "日期": "2014-11-18", "当日成交净买额": 1,
          "买入成交额": 1, "卖出成交额": 1, "历史累计净买额": 1,
          "当日资金流入": 1, "当日余额": 1, "持股市值": 1,
          "领涨股": "重复", "领涨股-涨跌幅": 1, "沪深300": 1,
          "沪深300-涨跌幅": 1, "领涨股-代码": "000000.SZ",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("northboundFlow", { limit: 2 });
  assert.equal(requests[0].action, "northbound_flow");
  assert.equal(requests[0].params.symbol, "北向资金");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 14);
  assert.equal(result.data.rows[0].trade_date, "2014-11-18");
  assert.equal(result.data.rows[0].net_buy, 47.1967);
  assert.equal(result.data.rows[0].deal_amount, 51.6767);
  assert.equal(result.data.rows[0].leading_stock, "厦门国贸");
  assert.equal(result.data.rows[0].benchmark_index, 2456.37);
  assert.equal(result.data.rows[1].trade_date, "2014-11-17");
  assert.equal(result.data.rows[1].leading_stock_code, "601000.SH");
  assert.equal(result.data.units.net_buy, "亿元");
  assert.equal(result.data.units.deal_amount, "亿元");
});

test("akshare northboundFlow keeps rows with net_buy=null but valid turnover", async () => {
  const bridge = async () => ({ ok: true, rows: [{ "日期": "2026-12-23", "当日成交净买额": null,
    "买入成交额": 700.5, "卖出成交额": 690.25, "历史累计净买额": null, "当日资金流入": null,
    "当日余额": null, "持股市值": null, "领涨股": null, "领涨股-涨跌幅": null,
    "沪深300": null, "沪深300-涨跌幅": null, "领涨股-代码": null }] });
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("northboundFlow", { limit: 1 });
  assert.equal(result.data.rows.length, 1);
  assert.equal(result.data.rows[0].net_buy, null);
  assert.equal(result.data.rows[0].deal_amount, 1390.75);
  assert.equal(result.data.fields.includes("deal_amount"), true);
});

test("akshare provider maps southbound flow history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-16", "当日成交净买额": 65.0703,
          "买入成交额": 357.2657, "卖出成交额": 292.1954,
          "历史累计净买额": 5.56713929, "当日资金流入": null,
          "当日余额": null, "持股市值": 0, "领涨股": "中科闻歌",
          "领涨股-涨跌幅": 37.94, "沪深300": 21956.81,
          "沪深300-涨跌幅": -0.77, "领涨股-代码": "01956.HK",
        },
        {
          "日期": "2026-12-15", "当日成交净买额": 102.772,
          "买入成交额": 403.0023, "卖出成交额": 300.2303,
          "历史累计净买额": 5.56063226, "当日资金流入": null,
          "当日余额": null, "持股市值": 10624465405023.8,
          "领涨股": "深圳控股", "领涨股-涨跌幅": 28.92,
          "沪深300": 22126.36, "沪深300-涨跌幅": -0.92,
          "领涨股-代码": "00604.HK",
        },
        {
          "日期": "2026-12-16", "当日成交净买额": 1,
          "买入成交额": 1, "卖出成交额": 1, "历史累计净买额": 1,
          "当日资金流入": null, "当日余额": null, "持股市值": 1,
          "领涨股": "重复", "领涨股-涨跌幅": 1, "沪深300": 1,
          "沪深300-涨跌幅": 1, "领涨股-代码": "00000.HK",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("southboundFlow", { limit: 2 });
  assert.equal(requests[0].action, "southbound_flow");
  assert.equal(requests[0].params.symbol, "南向资金");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 14);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].net_buy, 65.0703);
  assert.equal(result.data.rows[0].deal_amount, 649.4611);
  assert.equal(result.data.rows[0].benchmark_index, 21956.81);
  assert.equal(result.data.rows[0].leading_stock_code, "01956.HK");
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.rows[1].holding_market_value, 10624465405023.8);
  assert.equal(result.data.units.cumulative_net_buy, "万亿元");
  assert.equal(result.data.units.holding_market_value, "元");
});

test("akshare provider maps northbound holdings history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "持股日期": "2017-03-16", "当日收盘价": 374.77,
          "当日涨跌幅": 0.0240204975, "持股数量": 73748969,
          "持股市值": 27638901112.13, "持股数量占A股百分比": 5.87,
          "今日增持股数": null, "今日增持资金": null, "今日持股市值变化": null,
        },
        {
          "持股日期": "2017-03-17", "当日收盘价": 378.48,
          "当日涨跌幅": 0.9899404968, "持股数量": 73730096,
          "持股市值": 27905366734.08, "持股数量占A股百分比": 5.86,
          "今日增持股数": -18873, "今日增持资金": -7153938.9864,
          "今日持股市值变化": 266465621.95,
        },
        {
          "持股日期": "2017-03-17", "当日收盘价": 1, "当日涨跌幅": 1,
          "持股数量": 1, "持股市值": 1, "持股数量占A股百分比": 1,
          "今日增持股数": 1, "今日增持资金": 1, "今日持股市值变化": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("northboundHoldings", { limit: 2 });
  assert.equal(requests[0].action, "northbound_holdings");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.rows[0].trade_date, "2017-03-17");
  assert.equal(result.data.rows[0].holding_change_shares, -18873);
  assert.equal(result.data.rows[0].holding_market_value, 27905366734.08);
  assert.equal(result.data.rows[1].trade_date, "2017-03-16");
  assert.equal(result.data.rows[1].holding_change_shares, null);
  assert.equal(result.data.units.holding_shares, "股");
});

test("akshare provider maps northbound holdings institution detail with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "持股日期": "2024-08-16", "当日收盘价": 1431.2,
          "当日涨跌幅": 0.3021, "机构名称": "国泰君安证券(香港)有限公司",
          "持股数量": 94827, "持股市值": 135716402.4,
          "持股数量占A股百分比": 0.0, "持股市值变化-1日": -732807.63,
          "持股市值变化-5日": -387351.2, "持股市值变化-10日": 2537250.25,
        },
        {
          "持股日期": "2024-08-16", "当日收盘价": 1431.2,
          "当日涨跌幅": 0.3021, "机构名称": "辉立证券(香港)有限公司",
          "持股数量": 22645, "持股市值": 32409524.0,
          "持股数量占A股百分比": 0.0, "持股市值变化-1日": 240288.95,
          "持股市值变化-5日": -270492.0, "持股市值变化-10日": 897463.75,
        },
        {
          "持股日期": "2024-08-16", "当日收盘价": 1,
          "当日涨跌幅": 1, "机构名称": "国泰君安证券(香港)有限公司",
          "持股数量": 1, "持股市值": 1, "持股数量占A股百分比": 1,
          "持股市值变化-1日": 1, "持股市值变化-5日": 1, "持股市值变化-10日": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("northboundHoldingsDetail", { limit: 2 });
  assert.equal(requests[0].action, "northbound_holdings_detail");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(requests[0].params.start_date, "20240801");
  assert.equal(requests[0].params.end_date, "20240816");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 10);
  assert.equal(result.data.rows[0].institution, "国泰君安证券(香港)有限公司");
  assert.equal(result.data.rows[0].holding_shares, 94827);
  assert.equal(result.data.rows[0].market_value_change_1d, -732807.63);
  assert.equal(result.data.rows[1].institution, "辉立证券(香港)有限公司");
  assert.equal(result.data.units.holding_market_value, "元");
});

test("akshare provider maps SSE ETF shares with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "基金代码": "510010", "基金简称": "治理ETF",
          "ETF类型": "单市", "统计日期": "2026-12-15", "基金份额": 126524400,
        },
        {
          "序号": 2, "基金代码": "510050", "基金简称": "50ETF",
          "ETF类型": "单市", "统计日期": "2026-12-15", "基金份额": 999999999,
        },
        {
          "序号": 3, "基金代码": "510010", "基金简称": "重复",
          "ETF类型": "单市", "统计日期": "2026-12-15", "基金份额": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("etfShares", { limit: 2 });
  assert.equal(requests[0].action, "etf_shares");
  assert.equal(requests[0].params.date, "20261215");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 5);
  assert.equal(result.data.rows[0].code, "sh510050");
  assert.equal(result.data.rows[0].fund_shares, 999999999);
  assert.equal(result.data.rows[1].code, "sh510010");
  assert.equal(result.data.rows[1].name, "治理ETF");
  assert.equal(result.data.units.fund_shares, "份");
});

test("akshare provider maps CSI index weights with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-11-30", "指数代码": "000300", "指数名称": "沪深300",
          "指数英文名称": "CSI 300", "成分券代码": "000001",
          "成分券名称": "平安银行", "成分券英文名称": "Ping An Bank Co., Ltd.",
          "交易所": "深圳证券交易所", "交易所英文名称": "Shenzhen Stock Exchange",
          "权重": 0.506,
        },
        {
          "日期": "2026-11-30", "指数代码": "000300", "指数名称": "沪深300",
          "指数英文名称": "CSI 300", "成分券代码": "000063",
          "成分券名称": "中兴通讯", "成分券英文名称": "ZTE Corporation",
          "交易所": "深圳证券交易所", "交易所英文名称": "Shenzhen Stock Exchange",
          "权重": 0.388,
        },
        {
          "日期": "2026-11-30", "指数代码": "000300", "指数名称": "沪深300",
          "指数英文名称": "CSI 300", "成分券代码": "000001",
          "成分券名称": "重复", "成分券英文名称": "dup",
          "交易所": "深圳证券交易所", "交易所英文名称": "Shenzhen Stock Exchange",
          "权重": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("indexWeights", { limit: 2 });
  assert.equal(requests[0].action, "index_weights");
  assert.equal(requests[0].params.index, "000300");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 10);
  assert.equal(result.data.rows[0].code, "sz000001");
  assert.equal(result.data.rows[0].weight, 0.506);
  assert.equal(result.data.rows[0].index_name, "沪深300");
  assert.equal(result.data.rows[1].code, "sz000063");
  assert.equal(result.data.units.weight, "%");
});

test("akshare provider maps CNINFO new IPO calendar with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "证劵代码": "301639", "证券简称": "优邦科技", "上市日期": null,
          "申购日期": "2026-12-10", "发行价": 28.08,
          "总发行数量": 2666.6667, "发行市盈率": 30.0,
          "上网发行中签率": 0.01658263, "摇号结果公告日": "2026-12-14",
          "中签公告日": "2026-12-11", "中签缴款日": "2026-12-14",
          "网上申购上限": 0.65, "上网发行数量": 1160.05,
        },
        {
          "证劵代码": "688815", "证券简称": "羲禾科技", "上市日期": null,
          "申购日期": "2026-12-16", "发行价": 88.7,
          "总发行数量": 3254.742, "发行市盈率": 69.31,
          "上网发行中签率": 0.02328204, "摇号结果公告日": "2026-12-18",
          "中签公告日": "2026-12-17", "中签缴款日": "2026-12-18",
          "网上申购上限": 0.75, "上网发行数量": 1053.6,
        },
        {
          "证劵代码": "301639", "证券简称": "重复", "上市日期": null,
          "申购日期": "2026-12-09", "发行价": 1,
          "总发行数量": 1, "发行市盈率": 1, "上网发行中签率": 1,
          "摇号结果公告日": "2026-12-09", "中签公告日": "2026-12-09",
          "中签缴款日": "2026-12-09", "网上申购上限": 1, "上网发行数量": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("newIpo", { limit: 2 });
  assert.equal(requests[0].action, "new_ipo");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 13);
  assert.equal(result.data.rows[0].code, "sh688815");
  assert.equal(result.data.rows[0].subscription_date, "2026-12-16");
  assert.equal(result.data.rows[0].issue_price, 88.7);
  assert.equal(result.data.rows[1].code, "sz301639");
  assert.equal(result.data.rows[1].listing_date, null);
  assert.equal(result.data.units.issue_price, "元");
  assert.equal(result.data.units.total_issue_shares, "万股");
  assert.equal(result.data.units.online_win_rate, "%");
});

test("akshare provider maps southbound stock statistics with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "持股日期": "2026-12-15", "股票代码": "00914", "股票简称": "海螺水泥",
          "当日收盘价": 17.77, "当日涨跌幅": -0.0562, "持股数量": 283330388,
          "持股市值": 5034780994.76, "持股数量占发行股百分比": 21.79,
          "持股市值变化-1日": 3363026.12, "持股市值变化-5日": 40164473.24,
          "持股市值变化-10日": -22795072.68,
        },
        {
          "持股日期": "2026-12-15", "股票代码": "00916", "股票简称": "龙源电力",
          "当日收盘价": 5.26, "当日涨跌幅": 0.6699, "持股数量": 1890711294,
          "持股市值": 9945141406.44, "持股数量占发行股百分比": 56.97,
          "持股市值变化-1日": 53619220.29, "持股市值变化-5日": 304860861.16,
          "持股市值变化-10日": -93034906.17,
        },
        {
          "持股日期": "2026-12-15", "股票代码": "00914", "股票简称": "重复",
          "当日收盘价": 1, "当日涨跌幅": 1, "持股数量": 1,
          "持股市值": 99, "持股数量占发行股百分比": 1,
          "持股市值变化-1日": 1, "持股市值变化-5日": 1, "持股市值变化-10日": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("southboundStockStats", { limit: 2 });
  assert.equal(requests[0].action, "southbound_stock_stats");
  assert.equal(requests[0].params.date, "20261215");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 11);
  assert.equal(result.data.rows[0].code, "hk00916");
  assert.equal(result.data.rows[0].holding_market_value, 9945141406.44);
  assert.equal(result.data.rows[1].code, "hk00914");
  assert.equal(result.data.rows[1].name, "海螺水泥");
  assert.equal(result.data.units.close_price, "港元");
});

test("akshare provider pivots market activity items into one snapshot row", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { item: "上涨", value: 1416 }, { item: "涨停", value: 34 },
        { item: "真实涨停", value: 31 }, { item: "st st*涨停", value: 2 },
        { item: "下跌", value: 3699 }, { item: "跌停", value: 37 },
        { item: "真实跌停", value: 20 }, { item: "st st*跌停", value: 11 },
        { item: "平盘", value: 102 }, { item: "停牌", value: 6 },
        { item: "活跃度", value: "27.11%" },
        { item: "统计日期", value: "2026-12-16 15:00:00" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marketActivity", {});
  assert.equal(requests[0].action, "market_activity");
  assert.equal(result.data.count, 1);
  assert.equal(result.data.fields.length, 13);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].up_count, 1416);
  assert.equal(result.data.rows[0].st_limit_up_count, 2);
  assert.equal(result.data.rows[0].down_count, 3699);
  assert.equal(result.data.rows[0].activity_pct, 27.11);
  assert.equal(result.data.rows[0].up_ratio, 27.14);
  assert.equal(result.data.units.activity_pct, "%");
});

test("akshare provider maps A-share high-low statistics with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          date: "2026-12-16", close: 3622.14, high20: 346, low20: 153,
          high60: 57, low60: 100, high120: 29, low120: 82,
        },
        {
          date: "2026-12-15", close: 3627.56, high20: 599, low20: 95,
          high60: 151, low60: 61, high120: 100, low120: 49,
        },
        {
          date: "2026-12-16", close: 1, high20: 1, low20: 1,
          high60: 1, low60: 1, high120: 1, low120: 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("highLowStats", { limit: 2 });
  assert.equal(requests[0].action, "high_low_stats");
  assert.equal(requests[0].params.universe, "all");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.rows[0].universe, "all");
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].close, 3622.14);
  assert.equal(result.data.rows[0].high20, 346);
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.units.close, "点");
});

test("akshare provider maps market PE valuation history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          date: "2026-12-15", middlePETTM: 32.6, averagePETTM: 52.73,
          middlePELYR: 34.99, averagePELYR: 56.94, close: 3991.33,
          quantileInAllHistoryMiddlePeTtm: 0.30665,
          quantileInRecent10YearsMiddlePeTtm: 0.34601,
          quantileInAllHistoryAveragePeTtm: 0.49549,
          quantileInRecent10YearsAveragePeTtm: 0.63621,
          quantileInAllHistoryMiddlePeLyr: 0.3773,
          quantileInRecent10YearsMiddlePeLyr: 0.48202,
          quantileInAllHistoryAveragePeLyr: 0.49718,
          quantileInRecent10YearsAveragePeLyr: 0.64531,
        },
        {
          date: "2026-11-30", middlePETTM: 32.67, averagePETTM: 52.89,
          middlePELYR: 34.62, averagePELYR: 57.03, close: 4114.32,
          quantileInAllHistoryMiddlePeTtm: null,
          quantileInRecent10YearsMiddlePeTtm: null,
          quantileInAllHistoryAveragePeTtm: null,
          quantileInRecent10YearsAveragePeTtm: null,
          quantileInAllHistoryMiddlePeLyr: null,
          quantileInRecent10YearsMiddlePeLyr: null,
          quantileInAllHistoryAveragePeLyr: null,
          quantileInRecent10YearsAveragePeLyr: null,
        },
        {
          date: "2026-12-15", middlePETTM: 1, averagePETTM: 1,
          middlePELYR: 1, averagePELYR: 1, close: 1,
          quantileInAllHistoryMiddlePeTtm: 1,
          quantileInRecent10YearsMiddlePeTtm: 1,
          quantileInAllHistoryAveragePeTtm: 1,
          quantileInRecent10YearsAveragePeTtm: 1,
          quantileInAllHistoryMiddlePeLyr: 1,
          quantileInRecent10YearsMiddlePeLyr: 1,
          quantileInAllHistoryAveragePeLyr: 1,
          quantileInRecent10YearsAveragePeLyr: 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marketValuation", { limit: 2 });
  assert.equal(requests[0].action, "market_valuation");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 14);
  assert.equal(result.data.rows[0].trade_date, "2026-12-15");
  assert.equal(result.data.rows[0].middle_pe_ttm, 32.6);
  assert.equal(result.data.rows[0].q_10y_average_pe_lyr, 0.64531);
  assert.equal(result.data.rows[1].trade_date, "2026-11-30");
  assert.equal(result.data.rows[1].q_all_middle_pe_ttm, null);
  assert.equal(result.data.units.middle_pe_ttm, "倍");
});

test("akshare provider maps market PB valuation history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          date: "2026-12-16", middlePB: 2.3, equalWeightAveragePB: 3.37,
          close: 3608.43, quantileInAllHistoryMiddlePB: 0.19831,
          quantileInRecent10YearsMiddlePB: 0.17851,
          quantileInAllHistoryEqualWeightAveragePB: 0.32638,
          quantileInRecent10YearsEqualWeightAveragePB: 0.32397,
        },
        {
          date: "2026-11-30", middlePB: 2.32, equalWeightAveragePB: 3.44,
          close: 3600.54, quantileInAllHistoryMiddlePB: null,
          quantileInRecent10YearsMiddlePB: null,
          quantileInAllHistoryEqualWeightAveragePB: null,
          quantileInRecent10YearsEqualWeightAveragePB: null,
        },
        {
          date: "2026-12-16", middlePB: 1, equalWeightAveragePB: 1,
          close: 1, quantileInAllHistoryMiddlePB: 1,
          quantileInRecent10YearsMiddlePB: 1,
          quantileInAllHistoryEqualWeightAveragePB: 1,
          quantileInRecent10YearsEqualWeightAveragePB: 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marketPb", { limit: 2 });
  assert.equal(requests[0].action, "market_pb");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 8);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].middle_pb, 2.3);
  assert.equal(result.data.rows[0].q_10y_equal_weight_average_pb, 0.32397);
  assert.equal(result.data.rows[1].trade_date, "2026-11-30");
  assert.equal(result.data.rows[1].q_all_middle_pb, null);
  assert.equal(result.data.units.middle_pb, "倍");
});

test("akshare provider maps index PE valuation history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-16", "指数": 3995.2, "等权静态市盈率": 37.34,
          "静态市盈率": 13.44, "静态市盈率中位数": 21.63,
          "等权滚动市盈率": 30.64, "滚动市盈率": 12.71,
          "滚动市盈率中位数": 18.91,
        },
        {
          "日期": "2026-11-30", "指数": 4114.32, "等权静态市盈率": 33.4,
          "静态市盈率": 13.47, "静态市盈率中位数": 20.31,
          "等权滚动市盈率": 30.08, "滚动市盈率": 12.91,
          "滚动市盈率中位数": 18.03,
        },
        {
          "日期": "2026-12-16", "指数": 1, "等权静态市盈率": 1,
          "静态市盈率": 1, "静态市盈率中位数": 1,
          "等权滚动市盈率": 1, "滚动市盈率": 1, "滚动市盈率中位数": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("indexPe", { limit: 2 });
  assert.equal(requests[0].action, "index_pe");
  assert.equal(requests[0].params.index, "沪深300");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.rows[0].index_name, "沪深300");
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].index_level, 3995.2);
  assert.equal(result.data.rows[0].ttm_pe, 12.71);
  assert.equal(result.data.rows[1].trade_date, "2026-11-30");
  assert.equal(result.data.units.index_level, "点");
});

test("akshare provider maps index PB valuation history with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "日期": "2026-12-16", "指数": 3995.2, "市净率": 1.34,
          "等权市净率": 3.8, "市净率中位数": 2.28,
        },
        {
          "日期": "2026-11-30", "指数": 4114.32, "市净率": 1.35,
          "等权市净率": 3.33, "市净率中位数": 2.02,
        },
        {
          "日期": "2026-12-16", "指数": 1, "市净率": 1,
          "等权市净率": 1, "市净率中位数": 1,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("indexPb", { limit: 2 });
  assert.equal(requests[0].action, "index_pb");
  assert.equal(requests[0].params.index, "沪深300");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 6);
  assert.equal(result.data.rows[0].index_name, "沪深300");
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].pb, 1.34);
  assert.equal(result.data.rows[0].pb_median, 2.28);
  assert.equal(result.data.rows[1].trade_date, "2026-11-30");
  assert.equal(result.data.units.pb, "倍");
});

test("akshare provider maps market dividend yield with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "日期": "2026-12-16", "股息率": 2.95 },
        { "日期": "2026-12-15", "股息率": 2.94 },
        { "日期": "2026-12-16", "股息率": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("marketDividendYield", { limit: 2 });
  assert.equal(requests[0].action, "dividend_yield");
  assert.equal(requests[0].params.universe, "上证A股");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 3);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].universe, "上证A股");
  assert.equal(result.data.rows[0].dividend_yield, 2.95);
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.units.dividend_yield, "%");
});

test("akshare provider maps institution ratings detail with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "股票代码": "600519", "股票名称": "贵州茅台", "目标价": null,
          "最新评级": "买入", "评级机构": "国泰海通证券",
          "分析师": "訾猛,徐洋", "行业": null, "评级日期": "2026-12-12",
        },
        {
          "股票代码": "600519", "股票名称": "贵州茅台", "目标价": 1645.38,
          "最新评级": "买入", "评级机构": "中金公司",
          "分析师": "王文丹,陈文博", "行业": null, "评级日期": "2026-12-08",
        },
        {
          "股票代码": "600519", "股票名称": "重复", "目标价": 1,
          "最新评级": "买入", "评级机构": "国泰海通证券",
          "分析师": "x", "行业": null, "评级日期": "2026-12-12",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("institutionRatings", { limit: 2 });
  assert.equal(requests[0].action, "institution_ratings");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 8);
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[0].rating_date, "2026-12-12");
  assert.equal(result.data.rows[0].institution, "国泰海通证券");
  assert.equal(result.data.rows[0].target_price, null);
  assert.equal(result.data.rows[1].institution, "中金公司");
  assert.equal(result.data.rows[1].target_price, 1645.38);
  assert.equal(result.data.units.target_price, "元");
});

test("akshare provider maps THS profit forecast EPS with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "年度": "2026", "预测机构数": 44, "最小值": 64.62, "均值": 66.89, "最大值": 70.79, "行业平均数": 7.51 },
        { "年度": "2028", "预测机构数": 42, "最小值": 69.14, "均值": 74.84, "最大值": 85.21, "行业平均数": 8.67 },
        { "年度": "2027", "预测机构数": 44, "最小值": 67.23, "均值": 70.83, "最大值": 77.06, "行业平均数": 8.03 },
        { "年度": "2028", "预测机构数": 1, "最小值": 1, "均值": 1, "最大值": 1, "行业平均数": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("profitForecast", { limit: 2 });
  assert.equal(requests[0].action, "profit_forecast");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 7);
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[0].year, "2028");
  assert.equal(result.data.rows[0].avg_eps, 74.84);
  assert.equal(result.data.rows[1].year, "2027");
  assert.equal(result.data.units.avg_eps, "元");
});

test("akshare provider maps THS net profit forecast with defaults and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "年度": "2026", "预测机构数": 44, "最小值": 809.18, "均值": 836.36, "最大值": 884.97, "行业平均数": 92.2 },
        { "年度": "2028", "预测机构数": 42, "最小值": 864.31, "均值": 935.68, "最大值": 1065.22, "行业平均数": 105.94 },
        { "年度": "2027", "预测机构数": 44, "最小值": 840.43, "均值": 885.58, "最大值": 963.32, "行业平均数": 98.45 },
        { "年度": "2028", "预测机构数": 1, "最小值": 1, "均值": 1, "最大值": 1, "行业平均数": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("profitForecastNet", { limit: 2 });
  assert.equal(requests[0].action, "profit_forecast_net");
  assert.equal(requests[0].params.symbol, "600519");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 7);
  assert.equal(result.data.rows[0].year, "2028");
  assert.equal(result.data.rows[0].avg_net_profit, 935.68);
  assert.equal(result.data.rows[1].year, "2027");
  assert.equal(result.data.rows[1].code, "sh600519");
  assert.equal(result.data.units.avg_net_profit, "亿元");
});

test("akshare provider maps MSCI ESG ratings with sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "股票代码": "000001.SZ", "ESG评分": "AAA", "环境总评": 6.6,
          "社会责任总评": 6.0, "治理总评": 5.4,
          "评级日期": "2026-12-15", "交易市场": "CN",
        },
        {
          "股票代码": "000513.SZ", "ESG评分": "AAA", "环境总评": 7.0,
          "社会责任总评": 6.4, "治理总评": 6.3,
          "评级日期": "2025-04-08", "交易市场": "CN",
        },
        {
          "股票代码": "000001.SZ", "ESG评分": "BBB", "环境总评": 1.0,
          "社会责任总评": 1.0, "治理总评": 1.0,
          "评级日期": "2025-01-01", "交易市场": "CN",
        },
        {
          "股票代码": "00001.HK", "ESG评分": "AA", "环境总评": 7.0,
          "社会责任总评": 6.0, "治理总评": 6.0,
          "评级日期": "2027-01-01", "交易市场": "HK",
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("esgRating", { limit: 2 });
  assert.equal(requests[0].action, "esg_rating");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 7);
  assert.equal(result.data.rows[0].code, "sz000001");
  assert.equal(result.data.rows[0].esg_rating, "AAA");
  assert.equal(result.data.rows[0].rating_date, "2026-12-15");
  assert.equal(result.data.rows[0].environmental_score, 6.6);
  assert.equal(result.data.rows[1].rating_date, "2025-04-08");
  assert.equal(result.data.units.governance_score, "分（源口径）");
  const all = await provider.fetch("esgRating", { market: "ALL", limit: 1 });
  assert.equal(all.data.rows[0].code, "hk00001");
  assert.equal(all.data.rows[0].rating_date, "2027-01-01");
});

test("akshare provider maps fund holdings with date, sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "300308", "股票简称": "中际旭创",
          "持有基金家数": 2429, "持股总数": 211549985,
          "持股市值": 171025469873.4, "持股变化": "减仓",
          "持股变动数值": -3182632, "持股变动比例": -1.48,
        },
        {
          "序号": 2, "股票代码": "300750", "股票简称": "宁德时代",
          "持有基金家数": 1845, "持股总数": 301554657,
          "持股市值": 87785576199.2701, "持股变化": "减仓",
          "持股变动数值": -19815245, "持股变动比例": -6.17,
        },
        {
          "序号": 3, "股票代码": "300308", "股票简称": "重复",
          "持有基金家数": 1, "持股总数": 1, "持股市值": 1,
          "持股变化": "不变", "持股变动数值": 0, "持股变动比例": 0,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("fundHoldings", { limit: 2 });
  assert.equal(requests[0].action, "fund_holdings");
  assert.equal(requests[0].params.date, "2026-09-30");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 9);
  assert.equal(result.data.rows[0].code, "sz300308");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].fund_count, 2429);
  assert.equal(result.data.rows[1].code, "sz300750");
  assert.equal(result.data.units.total_market_value, "元");
});

test("akshare provider maps fund holdings detail with fund code, date and sort", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        {
          "序号": 1, "股票代码": "603259", "股票简称": "药明康德",
          "持股数": 1764500, "持股市值": 295271430.0,
          "占总股本比例": 0.05814022, "占流通股本比例": 0.0713425,
        },
        {
          "序号": 2, "股票代码": "601138", "股票简称": "工业富联",
          "持股数": 3496255, "持股市值": 203482041.0,
          "占总股本比例": 0.01761862, "占流通股本比例": 0.01761862,
        },
        {
          "序号": 3, "股票代码": "603259", "股票简称": "重复",
          "持股数": 1, "持股市值": 1,
          "占总股本比例": 0, "占流通股本比例": 0,
        },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("fundHoldingsDetail", { limit: 2 });
  assert.equal(requests[0].action, "fund_holdings_detail");
  assert.equal(requests[0].params.symbol, "008286");
  assert.equal(requests[0].params.date, "2026-09-30");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 8);
  assert.equal(result.data.rows[0].fund_code, "008286");
  assert.equal(result.data.rows[0].code, "sh603259");
  assert.equal(result.data.rows[0].report_date, "2026-09-30");
  assert.equal(result.data.rows[0].market_value, 295271430.0);
  assert.equal(result.data.rows[1].code, "sh601138");
  assert.equal(result.data.units.float_share_ratio, "%");
});

test("akshare provider maps Legu Buffett index with date sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "日期": "2026-12-15", "收盘价": 3991.33, "总市值": 1153191.35, "GDP": 1401879.0 },
        { "日期": "2026-12-16", "收盘价": 3995.2, "总市值": 1151230.9, "GDP": 1401879.0 },
        { "日期": "2026-12-16", "收盘价": 1, "总市值": 1, "GDP": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("buffettIndex", { limit: 2 });
  assert.equal(requests[0].action, "buffett_index");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 4);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].close, 3995.2);
  assert.equal(result.data.rows[0].total_market_value, 1151230.9);
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.units.total_market_value, "亿元");
});

test("akshare provider maps Legu equity-bond spread with date sort and dedupe", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "日期": "2026-12-15", "沪深300指数": 3991.33, "股债利差": 0.063606, "股债利差均线": 0.061723 },
        { "日期": "2026-12-16", "沪深300指数": 3995.2, "股债利差": 0.06366, "股债利差均线": 0.061726 },
        { "日期": "2026-12-16", "沪深300指数": 1, "股债利差": 1, "股债利差均线": 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("equityBondSpread", { limit: 2 });
  assert.equal(requests[0].action, "equity_bond_spread");
  assert.equal(result.data.count, 2);
  assert.equal(result.data.fields.length, 4);
  assert.equal(result.data.rows[0].trade_date, "2026-12-16");
  assert.equal(result.data.rows[0].hs300_index, 3995.2);
  assert.equal(result.data.rows[0].equity_bond_spread, 0.06366);
  assert.equal(result.data.rows[1].trade_date, "2026-12-15");
  assert.equal(result.data.units.equity_bond_spread, "比例（0-1）");
});

test("indexList capability maps AKShare index_stock_info rows to code/name, sorts/dedupes and is whitelisted", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("indexList");
  assert.deepEqual(cap.fields.map((f) => f.name), ["code", "name"]);
  assert.equal(cap.key, "code");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { index_code: "399998", display_name: "中证煤炭指数", publish_date: "2015-02-13" },
        { index_code: "000300", display_name: "沪深300", publish_date: "2005-04-08" },
        { index_code: "000300", display_name: "重复项", publish_date: null },
        { index_code: "BAD", display_name: "非法代码", publish_date: null },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("indexList", { limit: 1 });
  assert.equal(requests[0].action, "index_list");
  assert.deepEqual(result.data.fields, ["code", "name"]);
  assert.equal(result.data.count, 1);
  assert.deepEqual(result.data.rows[0], { code: "000300", name: "沪深300" });
  assert.equal(result.meta.data_status, "open-licensed");
  const source = inspectSources().sources.find((s) => s.id === "akshare");
  assert.doesNotThrow(() => validateProvider(provider, source));
});

test("etfKlineHistory maps fund_etf_hist_sina rows to time/OHLC/volume/amount and validates code", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("etfKlineHistory");
  assert.deepEqual(cap.fields.map((f) => f.name), ["time", "open", "high", "low", "close", "volume", "amount", "chg_pct_5d", "chg_pct_20d", "chg_pct_60d", "chg_pct_52w", "chg_pct_ytd", "return_1m", "return_3m", "return_6m", "return_1y", "return_3y", "ytd_return", "max_drawdown_1m", "max_drawdown_3m", "max_drawdown_6m", "max_drawdown_1y", "max_drawdown_3y", "max_drawdown_ytd", "amount_avg_w", "amount_avg_m", "amount_avg_q", "amount_avg_y"]);
  assert.equal(cap.key, "code|time");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { date: "2026-12-16", open: 4.072, high: 4.085, low: 4.061, close: 4.078, volume: 1520000000, amount: 6200000000, postVol: 1, postAmt: 2 },
        { date: "2026-12-17", open: 4.078, high: 4.09, low: 4.062, close: 4.069, volume: 1642602258, amount: 6690979082, postVol: 1, postAmt: 2 },
        { date: "invalid", open: 1, high: 1, low: 1, close: 1, volume: 1, amount: 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("etfKlineHistory", { code: "sh510300", limit: 2 });
  assert.equal(requests[0].action, "etf_hist_sina");
  assert.deepEqual(requests[0].params, { symbol: "sh510300" });
  assert.deepEqual(result.data.fields, ["time", "open", "high", "low", "close", "volume", "amount", "chg_pct_5d", "chg_pct_20d", "chg_pct_60d", "chg_pct_52w", "chg_pct_ytd", "return_1m", "return_3m", "return_6m", "return_1y", "return_3y", "ytd_return", "max_drawdown_1m", "max_drawdown_3m", "max_drawdown_6m", "max_drawdown_1y", "max_drawdown_3y", "max_drawdown_ytd", "amount_avg_w", "amount_avg_m", "amount_avg_q", "amount_avg_y"]);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].time, "2026-12-16");
  assert.equal(result.data.rows[1].time, "2026-12-17");
  assert.equal(result.data.rows[1].close, 4.069);
  assert.equal(result.data.rows[1].chg_pct_5d, null);
  assert.equal(result.data.rows[1].max_drawdown_1m, null);
  assert.equal(result.data.rows[1].amount_avg_m, null);
  assert.equal(result.meta.data_status, "open-licensed");
  await assert.rejects(() => provider.fetch("etfKlineHistory", { code: "510300" }), (err) => err.code === "INVALID_PARAM");
});

test("minute maps Sina intraday rows to code/time/price/volume/amount and validates period/code", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("minute");
  assert.deepEqual(cap.fields.map((f) => f.name), ["code", "time", "price", "volume", "amount"]);
  assert.equal(cap.key, "code|time");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { day: "2026-12-18 09:35:00", open: 1500, high: 1508, low: 1499, close: 1506.5, volume: 125000, amount: 188312500 },
        { day: "2026-12-18 09:40:00", open: 1506, high: 1509, low: 1505, close: 1507.2, volume: 98000, amount: 147705600 },
        { day: "invalid-time", close: 1, volume: 1, amount: 1 },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("minute", { code: "sh600519", period: "5", limit: 1 });
  assert.equal(requests[0].action, "hist_min_sina");
  assert.deepEqual(requests[0].params, { symbol: "sh600519", period: "5" });
  assert.deepEqual(result.data.fields, ["code", "time", "price", "volume", "amount"]);
  assert.equal(result.data.count, 1);
  assert.deepEqual(result.data.rows[0], { code: "sh600519", time: "2026-12-18 09:40:00", price: 1507.2, volume: 98000, amount: 147705600 });
  assert.equal(result.meta.data_status, "open-licensed");
  await assert.rejects(() => provider.fetch("minute", { code: "sh600519", period: "7" }), (err) => err.code === "INVALID_PARAM");
  await assert.rejects(() => provider.fetch("minute", { code: "not-a-code" }), (err) => /无法识别证券代码/.test(err.message));
});

test("sectorList maps THS industry/concept board rows to code/name/categories, dedupes and sorts", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("sectorList");
  assert.deepEqual(cap.fields.map((f) => f.name), ["code", "name", "categories"]);
  assert.equal(cap.key, "code");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { code: "881101", name: "种植业与林业", categories: "industry" },
        { code: "309134", name: "财税数字化", categories: "concept" },
        { code: "881101", name: "重复项", categories: "industry" },
        { code: "999999", name: "非法类别", categories: "region" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("sectorList", { limit: 2 });
  assert.equal(requests[0].action, "sector_list_ths");
  assert.deepEqual(result.data.fields, ["code", "name", "categories"]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows, [
    { code: "309134", name: "财税数字化", categories: "concept" },
    { code: "881101", name: "种植业与林业", categories: "industry" },
  ]);
  assert.equal(result.meta.data_status, "open-licensed");
});

test("akshare provider maps CNINFO industry PE rows for industryPe capability", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [{
        "变动日期": "2026-12-18", "行业分类": "中国上市公司协会上市公司行业分类标准", "行业层级": 1,
        "行业编码": "A", "行业名称": "农、林、牧、渔业", "公司数量": 43, "纳入计算公司数量": 29,
        "总市值-静态": 5077.683, "净利润-静态": 248.1094,
        "静态市盈率-加权平均": 20.47, "静态市盈率-中位数": 51.36, "静态市盈率-算术平均": 101.42,
      }],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("industryPe", { symbol: "证监会行业分类", date: "20261218", limit: 2 });
  assert.equal(requests[0].action, "industry_pe");
  assert.deepEqual(requests[0].params, { symbol: "证监会行业分类", date: "20261218" });
  assert.equal(result.data.fields.length, 12);
  assert.equal(result.data.rows[0].industry_code, "A");
  assert.equal(result.data.rows[0].static_pe_weighted, 20.47);
  assert.equal(result.data.units.total_market_cap_static, "亿元");
  assert.equal(result.meta.data_status, "open-licensed");
  await assert.rejects(() => provider.fetch("industryPe", { symbol: "无效分类" }), (err) => err.code === "INVALID_PARAM");
});

test("akshare provider extracts expanded finance metrics from financial_abstract indicators", async () => {
  const labels = [
    ["每股现金流", 67.24], ["每股企业自由现金流量", 12.3], ["每股股东自由现金流量", 10.1],
    ["每股营业总收入", 211.5], ["每股资本公积金", 45.6], ["每股盈余公积金", 8.7],
    ["每股留存收益", 215.09], ["投入资本回报率", 23.38], ["应收账款周转率", 713.45],
    ["应收账款周转天数", 0.5], ["存货周转天数", 1215.07], ["流动资产周转率", 1.2],
    ["应付账款周转率", 4.5],
  ];
  const bridge = async (request) => ({
    ok: true,
    rows: labels.map(([label, value]) => ({ indicator: label, period: "20260930", value })),
  });
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  const byMetric = Object.fromEntries(result.data.rows.map((r) => [r.metric, r]));
  assert.equal(result.data.rows.length, 13);
  assert.equal(byMetric.cash_flow_per_share.value, 67.24);
  assert.equal(byMetric.enterprise_free_cash_flow_per_share.value, 12.3);
  assert.equal(byMetric.shareholder_free_cash_flow_per_share.value, 10.1);
  assert.equal(byMetric.total_operating_revenue_per_share.value, 211.5);
  assert.equal(byMetric.capital_reserve_per_share.value, 45.6);
  assert.equal(byMetric.surplus_reserve_per_share.value, 8.7);
  assert.equal(byMetric.retained_earnings_per_share.value, 215.09);
  assert.equal(byMetric.roic.value, 23.38);
  assert.equal(byMetric.roic.unit, "%");
  assert.equal(byMetric.receivables_turnover.value, 713.45);
  assert.equal(byMetric.receivables_days.unit, "天");
  assert.equal(byMetric.inventory_days.value, 1215.07);
  assert.equal(byMetric.current_assets_turnover.value, 1.2);
  assert.equal(byMetric.accounts_payable_turnover.value, 4.5);
  assert.equal(result.meta.data_status, "open-licensed");
});

test("akshare provider quote supports HK code for fund-short date/close alignment", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [{ date: "2026-12-18", open: 343.4, high: 347.6, low: 339, close: 341, volume: 19393266, amount: 6627108500, turnover: 0.21 }],
    };
  };
  const provider = new AKShareProvider({ bridge, now: () => Date.UTC(2026, 11, 19) });
  const result = await provider.fetch("quote", { code: "hk00700", limit: 1 });
  assert.equal(requests[0].action, "hist_tx");
  assert.equal(requests[0].params.symbol, "hk00700");
  assert.equal(result.data.rows[0].date, "2026-12-18");
  assert.equal(result.data.rows[0].close, 341);
  assert.equal(result.data.rows[0].open, 343.4);
  assert.equal(result.meta.data_status, "open-licensed");
});

test("akshare provider maps THS profit sheet long rows for financeSheet capability", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "operating_profit", value: 61411291686.27, single: 27579242794.34, yoy: -0.00431507, mom: 0.15417649, single_yoy: 0.03582284 },
        { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "research_and_development_expenses", value: 114926219.6, single: null, yoy: null, mom: null, single_yoy: null },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("financeSheet", { code: "sh600519", indicator: "按报告期", limit: 2 });
  assert.equal(requests[0].action, "profit_sheet_ths");
  assert.deepEqual(requests[0].params, { symbol: "600519", indicator: "按报告期" });
  assert.equal(result.data.fields.length, 11);
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].metric_name, "operating_profit");
  assert.equal(result.data.rows[0].statement, "profit");
  assert.equal(result.data.rows[0].value, 61411291686.27);
  assert.equal(result.data.rows[0].single, 27579242794.34);
  assert.equal(result.data.rows[1].metric_name, "research_and_development_expenses");
  assert.equal(result.meta.data_status, "open-licensed");
  await assert.rejects(() => provider.fetch("financeSheet", { code: "sh600519", indicator: "无效" }), (err) => err.code === "INVALID_PARAM");
  const balance = await provider.fetch("financeSheet", { code: "sh600519", statement: "balance", limit: 1 });
  assert.equal(requests[1].action, "balance_sheet_ths");
  assert.equal(balance.data.statement, "balance");
  const cashflow = await provider.fetch("financeSheet", { code: "sh600519", statement: "cashflow", limit: 1 });
  assert.equal(requests[2].action, "cash_flow_sheet_ths");
  assert.equal(cashflow.data.statement, "cashflow");
  await assert.rejects(() => provider.fetch("financeSheet", { code: "sh600519", statement: "cash" }), (err) => err.code === "INVALID_PARAM");
});

test("akshare provider maps AKShare ETF PCF rows for etfPcf capability", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [{ "基金代码": "510300", "交易日期": "2026-12-18", "申赎单位": 900000, "申赎单位净值": 3661622, "现金差额": 36131, "预估现金差额": 37377, "证券代码": "000001", "证券简称": "平安银行", "市场代码": "102", "证券数量": 1500, "现金替代标志": "1", "申购溢价比例": 0.1, "赎回折价比例": 0.1, "申购替代金额": 17670, "赎回替代金额": 17670, "申赎现金": false }],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("etfPcf", { code: "sh510300", limit: 1 });
  assert.equal(requests[0].action, "etf_pcf");
  assert.deepEqual(requests[0].params, { symbol: "510300" });
  assert.equal(result.data.fields.length, 17);
  assert.equal(result.data.rows[0].fund_code, "510300");
  assert.equal(result.data.rows[0].trade_date, "2026-12-18");
  assert.equal(result.data.rows[0].cash_difference, 36131);
  assert.equal(result.data.rows[0].component_market_value, 3625491);
  assert.equal(result.data.rows[0].creation_redemption_cash, false);
  assert.equal(result.data.units.cash_difference, "元");
  assert.equal(result.meta.data_status, "open-licensed");
  await assert.rejects(() => provider.fetch("etfPcf", { code: "sh600519" }), (err) => err.code === "INVALID_PARAM");
});

test("flash maps EM global_news rows to id/time/title/content/url with article-id extraction and time sort", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("flash");
  assert.deepEqual(cap.fields.map((f) => f.name), ["id", "time", "title", "content", "url"]);
  assert.equal(cap.key, "id");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { "标题": "较早快讯", "摘要": "摘要一", "发布时间": "2026-12-18 13:17:53", "链接": "https://finance.eastmoney.com/a/202612183958911926.html" },
        { "标题": "较新快讯", "摘要": "摘要二", "发布时间": "2026-12-18T13:20:00+08:00", "链接": "https://finance.eastmoney.com/a/202612183958911927.html" },
        { "标题": "无链接", "摘要": "跳过", "发布时间": "2026-12-18 13:21:00", "链接": "" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("flash", { limit: 2 });
  assert.equal(requests[0].action, "global_news");
  assert.deepEqual(result.data.fields, ["id", "time", "title", "content", "url"]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows[0], {
    id: "202612183958911927",
    time: "2026-12-18 13:20:00",
    title: "较新快讯",
    content: "摘要二",
    url: "https://finance.eastmoney.com/a/202612183958911927.html",
  });
  assert.equal(result.data.rows[1].id, "202612183958911926");
  assert.equal(result.meta.data_status, "open-licensed");
});

test("search matches q across GP-A/ZS/ETF rows, filters invalid types and preserves source order", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("search");
  assert.deepEqual(cap.fields.map((f) => f.name), ["code", "name", "type"]);
  assert.equal(cap.key, "code");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { code: "sh600519", name: "贵州茅台", type: "GP-A" },
        { code: "sh000300", name: "沪深300", type: "ZS" },
        { code: "sz399300", name: "沪深300", type: "ZS" },
        { code: "sh510300", name: "沪深300ETF华泰柏瑞", type: "ETF" },
        { code: "hk00700", name: "腾讯控股", type: "GP-HK" },
        { code: "sh510300", name: "重复ETF", type: "ETF" },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("search", { q: "沪深300", limit: 2 });
  assert.equal(requests[0].action, "search_universe");
  assert.deepEqual(result.data.fields, ["code", "name", "type"]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows, [
    { code: "sh000300", name: "沪深300", type: "ZS" },
    { code: "sz399300", name: "沪深300", type: "ZS" },
  ]);
  const byCode = await provider.fetch("search", { q: "600519", limit: 5 });
  assert.deepEqual(byCode.data.rows, [{ code: "sh600519", name: "贵州茅台", type: "GP-A" }]);
  assert.equal(result.meta.data_status, "open-licensed");
});

test("stockList maps exchange-list rows to code/name/market/listedDate/industry/sector, validates and sorts", async () => {
  const { getCapability } = require("../src/catalog.js");
  const cap = getCapability("stockList");
  assert.deepEqual(cap.fields.map((f) => f.name), ["code", "name", "market", "listedDate", "industry", "sector"]);
  assert.equal(cap.key, "code");
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    return {
      ok: true,
      rows: [
        { code: "sh600519", name: "贵州茅台", market: "sh", listedDate: "2001-08-27", industry: null, sector: "主板" },
        { code: "SZ000001", name: "平安银行", market: "sz", listedDate: "1991-04-03", industry: "货币金融服务", sector: "主板" },
        { code: "sz000001", name: "重复项", market: "sz", listedDate: null, industry: null, sector: null },
        { code: "hk00700", name: "非法市场", market: "hk", listedDate: null, industry: null, sector: null },
      ],
    };
  };
  const provider = new AKShareProvider({ bridge });
  const result = await provider.fetch("stockList", { limit: 2 });
  assert.equal(requests[0].action, "stock_list_sources");
  assert.deepEqual(result.data.fields, ["code", "name", "market", "listedDate", "industry", "sector"]);
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows[0], { code: "sh600519", name: "贵州茅台", market: "sh", listedDate: "2001-08-27", industry: null, sector: "主板" });
  assert.deepEqual(result.data.rows[1], { code: "sz000001", name: "平安银行", market: "sz", listedDate: "1991-04-03", industry: "货币金融服务", sector: "主板" });
  assert.equal(result.meta.data_status, "open-licensed");
});


test("A3 new capabilities map indexKline, etfNavHistory and etfHoldingsDetail through whitelisted actions", async () => {
  const requests = [];
  const bridge = async (request) => {
    requests.push(request);
    if (request.action === "index_kline_sina") return { ok: true, rows: [{ date: "2026-12-18", open: "4000", high: "4020", low: "3980", close: "4010", volume: "1000" }] };
    if (request.action === "etf_nav_history") return { ok: true, rows: [{ date: "2026-12-18", unit_nav: "4.0694", accumulated_nav: "1.836", daily_return_pct: "0.02" }] };
    if (request.action === "etf_holdings_tx") return { ok: true, rows: [{ "证券代码": "600519", "证券简称": "贵州茅台", "市场代码": "101", "证券数量": "100", "最新价": "1531.49", "币种": "CNY", "人民币汇率": "1", "市值": "153149", "估值方式": "行情", "市值占比": "4.311" }] };
    throw new Error("unexpected action " + request.action);
  };
  const provider = new AKShareProvider({ bridge });
  const idx = await provider.fetch("indexKline", { code: "sh000300", limit: 2 });
  assert.equal(requests.at(-1).action, "index_kline_sina");
  assert.deepEqual(idx.data.rows, [{ time: "2026-12-18", open: 4000, high: 4020, low: 3980, close: 4010, volume: 1000 }]);
  const nav = await provider.fetch("etfNavHistory", { code: "sh510300", limit: 2 });
  assert.equal(requests.at(-1).action, "etf_nav_history");
  assert.deepEqual(nav.data.rows, [{ date: "2026-12-18", unit_nav: 4.0694, accumulated_nav: 1.836, daily_return_pct: 0.02 }]);
  const detail = await provider.fetch("etfHoldingsDetail", { code: "sh510300", limit: 5 });
  assert.equal(requests.at(-1).action, "etf_holdings_tx");
  assert.equal(detail.data.rows.length, 1);
  assert.equal(detail.data.rows[0].security_code, "600519");
  assert.equal(detail.data.rows[0].quantity, 100);
  assert.equal(detail.data.rows[0].weight_pct, 4.311);
});
