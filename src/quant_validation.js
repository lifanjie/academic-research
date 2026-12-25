"use strict";

const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const VALIDATION_VERSION = "quant-validation@1";
function dateOnly(v) { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null; }
function mean(xs) { return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; }
function wilsonLower(successes, n, z = 1.96) {
  if (!n) return null;
  const p = successes / n; const den = 1 + z * z / n; const center = p + z * z / (2 * n); const spread = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n);
  return (center - spread) / den;
}
function splitByDate(rows, splitDate) {
  const split = dateOnly(splitDate); if (!split) throw new Error("split_date must be YYYY-MM-DD");
  return { in_sample: (rows || []).filter((r) => dateOnly(r.date || r.trade_date) && dateOnly(r.date || r.trade_date) < split), out_sample: (rows || []).filter((r) => dateOnly(r.date || r.trade_date) && dateOnly(r.date || r.trade_date) >= split) };
}
function summarize(rows) {
  const returns = rows.map((r) => Number(r.return ?? r.forward_return ?? r.value)).filter(Number.isFinite);
  const wins = returns.filter((x) => x > 0).length;
  return { n: returns.length, mean_return: mean(returns), win_rate: returns.length ? wins / returns.length : null, win_rate_ci_lower: wilsonLower(wins, returns.length), positive: returns.length ? mean(returns) > 0 : null };
}
function leakageChecks(input) {
  const asOf = dateOnly(input.as_of); const issues = [];
  if (!asOf) issues.push({ code: "INVALID_AS_OF", message: "as_of must be YYYY-MM-DD" });
  for (const row of input.signals || []) if (asOf && dateOnly(row.date || row.trade_date) > asOf) issues.push({ code: "FUTURE_SIGNAL", message: `signal after as_of: ${row.date || row.trade_date}` });
  for (const row of input.fundamentals || input.fundamentals_pit || []) {
    if (asOf && row.announcement_date && dateOnly(row.announcement_date) > asOf) issues.push({ code: "FUTURE_FUNDAMENTAL", message: `fundamental announcement after as_of: ${row.announcement_date}` });
    if (row.announcement_date === null || row.announcement_date === undefined) issues.push({ code: "MISSING_ANNOUNCEMENT_DATE", message: "fundamental without announcement_date is excluded from PIT" });
  }
  return issues;
}
function validateStudy(input = {}) {
  const startedAt = startTimer();
  try {
    const issues = leakageChecks(input); const split = splitByDate(input.observations || input.returns || [], input.split_date);
    const inSummary = summarize(split.in_sample); const outSummary = summarize(split.out_sample);
    const minSamples = Number.isInteger(input.min_samples) && input.min_samples > 0 ? input.min_samples : 30;
    const warnings = [];
    if (inSummary.n < minSamples || outSummary.n < minSamples) warnings.push({ code: "INSUFFICIENT_SAMPLE", message: `requires ${minSamples} observations in each split` });
    if (input.fees_explicit !== true) issues.push({ code: "FEES_NOT_EXPLICIT", message: "transaction costs must be explicit" });
    const directionConsistent = inSummary.positive !== null && outSummary.positive !== null && inSummary.positive === outSummary.positive;
    if (!directionConsistent && inSummary.n && outSummary.n) warnings.push({ code: "OUT_OF_SAMPLE_DIRECTION_MISMATCH", message: "in-sample and out-of-sample mean returns have different directions" });
    if (outSummary.win_rate_ci_lower !== null && outSummary.win_rate_ci_lower <= 0) warnings.push({ code: "CI_LOWER_NOT_POSITIVE", message: "out-of-sample win-rate confidence lower bound is not positive" });
    const status = issues.length ? "blocked" : (warnings.length ? "insufficient_or_warn" : "pass");
    return successEnvelope({ endpoint: "quant.validate", tier: "local", source: "data-lake", data: { status, in_sample: inSummary, out_sample: outSummary, direction_consistent: directionConsistent, issues, warnings, validation_version: VALIDATION_VERSION }, startedAt, evidence: { as_of: input.as_of || null, parameters: { split_date: input.split_date, min_samples: minSamples, fees_explicit: input.fees_explicit === true }, formula_versions: { validation: VALIDATION_VERSION }, data_status: "open-licensed" }, meta: { accepted: status === "pass" } });
  } catch (err) {
    return errorEnvelope({ endpoint: "quant.validate", tier: "local", source: "data-lake", error: { code: "VALIDATION_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: input } });
  }
}

function walkForward(rows, options = {}) {
  const sorted = [...(rows || [])].sort((a, b) => String(a.date || a.trade_date).localeCompare(String(b.date || b.trade_date)));
  const trainSize = Number.isInteger(options.train_size) ? options.train_size : 60; const testSize = Number.isInteger(options.test_size) ? options.test_size : 20; const step = Number.isInteger(options.step) ? options.step : testSize;
  const folds = [];
  for (let start = 0; start + trainSize + testSize <= sorted.length; start += step) folds.push({ train: sorted.slice(start, start + trainSize), test: sorted.slice(start + trainSize, start + trainSize + testSize), train_start: dateOnly(sorted[start].date || sorted[start].trade_date), test_start: dateOnly(sorted[start + trainSize].date || sorted[start + trainSize].trade_date) });
  return folds;
}

module.exports = { VALIDATION_VERSION, wilsonLower, splitByDate, summarize, leakageChecks, validateStudy, walkForward };
