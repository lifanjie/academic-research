#!/usr/bin/env node
"use strict";

/**
 * ashareapi 公共契约快照 / 专业版字段核对（元数据只读）。
 *
 *   node tools/ashareapi_audit.js snapshot [--apply-coverage]
 *   node tools/ashareapi_audit.js check
 *   node tools/ashareapi_audit.js probe [--plan] [--max-requests 50] [--max-quota-units 10000]
 *
 * 凭据只从 ASHAREAPI_PRO_KEY 或 ASHAREAPI_PRO_KEY_FILE（仓库外受保护文件）读取，
 * 不接受命令行密钥、不打印、不落盘。--execute 是唯一发专业版权限请求的模式。
 */
const fs = require("fs");
const path = require("path");
const { performance } = require("perf_hooks");
const audit = require("../src/ashareapi_audit.js");

const ROOT = path.resolve(__dirname, "..");
const CONTRACT = path.join(ROOT, "config", "ashareapi-contract.json");
const LEDGER = path.join(ROOT, "config", "ashareapi-coverage.json");
const REPORT = path.join(ROOT, "docs", "ashareapi-contract-audit.md");
const PROBE_DOC = path.join(ROOT, "docs", "ashareapi-field-audit.md");
const DEFAULT_JSON = path.join(ROOT, "reports", "ashareapi-field-audit.json");
const DEFAULT_MD = path.join(ROOT, "reports", "ashareapi-field-audit.md");

const HIGH_COST_OR_COMPLEX = new Set([
  "/v1/market-kline", "/v1/kline-full", "/v1/kline-batch", "/v1/etf-kline-history",
  "/v1/quote-batch", "/v1/snapshot-batch", "/v1/fund-batch", "/v1/finance-batch",
  "/v1/technical-batch", "/v1/chip-batch", "/v1/shareholder-batch", "/v1/profile-batch",
  "/v1/backtest", "/v1/backtest-batch", "/v1/screen", "/v1/fund-flow", "/v1/auction",
]);
const SAFE_FIXTURES = Object.freeze({
  code: "sh600519", codes: "sh600519", symbol: "sh600519", index: "sh000300",
  q: "贵州茅台", keyword: "贵州茅台", period: "day",
  date: "2026-12-24", start_date: "2026-12-01", end_date: "2026-12-24",
  start: "2026-12-01", end: "2026-12-24", year: "2026",
  limit: 1, count: 1, page: 1, offset: 0,
});

function parseArgs(argv) {
  const out = { command: argv[0] || "check", applyCoverage: false, execute: false, resume: false, maxRequests: 50, maxRows: 2000, maxQuotaUnits: 10000, jsonOut: DEFAULT_JSON, mdOut: DEFAULT_MD };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply-coverage") out.applyCoverage = true;
    else if (a === "--execute") out.execute = true;
    else if (a === "--resume") out.resume = true;
    else if (a === "--plan") out.execute = false;
    else if (a === "--max-requests") out.maxRequests = Math.max(1, Math.min(100, Number.parseInt(argv[++i], 10) || out.maxRequests));
    else if (a === "--max-rows") out.maxRows = Math.max(1, Math.min(5000, Number.parseInt(argv[++i], 10) || out.maxRows));
    else if (a === "--max-quota-units") out.maxQuotaUnits = Math.max(0, Number.parseInt(argv[++i], 10) || out.maxQuotaUnits);
    else if (a === "--json-out") out.jsonOut = path.resolve(argv[++i] || out.jsonOut);
    else if (a === "--md-out") out.mdOut = path.resolve(argv[++i] || out.mdOut);
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

async function fetchText(url, options = {}) {
  const res = await fetch(url, {
    method: "GET", redirect: "follow",
    headers: { "user-agent": "academic-research-contract-audit/1.0", "accept": "application/json,text/html;q=0.9", ...(options.headers || {}) },
    signal: AbortSignal.timeout(options.timeoutMs || 45000),
  });
  if (!res.ok) throw new Error(`GET ${new URL(url).pathname} 返回 HTTP ${res.status}`);
  return { text: await res.text(), status: res.status, url: res.url };
}

async function snapshot(options = {}) {
  const fetchImpl = options.fetchImpl || fetchText;
  const [endpoints, tier, openapiRaw, terms, dataLicense] = await Promise.all([
    fetchImpl(audit.SOURCE_URLS.endpoints),
    fetchImpl(audit.SOURCE_URLS.proTier),
    fetchImpl(audit.SOURCE_URLS.openapi),
    fetchImpl(audit.SOURCE_URLS.terms).catch(() => null),
    fetchImpl(audit.SOURCE_URLS.dataLicense).catch(() => null),
  ]);
  const openapi = JSON.parse(openapiRaw.text);
  const ledger = JSON.parse(fs.readFileSync(LEDGER, "utf8"));
  const contract = audit.buildContract({ endpointsHtml: endpoints.text, tierHtml: tier.text, openapi, ledger });
  contract.policy.terms_evidence = terms ? { url: audit.SOURCE_URLS.terms, sha256: audit.sha256(terms.text) } : null;
  contract.policy.data_license_evidence = dataLicense ? { url: audit.SOURCE_URLS.dataLicense, sha256: audit.sha256(dataLicense.text) } : null;
  const errors = audit.validateContract(contract);
  if (errors.length) throw new Error(`公共契约校验失败：${errors.join("; ")}`);
  fs.writeFileSync(CONTRACT, JSON.stringify(contract, null, 2) + "\n", "utf8");
  if (options.applyCoverage) {
    const updated = audit.enrichLedger(ledger, contract);
    fs.writeFileSync(LEDGER, JSON.stringify(updated, null, 2) + "\n", "utf8");
  }
  fs.writeFileSync(REPORT, renderContractReport(contract), "utf8");
  return contract;
}

function renderContractReport(contract) {
  const s = contract.summary;
  const lines = [
    "# ashareapi 公共端点契约核对（自动生成）", "",
    "> 由 `node tools/ashareapi_audit.js snapshot` 生成。仅记录公开契约、访问分组和字段名，不含 Key、响应正文或样本值。",
    "> “免 Key”只表示匿名可访问；官方条款仍禁止再分发或向第三方提供数据，不等于开放许可。归档 Provider 不因本审计启用。", "",
    `- 抓取日期：${contract.captured_at}`,
    `- 官方端点声明：${s.declared_docs_total}（免费 ${s.declared_free} / 付费 ${s.declared_paid}）；文档链接 ${s.docs_slugs} 个`,
    `- OpenAPI：${s.openapi_v1_paths} 个 v1 路径 / ${s.openapi_v1_methods} 个方法（含写方法，按方法计数）`,
    `- 合并后端点数：${s.endpoints_total}；官方专业版权益页列出 ${s.pro_listed_total} 个；其中非平台、可 GET 的数据端点 ${s.pro_data_get_total} 个`,
    `- 字段尚未核对（无字段清单）：${s.fields_unobserved_endpoints} 个端点；不得把空字段清单当作“无字段”。`,
    `- 原台账有、契约中未找到：${s.ledger_missing_from_contract.length ? s.ledger_missing_from_contract.join(", ") : "无"}`, "",
    "## 访问级别", "", "| access_scope | 端点数 | 含义 |", "|---|---:|---|",
  ];
  const labels = {
    free: "官方标签为免费（仍需守使用条款）", standard_or_above: "标准版已有，专业版继续可用",
    pro_unlocked: "专业版解锁", institution_only: "机构版专属；专业版 Key 不探测",
    platform: "平台/协议/写入，不计作数据字段", unknown: "公共分组未识别，待核对",
  };
  for (const k of audit.ACCESS_SCOPES) lines.push(`| \`${k}\` | ${s.by_access_scope[k] || 0} | ${labels[k]} |`);
  lines.push("", "## 端点清单", "", "| path | access_scope | 方法 | 字段来源 | 已知字段数 | 摘要 |", "|---|---|---|---|---:|---|");
  for (const e of contract.endpoints) {
    const summary = String(e.summary || "—").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").slice(0, 90);
    lines.push(`| \`${e.path}\` | \`${e.access_scope}\` | ${e.methods.join("/") || "—"} | ${e.fields_source} | ${e.documented_fields.length} | ${summary} |`);
  }
  lines.push("", "## 使用条款边界", "", `- ${contract.policy.terms_note}`,
    "- 专业版探测需另设 `ASHAREAPI_PRO_KEY` 或 `ASHAREAPI_PRO_KEY_FILE`。`probe --execute` 仅保存字段名/类型、文档差异、行数和用量，不保存响应值。",
    "- 仅为学术研究数据整理，不构成投资建议。", "");
  return lines.join("\n");
}

function buildProbePlan(contract, { execute = false, maxRequests = 50, maxRows = 2000, maxQuotaUnits = 10000 } = {}) {
  const items = [];
  for (const ep of contract.endpoints) {
    if (!audit.PRO_SCOPES.has(ep.access_scope)) continue;
    if (ep.access_scope === "platform") continue;
    if (!ep.methods.includes("GET")) continue;
    const base = { path: ep.path, access_scope: ep.access_scope, execute };
    if (HIGH_COST_OR_COMPLEX.has(ep.path)) { items.push({ ...base, action: "skip", reason: "high_cost_or_complex" }); continue; }
    if (audit.NON_DATA_PLATFORM.has(ep.path)) { items.push({ ...base, action: "skip", reason: "platform_or_mutating" }); continue; }
    const params = {};
    let missing = null;
    for (const p of ep.query_parameters || []) {
      const hasFixture = Object.prototype.hasOwnProperty.call(SAFE_FIXTURES, p.name);
      const optionalProbe = ["code", "codes", "limit", "count"].includes(p.name);
      if (!p.required && !optionalProbe) continue;
      if (hasFixture) {
        let value = SAFE_FIXTURES[p.name];
        if ((p.name === "code" || p.name === "codes") && (ep.path === "/v1/etf" || ep.path.startsWith("/v1/etf-"))) value = "sh510300";
        if ((p.name === "code" || p.name === "codes" || p.name === "symbol") && ["/v1/fund-short", "/v1/fund-south", "/v1/rating"].includes(ep.path)) value = p.name === "code" || p.name === "symbol" ? "hk00700" : "hk00700";
        params[p.name] = value;
      } else if (p.enum && p.enum.length && p.required) params[p.name] = p.enum[0];
      else if (p.required) { missing = p.name; break; }
    }
    if (missing) { items.push({ ...base, action: "skip", reason: `missing_fixture:${missing}` }); continue; }
    // 不传可选日期，避免把日期参数误当必须；只读工具默认值由服务端决定。
    items.push({
      ...base, action: execute ? "probe" : "planned", params,
      reason: execute ? null : "plan_only",
      budget: { max_requests: maxRequests, max_rows: maxRows, max_quota_units: maxQuotaUnits },
    });
  }
  return items;
}

function numericUsage(payload) {
  if (!payload || typeof payload !== "object") return null;
  const found = [];
  const visit = (v, depth) => {
    if (!v || typeof v !== "object" || depth > 4) return;
    for (const [k, x] of Object.entries(v)) {
      if (/^(total_used|used_total|used|total_remaining|remaining_total|daily_used|today_used|quota_used|total_calls|calls_today|total_left|daily_left)$/i.test(k) && Number.isFinite(Number(x))) found.push(Number(x));
      else if (x && typeof x === "object") visit(x, depth + 1);
    }
  };
  visit(payload, 0);
  return found.length ? found : null;
}

function rowCountFromPayload(payload) {
  const data = payload && typeof payload === "object" && "data" in payload ? payload.data : payload;
  if (Array.isArray(data)) return data.length;
  if (data && typeof data === "object") {
    if (!Array.isArray(data) && Object.keys(data).length === 0) return 0;
    const n = Number(data.count ?? data.total ?? data.returned);
    return Number.isFinite(n) ? n : 1;
  }
  return 0;
}

/**
 * 可注入 fetch 的探测实现；结果不含任何响应值。
 */
async function probeContract(contract, options = {}) {
  const fetchImpl = options.fetchImpl || fetchText;
  const key = options.credential;
  const args = { execute: options.execute === true, maxRequests: options.maxRequests || 50, maxRows: options.maxRows || 2000, maxQuotaUnits: options.maxQuotaUnits || 10000 };
  if (!args.execute) return { mode: "plan_only", generated_at: new Date().toISOString(), plan: buildProbePlan(contract, args), calls: [], stopped_reason: "PLAN_ONLY" };
  if (!key) throw new Error("probe 需要内存中的专业版凭据");

  const apiGet = async (pathname, params = {}) => {
    const u = new URL(pathname, audit.API);
    for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    const res = await fetchImpl(u.toString(), { headers: { authorization: `Bearer ${key}`, accept: "application/json" }, timeoutMs: 45000, raw: true });
    const status = res.status;
    let payload = null;
    try { payload = JSON.parse(res.text); } catch (e) { payload = null; }
    return { status, payload };
  };

  const previousCalls = options.resume && options.previous && Array.isArray(options.previous.calls) ? options.previous.calls.filter((c) => c && c.path) : [];
  const out = { mode: "execute_metadata_only", generated_at: new Date().toISOString(), plan: buildProbePlan(contract, args), calls: previousCalls.slice(), stopped_reason: null, usage: { before: null, after: null } };
  let usageRaw = null;
  try { usageRaw = await apiGet("/v1/usage"); } catch (e) { usageRaw = { status: 0, payload: null }; }
  out.usage.before = usageRaw.status === 200 ? numericUsage(usageRaw.payload) : null;
  out.usage.tier = usageRaw.payload && typeof usageRaw.payload === "object"
    ? (usageRaw.payload.tier || (usageRaw.payload.data && typeof usageRaw.payload.data === "object" ? usageRaw.payload.data.tier : null) || usageRaw.payload.tier_name || null) : null;
  if (usageRaw.status !== 200 || out.usage.tier !== "pro") {
    out.stopped_reason = usageRaw.status === 200 ? "TIER_NOT_PRO" : `USAGE_HTTP_${usageRaw.status}`;
    return out;
  }
  let requests = 0;
  let rows = 0;
  let estimatedUnits = 0;
  const done = new Set(previousCalls.map((c) => c.path));
  const newCalls = [];
  let consecutiveNetworkErrors = 0;
  for (const item of out.plan) {
    if (item.action !== "planned" && item.action !== "probe") continue;
    if (item.action !== "probe") continue;
    if (done.has(item.path)) continue;
    if (requests >= args.maxRequests || rows >= args.maxRows || estimatedUnits >= args.maxQuotaUnits) { out.stopped_reason = "BUDGET_CAP"; break; }
    const started = performance.now();
    let r;
    try { r = await apiGet(item.path, item.params); }
    catch (e) {
      const call = { path: item.path, ok: false, error: "NETWORK_ERROR" };
      newCalls.push(call);
      consecutiveNetworkErrors += 1;
      if (consecutiveNetworkErrors >= 3) { out.stopped_reason = "NETWORK_ERROR_STOP"; break; }
      continue;
    }
    requests += 1;
    const payloadData = r.payload && typeof r.payload === "object" ? r.payload.data : null;
    const emptyEnvelope = r.status === 200 && r.payload && r.payload.ok === false
      && ((Array.isArray(payloadData) && payloadData.length === 0) || (payloadData && typeof payloadData === "object" && !Array.isArray(payloadData) && Object.keys(payloadData).length === 0));
    const call = { path: item.path, params: item.params, http_status: r.status, ok: r.status === 200 && Boolean(r.payload) && (r.payload.ok !== false || emptyEnvelope) };
    consecutiveNetworkErrors = 0;
    if (emptyEnvelope) call.empty_result = true;
    call.elapsed_ms = Math.round((performance.now() - started) * 100) / 100;
    if (!call.ok) {
      newCalls.push(call);
      estimatedUnits += 1;
      // HTTP 200 但业务/夹具返回非空错误信封：记为该端点本次未核验，不阻塞其它端点；
      // 付费/鉴权/限流/服务端错误仍立即停止，避免绕过或扩大消耗。
      if (r.status === 200 && r.payload) continue;
      out.stopped_reason = r.status === 429 ? "RATE_LIMITED_STOP" : r.status === 403 || r.status === 402 ? "ENTITLEMENT_STOP" : `HTTP_${r.status}_STOP`;
      break;
    }
    const meta = audit.schemaFromResponse(r.payload);
    call.rows = rowCountFromPayload(r.payload);
    call.fields = meta.data_field_paths;
    call.envelope_fields = meta.envelope_paths.map((x) => x.path).sort();
    rows += call.rows;
    estimatedUnits += Math.max(1, Math.ceil(call.rows / 2));
    call.estimated_units = Math.max(1, Math.ceil(call.rows / 2));
    newCalls.push(call);
  }
  out.calls.push(...newCalls);
  const after = await apiGet("/v1/usage").catch(() => ({ status: 0, payload: null }));
  out.usage.after = after.status === 200 ? numericUsage(after.payload) : null;
  out.totals = { calls_this_run: newCalls.length, calls_total_metadata: out.calls.length, rows_this_run: rows, estimated_units_this_run: estimatedUnits, max_requests: args.maxRequests, max_rows: args.maxRows, max_quota_units: args.maxQuotaUnits };
  return out;
}

function renderProbeMarkdown(result) {
  const lines = ["# ashareapi 专业版字段核对结果", "",
    "> 由 `tools/ashareapi_audit.js probe --execute` 生成。仅含端点、参数、字段名/类型、行数、耗时与用量；不含响应值或凭据。", "",
    `- 模式：${result.mode}；停止原因：${result.stopped_reason || "无"}`,
    `- 使用量：before=${JSON.stringify(result.usage?.before)} after=${JSON.stringify(result.usage?.after)} tier=${result.usage?.tier || "unknown"}`,
    `- 计划：planned ${result.plan?.filter((x) => x.action === "planned").length || 0} / skipped ${result.plan?.filter((x) => x.action === "skip").length || 0}`, "",
    "## 已执行端点", "", "| path | HTTP | 行数 | 耗时 ms | 字段数 |", "|---|---:|---:|---:|---:|"];
  for (const c of result.calls || []) lines.push(`| \`${c.path}\` | ${c.http_status || "—"} | ${c.rows ?? "—"} | ${c.elapsed_ms ?? "—"} | ${c.fields?.length ?? 0} |`);
  lines.push("", "## 未探测清单", "");
  for (const p of (result.plan || []).filter((x) => x.action === "skip")) lines.push(`- \`${p.path}\`：${p.reason}`);
  lines.push("", "> 仅为学术研究数据整理，不构成投资建议。", "");
  return lines.join("\n");
}

function checkOffline() {
  const contract = JSON.parse(fs.readFileSync(CONTRACT, "utf8"));
  const errors = audit.validateContract(contract);
  if (contract.summary.declared_docs_total !== null && contract.summary.endpoints_total < contract.summary.declared_docs_total) {
    errors.push(`契约端点数 ${contract.summary.endpoints_total} 小于官方声明 ${contract.summary.declared_docs_total}`);
  }
  const ledger = JSON.parse(fs.readFileSync(LEDGER, "utf8"));
  const missing = contract.endpoints.filter((c) => !ledger.endpoints.some((e) => audit.normalizePath(e.path) === c.path));
  if (missing.length) errors.push(`覆盖台账漏掉 ${missing.length} 个契约端点`);
  for (const c of contract.endpoints) {
    const e = ledger.endpoints.find((x) => audit.normalizePath(x.path) === c.path);
    if (e && e.access_scope !== c.access_scope) errors.push(`${c.path} access_scope 与契约不一致`);
  }
  if (errors.length) throw new Error(`审计契约检查失败：${errors.join("; ")}`);
  console.log(`ashareapi 契约一致：${contract.summary.endpoints_total} 端点；免费数据 ${contract.summary.by_access_scope.free}（OpenAPI 标 free ${contract.summary.openapi_free_tagged}）；专业版列出 ${contract.summary.pro_listed_total}、可探测数据 GET ${contract.summary.pro_data_get_total}；机构版专属 ${contract.summary.by_access_scope.institution_only}；字段未核对端点 ${contract.summary.fields_unobserved_endpoints}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("用法：node tools/ashareapi_audit.js snapshot [--apply-coverage] | check | probe [--plan|--execute] [--max-requests n] [--max-rows n] [--max-quota-units n]");
    return;
  }
  if (args.command === "snapshot") {
    const c = await snapshot({ applyCoverage: args.applyCoverage });
    console.log(`公共契约已生成：${c.summary.endpoints_total} 端点；专业版列出 ${c.summary.pro_listed_total}、可探测数据 GET ${c.summary.pro_data_get_total}；字段未核对端点 ${c.summary.fields_unobserved_endpoints}`);
  } else if (args.command === "check") {
    checkOffline();
  } else if (args.command === "apply-probe") {
    if (!fs.existsSync(args.jsonOut)) throw new Error(`缺少字段核对结果：${args.jsonOut}`);
    const probe = JSON.parse(fs.readFileSync(args.jsonOut, "utf8"));
    const ledger = JSON.parse(fs.readFileSync(LEDGER, "utf8"));
    const applied = audit.attachProbeMetadata(ledger, probe);
    fs.writeFileSync(LEDGER, JSON.stringify(applied.ledger, null, 2) + "\n", "utf8");
    fs.writeFileSync(PROBE_DOC, audit.renderProbeAuditMarkdown(probe, { addedFields: applied.addedFields }), "utf8");
    console.log(`字段核对结果已并入台账：更新端点 ${applied.endpointsUpdated}；新增候选字段 ${applied.addedFields}；文档 ${path.relative(ROOT, PROBE_DOC)}`);
  } else if (args.command === "probe") {
    const contract = JSON.parse(fs.readFileSync(CONTRACT, "utf8"));
    let result;
    if (args.execute) {
      const credential = audit.loadProbeCredential(process.env);
      let previous = null;
      if (args.resume && fs.existsSync(args.jsonOut)) { try { previous = JSON.parse(fs.readFileSync(args.jsonOut, "utf8")); } catch (err) { throw new Error("--resume 的既有字段核对结果 JSON 无法解析，拒绝覆盖"); } }
      result = await probeContract(contract, { credential, execute: true, resume: args.resume, previous, maxRequests: args.maxRequests, maxRows: args.maxRows, maxQuotaUnits: args.maxQuotaUnits });
    } else result = await probeContract(contract, { execute: false });
    fs.mkdirSync(path.dirname(args.jsonOut), { recursive: true });
    fs.writeFileSync(args.jsonOut, JSON.stringify(result, null, 2) + "\n", "utf8");
    fs.mkdirSync(path.dirname(args.mdOut), { recursive: true });
    fs.writeFileSync(args.mdOut, renderProbeMarkdown(result), "utf8");
    console.log(`字段核对：${result.mode}；计划 ${result.plan.length}；执行 ${result.calls.length}；停止 ${result.stopped_reason || "完成"}；结果不含响应值`);
  } else throw new Error(`未知命令：${args.command}`);
}

if (require.main === module) {
  main().catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exit(1); });
}

module.exports = { parseArgs, fetchText, snapshot, renderContractReport, buildProbePlan, probeContract, renderProbeMarkdown, numericUsage, rowCountFromPayload, CONTRACT, LEDGER, REPORT, PROBE_DOC };
