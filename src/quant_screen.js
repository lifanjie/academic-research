"use strict";

const crypto = require("crypto");
const { queryQuantDb, currentQuantInfo, defaultLakeDir } = require("./quant_lake.js");
const { computeFactors } = require("./quant_factors.js");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

function stableHash(value) { return crypto.createHash("sha256").update(JSON.stringify(value, Object.keys(value || {}).sort())).digest("hex"); }
function compare(value, op, target) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return false;
  const x = Number(value); const y = Number(target);
  if (!Number.isFinite(y)) throw new Error(`condition target must be numeric: ${target}`);
  if (op === ">") return x > y;
  if (op === ">=") return x >= y;
  if (op === "<") return x < y;
  if (op === "<=") return x <= y;
  if (op === "=") return x === y;
  if (op === "!=") return x !== y;
  throw new Error(`unsupported operator: ${op}`);
}
function parseCondition(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  return String(value).split(",").filter(Boolean).map((part) => {
    const m = /^([A-Za-z0-9_]+)\s*(>=|<=|!=|=|>|<)\s*(-?(?:\d+\.?\d*|\.\d+))$/.exec(part.trim());
    if (!m) throw new Error(`invalid condition: ${part}`);
    return { factor: m[1], op: m[2], value: Number(m[3]) };
  });
}
function parseSort(value) {
  if (!value) return { factor: null, direction: "desc" };
  const m = /^([A-Za-z0-9_]+)(?::(asc|desc))?$/.exec(String(value).trim());
  if (!m) throw new Error(`invalid sort: ${value}`);
  return { factor: m[1], direction: m[2] || "desc" };
}
function safeDate(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null; }
function sqlDate(date) { return `DATE '${date}'`; }

async function loadRows(lakeDir, asOf, universe) {
  const date = safeDate(asOf);
  if (!date) throw new Error("as_of must be YYYY-MM-DD");
  const bars = await queryQuantDb(lakeDir, `SELECT * FROM bars_daily_raw WHERE trade_date <= ${sqlDate(date)} ORDER BY code, trade_date`, {});
  const valuation = await queryQuantDb(lakeDir, `SELECT * FROM valuation_daily WHERE trade_date <= ${sqlDate(date)} ORDER BY code, trade_date`, {});
  const fundamentals = await queryQuantDb(lakeDir, `SELECT * FROM fundamentals_pit WHERE announcement_date IS NOT NULL AND announcement_date <= ${sqlDate(date)} ORDER BY code, report_period`, {});
  const events = await queryQuantDb(lakeDir, `SELECT * FROM events WHERE event_date <= ${sqlDate(date)} ORDER BY code, event_date`, {});
  const codes = new Set();
  if (!universe || universe === "all") {
    for (const r of bars.rows) if (r.code) codes.add(r.code);
  } else if (String(universe).startsWith("index:")) {
    const indexCode = String(universe).slice("index:".length).trim();
    const membership = await queryQuantDb(lakeDir, `SELECT code FROM index_membership WHERE index_code = '${indexCode.replace(/'/g, "''")}' AND snapshot_date <= ${sqlDate(date)} QUALIFY ROW_NUMBER() OVER (PARTITION BY code ORDER BY snapshot_date DESC) = 1`, {});
    for (const r of membership.rows) if (r.code) codes.add(r.code);
  } else if (String(universe).startsWith("codes:")) {
    for (const code of String(universe).slice("codes:".length).split(",")) if (code.trim()) codes.add(code.trim().toLowerCase());
  } else throw new Error("universe must be all, index:<code>, or codes:<comma-separated>");
  return { bars: bars.rows, valuation: valuation.rows, fundamentals: fundamentals.rows, events: events.rows, codes: Array.from(codes).sort() };
}

function screenRows({ rows, as_of, universe = "all", factorNames, conditions = [], sort, limit = 100 } = {}) {
  const startedAt = startTimer();
  const parsedConditions = parseCondition(conditions);
  const parsedSort = parseSort(sort);
  const requested = Array.from(new Set([...parsedConditions.map((x) => x.factor), parsedSort.factor, ...(factorNames || [])].filter(Boolean)));
  const factors = computeFactors({ ...rows, as_of, codes: rows.codes, factorNames: requested.length ? requested : undefined });
  if (!factors.ok) return factors;
  const byCode = new Map();
  for (const row of factors.data) { if (!byCode.has(row.code)) byCode.set(row.code, {}); byCode.get(row.code)[row.factor] = row.value; }
  const candidates = [];
  for (const code of rows.codes || []) {
    const values = byCode.get(code) || {};
    const passed = parsedConditions.every((c) => compare(values[c.factor], c.op, c.value));
    if (!passed) continue;
    candidates.push({ code, factors: values, filter: { conditions: parsedConditions, passed: true } });
  }
  if (parsedSort.factor) candidates.sort((a, b) => {
    const av = a.factors[parsedSort.factor]; const bv = b.factors[parsedSort.factor];
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return parsedSort.direction === "asc" ? av - bv : bv - av;
  });
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 5000) : 100;
  const params = { as_of, universe, factorNames: requested, conditions: parsedConditions, sort: parsedSort, limit: n };
  return successEnvelope({ endpoint: "quant.screen", tier: "local", source: "data-lake", data: candidates.slice(0, n), startedAt, evidence: { as_of, parameters: params, query_hash: stableHash(params), data_status: "open-licensed" }, meta: { universe, scanned: rows.codes.length, returned: Math.min(candidates.length, n), total_passed: candidates.length } });
}

async function screenFromLake(options = {}) {
  const startedAt = startTimer();
  try {
    const lakeDir = options.lakeDir || defaultLakeDir();
    const rows = await loadRows(lakeDir, options.as_of, options.universe || "all");
    const result = screenRows({ ...options, conditions: options.conditions || options.where || [], rows });
    if (result.evidence) result.evidence.dataset_versions = currentQuantInfo(lakeDir)?.snapshot_id ? { snapshot_id: currentQuantInfo(lakeDir).snapshot_id } : {};
    return result;
  } catch (err) {
    return errorEnvelope({ endpoint: "quant.screen", tier: "local", source: "data-lake", error: { code: "SCREEN_ERROR", message: err.message || String(err) }, startedAt, evidence: { as_of: options.as_of || null, parameters: options } });
  }
}

module.exports = { parseCondition, parseSort, screenRows, screenFromLake, loadRows };
