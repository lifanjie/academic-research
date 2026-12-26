#!/usr/bin/env node
"use strict";

const { queryBatch, batchSchema, profileFields } = require("../src/query_batch");

/**
 * academic-research MCP server（零依赖，stdio + Streamable HTTP 共用处理器）。
 *
 * - stdio：newline-delimited JSON-RPC 2.0，stdout 只输出协议消息；
 * - HTTP：由 api/server.js 挂载 POST /mcp（无状态 JSON 响应模式）；
 * - 工具全部只读，不写归档、不访问外部网络；数据为合成样例。
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");

const {
  queryArchiveAsync, catalogPayload, CATEGORIES, fetchProviderData, statusPayload, sourcesPayload, dataDictionaryPayload,
  DataAccessError, API_VERSION,
} = require("../src/data_access");
const { CAPABILITY_IDS } = require("../src/catalog");
const { createCallLogger, DEFAULT_CALL_LOG_PATH } = require("../src/call_log");
const { RealtimeGateway, loadRealtimePolicy } = require("../src/realtime_gateway");
const { TOOLS: QUANT_TOOLS, runQuantTool, runAgentResearch } = require("../src/quant_agent");

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const DEFAULT_DATA_DIR = path.join(ROOT, "data");
const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"];
const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
const SERVER_INFO = { name: "academic-research", version: pkg.version };
const MCP_INSTRUCTIONS = "academic-research 只读数据工具。数据可能包含合成样例（synthetic，data_status=sample）与开放许可来源（open-licensed）；不代表真实行情、财务或新闻，provider 样例取数工具仍返回合成样例。来源、归属与许可信息以每条记录的 source / authorization_ref / attribution 字段为准。query_batch 可按输入顺序批量查询归档和实时数据，并合并重复项。fetch_realtime_data 为实时查询：使用开放许可上游（按 config/realtime_policy.json 与 source_policy.json），短 TTL 缓存 + 同参数在途合并 + 上游并发上限 + 失败时 stale 降级，不写归档、不使用 synthetic 样例；companyProfile 的固定字段可使用持久化缓存。仅为学术研究数据整理，不构成投资建议。不提供写入、聚合或删除工具。";

function realtimeCapabilityIds() {
  try { return Object.keys(loadRealtimePolicy(ROOT).capabilities); } catch (err) { return []; }
}

function toolDefinitions() {
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  return [
    {
      name: "list_capabilities",
      description: "按分类列出数据能力和本实例实时候选源。summary 返回简表，full 包含字段、单位、主键和归档计数。",
      inputSchema: { type: "object", properties: {
        category: { type: "string", enum: CATEGORIES },
        view: { type: "string", enum: ["summary", "full"], default: "full" },
      }, additionalProperties: false },
      annotations: { title: "数据目录", ...readOnly },
    },
    {
      name: "query_archive",
      description: "查询本地归档记录。可筛选能力/来源/数据状态/授权/关键词；默认 latest=true，同一 source+key 只返回最新快照；latest=false 返回全部追加快照。只读。",
      inputSchema: {
        type: "object",
        properties: {
          capability: {
            type: "string",
            enum: CAPABILITY_IDS,
            description: "能力标识；省略时返回全部能力",
          },
          source: { type: "string", description: "按来源过滤，例如 synthetic" },
          data_status: { type: "string", description: "按 data_status 过滤，当前为 sample" },
          authorization: {
            type: "string",
            enum: ["synthetic", "open-licensed"],
            description: "按授权类型过滤",
          },
          q: { type: "string", description: "关键词，匹配 key / source / batch_id / 授权 / data_status / value JSON" },
          latest: {
            type: "boolean",
            default: true,
            description: "true（默认）：同一 source+key 只返回最新快照；false：返回全部快照",
          },
          order: {
            type: "string",
            enum: ["asc", "desc"],
            default: "desc",
            description: "按 archived_at 排序，默认最新在前",
          },
          limit: { type: "integer", minimum: 1, maximum: 500, default: 100 },
          offset: { type: "integer", minimum: 0, default: 0 },
        },
        additionalProperties: false,
      },
      annotations: { title: "查询归档", ...readOnly },
    },
    {
      name: "fetch_provider_data",
      description: "调用当前合规 provider 取数（当前仅 synthetic，不访问外部网络，返回合成样例）。参数按能力不同：quote/kline 用 code/limit/period/count，hot 用 category，lhb 可用 date；精确字段与默认值见 list_capabilities。只读。",
      inputSchema: {
        type: "object",
        properties: {
          capability: { type: "string", enum: CAPABILITY_IDS, description: "要调用的能力" },
          code: { type: "string", description: "股票代码（带市场前缀或 6 位），默认 sh600519" },
          limit: { type: "integer", minimum: 1, maximum: 100, description: "返回行数上限，具体上限由 provider 按能力校验" },
          period: { type: "string", enum: ["day", "week", "month"], description: "kline 周期，默认 day" },
          count: { type: "integer", minimum: 1, maximum: 100, description: "kline 返回条数" },
          category: { type: "string", enum: ["stock", "article", "sector"], description: "hot 榜单类型，默认 stock" },
          date: { type: "string", description: "lhb 上榜日期（YYYY-MM-DD）" },
        },
        required: ["capability"],
        additionalProperties: false,
      },
      annotations: { title: "provider 样例取数", ...readOnly },
    },
    {
      name: "query_batch",
      description: "批量查询 1–20 项归档或实时数据，按输入顺序返回 results，逐项检查 ok。",
      inputSchema: batchSchema,
      annotations: { title: "批量查询", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    {
      name: "fetch_realtime_data",
      description: "实时查询（开放许可上游最新快照；只读、不写归档、不使用 synthetic 样例）。仅支持 config/realtime_policy.json 列出的实时能力。并发策略：短 TTL 内存缓存 + 同参数在途合并（singleflight）+ 上游并发信号量/有界排队（满或超时返回 REALTIME_BUSY）+ 上游失败时在 stale_ms 窗口内返回最近一次成功快照（meta.cache=\"stale\"、meta.stale=true、meta.upstream_error）。params 为能力参数对象（如 {\"code\":\"sh600519\",\"limit\":50}），省略时使用实时策略默认参数。",
      inputSchema: {
        type: "object",
        properties: {
          fields: profileFields,
          capability: { type: "string", enum: realtimeCapabilityIds(), description: "实时能力标识（见 config/realtime_policy.json）" },
          params: {
            type: "object",
            description: "能力参数（字符串/数字/布尔标量），如 code、limit、period、category、date；省略时使用策略默认参数",
            additionalProperties: { type: ["string", "number", "boolean"] },
          },
        },
        required: ["capability"],
        additionalProperties: false,
      },
      annotations: { title: "实时查询（开放许可上游）", readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    {
      name: "get_archive_status",
      description: "查看归档规模、记录结构、来源/授权统计、完整性检查摘要与日志摘要。只读。",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { title: "归档状态", ...readOnly },
    },
    {
      name: "list_sources",
      description: "列出配置的数据源、启用/待授权状态、授权类型、覆盖能力与阻塞项；只读，不访问网络。",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { title: "数据源清单", ...readOnly },
    },
    {
      name: "get_data_dictionary",
      description: "返回机器可读数据字典（记录结构、能力字段、Provider 清单与能力覆盖矩阵）；只读，不访问网络。",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { title: "数据字典", ...readOnly },
    },
    ...[
      ["quant_catalog", "量化能力目录"], ["quant_status", "量化快照与覆盖状态"], ["quant_query", "字段化量化湖只读查询"],
      ["quant_fetch", "量化湖只读取数（兼容入口）"], ["quant_batch_query", "批量本地只读查询"],
      ["quant_factor", "点时因子计算"], ["quant_screen", "量化筛选"],
      ["quant_backtest", "费用显式的只读回测"], ["quant_validate", "研究验证"],
      ["quant_research", "量化研究步骤编排"],
    ].map(([name, title]) => ({
      name,
      description: `${title}，只读，不写归档。`,
      inputSchema: { type: "object", additionalProperties: true },
      annotations: { title, ...readOnly },
    })),
  ];
}

function pickProviderArgs(args) {
  const out = {};
  for (const k of ["code", "limit", "period", "count", "category", "date"]) {
    if (args[k] !== undefined) out[k] = args[k];
  }
  return out;
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id === undefined ? null : id, result };
}

function rpcError(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return { jsonrpc: "2.0", id: id === undefined ? null : id, error };
}

function toolSuccess(payload) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: false,
  };
}

function toolFailure(err) {
  const message = err && err.message ? err.message : String(err);
  const payload = {
    ok: false,
    error: {
      code: err && err.code ? err.code : "TOOL_ERROR",
      message,
    },
  };
  return {
    content: [{ type: "text", text: message }],
    structuredContent: payload,
    isError: true,
  };
}

function createMcpHandler(options) {
  const opts = options || {};
  const dataDir = path.resolve(opts.dataDir || DEFAULT_DATA_DIR);
  const projectRoot = path.resolve(opts.projectRoot || ROOT);
  const tools = toolDefinitions();
  const realtime = opts.realtimeGateway || new RealtimeGateway({
    root: projectRoot,
    sharedCacheDir: process.env.ACADEMIC_REALTIME_CACHE_DIR ?? path.join(projectRoot, ".cache", "realtime"),
    includeExternal: process.env.ACADEMIC_OFFLINE !== "1",
    realtimePolicy: opts.realtimePolicy || undefined,
  });

  async function callTool(name, args) {
    if (name === "list_capabilities") {
      return catalogPayload(dataDir, args, realtime);
    }
    if (name === "query_archive") {
      return await queryArchiveAsync(dataDir, {
        capability: args.capability,
        source: args.source,
        data_status: args.data_status,
        authorization: args.authorization,
        q: args.q,
        latest: args.latest === undefined ? true : args.latest,
        order: args.order === undefined ? "desc" : args.order,
        limit: args.limit === undefined ? 100 : args.limit,
        offset: args.offset === undefined ? 0 : args.offset,
      });
    }
    if (name === "fetch_provider_data") {
      return fetchProviderData(args.capability, pickProviderArgs(args));
    }
    if (name === "query_batch") return queryBatch(dataDir, realtime, args);
    if (name === "fetch_realtime_data") {
      return realtime.fetch(args.capability, args.params || {}, args.fields);
    }
    if (name === "get_archive_status") {
      return statusPayload(dataDir, { projectRoot });
    }
    if (name === "list_sources") {
      return sourcesPayload({ projectRoot, dataDir });
    }
    if (name === "get_data_dictionary") {
      return dataDictionaryPayload({ projectRoot });
    }
    const quantContext = { lakeDir: opts.quantLakeDir ? path.resolve(opts.quantLakeDir) : path.join(projectRoot, "data-lake"), projectRoot };
    if (name === "quant_research") return runAgentResearch(args || {}, quantContext);
    if (QUANT_TOOLS.includes(name)) return runQuantTool(name, args || {}, quantContext);
    throw new DataAccessError("UNKNOWN_TOOL", `未知工具：${name}`, 400);
  }

  async function handle(message) {
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      return rpcError(null, -32600, "Invalid Request");
    }
    const hasId = Object.prototype.hasOwnProperty.call(message, "id");
    const id = hasId ? message.id : null;
    if (message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return rpcError(id, -32600, "Invalid Request");
    }
    // JSON-RPC 通知不返回响应；MCP 的 notifications/initialized 即属此类。
    if (!hasId) return null;
    const method = message.method;
    const params = message.params && typeof message.params === "object" && !Array.isArray(message.params)
      ? message.params
      : {};

    if (method === "initialize") {
      const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : DEFAULT_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: MCP_INSTRUCTIONS,
      });
    }
    if (method === "ping") return rpcResult(id, {});
    if (method === "tools/list") return rpcResult(id, { tools });
    if (method === "tools/call") {
      const name = params.name;
      const args = params.arguments === undefined ? {} : params.arguments;
      if (typeof name !== "string" || !tools.some((t) => t.name === name)) {
        return rpcError(id, -32602, `未知工具：${name}`);
      }
      if (!args || typeof args !== "object" || Array.isArray(args)) {
        return rpcError(id, -32602, "tools/call 的 arguments 必须是对象");
      }
      try {
        const payload = await callTool(name, args);
        return rpcResult(id, toolSuccess(payload));
      } catch (err) {
        return rpcResult(id, toolFailure(err));
      }
    }
    return rpcError(id, -32601, `未知方法：${method}`);
  }

  return { dataDir, tools, callTool, handle };
}

function parseArgs(argv) {
  const out = {
    dataDir: DEFAULT_DATA_DIR,
    callLog: process.env.ACADEMIC_API_CALL_LOG || DEFAULT_CALL_LOG_PATH,
    help: false,
    version: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--data-dir") out.dataDir = argv[++i];
    else if (arg.startsWith("--data-dir=")) out.dataDir = arg.slice("--data-dir=".length);
    else if (arg === "--call-log") out.callLog = argv[++i];
    else if (arg === "--no-call-log") out.callLog = "";
    else if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg === "--version") out.version = true;
    else throw new Error(`未知参数：${arg}`);
  }
  return out;
}

function printHelp() {
  console.log(`用法：node mcp/server.js [--data-dir <dir>] [--call-log <file> | --no-call-log]

MCP server（stdio，newline-delimited JSON-RPC 2.0）；另由 api/server.js 提供 POST /mcp
（Streamable HTTP 无状态 JSON 响应模式）。

选项：
  --data-dir <dir>   归档数据目录（默认 <project>/data）
  --call-log <file>  调用日志文件（默认 ACADEMIC_API_CALL_LOG 或 <project>/logs/api_calls.jsonl）
  --no-call-log      关闭调用日志
  --version          显示版本
  --help, -h         显示帮助

工具：query_batch / list_capabilities / query_archive / fetch_provider_data / fetch_realtime_data / get_archive_status / list_sources / get_data_dictionary
只读；已配置 synthetic（sample）、AKShare（open-licensed）、World Bank WDI（macro）、BIS（macro）、ECB（macro）、Eurostat（macro）、OECD（macro）与 Bank of England（macro）；归档可能包含多类来源，provider 取数工具仍为 synthetic；不访问外部网络。`);
}

function runStdio(dataDir, callLogPath) {
  const handler = createMcpHandler({ dataDir });
  const callLogger = createCallLogger(callLogPath);
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let chain = Promise.resolve();

  function emit(obj) {
    process.stdout.write(JSON.stringify(obj) + "\n");
  }

  function logCall(message, response, startedAt, parseError) {
    if (!callLogger) return;
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const rpcMethod = message && typeof message === "object" && typeof message.method === "string"
      ? message.method
      : null;
    const tool = rpcMethod === "tools/call" && message.params && typeof message.params.name === "string"
      ? message.params.name
      : null;
    let ok = true;
    let status = "ok";
    let errorCode = null;
    if (parseError) {
      ok = false; status = "error"; errorCode = -32700;
    } else if (!message || typeof message !== "object" || Array.isArray(message)) {
      ok = false; status = "error"; errorCode = -32600;
    } else if (!response) {
      status = "notification";
    } else if (response.error) {
      ok = false; status = "error"; errorCode = response.error.code;
    } else if (response.result && response.result.isError) {
      ok = false; status = "tool_error";
      const structured = response.result.structuredContent;
      errorCode = structured && structured.error && structured.error.code ? structured.error.code : "TOOL_ERROR";
    }
    const entry = {
      time: new Date().toISOString(),
      kind: "api_call",
      transport: "mcp_stdio",
      action: parseError ? "parse error" : (rpcMethod ? (tool ? `${rpcMethod} ${tool}` : rpcMethod) : "invalid message"),
      rpc_method: rpcMethod,
      tool,
      ok,
      status,
      duration_ms: Math.round(elapsedMs * 1000) / 1000,
    };
    if (errorCode !== null) entry.error_code = errorCode;
    try {
      callLogger(entry);
    } catch (err) {
      process.stderr.write(`[academic-mcp] 写入调用日志失败：${err && err.message ? err.message : String(err)}\n`);
    }
  }

  async function processLine(line) {
    const startedAt = process.hrtime.bigint();
    let message;
    try {
      message = JSON.parse(line);
    } catch (err) {
      emit({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      logCall(null, null, startedAt, true);
      return;
    }
    let response;
    try {
      response = await handler.handle(message);
    } catch (err) {
      const id = message && typeof message === "object" && Object.prototype.hasOwnProperty.call(message, "id")
        ? message.id
        : null;
      response = { jsonrpc: "2.0", id, error: { code: -32603, message: "Internal error" } };
      emit(response);
      logCall(message, response, startedAt, false);
      return;
    }
    if (response) emit(response);
    logCall(message, response, startedAt, false);
  }

  rl.on("line", (line) => {
    if (!line.trim()) return;
    chain = chain.then(() => processLine(line)).catch((err) => {
      process.stderr.write(`[academic-mcp] ${err && err.message ? err.message : String(err)}\n`);
    });
  });

  process.stdout.on("error", (err) => {
    if (err && err.code === "EPIPE") process.exit(0);
    throw err;
  });
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv || process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    printHelp();
    return 1;
  }
  if (args.help) { printHelp(); return 0; }
  if (args.version) { console.log(pkg.version); return 0; }
  runStdio(args.dataDir, args.callLog);
  return 0;
}

module.exports = {
  createMcpHandler,
  toolDefinitions,
  SUPPORTED_PROTOCOL_VERSIONS,
  DEFAULT_PROTOCOL_VERSION,
  SERVER_INFO,
  API_VERSION,
};

if (require.main === module) {
  const code = main();
  if (code) process.exitCode = code;
}
