"use strict";

const { listFactors, computeFactors } = require("./quant_factors.js");
const { screenFromLake } = require("./quant_screen.js");
const { backtest } = require("./quant_backtest.js");
const { validateStudy } = require("./quant_validation.js");
const { currentQuantInfo, defaultLakeDir } = require("./quant_lake.js");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");

const TOOLS = ["quant_catalog", "quant_fetch", "quant_factor", "quant_screen", "quant_backtest", "quant_validate"];
function quantCatalog() { return { factors: listFactors(), tools: TOOLS, lake_snapshot: currentQuantInfo(defaultLakeDir())?.snapshot_id || null, read_only: true }; }
async function runQuantTool(name, args = {}, context = {}) {
  const startedAt = startTimer(); const tool = String(name || "");
  try {
    if (tool === "quant_catalog") return successEnvelope({ endpoint: tool, tier: "local", source: "config/quant_factors.json", data: quantCatalog(), startedAt, evidence: { parameters: args, data_status: "open-licensed" }, meta: { read_only: true } });
    if (tool === "quant_factor") return computeFactors(args);
    if (tool === "quant_screen") return screenFromLake({ ...args, lakeDir: context.lakeDir || args.lakeDir || defaultLakeDir() });
    if (tool === "quant_backtest") return backtest(args);
    if (tool === "quant_validate") return validateStudy(args);
    if (tool === "quant_fetch") {
      const dataset = String(args.dataset || "");
      const allowed = ["bars_daily_raw", "valuation_daily", "fundamentals_pit", "events", "index_membership", "trade_calendar", "instruments"];
      if (!allowed.includes(dataset)) throw new Error(`dataset must be one of ${allowed.join(", ")}`);
      const { queryQuantDb } = require("./quant_lake.js");
      const result = await queryQuantDb(context.lakeDir || defaultLakeDir(), `SELECT * FROM ${dataset} LIMIT ${Math.min(Math.max(Number(args.limit) || 100, 1), 5000)}`, {});
      return successEnvelope({ endpoint: tool, tier: "local", source: "data-lake", data: result.rows, startedAt, evidence: { parameters: { dataset, limit: args.limit || 100 }, dataset_versions: { snapshot_id: currentQuantInfo(context.lakeDir || defaultLakeDir())?.snapshot_id || null }, data_status: "open-licensed" }, meta: { columns: result.columns, returned: result.rows.length } });
    }
    throw new Error(`unknown quant tool: ${tool}`);
  } catch (err) { return errorEnvelope({ endpoint: tool || "quant", tier: "local", source: "data-lake", error: { code: "QUANT_TOOL_ERROR", message: err.message || String(err) }, startedAt, evidence: { parameters: args } }); }
}
async function runAgentResearch({ steps = [] } = {}, context = {}) {
  const startedAt = startTimer(); const trace = [];
  if (!Array.isArray(steps) || !steps.length || steps.length > 20) return errorEnvelope({ endpoint: "quant.research", tier: "local", source: "data-lake", error: { code: "INVALID_STEPS", message: "steps must contain 1-20 tool calls" }, startedAt });
  for (const step of steps) { const result = await runQuantTool(step.tool, step.args || {}, context); trace.push({ tool: step.tool, args: step.args || {}, ok: result.ok, endpoint: result.endpoint, evidence: result.evidence, result }); if (!result.ok) break; }
  return successEnvelope({ endpoint: "quant.research", tier: "local", source: "data-lake", data: { trace, completed: trace.every((x) => x.ok), steps: trace.length }, startedAt, evidence: { parameters: { requested_steps: steps.length }, formula_versions: { orchestrator: "quant-agent@1" }, data_status: "open-licensed" }, meta: { trace_length: trace.length } });
}

module.exports = { TOOLS, quantCatalog, runQuantTool, runAgentResearch };
