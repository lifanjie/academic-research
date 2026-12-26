"use strict";

const crypto = require("crypto");
const { currentQuantInfo, defaultLakeDir } = require("./quant_lake.js");
const { getQuantQueryService } = require("./quant_query_service.js");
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
  // 下推到 DuckDB 连接池：只读取因子所需窗口/标的，不再把全市场全历史整表搬进 Node。
  const lookbackDays = 800;
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - lookbackDays);
  const windowStart = d.toISOString().slice(0, 10);
  const service = getQuantQueryService({ lakeDir });
  const query = async (sql) => (await service.runSql(null, sql, [])).result.rows;
  const codes = new Set();
  const codeFilter = () => codes.size ? ` AND code IN (${Array.from(codes).map((c) => `'${String(c).replace(/'/g, "''")}'`).join(", ")})` : "";
  if (!universe || universe === "all") {
    const rows = await query(`SELECT DISTINCT code FROM bars_daily_raw WHERE trade_date BETWEEN ${sqlDate(windowStart)} AND ${sqlDate(date)}`);
    for (const r of rows) if (r.code) codes.add(r.code);
  } else if (String(universe).startsWith("index:")) {
    const indexCode = String(universe).slice("index:".length).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(indexCode)) throw new Error("index code must be alphanumeric");
    const membership = await query(`SELECT code FROM index_membership WHERE index_code = '${indexCode}' AND snapshot_date <= ${sqlDate(date)} QUALIFY ROW_NUMBER() OVER (PARTITION BY code ORDER BY snapshot_date DESC) = 1`);
    for (const r of membership) if (r.code) codes.add(String(r.code).toLowerCase());
  } else if (String(universe).startsWith("codes:")) {
    for (const code of String(universe).slice("codes:".length).split(",")) {
      const c = code.trim().toLowerCase();
      if (c) { if (!/^(sh|sz|bj)\d{6}$/.test(c)) throw new Error(`invalid code: ${c}`); codes.add(c); }
    }
  } else throw new Error("universe must be all, index:<code>, or codes:<comma-separated>");
  if (!codes.size) return { bars: [], valuation: [], fundamentals: [], events: [], codes: [] };
  const filter = codeFilter();
  const bars = await query(`SELECT * FROM bars_daily_raw WHERE trade_date BETWEEN ${sqlDate(windowStart)} AND ${sqlDate(date)}${filter} ORDER BY code, trade_date`);
  const valuation = await query(`SELECT * FROM valuation_daily WHERE trade_date BETWEEN ${sqlDate(windowStart)} AND ${sqlDate(date)}${filter} ORDER BY code, trade_date`);
  const fundamentals = await query(`SELECT * FROM fundamentals_pit WHERE announcement_date IS NOT NULL AND announcement_date <= ${sqlDate(date)}${filter} ORDER BY code, report_period`);
  const events = await query(`SELECT * FROM events WHERE event_date BETWEEN ${sqlDate(windowStart)} AND ${sqlDate(date)}${filter} ORDER BY code, event_date`);
  return { bars, valuation, fundamentals, events, codes: Array.from(codes).sort() };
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
