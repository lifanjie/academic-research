"use strict";

/**
 * P0 覆盖对账：以交易日历 ∩ 证券上市区间为“应有交易日”，以已请求 coverage 与真实 bars 行数区分
 * “尚未抓取”与“抓取后缺失”。不把未回填证券误报成市场数据缺口，也不补零。
 */
const { coverageFor } = require("./quant_backfill.js");

function lowerBound(dates, target) {
  let lo = 0, hi = dates.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] < target) lo = mid + 1; else hi = mid; }
  return lo;
}
function upperBound(dates, target) {
  let lo = 0, hi = dates.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (dates[mid] <= target) lo = mid + 1; else hi = mid; }
  return lo;
}
function countOpenBetween(openDates, start, end) {
  if (!start || !end || start > end) return 0;
  return Math.max(0, upperBound(openDates, end) - lowerBound(openDates, start));
}

/**
 * @param {object} input manifest, instruments[], openDates[] sorted, actualRows[{code,actual,first_date,last_date}], asOf
 */
function reconcileCoverage({ manifest, instruments, openDates, actualRows = [], asOf }) {
  const rawCov = coverageFor(manifest, "bars_daily_raw", "raw");
  const adjCov = coverageFor(manifest, "adj_factors", "adj");
  const actualByCode = new Map(actualRows.map((r) => [r.code, r]));
  const dates = openDates.filter((d) => d <= asOf).sort();
  const rows = [];
  const summary = {
    as_of: asOf, instruments_total: 0, raw_requested_codes: 0, adj_requested_codes: 0,
    not_requested_codes: 0, requested_complete_codes: 0, requested_codes_with_missing_rows: 0,
    requested_codes_with_zero_rows: 0, expected_rows_for_requested: 0, actual_rows_for_requested: 0,
    missing_rows_for_requested: 0,
  };
  for (const inst of instruments || []) {
    if (!inst || inst.security_type !== "stock") continue;
    summary.instruments_total += 1;
    const start = inst.list_date && inst.list_date > "1990-01-01" ? String(inst.list_date).slice(0, 10) : "1990-01-01";
    const delist = inst.delist_date ? String(inst.delist_date).slice(0, 10) : null;
    const end = delist && delist < asOf ? delist : asOf;
    const expected = countOpenBetween(dates, start, end);
    const a = actualByCode.get(inst.code) || { actual: 0, first_date: null, last_date: null };
    const actual = Number(a.actual) || 0;
    const rawEnd = rawCov[inst.code] || null;
    const adjEnd = adjCov[inst.code] || null;
    const rawRequested = Boolean(rawEnd && rawEnd >= asOf);
    const adjRequested = Boolean(adjEnd && adjEnd >= asOf);
    const requested = rawRequested || adjRequested;
    const missing = requested ? Math.max(0, expected - actual) : null;
    const state = !requested ? "not_requested" : (rawRequested && adjRequested
      ? (missing === 0 ? "complete" : (actual === 0 ? "requested_zero_rows" : "requested_with_missing_rows"))
      : "partially_requested");
    if (rawRequested) summary.raw_requested_codes += 1;
    if (adjRequested) summary.adj_requested_codes += 1;
    if (!requested) summary.not_requested_codes += 1;
    else {
      if (rawRequested && adjRequested && missing === 0) summary.requested_complete_codes += 1;
      if (rawRequested && adjRequested && missing > 0) summary.requested_codes_with_missing_rows += 1;
      if (rawRequested && actual === 0) summary.requested_codes_with_zero_rows += 1;
      summary.expected_rows_for_requested += expected;
      summary.actual_rows_for_requested += actual;
      summary.missing_rows_for_requested += missing;
    }
    rows.push({
      code: inst.code, exchange: inst.exchange || null, status: inst.status || null,
      list_date: inst.list_date || null, delist_date: inst.delist_date || null, window_start: start, window_end: end,
      expected_sessions: expected, actual_rows: actual, first_actual_date: a.first_date || null, last_actual_date: a.last_date || null,
      raw_coverage_end: rawEnd, adj_coverage_end: adjEnd, raw_requested: rawRequested, adj_requested: adjRequested,
      missing_rows: missing, state,
    });
  }
  summary.all_codes_complete = summary.instruments_total > 0 && summary.requested_complete_codes === summary.instruments_total;
  summary.status_counts = rows.reduce((m, r) => ((m[r.state] = (m[r.state] || 0) + 1), m), {});
  return { ok: true, summary, codes: rows };
}

module.exports = { lowerBound, upperBound, countOpenBetween, reconcileCoverage };
