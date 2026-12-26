"use strict";

const CONTRACT_VERSION = "academic-research-quant-metrics@1";

function elapsedMs(startedAt) {
  if (typeof startedAt === "bigint") return Math.round(Number(process.hrtime.bigint() - startedAt) / 1e4) / 100;
  if (typeof startedAt === "number") return Math.max(0, Math.round((Number(process.hrtime.bigint()) / 1e6 - startedAt) * 100) / 100);
  return 0;
}

function startTimer() { return process.hrtime.bigint(); }

function provenanceEvidence(input) {
  const x = input || {};
  return {
    contract_version: x.contract_version || CONTRACT_VERSION,
    ...(x.snapshot_id ? { snapshot_id: x.snapshot_id } : {}),
    dataset_versions: x.dataset_versions || {},
    as_of: x.as_of === undefined ? null : x.as_of,
    parameters: x.parameters || {},
    formula_versions: x.formula_versions || {},
    query_hash: x.query_hash || null,
    data_status: x.data_status || "unknown",
  };
}

function successEnvelope({ endpoint, tier = "local", source = null, data = [], startedAt, evidence, meta } = {}) {
  return {
    ok: true, endpoint: String(endpoint || "quant"), tier: String(tier || "local"), elapsed_ms: elapsedMs(startedAt),
    source: source || null, data: data === undefined ? [] : data, evidence: provenanceEvidence(evidence), meta: meta || {},
  };
}

function errorEnvelope({ endpoint, tier = "local", source = null, error, startedAt, evidence, meta } = {}) {
  const e = error || {};
  return {
    ok: false, endpoint: String(endpoint || "quant"), tier: String(tier || "local"), elapsed_ms: elapsedMs(startedAt),
    source: source || null, data: [], evidence: provenanceEvidence(evidence),
    error: { code: e.code || "QUANT_ERROR", message: e.message || String(e) }, meta: meta || {},
  };
}

module.exports = { CONTRACT_VERSION, startTimer, elapsedMs, provenanceEvidence, successEnvelope, errorEnvelope };
