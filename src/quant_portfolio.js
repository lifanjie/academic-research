"use strict";

const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const PORTFOLIO_VERSION = "quant-portfolio@1";
function finite(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
function normalize(xs) { const total = xs.reduce((a, b) => a + b, 0); return total > 0 ? xs.map((x) => x / total) : xs.map(() => 0); }
function capWeights(weights, maxWeight) {
  const capped = weights.slice(); let guard = 0;
  while (guard++ < 100) {
    let excess = 0; let room = 0;
    for (let i = 0; i < capped.length; i += 1) { if (capped[i] > maxWeight) { excess += capped[i] - maxWeight; capped[i] = maxWeight; } else room += Math.max(maxWeight - capped[i], 0); }
    if (excess <= 1e-12 || room <= 1e-12) break;
    for (let i = 0; i < capped.length; i += 1) if (capped[i] < maxWeight) capped[i] += excess * (maxWeight - capped[i]) / room;
  }
  return normalize(capped);
}
function applySectorCaps(assets, weights, sectorMax) {
  const out = weights.slice(); const sectors = new Map();
  for (let i = 0; i < assets.length; i += 1) { const s = assets[i].sector || "__unknown__"; if (!sectors.has(s)) sectors.set(s, []); sectors.get(s).push(i); }
  let excess = 0;
  for (const [sector, indexes] of sectors) { const total = indexes.reduce((a, i) => a + out[i], 0); if (total > sectorMax) { const scale = sectorMax / total; for (const i of indexes) out[i] *= scale; excess += total - sectorMax; } }
  const eligible = Array.from(sectors.entries()).filter(([sector, indexes]) => indexes.reduce((a, i) => a + out[i], 0) < sectorMax - 1e-12).flatMap(([, indexes]) => indexes);
  if (excess > 0 && eligible.length) { const each = excess / eligible.length; for (const i of eligible) out[i] += each; }
  return normalize(out);
}
function allocatePortfolio(input = {}) {
  const startedAt = startTimer();
  try {
    const assets = Array.isArray(input.assets) ? input.assets.filter((x) => x && x.code) : [];
    if (!assets.length) throw new Error("assets must contain at least one code");
    const method = input.method || "equal_weight"; const maxWeight = finite(input.max_weight ?? input.maxWeight) ?? 1; const sectorMax = finite(input.sector_max ?? input.sectorMax);
    if (maxWeight <= 0 || maxWeight > 1) throw new Error("max_weight must be in (0,1]");
    let raw;
    if (method === "equal_weight") raw = assets.map(() => 1);
    else if (method === "inverse_volatility") raw = assets.map((x) => { const v = finite(x.volatility); return v && v > 0 ? 1 / v : 0; });
    else if (method === "risk_budget") raw = assets.map((x) => finite((input.risk_budget || {})[x.code]) || 0);
    else throw new Error("method must be equal_weight, inverse_volatility or risk_budget");
    if (!raw.some((x) => x > 0)) throw new Error("no asset has a positive allocation input");
    let weights = capWeights(normalize(raw), maxWeight); if (sectorMax !== undefined && sectorMax !== null) { if (sectorMax <= 0 || sectorMax > 1) throw new Error("sector_max must be in (0,1]"); weights = applySectorCaps(assets, weights, sectorMax); }
    const result = assets.map((asset, i) => ({ code: String(asset.code).toLowerCase(), sector: asset.sector || null, volatility: finite(asset.volatility), weight: weights[i] }));
    const total = result.reduce((a, x) => a + x.weight, 0); const sectorTotals = {};
    for (const row of result) sectorTotals[row.sector || "__unknown__"] = (sectorTotals[row.sector || "__unknown__"] || 0) + row.weight;
    const diagnostics = { weight_sum: total, max_weight: Math.max(...result.map((x) => x.weight)), sector_totals: sectorTotals, constraints: { max_weight: maxWeight, sector_max: sectorMax ?? null } };
    return successEnvelope({ endpoint: "quant.portfolio", tier: "local", source: "data-lake", data: { weights: result, diagnostics, method }, startedAt, evidence: { parameters: { method, max_weight: maxWeight, sector_max: sectorMax ?? null }, formula_versions: { portfolio: PORTFOLIO_VERSION }, data_status: "open-licensed" }, meta: { assets: result.length } });
  } catch (err) { return errorEnvelope({ endpoint: "quant.portfolio", tier: "local", source: "data-lake", error: { code: "PORTFOLIO_ERROR", message: err.message || String(err) }, startedAt }); }
}

module.exports = { PORTFOLIO_VERSION, capWeights, applySectorCaps, allocatePortfolio };
