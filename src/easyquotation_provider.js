"use strict";

/**
 * easyquotation（MIT）实时行情 Provider：实现 aShareSpot（腾讯实时快照源，含 2026-12-18 用户确认扩展的五档盘口字段）。
 * 授权：licenses/easyquotation/LICENSE.md（MIT 代码许可 + 用户 2026-12-17/2026-12-18 确认：非商业研究、本地缓存/归档、不再分发；五档盘口限定指定 code 实时快照）；
 * 仅作 aShareSpot 的失败自动切换备用（failover-only，不配置 crosscheck：实时快照随行情变动，且与主通道新浪源字段/舍入略有差异）；不构成底层腾讯行情数据条款的授权声明。
 */

const { DataProvider, ProviderError } = require("./provider");
const { runEasyQuotationBridge } = require("./easyquotation_bridge");

const LICENSE_REF = "licenses/easyquotation/LICENSE.md";
const DISCLAIMER = "easyquotation（MIT）腾讯实时行情源快照（含五档盘口，2026-12-18 用户确认范围）：仅用于本人非商业学术研究、本地缓存/归档、不公开不再分发；实时数据随行情变动，非交易所官方授权，不构成投资建议。许可记录：licenses/easyquotation/LICENSE.md";
const A_SHARE_SPOT_FIELDS = ["code", "name", "price", "change", "change_pct", "bid", "ask", "prev_close", "open", "high", "low", "volume", "amount", "ticktime", "amplitude", "avg_price", "currency", "bid2", "bid3", "bid4", "bid5", "ask2", "ask3", "ask4", "ask5", "bid1_volume", "bid2_volume", "bid3_volume", "bid4_volume", "bid5_volume", "ask1_volume", "ask2_volume", "ask3_volume", "ask4_volume", "ask5_volume", "pe_dynamic", "float_market_cap", "limit_up", "limit_down", "volume_ratio", "bid_ask_diff", "turnover_rate", "pe_ttm", "total_market_cap", "main_net", "main_pct", "super_large_net", "flow_source"];

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeCode(input) {
  const raw = String(input || "").trim().toLowerCase();
  let m = /^(sh|sz|bj)(\d{6})$/.exec(raw) || /^(sh|sz|bj)\.(\d{6})$/.exec(raw);
  if (m) return `${m[1]}${m[2]}`;
  m = /^(\d{6})$/.exec(raw);
  if (m) {
    const d = m[1];
    if (/^6/.test(d)) return `sh${d}`;
    if (/^[03]/.test(d)) return `sz${d}`;
    if (/^(4|8|92)/.test(d)) return `bj${d}`;
  }
  throw new ProviderError("INVALID_PARAM", `无法识别证券代码：${input}（示例：sh600519 / 600519）`);
}

class EasyQuotationProvider extends DataProvider {
  constructor(opts) {
    const options = opts || {};
    super({ name: "easyquotation", authorization: "open-licensed", authorizationRef: LICENSE_REF });
    this._bridge = options.bridge || ((request) => runEasyQuotationBridge(request, { pythonPath: options.pythonPath, timeoutMs: options.timeoutMs }));
  }

  capabilities() {
    return ["aShareSpot"];
  }

  async fetch(capability, params) {
    if (capability !== "aShareSpot") {
      throw new ProviderError("CAPABILITY_NOT_SUPPORTED", `easyquotation Provider 当前仅支持 aShareSpot，不支持能力：${capability}`);
    }
    return this._fetchAShareSpot(params || {});
  }

  async _fetchAShareSpot(p) {
    const limit = clampInt(p.limit, 1, 500, 50);
    let codeFilter = null;
    if (p.code !== undefined && p.code !== null && p.code !== "") {
      try { codeFilter = normalizeCode(p.code); } catch (err) { throw new ProviderError("INVALID_PARAM", "code 须为带市场前缀或 6 位 A 股代码"); }
    }
    if (!codeFilter) {
      // 实测 easyquotation Tencent 全市场模式（q.all / 全代码列表）对指数与个股同码存在键冲突（如 000001 被上证指数占用、平安银行缺失），
      // 因此本备用通道仅支持指定 code 的查询；全市场快照请使用主通道 akshare。
      throw new ProviderError("INVALID_PARAM", "easyquotation aShareSpot 备用通道仅支持指定 code 查询（全市场模式存在指数/个股同码键冲突，不采用）；不带 code 的全市场查询请使用主通道 akshare");
    }
    let result;
    try {
      result = await this._bridge({ action: "a_share_spot", params: { codes: [codeFilter.slice(2)] } });
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      throw new ProviderError("EASYQUOTATION_BRIDGE_ERROR", err && err.message ? err.message : String(err));
    }
    if (!result || result.ok !== true || !Array.isArray(result.rows)) {
      const error = result && result.error ? result.error : {};
      throw new ProviderError(error.code || "EASYQUOTATION_BRIDGE_ERROR", error.message || "easyquotation a_share_spot 返回格式不符合预期");
    }
    const rows = [];
    for (const r of result.rows) {
      if (!r) continue;
      let code;
      try { code = normalizeCode(r.code); } catch (err) { continue; }
      if (!code || !r.name) continue;
      if (codeFilter && code !== codeFilter) continue;
      const bid = num(r.bid);
      const ask = num(r.ask);
      const prevClose = num(r.prev_close);
      const open = num(r.open);
      const high = num(r.high);
      const low = num(r.low);
      const volume = num(r.volume);
      const amount = num(r.amount);
      rows.push({
        code, name: String(r.name).trim(),
        price: num(r.price), change: num(r.change), change_pct: num(r.change_pct),
        bid, ask, prev_close: prevClose, open, high, low, volume, amount,
        ticktime: r.ticktime === null || r.ticktime === undefined ? null : String(r.ticktime),
        amplitude: high === null || low === null || prevClose === null || prevClose <= 0 ? null : Math.round(((high - low) / prevClose) * 100 * 1e6) / 1e6,
        avg_price: amount === null || volume === null || volume <= 0 ? null : Math.round((amount / volume) * 1e6) / 1e6,
        currency: "CNY",
        bid2: num(r.bid2), bid3: num(r.bid3), bid4: num(r.bid4), bid5: num(r.bid5),
        ask2: num(r.ask2), ask3: num(r.ask3), ask4: num(r.ask4), ask5: num(r.ask5),
        bid1_volume: num(r.bid1_volume) === null ? null : num(r.bid1_volume) / 100,
        bid2_volume: num(r.bid2_volume) === null ? null : num(r.bid2_volume) / 100,
        bid3_volume: num(r.bid3_volume) === null ? null : num(r.bid3_volume) / 100,
        bid4_volume: num(r.bid4_volume) === null ? null : num(r.bid4_volume) / 100,
        bid5_volume: num(r.bid5_volume) === null ? null : num(r.bid5_volume) / 100,
        ask1_volume: num(r.ask1_volume) === null ? null : num(r.ask1_volume) / 100,
        ask2_volume: num(r.ask2_volume) === null ? null : num(r.ask2_volume) / 100,
        ask3_volume: num(r.ask3_volume) === null ? null : num(r.ask3_volume) / 100,
        ask4_volume: num(r.ask4_volume) === null ? null : num(r.ask4_volume) / 100,
        ask5_volume: num(r.ask5_volume) === null ? null : num(r.ask5_volume) / 100,
        pe_dynamic: num(r.pe_dynamic), float_market_cap: num(r.float_market_cap),
        limit_up: num(r.limit_up), limit_down: num(r.limit_down),
        volume_ratio: num(r.volume_ratio), bid_ask_diff: num(r.bid_ask_diff),
        turnover_rate: null, pe_ttm: null, total_market_cap: null, main_net: null, main_pct: null, super_large_net: null, flow_source: null,
      });
    }
    rows.sort((a, b) => {
      const byAmount = (b.amount || 0) - (a.amount || 0);
      if (byAmount !== 0) return byAmount;
      const byVolume = (b.volume || 0) - (a.volume || 0);
      if (byVolume !== 0) return byVolume;
      return String(a.code).localeCompare(String(b.code));
    });
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.code)) continue;
      seen.add(row.code);
      unique.push(row);
    }
    const sliced = unique.slice(0, limit);
    return {
      source: this.name,
      data: {
        count: sliced.length,
        fields: A_SHARE_SPOT_FIELDS.slice(),
        units: { price: "元", change: "元", change_pct: "%", bid: "元", ask: "元", prev_close: "元", open: "元", high: "元", low: "元", volume: "股", amount: "元", amplitude: "%", avg_price: "元/股", bid2: "元", bid3: "元", bid4: "元", bid5: "元", ask2: "元", ask3: "元", ask4: "元", ask5: "元", bid1_volume: "手", bid2_volume: "手", bid3_volume: "手", bid4_volume: "手", bid5_volume: "手", ask1_volume: "手", ask2_volume: "手", ask3_volume: "手", ask4_volume: "手", ask5_volume: "手" },
        rows: sliced,
      },
      meta: { data_status: "open-licensed", disclaimer: DISCLAIMER },
    };
  }
}

module.exports = { EasyQuotationProvider, normalizeCode, LICENSE_REF, DISCLAIMER, A_SHARE_SPOT_FIELDS };
