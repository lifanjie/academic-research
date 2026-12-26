"use strict";

const { ProviderService } = require("./service");
const { LocalArchive } = require("./archive");
const { stableStringify } = require("./cache");

function keyValue(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && value !== "") return String(value);
  }
  return "";
}

function keyFor(capability, params, row) {
  const p = params || {};
  switch (capability) {
    case "quote":
    case "futuresKline":
    case "kline":
    case "technical":
      return `${row.code || p.code || ""}|${row.date || ""}`;
    case "hot":
      return `${p.category || "stock"}|${row.rank}`;
    case "finance":
      return `${row.code || p.code || ""}|${row.report_period || ""}|${row.metric || ""}`;
    case "sector":
      return String(row.code || row.name || "");
    case "fundFlow":
      return `${row.code || p.code || ""}|${row.date || ""}`;
    case "lhb":
      return `${row.date || p.date || ""}|${row.code || ""}`;
    case "news":
      return `${row.time || ""}|${row.title || ""}`;
    case "macro":
      return `${row.indicator || ""}|${row.period || ""}`;
    case "tradeCalendar":
      return `${row.date || ""}`;
    case "shareholderCount":
      return `${row.code || p.code || ""}|${row.report_period || ""}`;
    case "topShareholders":
      return `${row.code || p.code || ""}|${row.report_period || ""}|${row.holder_scope || ""}|${row.rank || ""}`;
    case "dividend":
      return `${row.code || p.code || ""}|${row.report_period || ""}`;
    case "suspension":
      return `${row.date || p.date || ""}|${row.code || ""}`;
    case "indexConstituent":
      return `${row.index_code || p.index || ""}|${row.code || ""}`;
    case "buyback":
      return `${row.code || p.code || ""}|${row.start_date || ""}`;
    case "blockTrade":
      return `${row.code || p.code || ""}|${row.date || ""}|${row.trade_price || ""}|${row.buyer || ""}|${row.seller || ""}|${row.volume || ""}`;
    case "limitUp":
      return `${row.date || p.date || ""}|${row.code || ""}`;
    case "brokenBoard":
      return `${row.date || p.date || ""}|${row.code || ""}`;
    case "restrictedRelease":
      return `${row.code || p.code || ""}|${row.date || ""}`;
    case "ipoReview":
      return `${row.company_name || ""}|${row.review_date || ""}`;
    case "lhbAgency":
      return `${row.code || p.code || ""}|${row.date || ""}|${row.reason || ""}`;
    case "lhbActiveSeats":
      return `${row.seat_code || row.seat_name || ""}|${row.date || ""}`;
    case "lhbSeats":
      return `${row.code || p.code || ""}|${row.date || ""}|${row.side || ""}|${row.rank ?? ""}`;
    case "lhbSeatRank":
      return `${row.period || p.period || ""}|${row.seat_name || ""}`;
    case "researchReport":
      return `${row.stock_code || p.code || ""}|${row.date || ""}|${row.report_title || ""}|${row.institution || ""}`;
    case "chinaBondYield":
      return `${row.curve_name || ""}|${row.date || ""}`;
    case "chinaUsYield":
      return `${row.date || ""}`;
    case "lhbStockStats":
      return `${row.period || p.period || ""}|${row.code || ""}`;
    case "lhbTraderStats":
      return `${row.period || p.period || ""}|${row.seat_name || ""}`;
    case "announcement":
      return `${row.code || p.code || ""}|${row.date || ""}|${row.title || ""}`;
    case "limitDown":
      return `${row.code || ""}`;
    case "strongPool":
      return `${row.code || ""}`;
    case "previousLimitUp":
      return `${row.code || ""}`;
    case "companyProfile":
      return `${row.code || p.code || ""}`;
    case "businessComposition":
      return `${row.code || p.code || ""}|${row.report_date || ""}|${row.category_type || ""}|${row.composition || ""}`;
    case "etfSpot":
      return `${row.code || ""}`;
    case "convertibleBond":
      return `${row.code || ""}`;
    case "convertibleBondTerms":
      return `${row.code || ""}`;
    case "shareCapital":
      return `${row.code || p.code || ""}|${row.change_date || ""}|${row.change_reason || ""}`;
    case "valuation":
      return `${row.code || p.code || ""}|${row.indicator || p.indicator || ""}|${row.date || ""}`;
    case "controllerHoldings":
      return `${row.code || ""}|${row.change_date || ""}|${row.controller_name || ""}|${row.control_type || ""}`;
    case "aShareSpot":
      return `${row.code || ""}`;
    case "conceptSummary":
      return `${row.date || ""}|${row.concept_name || ""}`;
    case "boardIndex":
      return `${row.board_type || ""}|${row.symbol || ""}|${row.date || ""}`;
    case "earningsForecast":
      return `${row.report_date || p.report_date || ""}|${row.code || ""}|${row.indicator || ""}`;
    case "disclosureSchedule":
      return `${row.report_date || ""}|${row.market || ""}|${row.code || ""}`;
    case "earningsExpress":
      return `${row.report_date || p.report_date || ""}|${row.code || ""}`;
    case "earningsReport":
      return `${row.report_date || p.report_date || ""}|${row.code || ""}`;
    case "equityPledge":
      return `${row.trade_date || ""}`;
    case "equityPledgeDetail":
      return `${row.code || ""}|${row.shareholder || ""}|${row.pledge_start_date || ""}|${row.pledge_shares || ""}|${row.announcement_date || ""}`;
    case "managementHoldings":
      return `${row.code || ""}|${row.person || ""}|${row.change_date || ""}|${row.change_shares || ""}|${row.filing_date || ""}`;
    case "managementHoldingsBse":
      return `${row.code || ""}|${row.person || ""}|${row.change_date || ""}|${row.change_shares || ""}|${row.shares_after || ""}`;
    case "managementHoldingsThs":
      return `${row.code || ""}|${row.person || ""}|${row.change_date || ""}|${row.change_direction || ""}|${row.change_shares || ""}|${row.change_channel || ""}`;
    case "institutionalResearch":
      return `${row.code || ""}|${row.reception_date || ""}|${row.announcement_date || ""}|${row.reception_mode || ""}`;
    case "institutionalResearchDetail":
      return `${row.code || ""}|${row.research_date || ""}|${row.announcement_date || ""}|${row.institution || ""}|${row.reception_mode || ""}`;
    case "marginTrading":
      return `${row.trade_date || ""}|${row.code || ""}`;
    case "marginSummary":
      return `${row.trade_date || ""}`;
    case "northboundFlow":
      return `${row.trade_date || ""}`;
    case "southboundFlow":
      return `${row.trade_date || ""}`;
    case "northboundHoldings":
      return `${row.trade_date || ""}`;
    case "northboundHoldingsDetail":
      return `${row.trade_date || ""}|${row.institution || ""}`;
    case "etfShares":
      return `${row.trade_date || ""}|${row.code || ""}`;
    case "indexWeights":
      return `${row.trade_date || ""}|${row.index_code || ""}|${row.code || ""}`;
    case "indexMembership":
      return `${row.trade_date || ""}|${row.index_code || ""}|${row.code || ""}`;
    case "newIpo":
      return `${row.code || ""}`;
    case "southboundStockStats":
      return `${row.trade_date || ""}|${row.code || ""}`;
    case "marketActivity":
      return `${row.trade_date || ""}`;
    case "highLowStats":
      return `${row.universe || ""}|${row.trade_date || ""}`;
    case "marketValuation":
      return `${row.trade_date || ""}`;
    case "marketPb":
      return `${row.trade_date || ""}`;
    case "indexPe":
      return `${row.index_name || ""}|${row.trade_date || ""}`;
    case "indexPb":
      return `${row.index_name || ""}|${row.trade_date || ""}`;
    case "marketDividendYield":
      return `${row.universe || ""}|${row.trade_date || ""}`;
    case "institutionRatings":
      return `${row.code || ""}|${row.rating_date || ""}|${row.institution || ""}`;
    case "profitForecast":
      return `${row.code || ""}|${row.year || ""}`;
    case "profitForecastNet":
      return `${row.code || ""}|${row.year || ""}`;
    case "esgRating":
      return `${row.code || ""}`;
    case "fundHoldings":
      return `${row.code || ""}|${row.report_date || ""}`;
    case "fundHoldingsDetail":
      return `${row.fund_code || ""}|${row.code || ""}|${row.report_date || ""}`;
    case "buffettIndex":
      return `${row.trade_date || ""}`;
    case "equityBondSpread":
      return `${row.trade_date || ""}`;
    // 2026-12-23 之后新增能力：按 catalog 的 key 契约生成稳定主键，不能回退为整行 JSON。
    case "sectorFundFlow":
      return `${keyValue(row.period, p.period)}|${keyValue(row.name)}`;
    case "fundFlowMinute":
      return `${keyValue(row.code, p.code)}|${keyValue(row.time)}`;
    case "fundFlowBatch":
      return keyValue(row.code, p.code);
    case "institutionalResearchObjects":
      return [keyValue(row.code), keyValue(row.research_date), keyValue(row.announcement_date)].join("|");
    case "institutionRatingSummary":
      return keyValue(row.code);
    case "indexList":
      return keyValue(row.code);
    case "etfKlineHistory":
      return `${keyValue(row.code, p.code)}|${keyValue(row.time)}`;
    case "indexKline":
      return `${keyValue(row.code, p.code)}|${keyValue(row.time)}`;
    case "minute":
      return `${keyValue(row.code, p.code)}|${keyValue(row.time)}`;
    case "sectorList":
      return keyValue(row.code);
    case "flash":
      return keyValue(row.id);
    case "search":
      return keyValue(row.code);
    case "stockList":
      return keyValue(row.code);
    case "industryPe":
      return [keyValue(row.change_date), keyValue(row.industry_classification), keyValue(row.industry_code)].join("|");
    case "financeSheet":
      return [keyValue(row.code, p.code), keyValue(row.report_date), keyValue(row.metric_name)].join("|");
    case "financeRatios":
      return `${keyValue(row.code, p.code)}|${keyValue(row.report_date)}`;
    case "etfSize":
      return `${keyValue(row.code, p.code)}|${keyValue(row.trade_date)}`;
    case "etfProfile":
      return keyValue(row.code, p.code);
    case "etfHoldingsSummary":
      return keyValue(row.code, p.code);
    case "etfHoldingsDetail":
      return [keyValue(row.code, p.code), keyValue(row.market_code), keyValue(row.security_code)].join("|");
    case "etfNavHistory":
      return `${keyValue(row.code, p.code)}|${keyValue(row.date)}`;
    case "etfPcf":
      return [keyValue(row.fund_code), keyValue(row.trade_date), keyValue(row.security_code), keyValue(row.market_code)].join("|");
    case "financeIndicator":
      return `${keyValue(row.code, p.code)}|${keyValue(row.report_date)}`;
    case "etfThsSpot":
      return `${keyValue(row.fund_code, p.fund_code)}|${keyValue(row.latest_trade_date)}`;
    case "financeKeyIndicator":
      return [keyValue(row.code, p.code), keyValue(row.report_date), keyValue(row.metric_name)].join("|");
    case "usKline":
      return `${keyValue(row.symbol, p.symbol)}|${keyValue(row.date)}`;
    case "futuresSpot":
      return [keyValue(row.code, p.code), keyValue(row.date), keyValue(row.time)].join("|");
    case "fxSpot":
      return `${keyValue(row.pair, p.pair)}|${keyValue(row.time)}`;
    case "usSpot":
      return `${keyValue(row.code, p.code)}|${keyValue(row.time)}`;
    case "bigOrder":
      return `${keyValue(row.code)}|${keyValue(row.time)}`;
    case "bigOrderFlow":
    case "bigOrderFlowFull":
      return [keyValue(row.code), keyValue(row.time), keyValue(row.price), keyValue(row.volume)].join("|");
    case "bigOrderQueue":
      return [keyValue(row.code), keyValue(row.time), keyValue(row.side), keyValue(row.price)].join("|");
    case "bigOrderHistory":
      return `${keyValue(row.code)}|${keyValue(row.date)}`;
    case "bigOrderSplit":
      return `${keyValue(row.code)}|${keyValue(row.time)}`;
    case "bigOrderRank":
      return `${keyValue(row.date)}|${keyValue(row.rank)}`;
    case "marketMood":
      return keyValue(row.date);
    case "newHigh":
      return `${keyValue(row.date)}|${keyValue(row.theme)}`;
    case "limitReason":
      return `${keyValue(row.date)}|${keyValue(row.code)}`;
    case "tailChase":
      return `${keyValue(row.date)}|${keyValue(row.code)}`;
    case "dabanDaily":
      return keyValue(row.date);
    case "dabanLadder":
      return `${keyValue(row.date)}|${keyValue(row.code)}`;
    case "lhbDetail":
      return [keyValue(row.date), keyValue(row.code), keyValue(row.group_name), keyValue(row.seat_name)].join("|");
    case "lhbList":
      return `${keyValue(row.date)}|${keyValue(row.code)}`;
    case "youziSeats":
      return `${keyValue(row.date)}|${keyValue(row.broker_id)}`;
    case "northboundSector":
      return `${keyValue(row.report_date)}|${keyValue(row.plate_code)}`;
    default:
      return stableStringify(row);
  }
}

/**
 * 多源聚合器：只接受通过 ProviderService 合规门禁的 provider；
 * 聚合结果保留每条记录的来源；不静默覆盖冲突，冲突以 conflict 列表标出；
 * 可选写入 LocalArchive 本地 DuckDB 归档。
 */
class Aggregator {
  /**
   * @param {{providers: Array, archiveDir?: string, cacheDir?: string, now?: () => number, ttlMs?: object}} opts
   */
  constructor(opts) {
    if (!opts || !Array.isArray(opts.providers) || opts.providers.length === 0) {
      throw new Error("Aggregator requires providers[]");
    }
    this.services = opts.providers.map((provider) => new ProviderService({
      provider, now: opts.now, ttlMs: opts.ttlMs, cacheDir: opts.cacheDir,
    }));
    this.archive = opts.archiveDir ? new LocalArchive(opts.archiveDir, { now: opts.now }) : null;
  }

  async aggregate(capability, params, options) {
    if (process.env.ACADEMIC_UPSTREAM_MODE === "realtime-only") {
      throw new Error("历史归档聚合已停用：DuckDB-only 模式只允许实时网关访问上游");
    }
    const p = params || {};
    const sourceResults = [];
    const errors = [];
    const records = [];
    let okCount = 0;
    for (const svc of this.services) {
      const declared = typeof svc.provider.capabilities === "function" ? svc.provider.capabilities() : [];
      if (Array.isArray(declared) && declared.length > 0 && !declared.includes(capability)) continue;
      // 多源聚合必须按源隔离取数：跨源共享缓存会让多个源返回同一份结果，
      // conflicts 检测失效（同一 key 只有一个值），归档里会堆满重复快照。
      const res = await svc.get(capability, p, { ...(options || {}), cacheScope: "provider" });
      if (!res.ok) {
        errors.push({ source: svc.provider.name, error: res.error });
        sourceResults.push({
          source: svc.provider.name, ok: false, count: 0,
          authorization: svc.provider.authorization,
          authorization_ref: svc.provider.authorizationRef || null,
        });
        continue;
      }
      okCount += 1;
      const rows = (res.data && Array.isArray(res.data.rows)) ? res.data.rows : [];
      sourceResults.push({
        source: svc.provider.name, ok: true, count: rows.length, data_status: res.meta.data_status,
        authorization: svc.provider.authorization,
        authorization_ref: svc.provider.authorizationRef || null,
      });
      for (const row of rows) {
        records.push({
          capability, key: keyFor(capability, p, row), source: svc.provider.name,
          authorization: svc.provider.authorization,
          authorization_ref: svc.provider.authorizationRef || null,
          data_status: res.meta.data_status, params: p, value: row,
        });
      }
    }
    const conflicts = detectConflicts(records);
    let archiveInfo = null;
    const shouldArchive = this.archive && (!options || options.archive !== false);
    if (shouldArchive && records.length > 0) {
      archiveInfo = this.archive.append(capability, records, { params: p, sources: sourceResults, conflicts: conflicts.length });
    }
    const ok = okCount > 0;
    return {
      ok,
      capability,
      params: p,
      sources: sourceResults,
      errors,
      record_count: records.length,
      records,
      conflicts,
      archive: archiveInfo,
      meta: { data_status: records.some((r) => r.data_status === "sample") ? "sample" : "mixed" },
    };
  }
}

function detectConflicts(records) {
  const byKey = new Map();
  for (const r of records) {
    const arr = byKey.get(r.key) || [];
    arr.push(r);
    byKey.set(r.key, arr);
  }
  const out = [];
  for (const [key, arr] of byKey) {
    if (arr.length < 2) continue;
    const vals = arr.map((r) => stableStringify(r.value));
    if (new Set(vals).size > 1) {
      out.push({ key, sources: arr.map((r) => r.source) });
      if (out.length >= 100) break;
    }
  }
  return out;
}

module.exports = { Aggregator, keyFor, detectConflicts };
