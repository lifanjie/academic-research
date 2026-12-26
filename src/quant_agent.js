"use strict";

const { listFactors, computeFactors } = require("./quant_factors.js");
const { screenFromLake } = require("./quant_screen.js");
const { backtest } = require("./quant_backtest.js");
const { validateStudy } = require("./quant_validation.js");
const { currentQuantInfo, defaultLakeDir } = require("./quant_lake.js");
const { successEnvelope, errorEnvelope, startTimer } = require("./quant_envelope.js");
const { runTypedQuery, batchTypedQueries, lakeStatus } = require("./quant_query_service.js");

const TOOLS = ["quant_catalog", "quant_status", "quant_query", "quant_fetch", "quant_batch_query", "quant_factor", "quant_screen", "quant_backtest", "quant_validate"];
function quantCatalog() {
  return {
    factors: listFactors(), tools: TOOLS, lake_snapshot: currentQuantInfo(defaultLakeDir())?.snapshot_id || null, read_only: true,
    query_contract: {
      version: "quant-query@1", transports: ["local-cli", "http", "mcp"], arbitrary_sql_over_http: false,
      tools: {
        quant_status: { purpose: "快照、数据集、字段、单位、覆盖率", args: ["snapshot_id", "details"] },
        quant_query: { purpose: "字段化本地只读查询；固定快照、参数绑定、游标分页", args: ["dataset", "fields", "codes", "where", "date_from", "date_to", "order_by", "limit", "cursor", "snapshot_id", "adjust"] },
        quant_batch_query: { purpose: "1-20 个独立只读查询，逐项返回", args: ["queries", "concurrency", "snapshot_id"] },
      },
      empty_vs_missing: "ok=true,data=[] 可能是合法空区间；结合 quant_status/evidence 的覆盖摘要判断历史是否已加载。",
      units: "meta.units 与 meta.columns[].unit；未知单位为 null，不猜。",
    },
  };
}
async function runQuantTool(name, args = {}, context = {}) {
  const startedAt = startTimer(); const tool = String(name || "");
  try {
    if (tool === "quant_catalog") return successEnvelope({ endpoint: tool, tier: "local", source: "config/quant_factors.json", data: quantCatalog(), startedAt, evidence: { parameters: args, data_status: "open-licensed" }, meta: { read_only: true } });
    if (tool === "quant_status") return lakeStatus(args, context);
    if (tool === "quant_query") return runTypedQuery(args, context);
    if (tool === "quant_batch_query") return batchTypedQueries(args, context);
    if (tool === "quant_factor") return computeFactors(args);
    if (tool === "quant_screen") return screenFromLake({ ...args, lakeDir: context.lakeDir || args.lakeDir || defaultLakeDir() });
    if (tool === "quant_backtest") return backtest(args);
    if (tool === "quant_validate") return validateStudy(args);
    if (tool === "quant_fetch") {
      const dataset = String(args.dataset || "");
      const allowed = ["bars_daily_raw", "valuation_daily", "fundamentals_pit", "events", "index_membership", "trade_calendar", "instruments"];
      if (!allowed.includes(dataset)) throw new Error(`dataset must be one of ${allowed.join(", ")}`);
      const result = await runTypedQuery({ ...args, dataset, limit: Math.min(Math.max(Number(args.limit) || 100, 1), 1000) }, context);
      if (result.ok) result.endpoint = tool;
      return result;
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
