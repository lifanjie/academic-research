"use strict";

const crypto = require("crypto");
const { backtest } = require("./quant_backtest.js");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const BATCH_VERSION = "quant-batch@1";
function hash(v) { return crypto.createHash("sha256").update(JSON.stringify(v)).digest("hex"); }
function normalizeCodes(codes, max = 1000) { const out = Array.from(new Set((codes || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))); if (!out.length || out.length > max) throw new Error(`codes must contain 1-${max} unique values`); return out; }
function rowsForCodes(rows, codes, dateField = "trade_date") {
  const wanted = new Set(codes); return (rows || []).filter((r) => wanted.has(String(r.code || "").toLowerCase()) && (!r[dateField] || r[dateField]));
}
function batchRows({ rows = [], codes, limit = 1000, endpoint = "quant.market_kline", dateField = "trade_date" } = {}) {
  const startedAt = startTimer();
  try { const normalized = normalizeCodes(codes, limit); const data = rowsForCodes(rows, normalized, dateField); return successEnvelope({ endpoint, tier: "local", source: "data-lake", data, startedAt, evidence: { parameters: { codes: normalized, limit }, query_hash: hash({ endpoint, codes: normalized, rows: data.length }), data_status: "open-licensed", formula_versions: { batch: BATCH_VERSION } }, meta: { requested_codes: normalized.length, returned_rows: data.length } }); }
  catch (err) { return errorEnvelope({ endpoint, tier: "local", source: "data-lake", error: { code: "BATCH_ERROR", message: err.message || String(err) }, startedAt }); }
}
async function runWithConcurrency(items, worker, concurrency, timeoutMs) {
  const out = new Array(items.length); let cursor = 0;
  async function runner() {
    for (;;) {
      const index = cursor++; if (index >= items.length) return;
      let timer;
      try {
        out[index] = await new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(new Error("BATCH_TIMEOUT")), timeoutMs);
          Promise.resolve().then(() => worker(items[index], index)).then(resolve, reject);
        });
      } catch (err) { out[index] = { ok: false, error: { code: err.message === "BATCH_TIMEOUT" ? "BATCH_TIMEOUT" : "BATCH_JOB_ERROR", message: err.message || String(err) } }; }
      finally { if (timer) clearTimeout(timer); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runner())); return out;
}
async function batchBacktest({ jobs, concurrency = 4, timeout_ms = 30000 } = {}) {
  const startedAt = startTimer();
  try {
    if (!Array.isArray(jobs) || !jobs.length || jobs.length > 100) throw new Error("jobs must contain 1-100 items");
    const c = Number.isInteger(concurrency) && concurrency > 0 ? Math.min(concurrency, 16) : 4;
    const t = Number.isInteger(timeout_ms) && timeout_ms > 0 ? Math.min(timeout_ms, 300000) : 30000;
    const results = await runWithConcurrency(jobs, (job) => backtest(job), c, t);
    const summary = { jobs: jobs.length, succeeded: results.filter((x) => x && x.ok).length, failed: results.filter((x) => !x || !x.ok).length };
    return successEnvelope({ endpoint: "quant.backtest_batch", tier: "local", source: "data-lake", data: results, startedAt, evidence: { parameters: { jobs: jobs.length, concurrency: c, timeout_ms: t }, query_hash: hash(jobs.map((x) => ({ as_of: x.as_of, signal_count: (x.signals || []).length }))), formula_versions: { batch: BATCH_VERSION }, data_status: "open-licensed" }, meta: summary });
  } catch (err) { return errorEnvelope({ endpoint: "quant.backtest_batch", tier: "local", source: "data-lake", error: { code: "BATCH_ERROR", message: err.message || String(err) }, startedAt }); }
}

module.exports = { BATCH_VERSION, normalizeCodes, batchRows, batchBacktest };
