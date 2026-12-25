"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const DISCLAIMER = "仅为学术研究数据整理，不构成投资建议。";

function sha256(value) {
  return crypto.createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");
}

function createResearchReport({ research, title = "量化研究报告", lakeSnapshot = null, formulaVersions = {} } = {}) {
  const run = research || { ok: false, error: { code: "MISSING_RESEARCH" } };
  const manifest = {
    manifest_version: 1,
    run_id: `quant-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${sha256(run).slice(0, 12)}`,
    generated_at: new Date().toISOString(),
    title,
    ok: Boolean(run.ok),
    lake_snapshot: lakeSnapshot,
    data_snapshot_hash: sha256({ lakeSnapshot, run: run.data || run.error || null }),
    formula_versions: formulaVersions,
    failure_reasons: run.ok ? [] : [run.error || { code: "RUN_FAILED" }],
    disclaimer: DISCLAIMER,
  };
  const markdown = [
    `# ${title}`,
    "",
    `- run_id: ${manifest.run_id}`,
    `- generated_at: ${manifest.generated_at}`,
    `- ok: ${manifest.ok}`,
    `- lake_snapshot: ${lakeSnapshot || "unknown"}`,
    `- data_snapshot_hash: ${manifest.data_snapshot_hash}`,
    `- formula_versions: ${JSON.stringify(formulaVersions)}`,
    "",
    "## 研究轨迹",
    "",
    "```json",
    JSON.stringify(run.data && run.data.trace ? run.data.trace : run, null, 2),
    "```",
    "",
    "## 失败原因",
    "",
    manifest.failure_reasons.length ? `- ${JSON.stringify(manifest.failure_reasons)}` : "- 无",
    "",
    DISCLAIMER,
    "",
  ].join("\n");
  return { manifest, markdown, json: JSON.stringify({ manifest, research: run }, null, 2) + "\n" };
}

function writeResearchReport(report, outputDir) {
  const dir = path.resolve(outputDir || path.join(__dirname, "..", "reports", "quant"));
  fs.mkdirSync(dir, { recursive: true });
  const base = report.manifest.run_id;
  const jsonPath = path.join(dir, `${base}.json`);
  const mdPath = path.join(dir, `${base}.md`);
  fs.writeFileSync(jsonPath, report.json, "utf8");
  fs.writeFileSync(mdPath, report.markdown, "utf8");
  return { jsonPath, mdPath, manifest: report.manifest };
}

module.exports = { DISCLAIMER, sha256, createResearchReport, writeResearchReport };
