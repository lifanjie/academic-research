"use strict";

const { ProviderError } = require("./provider");
const { FileCache, cacheKey, sharedNamespace } = require("./cache");

const ALLOWED_AUTHORIZATION = new Set(["synthetic", "open-licensed"]);
const DEFAULT_TTL_MS = {
  quote: 60 * 1000,
  kline: 6 * 3600 * 1000,
  hot: 5 * 60 * 1000,
  finance: 24 * 3600 * 1000,
  sector: 2 * 60 * 1000,
  fundFlow: 5 * 60 * 1000,
  lhb: 12 * 3600 * 1000,
  news: 5 * 60 * 1000,
  macro: 24 * 3600 * 1000,
  tradeCalendar: 24 * 3600 * 1000,
  technical: 6 * 3600 * 1000,
  shareholderCount: 24 * 3600 * 1000,
  topShareholders: 24 * 3600 * 1000,
  dividend: 24 * 3600 * 1000,
  suspension: 6 * 3600 * 1000,
  indexConstituent: 6 * 3600 * 1000,
  buyback: 12 * 3600 * 1000,
  blockTrade: 24 * 3600 * 1000,
  limitUp: 1 * 3600 * 1000,
  brokenBoard: 1 * 3600 * 1000,
  restrictedRelease: 24 * 3600 * 1000,
  ipoReview: 24 * 3600 * 1000,
  lhbAgency: 12 * 3600 * 1000,
  lhbActiveSeats: 12 * 3600 * 1000,
  lhbSeats: 24 * 3600 * 1000,
  lhbSeatRank: 24 * 3600 * 1000,
  researchReport: 24 * 3600 * 1000,
  chinaBondYield: 24 * 3600 * 1000,
  chinaUsYield: 24 * 3600 * 1000,
  lhbStockStats: 24 * 3600 * 1000,
  lhbTraderStats: 24 * 3600 * 1000,
  announcement: 24 * 3600 * 1000,
  limitDown: 1 * 3600 * 1000,
  strongPool: 1 * 3600 * 1000,
  previousLimitUp: 1 * 3600 * 1000,
  companyProfile: 7 * 24 * 3600 * 1000,
  businessComposition: 7 * 24 * 3600 * 1000,
  etfSpot: 1 * 3600 * 1000,
  convertibleBond: 1 * 3600 * 1000,
  convertibleBondTerms: 24 * 3600 * 1000,
  shareCapital: 7 * 24 * 3600 * 1000,
  valuation: 24 * 3600 * 1000,
  controllerHoldings: 24 * 3600 * 1000,
  aShareSpot: 1 * 3600 * 1000,
  conceptSummary: 24 * 3600 * 1000,
  boardIndex: 1 * 3600 * 1000,
  earningsForecast: 24 * 3600 * 1000,
  disclosureSchedule: 24 * 3600 * 1000,
  earningsExpress: 24 * 3600 * 1000,
  earningsReport: 24 * 3600 * 1000,
  equityPledge: 24 * 3600 * 1000,
  equityPledgeDetail: 24 * 3600 * 1000,
  managementHoldings: 24 * 3600 * 1000,
  managementHoldingsBse: 24 * 3600 * 1000,
  managementHoldingsThs: 24 * 3600 * 1000,
  institutionalResearch: 24 * 3600 * 1000,
  institutionalResearchDetail: 24 * 3600 * 1000,
  marginTrading: 24 * 3600 * 1000,
  marginSummary: 24 * 3600 * 1000,
  northboundFlow: 24 * 3600 * 1000,
  southboundFlow: 24 * 3600 * 1000,
  northboundHoldings: 24 * 3600 * 1000,
  northboundHoldingsDetail: 24 * 3600 * 1000,
  etfShares: 24 * 3600 * 1000,
  indexWeights: 24 * 3600 * 1000,
  newIpo: 24 * 3600 * 1000,
  southboundStockStats: 24 * 3600 * 1000,
  marketActivity: 3600 * 1000,
  highLowStats: 24 * 3600 * 1000,
  marketValuation: 24 * 3600 * 1000,
  marketPb: 24 * 3600 * 1000,
  indexPe: 24 * 3600 * 1000,
  indexPb: 24 * 3600 * 1000,
  marketDividendYield: 24 * 3600 * 1000,
  institutionRatings: 24 * 3600 * 1000,
  profitForecast: 24 * 3600 * 1000,
  profitForecastNet: 24 * 3600 * 1000,
  esgRating: 24 * 3600 * 1000,
  fundHoldings: 24 * 3600 * 1000,
  fundHoldingsDetail: 24 * 3600 * 1000,
  buffettIndex: 24 * 3600 * 1000,
  equityBondSpread: 24 * 3600 * 1000,
  // —— 以下为补齐的 TTL（原缺省落到 60s，对日频/静态目录类能力过短，会造成无谓回源）——
  // 指数/板块/清单类目录：变动以交易日为单位
  indexMembership: 6 * 3600 * 1000,
  indexList: 24 * 3600 * 1000,
  sectorList: 24 * 3600 * 1000,
  stockList: 24 * 3600 * 1000,
  search: 6 * 3600 * 1000,
  // 历史日线类：当日收盘后不再变化
  etfKlineHistory: 6 * 3600 * 1000,
  usKline: 6 * 3600 * 1000,
  // 分钟线：与 realtime_policy 的 minute.ttl_ms=15000 对齐放宽到 60s（归档取数为批量窗口）
  minute: 60 * 1000,
  // 财务/估值/基金清单类：按报告期或交易日更新
  industryPe: 24 * 3600 * 1000,
  financeSheet: 24 * 3600 * 1000,
  financeIndicator: 24 * 3600 * 1000,
  financeKeyIndicator: 24 * 3600 * 1000,
  etfPcf: 6 * 3600 * 1000,
  // 实时快照类：与 realtime_policy 对齐（etfThsSpot 30s / futuresSpot 30s / fxSpot 30s / flash 10s）
  etfThsSpot: 30 * 1000,
  futuresKline: 300 * 1000,
  futuresSpot: 30 * 1000,
  fxSpot: 30 * 1000,
  flash: 10 * 1000,
};

class ProviderService {
  /**
   * @param {{provider: import('./provider').DataProvider, cacheDir?: string, now?: () => number, ttlMs?: object}} opts
   */
  constructor(opts) {
    if (!opts || !opts.provider) throw new Error("ProviderService requires provider");
    const provider = opts.provider;
    if (!ALLOWED_AUTHORIZATION.has(provider.authorization)) {
      throw new ProviderError(
        "PROVIDER_NOT_AUTHORIZED",
        `拒绝注册未授权数据源：${provider.name}（authorization=${provider.authorization}）`
      );
    }
    if (provider.authorization === "open-licensed"
      && (typeof provider.authorizationRef !== "string" || !provider.authorizationRef.trim())) {
      throw new ProviderError("AUTHORIZATION_REF_REQUIRED", "open-licensed provider 必须提供 authorizationRef（许可条款/文件路径）");
    }
    this.provider = provider;
    this.now = opts.now || (() => Date.now());
    this.ttlMs = Object.assign({}, DEFAULT_TTL_MS, opts.ttlMs || {});
    this.cache = opts.cacheDir ? new FileCache(opts.cacheDir, { now: this.now }) : null;
    // 进程内 singleflight：文件缓存尚未写入时，相同 provider+参数只允许一个上游请求。
    this.inflight = new Map();
  }

  capabilities() {
    return this.provider.capabilities();
  }

  /**
   * 取数（统一信封）：缓存命中不调用 provider；provider 失败时返回 ok:false 且不写缓存。
   *
   * 缓存键始终按 provider 名隔离——本源的缓存只能被本源命中。
   * 这保证了容灾优先级不被颠倒：健康的主源永远用自己的数据，不会命中备用源的结果。
   *
   * cacheScope === "shared" 时，成功结果额外写入同 authorization 的共享域，
   * 供「全链失败后兜底」使用（见 readShared / SourceRouter 的 rescue 阶段）。
   * 共享写入不改变本次返回的 source；跨源命中只发生在兜底路径，且如实标注原写入源。
   *
   * @param {string} capability
   * @param {object} params
   * @param {{ttlMs?: number, bypassCache?: boolean, cacheScope?: "provider"|"shared"}} [options]
   */
  async get(capability, params, options) {
    const opts = options || {};
    const p = params || {};
    if (!this.capabilities().includes(capability)) {
      return {
        ok: false, capability, data: null, source: null,
        error: { code: "CAPABILITY_NOT_SUPPORTED", message: `provider ${this.provider.name} 不支持能力：${capability}` },
        meta: { cached: false, data_status: "none" },
      };
    }
    const shareWrites = opts.cacheScope === "shared";
    const key = cacheKey(capability, p, this.provider.name);
    const ttlMs = typeof opts.ttlMs === "number" ? opts.ttlMs : (this.ttlMs[capability] || 60 * 1000);
    if (this.cache && !opts.bypassCache) {
      const rec = this._usable(this.cache.read(key));
      if (rec) {
        return this._hitEnvelope(capability, key, rec, "provider");
      }
    }
    const pending = this.inflight.get(key);
    if (pending) {
      const result = await pending;
      return {
        ...result,
        meta: { ...(result.meta || {}), coalesced: true, cache: result.ok ? "coalesced" : "error" },
      };
    }
    const task = (async () => {
      try {
        const result = await this.provider.fetch(capability, p);
        if (!result || result.data === undefined) throw new ProviderError("INVALID_PROVIDER_RESPONSE", "provider 返回缺少 data");
        if (this.cache) {
          const payload = { data: result.data, source: result.source || this.provider.name, meta: result.meta || {} };
          const meta = {
            capability, params: p, provider: this.provider.name, authorization: this.provider.authorization,
            cache_scope: "provider",
          };
          this.cache.write(key, payload, ttlMs, meta);
          if (shareWrites) {
            this.cache.write(
              cacheKey(capability, p, sharedNamespace(this.provider.authorization)),
              payload, ttlMs, { ...meta, cache_scope: "shared" },
            );
          }
        }
        return {
          ok: true, capability, data: result.data, source: result.source || this.provider.name,
          error: null,
          meta: {
            cached: false, cache: "miss", cache_key: key,
            cache_scope: "provider",
            data_status: (result.meta && result.meta.data_status) || "unknown",
            disclaimer: (result.meta && result.meta.disclaimer) || "",
            authorization: this.provider.authorization,
          },
        };
      } catch (err) {
        const pe = err instanceof ProviderError ? err : new ProviderError("PROVIDER_ERROR", err && err.message ? err.message : String(err));
        return {
          ok: false, capability, data: null, source: null,
          error: { code: pe.code, message: pe.message, details: pe.details },
          meta: { cached: false, cache: "error", data_status: "none", authorization: this.provider.authorization },
        };
      }
    })();
    this.inflight.set(key, task);
    try {
      return await task;
    } finally {
      if (this.inflight.get(key) === task) this.inflight.delete(key);
    }
  }

  /** 校验缓存记录是否可用：结构完整 + 授权一致（synthetic 与 open-licensed 绝不互相命中）。 */
  _usable(rec) {
    if (!rec) return null;
    if (!("data" in rec.payload)) return null;
    if (rec.meta && rec.meta.authorization && rec.meta.authorization !== this.provider.authorization) return null;
    return rec;
  }

  _hitEnvelope(capability, key, rec, scope) {
    const originProvider = (rec.meta && rec.meta.provider) || this.provider.name;
    return {
      ok: true, capability, data: rec.payload.data, source: rec.payload.source,
      error: null,
      meta: {
        cached: true, cache: "hit", cache_key: key,
        cache_scope: scope,
        cache_origin_provider: originProvider,
        cache_cross_source: originProvider !== this.provider.name,
        stored_at: rec.stored_at, expires_at: new Date(rec.expires_at).toISOString(),
        data_status: (rec.payload.meta && rec.payload.meta.data_status) || "unknown",
        disclaimer: (rec.payload.meta && rec.payload.meta.disclaimer) || "",
        authorization: this.provider.authorization,
      },
    };
  }

  /**
   * 共享域兜底读取：只在「全部候选源都失败」后由 SourceRouter 调用。
   * 返回同 authorization 内任一源此前成功写入的结果（可能是别的源写的，source 如实标注）。
   * 不调用 provider，不写缓存。
   */
  readShared(capability, params) {
    if (!this.cache) return null;
    const p = params || {};
    const key = cacheKey(capability, p, sharedNamespace(this.provider.authorization));
    const rec = this._usable(this.cache.read(key));
    return rec ? this._hitEnvelope(capability, key, rec, "shared") : null;
  }
}

module.exports = { ProviderService, ALLOWED_AUTHORIZATION, DEFAULT_TTL_MS };
