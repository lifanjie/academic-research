"use strict";

const fs = require("fs");
const path = require("path");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope");

const ROOT = path.resolve(__dirname, "..");
const CATALOG_PATH = path.join(ROOT, "config", "quant_factors.json");
const CATALOG = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
const FORMULA_VERSION = "quant-factors@1";

function factorDefinitions() { return CATALOG.factors.map((x) => ({ ...x, inputs: [...x.inputs] })); }
function listFactors(filters = {}) {
  const domain = filters.domain ? String(filters.domain) : null;
  const q = filters.q ? String(filters.q).toLowerCase() : null;
  return factorDefinitions().filter((x) => (!domain || x.domain === domain) && (!q || `${x.id} ${x.name} ${x.formula}`.toLowerCase().includes(q)));
}
function dateValue(v) { const d = new Date(v); return Number.isFinite(d.getTime()) ? d : null; }
function dayString(v) { const d = dateValue(v); return d ? d.toISOString().slice(0, 10) : null; }
function asOfDate(v) { return dateValue(v || new Date()); }
function rowsBefore(rows, asOf) { return (rows || []).filter((r) => { const d = dateValue(r.trade_date || r.date || r.event_date || r.report_period || r.period); return d && d <= asOf; }); }
function groupBy(rows, field = "code") {
  const out = new Map();
  for (const row of rows || []) { const key = row[field]; if (!key) continue; if (!out.has(key)) out.set(key, []); out.get(key).push(row); }
  return out;
}
function finite(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
function stddev(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}
function latestByDate(rows, dateFields = ["trade_date", "date", "announcement_date", "report_period"]) {
  return [...rows].sort((a, b) => {
    const ad = dateValue(dateFields.map((f) => a[f]).find(Boolean)) || new Date(0);
    const bd = dateValue(dateFields.map((f) => b[f]).find(Boolean)) || new Date(0);
    return bd - ad;
  })[0] || null;
}
function result(code, factor, value, asOf, extra = {}) {
  return { code, factor, value: value === undefined ? null : value, as_of: dayString(asOf), formula_version: FORMULA_VERSION, ...extra };
}

function computeFactors(input = {}) {
  const startedAt = startTimer();
  const asOf = asOfDate(input.as_of || input.asOf);
  if (!asOf) return errorEnvelope({ endpoint: "quant.factor", error: { code: "INVALID_AS_OF", message: "as_of must be a valid date" }, startedAt });
  const requested = input.factorNames || input.factors || CATALOG.factors.map((x) => x.id);
  const definitions = listFactors();
  const unknown = requested.filter((id) => !definitions.some((x) => x.id === id));
  if (unknown.length) return errorEnvelope({ endpoint: "quant.factor", error: { code: "UNKNOWN_FACTOR", message: `unknown factors: ${unknown.join(",")}` }, startedAt, evidence: { as_of: dayString(asOf), parameters: input } });
  const bars = rowsBefore(input.bars_daily_raw || input.bars || [], asOf).sort((a, b) => String(a.trade_date).localeCompare(String(b.trade_date)));
  const codes = input.codes || Array.from(new Set([
    ...bars.map((r) => r.code), ...(input.valuation_daily || []).map((r) => r.code), ...(input.fundamentals_pit || []).map((r) => r.code), ...(input.events || []).map((r) => r.code),
  ].filter(Boolean)));
  const barsByCode = groupBy(bars);
  const valuationByCode = groupBy(rowsBefore(input.valuation_daily || [], asOf));
  const fundamentalByCode = groupBy((input.fundamentals_pit || []).filter((r) => {
    const announcement = dateValue(r.announcement_date);
    return announcement && announcement <= asOf;
  }));
  const flowByCode = groupBy(rowsBefore(input.fundFlow || input.fund_flow || [], asOf));
  const eventRows = rowsBefore(input.events || [], asOf);
  const eventByCode = groupBy(eventRows);
  const output = [];
  for (const code of codes) {
    const series = (barsByCode.get(code) || []).filter((r) => finite(r.close) !== null);
    const closes = series.map((r) => finite(r.close));
    const volumes = series.map((r) => finite(r.volume)).filter((x) => x !== null);
    const returns = closes.slice(1).map((v, i) => closes[i] > 0 ? v / closes[i] - 1 : null).filter((x) => x !== null);
    const valuation = valuationByCode.get(code) || [];
    const fundamentals = fundamentalByCode.get(code) || [];
    const flow = flowByCode.get(code) || [];
    const events = eventByCode.get(code) || [];
    const latestValuation = latestByDate(valuation, ["trade_date"]);
    const pe = valuation.filter((r) => /pe|市盈率/i.test(String(r.indicator || ""))).sort((a, b) => String(b.trade_date).localeCompare(String(a.trade_date)))[0];
    const pb = valuation.filter((r) => /pb|市净率/i.test(String(r.indicator || ""))).sort((a, b) => String(b.trade_date).localeCompare(String(a.trade_date)))[0];
    const roe = fundamentals.filter((r) => /roe|净资产收益率/i.test(String(r.metric || ""))).sort((a, b) => String(b.report_period).localeCompare(String(a.report_period)))[0];
    const latestFlow = latestByDate(flow, ["trade_date", "date"]);
    const factorValues = {
      momentum_5d: closes.length > 5 ? (closes.at(-1) / closes.at(-6) - 1) * 100 : null,
      momentum_20d: closes.length > 20 ? (closes.at(-1) / closes.at(-21) - 1) * 100 : null,
      volatility_20d: returns.length >= 2 ? stddev(returns.slice(-20)) * Math.sqrt(252) * 100 : null,
      avg_volume_20d: volumes.length ? mean(volumes.slice(-20)) : null,
      turnover_rate_latest: series.length ? finite(series.at(-1).turnover_rate) : null,
      pe_ttm_latest: pe ? finite(pe.value) : null,
      pb_latest: pb ? finite(pb.value) : null,
      roe_latest_pit: roe ? finite(roe.value) : null,
      main_net_flow_latest: latestFlow ? finite(latestFlow.net_amount ?? latestFlow.net ?? latestFlow.main_net) : null,
      event_risk_20d: events.filter((r) => ["suspension", "limit_down", "restricted_release"].includes(r.event_type) && (asOf - dateValue(r.event_date)) / 86400000 <= 20).length,
    };
    for (const factor of requested) output.push(result(code, factor, factorValues[factor], asOf, { source: "data-lake", inputs: definitions.find((x) => x.id === factor).inputs }));
  }
  return successEnvelope({ endpoint: "quant.factor", tier: "local", source: "data-lake", data: output, startedAt, evidence: { as_of: dayString(asOf), parameters: input, formula_versions: { all: FORMULA_VERSION }, data_status: "open-licensed" }, meta: { factors: requested, codes: codes.length, warnings: [] } });
}

module.exports = { FORMULA_VERSION, CATALOG_PATH, factorDefinitions, listFactors, computeFactors };
