"use strict";

/**
 * ashareapi 公共契约快照与受控字段核对。
 *
 * 安全边界：
 * - snapshot 只处理公开网页/OpenAPI，不含凭据或数据行。
 * - probe 只读 GET、仅保存字段名/类型等结构元数据；响应正文、数值、样本行和
 *   Key 不进入返回值、日志或文件。调用方负责把输出限制为元数据。
 * - 这里的“免费”只表示免 Key 访问，不表示允许归档、派生或再分发。
 */
const crypto = require("crypto");

const SITE = "https://ashareapi.com";
const API = "https://api.ashareapi.com";
const SOURCE_URLS = Object.freeze({
  endpoints: `${SITE}/endpoints/`,
  proTier: `${SITE}/pricing/pro/`,
  openapi: `${API}/openapi.json`,
  terms: `${SITE}/terms/`,
  dataLicense: `${SITE}/data-license/`,
});

const ACCESS_SCOPES = Object.freeze(["free", "standard_or_above", "pro_unlocked", "institution_only", "platform", "unknown"]);
const PRO_SCOPES = new Set(["free", "standard_or_above", "pro_unlocked"]);
const NON_DATA_PLATFORM = new Set([
  "/v1/models", "/v1/challenge", "/v1/wiki", "/v1/health", "/v1/usage",
  "/v1/chat/completions", "/v1/messages", "/v1/responses",
  "/v1/watchlist", "/v1/watchlist/quotes", "/v1/messages",
  "/v1/agent-ask", "/v1/agent-research", "/v1/agent-search", "/v1/scanner",
  "/v1/scanner/snapshots", "/v1/analyst", "/v1/ip-whitelist",
]);

function sha256(value) {
  return crypto.createHash("sha256").update(typeof value === "string" ? value : Buffer.from(value)).digest("hex");
}

function decodeEntities(text) {
  return String(text)
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function htmlToText(html) {
  return decodeEntities(String(html || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function normalizePath(value) {
  const path = String(value || "").split("?")[0].replace(/\/+$/, "") || "/";
  return path.startsWith("/") ? path : `/${path}`;
}

function docsSlugForPath(path) {
  return normalizePath(path).replace(/^\/v1\//, "").replace(/\//g, "-");
}

function pathsFromText(text) {
  return unique(Array.from(String(text || "").matchAll(/\/v1\/[a-z0-9][a-z0-9/-]*/g), (m) => normalizePath(m[0])));
}

function parseEndpointsPage(html) {
  const text = htmlToText(html);
  const match = /共\s*(\d+)\s*个端点/.exec(text) || /(\d+)\s*个端点/.exec(text);
  const free = /免费\s*(\d+)\s*个/.exec(text);
  const paid = /付费\s*(\d+)\s*个/.exec(text);
  const slugs = unique(Array.from(String(html).matchAll(/href=["']\/?docs\/endpoints\/([a-z0-9-]+)\/?"/gi), (m) => m[1]));
  const counts = Object.fromEntries(Array.from(text.matchAll(/([a-z0-9-]+)（([^）]*?)）\s*—/g)).map((m) => [m[1], m[2]]));
  return {
    declared_total: match ? Number(match[1]) : null,
    declared_free: free ? Number(free[1]) : null,
    declared_paid: paid ? Number(paid[1]) : null,
    docs_slugs: slugs,
    endpoint_groups: counts,
  };
}

function parseOpenApi(doc) {
  const endpoints = [];
  for (const [rawPath, item] of Object.entries((doc && doc.paths) || {})) {
    const path = normalizePath(rawPath);
    if (!path.startsWith("/v1/")) continue;
    for (const [method, op] of Object.entries(item || {})) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
      const tags = Array.isArray(op.tags) ? op.tags.map(String) : [];
      const parameters = Array.isArray(op.parameters)
        ? op.parameters.filter((p) => p && p.in === "query" && p.name).map((p) => ({
          name: String(p.name),
          required: p.required === true,
          type: p.schema && p.schema.type ? String(p.schema.type) : null,
          enum: p.schema && Array.isArray(p.schema.enum) ? p.schema.enum.slice(0, 20) : null,
        }))
        : [];
      endpoints.push({
        path, method: method.toUpperCase(), summary: op.summary ? String(op.summary) : null,
        openapi_tags: tags, parameters,
      });
    }
  }
  return endpoints;
}

/** 从公开专业版权益页提取三组路径；这是访问级别，不是数据许可。 */
function parseTierPage(html) {
  const text = htmlToText(html);
  const startUnlocked = text.indexOf("本档解锁");
  const startStandard = text.indexOf("标准版 已有的", startUnlocked + 1);
  const startInstitution = text.indexOf("机构版才有的", startStandard + 1);
  if (startUnlocked < 0 || startStandard < 0 || startInstitution < 0) {
    throw new Error("专业版权益页结构变化：找不到三档端点分组");
  }
  return {
    pro_unlocked: pathsFromText(text.slice(startUnlocked, startStandard)),
    standard_or_above: pathsFromText(text.slice(startStandard, startInstitution)),
    institution_only: pathsFromText(text.slice(startInstitution)),
  };
}

function fieldNamesFromLedger(ep) {
  if (!ep || !Array.isArray(ep.fields)) return [];
  return ep.fields.map((f) => String(f.name || "")).filter(Boolean);
}

/**
 * 合并公开契约、权益分组和已有覆盖台账。只保留端点/字段库结构，不保留网页正文。
 */
function buildContract({ endpointsHtml, tierHtml, openapi, ledger, capturedAt = new Date().toISOString().slice(0, 10), urls = SOURCE_URLS } = {}) {
  if (!endpointsHtml || !tierHtml || !openapi) throw new Error("buildContract 需要 endpointsHtml、tierHtml、openapi");
  const page = parseEndpointsPage(endpointsHtml);
  const tier = parseTierPage(tierHtml);
  const apiEndpoints = parseOpenApi(openapi);
  const ledgerByPath = new Map((ledger && Array.isArray(ledger.endpoints) ? ledger.endpoints : []).map((e) => [normalizePath(e.path), e]));
  const ledgerBySlug = new Map((ledger && Array.isArray(ledger.endpoints) ? ledger.endpoints : []).map((e) => [e.slug, e]));
  const tierByPath = new Map();
  for (const scope of ["standard_or_above", "pro_unlocked", "institution_only"]) {
    for (const p of tier[scope] || []) tierByPath.set(normalizePath(p), scope);
  }
  const openapiByPath = new Map();
  for (const ep of apiEndpoints) {
    if (!openapiByPath.has(ep.path)) openapiByPath.set(ep.path, []);
    openapiByPath.get(ep.path).push(ep);
  }
  const rawKnownPaths = unique([
    ...Object.keys(openapi.paths || {}).filter((p) => normalizePath(p).startsWith("/v1/")).map(normalizePath),
    ...Array.from(tierByPath.keys()),
    ...Array.from(ledgerByPath.keys()),
  ]).sort();
  // OpenAPI 会把同一能力写成 /v1/x 与 /v1/x/{id}；后者已有基础路径时只保留基础端点，
  // 避免把路径参数分支误计为额外端点。
  const knownPaths = rawKnownPaths.filter((p) => !/\{[^}]+\}/.test(p) || !rawKnownPaths.includes(p.replace(/\/\{[^}]+\}/, "")));

  const endpoints = knownPaths.map((p) => {
    const ops = openapiByPath.get(p) || [];
    const methods = unique(ops.map((x) => x.method));
    const get = ops.find((x) => x.method === "GET") || ops[0] || null;
    const ledgerEp = ledgerByPath.get(p) || ledgerBySlug.get(docsSlugForPath(p)) || null;
    const tags = unique(ops.flatMap((x) => x.openapi_tags));
    const tierGroup = tierByPath.get(p) || (tags.includes("free") ? "free" : "unknown");
    let accessScope = tierGroup;
    if (tags.includes("free")) accessScope = "free";
    if (NON_DATA_PLATFORM.has(p)) accessScope = "platform";
    // 仅 GET 数据接口可被快照/probe；写方法单独保留，避免隐式执行。
    const docsSlug = (page.docs_slugs || []).find((s) => s === docsSlugForPath(p)) || (ledgerEp && ledgerEp.slug) || null;
    const docFields = fieldNamesFromLedger(ledgerEp);
    return {
      path: p,
      docs_slug: docsSlug,
      access_scope: accessScope,
      tier_group: tierGroup,
      methods,
      summary: get && get.summary ? get.summary : (ledgerEp && ledgerEp.note ? String(ledgerEp.note).slice(0, 180) : null),
      openapi_tags: tags,
      query_parameters: unique((ops.flatMap((x) => x.parameters || []).map((x) => JSON.stringify(x)))).map((x) => JSON.parse(x)),
      fields_source: ledgerEp ? "coverage_ledger" : "unobserved",
      documented_fields: docFields,
      ledger_slug: ledgerEp ? ledgerEp.slug : null,
    };
  });
  const observedPaths = new Set(endpoints.map((e) => e.path));
  const missing_from_contract = Array.from(ledgerByPath.keys()).filter((p) => !observedPaths.has(p));
  return {
    version: 1,
    captured_at: capturedAt,
    sources: {
      endpoints_page: urls.endpoints,
      pro_tier_page: urls.proTier,
      openapi: urls.openapi,
      terms: urls.terms,
      data_license: urls.dataLicense,
      public_hashes: {
        endpoints_page: sha256(endpointsHtml), pro_tier_page: sha256(tierHtml), openapi: sha256(JSON.stringify(openapi)),
      },
      openapi_version: openapi && openapi.openapi ? openapi.openapi : null,
    },
    policy: {
      keyless_is_not_open_license: true,
      archive_allowed_from_this_source: false,
      terms_note: "服务条款允许个人自用研究，禁止原样转售、再分发或向第三方提供；免 Key 访问不等于开放许可。此契约只作字段核对，不接入数据归档。",
    },
    summary: {
      declared_docs_total: page.declared_total,
      declared_free: page.declared_free,
      declared_paid: page.declared_paid,
      docs_slugs: page.docs_slugs.length,
      openapi_v1_paths: Array.from(new Set(apiEndpoints.map((e) => e.path))).length,
      openapi_v1_methods: apiEndpoints.length,
      endpoints_total: endpoints.length,
      by_access_scope: Object.fromEntries(ACCESS_SCOPES.map((s) => [s, endpoints.filter((e) => e.access_scope === s).length])),
      openapi_free_tagged: apiEndpoints.filter((e) => e.openapi_tags.includes("free")).length,
      pro_listed_total: unique([...tier.pro_unlocked, ...tier.standard_or_above]).length,
      pro_data_get_total: endpoints.filter((e) => PRO_SCOPES.has(e.tier_group) && e.access_scope !== "platform" && e.methods.includes("GET")).length,
      fields_unobserved_endpoints: endpoints.filter((e) => !e.documented_fields.length).length,
      ledger_missing_from_contract: missing_from_contract,
    },
    tier_paths: tier,
    endpoints,
  };
}

function validateContract(contract) {
  const errors = [];
  if (!contract || typeof contract !== "object") return ["契约不是对象"];
  const eps = Array.isArray(contract.endpoints) ? contract.endpoints : [];
  if (!eps.length) errors.push("endpoints 为空");
  const seen = new Set();
  for (const ep of eps) {
    if (!ep || typeof ep.path !== "string" || !ep.path.startsWith("/v1/")) errors.push("端点 path 无效");
    if (ep && seen.has(ep.path)) errors.push(`端点重复 ${ep.path}`);
    if (ep) seen.add(ep.path);
    if (!ACCESS_SCOPES.includes(ep.access_scope)) errors.push(`${ep.path}：未知 access_scope ${ep.access_scope}`);
    if (!Array.isArray(ep.documented_fields)) errors.push(`${ep.path}：documented_fields 不是数组`);
  }
  if (contract.summary && contract.summary.endpoints_total !== eps.length) errors.push("summary.endpoints_total 与 endpoints 数量不一致");
  if (contract.summary && contract.summary.by_access_scope) {
    for (const scope of ACCESS_SCOPES) {
      const count = eps.filter((e) => e.access_scope === scope).length;
      if (contract.summary.by_access_scope[scope] !== count) errors.push(`by_access_scope.${scope} 不一致`);
    }
  }
  return errors;
}

function enrichLedger(ledger, contract) {
  if (!ledger || !Array.isArray(ledger.endpoints)) throw new Error("覆盖台账缺少 endpoints");
  const byPath = new Map(ledger.endpoints.map((e) => [normalizePath(e.path), e]));
  const used = new Set();
  const contractPaths = new Set(contract.endpoints.map((e) => e.path));
  const kept = ledger.endpoints.filter((e) => contractPaths.has(normalizePath(e.path))).map((e) => {
    const p = normalizePath(e.path);
    const c = contract.endpoints.find((x) => x.path === p) || null;
    used.add(p);
    return {
      ...e,
      access_scope: c ? c.access_scope : (e.access_scope || "unknown"),
      docs_slug: c ? c.docs_slug : (e.docs_slug || null),
      contract_source: c ? "config/ashareapi-contract.json" : null,
    };
  });
  for (const c of contract.endpoints) {
    if (used.has(c.path)) continue;
    kept.push({
      slug: c.ledger_slug || c.docs_slug || c.path.replace(/^\/v1\//, "").replace(/\//g, "-"),
      path: c.path,
      access_scope: c.access_scope,
      docs_slug: c.docs_slug,
      contract_source: "config/ashareapi-contract.json",
      status: c.access_scope === "platform" ? "platform" : "fields_unobserved",
      priority: null,
      project_capabilities: [],
      source_route: null,
      note: c.access_scope === "institution_only"
        ? "机构版专属；专业版 Key 不探测，字段留待机构版契约/实测。"
        : "本次公共契约快照发现的新端点；字段尚未核对，不用文档摘要猜字段。",
      fields: (c.documented_fields || []).map((name) => ({ name, classification: "candidate" })),
    });
  }
  return {
    ...ledger,
    version: Math.max(Number(ledger.version) || 1, 2),
    updated_at: contract.captured_at || ledger.updated_at,
    contract_file: "config/ashareapi-contract.json",
    access_scope_values: ACCESS_SCOPES,
    endpoints: kept,
  };
}

/**
 * 把元数据探测结果并入覆盖台账：只追加新字段为 candidate，从不把“本次观测到”直接当成已映射，
 * 不删除文档字段。返回新对象，不修改入参。
 */
function attachProbeMetadata(ledger, probe) {
  if (!ledger || !Array.isArray(ledger.endpoints)) throw new Error("覆盖台账缺少 endpoints");
  const byPath = new Map((probe && Array.isArray(probe.calls) ? probe.calls : []).map((c) => [normalizePath(c.path), c]));
  const verifiedAt = String((probe && probe.generated_at) || new Date().toISOString()).slice(0, 10);
  let addedFields = 0;
  let endpointsUpdated = 0;
  const endpoints = ledger.endpoints.map((ep) => {
    const p = normalizePath(ep.path);
    const call = byPath.get(p);
    if (!call) return ep;
    endpointsUpdated += 1;
    const observed = Array.isArray(call.fields) ? Array.from(new Set(call.fields.map(String))).sort() : [];
    const existing = new Set((ep.fields || []).map((f) => String(f.name)));
    const documented = (ep.fields || []).map((f) => String(f.name));
    const status = !call.ok ? "failed" : (observed.length ? "fields_observed" : (call.empty_result ? "empty" : "no_fields_in_fixture"));
    const newFields = observed.filter((f) => !existing.has(f));
    const missingDocumented = documented.filter((f) => !observed.includes(f));
    const fields = (ep.fields || []).slice();
    for (const name of newFields) {
      fields.push({ name, classification: "candidate", note: `${verifiedAt} 专业版只读探测观测到字段，尚未完成来源映射/口径验证；仅作为候选。` });
      addedFields += 1;
    }
    return {
      ...ep, fields,
      latest_probe: {
        verified_at: verifiedAt, status, http_status: call.http_status || null, ok: call.ok === true,
        error: call.ok ? null : (call.error || null),
        rows_observed: Number(call.rows) || 0, observed_field_paths: observed,
        new_fields_observed: newFields, documented_fields_not_seen_in_fixture: missingDocumented,
        evidence_scope: "单次最小参数探针的字段结构；空结果/未出现字段不代表文档字段不存在，响应值未保存。",
      },
    };
  });
  return { ledger: { ...ledger, updated_at: verifiedAt, endpoints }, addedFields, endpointsUpdated };
}

function renderProbeAuditMarkdown(probe, stats = {}) {
  const calls = Array.isArray(probe && probe.calls) ? probe.calls : [];
  const ok = calls.filter((c) => c.ok === true);
  const withFields = ok.filter((c) => (c.fields || []).length > 0);
  const empty = ok.filter((c) => c.empty_result === true);
  const noFields = ok.filter((c) => !(c.fields || []).length && c.empty_result !== true);
  const failed = calls.filter((c) => c.ok !== true);
  const lines = [
    "# ashareapi 专业版字段核对结果（自动生成）", "",
    "> 由 `tools/ashareapi_audit.js probe --execute` 的元数据结果生成；只含端点、字段路径/数量、行数、耗时与用量，不含 Key、响应值或样本行。",
    "> 单次最小参数探针是结构证据，不等于所有参数分支；本次未出现/空结果不删除文档字段。新增字段只归为 candidate，不自动标记 mapped。", "",
    `- 探测日期：${String(probe && probe.generated_at || "").slice(0, 10)}；停止原因：${probe && probe.stopped_reason ? probe.stopped_reason : "计划内端点均已执行"}`,
    `- 已执行计划端点：${calls.length} / ${probe && Array.isArray(probe.plan) ? probe.plan.filter((x) => x.action === "probe").length : "—"}；成功 HTTP/信封 ${ok.length}；字段结构已观测 ${withFields.length}；合法空结果 ${empty.length}；无字段返回 ${noFields.length}；未取得结构 ${failed.length}`,
    stats.addedFields !== undefined ? `- 并入覆盖台账的新增候选字段：${stats.addedFields}（只增不改既有分类）` : "",
    "- 用量（仅元数据）：见报告 JSON 的 `usage.before/after`；未保存原始响应。", "",
    "## 端点结果", "", "| 端点 | 结果 | HTTP | 观测行数 | 观测字段路径数 | 备注 |", "|---|---|---:|---:|---:|---|",
  ].filter(Boolean);
  for (const c of calls) {
    const kind = !c.ok ? "未取得结构" : ((c.fields || []).length ? "已观测字段" : (c.empty_result ? "合法空结果" : "本次无字段"));
    const note = !c.ok ? (c.error || `HTTP ${c.http_status || "?"}`) : (c.empty_result ? "空结果信封，不新增字段" : ((c.fields || []).length ? "仅字段元数据" : "响应成功但此夹具未返回可列字段"));
    lines.push(`| \`${c.path}\` | ${kind} | ${c.http_status || "—"} | ${c.rows ?? 0} | ${(c.fields || []).length} | ${String(note).replace(/\|/g, "\\|")} |`);
  }
  lines.push("", "## 未实时探测的端点", "");
  for (const p of (probe && Array.isArray(probe.plan) ? probe.plan : []).filter((x) => x.action === "skip")) lines.push(`- \`${p.path}\`：${p.reason}`);
  lines.push("", "> 仅为学术研究数据整理，不构成投资建议。", "");
  return lines.join("\n");
}

function fieldTree(value, prefix = "", out = new Map(), depth = 0) {
  if (depth > 4) return out;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 10)) {
      if (item && typeof item === "object") fieldTree(item, prefix ? `${prefix}[]` : "[]", out, depth + 1);
    }
    return out;
  }
  if (!value || typeof value !== "object") return out;
  for (const [key, v] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    let kind = "null";
    if (v !== null) kind = Array.isArray(v) ? "array" : typeof v;
    if (!out.has(path)) out.set(path, new Set());
    out.get(path).add(kind);
    if (v && typeof v === "object") fieldTree(v, path, out, depth + 1);
  }
  return out;
}

/** 只抽取结构（路径/类型）；绝不保留响应值。 */
function schemaFromResponse(payload) {
  const tree = fieldTree(payload);
  const paths = Array.from(tree.entries()).map(([path, types]) => ({ path, types: Array.from(types).sort() }));
  const data = payload && typeof payload === "object" && "data" in payload ? payload.data : payload;
  const rows = Array.isArray(data) ? data.length : (data && typeof data === "object" ? 1 : 0);
  const dataTree = fieldTree(data);
  const dataFields = Array.from(new Set(Array.from(dataTree.keys()).map((p) => p.replace(/^\[\]\./, "")))).sort();
  return { envelope_paths: paths, data_field_paths: dataFields, rows_hint: rows };
}

function loadProbeCredential(env = process.env, fs = require("fs")) {
  const direct = env.ASHAREAPI_PRO_KEY;
  const file = env.ASHAREAPI_PRO_KEY_FILE;
  if (direct && file) throw new Error("ASHAREAPI_PRO_KEY 与 ASHAREAPI_PRO_KEY_FILE 只能设置一个");
  let key = direct || "";
  if (!key && file) {
    try { key = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim(); }
    catch (err) { throw new Error("无法读取 ASHAREAPI_PRO_KEY_FILE（不输出路径内容或凭据）"); }
  }
  key = String(key || "").trim();
  if (!key) throw new Error("缺少 ashareapi 专业版凭据：设置 ASHAREAPI_PRO_KEY 或 ASHAREAPI_PRO_KEY_FILE");
  return key;
}

function redactSecret(text, secret) {
  let s = String(text === undefined || text === null ? "" : text);
  if (secret) s = s.split(String(secret)).join("[REDACTED]");
  return s.replace(/(Authorization\s*:\s*Bearer\s+)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, "$1[REDACTED]");
}

module.exports = {
  SITE, API, SOURCE_URLS, ACCESS_SCOPES, PRO_SCOPES, NON_DATA_PLATFORM,
  sha256, htmlToText, normalizePath, docsSlugForPath, parseEndpointsPage, parseOpenApi, parseTierPage,
  buildContract, validateContract, enrichLedger, attachProbeMetadata, renderProbeAuditMarkdown, schemaFromResponse, loadProbeCredential, redactSecret,
};
