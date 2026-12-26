#!/usr/bin/env node
"use strict";

const { queryBatch } = require("../src/query_batch");

/**
 * academic-research 只读访问 API（零依赖）。
 *
 * 形态：
 *   - HTTP REST：/api/v1/health、/catalog、/status、/archive、/archive/{capability}、
 *     /provider/{capability}、/openapi.json
 *   - MCP Streamable HTTP（无状态 JSON 响应模式）：POST /mcp
 *   - MCP stdio 由 mcp/server.js 提供，共用同一处理器与数据访问核心
 *
 * 安全：只允许监听回环地址；可选 Bearer token（ACADEMIC_DATA_API_TOKEN / --token）；
 * 只读、无写入接口；无 CORS；拒绝非回环 Origin。
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const cluster = require("cluster");
const zlib = require("zlib");
const { URL } = require("url");

const {
  API_VERSION, DISCLAIMER, DataAccessError,
  queryArchiveAsync, createExportStream, catalogPayload, fetchProviderData, statusPayload, sourcesPayload, dataDictionaryPayload,
  getArchiveMetrics,
} = require("../src/data_access");
const { CAPABILITY_IDS } = require("../src/catalog");
const { RealtimeGateway } = require("../src/realtime_gateway");
const { scanRealtimeCache, scanProviderCache } = require("../src/cache_gc");
const { aggregateMetricsSnapshots, summarizeWorker } = require("../src/metrics_aggregate");
const { ApiKeyStore } = require("../src/api_keys");
const { createCallLogger, DEFAULT_CALL_LOG_PATH } = require("../src/call_log");
const { IpRateLimiter } = require("../src/ip_rate_limiter");
const { DailyQuota } = require("../src/daily_quota");
const { buildOpenApiSpec } = require("./openapi");
const { createMcpHandler } = require("../mcp/server");
const { TOOLS: QUANT_TOOLS, runQuantTool, runAgentResearch } = require("../src/quant_agent");

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_DATA_DIR = path.join(ROOT, "data");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const MAX_MCP_BODY = 1024 * 1024;
const GZIP_MIN_BYTES = 1024;
const SERVICE_NAME = "academic-research";
const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
};

function integerOption(value, fallback, min) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= min ? n : fallback;
}

function clientIp(req) {
  const raw = req && req.socket && req.socket.remoteAddress ? String(req.socket.remoteAddress) : "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function rateHeaders(decision) {
  if (!decision || !decision.limited) return {};
  return {
    "X-RateLimit-Limit": String(decision.limit),
    "X-RateLimit-Remaining": String(decision.remaining),
    "X-RateLimit-Reset": String(Math.ceil(decision.resetAt / 1000)),
  };
}

function isLoopbackHost(host) {
  if (typeof host !== "string") return false;
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h === "::1") return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return Boolean(m && m.slice(1).every((o) => Number(o) <= 255));
}

function isLoopbackOrigin(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return isLoopbackHost(u.hostname);
  } catch (err) {
    return false;
  }
}

function archiveManifestStamp(dataDir) {
  // DuckDB-only 归档没有 manifest.json：以 archive.duckdb 的 stat 指纹作为失效依据；
  // 旧 JSONL 目录无 DuckDB 文件时才回退 manifest.json。
  for (const name of ["archive.duckdb", "manifest.json"]) {
    try {
      const st = fs.statSync(path.join(dataDir, name), { bigint: true });
      return `${st.mtimeNs}:${st.size}:${st.ino}`;
    } catch (err) { /* try next source */ }
  }
  return "missing";
}

/**
 * 归档查询的弱 ETag：由主归档文件指纹（mtimeNs:size:ino，追加后必变）+ 请求路径 + 排序后的查询参数
 * 计算。同一 URL 在归档未变化时 ETag 稳定；追加聚合后自动失效（下一次请求返回 200 与新 ETag）。
 * 弱校验（W/）允许 gzip 与 identity 表示共用同一校验器。
 */
function archiveEtag(dataDir, pathname, searchParams) {
  const pairs = Array.from(searchParams.entries()).sort((a, b) => (
    a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : (a[0] < b[0] ? -1 : 1)
  ));
  return 'W/"' + crypto.createHash("sha256").update(JSON.stringify([archiveManifestStamp(dataDir), pathname, pairs])).digest("hex").slice(0, 24) + '"';
}

function etagMatches(ifNoneMatch, etag) {
  if (typeof ifNoneMatch !== "string" || !ifNoneMatch.trim()) return false;
  const norm = (s) => String(s).trim().replace(/^W\//i, "");
  const target = norm(etag);
  return ifNoneMatch.split(",").some((part) => {
    const p = part.trim();
    return p === "*" || norm(p) === target;
  });
}

function conditionalNotModified(req, res, etag) {
  if (!etagMatches(req.headers["if-none-match"], etag)) return false;
  res.writeHead(304, {
    ETag: etag,
    "Cache-Control": "no-cache",
    Vary: "Accept-Encoding",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  res.end();
  return true;
}

function sha256Buf(s) {
  return crypto.createHash("sha256").update(String(s)).digest();
}

function tokenMatches(headerValue, expected) {
  const m = /^Bearer\s+(.+)$/i.exec(String(headerValue || ""));
  if (!m) return false;
  return crypto.timingSafeEqual(sha256Buf(m[1]), sha256Buf(expected));
}

function acceptsGzip(req) {
  const ae = req && req.headers && req.headers["accept-encoding"];
  return typeof ae === "string" && /(?:^|,|\s)gzip(?:\s*;|\s*,|\s*$)/i.test(ae);
}

function appendVary(headers, value) {
  const prev = headers.Vary || headers.vary;
  if (!prev) return { ...headers, Vary: value };
  const parts = String(prev).split(",").map((s) => s.trim().toLowerCase());
  if (parts.includes(value.toLowerCase())) return headers;
  return { ...headers, Vary: String(prev) + ", " + value };
}

/**
 * 统一响应发送：≥1 KiB 的可压缩响应带 `Vary: Accept-Encoding`，客户端声明 gzip 时压缩
 * （`Content-Encoding: gzip`，`Content-Length` 为压缩后字节数）。小响应/不支持压缩的保持原样。
 */
function sendBody(res, status, headers, raw, options) {
  const o = options || {};
  const source = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), "utf8");
  let body = source;
  let h = Object.assign({}, headers);
  const threshold = o.threshold === undefined ? GZIP_MIN_BYTES : o.threshold;
  if (o.compress !== false && source.length >= threshold) {
    h = appendVary(h, "Accept-Encoding");
    if (acceptsGzip(res._afReq)) {
      try {
        body = zlib.gzipSync(source, { level: 6 });
        h["Content-Encoding"] = "gzip";
        if (res._afHttpMetrics) res._afHttpMetrics.gzip_responses += 1;
      } catch (err) {
        body = source; // 压缩失败则退回 identity，不丢响应
      }
    }
  }
  h["Content-Length"] = String(body.length);
  res.writeHead(status, h);
  res.end(body);
}

function writeJson(res, status, payload, extraHeaders) {
  const raw = Buffer.from(JSON.stringify(payload), "utf8");
  sendBody(res, status, Object.assign({}, JSON_HEADERS, extraHeaders || {}), raw);
}

/**
 * 流式响应（导出用）：不预设 Content-Length（chunked），支持 gzip 包装与背压。
 * 返回 { write(chunk): Promise, end(): Promise, abort(err) }；write/end 在写入缓冲满时等待 drain。
 */
function beginStream(req, res, status, headers) {
  let h = appendVary(Object.assign({}, headers), "Accept-Encoding");
  let out = res;
  if (acceptsGzip(req)) {
    const gz = zlib.createGzip({ level: 6 });
    h["Content-Encoding"] = "gzip";
    if (res._afHttpMetrics) res._afHttpMetrics.gzip_responses += 1;
    gz.on("error", () => { try { res.destroy(); } catch (err) { /* ignore */ } });
    gz.pipe(res);
    out = gz;
  }
  res.writeHead(status, h);
  return {
    async write(chunk) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      if (!buf.length) return;
      if (!out.write(buf)) {
        await new Promise((resolve, reject) => {
          const onDrain = () => { out.removeListener("error", onError); resolve(); };
          const onError = (err) => { out.removeListener("drain", onDrain); reject(err); };
          out.once("drain", onDrain);
          out.once("error", onError);
        });
      }
    },
    async end() {
      if (out === res) {
        await new Promise((resolve) => res.end(resolve));
        return;
      }
      await new Promise((resolve) => {
        let done = false;
        const finish = () => { if (done) return; done = true; resolve(); };
        res.once("finish", finish);
        res.once("close", finish);
        out.end();
      });
    },
    abort() {
      try { out.destroy(); } catch (err) { /* ignore */ }
      try { if (!res.writableEnded) res.destroy(); } catch (err) { /* ignore */ }
    },
  };
}

function writeError(res, status, code, message, details, extraHeaders) {
  const payload = { ok: false, error: { code, message } };
  if (details !== undefined) payload.error.details = details;
  writeJson(res, status, payload, extraHeaders);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        reject(Object.assign(new Error("请求体过大"), { status: 413, code: "PAYLOAD_TOO_LARGE" }));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => { if (!tooLarge) resolve(Buffer.concat(chunks).toString("utf8")); });
    req.on("error", (err) => { if (!tooLarge) reject(err); });
  });
}

function archiveQueryFromSearch(searchParams, forcedCapability) {
  const options = {};
  for (const key of ["capability", "source", "data_status", "authorization", "q", "order", "limit", "offset"]) {
    const value = searchParams.get(key);
    if (value !== null) options[key] = value;
  }
  if (forcedCapability) options.capability = forcedCapability;
  const latestValue = searchParams.get("latest");
  options.latest = latestValue === null || latestValue === "" ? true : latestValue;
  return options;
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch (err) {
    throw new DataAccessError("INVALID_PARAM", "路径编码不合法", 400);
  }
}

/**
 * 多 worker 指标聚合（IPC）：
 * - 任意 worker 处理 GET /api/v1/metrics?aggregate=1（或 cluster CLI 下 workers>1 的默认请求）时，
 *   通过 primary 向其它 worker 收集 metricsPayload() 快照；
 * - primary 仅负责转发收集请求并汇总响应，不处理 HTTP；
 * - 任一 worker 无响应/超时则聚合视图只包含已收集到的 worker（aggregate.workers 反映实际数量）。
 */
function collectClusterMetrics(timeoutMs) {
  if (!cluster.isWorker || typeof process.send !== "function") return Promise.resolve([]);
  const collectId = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const waitMs = Number.isInteger(timeoutMs) && timeoutMs > 0 ? timeoutMs : 1500;
  return new Promise((resolve) => {
    let settled = false;
    const done = (snapshots) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.removeListener("message", onMessage);
      resolve(Array.isArray(snapshots) ? snapshots : []);
    };
    const onMessage = (msg) => {
      if (!msg || msg.type !== "metrics:aggregate:response" || msg.collectId !== collectId) return;
      done(msg.snapshots);
    };
    const timer = setTimeout(() => done([]), waitMs);
    if (typeof timer.unref === "function") timer.unref();
    process.on("message", onMessage);
    try {
      process.send({ type: "metrics:aggregate:request", collectId, timeoutMs: Math.max(100, waitMs - 200) });
    } catch (err) {
      done([]);
    }
  });
}

function setupPrimaryMetricsCoordinator() {
  if (!cluster.isPrimary) return;
  cluster.on("message", (requester, msg) => {
    if (!msg || typeof msg !== "object" || msg.type !== "metrics:aggregate:request" || typeof msg.collectId !== "string") return;
    const collectId = msg.collectId;
    const targets = Object.values(cluster.workers || {}).filter((w) => w && w !== requester && w.isConnected());
    const snapshots = [];
    if (targets.length === 0) {
      try { requester.send({ type: "metrics:aggregate:response", collectId, snapshots }); } catch (err) { /* ignore */ }
      return;
    }
    let remaining = targets.length;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cluster.removeListener("message", onWorkerMessage);
      try { requester.send({ type: "metrics:aggregate:response", collectId, snapshots }); } catch (err) { /* ignore */ }
    };
    const timer = setTimeout(finish, Number.isInteger(msg.timeoutMs) && msg.timeoutMs > 0 ? msg.timeoutMs : 1200);
    if (typeof timer.unref === "function") timer.unref();
    const onWorkerMessage = (worker, m) => {
      if (!m || m.type !== "metrics:snapshot:response" || m.collectId !== collectId) return;
      if (!targets.includes(worker)) return;
      if (m.snapshot && typeof m.snapshot === "object") snapshots.push({ ...m.snapshot, process: { ...(m.snapshot.process || {}), worker_id: m.workerId, pid: m.pid } });
      remaining -= 1;
      if (remaining <= 0) finish();
    };
    cluster.on("message", onWorkerMessage);
    for (const w of targets) {
      try { w.send({ type: "metrics:snapshot:request", collectId }); }
      catch (err) { remaining -= 1; if (remaining <= 0) { finish(); break; } }
    }
  });
}

function createDataApiServer(opts) {
  const options = opts || {};
  const host = options.host ? String(options.host) : "127.0.0.1";
  const allowNonLoopback = options.allowNonLoopback === true || options.allowNonLoopback === "true" || process.env.ACADEMIC_API_ALLOW_NON_LOOPBACK === "1";
  if (!allowNonLoopback && !isLoopbackHost(host)) {
    throw new Error("数据 API 只允许绑定回环地址（127.0.0.1 / localhost / ::1）");
  }
  const dataDir = path.resolve(options.dataDir || DEFAULT_DATA_DIR);
  const quantLakeDir = path.resolve(options.quantLakeDir || process.env.ACADEMIC_QUANT_LAKE_DIR || path.join(ROOT, "data-lake"));
  const token = options.token ? String(options.token) : "";
  const requireKey = options.requireKey === true || options.requireKey === "true" || options.requireKey === 1;
  const keysFilePath = path.resolve(options.keysFile || process.env.ACADEMIC_API_KEYS_FILE || process.env.ACADEMIC_ADMIN_KEYS_FILE || path.join(ROOT, "logs", "api_keys.json"));
  const apiKeys = options.apiKeyStore || new ApiKeyStore(keysFilePath);
  const callLogPathRaw = options.callLogPath !== undefined ? options.callLogPath : "";
  const callLogger = callLogPathRaw ? createCallLogger(path.resolve(String(callLogPathRaw))) : null;
  const configuredRateLimit = integerOption(
    options.rateLimitPerMinute === undefined ? process.env.ACADEMIC_API_RATE_LIMIT_PER_MINUTE : options.rateLimitPerMinute,
    600, 0,
  );
  const workerCount = integerOption(options.workerCount, 1, 1);
  // CLI cluster workers each own a limiter. Divide the configured budget so the aggregate
  // budget remains close to the requested per-IP limit when round-robin scheduling is used.
  // 0 表示关闭限流：多 worker 时也必须保持 0（否则 Math.max(1, 0) 会变成每 worker 1 次/分钟的隐性限流）。
  const effectiveRateLimit = configuredRateLimit <= 0
    ? 0
    : (workerCount > 1 ? Math.max(1, Math.floor(configuredRateLimit / workerCount)) : configuredRateLimit);
  const rateLimiter = new IpRateLimiter({
    limit: effectiveRateLimit,
    windowMs: integerOption(process.env.ACADEMIC_API_RATE_WINDOW_MS, 60000, 1000),
    maxIps: integerOption(process.env.ACADEMIC_API_RATE_MAX_IPS, 10000, 1),
  });
  const dailyQuota = new DailyQuota({
    filePath: options.quotaFile || process.env.ACADEMIC_API_QUOTA_FILE || path.join(ROOT, "logs", "api_quota.jsonl"),
    limit: integerOption(options.dailyQuota === undefined ? process.env.ACADEMIC_API_DAILY_QUOTA : options.dailyQuota, 100000, 0),
  });
  // Per-key tier limiter. The existing IP limiter remains the outer abuse
  // guard, while this window enforces each plan's advertised RPM.
  const keyRateWindows = new Map();
  function checkKeyRate(principal) {
    const limit = principal && Number.isInteger(principal.rate_limit_per_minute)
      ? Math.max(0, principal.rate_limit_per_minute) : 0;
    if (!limit) return { allowed: true, limited: false };
    const now = Date.now();
    const id = String(principal.id || "unknown");
    const current = (keyRateWindows.get(id) || []).filter((t) => now - t < 60000);
    if (current.length >= limit) {
      const retryAfterMs = Math.max(1, 60000 - (now - current[0]));
      keyRateWindows.set(id, current);
      return { allowed: false, limited: true, limit, used: current.length, retryAfterMs };
    }
    current.push(now);
    keyRateWindows.set(id, current);
    if (keyRateWindows.size > 10000) {
      for (const [key, values] of keyRateWindows) if (!values.length || now - values[values.length - 1] >= 60000) keyRateWindows.delete(key);
    }
    return { allowed: true, limited: true, limit, used: current.length, remaining: limit - current.length };
  }
  const providerCacheDir = path.resolve(options.providerCacheDir || process.env.ACADEMIC_CACHE_DIR || path.join(ROOT, ".cache", "provider"));
  // 进程级 HTTP 观测计数（供 GET /api/v1/metrics 读取；每个 worker 独立计数，响应带 pid 便于区分）。
  const httpMetrics = {
    requests_total: 0,
    status_counts: {},
    rate_limited: 0,
    quota_exceeded: 0,
    auth_failed: 0,
    gzip_responses: 0,
  };
  const openApi = buildOpenApiSpec();
  const realtime = options.realtimeGateway || new RealtimeGateway({
    root: ROOT,
    includeExternal: process.env.ACADEMIC_OFFLINE !== "1",
    realtimePolicy: options.realtimePolicy || undefined,
    sharedCacheDir: options.sharedCacheDir === undefined ? undefined : options.sharedCacheDir,
  });

  const mcpHandler = createMcpHandler({ dataDir, projectRoot: ROOT, realtimeGateway: realtime });

  function metricsPayload() {
    const now = Date.now();
    const mem = process.memoryUsage();
    const gatewayStats = realtime && typeof realtime.statsSnapshot === "function"
      ? realtime.statsSnapshot()
      : (realtime && typeof realtime.stats === "object" ? { ...realtime.stats } : null);
    const realtimeCacheDir = realtime && typeof realtime.sharedCacheDir === "string" ? realtime.sharedCacheDir : "";
    let readModel = null;
    try {
      const rm = require("../src/data_access").getReadModelMetrics;
      if (typeof rm === "function") readModel = rm();
    } catch (err) { readModel = null; }
    return {
      ok: true,
      api_version: API_VERSION,
      generated_at: new Date(now).toISOString(),
      disclaimer: DISCLAIMER,
      process: {
        pid: process.pid,
        worker_id: cluster.isWorker && cluster.worker ? cluster.worker.id : null,
        workers_configured: workerCount,
        uptime_s: Math.round(process.uptime() * 10) / 10,
        rss_bytes: mem.rss,
        heap_used_bytes: mem.heapUsed,
        heap_total_bytes: mem.heapTotal,
        external_bytes: mem.external,
      },
      http: {
        requests_total: httpMetrics.requests_total,
        status_counts: { ...httpMetrics.status_counts },
        rate_limited: httpMetrics.rate_limited,
        quota_exceeded: httpMetrics.quota_exceeded,
        auth_failed: httpMetrics.auth_failed,
        gzip_responses: httpMetrics.gzip_responses,
      },
      rate_limit: {
        configured_per_minute: configuredRateLimit,
        effective_per_minute: effectiveRateLimit,
        worker_count: workerCount,
        window_ms: rateLimiter.windowMs,
        ...rateLimiter.stats(),
      },
      quota: { limit_per_day: dailyQuota.limit },
      realtime: gatewayStats,
      archive: getArchiveMetrics(),
      read_model: readModel,
      cache: {
        realtime: scanRealtimeCache(realtimeCacheDir, { now }),
        provider: scanProviderCache(providerCacheDir, { now }),
      },
    };
  }

  function presentedKey(req) {
    const xKey = req.headers["x-api-key"];
    if (typeof xKey === "string" && xKey.trim()) return xKey.trim();
    const auth = req.headers.authorization;
    if (typeof auth === "string") {
      const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
      if (m) return m[1].trim();
    }
    return "";
  }

  /**
   * 统一鉴权：启用 requireKey（--require-key / ACADEMIC_DATA_REQUIRE_KEY=1）或配置静态 token 时生效。
   * 接受 8766 后台生成并在 logs/api_keys.json 共享的 API Key（X-API-Key 或 Authorization: Bearer），
   * 以及可选的静态 token（ACADEMIC_DATA_API_TOKEN / --token，兼容旧接入）。
   */
  function requireAuth(req, res) {
    if (!token && !requireKey) return { id: "anonymous" };
    const credentials = req.rawHeaders.filter((h, i) => i % 2 === 0 && /^(authorization|x-api-key)$/i.test(h));
    if (credentials.length > 1) {
      writeError(res, 400, "AMBIGUOUS_CREDENTIALS", "请只发送一个鉴权请求头");
      return false;
    }
    const candidate = presentedKey(req);
    if (candidate) {
      let principal = null;
      try { principal = apiKeys.authenticate(candidate, clientIp(req)); } catch (err) { principal = null; }
      if (principal) {
        if (!principal.ip_allowed) {
          writeError(res, 403, "IP_NOT_ALLOWED", "当前客户端 IP 不在该 API Key 的白名单内", { allowed_ips: principal.allowed_ips });
          return false;
        }
        return principal;
      }
    }
    if (token && tokenMatches(req.headers.authorization, token)) return { id: "static-token" };
    const hadCredential = Boolean(candidate) || Boolean(req.headers.authorization) || Boolean(req.headers["x-api-key"]);
    writeError(res, 401, hadCredential ? "INVALID_API_KEY" : "UNAUTHORIZED",
      hadCredential ? "API Key / token 无效或已撤销" : "需要有效的 API Key（X-API-Key 或 Authorization: Bearer）或 token", undefined, {
      "WWW-Authenticate": 'Bearer realm="academic-research"',
    });
    return false;
  }

  async function readAuthenticatedJson(req, res) {
    const principal = requireAuth(req, res);
    if (!principal) { httpMetrics.auth_failed += 1; return; }
    const keyRate = checkKeyRate(principal);
    if (!keyRate.allowed) {
      httpMetrics.rate_limited += 1;
      writeError(res, 429, "KEY_RATE_LIMITED", "已超过该 API Key 的每分钟调用额度", { limit: keyRate.limit, used: keyRate.used }, { "Retry-After": String(Math.max(1, Math.ceil(keyRate.retryAfterMs / 1000))) });
      return;
    }
    const quota = dailyQuota.check(principal.id, Number.isInteger(principal.daily_limit) ? principal.daily_limit : undefined);
    if (!quota.allowed) {
      httpMetrics.quota_exceeded += 1;
      writeError(res, 429, "DAILY_QUOTA_EXCEEDED", "已超过每日调用额度", { limit: quota.limit, used: quota.used, reset_at: new Date(quota.resetAt).toISOString() }, { "Retry-After": String(Math.max(1, Math.ceil((quota.resetAt - Date.now()) / 1000))) });
      return;
    }
    const ctype = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    if (ctype !== "application/json") {
      writeError(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type 须为 application/json");
      return;
    }
    let body;
    try {
      body = await readBody(req, MAX_MCP_BODY);
    } catch (err) {
      if (err && err.code === "PAYLOAD_TOO_LARGE") {
        writeError(res, 413, err.code, err.message);
      } else {
        writeError(res, 400, "BAD_REQUEST", "读取请求体失败");
      }
      return;
    }
    return body;
  }

  async function handleMcp(req, res) {
    const meta = res._afCallMeta;
    if (meta) meta.transport = "mcp_http";
    if (req.method !== "POST") {
      writeError(res, 405, "METHOD_NOT_ALLOWED",
        "本服务不提供 MCP GET SSE 流或会话删除；请使用 POST /mcp（无状态 JSON 响应模式）", undefined, { Allow: "POST" });
      return;
    }
    const body = await readAuthenticatedJson(req, res);
    if (body === undefined) return;
    let message;
    try {
      message = JSON.parse(body);
    } catch (err) {
      if (meta) { meta.action = "MCP parse error"; meta.ok = false; meta.error_code = -32700; }
      writeJson(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      return;
    }
    if (meta) {
      const isObject = message && typeof message === "object" && !Array.isArray(message);
      const rpcMethod = isObject && typeof message.method === "string" ? message.method : null;
      const tool = isObject && rpcMethod === "tools/call" && message.params && typeof message.params.name === "string"
        ? message.params.name
        : null;
      meta.rpc_method = rpcMethod;
      meta.tool = tool;
      meta.action = rpcMethod ? `MCP ${rpcMethod}${tool ? " " + tool : ""}` : "MCP invalid message";
    }
    let response;
    try {
      response = await mcpHandler.handle(message);
    } catch (err) {
      console.error("[data-api] mcp error:", err && err.message);
      response = { jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } };
    }
    if (meta) {
      if (!response) {
        meta.ok = true;
      } else if (response.error) {
        meta.ok = false;
        meta.error_code = response.error.code;
      } else if (response.result && response.result.isError) {
        meta.ok = false;
        const structured = response.result.structuredContent;
        meta.error_code = structured && structured.error && structured.error.code
          ? structured.error.code
          : "TOOL_ERROR";
      } else {
        meta.ok = true;
      }
    }
    if (!response) {
      res.writeHead(202, JSON_HEADERS);
      res.end();
      return;
    }
    writeJson(res, 200, response);
  }

  async function handle(req, res) {
    const parsed = new URL(req.url, "http://localhost");
    const pathname = (parsed.pathname.replace(/\/+$/, "") || "/");
    const startedAt = process.hrtime.bigint();
    const logMeta = {
      transport: "http",
      method: req.method,
      path: pathname,
      remote: req.socket.remoteAddress || null,
    };
    res._afCallMeta = logMeta;
    res.on("finish", () => {
      if (!callLogger) return;
      try {
        const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        const ok = logMeta.ok !== undefined ? Boolean(logMeta.ok) : res.statusCode < 400;
        const entry = {
          time: new Date().toISOString(),
          kind: "api_call",
          transport: logMeta.transport,
          method: logMeta.method,
          path: logMeta.path,
          action: logMeta.action || `${logMeta.method} ${logMeta.path}`,
          status: res.statusCode,
          ok,
          duration_ms: Math.round(elapsedMs * 1000) / 1000,
          remote: logMeta.remote,
        };
        if (logMeta.rpc_method) entry.rpc_method = logMeta.rpc_method;
        if (logMeta.tool) entry.tool = logMeta.tool;
        if (logMeta.error_code !== undefined && logMeta.error_code !== null) entry.error_code = logMeta.error_code;
        callLogger(entry);
      } catch (err) {
        console.error("[data-api] 写入调用日志失败：", err && err.message ? err.message : String(err));
      }
    });
    const origin = req.headers.origin;
    if (origin && !isLoopbackOrigin(origin)) {
      writeError(res, 403, "FORBIDDEN_ORIGIN", "只允许回环地址的 Origin");
      return;
    }

    // health/openapi 用于探活和客户端发现，metrics 用于运维观测（仍要求鉴权、不计每日额度），三者不受 per-IP 限流。
    if (pathname !== "/api/v1/health" && pathname !== "/api/v1/openapi.json" && pathname !== "/api/v1/metrics") {
      const decision = rateLimiter.check(clientIp(req));
      const headers = rateHeaders(decision);
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      if (!decision.allowed) {
        httpMetrics.rate_limited += 1;
        logMeta.error_code = "RATE_LIMITED";
        writeError(res, 429, "RATE_LIMITED", "请求频率超过该 IP 的限制，请稍后重试", {
          limit: decision.limit, window_ms: rateLimiter.windowMs, retry_after_ms: decision.retryAfterMs,
        }, { ...headers, "Retry-After": String(Math.max(1, Math.ceil(decision.retryAfterMs / 1000))) });
        return;
      }
    }

    if ([...parsed.searchParams.keys()].some(k => /^(api[-_]?key|access_token|token)$/i.test(k))) {
      writeError(res, 400, "INVALID_PARAM", "凭据只能通过请求头传递");
      return;
    }

    if (pathname === "/mcp") {
      await handleMcp(req, res);
      return;
    }

    if (!pathname.startsWith("/api/v1/")) {
      writeError(res, 404, "NOT_FOUND", "接口不存在");
      return;
    }
    if (pathname === "/api/v1/batch") {
      if (req.method !== "POST") return writeError(res, 405, "METHOD_NOT_ALLOWED", "请使用 POST", undefined, { Allow: "POST" });
      const body = await readAuthenticatedJson(req, res);
      if (body === undefined) return;
      let input;
      try { input = JSON.parse(body); }
      catch { return writeError(res, 400, "INVALID_JSON", "请求体须为 JSON"); }
      writeJson(res, 200, await queryBatch(dataDir, realtime, input));
      return;
    }
    if (pathname === "/api/v1/quant") {
      if (req.method !== "POST") return writeError(res, 405, "METHOD_NOT_ALLOWED", "请使用 POST", undefined, { Allow: "POST" });
      const body = await readAuthenticatedJson(req, res);
      if (body === undefined) return;
      let input;
      try { input = JSON.parse(body); }
      catch { return writeError(res, 400, "INVALID_JSON", "请求体须为 JSON"); }
      if (!input || typeof input !== "object" || Array.isArray(input) || typeof input.tool !== "string") {
        return writeError(res, 400, "INVALID_PARAM", "请求体须包含 tool 字符串和可选 args 对象");
      }
      const quantContext = { lakeDir: quantLakeDir, projectRoot: ROOT };
      try {
        const result = input.tool === "quant_research"
          ? await runAgentResearch(input.args || {}, quantContext)
          : await runQuantTool(input.tool, input.args || {}, quantContext);
        const errorStatus = result && result.ok === false && result.meta && Number.isInteger(result.meta.status) ? result.meta.status : 400;
        writeJson(res, result && result.ok === false ? errorStatus : 200, result);
      } catch (err) {
        const status = err && Number.isInteger(err.status) ? err.status : 400;
        writeError(res, status, err.code || "QUANT_ERROR", err.message || String(err));
      }
      return;
    }
    if (req.method !== "GET") {
      writeError(res, 405, "METHOD_NOT_ALLOWED", "本 API 只读，仅支持 GET", undefined, { Allow: "GET" });
      return;
    }

    if (pathname === "/api/v1/health") {
      writeJson(res, 200, {
        ok: true,
        service: SERVICE_NAME,
        api_version: API_VERSION,
        version: pkg.version,
        generated_at: new Date().toISOString(),
        capabilities: CAPABILITY_IDS.length,
        links: {
          openapi: "/api/v1/openapi.json",
          catalog: "/api/v1/catalog",
          archive: "/api/v1/archive",
          archive_by_capability: "/api/v1/archive/{capability}",
          archive_export: "/api/v1/archive/export",
          batch: "/api/v1/batch",
          quant: "/api/v1/quant",
          realtime: "/api/v1/realtime/{capability}",
          provider: "/api/v1/provider/{capability}",
          status: "/api/v1/status",
          sources: "/api/v1/sources",
          data_dictionary: "/api/v1/data-dictionary",
          mcp_http: "/mcp",
        },
        disclaimer: DISCLAIMER,
      });
      return;
    }
    if (pathname === "/api/v1/openapi.json") {
      writeJson(res, 200, openApi);
      return;
    }
    const principal = requireAuth(req, res);
    if (!principal) { httpMetrics.auth_failed += 1; return; }
    const keyRate = checkKeyRate(principal);
    if (!keyRate.allowed) {
      httpMetrics.rate_limited += 1;
      writeError(res, 429, "KEY_RATE_LIMITED", "已超过该 API Key 的每分钟调用额度", { limit: keyRate.limit, used: keyRate.used }, { "Retry-After": String(Math.max(1, Math.ceil(keyRate.retryAfterMs / 1000))) });
      return;
    }
    if (pathname === "/api/v1/metrics") {
      logMeta.action = "GET /api/v1/metrics";
      const local = metricsPayload();
      const aggregateParam = parsed.searchParams.get("aggregate");
      const localOnly = parsed.searchParams.get("local") === "1";
      // 多 worker 聚合视图：?aggregate=1 显式请求；cluster CLI 且 workers>1 时默认聚合；?local=1 只看本 worker。
      const wantAggregate = !localOnly && (
        aggregateParam === "1" || aggregateParam === "true" || (workerCount > 1 && cluster.isWorker)
      );
      if (!wantAggregate) {
        writeJson(res, 200, local);
        return;
      }
      let others = [];
      try {
        if (typeof options.collectWorkerMetrics === "function") others = await options.collectWorkerMetrics();
        else if (cluster.isWorker && workerCount > 1) others = await collectClusterMetrics(1500);
      } catch (err) {
        others = [];
      }
      const snapshots = [local, ...(Array.isArray(others) ? others : [])];
      const payload = {
        ...local,
        aggregate: aggregateMetricsSnapshots(snapshots),
        workers: snapshots.map(summarizeWorker).filter(Boolean),
        collection: { expected_workers: workerCount, collected_workers: snapshots.length, complete: snapshots.length >= workerCount },
      };
      writeJson(res, 200, payload);
      return;
    }
    const quota = dailyQuota.check(principal.id, Number.isInteger(principal.daily_limit) ? principal.daily_limit : undefined);
    if (!quota.allowed) {
      httpMetrics.quota_exceeded += 1;
      writeError(res, 429, "DAILY_QUOTA_EXCEEDED", "已超过每日调用额度", { limit: quota.limit, used: quota.used, reset_at: new Date(quota.resetAt).toISOString() }, { "Retry-After": String(Math.max(1, Math.ceil((quota.resetAt - Date.now()) / 1000))) });
      return;
    }

    if (pathname === "/api/v1/catalog") {
      writeJson(res, 200, catalogPayload(dataDir, Object.fromEntries(parsed.searchParams), realtime));
      return;
    }
    if (pathname === "/api/v1/status") {
      writeJson(res, 200, await statusPayload(dataDir, { projectRoot: ROOT }));
      return;
    }
    if (pathname === "/api/v1/sources") {
      writeJson(res, 200, sourcesPayload({ projectRoot: ROOT, dataDir }));
      return;
    }
    if (pathname === "/api/v1/data-dictionary") {
      writeJson(res, 200, dataDictionaryPayload({ projectRoot: ROOT }));
      return;
    }
    if (pathname === "/api/v1/archive") {
      const etag = archiveEtag(dataDir, pathname, parsed.searchParams);
      if (conditionalNotModified(req, res, etag)) return;
      const result = await queryArchiveAsync(dataDir, archiveQueryFromSearch(parsed.searchParams));
      writeJson(res, 200, result, { ETag: etag, "Cache-Control": "no-cache" });
      return;
    }
    if (pathname === "/api/v1/archive/export") {
      const formatRaw = parsed.searchParams.get("format");
      const format = formatRaw === null || formatRaw === "" ? "jsonl" : String(formatRaw).trim().toLowerCase();
      if (format !== "jsonl" && format !== "csv") {
        writeError(res, 400, "INVALID_PARAM", "format 只支持 jsonl / csv");
        return;
      }
      const out = await createExportStream(dataDir, archiveQueryFromSearch(parsed.searchParams), { format });
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "Z");
      const capPart = (parsed.searchParams.get("capability") || "archive").replace(/[^A-Za-z0-9_-]/g, "_");
      const filename = `academic-${capPart}-${stamp}.${format}`;
      const stream = beginStream(req, res, 200, Object.assign({}, JSON_HEADERS, {
        "Content-Type": out.contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Export-Rows": String(out.count),
        "X-Export-Truncated": String(out.truncated),
      }));
      try {
        for await (const chunk of out.chunks) await stream.write(chunk);
        await stream.end();
      } catch (err) {
        stream.abort();
      }
      return;
    }
    const archiveMatch = /^\/api\/v1\/archive\/([^/]+)$/.exec(pathname);
    if (archiveMatch) {
      const capability = safeDecode(archiveMatch[1]);
      if (!CAPABILITY_IDS.includes(capability)) {
        writeError(res, 404, "CAPABILITY_NOT_FOUND", `未知 capability：${capability}`, { allowed: CAPABILITY_IDS });
        return;
      }
      const etag = archiveEtag(dataDir, pathname, parsed.searchParams);
      if (conditionalNotModified(req, res, etag)) return;
      const result = await queryArchiveAsync(dataDir, archiveQueryFromSearch(parsed.searchParams, capability));
      writeJson(res, 200, result, { ETag: etag, "Cache-Control": "no-cache" });
      return;
    }
    const realtimeMatch = /^\/api\/v1\/realtime\/([^/]+)$/.exec(pathname);
    if (realtimeMatch) {
      const capability = safeDecode(realtimeMatch[1]);
      if (!CAPABILITY_IDS.includes(capability)) {
        writeError(res, 404, "CAPABILITY_NOT_FOUND", `未知 capability：${capability}`, { allowed: CAPABILITY_IDS });
        return;
      }
      const params = {};
      for (const [k, v] of parsed.searchParams) params[k] = v;
      const fields = params.fields?.split(",");
      delete params.fields;
      const result = await realtime.fetch(capability, params, fields);
      writeJson(res, 200, result);
      return;
    }
    const providerMatch = /^\/api\/v1\/provider\/([^/]+)$/.exec(pathname);
    if (providerMatch) {
      const capability = safeDecode(providerMatch[1]);
      if (!CAPABILITY_IDS.includes(capability)) {
        writeError(res, 404, "CAPABILITY_NOT_FOUND", `未知 capability：${capability}`, { allowed: CAPABILITY_IDS });
        return;
      }
      const params = {};
      for (const [k, v] of parsed.searchParams) params[k] = v;
      const result = await fetchProviderData(capability, params);
      writeJson(res, 200, result);
      return;
    }
    writeError(res, 404, "NOT_FOUND", "接口不存在");
  }

  const server = http.createServer((req, res) => {
    res._afReq = req;
    res._afHttpMetrics = httpMetrics;
    httpMetrics.requests_total += 1;
    res.on("finish", () => {
      const k = String(res.statusCode);
      httpMetrics.status_counts[k] = (httpMetrics.status_counts[k] || 0) + 1;
    });
    handle(req, res).catch((err) => {
      if (res.headersSent) {
        try { res.end(); } catch (e) { /* ignore */ }
        return;
      }
      if (err instanceof DataAccessError) {
        const extra = err.code === "REALTIME_BUSY" ? { "Retry-After": "1" } : undefined;
        writeError(res, err.status || 400, err.code || "INVALID_PARAM", err.message, err.details, extra);
        return;
      }
      console.error("[data-api] error:", err && err.message);
      writeError(res, 500, "INTERNAL_ERROR", "服务内部错误");
    });
  });
  server.requestTimeout = integerOption(options.requestTimeoutMs || process.env.ACADEMIC_API_REQUEST_TIMEOUT_MS, 30000, 1000);
  server.headersTimeout = integerOption(options.headersTimeoutMs || process.env.ACADEMIC_API_HEADERS_TIMEOUT_MS, 10000, 1000);
  server.keepAliveTimeout = integerOption(options.keepAliveTimeoutMs || process.env.ACADEMIC_API_KEEPALIVE_TIMEOUT_MS, 5000, 1000);
  server.maxRequestsPerSocket = integerOption(options.maxRequestsPerSocket || process.env.ACADEMIC_API_MAX_REQUESTS_PER_SOCKET, 1000, 1);
  server.dataApi = {
    host, dataDir, tokenConfigured: Boolean(token), requireKey, keysFile: keysFilePath, apiVersion: API_VERSION,
    callLogEnabled: Boolean(callLogger), rateLimitPerMinute: effectiveRateLimit,
    rateLimitConfiguredPerMinute: configuredRateLimit, rateLimitWindowMs: rateLimiter.windowMs,
  };
  // 供 cluster worker 的 IPC 指标收集使用（不写入任何文件）。
  server.metricsSnapshot = metricsPayload;
  return server;
}

function parseArgs(argv) {
  const out = {
    host: "127.0.0.1",
    allowNonLoopback: process.env.ACADEMIC_API_ALLOW_NON_LOOPBACK === "1",
    port: 8787,
    dataDir: DEFAULT_DATA_DIR,
    token: process.env.ACADEMIC_DATA_API_TOKEN || "",
    keysFile: process.env.ACADEMIC_API_KEYS_FILE || process.env.ACADEMIC_ADMIN_KEYS_FILE || path.join(ROOT, "logs", "api_keys.json"),
    // CLI 默认要求统一 API Key；显式 ACADEMIC_DATA_REQUIRE_KEY=0/false 或 --no-require-key 可关闭（仅本地开发用）。
    requireKey: !(process.env.ACADEMIC_DATA_REQUIRE_KEY === "0" || process.env.ACADEMIC_DATA_REQUIRE_KEY === "false"),
    realtimeCacheDir: process.env.ACADEMIC_REALTIME_CACHE_DIR !== undefined ? process.env.ACADEMIC_REALTIME_CACHE_DIR : path.join(ROOT, ".cache", "realtime"),
    callLog: process.env.ACADEMIC_API_CALL_LOG || DEFAULT_CALL_LOG_PATH,
    workers: Number(process.env.ACADEMIC_API_WORKERS || 1),
    rateLimitPerMinute: integerOption(process.env.ACADEMIC_API_RATE_LIMIT_PER_MINUTE, 600, 0),
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--host") out.host = argv[++i];
    else if (arg === "--allow-non-loopback") out.allowNonLoopback = true;
    else if (arg === "--port") out.port = Number(argv[++i]);
    else if (arg === "--data-dir") out.dataDir = argv[++i];
    else if (arg === "--token") out.token = argv[++i];
    else if (arg === "--keys-file") out.keysFile = argv[++i];
    else if (arg === "--require-key") out.requireKey = true;
    else if (arg === "--no-require-key") out.requireKey = false;
    else if (arg === "--realtime-cache-dir") out.realtimeCacheDir = argv[++i];
    else if (arg === "--no-realtime-cache") out.realtimeCacheDir = "";
    else if (arg === "--call-log") out.callLog = argv[++i];
    else if (arg === "--no-call-log") out.callLog = "";
    else if (arg === "--workers") out.workers = Number(argv[++i]);
    else if (arg === "--rate-limit-per-minute") out.rateLimitPerMinute = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") out.help = true;
    else if (arg.startsWith("--")) throw new Error(`未知参数：${arg}`);
  }
  if (!Number.isInteger(out.port) || out.port < 0 || out.port > 65535) {
    throw new Error("--port 必须是 0–65535 的整数");
  }
  if (!out.allowNonLoopback && !isLoopbackHost(out.host)) {
    throw new Error("--host 只允许回环地址（127.0.0.1 / localhost / ::1）");
  }
  if (!Number.isInteger(out.workers) || out.workers < 1 || out.workers > 64) {
    throw new Error("--workers 必须是 1–64 的整数");
  }
  if (!Number.isInteger(out.rateLimitPerMinute) || out.rateLimitPerMinute < 0) {
    throw new Error("--rate-limit-per-minute 必须是非负整数（0 表示关闭）");
  }
  return out;
}

function printHelp() {
  console.log(`用法：node api/server.js [options]

academic-research 只读访问 API（HTTP REST + MCP Streamable HTTP POST /mcp）。
默认仅允许绑定回环地址；生产容器可显式启用非回环监听；只读；MCP stdio 另见 node mcp/server.js。

选项：
  --host <host>       监听地址，默认 127.0.0.1（仅允许回环）
  --allow-non-loopback  允许生产容器监听非回环地址（必须配合 API Key 与反向代理）
  --port <port>       监听端口，默认 8787
  --data-dir <dir>    归档数据目录（默认 <project>/data）
  --token <token>     可选 Bearer token（默认读 ACADEMIC_DATA_API_TOKEN；不设置则不校验）
  --keys-file <file>  统一 API Key 存储文件（默认 ACADEMIC_API_KEYS_FILE / ACADEMIC_ADMIN_KEYS_FILE 或 <project>/logs/api_keys.json；与 8766 后台共用）
  --require-key       要求所有非 health/openapi 接口提供有效 API Key 或 token（CLI 默认开启）
  --no-require-key    关闭强制校验（仅本地开发/兼容旧接入；也可用 ACADEMIC_DATA_REQUIRE_KEY=0）
  --realtime-cache-dir <dir>  跨 worker 共享的实时快照缓存目录（默认 ACADEMIC_REALTIME_CACHE_DIR 或 <project>/.cache/realtime）
  --no-realtime-cache         关闭跨 worker 共享实时缓存（仅用每 worker 内存缓存；本地开发/测试用）
  --call-log <file>   调用日志文件（默认 ACADEMIC_API_CALL_LOG 或 <project>/logs/api_calls.jsonl）
  --no-call-log       关闭调用日志
  --workers <n>       多进程 worker 数（1–64，默认 1 或 ACADEMIC_API_WORKERS）；>1 时由 cluster 共享监听端口
  --rate-limit-per-minute <n>  单 IP 每滚动分钟请求上限，默认 600（0 关闭；多 worker 按 worker 数分摊）
  --help, -h          显示帮助

端点：
  GET  /api/v1/health
  GET  /api/v1/openapi.json
  GET  /api/v1/catalog
  GET  /api/v1/status
  GET  /api/v1/sources
  GET  /api/v1/archive
  GET  /api/v1/archive/{capability}
  GET  /api/v1/archive/export?format=jsonl|csv   （下载历史数据到本地）
  GET  /api/v1/realtime/{capability}            （实时查询：短 TTL 缓存 + 在途合并 + 并发上限 + stale 降级）
  GET  /api/v1/provider/{capability}
  POST /api/v1/batch
  POST /mcp

academic-research 数据可能包含合成样例（data_status=sample）与开放许可来源（open-licensed）；来源、归属与许可信息见每条记录的 source / authorization_ref / attribution 字段；仅为学术研究数据整理，不构成投资建议。`);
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
  if (args.workers > 1 && cluster.isPrimary) {
    setupPrimaryMetricsCoordinator();
    const displayHost = args.host === "::1" ? "[::1]" : args.host;
    console.log(`academic-research API 主进程已启动：http://${displayHost}:${args.port}（workers=${args.workers}；只读；仅回环；API Key 强制: ${args.requireKey ? "是" : "否"}；静态 token: ${args.token ? "已启用" : "未启用"}；keys 文件: ${path.resolve(args.keysFile)}）`);
    for (let i = 0; i < args.workers; i++) cluster.fork();
    cluster.on("exit", (worker, code, signal) => {
      if (code !== 0 && !worker.exitedAfterDisconnect) {
        console.error(`[data-api] worker ${worker.process && worker.process.pid} 退出：code=${code} signal=${signal || "-"}`);
      }
    });
    return 0;
  }
  let server;
  try {
    server = createDataApiServer({
      host: args.host, allowNonLoopback: args.allowNonLoopback, dataDir: args.dataDir, token: args.token, callLogPath: args.callLog,
      keysFile: args.keysFile, requireKey: args.requireKey, sharedCacheDir: args.realtimeCacheDir,
      rateLimitPerMinute: args.rateLimitPerMinute, workerCount: args.workers,
    });
  } catch (err) {
    console.error(err.message);
    return 1;
  }
  if (cluster.isWorker && typeof process.send === "function") {
    // 响应 primary 转发的指标收集请求（GET /api/v1/metrics 的多 worker 聚合视图使用）。
    process.on("message", (msg) => {
      if (!msg || msg.type !== "metrics:snapshot:request" || typeof msg.collectId !== "string") return;
      let snapshot = null;
      try { snapshot = typeof server.metricsSnapshot === "function" ? server.metricsSnapshot() : null; } catch (err) { snapshot = null; }
      try {
        process.send({
          type: "metrics:snapshot:response", collectId: msg.collectId,
          workerId: cluster.worker ? cluster.worker.id : null, pid: process.pid, snapshot,
        });
      } catch (err) { /* ignore */ }
    });
  }
  server.listen(args.port, args.host, () => {
    const addr = server.address();
    const port = addr && typeof addr === "object" ? addr.port : args.port;
    const displayHost = args.host === "::1" ? "[::1]" : args.host;
    if (!cluster.isWorker) {
      console.log(`academic-research API 已启动：http://${displayHost}:${port}`
        + `（data: ${path.resolve(args.dataDir)}；只读；仅回环；API Key 强制: ${args.requireKey ? "是" : "否"}；静态 token: ${args.token ? "已启用" : "未启用"}）`);
    }
  });
  return 0;
}

module.exports = { createDataApiServer, isLoopbackHost, isLoopbackOrigin };

if (require.main === module) {
  const code = main();
  if (code) process.exitCode = code;
}
