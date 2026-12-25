"use strict";

const { DataProvider, ProviderError } = require("./provider");

const BUSINESS_DAYS = 5;
const DISCLAIMER = "合成样例数据，仅用于接口/缓存开发测试，非真实行情，不构成投资建议";

function businessDays(n) {
  const out = [];
  let d = new Date(Date.UTC(2026, 11, 15)); // 2026-12-15
  while (out.length < n) {
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out.reverse();
}

function basePrice(code) {
  const map = { sh600519: 150.0, sh600000: 10.0, sz000001: 12.5 };
  return map[code] || 20.0;
}

/**
 * 合成数据 provider：完全不访问外部网络，所有响应带 meta.data_status = "sample"。
 * 仅用于阶段一接口/缓存/适配层开发验证。
 */
class SyntheticProvider extends DataProvider {
  constructor() {
    super({ name: "synthetic", authorization: "synthetic" });
  }

  capabilities() {
    return ["quote", "kline", "hot", "finance", "sector", "sectorFundFlow", "fundFlow", "fundFlowMinute", "fundFlowBatch", "lhb", "news", "macro", "tradeCalendar", "technical", "shareholderCount", "topShareholders", "dividend", "suspension", "indexConstituent", "buyback", "blockTrade", "limitUp", "brokenBoard", "restrictedRelease", "ipoReview", "lhbAgency", "lhbActiveSeats", "lhbSeats", "lhbSeatRank", "researchReport", "chinaBondYield", "chinaUsYield", "lhbStockStats", "lhbTraderStats", "announcement", "limitDown", "strongPool", "previousLimitUp", "companyProfile", "businessComposition", "etfSpot", "convertibleBond", "convertibleBondTerms", "shareCapital", "valuation", "controllerHoldings", "aShareSpot", "conceptSummary", "boardIndex", "earningsForecast", "disclosureSchedule", "earningsExpress", "earningsReport", "equityPledge", "equityPledgeDetail", "managementHoldings", "managementHoldingsBse", "managementHoldingsThs", "institutionalResearch", "institutionalResearchDetail", "institutionalResearchObjects", "marginTrading", "marginSummary", "northboundFlow", "southboundFlow", "northboundHoldings", "northboundHoldingsDetail", "etfShares", "indexWeights", "indexMembership", "newIpo", "southboundStockStats", "marketActivity", "highLowStats", "marketValuation", "marketPb", "indexPe", "indexPb", "marketDividendYield", "institutionRatings", "institutionRatingSummary", "profitForecast", "profitForecastNet", "esgRating", "fundHoldings", "fundHoldingsDetail", "buffettIndex", "equityBondSpread", "indexList", "etfKlineHistory", "indexKline", "minute", "sectorList", "flash", "search", "stockList", "industryPe", "financeSheet", "financeRatios", "etfSize", "etfProfile", "etfHoldingsSummary", "etfHoldingsDetail", "etfNavHistory", "etfPcf", "financeIndicator", "etfThsSpot", "financeKeyIndicator", "usKline", "futuresKline", "futuresSpot", "fxSpot", "usSpot", "bigOrder", "bigOrderFlow", "bigOrderQueue", "bigOrderHistory", "bigOrderSplit", "bigOrderRank", "bigOrderFlowFull", "marketMood", "newHigh", "limitReason", "tailChase", "dabanDaily", "dabanLadder", "lhbDetail", "lhbList", "youziSeats", "northboundSector"];
  }

  async fetch(capability, params) {
    const p = params || {};
    if (capability === "quote") {
      const code = normalizeCode(p.code);
      const limit = clampInt(p.limit, 1, 30, 5);
      const rows = sampleRows(code).slice(-limit).reverse();
      return {
        source: this.name,
        data: {
          code,
          count: rows.length,
          fields: ["date", "open", "high", "low", "close", "volume", "amount", "turnover"],
          units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "kline") {
      const code = normalizeCode(p.code);
      const period = p.period || "day";
      if (!["day", "week", "month"].includes(period)) {
        throw new ProviderError("INVALID_PARAM", "period 只支持 day/week/month");
      }
      const count = clampInt(p.count, 1, 1000, 30);
      const rows = sampleRows(code).slice(-count);
      return {
        source: this.name,
        data: {
          code, period, adj: "qfq",
          adj_note: "契约固定前复权（合成样例仅演示字段）",
          count: rows.length,
          fields: ["date", "open", "high", "low", "close", "volume", "amount", "turnover"],
          units: { price: "元", volume: "手(100股)", amount: "元", turnover: "%" },
          rows: rows.slice(0, Math.min(count, rows.length)),
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "hot") {
      const category = p.category || "stock";
      const map = {
        stock: [{ rank: 1, code: "sh600000", name: "示例股份A", heat: 98200, change_pct: 1.25 }],
        article: [{ rank: 1, title: "示例文章（样例）", source: "sample", url: "https://example.invalid/a1", heat: 42000 }],
        sector: [{ rank: 1, code: "pt_sample01", name: "示例板块一", heat: 51200, change_pct: 2.1 }],
      };
      const fieldsMap = {
        stock: ["rank", "code", "name", "heat", "change_pct"],
        article: ["rank", "title", "source", "url", "heat"],
        sector: ["rank", "code", "name", "heat", "change_pct"],
      };
      if (!map[category]) throw new ProviderError("INVALID_PARAM", "category 只支持 stock/article/sector");
      return {
        source: this.name,
        data: { category, count: map[category].length, fields: fieldsMap[category], rows: map[category] },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "finance") {
      const code = normalizeCode(p.code);
      const rows = [
        { report_period: "2026-09-30", metric: "revenue", value: 1234567890, unit: "元" },
        { report_period: "2026-09-30", metric: "net_profit", value: 234567890, unit: "元" },
      ];
      return {
        source: this.name,
        data: { code, count: rows.length, fields: ["report_period", "metric", "value", "unit"], units: { value: "元（以 row.unit 为准）" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "sector") {
      const rows = [
        { code: "pt_sample01", name: "示例板块一", change_pct: 2.1, main_flow: 123456789, main_flow_pct: 1.5, total_amount: 8000000000, up_count: 30, down_count: 5, avg_price: 18.5, leader: "示例领涨股A", leader_price: 25.6, leader_pct: 6.2 },
        { code: "pt_sample02", name: "示例板块二", change_pct: -0.8, main_flow: -23456789, main_flow_pct: -0.6, total_amount: 5000000000, up_count: 10, down_count: 25, avg_price: 12.8, leader: "示例领涨股B", leader_price: 9.9, leader_pct: 3.1 },
      ];
      return {
        source: this.name,
        data: { count: rows.length, fields: ["code", "name", "change_pct", "main_flow", "main_flow_pct", "total_amount", "up_count", "down_count", "avg_price", "leader", "leader_price", "leader_pct"], units: { change_pct: "%", main_flow: "元", main_flow_pct: "%", total_amount: "元", up_count: "家", down_count: "家", avg_price: "元", leader_price: "元", leader_pct: "%" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "sectorFundFlow") {
      const rows = [
        { period: "即时", name: "元件（样例）", industry_index: 18101.3, change_pct: 0.54, inflow: 0, outflow: 0, net_inflow: 0, company_count: 63, leader: "ST惠伦", leader_pct: -0.59, leader_price: 8.4 },
        { period: "即时", name: "软件开发（样例）", industry_index: 1713.62, change_pct: 0.47, inflow: 0, outflow: 0, net_inflow: 0, company_count: 139, leader: "新晨科技", leader_pct: 6.43, leader_price: 11.58 },
      ];
      return {
        source: this.name,
        data: { period: "即时", count: rows.length, fields: ["period", "name", "industry_index", "change_pct", "inflow", "outflow", "net_inflow", "company_count", "leader", "leader_pct", "leader_price"], units: { change_pct: "%", inflow: "元", outflow: "元", net_inflow: "元", company_count: "家", leader_pct: "%", leader_price: "元" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "fundFlow") {
      const code = normalizeCode(p.code);
      const days = businessDays(3);
      const rows = days.map((date, i) => ({
        date, main_net: 10000000 + i * 100000, small_net: -2000000 - i * 10000,
        medium_net: -3000000, large_net: 4000000, super_large_net: 6000000,
        close: 150 + i * 0.5, pct_change: 0.3, main_net_ratio: 8.5,
        super_large_net_ratio: 5.1, large_net_ratio: 3.4, medium_net_ratio: -2.6,
        small_net_ratio: -1.7,
        total_net: (10000000 + i * 100000) + (-2000000 - i * 10000) + (-3000000) + 4000000 + 6000000,
        retail_net: (-2000000 - i * 10000) + (-3000000),
        main_net_5d: null, main_net_10d: null, main_net_20d: null,
      }));
      return {
        source: this.name,
        data: { code, count: rows.length, fields: ["date", "main_net", "small_net", "medium_net", "large_net", "super_large_net", "close", "pct_change", "main_net_ratio", "super_large_net_ratio", "large_net_ratio", "medium_net_ratio", "small_net_ratio", "total_net", "retail_net", "main_net_5d", "main_net_10d", "main_net_20d"], units: { main_net: "元", small_net: "元", medium_net: "元", large_net: "元", super_large_net: "元", close: "元", pct_change: "%", main_net_ratio: "%", super_large_net_ratio: "%", large_net_ratio: "%", medium_net_ratio: "%", small_net_ratio: "%", total_net: "元", retail_net: "元", main_net_5d: "元", main_net_10d: "元", main_net_20d: "元" }, rows, flowSrc: "sample" },
        meta: { data_status: "sample", disclaimer: DISCLAIMER + "；不同厂商资金流口径不可直接横比" },
      };
    }
    if (capability === "lhb") {
      const date = typeof p.date === "string" && p.date ? p.date : "2026-12-15";
      const rows = [{
        date, code: "sh600000", name: "示例股份A", reason: "样例上榜原因（合成）", net_buy: 12000000,
        close: 10.5, pct_change: 5.0, lhb_buy: 18000000, lhb_sell: 6000000, lhb_amount: 24000000,
        market_amount: 300000000, net_buy_ratio: 4.0, amount_ratio: 8.0, turnover_rate: 2.5,
        float_market_cap: 8000000000, interpret: "样例解读（合成）", after_1d: null, after_2d: null,
        after_5d: null, after_10d: null,
      }];
      return {
        source: this.name,
        data: { date, count: rows.length, fields: ["date", "code", "name", "reason", "net_buy", "close", "pct_change", "lhb_buy", "lhb_sell", "lhb_amount", "market_amount", "net_buy_ratio", "amount_ratio", "turnover_rate", "float_market_cap", "interpret", "after_1d", "after_2d", "after_5d", "after_10d"], units: { net_buy: "元", close: "元", pct_change: "%", lhb_buy: "元", lhb_sell: "元", lhb_amount: "元", market_amount: "元", net_buy_ratio: "%", amount_ratio: "%", turnover_rate: "%", float_market_cap: "元", after_1d: "%", after_2d: "%", after_5d: "%", after_10d: "%" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "news") {
      const limit = clampInt(p.limit, 1, 50, 5);
      const rows = [
        { time: "2026-12-15T21:00:00+08:00", title: "示例资讯一（合成样例）", summary: "合成摘要一", source: "sample", url: "https://example.invalid/news1" },
        { time: "2026-12-15T20:30:00+08:00", title: "示例资讯二（合成样例）", summary: "合成摘要二", source: "sample", url: "https://example.invalid/news2" },
      ].slice(0, limit);
      return {
        source: this.name,
        data: { count: rows.length, fields: ["time", "title", "summary", "source", "url"], units: { time: "ISO8601 +08:00" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "macro") {
      const rows = [
        { indicator: "sample_gdp_yoy", period: "2026-Q3", value: 5.2, unit: "%" },
        { indicator: "sample_cpi_yoy", period: "2026-11", value: 0.8, unit: "%" },
      ];
      return {
        source: this.name,
        data: { count: rows.length, fields: ["indicator", "period", "value", "unit"], units: { value: "以 row.unit 为准" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "tradeCalendar") {
      const rows = [
        { date: "2026-12-14", is_open: true, is_last_of_week: false, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false },
        { date: "2026-12-15", is_open: true, is_last_of_week: false, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false },
        { date: "2026-12-18", is_open: true, is_last_of_week: true, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false },
        { date: "2026-12-19", is_open: false, is_last_of_week: false, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false },
        { date: "2026-12-21", is_open: true, is_last_of_week: false, is_last_of_month: false, is_last_of_quarter: false, is_last_of_year: false },
        { date: "2026-12-31", is_open: true, is_last_of_week: true, is_last_of_month: true, is_last_of_quarter: true, is_last_of_year: true },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["date", "is_open", "is_last_of_week", "is_last_of_month", "is_last_of_quarter", "is_last_of_year"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "technical") {
      const base = {
        close: 150, ma5: 149, ma10: 148.5, ma20: 147, ma30: 146, ma60: 140, ma120: 138, ma250: 135,
        ema12: 149.5, ema26: 148.2, ema50: 146.5, macd_dif: 1.3, macd_dea: 1.1, macd_hist: 0.4,
        kdj_k: 65, kdj_d: 60, kdj_j: 75, rsi2: 61, rsi6: 58, rsi12: 55, rsi24: 52,
        bbi: 146.2, psy: 58.33, psy_ma: 56.5, cci_14: 85.2, obv: 1234567,
        sar: 144.5, pdi: 28.5, mdi: 18.2, adx: 24.6, adxr: 23.8,
        ar: 135.2, br: 122.4, vr: 108.6, vr_ma: 104.3,
        trix: 0.42, trix_ma: 0.38, dpo: 3.2, dpo_ma: 2.8,
        ene: 146, ene_upper: 162.06, ene_lower: 129.94,
        dma_ddd: 5.2, dma_ama: 4.8, code: normalizeCode(p.code || "sh600519"),
        chip_profit_rate: 65.2, chip_avg_cost: 1488.5, chip_concentration_90: 12.3, chip_concentration_70: 6.8,
        boll_upper: 156, boll_mid: 147, boll_lower: 138,
        bias6: 0.67, bias12: 1.01, bias24: 2.04, wr6: 35, wr10: 40,
      };
      const rows = [
        { date: "2026-12-15", ...base },
        { date: "2026-12-16", ...base, close: 150.2, ma5: 149.2, macd_dif: 1.35, macd_hist: 0.45 },
        { date: "2026-12-17", ...base, close: 150.4, ma5: 149.4, macd_dif: 1.4, macd_hist: 0.5 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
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
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER + "；技术指标为合成演示值" },
      };
    }
    if (capability === "shareholderCount") {
      const rows = [
        {
          report_period: "2026-09-30", notice_date: "2026-10-14",
          holder_count: 150000, prev_holder_count: 160000, holder_change: -10000, holder_change_pct: -6.25,
          avg_hold_value: 2000000, avg_hold_shares: 12000, total_market_cap: 300000000000, total_shares: 1250000000,
          shares_change: 0, shares_change_reason: null, price_change_pct: 2.5,
        },
        {
          report_period: "2026-06-30", notice_date: "2026-08-20",
          holder_count: 160000, prev_holder_count: 165000, holder_change: -5000, holder_change_pct: -3.03,
          avg_hold_value: 1900000, avg_hold_shares: 11800, total_market_cap: 290000000000, total_shares: 1250000000,
          shares_change: 0, shares_change_reason: null, price_change_pct: -1.2,
        },
        {
          report_period: "2026-03-31", notice_date: "2026-04-22",
          holder_count: 165000, prev_holder_count: 170000, holder_change: -5000, holder_change_pct: -2.94,
          avg_hold_value: 1850000, avg_hold_shares: 11500, total_market_cap: 280000000000, total_shares: 1250000000,
          shares_change: 0, shares_change_reason: null, price_change_pct: 1.8,
        },
      ];
      return {
        source: this.name,
        data: {
          code: normalizeCode(p.code),
          count: rows.length,
          fields: [
            "report_period", "notice_date", "holder_count", "prev_holder_count", "holder_change",
            "holder_change_pct", "avg_hold_value", "avg_hold_shares", "total_market_cap",
            "total_shares", "shares_change", "shares_change_reason", "price_change_pct",
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "topShareholders") {
      const rows = [
        {
          report_period: "2026-09-30", holder_scope: "top10_holders", rank: 1,
          shareholder_name: "示例股东A", holder_nature: null, share_class: "流通A股",
          shares: 680000000, holding_ratio: 54.4, share_change: 0,
          share_change_text: "不变", change_ratio: null,
        },
        {
          report_period: "2026-09-30", holder_scope: "top10_holders", rank: 2,
          shareholder_name: "示例股东B", holder_nature: null, share_class: "流通A股",
          shares: 56000000, holding_ratio: 4.48, share_change: 1000000,
          share_change_text: "1000000", change_ratio: 1.82,
        },
        {
          report_period: "2026-09-30", holder_scope: "top10_float_holders", rank: 1,
          shareholder_name: "示例股东A", holder_nature: "其它", share_class: "A股",
          shares: 680000000, holding_ratio: 54.4, share_change: 0,
          share_change_text: "不变", change_ratio: null,
        },
        {
          report_period: "2026-09-30", holder_scope: "top10_float_holders", rank: 2,
          shareholder_name: "示例股东B", holder_nature: "投资公司", share_class: "A股",
          shares: 56000000, holding_ratio: 4.48, share_change: 1000000,
          share_change_text: "1000000", change_ratio: 1.82,
        },
      ];
      return {
        source: this.name,
        data: {
          code: normalizeCode(p.code),
          report_period: "2026-09-30",
          count: rows.length,
          fields: [
            "report_period", "holder_scope", "rank", "shareholder_name", "holder_nature",
            "share_class", "shares", "holding_ratio", "share_change", "share_change_text", "change_ratio",
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "dividend") {
      const rows = [
        {
          report_period: "2026-09-30", earnings_disclosure_date: "2026-10-25",
          bonus_total_ratio: 0, bonus_share_ratio: 0, transfer_share_ratio: 0,
          cash_dividend_ratio: 2.0, cash_dividend_desc: "10派2.00元(含税)",
          total_cash_dividend: 250000000, dividend_ttm: 67034663290.79,
          dividend_yield: 1.2, eps: 3.5, bvps: 20.1, capital_reserve_per_share: 2.5,
          undistributed_profit_per_share: 12.3, net_profit_yoy: 5.1, total_shares: 1250000000,
          plan_notice_date: "2026-10-25", record_date: "2026-11-20", ex_dividend_date: "2026-11-21", payment_date: null, shares_arrival_date: null,
          progress: "实施分配", latest_notice_date: "2026-11-15",
        },
        {
          report_period: "2025-12-31", earnings_disclosure_date: "2026-03-28",
          bonus_total_ratio: 2.0, bonus_share_ratio: 0, transfer_share_ratio: 2.0,
          cash_dividend_ratio: 5.0, cash_dividend_desc: "10转2.00派5.00元(含税)",
          total_cash_dividend: 625000000, dividend_ttm: 67034663290.79,
          dividend_yield: 0.9, eps: 3.1, bvps: 18.9, capital_reserve_per_share: 2.5,
          undistributed_profit_per_share: 10.4, net_profit_yoy: 3.2, total_shares: 1250000000,
          plan_notice_date: "2026-03-28", record_date: "2026-06-18", ex_dividend_date: "2026-06-19", payment_date: null, shares_arrival_date: null,
          progress: "实施分配", latest_notice_date: "2026-06-12",
        },
      ];
      return {
        source: this.name,
        data: {
          code: normalizeCode(p.code),
          count: rows.length,
          fields: [
            "report_period", "earnings_disclosure_date", "bonus_total_ratio", "bonus_share_ratio",
            "transfer_share_ratio", "cash_dividend_ratio", "total_cash_dividend", "dividend_ttm", "cash_dividend_desc", "dividend_yield",
            "eps", "bvps", "capital_reserve_per_share", "undistributed_profit_per_share",
            "net_profit_yoy", "total_shares", "plan_notice_date", "record_date",
            "ex_dividend_date", "payment_date", "shares_arrival_date", "progress", "latest_notice_date",
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "suspension") {
      const rows = [
        {
          date: "2026-12-16", code: "sh603183", name: "建研院",
          suspend_date: "2026-12-16", suspend_until: "2026-12-16", suspend_period: "停牌一天",
          suspend_reason: "刊登重要公告", market: "上交所主板", expected_resume_date: "2026-12-17",
        },
        {
          date: "2026-12-16", code: "sh688311", name: "盟升电子",
          suspend_date: "2026-12-16", suspend_until: null, suspend_period: "连续停牌",
          suspend_reason: "拟筹划重大资产重组", market: "上交所科创板", expected_resume_date: null,
        },
      ];
      return {
        source: this.name,
        data: {
          date: "2026-12-16",
          count: rows.length,
          fields: [
            "date", "code", "name", "suspend_date", "suspend_until",
            "suspend_period", "suspend_reason", "market", "expected_resume_date",
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexConstituent") {
      const indexCode = /^(sh|sz)\d{6}$/.test(String(p.index || "")) ? String(p.index) : "sh000300";
      const rows = [
        {
          index_code: indexCode, code: "sh600000", name: "浦发银行", price: 10.34,
          change_pct: 0.194, pe_ttm: 6.803, pb: 0.454, market_cap: 34438236.8022,
          float_market_cap: 34438236.8022, turnover_rate: 0.06271,
        },
        {
          index_code: indexCode, code: "sh600009", name: "上海机场", price: 24.84,
          change_pct: -1.585, pe_ttm: 29.224, pb: 1.434, market_cap: 6180969.59136,
          float_market_cap: 6168674.248416, turnover_rate: 0.18219,
        },
      ];
      return {
        source: this.name,
        data: {
          index_code: indexCode,
          count: rows.length,
          fields: [
            "index_code", "code", "name", "price", "change_pct",
            "pe_ttm", "pb", "market_cap", "float_market_cap", "turnover_rate",
          ],
          units: { price: "元", change_pct: "%", pe_ttm: "倍", pb: "倍", market_cap: "万元", float_market_cap: "万元", turnover_rate: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "buyback") {
      const rows = [
        {
          code: "sh688328", name: "深科达", latest_price: 48.8, planned_price_cap: 72.23,
          planned_shares_min: 692200, planned_shares_max: 1384500,
          planned_ratio_min: 0.7282000629, planned_ratio_max: 1.4565053267,
          planned_amount_min: 50000000, planned_amount_max: 100000000,
          start_date: "2026-12-15", progress: "董事会预案",
          repurchased_price_min: null, repurchased_price_max: null,
          repurchased_shares: null, repurchased_amount: null, latest_notice_date: "2026-12-16",
        },
        {
          code: "sh688255", name: "凯尔达", latest_price: 21.57, planned_price_cap: 31.0,
          planned_shares_min: 3225800, planned_shares_max: 4838700,
          planned_ratio_min: 2.9363127438, planned_ratio_max: 4.4044691157,
          planned_amount_min: 100000000, planned_amount_max: 150000000,
          start_date: "2026-12-15", progress: "董事会预案",
          repurchased_price_min: null, repurchased_price_max: null,
          repurchased_shares: null, repurchased_amount: null, latest_notice_date: "2026-12-16",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "latest_price", "planned_price_cap", "planned_shares_min",
            "planned_shares_max", "planned_ratio_min", "planned_ratio_max",
            "planned_amount_min", "planned_amount_max", "start_date", "progress",
            "repurchased_price_min", "repurchased_price_max", "repurchased_shares",
            "repurchased_amount", "latest_notice_date",
          ],
          units: {
            latest_price: "元", planned_price_cap: "元", planned_shares_min: "股",
            planned_shares_max: "股", planned_ratio_min: "%", planned_ratio_max: "%",
            planned_amount_min: "元", planned_amount_max: "元",
            repurchased_price_min: "元", repurchased_price_max: "元",
            repurchased_shares: "股", repurchased_amount: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "blockTrade") {
      const rows = [
        {
          date: "2026-12-15", code: "sh600519", name: "贵州茅台", change_pct: 0.5,
          close_price: 1525.0, trade_price: 1500.0, premium_discount: -1.639344,
          volume: 10000, amount: 15000000, amount_float_ratio: 0.0012,
          buyer: "机构专用", seller: "某证券营业部",
        },
        {
          date: "2026-12-10", code: "sh600519", name: "贵州茅台", change_pct: -0.3,
          close_price: 1500.0, trade_price: 1505.0, premium_discount: 0.333333,
          volume: 5000, amount: 7525000, amount_float_ratio: 0.0006,
          buyer: "某证券营业部", seller: "机构专用",
        },
      ];
      return {
        source: this.name,
        data: {
          code: normalizeCode(p.code),
          count: rows.length,
          fields: [
            "date", "code", "name", "change_pct", "close_price", "trade_price",
            "premium_discount", "volume", "amount", "amount_float_ratio", "buyer", "seller",
          ],
          units: {
            change_pct: "%", close_price: "元", trade_price: "元", premium_discount: "%",
            volume: "股", amount: "元", amount_float_ratio: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "limitUp") {
      const rows = [
        {
          date: "2026-12-16", code: "sh600376", name: "首开股份", change_pct: 10.069445,
          price: 3.17, amount: 147023164, float_market_cap: 8177221817.14,
          total_market_cap: 8177221836.16, turnover_rate: 1.79796, seal_amount: 112049685,
          first_seal_time: "09:25:01", last_seal_time: "09:25:01", broken_count: 0,
          limit_stat: "3/3", streak: 3, industry: "房地产开发",
        },
        {
          date: "2026-12-16", code: "sz001259", name: "利仁科技", change_pct: 10.008115,
          price: 40.67, amount: 25129617, float_market_cap: 1933634774.33,
          total_market_cap: 2992860074.96, turnover_rate: 1.299625, seal_amount: 45635807,
          first_seal_time: "09:30:00", last_seal_time: "09:30:00", broken_count: 0,
          limit_stat: "2/2", streak: 2, industry: "小家电",
        },
      ];
      return {
        source: this.name,
        data: {
          date: "2026-12-16",
          count: rows.length,
          fields: [
            "date", "code", "name", "change_pct", "price", "amount",
            "float_market_cap", "total_market_cap", "turnover_rate", "seal_amount",
            "first_seal_time", "last_seal_time", "broken_count", "limit_stat",
            "streak", "industry",
          ],
          units: {
            change_pct: "%", price: "元", amount: "元", float_market_cap: "元",
            total_market_cap: "元", turnover_rate: "%", seal_amount: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "brokenBoard") {
      const rows = [
        {
          date: "2026-12-16", code: "sh603400", name: "华之杰", change_pct: 6.686217308,
          price: 36.38, limit_price: 37.51, amount: 280915680,
          float_market_cap: 1318050128.5, total_market_cap: 4723218128.5,
          turnover_rate: 21.1776561737, speed_pct: 0.6084070802,
          first_seal_time: "09:30:04", broken_count: 1, limit_stat: "2/1",
          amplitude: 8.5630502701, industry: "通用设备",
        },
        {
          date: "2026-12-16", code: "sh600719", name: "大连热电", change_pct: 1.4745308161,
          price: 7.57, limit_price: 8.21, amount: 848061216,
          float_market_cap: 3062818972.0, total_market_cap: 3062818972.0,
          turnover_rate: 26.6186408997, speed_pct: -0.3947368264,
          first_seal_time: "09:30:38", broken_count: 1, limit_stat: "4/3",
          amplitude: 13.5388746262, industry: "电力",
        },
      ];
      return {
        source: this.name,
        data: {
          date: "2026-12-16",
          count: rows.length,
          fields: [
            "date", "code", "name", "change_pct", "price", "limit_price", "amount",
            "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
            "first_seal_time", "broken_count", "limit_stat", "amplitude", "industry",
          ],
          units: {
            change_pct: "%", price: "元", limit_price: "元", amount: "元",
            float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
            speed_pct: "%", amplitude: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "restrictedRelease") {
      const rows = [
        {
          date: "2020-09-04", code: "sh600000", shareholder_count: 2,
          release_shares: 1248316498, actual_release_shares: 1248316498,
          unreleased_shares: 0, actual_release_market_value: 12570547134.86,
          total_market_cap_ratio: 4.252899, float_market_cap_ratio: 4.252899,
          pre_release_close: 10.07, share_type: "定向增发机构配售股份",
          change_20d_before: -3.89363723, change_20d_after: -6.91699605,
        },
        {
          date: "2017-03-20", code: "sh600000", shareholder_count: 11,
          release_shares: 1099461365, actual_release_shares: 1099461365,
          unreleased_shares: 0, actual_release_market_value: 17745306431.1,
          total_market_cap_ratio: 5.085795, float_market_cap_ratio: 5.085795,
          pre_release_close: 16.14, share_type: "定向增发机构配售股份",
          change_20d_before: -2.64423077, change_20d_after: -5.55555556,
        },
      ];
      return {
        source: this.name,
        data: {
          code: normalizeCode(p.code),
          count: rows.length,
          fields: [
            "date", "code", "shareholder_count", "release_shares", "actual_release_shares",
            "unreleased_shares", "actual_release_market_value", "total_market_cap_ratio",
            "float_market_cap_ratio", "pre_release_close", "share_type",
            "change_20d_before", "change_20d_after",
          ],
          units: {
            release_shares: "股", actual_release_shares: "股", unreleased_shares: "股",
            actual_release_market_value: "元", total_market_cap_ratio: "%",
            float_market_cap_ratio: "%", pre_release_close: "元",
            change_20d_before: "%", change_20d_after: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "ipoReview") {
      const rows = [
        {
          company_name: "深圳市柳鑫实业股份有限公司", stock_short_name: "柳鑫股份",
          stock_code: "A26161", board: "深交所创业板", review_date: "2026-12-18",
          review_status: "未上会", committee: "王靓,杨莉莉,钟文芳,高丁丁,喻婕",
          lead_underwriter: "中信建投证券", issue_shares: 28477400,
          planned_funding: 568591000.0, announcement_date: "2026-11-13",
          listing_date: null,
        },
        {
          company_name: "江苏点夺技术股份有限公司", stock_short_name: "点夺技术",
          stock_code: "A26199", board: "深交所创业板", review_date: "2026-12-17",
          review_status: "未上会", committee: "王琨,李岚,贾蕊,高丁丁,黄路",
          lead_underwriter: "兴业证券", issue_shares: 23000000,
          planned_funding: 987100000.0, announcement_date: "2026-09-30",
          listing_date: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "company_name", "stock_short_name", "stock_code", "board", "review_date",
            "review_status", "committee", "lead_underwriter", "issue_shares",
            "planned_funding", "announcement_date", "listing_date",
          ],
          units: { issue_shares: "股", planned_funding: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbAgency") {
      const rows = [
        {
          date: "2026-12-15", code: "sh603991", name: "领先股份", close_price: 136.0,
          change_pct: 4.0153, buyer_institution_count: 3, seller_institution_count: 0,
          institution_buy_amount: 379560596.32, institution_sell_amount: 0,
          institution_net_buy: 379560596.32, market_amount: 2329762768,
          net_buy_ratio: 16.2918131208, turnover_rate: 3.6578,
          float_market_cap: 179.99,
          reason: "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
        },
        {
          date: "2026-12-15", code: "sz301661", name: "猎奇智能", close_price: 499.0,
          change_pct: 13.5924, buyer_institution_count: 4, seller_institution_count: 2,
          institution_buy_amount: 264137189.59, institution_sell_amount: 64219026.6,
          institution_net_buy: 199918162.99, market_amount: 2037393373,
          net_buy_ratio: 9.8124478875, turnover_rate: 46.6439,
          float_market_cap: 45.61,
          reason: "日换手率达到30%的前5只证券",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "date", "code", "name", "close_price", "change_pct",
            "buyer_institution_count", "seller_institution_count",
            "institution_buy_amount", "institution_sell_amount",
            "institution_net_buy", "market_amount", "net_buy_ratio",
            "turnover_rate", "float_market_cap", "reason",
          ],
          units: {
            close_price: "元", change_pct: "%", institution_buy_amount: "元",
            institution_sell_amount: "元", institution_net_buy: "元",
            market_amount: "元", net_buy_ratio: "%", turnover_rate: "%",
            float_market_cap: "亿元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbActiveSeats") {
      const rows = [
        {
          date: "2026-12-15",
          seat_name: "高盛(中国)证券有限责任公司上海浦东新区世纪大道证券营业部",
          seat_code: "10000399618", buy_stock_count: 11, sell_stock_count: 9,
          buy_amount: 784342046.02, sell_amount: 231364532.92,
          net_amount: 552977513.1,
          stocks_bought: "华升股份 鑫科材料 华胜天成 好当家 浙江荣泰",
        },
        {
          date: "2026-12-15",
          seat_name: "开源证券股份有限公司西安西大街证券营业部",
          seat_code: "10046745", buy_stock_count: 8, sell_stock_count: 1,
          buy_amount: 494586473.5, sell_amount: 54582860.61,
          net_amount: 440003612.89,
          stocks_bought: "万向钱潮 海马汽车 中旗新材 巨轮智能",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "date", "seat_name", "seat_code", "buy_stock_count", "sell_stock_count",
            "buy_amount", "sell_amount", "net_amount", "stocks_bought",
          ],
          units: { buy_amount: "元", sell_amount: "元", net_amount: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbSeats") {
      const rows = [
        {
          date: "2026-12-15", code: "sh603991", side: "买入", rank: 1, seat_name: "机构专用",
          buy_amount: 206273237.0, buy_ratio: 8.85383, sell_amount: null, sell_ratio: null,
          net_amount: 206273237.0,
          reason: "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
        },
        {
          date: "2026-12-15", code: "sh603991", side: "卖出", rank: 1, seat_name: "沪股通专用",
          buy_amount: null, buy_ratio: null, sell_amount: 160521317.1, sell_ratio: 6.89002843,
          net_amount: -160521317.1,
          reason: "非S证券连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "date", "code", "side", "rank", "seat_name", "buy_amount", "buy_ratio",
            "sell_amount", "sell_ratio", "net_amount", "reason",
          ],
          units: {
            buy_amount: "元", buy_ratio: "%", sell_amount: "元", sell_ratio: "%",
            net_amount: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbSeatRank") {
      const rows = [
        {
          period: "近一月", seat_name: "深股通专用",
          buy_count_1d: 364, avg_return_1d: 0.187466497, win_probability_1d: 48.9010989011,
          buy_count_2d: 350, avg_return_2d: -0.0846969603, win_probability_2d: 43.1428571429,
          buy_count_3d: 334, avg_return_3d: 0.5825979854, win_probability_3d: 46.1077844311,
          buy_count_5d: 305, avg_return_5d: 1.5465641435, win_probability_5d: 48.5245901639,
          buy_count_10d: 205, avg_return_10d: 3.7024245527, win_probability_10d: 47.3170731707,
        },
        {
          period: "近一月", seat_name: "国泰海通",
          buy_count_1d: 355, avg_return_1d: -0.774683964, win_probability_1d: 43.3802816901,
          buy_count_2d: 343, avg_return_2d: -1.0449708908, win_probability_2d: 43.1486880466,
          buy_count_3d: 325, avg_return_3d: -1.6446664678, win_probability_3d: 39.3846153846,
          buy_count_5d: 301, avg_return_5d: -1.7663722789, win_probability_5d: 41.5282392027,
          buy_count_10d: 198, avg_return_10d: -0.1389567821, win_probability_10d: 44.4444444444,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "period", "seat_name", "buy_count_1d", "avg_return_1d", "win_probability_1d",
            "buy_count_2d", "avg_return_2d", "win_probability_2d",
            "buy_count_3d", "avg_return_3d", "win_probability_3d",
            "buy_count_5d", "avg_return_5d", "win_probability_5d",
            "buy_count_10d", "avg_return_10d", "win_probability_10d",
          ],
          units: {
            avg_return_1d: "%", win_probability_1d: "%",
            avg_return_2d: "%", win_probability_2d: "%",
            avg_return_3d: "%", win_probability_3d: "%",
            avg_return_5d: "%", win_probability_5d: "%",
            avg_return_10d: "%", win_probability_10d: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "researchReport") {
      const rows = [
        {
          stock_code: "sh600519", stock_name: "贵州茅台",
          report_title: "利润略超预期，盈利筑底企稳", rating: "买入",
          institution: "中邮证券", report_count_1m: 1,
          forecast_year_1: "2026", forecast_eps_1: 66.87, forecast_pe_1: 21.57,
          forecast_year_2: "2027", forecast_eps_2: 70.66, forecast_pe_2: 20.42,
          forecast_year_3: "2028", forecast_eps_3: 75.16, forecast_pe_3: 19.19,
          industry: "白酒Ⅱ", date: "2026-11-19",
          pdf_url: "https://pdf.dfcfw.com/pdf/H3_AP202611191831864270_1.pdf",
        },
        {
          stock_code: "sh600519", stock_name: "贵州茅台",
          report_title: "三季度业绩增速转正，市场化改革重塑渠道和价格体系", rating: "增持",
          institution: "太平洋", report_count_1m: 1,
          forecast_year_1: "2026", forecast_eps_1: 67.03, forecast_pe_1: 20.92,
          forecast_year_2: "2027", forecast_eps_2: 69.45, forecast_pe_2: 20.19,
          forecast_year_3: "2028", forecast_eps_3: 72.09, forecast_pe_3: 19.45,
          industry: "白酒Ⅱ", date: "2026-11-13",
          pdf_url: "https://pdf.dfcfw.com/pdf/H3_AP202611131831700667_1.pdf",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "stock_code", "stock_name", "report_title", "rating", "institution",
            "report_count_1m", "forecast_year_1", "forecast_eps_1", "forecast_pe_1",
            "forecast_year_2", "forecast_eps_2", "forecast_pe_2",
            "forecast_year_3", "forecast_eps_3", "forecast_pe_3",
            "industry", "date", "pdf_url",
          ],
          units: {
            report_count_1m: "篇", forecast_eps_1: "元", forecast_pe_1: "倍",
            forecast_eps_2: "元", forecast_pe_2: "倍", forecast_eps_3: "元",
            forecast_pe_3: "倍",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "chinaBondYield") {
      const rows = [
        {
          curve_name: "中债国债收益率曲线", date: "2026-12-01",
          yield_3m: 1.19, yield_6m: 1.19, yield_1y: 1.1713, yield_3y: 1.1877,
          yield_5y: 1.3075, yield_7y: 1.3833, yield_10y: 1.5626, yield_30y: 2.0471,
        },
        {
          curve_name: "中债中短期票据收益率曲线(AAA)", date: "2026-12-01",
          yield_3m: 1.45, yield_6m: 1.4598, yield_1y: 1.4698, yield_3y: 1.6683,
          yield_5y: 1.7698, yield_7y: 1.9049, yield_10y: 2.0104, yield_30y: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "curve_name", "date", "yield_3m", "yield_6m", "yield_1y", "yield_3y",
            "yield_5y", "yield_7y", "yield_10y", "yield_30y",
          ],
          units: {
            yield_3m: "%", yield_6m: "%", yield_1y: "%", yield_3y: "%",
            yield_5y: "%", yield_7y: "%", yield_10y: "%", yield_30y: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "chinaUsYield") {
      const rows = [
        {
          date: "2026-12-16",
          cn_yield_2y: 1.13, cn_yield_5y: 1.2394, cn_yield_10y: 1.5018, cn_yield_30y: 1.9643,
          cn_yield_spread_10y2y: 0.3718, cn_gdp_yoy: 5.2,
          us_yield_2y: 3.52, us_yield_5y: 3.68, us_yield_10y: 4.14, us_yield_30y: 4.72,
          us_yield_spread_10y2y: 0.62, us_gdp_yoy: 2.4,
        },
        {
          date: "2026-12-15",
          cn_yield_2y: 1.14, cn_yield_5y: 1.238, cn_yield_10y: 1.501, cn_yield_30y: 1.938,
          cn_yield_spread_10y2y: 0.361, cn_gdp_yoy: 5.2,
          us_yield_2y: 3.55, us_yield_5y: 3.7, us_yield_10y: 4.16, us_yield_30y: 4.74,
          us_yield_spread_10y2y: 0.61, us_gdp_yoy: 2.4,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "date", "cn_yield_2y", "cn_yield_5y", "cn_yield_10y", "cn_yield_30y",
            "cn_yield_spread_10y2y", "cn_gdp_yoy",
            "us_yield_2y", "us_yield_5y", "us_yield_10y", "us_yield_30y",
            "us_yield_spread_10y2y", "us_gdp_yoy",
          ],
          units: {
            cn_yield_2y: "%", cn_yield_5y: "%", cn_yield_10y: "%", cn_yield_30y: "%",
            cn_yield_spread_10y2y: "百分点", cn_gdp_yoy: "%",
            us_yield_2y: "%", us_yield_5y: "%", us_yield_10y: "%", us_yield_30y: "%",
            us_yield_spread_10y2y: "百分点", us_gdp_yoy: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbStockStats") {
      const rows = [
        {
          period: "近一月", code: "sz000530", name: "冰山冷热", close_price: 12.37,
          change_pct: -9.9709, lhb_amount: 15335845639.15, lhb_count: 22,
          institution_buy_amount: 4433720821.96, institution_buy_count: 59,
          institution_sell_amount: 3790678299.56, institution_sell_count: 62,
          institution_net_buy: 643042522.4, return_1m: 19.74830591,
          return_3m: 141.13060429, return_6m: 126.3669754, return_1y: 52.56968305,
        },
        {
          period: "近一月", code: "bj920309", name: "菊乐股份", close_price: 38.29,
          change_pct: -2.3214, lhb_amount: 735877997.7, lhb_count: 18,
          institution_buy_amount: 96223258.38, institution_buy_count: 25,
          institution_sell_amount: 86625258.93, institution_sell_count: 24,
          institution_net_buy: 9597999.45, return_1m: 19.95614035,
          return_3m: 19.95614035, return_6m: 19.95614035, return_1y: 19.95614035,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "period", "code", "name", "close_price", "change_pct", "lhb_amount",
            "lhb_count", "institution_buy_amount", "institution_buy_count",
            "institution_sell_amount", "institution_sell_count", "institution_net_buy",
            "return_1m", "return_3m", "return_6m", "return_1y",
          ],
          units: {
            close_price: "元", change_pct: "%", lhb_amount: "元",
            institution_buy_amount: "元", institution_sell_amount: "元",
            institution_net_buy: "元", return_1m: "%", return_3m: "%",
            return_6m: "%", return_1y: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "lhbTraderStats") {
      const rows = [
        {
          period: "近一月", seat_name: "深股通专用", lhb_amount: 81351441772.3501,
          lhb_count: 465, buy_amount: 43176429078.68, buy_count: 462,
          sell_amount: 38175012693.67, sell_count: 464,
        },
        {
          period: "近一月", seat_name: "沪股通专用", lhb_amount: 69076281250.01,
          lhb_count: 675, buy_amount: 35509190033.28, buy_count: 326,
          sell_amount: 33567091216.73, sell_count: 349,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "period", "seat_name", "lhb_amount", "lhb_count",
            "buy_amount", "buy_count", "sell_amount", "sell_count",
          ],
          units: { lhb_amount: "元", buy_amount: "元", sell_amount: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "announcement") {
      const rows = [
        {
          code: "sz300927", name: "江天化学",
          title: "江天化学:2026年第二次临时股东会决议公告",
          notice_type: "股东大会决议公告", date: "2026-12-15",
          url: "https://data.eastmoney.com/notices/detail/300927/AN202612151832744242.html",
        },
        {
          code: "sz300688", name: "创业黑马",
          title: "创业黑马:创业黑马科技集团股份有限公司发行股份及支付现金购买资产并募集配套资金之实施情况的法律意见书",
          notice_type: "法律意见书", date: "2026-12-15",
          url: "https://data.eastmoney.com/notices/detail/300688/AN202612151832746696.html",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name", "title", "notice_type", "date", "url"],
          units: {},
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "limitDown") {
      const rows = [
        {
          code: "sh605255", name: "天普股份", change_pct: -10.0018548965,
          price: 48.5, amount: 155008678, float_market_cap: 6502880000,
          total_market_cap: 6502880000, dynamic_pe: -306.0982971191,
          turnover_rate: 2.3380072117, seal_amount: 1523433,
          last_seal_time: "15:00:00", seal_amount_board: 292458782,
          consecutive_limit_down: 1, open_count: 4, industry: "汽车零部",
        },
        {
          code: "sh600396", name: "华电辽能", change_pct: -10.0397615433,
          price: 9.05, amount: 1957497744, float_market_cap: 13327996693.85,
          total_market_cap: 13327996684.8, dynamic_pe: -101.5558853149,
          turnover_rate: 14.3481807709, seal_amount: 1643480,
          last_seal_time: "15:00:00", seal_amount_board: 3121328809,
          consecutive_limit_down: 1, open_count: 22, industry: "电力",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_pct", "price", "amount", "float_market_cap",
            "total_market_cap", "dynamic_pe", "turnover_rate", "seal_amount",
            "last_seal_time", "seal_amount_board", "consecutive_limit_down",
            "open_count", "industry",
          ],
          units: {
            change_pct: "%", price: "元", amount: "元",
            float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
            seal_amount: "元", seal_amount_board: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "strongPool") {
      const rows = [
        {
          code: "sz300508", name: "维宏股份", change_pct: 20.0, price: 54.96,
          limit_price: 54.96, amount: 1069820784, float_market_cap: 4550017103.28,
          total_market_cap: 6029770970.4, turnover_rate: 24.5884399414,
          speed_pct: 0.0, is_new_high: "是", volume_ratio: 10.5328388214,
          limit_up_stats: "1/1", reason: "60日新高", industry: "计算机设",
        },
        {
          code: "sz300608", name: "思特奇", change_pct: 19.977678299, price: 10.75,
          limit_price: 10.75, amount: 474574144, float_market_cap: 3271935123.5,
          total_market_cap: 3741313040.0, turnover_rate: 15.2167377472,
          speed_pct: 0.0, is_new_high: "是", volume_ratio: 5.2624526024,
          limit_up_stats: "1/1", reason: "60日新高", industry: "软件开发",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_pct", "price", "limit_price", "amount",
            "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
            "is_new_high", "volume_ratio", "limit_up_stats", "reason", "industry",
          ],
          units: {
            change_pct: "%", price: "元", limit_price: "元", amount: "元",
            float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
            speed_pct: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "previousLimitUp") {
      const rows = [
        {
          code: "sz000559", name: "万向钱潮", change_pct: -1.2406947613, price: 11.94,
          limit_price: 13.3, amount: 2590199136, float_market_cap: 39725324024.16,
          total_market_cap: 39748511217.6, turnover_rate: 6.4117999077,
          speed_pct: 0.0, amplitude: 5.7899093628, previous_seal_time: "10:25:54",
          previous_streak: 1, limit_up_stats: "2/1", industry: "汽车零部",
        },
        {
          code: "sz000572", name: "海马汽车", change_pct: -5.5718474388, price: 3.22,
          limit_price: 3.75, amount: 712804928, float_market_cap: 5288054875.74,
          total_market_cap: 5295729311.04, turnover_rate: 13.7060165405,
          speed_pct: 0.0, amplitude: 6.7448682785, previous_seal_time: "09:51:12",
          previous_streak: 2, limit_up_stats: "3/2", industry: "乘用车",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_pct", "price", "limit_price", "amount",
            "float_market_cap", "total_market_cap", "turnover_rate", "speed_pct",
            "amplitude", "previous_seal_time", "previous_streak",
            "limit_up_stats", "industry",
          ],
          units: {
            change_pct: "%", price: "元", limit_price: "元", amount: "元",
            float_market_cap: "元", total_market_cap: "元", turnover_rate: "%",
            speed_pct: "%", amplitude: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "companyProfile") {
      const rows = [
        {
          code: "sh600519",
          company_name: "贵州茅台酒股份有限公司",
          english_name: "Kweichow Moutai Co., Ltd.",
          former_names: "",
          short_name: "贵州茅台",
          b_share_code: "", b_share_name: "", h_share_code: "", h_share_name: "",
          indices: "ESG 300,分析师指数,国证A50,国证Ａ指,国证红利,国证治理,巨潮100,巨潮大盘,央视50",
          market: "上交所", industry: "酒、饮料和精制茶制造业",
          legal_representative: "陈华", registered_capital_wan: 125008.1601,
          founded_date: "1999-11-20", listed_date: "2001-08-27",
          website: "www.moutaichina.com", email: "mtdm@moutaichina.com",
          phone: "0851-22386002", fax: "0851-22386193",
          registered_address: "贵州省仁怀市茅台镇",
          office_address: "贵州省仁怀市茅台镇", postal_code: "564501",
          main_business: "贵州茅台酒系列产品的产品研制、酿造生产、包装和销售。",
          business_scope: "茅台酒系列产品的生产与销售；饮料、食品、包装材料的生产、销售。",
          company_intro: "公司于1999年11月20日由中国贵州茅台酒厂（集团）有限责任公司等发起设立。",
          listing_status: "listed", delisted_date: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "company_name", "english_name", "former_names", "short_name",
            "b_share_code", "b_share_name", "h_share_code", "h_share_name", "indices",
            "market", "industry", "legal_representative", "registered_capital_wan",
            "founded_date", "listed_date", "website", "email", "phone", "fax",
            "registered_address", "office_address", "postal_code", "main_business",
            "business_scope", "company_intro", "listing_status", "delisted_date",
          ],
          units: { registered_capital_wan: "万元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "businessComposition") {
      const rows = [
        {
          code: "sh600519", report_date: "2026-09-30", category_type: "按产品分类",
          composition: "茅台酒", revenue: 112925452300, revenue_ratio: 0.862219,
          cost: null, cost_ratio: null, profit: null, profit_ratio: null, gross_margin: null,
        },
        {
          code: "sh600519", report_date: "2026-09-30", category_type: "按产品分类",
          composition: "系列酒", revenue: 17968542700, revenue_ratio: 0.137195,
          cost: null, cost_ratio: null, profit: null, profit_ratio: null, gross_margin: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "report_date", "category_type", "composition", "revenue",
            "revenue_ratio", "cost", "cost_ratio", "profit", "profit_ratio",
            "gross_margin",
          ],
          units: {
            revenue: "元", cost: "元", profit: "元",
            revenue_ratio: "比例", cost_ratio: "比例", profit_ratio: "比例",
            gross_margin: "比例",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "etfSpot") {
      const rows = [
        {
          code: "sz159998", name: "计算机ETF天弘", price: 0.818, change: 0.001,
          change_pct: 0.122, bid: 0.817, ask: 0.818, prev_close: 0.817,
          open: 0.812, high: 0.825, low: 0.808, volume: 81914300,
          amount: 66814729,
        },
        {
          code: "sz159997", name: "电子ETF天弘", price: 1.565, change: 0.011,
          change_pct: 0.708, bid: 1.565, ask: 1.566, prev_close: 1.554,
          open: 1.537, high: 1.592, low: 1.533, volume: 22390200,
          amount: 34831825,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "price", "change", "change_pct", "bid", "ask",
            "prev_close", "open", "high", "low", "volume", "amount",
          ],
          units: {
            price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
            prev_close: "元", open: "元", high: "元", low: "元",
            volume: "份", amount: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "convertibleBond") {
      const rows = [
        {
          code: "sh110084", name: "燃23转债", price: 118.996, change: 2.333,
          change_pct: 2.0, bid: 118.99, ask: 119.0, prev_close: 116.663,
          open: 117.0, high: 119.5, low: 116.5, volume: 3663120,
          amount: 439132770, ticktime: "15:00:00",
        },
        {
          code: "sh110081", name: "闻泰转债", price: 75.458, change: -1.542,
          change_pct: -2.0, bid: 75.45, ask: 75.46, prev_close: 77.0,
          open: 77.0, high: 77.5, low: 75.0, volume: 1647280,
          amount: 125578405, ticktime: "15:00:02",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "price", "change", "change_pct", "bid", "ask",
            "prev_close", "open", "high", "low", "volume", "amount", "ticktime",
          ],
          units: {
            price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
            prev_close: "元", open: "元", high: "元", low: "元",
            volume: "张", amount: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "convertibleBondTerms") {
      const rows = [
        {
          code: "sh113712", name: "圣晖转债", subscription_date: "2026-11-23",
          subscription_code: "754163", subscription_limit: 100,
          stock_code: "sh603163", stock_name: "圣晖集成", stock_price: 59.86,
          conversion_price: 66.46, conversion_value: 90.0692, bond_price: 158.319,
          conversion_premium_rate: 75.77, record_date: "2026-11-20",
          allotment_per_share: 5.5, issue_size: 5.5, lottery_date: "2026-11-25",
          lottery_rate: 0.00086775, listing_date: "2026-12-14",
          credit_rating: "AA-",
        },
        {
          code: "sz123291", name: "佐力转债", subscription_date: "2026-10-29",
          subscription_code: "370181", subscription_limit: 100,
          stock_code: "sz300181", stock_name: "佐力药业", stock_price: 12.93,
          conversion_price: 13.13, conversion_value: 98.4768, bond_price: 131.25,
          conversion_premium_rate: 33.28, record_date: "2026-10-28",
          allotment_per_share: 1.9704, issue_size: 13.709297,
          lottery_date: "2026-11-02", lottery_rate: 0.0038604778,
          listing_date: "2026-11-13", credit_rating: "AA",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "subscription_date", "subscription_code",
            "subscription_limit", "stock_code", "stock_name", "stock_price",
            "conversion_price", "conversion_value", "bond_price",
            "conversion_premium_rate", "record_date", "allotment_per_share",
            "issue_size", "lottery_date", "lottery_rate", "listing_date",
            "credit_rating",
          ],
          units: {
            subscription_limit: "万元", stock_price: "元", conversion_price: "元",
            conversion_value: "元", bond_price: "元", conversion_premium_rate: "%",
            allotment_per_share: "元", issue_size: "亿元", lottery_rate: "比例",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "shareCapital") {
      const rows = [
        {
          code: "sh600519", name: "贵州茅台", change_date: "2026-05-28",
          announcement_date: "2026-05-28", change_reason: "股份回购",
          total_shares: 125008.1601, tradable_shares: 125008.1601,
          restricted_shares: null, rmb_ordinary_shares: 125008.1601,
          state_shares: null, state_legal_person_shares: null,
          domestic_legal_person_shares: null, overseas_legal_person_shares: null,
          natural_person_shares: null, employee_shares: null,
          senior_management_shares: null, preferred_shares: null,
          h_shares: null, b_shares: null, other_untradable_shares: null,
          controlling_shareholder: null,
        },
        {
          code: "sh600519", name: "贵州茅台", change_date: "2026-06-30",
          announcement_date: "2026-08-15", change_reason: "定期报告",
          total_shares: 125008.1601, tradable_shares: 125008.1601,
          restricted_shares: null, rmb_ordinary_shares: 125008.1601,
          state_shares: null, state_legal_person_shares: null,
          domestic_legal_person_shares: null, overseas_legal_person_shares: null,
          natural_person_shares: null, employee_shares: null,
          senior_management_shares: null, preferred_shares: null,
          h_shares: null, b_shares: null, other_untradable_shares: null,
          controlling_shareholder: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_date", "announcement_date", "change_reason",
            "total_shares", "tradable_shares", "restricted_shares",
            "rmb_ordinary_shares", "state_shares", "state_legal_person_shares",
            "domestic_legal_person_shares", "overseas_legal_person_shares",
            "natural_person_shares", "employee_shares", "senior_management_shares",
            "preferred_shares", "h_shares", "b_shares", "other_untradable_shares",
            "controlling_shareholder",
          ],
          units: {
            total_shares: "万股", tradable_shares: "万股", restricted_shares: "万股",
            rmb_ordinary_shares: "万股", state_shares: "万股",
            state_legal_person_shares: "万股", domestic_legal_person_shares: "万股",
            overseas_legal_person_shares: "万股", natural_person_shares: "万股",
            employee_shares: "万股", senior_management_shares: "万股",
            preferred_shares: "万股", h_shares: "万股", b_shares: "万股",
            other_untradable_shares: "万股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "valuation") {
      const rows = [
        { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-16", value: 23.04, unit: "倍" },
        { code: "sh600519", indicator: "市盈率(TTM)", date: "2026-12-15", value: 23.18, unit: "倍" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "indicator", "date", "value", "unit"],
          units: {},
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "controllerHoldings") {
      const rows = [
        {
          code: "bj920316", name: "鑫巨宏", change_date: "2026-12-14",
          controller_name: "孙亮亮", controlled_shares: 4198,
          controlled_ratio: 66.46,
          direct_controller_name: "无锡鑫巨宏创业投资有限公司",
          control_type: "单独控制",
        },
        {
          code: "sz300992", name: "泰福泵业", change_date: "2026-12-04",
          controller_name: "孙凯", controlled_shares: 2299,
          controlled_ratio: 24.12,
          direct_controller_name: "上海新诤信知识产权服务股份有限公司",
          control_type: "单独控制",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_date", "controller_name",
            "controlled_shares", "controlled_ratio", "direct_controller_name",
            "control_type",
          ],
          units: { controlled_shares: "万股", controlled_ratio: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "financeKeyIndicator") {
      const rows = [{ report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "index_per_operating_cash_flow_net", value: 67.2428, single: 10.6939, yoy: 1.20453741, mom: -0.69498289, single_yoy: -0.46686442 }];
      return { source: this.name, data: { code: String(p.code || "sh600519"), indicator: p.indicator || "按报告期", count: rows.length, fields: ["report_date","report_name","report_period","quarter_name","metric_name","value","single","yoy","mom","single_yoy"], units: {}, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER + "；同花顺财务关键指标样例，仅作学术研究数据整理" } };
    }
    if (capability === "etfThsSpot") {
      const rows = [{ seq: 638, fund_code: "510300", fund_name: "华泰柏瑞沪深300ETF", current_unit_nav: 4.0694, current_cumulative_nav: 1.836, prev_unit_nav: 4.0685, prev_cumulative_nav: 1.8356, growth_value: 0.0004, growth_rate: 0.02, redemption_status: "开放", purchase_status: "开放", latest_trade_date: "2026-12-18", latest_unit_nav: 4.0694, latest_cumulative_nav: 1.836, fund_type: "股票型", query_date: "2026-12-18" }];
      return { source: this.name, data: { count: rows.length, fields: ["seq","fund_code","fund_name","current_unit_nav","current_cumulative_nav","prev_unit_nav","prev_cumulative_nav","growth_value","growth_rate","redemption_status","purchase_status","latest_trade_date","latest_unit_nav","latest_cumulative_nav","fund_type","query_date"], units: {}, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER + "；同花顺 ETF 净值快照样例，仅作学术研究数据整理" } };
    }
    if (capability === "financeIndicator") {
      const rows = [{ report_date: "2026-06-30", diluted_eps: 30.2, weighted_eps: 30.1, adjusted_eps: 30.1, deducted_eps: 30.0, bvps_before_adjustment: 180.0, bvps_after_adjustment: 178.0, operating_cashflow_per_share: 25.0, capital_reserve_per_share: 1.09, undistributed_profit_per_share: 166.88, gross_margin: 91.2, net_margin: 50.1, weighted_roe: 16.75, roe: 16.9, dividend_payout_ratio: 49.64, main_profit_proportion: 99.95, total_asset_turnover: 0.31, inventory_turnover: 0.08, receivables_turnover: 713.0, current_ratio: 3.5, quick_ratio: 3.0, debt_to_assets: 20.0, total_assets: 320000000000 }];
      return { source: this.name, data: { code: String(p.code || "sh600519"), start_year: String(p.start_year || "2024"), count: rows.length, fields: ["report_date","diluted_eps","weighted_eps","adjusted_eps","deducted_eps","bvps_before_adjustment","bvps_after_adjustment","operating_cashflow_per_share","capital_reserve_per_share","undistributed_profit_per_share","gross_margin","net_margin","weighted_roe","roe","dividend_payout_ratio","main_profit_proportion","total_asset_turnover","inventory_turnover","receivables_turnover","current_ratio","quick_ratio","debt_to_assets","total_assets"], units: {}, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER + "；财务分析指标样例，仅作学术研究数据整理" } };
    }
    if (capability === "etfPcf") {
      const rows = [{ fund_code: "510300", trade_date: "2026-12-18", creation_unit: 900000, nav_per_unit: 3661622, cash_difference: 36131, estimated_cash_difference: 37377, component_market_value: 3625491, security_code: "000001", security_name: "平安银行", market_code: "102", quantity: 1500, cash_substitute_flag: "1", purchase_premium_rate: 0.1, redemption_discount_rate: 0.1, purchase_substitute_amount: 17670, redemption_substitute_amount: 17670, creation_redemption_cash: false }];
      return {
        source: this.name,
        data: { code: String(p.code || "sh510300"), count: rows.length, fields: ["fund_code", "trade_date", "creation_unit", "nav_per_unit", "cash_difference", "estimated_cash_difference", "component_market_value", "security_code", "security_name", "market_code", "quantity", "cash_substitute_flag", "purchase_premium_rate", "redemption_discount_rate", "purchase_substitute_amount", "redemption_substitute_amount", "creation_redemption_cash"], units: { creation_unit: "份", nav_per_unit: "元", cash_difference: "元", estimated_cash_difference: "元", component_market_value: "元", quantity: "股", purchase_substitute_amount: "元", redemption_substitute_amount: "元" }, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER + "；ETF PCF 样例，仅作学术研究数据整理" },
      };
    }
    if (capability === "financeSheet") {
      const rows = [{ report_date: "2026-09-30", statement: p.statement || "profit", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "operating_profit", value: 61411291686.27, single: 27579242794.34, yoy: -0.00431507, mom: 0.15417649, single_yoy: 0.03582284 }];
      return {
        source: this.name,
        data: { code: String(p.code || "sh600519"), statement: p.statement || "profit", indicator: p.indicator || "按报告期", count: rows.length, fields: ["report_date", "statement", "report_name", "report_period", "quarter_name", "metric_name", "value", "single", "yoy", "mom", "single_yoy"], units: {}, rows },
        meta: { data_status: "sample", disclaimer: DISCLAIMER + "；同花顺利润表样例，单位随 metric 不同，未统一" },
      };
    }
    if (capability === "industryPe") {
      const rows = [{
        change_date: "2026-12-18", industry_classification: "中国上市公司协会上市公司行业分类标准", industry_level: 1,
        industry_code: "A", industry_name: "农、林、牧、渔业", company_count: 43, included_company_count: 29,
        total_market_cap_static: 5077.683, net_profit_static: 248.1094,
        static_pe_weighted: 20.47, static_pe_median: 51.36, static_pe_arithmetic: 101.42,
      }];
      return {
        source: this.name,
        data: {
          symbol: "证监会行业分类", date: "20261218", count: rows.length,
          fields: ["change_date", "industry_classification", "industry_level", "industry_code", "industry_name", "company_count", "included_company_count", "total_market_cap_static", "net_profit_static", "static_pe_weighted", "static_pe_median", "static_pe_arithmetic"],
          units: { company_count: "家", included_company_count: "家", total_market_cap_static: "亿元", net_profit_static: "亿元", static_pe_weighted: "倍", static_pe_median: "倍", static_pe_arithmetic: "倍" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER + "；行业市盈率为巨潮资讯静态 PE 样例，仅作 sector-valuation 部分替代参考" },
      };
    }
    if (capability === "aShareSpot") {
      const rows = [
        {
          code: "sh600519", name: "贵州茅台", price: 1500.0, change: 10.0,
          change_pct: 0.67, bid: 1499.99, ask: 1500.0, prev_close: 1490.0,
          open: 1495.0, high: 1505.0, low: 1490.0,
          volume: 2500000, amount: 3750000000, ticktime: "15:00:00", amplitude: 1.006711, avg_price: 1500, currency: "CNY",
          bid2: null, bid3: null, bid4: null, bid5: null, ask2: null, ask3: null, ask4: null, ask5: null,
          bid1_volume: null, bid2_volume: null, bid3_volume: null, bid4_volume: null, bid5_volume: null,
          ask1_volume: null, ask2_volume: null, ask3_volume: null, ask4_volume: null, ask5_volume: null,
          pe_dynamic: null, float_market_cap: null, limit_up: null, limit_down: null, volume_ratio: null, bid_ask_diff: null,
        turnover_rate: null, pe_ttm: null, total_market_cap: null, main_net: null, main_pct: null, super_large_net: null, flow_source: null,
        },
        {
          code: "sz000001", name: "平安银行", price: 12.0, change: 0.1,
          change_pct: 0.84, bid: 11.99, ask: 12.0, prev_close: 11.9,
          open: 11.95, high: 12.1, low: 11.9,
          volume: 50000000, amount: 600000000, ticktime: "15:00:00", amplitude: 1.680672, avg_price: 12, currency: "CNY",
          bid2: null, bid3: null, bid4: null, bid5: null, ask2: null, ask3: null, ask4: null, ask5: null,
          bid1_volume: null, bid2_volume: null, bid3_volume: null, bid4_volume: null, bid5_volume: null,
          ask1_volume: null, ask2_volume: null, ask3_volume: null, ask4_volume: null, ask5_volume: null,
          pe_dynamic: null, float_market_cap: null, limit_up: null, limit_down: null, volume_ratio: null, bid_ask_diff: null,
        turnover_rate: null, pe_ttm: null, total_market_cap: null, main_net: null, main_pct: null, super_large_net: null, flow_source: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "price", "change", "change_pct", "bid", "ask",
            "prev_close", "open", "high", "low", "volume", "amount", "ticktime",
            "amplitude", "avg_price", "currency",
            "bid2", "bid3", "bid4", "bid5", "ask2", "ask3", "ask4", "ask5",
            "bid1_volume", "bid2_volume", "bid3_volume", "bid4_volume", "bid5_volume",
            "ask1_volume", "ask2_volume", "ask3_volume", "ask4_volume", "ask5_volume",
            "pe_dynamic", "float_market_cap", "limit_up", "limit_down", "volume_ratio", "bid_ask_diff", "turnover_rate", "pe_ttm", "total_market_cap", "main_net", "main_pct", "super_large_net", "flow_source",
          ],
          units: {
            price: "元", change: "元", change_pct: "%", bid: "元", ask: "元",
            prev_close: "元", open: "元", high: "元", low: "元",
            volume: "股", amount: "元",
            amplitude: "%", avg_price: "元/股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "conceptSummary") {
      const rows = [
        {
          date: "2026-10-09", concept_name: "2026三季报预增",
          driver_event: "概念新服|新建“2026三季报预增”概念指数",
          leader_stock: null, constituent_count: 104,
        },
        {
          date: "2026-07-31", concept_name: "MLCC概念",
          driver_event: "概念细分|MLCC概念新增MLCC制造、MLCC生产设备、MLCC配套材料、MLCC陶瓷粉体细分方向",
          leader_stock: null, constituent_count: 39,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["date", "concept_name", "driver_event", "leader_stock", "constituent_count"],
          units: { constituent_count: "只" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "boardIndex") {
      const rows = [
        {
          board_type: "industry", symbol: "半导体", date: "2026-12-16",
          open: 15000.0, high: 15200.0, low: 14900.0, close: 15100.0,
          volume: 2896959700, amount: 214635900000,
        },
        {
          board_type: "industry", symbol: "半导体", date: "2026-12-15",
          open: 14900.0, high: 15100.0, low: 14800.0, close: 15000.0,
          volume: 2500000000, amount: 200000000000,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["board_type", "symbol", "date", "open", "high", "low", "close", "volume", "amount"],
          units: { volume: "股", amount: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "earningsForecast") {
      const rows = [
        {
          report_date: "2026-09-30", code: "sh688827", name: "钶锐锶",
          indicator: "归属于上市公司股东的净利润",
          forecast_change: "预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。",
          forecast_value: 73000000, forecast_change_pct: 47.77,
          forecast_reason: null, forecast_type: "预增",
          prior_year_value: 49401300, announcement_date: "2026-11-04",
        },
        {
          report_date: "2026-09-30", code: "sh688827", name: "钶锐锶",
          indicator: "营业收入",
          forecast_change: "预计2026年1-9月营业收入:35,000万元至37,000万元,同比上年增长:28.52%至35.86%。",
          forecast_value: 360000000, forecast_change_pct: 32.19,
          forecast_reason: null, forecast_type: "略增",
          prior_year_value: 272331900, announcement_date: "2026-11-04",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "code", "name", "indicator", "forecast_change",
            "forecast_value", "forecast_change_pct", "forecast_reason",
            "forecast_type", "prior_year_value", "announcement_date",
          ],
          units: {
            forecast_value: "元", forecast_change_pct: "%", prior_year_value: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "disclosureSchedule") {
      const rows = [
        {
          report_date: "2026-09-30", market: "沪深A股", code: "sz002107",
          name: "沃华医药", first_appointment: "2026-10-10",
          first_change: null, second_change: null, third_change: null,
          actual_disclosure: "2026-10-10",
        },
        {
          report_date: "2026-09-30", market: "沪深A股", code: "sz000856",
          name: "冀东装备", first_appointment: "2026-10-13",
          first_change: null, second_change: null, third_change: null,
          actual_disclosure: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "market", "code", "name", "first_appointment",
            "first_change", "second_change", "third_change", "actual_disclosure",
          ],
          units: {},
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "earningsExpress") {
      const rows = [
        {
          report_date: "2026-09-30", code: "sh688235", name: "百济神州",
          eps: 4.16, revenue: 34993317000, revenue_last_year: 27595233000,
          revenue_yoy: 26.8092826033, revenue_qoq: 9.4068436877,
          net_profit: 6055116000, net_profit_last_year: 1138596000,
          net_profit_yoy: 431.8054867574, net_profit_qoq: 67.4587791397,
          bvps: 26.62, roe: 17.27, industry: "化学制药",
          announcement_date: "2026-11-06",
        },
        {
          report_date: "2026-09-30", code: "sh603092", name: "德力佳",
          eps: 1.5778, revenue: 4040045382.01, revenue_last_year: 4059481359.98,
          revenue_yoy: -0.4787798304, revenue_qoq: -2.2919353364,
          net_profit: 631114132.36, net_profit_last_year: 629852127.86,
          net_profit_yoy: 0.2003652039, net_profit_qoq: 10.1020677376,
          bvps: 14.8, roe: 11.28, industry: "风电设备",
          announcement_date: "2026-10-21",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "code", "name", "eps", "revenue",
            "revenue_last_year", "revenue_yoy", "revenue_qoq",
            "net_profit", "net_profit_last_year", "net_profit_yoy",
            "net_profit_qoq", "bvps", "roe", "industry", "announcement_date",
          ],
          units: {
            eps: "元/股", revenue: "元", revenue_last_year: "元",
            revenue_yoy: "%", revenue_qoq: "%", net_profit: "元",
            net_profit_last_year: "元", net_profit_yoy: "%",
            net_profit_qoq: "%", bvps: "元/股", roe: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "earningsReport") {
      const rows = [
        {
          report_date: "2026-09-30", code: "bj875158", name: "应能股份",
          eps: 1.2, total_revenue: 200955405.75, revenue_yoy: 40.7903212882,
          revenue_qoq: null, net_profit: 51382616.89, net_profit_yoy: 38.7776371984,
          net_profit_qoq: null, bvps: 5.3538084115, roe: 23.9,
          operating_cash_flow_per_share: 0.8400695639, gross_margin: 42.0414342151,
          industry: null, announcement_date: "2026-12-16",
        },
        {
          report_date: "2026-09-30", code: "bj874969", name: "嘉拓智能",
          eps: 0.27, total_revenue: 3794018311.69, revenue_yoy: 31.1176290404,
          revenue_qoq: -20.4695, net_profit: 96768685.16, net_profit_yoy: -8.6429191468,
          net_profit_qoq: -44.7771, bvps: 6.2402867436, roe: 4.5,
          operating_cash_flow_per_share: 5.8468716609, gross_margin: 16.6932310271,
          industry: null, announcement_date: "2026-12-16",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "code", "name", "eps", "total_revenue",
            "revenue_yoy", "revenue_qoq", "net_profit", "net_profit_yoy",
            "net_profit_qoq", "bvps", "roe", "operating_cash_flow_per_share",
            "gross_margin", "industry", "announcement_date",
          ],
          units: {
            eps: "元/股", total_revenue: "元", revenue_yoy: "%", revenue_qoq: "%",
            net_profit: "元", net_profit_yoy: "%", net_profit_qoq: "%",
            bvps: "元/股", roe: "%", operating_cash_flow_per_share: "元/股",
            gross_margin: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "equityPledge") {
      const rows = [
        {
          trade_date: "2026-12-15", pledge_ratio_pct: 2.45,
          pledge_company_count: 1800, pledge_count: 9000,
          pledge_shares: 17506029.46, pledge_market_value: 162995584.5491,
          hs300_index: 2168.358, hs300_change_pct: -0.4871,
        },
        {
          trade_date: "2026-12-08", pledge_ratio_pct: 2.44,
          pledge_company_count: 1795, pledge_count: 8980,
          pledge_shares: 17400000.0, pledge_market_value: 161000000.0,
          hs300_index: 2175.0, hs300_change_pct: 0.35,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "pledge_ratio_pct", "pledge_company_count",
            "pledge_count", "pledge_shares", "pledge_market_value",
            "hs300_index", "hs300_change_pct",
          ],
          units: {
            pledge_ratio_pct: "%", pledge_company_count: "家", pledge_count: "笔",
            pledge_shares: "万股", pledge_market_value: "万元", hs300_change_pct: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "equityPledgeDetail") {
      const rows = [
        {
          code: "sz002008", name: "大族激光", shareholder: "大族控股集团有限公司",
          pledge_shares: 8340000, pledge_holdings_ratio: 5.71,
          pledge_total_ratio: 0.81,
          pledge_institution: "中国民生银行股份有限公司深圳分行",
          latest_price: 51.43, pledge_close_price: 51.43,
          estimated_liquidation_price: 36.001, pledge_start_date: "2026-12-16",
          pledge_end_date: null, status: "未解押", announcement_date: "2026-12-17",
        },
        {
          code: "sz002008", name: "大族激光", shareholder: "大族控股集团有限公司",
          pledge_shares: 4500000, pledge_holdings_ratio: 3.08,
          pledge_total_ratio: 0.44,
          pledge_institution: "中国民生银行股份有限公司深圳分行",
          latest_price: 51.43, pledge_close_price: 37.408166598,
          estimated_liquidation_price: 26.1857166186,
          pledge_start_date: "2025-08-29", pledge_end_date: "2026-12-15",
          status: "已解押", announcement_date: "2026-12-17",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "shareholder", "pledge_shares",
            "pledge_holdings_ratio", "pledge_total_ratio", "pledge_institution",
            "latest_price", "pledge_close_price", "estimated_liquidation_price",
            "pledge_start_date", "pledge_end_date", "status", "announcement_date",
          ],
          units: {
            pledge_shares: "股", pledge_holdings_ratio: "%", pledge_total_ratio: "%",
            latest_price: "元", pledge_close_price: "元",
            estimated_liquidation_price: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "managementHoldings") {
      const rows = [
        {
          code: "sh600000", name: "浦发银行", person: "康杰",
          position: "高级管理人员", share_type: "A股", currency: "人民币",
          shares_before: 52000, change_shares: 22500, average_price: 9.92,
          shares_after: 74500, reason: "二级市场买卖",
          change_date: "2026-11-03", filing_date: "2026-11-04",
        },
        {
          code: "sh600000", name: "浦发银行", person: "崔炳文",
          position: "高级管理人员", share_type: "A股", currency: "人民币",
          shares_before: 206700, change_shares: 72900, average_price: 10.01,
          shares_after: 279600, reason: "二级市场买卖",
          change_date: "2026-11-03", filing_date: "2026-11-04",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "person", "position", "share_type", "currency",
            "shares_before", "change_shares", "average_price", "shares_after",
            "reason", "change_date", "filing_date",
          ],
          units: {
            shares_before: "股", change_shares: "股", average_price: "元",
            shares_after: "股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "managementHoldingsBse") {
      const rows = [
        {
          code: "bj430489", name: "佳先股份", person: "李兑", position: "董事",
          change_date: "2023-07-28", change_shares: 7.151,
          shares_before: 0, shares_after: 7.151, average_price: 4.66,
          reason: "竞价交易",
        },
        {
          code: "bj430489", name: "佳先股份", person: "李平",
          position: "高级管理人员", change_date: "2023-07-14",
          change_shares: 2.0, shares_before: 23.0565, shares_after: 25.0565,
          average_price: 4.64, reason: "竞价交易",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "person", "position", "change_date",
            "change_shares", "shares_before", "shares_after",
            "average_price", "reason",
          ],
          units: {
            change_shares: "万股", shares_before: "万股", shares_after: "万股",
            average_price: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "managementHoldingsThs") {
      const rows = [
        {
          code: "sz002008", name: "大族激光", change_date: "2009-03-17",
          person: "高云峰", relationship: "董事、高管", change_direction: "减持",
          change_shares: 496, average_price: 7.38, remaining_shares: 10600,
          change_channel: "竞价交易",
        },
        {
          code: "sz002008", name: "大族激光", change_date: "2009-03-18",
          person: "陈海清", relationship: "高管", change_direction: "增持",
          change_shares: 8.27, average_price: 7.87, remaining_shares: 8.27,
          change_channel: "竞价交易",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "change_date", "person", "relationship",
            "change_direction", "change_shares", "average_price",
            "remaining_shares", "change_channel",
          ],
          units: {
            change_shares: "万股", average_price: "元", remaining_shares: "万股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "institutionalResearch") {
      const rows = [
        {
          code: "sz001211", name: "双枪科技", latest_price: 27.7,
          change_pct: 0.87, institution_count: 8,
          reception_mode: "特定对象调研,路演活动,现场参观",
          reception_personnel: "董事会秘书、财务总监 朱卫清,证券事务代表 张驰",
          reception_place: "双枪科技股份有限公司会议室;路演现场",
          reception_date: "2026-12-15", announcement_date: "2026-12-17",
        },
        {
          code: "sz001257", name: "盛龙股份", latest_price: 16.81,
          change_pct: -1.0, institution_count: 7,
          reception_mode: "券商策略会,参加策略会",
          reception_personnel: "党委副书记、总经理 严俊,董事会秘书、财务总监 黄利娟",
          reception_place: "中金公司券商策略会(西安)",
          reception_date: "2026-12-16", announcement_date: "2026-12-17",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "latest_price", "change_pct", "institution_count",
            "reception_mode", "reception_personnel", "reception_place",
            "reception_date", "announcement_date",
          ],
          units: { latest_price: "元", change_pct: "%", institution_count: "家" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "institutionalResearchDetail") {
      const rows = [
        {
          code: "sz000776", name: "广发证券", latest_price: 19.1,
          change_pct: -0.52, institution: "国泰海通2027年度策略会邀请的投资者",
          institution_type: null, researcher: null,
          reception_mode: "其他,现场会议",
          reception_personnel: "公司董事会秘书 尹中兴,董事会办公室 王强,董事会办公室 李经天",
          reception_place: "上海嘉里大酒店",
          research_date: "2026-12-16", announcement_date: "2026-12-17",
        },
        {
          code: "sz000813", name: "德展健康", latest_price: 2.24,
          change_pct: -2.18, institution: "中泰证券", institution_type: "证券公司",
          researcher: "谢利娟", reception_mode: "特定对象调研,现场交流",
          reception_personnel: "副总经理、董事会秘书 高涛,证券事务代表 吴金童,投资者关系专员 赵文佳",
          reception_place: "北京市朝阳区亮马桥路39号第一上海中心C座7层公司会议室",
          research_date: "2026-12-16", announcement_date: "2026-12-17",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "latest_price", "change_pct", "institution",
            "institution_type", "researcher", "reception_mode",
            "reception_personnel", "reception_place", "research_date",
            "announcement_date",
          ],
          units: { latest_price: "元", change_pct: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "institutionalResearchObjects") {
      const rows = [
        {
          code: "sz000088", name: "盐田港", reception_object: "财信证券、天辰元信、殷实基金",
          institution_count: 3, institution_types: "证券公司、投资公司",
          reception_mode: "线下交流会", reception_place: "海港大厦18楼会议室",
          research_date: "2026-12-23", announcement_date: "2026-12-24",
        },
        {
          code: "sz000813", name: "德展健康", reception_object: "中泰证券",
          institution_count: 1, institution_types: "证券公司",
          reception_mode: "特定对象调研,现场交流", reception_place: "北京市朝阳区亮马桥路39号第一上海中心C座7层公司会议室",
          research_date: "2026-12-16", announcement_date: "2026-12-17",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "reception_object", "institution_count",
            "institution_types", "reception_mode", "reception_place",
            "research_date", "announcement_date",
          ],
          units: { institution_count: "家" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marginTrading") {
      const rows = [
        {
          trade_date: "2026-12-15", code: "sh510050", name: "50ETF",
          financing_balance: 1427241524, financing_buy: 22660383,
          financing_repay: 20621609, securities_lending_balance: 23508220,
          securities_lending_sell: 799500, securities_lending_repay: 867300,
        },
        {
          trade_date: "2026-12-15", code: "sh510100", name: "SZ50ETF",
          financing_balance: 18983791, financing_buy: 1212818,
          financing_repay: 1820818, securities_lending_balance: 0,
          securities_lending_sell: 0, securities_lending_repay: 0,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "code", "name", "financing_balance",
            "financing_buy", "financing_repay", "securities_lending_balance",
            "securities_lending_sell", "securities_lending_repay",
          ],
          units: {
            financing_balance: "元", financing_buy: "元", financing_repay: "元",
            securities_lending_balance: "股", securities_lending_sell: "股",
            securities_lending_repay: "股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marginSummary") {
      const rows = [
        {
          trade_date: "2026-12-15", financing_balance: 1154506663828,
          financing_buy: 69358111873, securities_lending_balance: 3278743777,
          securities_lending_value: 18817060516, securities_lending_sell: 48677300,
          margin_total_balance: 1173323724344,
        },
        {
          trade_date: "2026-12-14", financing_balance: 1153535532551,
          financing_buy: 72760373908, securities_lending_balance: 3321891818,
          securities_lending_value: 18970250426, securities_lending_sell: 78042290,
          margin_total_balance: 1172505782977,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "financing_balance", "financing_buy",
            "securities_lending_balance", "securities_lending_value",
            "securities_lending_sell", "margin_total_balance",
          ],
          units: {
            financing_balance: "元", financing_buy: "元",
            securities_lending_balance: "股", securities_lending_value: "元",
            securities_lending_sell: "股", margin_total_balance: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "northboundFlow") {
      const rows = [
        {
          trade_date: "2014-11-17", net_buy: 120.8233, buy_amount: 120.8233,
          sell_amount: null, deal_amount: null, cumulative_net_buy: 0.01208233, inflow: 130,
          balance: null, holding_market_value: 0, leading_stock: "唐山港",
          leading_stock_change_pct: 9.98, benchmark_index: 2474.01,
          benchmark_change_pct: -0.19, leading_stock_code: "601000.SH",
        },
        {
          trade_date: "2014-11-18", net_buy: 47.1967, buy_amount: 49.4367,
          sell_amount: 2.24, deal_amount: 51.6767, cumulative_net_buy: 0.016802, inflow: 48.45,
          balance: 81.55, holding_market_value: 0, leading_stock: "厦门国贸",
          leading_stock_change_pct: 10.06, benchmark_index: 2456.37,
          benchmark_change_pct: -0.71, leading_stock_code: "600755.SH",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "net_buy", "buy_amount", "sell_amount", "deal_amount",
            "cumulative_net_buy", "inflow", "balance", "holding_market_value",
            "leading_stock", "leading_stock_change_pct", "benchmark_index",
            "benchmark_change_pct", "leading_stock_code",
          ],
          units: {
            net_buy: "亿元", buy_amount: "亿元", sell_amount: "亿元", deal_amount: "亿元",
            cumulative_net_buy: "万亿元", inflow: "亿元", balance: "亿元",
            holding_market_value: "元", leading_stock_change_pct: "%",
            benchmark_change_pct: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "southboundFlow") {
      const rows = [
        {
          trade_date: "2026-12-16", net_buy: 65.0703, buy_amount: 357.2657,
          sell_amount: 292.1954, deal_amount: 649.4611, cumulative_net_buy: 5.56713929,
          inflow: null, balance: null, holding_market_value: 0,
          leading_stock: "中科闻歌", leading_stock_change_pct: 37.94,
          benchmark_index: 21956.81, benchmark_change_pct: -0.77,
          leading_stock_code: "01956.HK",
        },
        {
          trade_date: "2026-12-15", net_buy: 102.772, buy_amount: 403.0023,
          sell_amount: 300.2303, deal_amount: 703.2326, cumulative_net_buy: 5.56063226,
          inflow: null, balance: null, holding_market_value: 10624465405023.8,
          leading_stock: "深圳控股", leading_stock_change_pct: 28.92,
          benchmark_index: 22126.36, benchmark_change_pct: -0.92,
          leading_stock_code: "00604.HK",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "net_buy", "buy_amount", "sell_amount", "deal_amount",
            "cumulative_net_buy", "inflow", "balance", "holding_market_value",
            "leading_stock", "leading_stock_change_pct", "benchmark_index",
            "benchmark_change_pct", "leading_stock_code",
          ],
          units: {
            net_buy: "亿元", buy_amount: "亿元", sell_amount: "亿元", deal_amount: "亿元",
            cumulative_net_buy: "万亿元", inflow: "亿元", balance: "亿元",
            holding_market_value: "元", leading_stock_change_pct: "%",
            benchmark_change_pct: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "northboundHoldings") {
      const rows = [
        {
          trade_date: "2017-03-16", close_price: 374.77, change_pct: 0.0240204975,
          holding_shares: 73748969, holding_market_value: 27638901112.13,
          holding_ratio: 5.87, holding_change_shares: null,
          holding_change_value: null, holding_market_value_change: null,
        },
        {
          trade_date: "2017-03-17", close_price: 378.48, change_pct: 0.9899404968,
          holding_shares: 73730096, holding_market_value: 27905366734.08,
          holding_ratio: 5.86, holding_change_shares: -18873,
          holding_change_value: -7153938.9864, holding_market_value_change: 266465621.95,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "close_price", "change_pct", "holding_shares",
            "holding_market_value", "holding_ratio", "holding_change_shares",
            "holding_change_value", "holding_market_value_change",
          ],
          units: {
            close_price: "元", change_pct: "%", holding_shares: "股",
            holding_market_value: "元", holding_ratio: "%",
            holding_change_shares: "股", holding_change_value: "元",
            holding_market_value_change: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "northboundHoldingsDetail") {
      const rows = [
        {
          trade_date: "2024-08-16", close_price: 1431.2, change_pct: 0.3021,
          institution: "国泰君安证券(香港)有限公司", holding_shares: 94827,
          holding_market_value: 135716402.4, holding_ratio: 0.0,
          market_value_change_1d: -732807.63, market_value_change_5d: -387351.2,
          market_value_change_10d: 2537250.25,
        },
        {
          trade_date: "2024-08-16", close_price: 1431.2, change_pct: 0.3021,
          institution: "辉立证券(香港)有限公司", holding_shares: 22645,
          holding_market_value: 32409524.0, holding_ratio: 0.0,
          market_value_change_1d: 240288.95, market_value_change_5d: -270492.0,
          market_value_change_10d: 897463.75,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "close_price", "change_pct", "institution",
            "holding_shares", "holding_market_value", "holding_ratio",
            "market_value_change_1d", "market_value_change_5d",
            "market_value_change_10d",
          ],
          units: {
            close_price: "元", change_pct: "%", holding_shares: "股",
            holding_market_value: "元", holding_ratio: "%",
            market_value_change_1d: "元", market_value_change_5d: "元",
            market_value_change_10d: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "etfShares") {
      const rows = [
        { trade_date: "2026-12-15", code: "sh510010", name: "治理ETF", etf_type: "单市", fund_shares: 126524400 },
        { trade_date: "2026-12-15", code: "sh510020", name: "超大ETF", etf_type: "单市", fund_shares: 44848000 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["trade_date", "code", "name", "etf_type", "fund_shares"],
          units: { fund_shares: "份" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexWeights") {
      const rows = [
        {
          trade_date: "2026-11-30", index_code: "000300", index_name: "沪深300",
          index_name_en: "CSI 300", code: "sz000001", name: "平安银行",
          name_en: "Ping An Bank Co., Ltd.", exchange: "深圳证券交易所",
          exchange_en: "Shenzhen Stock Exchange", weight: 0.506,
        },
        {
          trade_date: "2026-11-30", index_code: "000300", index_name: "沪深300",
          index_name_en: "CSI 300", code: "sz000063", name: "中兴通讯",
          name_en: "ZTE Corporation", exchange: "深圳证券交易所",
          exchange_en: "Shenzhen Stock Exchange", weight: 0.388,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "index_code", "index_name", "index_name_en",
            "code", "name", "name_en", "exchange", "exchange_en", "weight",
          ],
          units: { weight: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexList") {
      const rows = [
        { code: "000300", name: "沪深300" },
        { code: "000905", name: "中证500" },
        { code: "000016", name: "上证50" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "etfKlineHistory") {
      const rows = [
        { time: "2026-12-16", open: 4.072, high: 4.085, low: 4.061, close: 4.078, volume: 1520000000, amount: 6200000000, chg_pct_5d: null, chg_pct_20d: null, chg_pct_60d: null, chg_pct_52w: null, chg_pct_ytd: null, return_1m: null, return_3m: null, return_6m: null, return_1y: null, return_3y: null, ytd_return: null, max_drawdown_1m: null, max_drawdown_3m: null, max_drawdown_6m: null, max_drawdown_1y: null, max_drawdown_3y: null, max_drawdown_ytd: null, amount_avg_w: null, amount_avg_m: null, amount_avg_q: null, amount_avg_y: null },
        { time: "2026-12-17", open: 4.078, high: 4.09, low: 4.062, close: 4.069, volume: 1642602258, amount: 6690979082, chg_pct_5d: null, chg_pct_20d: null, chg_pct_60d: null, chg_pct_52w: null, chg_pct_ytd: null, return_1m: null, return_3m: null, return_6m: null, return_1y: null, return_3y: null, ytd_return: null, max_drawdown_1m: null, max_drawdown_3m: null, max_drawdown_6m: null, max_drawdown_1y: null, max_drawdown_3y: null, max_drawdown_ytd: null, amount_avg_w: null, amount_avg_m: null, amount_avg_q: null, amount_avg_y: null },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["time", "open", "high", "low", "close", "volume", "amount", "chg_pct_5d", "chg_pct_20d", "chg_pct_60d", "chg_pct_52w", "chg_pct_ytd", "return_1m", "return_3m", "return_6m", "return_1y", "return_3y", "ytd_return", "max_drawdown_1m", "max_drawdown_3m", "max_drawdown_6m", "max_drawdown_1y", "max_drawdown_3y", "max_drawdown_ytd", "amount_avg_w", "amount_avg_m", "amount_avg_q", "amount_avg_y"],
          units: { price: "元", volume: "份", amount: "元", chg_pct_5d: "%", chg_pct_20d: "%", chg_pct_60d: "%", chg_pct_52w: "%", chg_pct_ytd: "%", return_1m: "%", return_3m: "%", return_6m: "%", return_1y: "%", return_3y: "%", ytd_return: "%", max_drawdown_1m: "%", max_drawdown_3m: "%", max_drawdown_6m: "%", max_drawdown_1y: "%", max_drawdown_3y: "%", max_drawdown_ytd: "%", amount_avg_w: "元", amount_avg_m: "元", amount_avg_q: "元", amount_avg_y: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexKline") {
      const rows = [
        { time: "2026-12-16", open: 4000.1, high: 4020.2, low: 3985.3, close: 4010.4, volume: 152000000 },
        { time: "2026-12-17", open: 4010.4, high: 4035.6, low: 4001.0, close: 4025.8, volume: 164000000 },
      ];
      return { source: this.name, data: { code: "sh000300", count: rows.length, fields: ["time", "open", "high", "low", "close", "volume"], units: { open: "点", high: "点", low: "点", close: "点", volume: "源单位（未核实）" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "minute") {
      const rows = [
        { code: "sh600519", time: "2026-12-18 09:35:00", price: 1506.5, volume: 125000, amount: 188312500 },
        { code: "sh600519", time: "2026-12-18 09:40:00", price: 1507.2, volume: 98000, amount: 147705600 },
      ];
      return {
        source: this.name,
        data: {
          code: "sh600519",
          period: "5",
          count: rows.length,
          fields: ["code", "time", "price", "volume", "amount"],
          units: { price: "元", volume: "股", amount: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "sectorList") {
      const rows = [
        { code: "309134", name: "财税数字化", categories: "concept" },
        { code: "881101", name: "种植业与林业", categories: "industry" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name", "categories"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "flash") {
      const rows = [
        { id: "1820469", time: "2026-10-20 15:04:36", title: "欧洲半导体股下跌", content: "10月20日电，欧洲半导体股下跌1-3%，涉及阿斯麦、意法半导体、贝思半导体、ASM国际。", url: "https://finance.eastmoney.com/a/1820469.html" },
        { id: "1820470", time: "2026-10-20 15:05:00", title: "快讯样例二", content: "仅用于合成样例演示的快讯内容。", url: "https://finance.eastmoney.com/a/1820470.html" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["id", "time", "title", "content", "url"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "search") {
      const rows = [
        { code: "sh600519", name: "贵州茅台", type: "GP-A" },
        { code: "sh000300", name: "沪深300", type: "ZS" },
        { code: "sh510300", name: "沪深300ETF华泰柏瑞", type: "ETF" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name", "type"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "stockList") {
      const rows = [
        { code: "sh600519", name: "贵州茅台", market: "sh", listedDate: "2001-08-27", industry: null, sector: "主板" },
        { code: "sz000001", name: "平安银行", market: "sz", listedDate: "1991-04-03", industry: "货币金融服务", sector: "主板" },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name", "market", "listedDate", "industry", "sector"],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexMembership") {
      const rows = [
        {
          trade_date: "2026-12-16", index_code: "000300", index_name: "沪深300",
          index_name_en: "CSI 300", code: "sz000001", name: "平安银行",
          name_en: "Ping An Bank Co., Ltd.", exchange: "深圳证券交易所",
          exchange_en: "Shenzhen Stock Exchange",
        },
        {
          trade_date: "2026-12-16", index_code: "000300", index_name: "沪深300",
          index_name_en: "CSI 300", code: "sz000063", name: "中兴通讯",
          name_en: "ZTE Corporation", exchange: "深圳证券交易所",
          exchange_en: "Shenzhen Stock Exchange",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "index_code", "index_name", "index_name_en",
            "code", "name", "name_en", "exchange", "exchange_en",
          ],
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "newIpo") {
      const rows = [
        {
          code: "sz301639", name: "优邦科技", listing_date: null,
          subscription_date: "2026-12-10", issue_price: 28.08,
          total_issue_shares: 2666.6667, issue_pe: 30.0,
          online_win_rate: 0.01658263, lottery_result_date: "2026-12-14",
          allotment_announcement_date: "2026-12-11",
          payment_date: "2026-12-14", online_subscription_limit: 0.65,
          online_issue_shares: 1160.05,
        },
        {
          code: "sh688815", name: "羲禾科技", listing_date: null,
          subscription_date: "2026-12-16", issue_price: 88.7,
          total_issue_shares: 3254.742, issue_pe: 69.31,
          online_win_rate: 0.02328204, lottery_result_date: "2026-12-18",
          allotment_announcement_date: "2026-12-17",
          payment_date: "2026-12-18", online_subscription_limit: 0.75,
          online_issue_shares: 1053.6,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "listing_date", "subscription_date", "issue_price",
            "total_issue_shares", "issue_pe", "online_win_rate",
            "lottery_result_date", "allotment_announcement_date", "payment_date",
            "online_subscription_limit", "online_issue_shares",
          ],
          units: {
            issue_price: "元", total_issue_shares: "万股", issue_pe: "倍",
            online_win_rate: "%", online_subscription_limit: "万股",
            online_issue_shares: "万股",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "southboundStockStats") {
      const rows = [
        {
          trade_date: "2026-12-15", code: "hk00914", name: "海螺水泥",
          close_price: 17.77, change_pct: -0.0562, holding_shares: 283330388,
          holding_market_value: 5034780994.76, holding_ratio: 21.79,
          market_value_change_1d: 3363026.12, market_value_change_5d: 40164473.24,
          market_value_change_10d: -22795072.68,
        },
        {
          trade_date: "2026-12-15", code: "hk00916", name: "龙源电力",
          close_price: 5.26, change_pct: 0.6699, holding_shares: 1890711294,
          holding_market_value: 9945141406.44, holding_ratio: 56.97,
          market_value_change_1d: 53619220.29, market_value_change_5d: 304860861.16,
          market_value_change_10d: -93034906.17,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "code", "name", "close_price", "change_pct",
            "holding_shares", "holding_market_value", "holding_ratio",
            "market_value_change_1d", "market_value_change_5d",
            "market_value_change_10d",
          ],
          units: {
            close_price: "港元", change_pct: "%", holding_shares: "股",
            holding_market_value: "港元", holding_ratio: "%",
            market_value_change_1d: "港元", market_value_change_5d: "港元",
            market_value_change_10d: "港元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marketActivity") {
      const rows = [{
        trade_date: "2026-12-16", up_count: 1416, limit_up_count: 34,
        real_limit_up_count: 31, st_limit_up_count: 2, down_count: 3699,
        limit_down_count: 37, real_limit_down_count: 20,
        st_limit_down_count: 11, flat_count: 102, suspension_count: 6,
        activity_pct: 27.11, up_ratio: 27.14,
      }];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "up_count", "limit_up_count", "real_limit_up_count",
            "st_limit_up_count", "down_count", "limit_down_count",
            "real_limit_down_count", "st_limit_down_count", "flat_count",
            "suspension_count", "activity_pct", "up_ratio",
          ],
          units: {
            up_count: "家", limit_up_count: "家", real_limit_up_count: "家", up_ratio: "%",
            st_limit_up_count: "家", down_count: "家", limit_down_count: "家",
            real_limit_down_count: "家", st_limit_down_count: "家",
            flat_count: "家", suspension_count: "家", activity_pct: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "highLowStats") {
      const rows = [
        {
          universe: "all", trade_date: "2026-12-16", close: 3622.14,
          high20: 346, low20: 153, high60: 57, low60: 100,
          high120: 29, low120: 82,
        },
        {
          universe: "all", trade_date: "2026-12-15", close: 3627.56,
          high20: 599, low20: 95, high60: 151, low60: 61,
          high120: 100, low120: 49,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "universe", "trade_date", "close", "high20", "low20",
            "high60", "low60", "high120", "low120",
          ],
          units: {
            close: "点", high20: "家", low20: "家", high60: "家",
            low60: "家", high120: "家", low120: "家",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marketValuation") {
      const rows = [
        {
          trade_date: "2026-12-15", middle_pe_ttm: 32.6, average_pe_ttm: 52.73,
          middle_pe_lyr: 34.99, average_pe_lyr: 56.94, index_close: 3991.33,
          q_all_middle_pe_ttm: 0.30665, q_10y_middle_pe_ttm: 0.34601,
          q_all_average_pe_ttm: 0.49549, q_10y_average_pe_ttm: 0.63621,
          q_all_middle_pe_lyr: 0.3773, q_10y_middle_pe_lyr: 0.48202,
          q_all_average_pe_lyr: 0.49718, q_10y_average_pe_lyr: 0.64531,
        },
        {
          trade_date: "2026-11-30", middle_pe_ttm: 32.67, average_pe_ttm: 52.89,
          middle_pe_lyr: 34.62, average_pe_lyr: 57.03, index_close: 4114.32,
          q_all_middle_pe_ttm: null, q_10y_middle_pe_ttm: null,
          q_all_average_pe_ttm: null, q_10y_average_pe_ttm: null,
          q_all_middle_pe_lyr: null, q_10y_middle_pe_lyr: null,
          q_all_average_pe_lyr: null, q_10y_average_pe_lyr: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "middle_pe_ttm", "average_pe_ttm", "middle_pe_lyr",
            "average_pe_lyr", "index_close", "q_all_middle_pe_ttm",
            "q_10y_middle_pe_ttm", "q_all_average_pe_ttm", "q_10y_average_pe_ttm",
            "q_all_middle_pe_lyr", "q_10y_middle_pe_lyr", "q_all_average_pe_lyr",
            "q_10y_average_pe_lyr",
          ],
          units: {
            middle_pe_ttm: "倍", average_pe_ttm: "倍", middle_pe_lyr: "倍",
            average_pe_lyr: "倍", index_close: "点",
            q_all_middle_pe_ttm: "比例（0-1）", q_10y_middle_pe_ttm: "比例（0-1）",
            q_all_average_pe_ttm: "比例（0-1）", q_10y_average_pe_ttm: "比例（0-1）",
            q_all_middle_pe_lyr: "比例（0-1）", q_10y_middle_pe_lyr: "比例（0-1）",
            q_all_average_pe_lyr: "比例（0-1）", q_10y_average_pe_lyr: "比例（0-1）",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marketPb") {
      const rows = [
        {
          trade_date: "2026-12-16", middle_pb: 2.3, equal_weight_average_pb: 3.37,
          index_close: 3608.43, q_all_middle_pb: 0.19831,
          q_10y_middle_pb: 0.17851, q_all_equal_weight_average_pb: 0.32638,
          q_10y_equal_weight_average_pb: 0.32397,
        },
        {
          trade_date: "2026-11-30", middle_pb: 2.32, equal_weight_average_pb: 3.44,
          index_close: 3600.54, q_all_middle_pb: null,
          q_10y_middle_pb: null, q_all_equal_weight_average_pb: null,
          q_10y_equal_weight_average_pb: null,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "middle_pb", "equal_weight_average_pb", "index_close",
            "q_all_middle_pb", "q_10y_middle_pb", "q_all_equal_weight_average_pb",
            "q_10y_equal_weight_average_pb",
          ],
          units: {
            middle_pb: "倍", equal_weight_average_pb: "倍", index_close: "点",
            q_all_middle_pb: "比例（0-1）", q_10y_middle_pb: "比例（0-1）",
            q_all_equal_weight_average_pb: "比例（0-1）",
            q_10y_equal_weight_average_pb: "比例（0-1）",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexPe") {
      const rows = [
        {
          trade_date: "2026-12-16", index_name: "沪深300", index_level: 3995.2,
          equal_weight_static_pe: 37.34, static_pe: 13.44,
          static_pe_median: 21.63, equal_weight_ttm_pe: 30.64,
          ttm_pe: 12.71, ttm_pe_median: 18.91,
        },
        {
          trade_date: "2026-11-30", index_name: "沪深300", index_level: 4114.32,
          equal_weight_static_pe: 33.4, static_pe: 13.47,
          static_pe_median: 20.31, equal_weight_ttm_pe: 30.08,
          ttm_pe: 12.91, ttm_pe_median: 18.03,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "trade_date", "index_name", "index_level", "equal_weight_static_pe",
            "static_pe", "static_pe_median", "equal_weight_ttm_pe", "ttm_pe",
            "ttm_pe_median",
          ],
          units: {
            index_level: "点", equal_weight_static_pe: "倍", static_pe: "倍",
            static_pe_median: "倍", equal_weight_ttm_pe: "倍", ttm_pe: "倍",
            ttm_pe_median: "倍",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "indexPb") {
      const rows = [
        {
          trade_date: "2026-12-16", index_name: "沪深300", index_level: 3995.2,
          pb: 1.34, equal_weight_pb: 3.8, pb_median: 2.28,
        },
        {
          trade_date: "2026-11-30", index_name: "沪深300", index_level: 4114.32,
          pb: 1.35, equal_weight_pb: 3.33, pb_median: 2.02,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["trade_date", "index_name", "index_level", "pb", "equal_weight_pb", "pb_median"],
          units: { index_level: "点", pb: "倍", equal_weight_pb: "倍", pb_median: "倍" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "marketDividendYield") {
      const rows = [
        { trade_date: "2026-12-16", universe: "上证A股", dividend_yield: 2.95 },
        { trade_date: "2026-12-15", universe: "上证A股", dividend_yield: 2.94 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["trade_date", "universe", "dividend_yield"],
          units: { dividend_yield: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "institutionRatings") {
      const rows = [
        {
          code: "sh600519", name: "贵州茅台", target_price: null,
          rating: "买入", institution: "国泰海通证券",
          analyst: "訾猛,徐洋,程碧升,陈力宇,李美仪,胡慧铭,苗欣",
          industry: null, rating_date: "2026-12-12",
        },
        {
          code: "sh600519", name: "贵州茅台", target_price: 1645.38,
          rating: "买入", institution: "中金公司",
          analyst: "王文丹,陈文博,祝美学,沈旸,王尧,孙瑜,武雨欣,季雯婕,王雪骄,李茗蕙,赵雷",
          industry: null, rating_date: "2026-12-08",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "name", "target_price", "rating", "institution",
            "analyst", "industry", "rating_date",
          ],
          units: { target_price: "元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "etfSize") {
      const rows = [{ code: "sh510300", name: "300ETF", trade_date: "2026-12-22", fund_shares: 67333987700, nav_basis: "prev", nav: 4.0348, etf_size: 271679173571.96, etf_size_yi: 2716.79, price: 4.003, discount_rate: -0.1048, shares_chg: 3047400000, shares_chg_ratio: 4.526, turnover_rate: 0.2606 }];
      return { source: this.name, data: { date: "20261222", count: rows.length, fields: ["code", "name", "trade_date", "fund_shares", "nav_basis", "nav", "etf_size", "etf_size_yi", "price", "discount_rate", "shares_chg", "shares_chg_ratio", "turnover_rate"], units: { fund_shares: "份", nav: "元", etf_size: "元", etf_size_yi: "亿元", price: "元", discount_rate: "%", shares_chg: "份", shares_chg_ratio: "%", turnover_rate: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "etfProfile") {
      const rows = [{ code: "sh510300", name: "300ETF（样例）", full_name: "华泰柏瑞沪深300ETF（样例）", fund_type: "ETF", invest_type: "指数型", manager: "柳军", management_company: "华泰柏瑞基金管理有限公司", trustee_institution: "中国工商银行股份有限公司", establish_date: "2012-05-04", establish_size: "329.69亿份", management_fee: 0.15, custody_fee: 0.05, max_subscription_fee: 1, max_purchase_fee: 0.5, max_redemption_fee: 0.5, benchmark: "沪深300指数" }];
      return { source: this.name, data: { code: "sh510300", count: 1, fields: ["code", "name", "full_name", "fund_type", "invest_type", "manager", "management_company", "trustee_institution", "establish_date", "establish_size", "management_fee", "custody_fee", "max_subscription_fee", "max_purchase_fee", "max_redemption_fee", "benchmark"], units: { management_fee: "%", custody_fee: "%", max_subscription_fee: "%", max_purchase_fee: "%", max_redemption_fee: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "etfHoldingsSummary") {
      const rows = [{ code: "sh510300", holdings_count: 300, top10_ratio: 21.7196, top20_ratio: 32.5906, total_weight: 100 }];
      return { source: this.name, data: { code: "sh510300", count: 1, fields: ["code", "holdings_count", "top10_ratio", "top20_ratio", "total_weight"], units: { holdings_count: "条", top10_ratio: "%", top20_ratio: "%", total_weight: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "etfHoldingsDetail") {
      const rows = [
        { code: "sh510300", security_code: "600519", security_name: "贵州茅台（样例）", market_code: "101", quantity: 100, latest_price: 1526.75, currency: "CNY", fx_rate: 1, market_value: 152675, valuation_method: "行情", weight_pct: 3.2 },
        { code: "sh510300", security_code: "000001", security_name: "平安银行（样例）", market_code: "102", quantity: 1000, latest_price: 11.5, currency: "CNY", fx_rate: 1, market_value: 11500, valuation_method: "行情", weight_pct: 0.24 },
      ];
      return { source: this.name, data: { code: "sh510300", count: rows.length, fields: ["code", "security_code", "security_name", "market_code", "quantity", "latest_price", "currency", "fx_rate", "market_value", "valuation_method", "weight_pct"], units: { quantity: "股", latest_price: "元", fx_rate: "人民币/外币", market_value: "元", weight_pct: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "etfNavHistory") {
      const rows = [
        { date: "2026-12-16", unit_nav: 4.06, accumulated_nav: 4.06, daily_return_pct: 0.25 },
        { date: "2026-12-17", unit_nav: 4.069, accumulated_nav: 4.069, daily_return_pct: 0.2217 },
      ];
      return { source: this.name, data: { code: "sh510300", count: rows.length, fields: ["date", "unit_nav", "accumulated_nav", "daily_return_pct"], units: { unit_nav: "元", accumulated_nav: "元", daily_return_pct: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "financeRatios") {
      const rows = [
        { code: "sh600519", report_date: "2026-09-30", paid_in_capital: 1250081601, parent_holder_equity: 271204740541.63, total_assets: 318304891882.72, parent_net_profit: 64467425981.95, parent_net_profit_ttm: 82160746371.45, deduct_net_profit: 64324824599.18, eps: 51.570574, eps_ttm: 65.724307, roe_ttm: 30.294731, roe_q: 7.356267, roe_cut: 23.718179, roe_cut_q: 7.323108, roa_ttm: 26.744378, main_income_ps: 104.769754, operating_revenue_ps_ttm: 137.075162, operating_cashflow_ps_ttm: 85.901898, cashflow_ps_ttm: 29.189008, ebit: 88647472603.24, roe_yoy_q: -1.6283, nppcc_grow_rate_3y: 6.83, or_com_grow_rate_3y: 8.2436, interest_bear_debt: 17534425628.66, debt_ratio_cut_ad_recp: 11.320835, oper_cash_in_to_due_debt_q: 20307.8225, net_oper_cycle: 1145.9037 },
        { code: "sh600519", report_date: "2026-06-30", paid_in_capital: 1250081601, parent_holder_equity: 251254075000, total_assets: 309050784569.31, parent_net_profit: 44467300000, parent_net_profit_ttm: 80000000000, deduct_net_profit: 44358000000, eps: 35.57, eps_ttm: 63.99, roe_ttm: 31.84, roe_q: 7.2, roe_cut: 23.5, roe_cut_q: 7.1, roa_ttm: 25.8, main_income_ps: 72.56, operating_revenue_ps_ttm: 130.5, operating_cashflow_ps_ttm: 80.2, cashflow_ps_ttm: 30.1, ebit: 62000000000, roe_yoy_q: -7.4, nppcc_grow_rate_3y: 6.5, or_com_grow_rate_3y: 8.0, interest_bear_debt: 16500000000, debt_ratio_cut_ad_recp: 12.5, oper_cash_in_to_due_debt_q: 15000, net_oper_cycle: 1100 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "report_date", "paid_in_capital", "parent_holder_equity", "total_assets", "parent_net_profit", "parent_net_profit_ttm", "deduct_net_profit", "eps", "eps_ttm", "roe_ttm", "roe_q", "roe_cut", "roe_cut_q", "roa_ttm", "main_income_ps", "operating_revenue_ps_ttm", "operating_cashflow_ps_ttm", "cashflow_ps_ttm", "ebit", "roe_yoy_q", "nppcc_grow_rate_3y", "or_com_grow_rate_3y", "interest_bear_debt", "debt_ratio_cut_ad_recp", "oper_cash_in_to_due_debt_q", "net_oper_cycle"],
          units: { paid_in_capital: "股", parent_holder_equity: "元", total_assets: "元", parent_net_profit: "元", parent_net_profit_ttm: "元", deduct_net_profit: "元", eps: "元", eps_ttm: "元", roe_ttm: "%", roe_q: "%", roe_cut: "%", roe_cut_q: "%", roa_ttm: "%", main_income_ps: "元", operating_revenue_ps_ttm: "元", operating_cashflow_ps_ttm: "元", cashflow_ps_ttm: "元", ebit: "元", roe_yoy_q: "%", nppcc_grow_rate_3y: "%", or_com_grow_rate_3y: "%", interest_bear_debt: "元", debt_ratio_cut_ad_recp: "%", oper_cash_in_to_due_debt_q: "%", net_oper_cycle: "天" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "institutionRatingSummary") {
      const rows = [
        { code: "sh600519", name: "贵州茅台（样例）", rating: "买入", industry: "白酒", rating_buy_cnt: 30, rating_inc_cnt: 5, rating_hold_cnt: 1, rating_dec_cnt: 0, rating_sell_cnt: 0, rating_cnt: 36, forecast_institution_count: 34, avg_target_price: 1700, max_target_price: 1900, min_target_price: 1500, avg_target_upside: 12.5 },
        { code: "sz000001", name: "平安银行（样例）", rating: "增持", industry: "银行", rating_buy_cnt: 2, rating_inc_cnt: 3, rating_hold_cnt: 4, rating_dec_cnt: 1, rating_sell_cnt: 0, rating_cnt: 10, forecast_institution_count: 9, avg_target_price: 13.5, max_target_price: 15, min_target_price: 12, avg_target_upside: 10.2 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "name", "rating", "industry", "rating_buy_cnt", "rating_inc_cnt", "rating_hold_cnt", "rating_dec_cnt", "rating_sell_cnt", "rating_cnt", "forecast_institution_count", "avg_target_price", "max_target_price", "min_target_price", "avg_target_upside"],
          units: { rating_buy_cnt: "家", rating_inc_cnt: "家", rating_hold_cnt: "家", rating_dec_cnt: "家", rating_sell_cnt: "家", rating_cnt: "家", forecast_institution_count: "家", avg_target_price: "元", max_target_price: "元", min_target_price: "元", avg_target_upside: "%" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "profitForecast") {
      const rows = [
        { code: "sh600519", year: "2026", analyst_count: 44, min_eps: 64.62, avg_eps: 66.89, max_eps: 70.79, industry_avg_eps: 7.51 },
        { code: "sh600519", year: "2027", analyst_count: 44, min_eps: 67.23, avg_eps: 70.83, max_eps: 77.06, industry_avg_eps: 8.03 },
        { code: "sh600519", year: "2028", analyst_count: 42, min_eps: 69.14, avg_eps: 74.84, max_eps: 85.21, industry_avg_eps: 8.67 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "year", "analyst_count", "min_eps", "avg_eps", "max_eps", "industry_avg_eps"],
          units: {
            analyst_count: "家", min_eps: "元", avg_eps: "元", max_eps: "元",
            industry_avg_eps: "元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "profitForecastNet") {
      const rows = [
        { code: "sh600519", year: "2026", analyst_count: 44, min_net_profit: 809.18, avg_net_profit: 836.36, max_net_profit: 884.97, industry_avg_net_profit: 92.2 },
        { code: "sh600519", year: "2027", analyst_count: 44, min_net_profit: 840.43, avg_net_profit: 885.58, max_net_profit: 963.32, industry_avg_net_profit: 98.45 },
        { code: "sh600519", year: "2028", analyst_count: 42, min_net_profit: 864.31, avg_net_profit: 935.68, max_net_profit: 1065.22, industry_avg_net_profit: 105.94 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["code", "year", "analyst_count", "min_net_profit", "avg_net_profit", "max_net_profit", "industry_avg_net_profit"],
          units: {
            analyst_count: "家", min_net_profit: "亿元", avg_net_profit: "亿元",
            max_net_profit: "亿元", industry_avg_net_profit: "亿元",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "esgRating") {
      const rows = [
        {
          code: "sz000001", esg_rating: "AAA", environmental_score: 6.6,
          social_score: 6.0, governance_score: 5.4,
          rating_date: "2026-12-15", market: "CN",
        },
        {
          code: "sz000513", esg_rating: "AAA", environmental_score: 7.0,
          social_score: 6.4, governance_score: 6.3,
          rating_date: "2025-04-08", market: "CN",
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "code", "esg_rating", "environmental_score", "social_score",
            "governance_score", "rating_date", "market",
          ],
          units: {
            environmental_score: "分（源口径）", social_score: "分（源口径）",
            governance_score: "分（源口径）",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "fundHoldings") {
      const rows = [
        {
          report_date: "2026-09-30", code: "sz300308", name: "中际旭创",
          fund_count: 2429, total_shares: 211549985,
          total_market_value: 171025469873.4, holding_change: "减仓",
          change_shares: -3182632, change_ratio: -1.48,
        },
        {
          report_date: "2026-09-30", code: "sz300750", name: "宁德时代",
          fund_count: 1845, total_shares: 301554657,
          total_market_value: 87785576199.2701, holding_change: "减仓",
          change_shares: -19815245, change_ratio: -6.17,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "code", "name", "fund_count", "total_shares",
            "total_market_value", "holding_change", "change_shares",
            "change_ratio",
          ],
          units: {
            fund_count: "家", total_shares: "股", total_market_value: "元",
            change_shares: "股", change_ratio: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "fundHoldingsDetail") {
      const rows = [
        {
          report_date: "2026-09-30", fund_code: "008286", code: "sh603259",
          name: "药明康德", shares: 1764500, market_value: 295271430.0,
          total_share_ratio: 0.05814022, float_share_ratio: 0.0713425,
        },
        {
          report_date: "2026-09-30", fund_code: "008286", code: "sh601138",
          name: "工业富联", shares: 3496255, market_value: 203482041.0,
          total_share_ratio: 0.01761862, float_share_ratio: 0.01761862,
        },
        {
          report_date: "2026-09-30", fund_code: "008286", code: "sh600660",
          name: "福耀玻璃", shares: 2596500, market_value: 139120470.0,
          total_share_ratio: 0.09949254, float_share_ratio: 0.12963144,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: [
            "report_date", "fund_code", "code", "name", "shares",
            "market_value", "total_share_ratio", "float_share_ratio",
          ],
          units: {
            shares: "股", market_value: "元", total_share_ratio: "%",
            float_share_ratio: "%",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "buffettIndex") {
      const rows = [
        { trade_date: "2026-12-16", close: 3995.2, total_market_value: 1151230.9, gdp: 1401879.0 },
        { trade_date: "2026-12-15", close: 3991.33, total_market_value: 1153191.35, gdp: 1401879.0 },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["trade_date", "close", "total_market_value", "gdp"],
          units: { close: "点", total_market_value: "亿元", gdp: "亿元" },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "equityBondSpread") {
      const rows = [
        {
          trade_date: "2026-12-16", hs300_index: 3995.2,
          equity_bond_spread: 0.06366, equity_bond_spread_ma: 0.061726,
        },
        {
          trade_date: "2026-12-15", hs300_index: 3991.33,
          equity_bond_spread: 0.063606, equity_bond_spread_ma: 0.061723,
        },
      ];
      return {
        source: this.name,
        data: {
          count: rows.length,
          fields: ["trade_date", "hs300_index", "equity_bond_spread", "equity_bond_spread_ma"],
          units: {
            hs300_index: "点", equity_bond_spread: "比例（0-1）",
            equity_bond_spread_ma: "比例（0-1）",
          },
          rows,
        },
        meta: { data_status: "sample", disclaimer: DISCLAIMER },
      };
    }
    if (capability === "fxSpot") {
      const rows = [
        { pair: "cnh", name: "美元/离岸人民币 USD/CNH（样例）", time: "23:59:59", price: 7.1234, prev: 7.12, chg: 0.0034, pct: 0.0478 },
        { pair: "cny", name: "美元/在岸人民币 USD/CNY（样例）", time: "23:59:59", price: 7.115, prev: 7.112, chg: 0.003, pct: 0.0422 },
      ];
      return { source: this.name, data: { count: rows.length, fields: ["pair", "name", "time", "price", "prev", "chg", "pct"], units: { pct: "%" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "futuresKline") {
      const rows = [{ code: params?.code || "hf_CL", date: "2026-12-18", open: 81, high: 83, low: 79, close: 82, volume: 152 }];
      return { source: this.name, data: { count: 1, fields: Object.keys(rows[0]), rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "futuresSpot") {
      const rows = [
        { code: "hf_CL", name: "NYMEX原油（样例）", price: 81.103, prev_settle: 80.91, open: 80.65, high: 81.53, low: 79.85, bid: 81.04, ask: 81.06, chg: 0.193, pct_chg: 0.2385, hold: 0, time: "05:59:53", date: "2026-12-19" },
        { code: "hf_GC", name: "COMEX黄金（样例）", price: 3672.319, prev_settle: 3734.6, open: 3717.5, high: 3731.8, low: 3644.2, bid: 3675.2, ask: 3675.6, chg: -62.281, pct_chg: -1.6677, hold: 0, time: "05:59:56", date: "2026-12-19" },
      ];
      return { source: this.name, data: { count: rows.length, fields: ["code", "name", "price", "prev_settle", "open", "high", "low", "bid", "ask", "chg", "pct_chg", "hold", "time", "date", "volume", "exchange"], units: { pct_chg: "%", volume: "手" }, rows: rows.map(r=>({...r,volume:null,exchange:null})) }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "usKline") {
      const symbol = String(p.symbol || "AAPL").trim().toUpperCase();
      if (!/^[A-Z][A-Z0-9.\-]{0,11}$/.test(symbol)) throw new ProviderError("INVALID_PARAM", "symbol 须为美股代码（如 AAPL）");
      const count = clampInt(p.count, 1, 1000, 5);
      const rows = sampleRows("us" + symbol).slice(-count).map((r) => ({ symbol, date: r.date, open: r.open, high: r.high, low: r.low, close: r.close, volume: r.volume }));
      return { source: this.name, data: { symbol, count: rows.length, fields: ["symbol", "date", "open", "high", "low", "close", "volume"], rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "fundFlowMinute") {
      const code = normalizeCode(p.code || "sh600519");
      const rows = [
        { time: "2026-12-23 09:31", main_net: 1200000, small_net: -200000, medium_net: -1000000, large_net: 900000, super_large_net: 300000 },
        { time: "2026-12-23 09:32", main_net: 2500000, small_net: -500000, medium_net: -2000000, large_net: 1400000, super_large_net: 1100000 },
      ];
      return { source: this.name, data: { code, date: "2026-12-23", count: rows.length, fields: ["time", "main_net", "small_net", "medium_net", "large_net", "super_large_net"], units: { main_net: "元", small_net: "元", medium_net: "元", large_net: "元", super_large_net: "元" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "usSpot") {
      const rows = [
        { code: "usAAPL", name: "苹果（样例）", price: 341.5, change_pct: -0.01, change: -0.04, prev_close: 341.54, open: 342.47, high: 342.96, low: 340.38, volume: 3090562, market_cap: 49627.4015, time: "2026-12-23 23:17:17" },
        { code: "usNVDA", name: "英伟达（样例）", price: 135.9, change_pct: 0.72, change: 0.97, prev_close: 134.93, open: 133.905, high: 136.58, low: 133.6065, volume: 45389296, market_cap: 32616, time: "2026-12-23 23:17:17" },
      ];
      const wanted = String(p.codes || "usAAPL,usNVDA").split(",").map((s) => s.trim()).filter(Boolean);
      const out = rows.filter((r) => wanted.includes(r.code));
      return { source: this.name, data: { count: out.length || rows.length, fields: ["code", "name", "price", "change_pct", "change", "prev_close", "open", "high", "low", "volume", "market_cap", "time"], units: { change_pct: "%", market_cap: "亿美元" }, rows: out.length ? out : rows, missing: [] }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (capability === "fundFlowBatch") {
      const rows = [
        { code: "sh600519", name: "贵州茅台（样例）", main_net: 263015744, main_pct: 5.64, super_large_net: -2191728, flow_source: "eastmoney" },
        { code: "sz000001", name: "平安银行（样例）", main_net: -33281264, main_pct: -1.8, super_large_net: -57822768, flow_source: "eastmoney" },
      ];
      return { source: this.name, data: { count: rows.length, fields: ["code", "name", "main_net", "main_pct", "super_large_net", "flow_source"], units: { main_net: "元", main_pct: "%", super_large_net: "元" }, rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER } };
    }
    if (["bigOrder", "bigOrderFlow", "bigOrderQueue", "bigOrderHistory", "bigOrderSplit", "bigOrderRank"].includes(capability)) {
      const code = normalizeCode(p.code || "sh600519");
      const rows = capability === "bigOrderHistory" ? [{ code, date: "2026-12-23", net: 3200000, buy: 7800000, sell: 4600000 }] : capability === "bigOrderRank" ? [{ date: "2026-12-23", rank: 1, code, name: "示例股票", net: 3200000, buy: 7800000, sell: 4600000 }] : capability === "bigOrderFlow" ? [{ code, time: "2026-12-23 10:01:00", price: 1500, volume: 2000, amount: 3000000, side: "主动买" }] : capability === "bigOrderQueue" ? [{ code, time: "2026-12-23 10:01:00", side: "买", price: 1500, volume: 5000, cancelled: false }] : capability === "bigOrderSplit" ? [{ code, time: "2026-12-23 10:01", active_buy: 1200000, passive_buy: 400000, active_sell: 300000, passive_sell: 200000 }] : [{ code, time: "2026-12-23 10:01", net: 1100000, buy: 1600000, sell: 500000 }];
      return { source: this.name, data: { count: rows.length, fields: Object.keys(rows[0]), rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER + "；L2 能力为合成样例，不代表真实逐笔行情" } };
    }
    if (["bigOrderFlowFull", "marketMood", "newHigh", "limitReason", "tailChase", "dabanDaily", "dabanLadder", "lhbDetail", "lhbList", "youziSeats", "northboundSector"].includes(capability)) {
      const code = normalizeCode(p.code || "sh600519");
      const date = "2026-12-23";
      const all = {
        bigOrderFlowFull: [{ code, time: "2026-12-23 10:01:00", price: 1500, volume: 2000, amount: 3000000, side: "主动买" }],
        marketMood: [{ date, break_count: 12, break_rate: 18.5, success_rate: 62.3, profit_rate: 41.2 }],
        newHigh: [{ date, rank: 1, theme: "人工智能（样例）", plate_code: "pt01801081", count: 18 }],
        limitReason: [{ date, code, name: "示例股票（样例）", dragon_rank: "日内龙一", plates: "pt01801081", reason: "合成样例：题材催化（非真实原因）", concept: "示例概念（样例）" }],
        tailChase: [{ date, rank: 1, code, name: "示例股票（样例）", theme: "人工智能（样例）", change_pct: 5.2, chase_amount: 12000000, match_amount: 8000000, chase_pct: 1.5 }],
        dabanDaily: [{ date, limit_up_count: 60, broken_count: 12, break_rate: 16.7, seal_rate: 83.3, max_streak: 5, lianban_count: 18, promotion_rate: 35.2 }],
        dabanLadder: [{ date, streak: 5, code, name: "示例股票（样例）", board_name: "人工智能（样例）", limit_days: 5, is_repack: false }],
        lhbDetail: [{ date, code, name: "示例股票（样例）", group_name: "日涨幅偏离值达7%的证券（样例）", reason: "合成样例", buy_total: 120000000, sell_total: 80000000, net_buy: 40000000, seat_name: "示例营业部（样例）", buy: 50000000, sell: 10000000 }],
        lhbList: [{ date, code, name: "示例股票（样例）", price: 1500, change_pct: 10, turnover_rate: 8.5, net_buy: 40000000, float_market_cap: 1800000000000, total_market_cap: 1800000000000, associated_broker_count: 5, group_count: 1 }],
        youziSeats: [{ date, rank: 1, broker_id: "B0001", broker_name: "示例营业部（样例）", buy: 50000000, sell: 10000000, net: 40000000, join_num: 3 }],
        northboundSector: [{ report_date: "2026-09-30", plate_code: "pt01801081", plate_name: "半导体（样例）", holding_value: 12000000000, holding_ratio: 3.2, net_buy: 500000000 }],
      };
      const rows = all[capability];
      return { source: this.name, data: { count: rows.length, fields: Object.keys(rows[0]), rows }, meta: { data_status: "sample", disclaimer: DISCLAIMER + "；机构版补齐能力为合成样例，不代表真实行情/统计/原因" } };
    }
    throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `synthetic provider 不支持能力：${capability}`);
  }
}

function normalizeCode(raw) {
  if (typeof raw !== "string" || !raw.trim()) throw new ProviderError("PARAM_MISSING", "缺少参数 code");
  let code = raw.trim().toLowerCase();
  if (/^\d{6}$/.test(code)) {
    if (/^[69]/.test(code)) code = "sh" + code;
    else if (/^[023]/.test(code)) code = "sz" + code;
    else if (/^[48]/.test(code)) code = "bj" + code;
    else throw new ProviderError("INVALID_PARAM", "无法识别的股票代码前缀");
  }
  if (!/^(sh|sz|bj)\d{6}$/.test(code)) throw new ProviderError("INVALID_PARAM", "code 格式不合法");
  return code;
}

function clampInt(v, min, max, dflt) {
  if (v === undefined || v === null || v === "") return dflt;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new ProviderError("INVALID_PARAM", `数值须为 ${min}–${max} 的整数`);
  }
  return n;
}

function sampleRows(code) {
  const base = basePrice(code);
  const days = businessDays(BUSINESS_DAYS);
  return days.map((day, i) => {
    const close = Math.round((base + i * 0.01) * 100) / 100;
    const open = Math.round(close * 0.996 * 100) / 100;
    const high = Math.round(Math.max(open, close) * 1.006 * 100) / 100;
    const low = Math.round(Math.min(open, close) * 0.994 * 100) / 100;
    const volume = 10000 + i * 137;
    return { date: day, open, high, low, close, volume, amount: Math.round(close * volume * 100 * 100) / 100, turnover: 1.2 };
  });
}

module.exports = { SyntheticProvider, DISCLAIMER };
