"use strict";

const fs = require("fs");
const path = require("path");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const ROOT = path.resolve(__dirname, "..");
const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "quant_enhanced_features.json"), "utf8"));
const ENHANCED_VERSION = "quant-enhanced@1";
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function date(v) { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null; }
function checkLicensed(rows) { const invalid = (rows || []).filter((r) => r && (r.authorization !== "open-licensed" || !String(r.authorization_ref || "").trim())); return { ok: invalid.length === 0, invalid_rows: invalid.length }; }
function deriveL2Features(rows = []) {
  const byKey = new Map();
  for (const r of rows) { const code = String(r.code || "").toLowerCase(); const d = date(r.date || r.trade_date || r.time); if (!code || !d) continue; const key = `${code}|${d}`; const x = byKey.get(key) || { code, date: d, buy_amount: 0, sell_amount: 0, net_amount: 0, rows: 0 }; const buy = num(r.buy_amount ?? r.buy ?? r.buy_value); const sell = num(r.sell_amount ?? r.sell ?? r.sell_value); x.buy_amount += buy; x.sell_amount += sell; x.net_amount += buy - sell; x.rows += 1; byKey.set(key, x); }
  return Array.from(byKey.values()).map((x) => ({ ...x, buy_sell_ratio: x.buy_amount / Math.max(x.sell_amount, 1e-9), feature_version: ENHANCED_VERSION }));
}
function deriveLhbFeatures(rows = []) {
  const byKey = new Map();
  for (const r of rows) { const code = String(r.code || r.stock_code || "").toLowerCase(); const d = date(r.date || r.trade_date); if (!code || !d) continue; const key = `${code}|${d}`; const x = byKey.get(key) || { code, date: d, buy_amount: 0, sell_amount: 0, seat_rows: 0 }; x.buy_amount += num(r.buy_amount ?? r.buy ?? r.buy_value); x.sell_amount += num(r.sell_amount ?? r.sell ?? r.sell_value); x.seat_rows += 1; byKey.set(key, x); }
  return Array.from(byKey.values()).map((x) => ({ ...x, net_buy: x.buy_amount - x.sell_amount, feature_version: ENHANCED_VERSION }));
}
function buildEnhanced(input = {}) {
  const startedAt = startTimer();
  try {
    const l2Rows = [...(input.bigOrder || []), ...(input.bigOrderHistory || []), ...(input.bigOrderFlow || []), ...(input.bigOrderFlowFull || [])];
    const lhbRows = [...(input.lhb || []), ...(input.lhbSeats || []), ...(input.lhbDetail || [])];
    const license = { l2: checkLicensed(l2Rows), lhb: checkLicensed(lhbRows) };
    if (!license.l2.ok || !license.lhb.ok) throw new Error(`open-licensed provenance required for enhanced features: l2_invalid=${license.l2.invalid_rows}, lhb_invalid=${license.lhb.invalid_rows}`);
    return successEnvelope({ endpoint: "quant.enhanced", tier: "local", source: "data-lake", data: { l2: deriveL2Features(l2Rows), lhb: deriveLhbFeatures(lhbRows), blocked_capabilities: CONFIG.blocked_capabilities }, startedAt, evidence: { parameters: { l2_rows: l2Rows.length, lhb_rows: lhbRows.length }, formula_versions: { enhanced: ENHANCED_VERSION }, data_status: "open-licensed" }, meta: { license, blocked_capabilities: CONFIG.blocked_capabilities } });
  } catch (err) { return errorEnvelope({ endpoint: "quant.enhanced", tier: "local", source: "data-lake", error: { code: "ENHANCED_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: { blocked_capabilities: CONFIG.blocked_capabilities } } }); }
}

module.exports = { ENHANCED_VERSION, CONFIG, checkLicensed, deriveL2Features, deriveLhbFeatures, buildEnhanced };
