#!/usr/bin/env node
"use strict";

/**
 * academic-research 管理后台（Node 内置模块实现，零依赖）。
 * 功能：数据源/归档概览、合规 Provider 聚合（synthetic / 已启用 open-licensed）、本地归档浏览、聚合/管理日志、API Key 与订单管理。
 * 安全：强制密码（ACADEMIC_ADMIN_PASSWORD / ZHIDAAPI_ADMIN_PASSWORD / --password）、
 *       HttpOnly+SameSite=Strict 会话 Cookie、CSRF Token、登录限流、CSP。
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const ROOT = path.resolve(__dirname, "..");
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));
const STATIC_DIR = path.join(__dirname, "static");
const DEFAULT_DATA_DIR = path.join(ROOT, "data");
const { Aggregator } = require(path.join(ROOT, "index.js"));
const {
  RECORD_SCHEMA_VERSION, CAPABILITY_CATALOG,
  CAPABILITY_IDS, DEFAULT_PARAMS,
} = require(path.join(ROOT, "src/catalog.js"));
const { runCheck, logSummary } = require(path.join(ROOT, "src/integrity.js"));
const {
  DISCLAIMER, readArchiveMeta, queryArchiveAsync, createExportStream, catalogPayload, sourceBreakdown,
} = require(path.join(ROOT, "src/data_access.js"));
const { buildOpenApiSpec } = require(path.join(ROOT, "api", "openapi.js"));
const {
  toolDefinitions, SUPPORTED_PROTOCOL_VERSIONS, DEFAULT_PROTOCOL_VERSION,
} = require(path.join(ROOT, "mcp", "server.js"));
const {
  DEFAULT_CALL_LOG_PATH, resolveCallLogPath,
} = require(path.join(ROOT, "src", "call_log.js"));
const { inspectSources } = require(path.join(ROOT, "src", "source_registry.js"));
const { loadConfiguredProviders } = require(path.join(ROOT, "src", "provider_loader.js"));
const { loadSourcePolicy } = require(path.join(ROOT, "src", "source_router.js"));
const { ApiKeyStore } = require(path.join(ROOT, "src", "api_keys.js"));
const { KeyBilling } = require(path.join(ROOT, "src", "key_billing.js"));
const {
  runHealthCheck, runFailoverAggregate, writeHealthcheckSnapshot,
} = require(path.join(ROOT, "tools", "academic_data_ops.js"));

const SESSION_TTL_MS = 8 * 3600 * 1000;
const LOGIN_FAIL_LIMIT = 5;
const LOGIN_FAIL_WINDOW_MS = 300 * 1000;
const MAX_BODY = 16 * 1024;
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8" };
const ALLOWED_STATIC = new Set(["/", "/index.html", "/admin.css", "/admin.js"]);
const CAPS = CAPABILITY_IDS;
const PROJECT_PKG = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")); } catch (e) { return { name: "academic-research", version: "unknown" }; }
})();
const OPENAPI_SPEC = buildOpenApiSpec();
const MCP_TOOLS = toolDefinitions();
const DOC_FILE_LIST = [
  { name: "README.md", title: "API 总览" },
  { name: "http-api.md", title: "HTTP API 详细说明" },
  { name: "mcp.md", title: "MCP 详细说明" },
  { name: "external-integration.md", title: "外部系统接入指南" },
  { name: "admin-access-keys.md", title: "8766 外部只读接口与 API Key" },
  { name: "key-plans-and-billing.md", title: "API Key 套餐与支付发放" },
  { name: "concurrency-strategy.md", title: "历史 / 实时查询并发策略与本地下载" },
  { name: "capabilities.md", title: "数据能力参考（自动生成）" },
];
const DOC_FILE_NAMES = new Set(DOC_FILE_LIST.map((d) => d.name));
// 外部服务用 API Key 可访问的只读 GET 端点（数据面）；后台管理面（/api/keys、/api/logs、/api/overview 等）仍只允许管理员会话。
const KEY_READABLE_GET = [
  /^\/api\/archive$/,
  /^\/api\/archive\/export$/,
  /^\/api\/catalog$/,
  /^\/api\/documentation$/,
  /^\/api\/docs\/[A-Za-z0-9._-]+$/,
  /^\/api\/healthcheck$/,
];
const KEY_READABLE_PATHS = ["/api/archive", "/api/archive/export", "/api/catalog", "/api/documentation", "/api/docs/{name}", "/api/healthcheck"];

function isKeyReadablePath(pathname) {
  return KEY_READABLE_GET.some((re) => re.test(pathname));
}

function presentedApiKey(req) {
  const headerKey = req.headers["x-api-key"];
  if (typeof headerKey === "string" && headerKey.trim()) return headerKey.trim();
  const auth = req.headers.authorization;
  if (typeof auth === "string") {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m) return m[1].trim();
  }
  return "";
}

function resolveOpenApiParam(spec, param) {
  if (!param || typeof param !== "object") return null;
  if (param.$ref) {
    const m = /^#\/components\/parameters\/(.+)$/.exec(param.$ref);
    if (m && spec.components && spec.components.parameters) return spec.components.parameters[m[1]] || null;
    return null;
  }
  return param;
}

function buildHttpEndpointDocs(spec) {
  const out = [];
  for (const [pathKey, methods] of Object.entries(spec.paths || {})) {
    for (const [method, op] of Object.entries(methods || {})) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      const parameters = (op.parameters || []).map((p) => resolveOpenApiParam(spec, p)).filter(Boolean).map((p) => ({
        name: p.name,
        in: p.in,
        required: Boolean(p.required),
        description: p.description || "",
        type: p.schema && p.schema.type
          ? (Array.isArray(p.schema.type) ? p.schema.type.join(" | ") : p.schema.type)
          : "-",
        default: p.schema && p.schema.default !== undefined ? p.schema.default : null,
        enum: p.schema && Array.isArray(p.schema.enum) ? p.schema.enum : null,
      }));
      const isPublic = Array.isArray(op.security) && op.security.length === 0;
      out.push({
        method: method.toUpperCase(),
        path: pathKey,
        operationId: op.operationId || "",
        summary: op.summary || "",
        description: op.description || "",
        tags: op.tags || [],
        parameters,
        auth: isPublic ? "公开（不校验 token）" : "配置 token 时需 Bearer",
      });
    }
  }
  return out;
}

const DOCUMENTATION_PAYLOAD = {
  http: {
    base_url: "http://127.0.0.1:8787",
    auth: "默认不校验；设置 ACADEMIC_DATA_API_TOKEN 或 --token 后，除 health/openapi.json 外需 Authorization: Bearer <token>",
    read_only: true,
    openapi_path: "/api/v1/openapi.json",
    endpoints: buildHttpEndpointDocs(OPENAPI_SPEC),
  },
  mcp: {
    tools: MCP_TOOLS,
    protocol_versions: SUPPORTED_PROTOCOL_VERSIONS,
    default_protocol_version: DEFAULT_PROTOCOL_VERSION,
    transports: [
      {
        id: "stdio",
        title: "stdio（推荐本机客户端）",
        command: "node",
        args: [path.join(ROOT, "mcp", "server.js"), "--data-dir", path.join(ROOT, "data")],
        note: "由 MCP 客户端拉起子进程；stdout 只输出 JSON-RPC 协议消息；工具全部只读。",
      },
      {
        id: "http",
        title: "Streamable HTTP（无状态 JSON 响应）",
        url: "http://127.0.0.1:8787/mcp",
        method: "POST",
        content_type: "application/json",
        note: "不提供 GET SSE 流与会话恢复；通知返回 202；请求返回 JSON-RPC 响应。",
      },
    ],
    result_format: "tools/call 返回 result.content（文本 JSON）、result.structuredContent（结构化数据）与 result.isError；工具错误 isError=true。",
  },
  docs: DOC_FILE_LIST,
  disclaimer: DISCLAIMER,
};

function nowIso() { return new Date().toISOString(); }

function sha256(s) { return crypto.createHash("sha256").update(String(s)).digest("hex"); }

function json(res, status, payload, extraHeaders) {
  const raw = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": raw.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  }, extraHeaders || {}));
  res.end(raw);
}

function errJson(res, status, code, message) {
  json(res, status, { ok: false, error: { code, message } });
}

function keyStoreErr(res, err, fallback) {
  const msg = (err && err.message) || fallback || "密钥存储操作失败";
  if (/正被其他进程占用/.test(msg)) return errJson(res, 503, "API_KEY_STORE_BUSY", msg);
  if (/不能为空|已存在|绑定|未知套餐|不支持|不允许|保留名称|上限|不存在|已撤销/.test(msg)) return errJson(res, 400, "INVALID_PARAM", msg);
  return errJson(res, 500, "API_KEY_STORE_ERROR", msg);
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const ctype = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (c) => {
      if (tooLarge) return;
      size += c.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        reject(Object.assign(new Error("请求体过大"), { status: 413, code: "PAYLOAD_TOO_LARGE" }));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (tooLarge) return;
      if (ctype !== "application/json") return reject(Object.assign(new Error("Content-Type 须为 application/json"), { status: 415, code: "UNSUPPORTED_MEDIA_TYPE" }));
      if (!size) return reject(Object.assign(new Error("请求体为空"), { status: 400, code: "BAD_REQUEST" }));
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("not object");
        resolve(data);
      } catch (e) {
        reject(Object.assign(new Error("请求体不是合法 JSON 对象"), { status: 400, code: "BAD_REQUEST" }));
      }
    });
    req.on("error", (e) => { if (!tooLarge) reject(e); });
  });
}

// Payment signatures are calculated over the exact request bytes. Keep this
// separate from readJson so ordinary admin handlers retain their current API.
function readSignedJson(req) {
  return new Promise((resolve, reject) => {
    const ctype = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error("请求体过大"), { status: 413, code: "PAYLOAD_TOO_LARGE" })); req.destroy(); return; } chunks.push(c); });
    req.on("end", () => {
      if (ctype !== "application/json") return reject(Object.assign(new Error("Content-Type 须为 application/json"), { status: 415, code: "UNSUPPORTED_MEDIA_TYPE" }));
      const raw = Buffer.concat(chunks).toString("utf8");
      try { const data = JSON.parse(raw); if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(); resolve({ data, raw }); }
      catch (e) { reject(Object.assign(new Error("请求体不是合法 JSON 对象"), { status: 400, code: "BAD_REQUEST" })); }
    });
    req.on("error", reject);
  });
}

function appendJsonl(file, obj) {
  if (process.env.ACADEMIC_STORAGE_BACKEND === "duckdb" && path.resolve(file).startsWith(path.join(ROOT, "data") + path.sep)) {
    return new DuckDBArchive(path.join(ROOT, "data"), { backend: "duckdb" }).appendLog(path.basename(file, ".jsonl"), obj);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + "\n", "utf8");
}

function readJsonl(file, limit) {
  if (!fs.existsSync(file)) return [];
  const lines = fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim());
  const out = [];
  for (const line of lines) { try { out.push(JSON.parse(line)); } catch (e) { /* skip */ } }
  return out.slice(-limit);
}

function clampInt(raw, dflt, min, max) {
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.max(min, Math.min(n, max));
}

function recentLogs(dataDir, callLogPath, limit) {
  const agg = readJsonl(path.join(dataDir, "aggregation_log.jsonl"), 500);
  const adm = readJsonl(path.join(dataDir, "admin_audit.jsonl"), 500);
  const call = callLogPath ? readJsonl(callLogPath, 500) : [];
  return agg.concat(adm, call)
    .sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")))
    .slice(0, limit);
}

/**
 * 多源容灾拓扑（只读）：把 config/source_policy.json 的 order/crosscheck 与当前已加载 provider
 * 对齐，逐能力给出「可交叉校验 / 仅自动切换 / 单源 / 无源」状态。synthetic 不列入策略，不算备份。
 */
function buildSourceResilience(providers, policy) {
  const names = new Set((providers || []).map((p) => p.name));
  const order = (policy && policy.order) || {};
  const cross = (policy && policy.crosscheck) || {};
  const fields = (policy && policy.fields) || {};
  const equivalents = (policy && policy.equivalents) || {};
  const caps = Array.from(new Set([...Object.keys(order), ...Object.keys(cross)]));
  const items = caps.map((capability) => {
    const orderList = Array.isArray(order[capability]) ? order[capability] : [];
    const crossList = Array.isArray(cross[capability]) ? cross[capability] : [];
    const orderAvailable = orderList.filter((n) => names.has(n));
    const crossAvailable = crossList.filter((n) => names.has(n));
    let mode;
    if (crossAvailable.length >= 2) mode = "crosscheck";
    else if (orderAvailable.length >= 2) mode = "failover_only";
    else if (orderAvailable.length === 1 || crossAvailable.length === 1) mode = "single_source";
    else mode = "no_source";
    const eqGroups = Array.isArray(equivalents[capability]) ? equivalents[capability] : [];
    return {
      capability,
      mode,
      order: orderList.map((n) => ({ source: n, loaded: names.has(n) })),
      crosscheck: crossList.map((n) => ({ source: n, loaded: names.has(n) })),
      order_available: orderAvailable,
      crosscheck_available: crossAvailable,
      crosscheck_configured: crossList.length > 0,
      fields_filter: Array.isArray(fields[capability]) ? fields[capability].slice() : null,
      // 指标等价投影（仅用于交叉校验）：不同来源的原生 indicator 命名空间不同但口径可对齐时，按组投影为规范指标再比较
      equivalents: eqGroups.map((g) => ({
        id: g.id,
        unit: g.unit,
        rel_tol: typeof g.rel_tol === "number" ? g.rel_tol : null,
        abs_tol: typeof g.abs_tol === "number" ? g.abs_tol : null,
        members: (Array.isArray(g.members) ? g.members : []).map((m) => ({
          source: m.source,
          indicator: m.indicator,
          period_transform: m.period_transform || "as_is",
          value_transform: m.value_transform || "none",
          min_observations: m.min_observations !== undefined ? m.min_observations : null,
        })),
      })),
    };
  });
  const summary = {
    total: items.length, crosscheck: 0, failover_only: 0, single_source: 0, no_source: 0,
    equivalents: 0, equivalent_groups: 0,
  };
  for (const it of items) summary[it.mode] += 1;
  for (const it of items) {
    if (it.equivalents.length > 0) summary.equivalents += 1;
    summary.equivalent_groups += it.equivalents.length;
  }
  return {
    policy: {
      version: (policy && policy.version) || 1,
      defaults: (policy && policy.defaults) || null,
      field_tolerances: (policy && policy.field_tolerances) || {},
      fields,
      params: (policy && policy.params) || {},
    },
    summary,
    capabilities: items,
  };
}

/**
 * 归档真实覆盖（只读）：按 sourceBreakdown 统计各能力是否已有 open-licensed 真实记录。
 * 「归档覆盖」≠「多源备份覆盖」：前者看某能力是否有任一真实来源的记录，后者看策略内是否有 ≥2 个可互为备份的来源。
 */
function buildArchiveCoverage(dataDir) {
  const breakdown = sourceBreakdown(dataDir);
  const total = breakdown.length;
  let withOpenLicensed = 0;
  let onlySynthetic = 0;
  let withoutRecords = 0;
  const missing = [];
  for (const c of breakdown) {
    const sources = Array.isArray(c.sources) ? c.sources : [];
    if (sources.length === 0) {
      withoutRecords += 1;
      missing.push(c.capability);
      continue;
    }
    const hasReal = sources.some((s) => (Array.isArray(s.authorizations) && s.authorizations.includes("open-licensed"))
      || (!Array.isArray(s.authorizations) && !String(s.source || "").startsWith("synthetic")));
    if (hasReal) withOpenLicensed += 1;
    else {
      onlySynthetic += 1;
      missing.push(c.capability);
    }
  }
  return {
    capabilities_total: total,
    capabilities_with_open_licensed: withOpenLicensed,
    capabilities_only_synthetic: onlySynthetic,
    capabilities_without_records: withoutRecords,
    without_open_licensed: missing,
  };
}

async function aggregateInto(dataDir, capability, options) {
  const opts = options || {};
  const loaded = Array.isArray(opts.providers) && opts.providers.length > 0
    ? { ok: true, providers: opts.providers.slice(), issues: [] }
    : loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
  if (!loaded.ok || loaded.providers.length === 0) {
    return {
      ok: false, mode: opts.failover ? "failover" : "all-sources",
      results: [{
        capability,
        ok: false,
        record_count: 0,
        error: {
          code: "PROVIDER_LOAD_FAILED",
          message: loaded.issues.map((i) => `${i.source}: ${i.message}`).join("；") || "没有可用的合规 provider",
        },
      }],
    };
  }
  const supported = Array.from(new Set(loaded.providers.flatMap((p) => p.capabilities())));
  const targets = capability === "all" ? supported : [capability];
  const actor = opts.actor || "academic_admin";
  if (opts.failover) {
    let policy;
    try {
      policy = opts.policy || loadSourcePolicy(ROOT);
    } catch (err) {
      return { ok: false, mode: "failover", results: [], error: { code: "POLICY_LOAD_FAILED", message: err.message } };
    }
    return runFailoverAggregate({ dataDir, requested: capability, targets, providers: loaded.providers, policy, actor });
  }
  const aggregator = new Aggregator({ providers: loaded.providers, archiveDir: dataDir });
  const results = [];
  for (const cap of targets) {
    if (!supported.includes(cap)) {
      results.push({ capability: cap, ok: false, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `不支持：${cap}` } });
      continue;
    }
    const res = await aggregator.aggregate(cap, DEFAULT_PARAMS[cap] || {});
    results.push({
      capability: cap, ok: res.ok, record_count: res.record_count,
      archive: res.archive, conflicts: res.conflicts.length,
      sources: res.sources, error: res.error || null,
    });
    appendJsonl(path.join(dataDir, "aggregation_log.jsonl"), {
      time: nowIso(), kind: "aggregation", action: "aggregate", capability: cap,
      ok: res.ok, record_count: res.record_count,
      archive_file: res.archive ? res.archive.file : null,
      archive_total: res.archive ? res.archive.total_records : null,
      batch_id: res.archive ? res.archive.batch_id : null,
      record_schema_version: RECORD_SCHEMA_VERSION,
      conflicts: res.conflicts.length,
      sources: res.sources.map((s) => s.source),
      source_details: res.sources,
      params: res.params,
      errors: res.errors.map((e) => `${e.source}:${e.error && e.error.code}`),
      actor,
    });
  }
  const out = { ok: results.some((r) => r.ok), mode: "all-sources", results };
  // 聚合写归档后自动重建 DuckDB 派生读模型（fail-soft：失败不影响聚合结果；非默认 dataDir 默认跳过，除非显式配置模型目录）。
  try {
    const { autoRebuildReadModel } = require(path.join(ROOT, "src", "read_model.js"));
    const info = await autoRebuildReadModel(dataDir, { modelDir: opts.modelDir });
    if (info && !info.skipped) out.read_model = info;
  } catch (err) {
    out.read_model = { ok: false, error: err && err.message ? err.message : String(err) };
  }
  return out;
}

function createAdminServer(opts) {
  const password = opts && opts.password;
  if (!password) throw new Error("必须配置管理密码（ACADEMIC_ADMIN_PASSWORD / ZHIDAAPI_ADMIN_PASSWORD / --password）");
  const pwHash = sha256(password);
  const dataDir = path.resolve((opts && opts.dataDir) || DEFAULT_DATA_DIR);
  const keysFilePath = path.resolve((opts && opts.keysFile) || process.env.ACADEMIC_API_KEYS_FILE || process.env.ACADEMIC_ADMIN_KEYS_FILE || path.join(ROOT, "logs", "api_keys.json"));
  const apiKeys = new ApiKeyStore(keysFilePath);
  const billing = new KeyBilling({
    store: apiKeys,
    filePath: (opts && opts.ordersFile) || process.env.ACADEMIC_KEY_ORDERS_FILE || path.join(path.dirname(keysFilePath), "key_orders.json"),
    secret: (opts && opts.paymentWebhookSecret) || process.env.ACADEMIC_PAYMENT_WEBHOOK_SECRET || "",
  });
  const callLogPath = resolveCallLogPath(
    opts && opts.callLogPath !== undefined
      ? opts.callLogPath
      : (process.env.ACADEMIC_API_CALL_LOG || DEFAULT_CALL_LOG_PATH)
  );
  const cookieSecure = !!(opts && opts.cookieSecure);
  const reportsDir = path.resolve((opts && opts.reportsDir) || path.join(ROOT, "reports"));
  const injectedProviders = opts && Array.isArray(opts.providers) && opts.providers.length > 0 ? opts.providers.slice() : null;
  let healthcheckInFlight = false;
  fs.mkdirSync(dataDir, { recursive: true });
  const sessions = new Map();
  const failures = new Map();
  const auditFile = path.join(dataDir, "admin_audit.jsonl");

  function audit(action, detail) {
    appendJsonl(auditFile, { time: nowIso(), kind: "admin", action, target: "admin", detail: detail || "" });
  }

  function callLogSummary() {
    if (!callLogPath) return { exists: false, entries: 0, invalid_lines: 0, last_time: null };
    return logSummary(callLogPath);
  }

  function loadProviders() {
    if (injectedProviders) return { ok: true, providers: injectedProviders.slice(), issues: [] };
    return loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
  }

  function effectivePolicy() {
    return (opts && opts.policy) || loadSourcePolicy(ROOT);
  }

  function latestHealthcheck() {
    try {
      if (!fs.existsSync(reportsDir)) return { exists: false, file: null, saved_at: null, result: null };
      const files = fs.readdirSync(reportsDir).filter((n) => /^healthcheck-.*\.json$/.test(n)).sort();
      if (!files.length) return { exists: false, file: null, saved_at: null, result: null };
      const name = files[files.length - 1];
      let parsed;
      try { parsed = JSON.parse(fs.readFileSync(path.join(reportsDir, name), "utf8")); }
      catch (e) { return { exists: true, file: name, saved_at: null, result: null, error: "巡检快照不是合法 JSON：" + e.message }; }
      return {
        exists: true, file: name,
        saved_at: parsed && parsed.saved_at ? parsed.saved_at : null,
        result: parsed && parsed.result ? parsed.result : null,
      };
    } catch (err) {
      return { exists: false, file: null, saved_at: null, result: null, error: err.message };
    }
  }

  function healthcheckRunner() {
    if (opts && typeof opts.healthCheck === "function") return (o) => opts.healthCheck(o);
    return (o) => runHealthCheck({
      capabilities: o && o.capabilities,
      router: opts && opts.router ? opts.router : undefined,
      policy: opts && opts.policy ? opts.policy : undefined,
    });
  }

  function newSession() {
    const token = crypto.randomBytes(32).toString("base64url");
    const csrf = crypto.randomBytes(24).toString("base64url");
    sessions.set(token, { csrf, expires: Date.now() + SESSION_TTL_MS });
    return { token, csrf };
  }

  function getSession(req) {
    const token = parseCookies(req).academic_admin || "";
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    if (s.expires < Date.now()) { sessions.delete(token); return null; }
    return { token, ...s };
  }

  function tooMany(ip) {
    const now = Date.now();
    const arr = (failures.get(ip) || []).filter((t) => now - t < LOGIN_FAIL_WINDOW_MS);
    failures.set(ip, arr);
    return arr.length >= LOGIN_FAIL_LIMIT;
  }

  async function handle(req, res) {
    const parsed = new URL(req.url, "http://localhost");
    const pathname = parsed.pathname;
    const ip = req.socket.remoteAddress || "unknown";
    try {
      // ---------- static ----------
      if (req.method === "GET" && ALLOWED_STATIC.has(pathname)) {
        const name = pathname === "/" ? "index.html" : pathname.slice(1);
        const fp = path.join(STATIC_DIR, name);
        if (!fs.existsSync(fp)) return errJson(res, 404, "NOT_FOUND", "文件不存在");
        const raw = fs.readFileSync(fp);
        res.writeHead(200, {
          "Content-Type": MIME[path.extname(fp)] || "application/octet-stream",
          "Content-Length": raw.length,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        });
        return res.end(raw);
      }
      if (pathname === "/api/health" && req.method === "GET") {
        return json(res, 200, { ok: true, service: "academic-research", version: "v1" });
      }
      if (pathname === "/api/login" && req.method === "POST") {
        if (tooMany(ip)) return errJson(res, 429, "TOO_MANY_ATTEMPTS", "尝试次数过多，请稍后再试");
        const body = await readJson(req);
        const cand = typeof body.password === "string" ? body.password : "";
        if (sha256(cand) !== pwHash) {
          const arr = failures.get(ip) || []; arr.push(Date.now()); failures.set(ip, arr);
          audit("login_failed", "密码错误");
          return errJson(res, 401, "INVALID_CREDENTIALS", "密码错误");
        }
        failures.delete(ip);
        const s = newSession();
        audit("login_success", "管理员登录");
        const cookie = `academic_admin=${s.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_MS / 1000}${cookieSecure ? "; Secure" : ""}`;
        return json(res, 200, { ok: true, csrf_token: s.csrf }, { "Set-Cookie": cookie });
      }
      // Payment providers call this endpoint after a successful payment. It is
      // deliberately outside the admin session flow and requires HMAC SHA-256.
      if (pathname === "/api/billing/webhook" && req.method === "POST") {
        let signed;
        try { signed = await readSignedJson(req); } catch (err) { return errJson(res, err.status || 400, err.code || "BAD_REQUEST", err.message || "请求体不合法"); }
        const body = signed.data;
        const signature = String(req.headers["x-payment-signature"] || req.headers["x-webhook-signature"] || "").replace(/^sha256=/i, "");
        if (!billing.verify(body, signature, signed.raw)) return errJson(res, 401, "INVALID_WEBHOOK_SIGNATURE", "支付回调签名无效");
        const paymentState = String(body.status || body.event || body.trade_status || "paid").toLowerCase();
        if (!["paid", "success", "succeeded", "completed", "payment_succeeded", "trade_success"].includes(paymentState)) return errJson(res, 202, "PAYMENT_NOT_COMPLETED", "支付尚未完成");
        try {
          const issued = billing.issuePayment(body);
          audit("apikey_payment_issue", `order=${issued.order_id} plan=${issued.plan} key_id=${issued.key_id}`);
          return json(res, 200, { ok: true, order_id: issued.order_id, idempotent: !!issued.idempotent, key: issued.key || undefined, item: issued.item || undefined });
        } catch (err) { return errJson(res, 400, "PAYMENT_ISSUE_FAILED", err.message); }
      }
      // ---------- auth required ----------
      const sess = getSession(req);
      let apiKeyPrincipal = null;
      if (!sess) {
        const presented = presentedApiKey(req);
        if (presented) {
          if (req.method !== "GET" || !isKeyReadablePath(pathname)) {
            return errJson(res, 403, "API_KEY_FORBIDDEN", "API Key 仅可用于只读 GET 数据接口（/api/archive、/api/archive/export、/api/catalog、/api/documentation、/api/docs/{name}、/api/healthcheck）");
          }
          apiKeyPrincipal = apiKeys.authenticate(presented);
          if (!apiKeyPrincipal) return errJson(res, 401, "INVALID_API_KEY", "API Key 无效或已撤销");
        }
      }
      if (!sess && !apiKeyPrincipal) return errJson(res, 401, "UNAUTHORIZED", "请先登录后台（外部服务请使用 X-API-Key 或 Authorization: Bearer <key>）");
      const needCsrf = ["POST", "PATCH", "PUT", "DELETE"].includes(req.method);
      if (!apiKeyPrincipal && needCsrf && String(req.headers["x-csrf-token"] || "") !== sess.csrf) {
        return errJson(res, 403, "CSRF_FAILED", "缺少或错误的 X-CSRF-Token");
      }
      // ---------- users & external API keys (admin session only) ----------
      if (pathname === "/api/users" && req.method === "GET") {
        try {
          const items = apiKeys.listUsers();
          return json(res, 200, {
            ok: true,
            items,
            summary: {
              users: items.length,
              active_users: items.filter((u) => !u.revoked_at).length,
              total_keys: items.reduce((a, u) => a + (u.key_count || 0), 0),
              active_keys: items.reduce((a, u) => a + (u.active_key_count || 0), 0),
            },
            note: "每个用户可分配多把 API Key；撤销用户会同时撤销其名下所有有效 key，撤销单个 key 只影响该 key。",
          });
        } catch (err) {
          return keyStoreErr(res, err, "读取用户列表失败");
        }
      }
      if (pathname === "/api/key-plans" && req.method === "GET") return json(res, 200, { ok: true, plans: billing.plans() });
      if (pathname === "/api/orders" && req.method === "POST") {
        try {
          const body = await readJson(req); const order = billing.createPending(body);
          audit("order_create", `order=${order.order_id} plan=${order.plan} source=${order.source}`);
          return json(res, 200, { ok: true, order });
        } catch (err) { return keyStoreErr(res, err, "创建订单失败"); }
      }
      if (pathname === "/api/orders" && req.method === "GET") {
        try {
          const result = billing.queryOrders({
            status: (parsed.searchParams.get("status") || "").trim(), order_id: (parsed.searchParams.get("order_id") || "").trim(),
            plan: (parsed.searchParams.get("plan") || "").trim(), source: (parsed.searchParams.get("source") || "").trim(),
            contact: (parsed.searchParams.get("contact") || "").trim(), q: (parsed.searchParams.get("q") || "").trim(),
            since: (parsed.searchParams.get("since") || "").trim(), until: (parsed.searchParams.get("until") || "").trim(),
            limit: Number(parsed.searchParams.get("limit")), offset: Number(parsed.searchParams.get("offset")),
          });
          return json(res, 200, { ok: true, ...result });
        } catch (err) { return keyStoreErr(res, err, "读取订单失败"); }
      }
      if (pathname === "/api/orders/summary" && req.method === "GET") {
        try { return json(res, 200, { ok: true, summary: billing.summary() }); }
        catch (err) { return keyStoreErr(res, err, "读取订单汇总失败"); }
      }
      const orderMatch = /^\/api\/orders\/([^/]+)$/.exec(pathname);
      if (orderMatch && req.method === "GET") {
        try {
          const order = billing.getOrder(decodeURIComponent(orderMatch[1]));
          if (!order) return errJson(res, 404, "ORDER_NOT_FOUND", "订单不存在");
          return json(res, 200, { ok: true, order });
        } catch (err) { return keyStoreErr(res, err, "读取订单失败"); }
      }
      if (pathname === "/api/orders/revoke" && req.method === "POST") {
        try {
          const body = await readJson(req); const orderId = typeof body.order_id === "string" ? body.order_id.trim() : "";
          if (!orderId) return errJson(res, 400, "INVALID_PARAM", "缺少 order_id");
          const order = billing.revokeOrder(orderId);
          if (!order) return errJson(res, 404, "ORDER_NOT_FOUND", "订单不存在");
          audit("order_revoke", `order=${order.order_id} key_id=${order.key_id}`);
          return json(res, 200, { ok: true, order });
        } catch (err) { return keyStoreErr(res, err, "撤销订单 key 失败"); }
      }
      if (pathname === "/api/orders/refund" && req.method === "POST") {
        try {
          const body = await readJson(req); const orderId = typeof body.order_id === "string" ? body.order_id.trim() : "";
          if (!orderId) return errJson(res, 400, "INVALID_PARAM", "缺少 order_id");
          const order = billing.refundOrder(orderId);
          if (!order) return errJson(res, 404, "ORDER_NOT_FOUND", "订单不存在");
          audit("order_refund", `order=${order.order_id} key_id=${order.key_id}`);
          return json(res, 200, { ok: true, order });
        } catch (err) { return keyStoreErr(res, err, "退款并撤销 key 失败"); }
      }
      if (pathname === "/api/orders/status" && req.method === "POST") {
        try {
          const body = await readJson(req); const orderId = typeof body.order_id === "string" ? body.order_id.trim() : "";
          if (!orderId || typeof body.status !== "string") return errJson(res, 400, "INVALID_PARAM", "需要 order_id 与 status");
          const order = billing.setStatus(orderId, body.status);
          if (!order) return errJson(res, 404, "ORDER_NOT_FOUND", "订单不存在");
          audit("order_status", `order=${order.order_id} status=${order.status}`);
          return json(res, 200, { ok: true, order });
        } catch (err) { return keyStoreErr(res, err, "更新订单状态失败"); }
      }
      if (pathname === "/api/keys/issue" && req.method === "POST") {
        try {
          const body = await readJson(req);
          const created = billing.issueManual(body);
          audit("apikey_manual_issue", `id=${created.item.id} plan=${created.item.plan} user=${created.item.user_id}`);
          return json(res, 200, { ok: true, order_id: created.order_id, key: created.key, item: created.item, note: "请立即保存此 key，关闭后将不再显示明文。" });
        } catch (err) { return keyStoreErr(res, err, "手动发放密钥失败"); }
      }
      if (pathname === "/api/users" && req.method === "POST") {
        let body;
        try { body = await readJson(req); } catch (err) {
          if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
          return errJson(res, 400, "BAD_REQUEST", "请求体不合法");
        }
        try {
          const user = apiKeys.createUser(body.name, body.note);
          audit("user_create", `id=${user.id} name=${user.name}`);
          return json(res, 200, { ok: true, user });
        } catch (err) {
          return keyStoreErr(res, err, "新建用户失败");
        }
      }
      if (pathname === "/api/users/revoke" && req.method === "POST") {
        let body;
        try { body = await readJson(req); } catch (err) {
          if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
          return errJson(res, 400, "BAD_REQUEST", "请求体不合法");
        }
        const id = typeof body.id === "string" ? body.id.trim() : "";
        if (!id) return errJson(res, 400, "INVALID_PARAM", "缺少用户 id");
        try {
          const result = apiKeys.revokeUser(id);
          if (!result) return errJson(res, 404, "USER_NOT_FOUND", "用户不存在");
          audit("user_revoke", `id=${result.user.id} name=${result.user.name} revoked_keys=${result.revoked_keys}`);
          return json(res, 200, { ok: true, user: result.user, revoked_keys: result.revoked_keys });
        } catch (err) {
          return keyStoreErr(res, err, "撤销用户失败");
        }
      }
      if (pathname === "/api/keys" && req.method === "GET") {
        try {
          let items = apiKeys.list();
          const filterUserId = (parsed.searchParams.get("user_id") || "").trim();
          if (filterUserId) items = items.filter((k) => k.user_id === filterUserId);
          return json(res, 200, {
            ok: true,
            keys_file: keysFilePath,
            items,
            readable_paths: KEY_READABLE_PATHS,
            header_names: ["X-API-Key", "Authorization: Bearer <key>"],
            note: "明文 key 只在生成时显示一次；请勿写入代码仓库、归档或报告。每个 key 归属一个用户（user_id），同一用户可分配多把 key；外部服务仅可用 key 调用只读 GET 数据接口，不能调用管理/写入接口。",
          });
        } catch (err) {
          return keyStoreErr(res, err, "读取密钥存储失败");
        }
      }
      if (pathname === "/api/keys" && req.method === "POST") {
        try {
          const body = await readJson(req);
          const created = billing.issueManual(body);
          audit("apikey_create", `id=${created.item.id} order=${created.order_id} user=${created.item.user_name}(${created.item.user_id}) label=${created.item.label} prefix=${created.item.prefix}`);
          return json(res, 200, { ok: true, order_id: created.order_id, key: created.key, item: created.item, note: "请立即保存此 key，关闭后将不再显示明文。" });
        } catch (err) {
          if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
          return keyStoreErr(res, err, "生成密钥失败");
        }
      }
      if (pathname === "/api/keys/whitelist" && req.method === "POST") {
        let body;
        try { body = await readJson(req); } catch (err) {
          if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
          return errJson(res, 400, "BAD_REQUEST", "请求体不合法");
        }
        const id = typeof body.id === "string" ? body.id.trim() : "";
        if (!id || !Array.isArray(body.allowed_ips)) return errJson(res, 400, "INVALID_PARAM", "需要 id 与 allowed_ips 数组");
        try {
          const item = apiKeys.setAllowedIps(id, body.allowed_ips);
          if (!item) return errJson(res, 404, "KEY_NOT_FOUND", "密钥不存在");
          audit("apikey_ip_whitelist", `id=${item.id} ips=${item.allowed_ips.join(",") || "*"}`);
          return json(res, 200, { ok: true, item });
        } catch (err) { return keyStoreErr(res, err, "设置 IP 白名单失败"); }
      }
      if (pathname === "/api/keys/revoke" && req.method === "POST") {
        let body;
        try { body = await readJson(req); } catch (err) {
          if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
          return errJson(res, 400, "BAD_REQUEST", "请求体不合法");
        }
        const id = typeof body.id === "string" ? body.id.trim() : "";
        if (!id) return errJson(res, 400, "INVALID_PARAM", "缺少密钥 id");
        try {
          const item = apiKeys.revoke(id);
          if (!item) return errJson(res, 404, "KEY_NOT_FOUND", "密钥不存在");
          audit("apikey_revoke", `id=${item.id} user=${item.user_name}(${item.user_id}) label=${item.label} prefix=${item.prefix}`);
          return json(res, 200, { ok: true, item });
        } catch (err) {
          return keyStoreErr(res, err, "撤销密钥失败");
        }
      }
      if (pathname === "/api/me" && req.method === "GET") {
        return json(res, 200, { ok: true, username: "admin", csrf_token: sess.csrf });
      }
      if (pathname === "/api/logout" && req.method === "POST") {
        sessions.delete(sess.token);
        audit("logout", "管理员退出登录");
        const cookie = `academic_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${cookieSecure ? "; Secure" : ""}`;
        return json(res, 200, { ok: true }, { "Set-Cookie": cookie });
      }
      if (pathname === "/api/overview" && req.method === "GET") {
        const check = await runCheck(dataDir, { projectRoot: ROOT });
        const meta = readArchiveMeta(dataDir);
        const aggLog = logSummary(path.join(dataDir, "aggregation_log.jsonl"));
        const auditLog = logSummary(path.join(dataDir, "admin_audit.jsonl"));
        const callLog = callLogSummary();
        const loaded = loadProviders();
        const capMeta = meta.capabilities || {};
        let archiveCoverage = null;
        let coverageError = null;
        try { archiveCoverage = buildArchiveCoverage(dataDir); } catch (err) { coverageError = err.message; }
        let resilienceSummary = null;
        try { resilienceSummary = buildSourceResilience(loaded.providers, effectivePolicy()).summary; } catch (err) { resilienceSummary = null; }
        return json(res, 200, {
          ok: true,
          generated_at: nowIso(),
          project: { name: PROJECT_PKG.name, version: PROJECT_PKG.version },
          record_schema_version: RECORD_SCHEMA_VERSION,
          capabilities: { total: CAPABILITY_CATALOG.length, ids: CAPS.slice() },
          providers: loaded.providers.map((p) => ({
            name: p.name, authorization: p.authorization, capabilities: p.capabilities().length,
          })),
          provider_load_issues: loaded.issues,
          archive: {
            dir: meta.dir,
            exists: meta.exists,
            error: meta.error || null,
            updated_at: meta.updated_at,
            created_at: meta.created_at,
            manifest_version: meta.version,
            manifest_record_schema: meta.record_schema,
            capabilities: Object.keys(capMeta).length,
            files: check.archive.summary.files,
            total_records: check.archive.summary.manifest_records,
            parsed_records: check.archive.summary.parsed_records,
            schema_v2_records: check.archive.summary.schema_v2_records,
            legacy_records: check.archive.summary.legacy_records,
            duplicate_snapshots: check.archive.summary.duplicate_snapshots,
            sources: check.archive.summary.sources,
            authorizations: check.archive.summary.authorizations,
            data_statuses: check.archive.summary.data_statuses,
          },
          quality: {
            ok: check.ok,
            checked_at: check.checked_at,
            error_count: check.archive.errors.length,
            warning_count: check.archive.warnings.length,
            provider_ok: check.provider.ok,
          },
          archive_coverage: archiveCoverage,
          archive_coverage_error: coverageError,
          resilience_summary: resilienceSummary,
          logs: { aggregation: aggLog, admin_audit: auditLog, call_log: callLog },
          recent: recentLogs(dataDir, callLogPath, 6),
          disclaimer: DISCLAIMER,
        });
      }
      if (pathname === "/api/catalog" && req.method === "GET") {
        return json(res, 200, catalogPayload(dataDir));
      }
      if (pathname === "/api/quality" && req.method === "GET") {
        const check = await runCheck(dataDir, { projectRoot: ROOT });
        const meta = readArchiveMeta(dataDir);
        return json(res, 200, {
          ok: true,
          generated_at: nowIso(),
          archive_exists: meta.exists,
          archive_error: meta.error || null,
          check,
          logs: {
            aggregation: logSummary(path.join(dataDir, "aggregation_log.jsonl")),
            admin_audit: logSummary(path.join(dataDir, "admin_audit.jsonl")),
            call_log: callLogSummary(),
          },
          disclaimer: DISCLAIMER,
        });
      }
      if (pathname === "/api/documentation" && req.method === "GET") {
        return json(res, 200, { ok: true, generated_at: nowIso(), ...DOCUMENTATION_PAYLOAD });
      }
      const docsMatch = /^\/api\/docs\/([A-Za-z0-9._-]+)$/.exec(pathname);
      if (docsMatch && req.method === "GET") {
        const name = docsMatch[1];
        if (name === "openapi.json") return json(res, 200, OPENAPI_SPEC);
        if (!DOC_FILE_NAMES.has(name)) return errJson(res, 404, "NOT_FOUND", "文档不存在");
        const file = path.join(ROOT, "docs", "api", name);
        if (!fs.existsSync(file)) return errJson(res, 404, "NOT_FOUND", "文档文件不存在");
        return json(res, 200, { ok: true, name, content: fs.readFileSync(file, "utf8") });
      }
      if (pathname === "/api/sources" && req.method === "GET") {
        const loaded = loadProviders();
        const providers = loaded.providers.map((p) => ({
          name: p.name,
          authorization: p.authorization,
          authorization_ref: p.authorizationRef || null,
          data_status: p.authorization === "synthetic" ? "sample" : "licensed",
          status: p.authorization === "synthetic" ? "可用（仅合成样例）" : "已启用（开放许可）",
          capabilities: p.capabilities(),
          note: p.authorization === "synthetic"
            ? "不访问外部网络；仅用于学术研究框架验证"
            : "按 config/data_sources.json 加载；仅使用许可覆盖的能力与字段",
        }));
        const recentBatches = readJsonl(path.join(dataDir, "aggregation_log.jsonl"), Number.MAX_SAFE_INTEGER)
          .filter((e) => e.kind === "aggregation")
          .sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")))
          .slice(0, 20);
        let resilience = null;
        let resilienceError = null;
        try {
          resilience = buildSourceResilience(providers, effectivePolicy());
        } catch (err) {
          resilienceError = err.message;
        }
        return json(res, 200, {
          ok: true,
          providers,
          provider_load_issues: loaded.issues,
          open_licensed_note: providers.some((p) => p.authorization === "open-licensed")
            ? "开放许可数据源：按 config/data_sources.json 加载；请核对许可文件与字段范围"
            : "开放许可数据源：当前未启用（新增 Provider 须提供许可条款引用 authorizationRef）",
          capabilities: CAPABILITY_CATALOG.map((c) => {
            const supporting = providers.filter((p) => p.capabilities.includes(c.id)).map((p) => p.name);
            return {
              capability: c.id, label: c.label, domain: c.domain, description: c.description,
              provider: supporting.join(", ") || "未配置",
              status: supporting.length
                ? (supporting.includes("synthetic") ? "synthetic-implemented" : "configured")
                : "unavailable",
            };
          }),
          archive: readArchiveMeta(dataDir),
          source_breakdown: sourceBreakdown(dataDir),
          recent_batches: recentBatches,
          source_registry: inspectSources({ root: ROOT }),
          resilience,
          resilience_error: resilienceError,
          latest_healthcheck: latestHealthcheck(),
          archive_coverage: (() => {
            try { return buildArchiveCoverage(dataDir); } catch (err) { return { error: err.message }; }
          })(),
        });
      }
      if (pathname === "/api/healthcheck" && req.method === "GET") {
        return json(res, 200, { ok: true, generated_at: nowIso(), ...latestHealthcheck() });
      }
      if (pathname === "/api/healthcheck" && req.method === "POST") {
        const body = await readJson(req);
        let capabilities;
        if (body.capabilities !== undefined) {
          if (!Array.isArray(body.capabilities) || body.capabilities.some((c) => typeof c !== "string" || !CAPS.includes(c))) {
            return errJson(res, 400, "INVALID_PARAM", "capabilities 必须是已定义能力 id 的数组");
          }
          capabilities = body.capabilities.length > 0 ? body.capabilities.slice() : undefined;
        }
        if (healthcheckInFlight) return errJson(res, 409, "HEALTHCHECK_IN_PROGRESS", "已有健康巡检在执行，请稍后再试");
        healthcheckInFlight = true;
        try {
          const result = await healthcheckRunner()({ capabilities });
          let snapshot = null;
          if (result && result.summary && result.summary.total > 0 && !result.error) {
            snapshot = writeHealthcheckSnapshot(result, { reportsDir });
            result.snapshot_file = snapshot.file;
          }
          const s = (result && result.summary) || {};
          audit("healthcheck", `multi_source=${s.multi_source || 0} consistent=${s.consistent || 0} inconsistent=${s.inconsistent || 0} failed=${s.failed || 0}`);
          return json(res, 200, {
            ok: true, result,
            saved_file: snapshot ? snapshot.file : null,
            latest_healthcheck: latestHealthcheck(),
          });
        } catch (err) {
          return errJson(res, 500, "HEALTHCHECK_FAILED", (err && err.message) || "健康巡检失败");
        } finally {
          healthcheckInFlight = false;
        }
      }
      if (pathname === "/api/aggregate" && req.method === "POST") {
        const body = await readJson(req);
        const capability = typeof body.capability === "string" && body.capability ? body.capability : "all";
        if (capability !== "all" && !CAPS.includes(capability)) {
          return errJson(res, 400, "INVALID_PARAM", "未知 capability");
        }
        const failover = body.failover === true;
        const agg = await aggregateInto(dataDir, capability, {
          failover,
          providers: injectedProviders || undefined,
          policy: failover && opts && opts.policy ? opts.policy : undefined,
          actor: "academic_admin",
        });
        if (agg.error) return errJson(res, 500, agg.error.code || "AGGREGATE_FAILED", agg.error.message || "聚合失败");
        audit("aggregate", `capability=${capability}${failover ? " failover=true" : ""} mode=${agg.mode} records=${agg.results.reduce((a, r) => a + (r.record_count || 0), 0)}`);
        return json(res, 200, {
          ok: agg.ok, mode: agg.mode, failover,
          results: agg.results, archive: readArchiveMeta(dataDir),
        });
      }
      if (pathname === "/api/archive" && req.method === "GET") {
        const cap = parsed.searchParams.get("capability") || "";
        if (cap && !CAPS.includes(cap)) return errJson(res, 400, "INVALID_PARAM", "未知 capability");
        const limit = clampInt(parsed.searchParams.get("limit"), 50, 1, 500);
        const offset = clampInt(parsed.searchParams.get("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
        const latestRaw = parsed.searchParams.get("latest");
        const result = await queryArchiveAsync(dataDir, {
          capability: cap,
          source: parsed.searchParams.get("source") || "",
          data_status: parsed.searchParams.get("data_status") || "",
          authorization: parsed.searchParams.get("authorization") || "",
          q: parsed.searchParams.get("q") || "",
          latest: latestRaw === null || latestRaw === "" ? true : latestRaw,
          order: "desc",
          limit,
          offset,
        });
        return json(res, 200, result);
      }
      if (pathname === "/api/archive/export" && req.method === "GET") {
        const cap = parsed.searchParams.get("capability") || "";
        if (cap && !CAPS.includes(cap)) return errJson(res, 400, "INVALID_PARAM", "未知 capability");
        const formatRaw = parsed.searchParams.get("format");
        const format = formatRaw === null || formatRaw === "" ? "jsonl" : String(formatRaw).trim().toLowerCase();
        if (format !== "jsonl" && format !== "csv") return errJson(res, 400, "INVALID_PARAM", "format 只支持 jsonl / csv");
        const latestRaw = parsed.searchParams.get("latest");
        const out = await createExportStream(dataDir, {
          capability: cap,
          source: parsed.searchParams.get("source") || "",
          data_status: parsed.searchParams.get("data_status") || "",
          authorization: parsed.searchParams.get("authorization") || "",
          q: parsed.searchParams.get("q") || "",
          latest: latestRaw === null || latestRaw === "" ? true : latestRaw,
          order: "desc",
        }, { format });
        const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "Z");
        const capPart = (cap || "archive").replace(/[^A-Za-z0-9_-]/g, "_");
        res.writeHead(200, {
          "Content-Type": out.contentType,
          "Content-Disposition": `attachment; filename="academic-${capPart}-${stamp}.${format}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "X-Export-Rows": String(out.count),
          "X-Export-Truncated": String(out.truncated),
        });
        try {
          for await (const chunk of out.chunks) {
            if (!res.write(chunk)) await new Promise((resolve) => res.once("drain", resolve));
          }
          res.end();
        } catch (err) {
          res.destroy(err);
        }
        return;
      }
      if (pathname === "/api/logs" && req.method === "GET") {
        const kind = (parsed.searchParams.get("kind") || "").trim();
        const limit = clampInt(parsed.searchParams.get("limit"), 200, 1, 500);
        const offset = clampInt(parsed.searchParams.get("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
        let items = readJsonl(path.join(dataDir, "aggregation_log.jsonl"), Number.MAX_SAFE_INTEGER)
          .concat(readJsonl(auditFile, Number.MAX_SAFE_INTEGER))
          .concat(callLogPath ? readJsonl(callLogPath, Number.MAX_SAFE_INTEGER) : []);
        if (kind) items = items.filter((e) => e.kind === kind);
        items.sort((a, b) => String(b.time || "").localeCompare(String(a.time || "")));
        const total = items.length;
        items = items.slice(offset, offset + limit);
        return json(res, 200, { ok: true, kind: kind || null, total, offset, limit, items });
      }
      if (pathname.startsWith("/api/members")) {
        return errJson(res, 404, "NOT_FOUND", "会员管理功能已移除");
      }
      return errJson(res, 404, "NOT_FOUND", "接口不存在");
    } catch (err) {
      if (err && err.status && err.code) return errJson(res, err.status, err.code, err.message);
      console.error("[academic-admin] error:", err && err.message);
      return errJson(res, 500, "INTERNAL_ERROR", "服务内部错误");
    }
  }

  return http.createServer((req, res) => { handle(req, res); });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let host = "127.0.0.1", port = 8766, dataDir = DEFAULT_DATA_DIR, password = process.env.ACADEMIC_ADMIN_PASSWORD || process.env.ZHIDAAPI_ADMIN_PASSWORD || "";
  let keysFile = process.env.ACADEMIC_API_KEYS_FILE || process.env.ACADEMIC_ADMIN_KEYS_FILE || path.join(ROOT, "logs", "api_keys.json");
  let cookieSecure = false;
  let callLogPath;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--host") host = args[++i];
    else if (args[i] === "--port") port = parseInt(args[++i], 10);
    else if (args[i] === "--data-dir") dataDir = args[++i];
    else if (args[i] === "--password") password = args[++i];
    else if (args[i] === "--keys-file") keysFile = args[++i];
    else if (args[i] === "--cookie-secure") cookieSecure = true;
    else if (args[i] === "--call-log") callLogPath = args[++i];
  }
  if (!password) {
    console.error("错误：必须通过环境变量 ACADEMIC_ADMIN_PASSWORD（或 ZHIDAAPI_ADMIN_PASSWORD）或 --password 设置管理密码");
    process.exit(1);
  }
  const server = createAdminServer({ password, dataDir, cookieSecure, callLogPath, keysFile });
  server.listen(port, host, () => {
    console.log(`academic-research admin serving on http://${host}:${port} (data: ${dataDir})`);
  });
}

module.exports = { createAdminServer, aggregateInto, buildSourceResilience, buildArchiveCoverage };
