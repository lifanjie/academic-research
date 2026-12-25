"use strict";

const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const TRADING_DAYS_PER_YEAR = 252;
const REQUIRED_FEES = ["commission_rate", "stamp_duty_rate", "transfer_fee_rate", "slippage_rate"];

function finite(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function dateOnly(v) { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null; }
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
function stddev(xs) { if (xs.length < 2) return null; const m = mean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)); }
function validateFees(fees) {
  if (!fees || REQUIRED_FEES.some((key) => !Number.isFinite(Number(fees[key])) || Number(fees[key]) < 0)) throw new Error(`fees must explicitly define ${REQUIRED_FEES.join(", ")}`);
  return Object.fromEntries(REQUIRED_FEES.map((key) => [key, Number(fees[key])]));
}
function groupBars(bars) {
  const dates = new Map();
  for (const row of bars || []) {
    const date = dateOnly(row.trade_date || row.date);
    const code = String(row.code || "").trim().toLowerCase();
    const close = finite(row.close);
    if (!date || !code || close === null || close <= 0) continue;
    if (!dates.has(date)) dates.set(date, new Map());
    dates.get(date).set(code, { ...row, code, date, close });
  }
  return dates;
}
function eventRules(events) {
  const rules = new Map();
  for (const row of events || []) {
    const date = dateOnly(row.event_date || row.date); const code = String(row.code || "").trim().toLowerCase();
    if (!date || !code) continue;
    const key = `${code}|${date}`; const current = rules.get(key) || { tradable: true, limit_up: false, limit_down: false };
    if (row.tradable === false || row.event_type === "suspension") current.tradable = false;
    if (row.event_type === "limit_up") current.limit_up = true;
    if (row.event_type === "limit_down") current.limit_down = true;
    rules.set(key, current);
  }
  return rules;
}
function normalizeSignals(signals, dates) {
  const out = new Map();
  for (const row of signals || []) {
    const date = dateOnly(row.trade_date || row.date); const code = String(row.code || "").trim().toLowerCase();
    const weight = finite(row.target_weight);
    if (!date || !code || weight === null || weight < 0) continue;
    if (!dates.has(date)) continue;
    if (!out.has(date)) out.set(date, new Map());
    out.get(date).set(code, weight);
  }
  return out;
}
function metrics(navRows, trades, initialCash) {
  const nav = navRows.map((x) => x.nav);
  const returns = nav.slice(1).map((v, i) => nav[i] > 0 ? v / nav[i] - 1 : null).filter((x) => x !== null);
  const ending = nav.at(-1) || 1;
  const cumulative = (ending - 1) * 100;
  const annualized = nav.length > 1 ? ((ending ** (TRADING_DAYS_PER_YEAR / (nav.length - 1))) - 1) * 100 : null;
  const volatility = returns.length >= 2 ? stddev(returns) * Math.sqrt(TRADING_DAYS_PER_YEAR) * 100 : null;
  const sharpe = returns.length >= 2 && stddev(returns) > 0 ? mean(returns) / stddev(returns) * Math.sqrt(TRADING_DAYS_PER_YEAR) : null;
  let peak = 1; let maxDrawdown = 0;
  for (const value of nav) { peak = Math.max(peak, value); maxDrawdown = Math.min(maxDrawdown, value / peak - 1); }
  const turnover = trades.reduce((sum, t) => sum + Math.abs(t.trade_value), 0) / Math.max(initialCash, 1);
  return { cumulative_return_pct: cumulative, annualized_return_pct: annualized, volatility_pct: volatility, sharpe, max_drawdown_pct: maxDrawdown * 100, turnover, observations: navRows.length, trades: trades.length };
}

function backtest(input = {}) {
  const startedAt = startTimer();
  try {
    const fees = validateFees(input.fees);
    const initialCash = finite(input.initial_cash ?? input.initialCash);
    if (initialCash === null || initialCash <= 0) throw new Error("initial_cash must be positive");
    const barMap = groupBars(input.bars || input.bars_daily_raw);
    const dates = Array.from(barMap.keys()).sort();
    if (dates.length < 1) throw new Error("bars must contain at least one valid date");
    const signals = normalizeSignals(input.signals || [], new Set(dates));
    const rules = eventRules(input.events || []);
    const holdings = new Map(); let cash = initialCash; let nav = 1; const navRows = []; const trades = [];
    for (const date of dates) {
      const prices = barMap.get(date); const target = signals.get(date);
      let equity = cash;
      for (const [code, shares] of holdings) if (prices.get(code)) equity += shares * prices.get(code).close;
      if (target) {
        const targetTotal = Array.from(target.values()).reduce((a, b) => a + b, 0);
        if (targetTotal > 1.0000001) throw new Error(`target weights exceed 1 on ${date}`);
        const codes = new Set([...holdings.keys(), ...target.keys()]);
        for (const code of codes) {
          const bar = prices.get(code); if (!bar) continue;
          const rule = rules.get(`${code}|${date}`) || { tradable: true, limit_up: false, limit_down: false };
          const currentShares = holdings.get(code) || 0;
          // 目标权重按成交价和买入费用预留现金，默认不允许隐含融资。
          const buyCostFactor = 1 + fees.slippage_rate + fees.commission_rate + fees.transfer_fee_rate;
          const desiredShares = (target.get(code) || 0) * equity / bar.close / buyCostFactor;
          let delta = desiredShares - currentShares;
          if (!rule.tradable || (delta > 0 && rule.limit_up) || (delta < 0 && rule.limit_down)) delta = 0;
          if (Math.abs(delta) < 1e-12) continue;
          const side = delta > 0 ? "buy" : "sell";
          const referenceValue = Math.abs(delta * bar.close);
          const executionPrice = bar.close * (1 + (side === "buy" ? 1 : -1) * fees.slippage_rate);
          const tradeValue = delta * executionPrice;
          const commission = referenceValue * fees.commission_rate;
          const stampDuty = side === "sell" ? referenceValue * fees.stamp_duty_rate : 0;
          const transferFee = referenceValue * fees.transfer_fee_rate;
          const totalFee = commission + stampDuty + transferFee;
          cash -= tradeValue + totalFee;
          if (cash < -1e-8 && input.allow_margin !== true) throw new Error(`trade requires margin on ${date} ${code}`);
          holdings.set(code, currentShares + delta);
          trades.push({ date, code, side, shares: delta, reference_price: bar.close, execution_price: executionPrice, trade_value: tradeValue, commission, stamp_duty: stampDuty, transfer_fee: transferFee, total_fee: totalFee, constrained: false });
        }
      }
      let equityClose = cash;
      for (const [code, shares] of holdings) if (prices.get(code)) equityClose += shares * prices.get(code).close;
      nav = equityClose / initialCash;
      navRows.push({ date, nav, equity: equityClose, cash, holdings: Object.fromEntries(holdings) });
    }
    const result = { metrics: metrics(navRows, trades, initialCash), nav: navRows, trades, fees, initial_cash: initialCash, benchmark: input.benchmark || null };
    return successEnvelope({ endpoint: "quant.backtest", tier: "local", source: "data-lake", data: result, startedAt, evidence: { as_of: dates.at(-1), parameters: { initial_cash: initialCash, fees, signal_count: (input.signals || []).length }, formula_versions: { backtest: "quant-backtest@1" }, data_status: "open-licensed" }, meta: { dates: dates.length, codes: new Set((input.bars || []).map((x) => x.code)).size } });
  } catch (err) {
    return errorEnvelope({ endpoint: "quant.backtest", tier: "local", source: "data-lake", error: { code: "BACKTEST_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: { initial_cash: input.initial_cash, fees: input.fees || null } } });
  }
}

module.exports = { TRADING_DAYS_PER_YEAR, validateFees, backtest };
