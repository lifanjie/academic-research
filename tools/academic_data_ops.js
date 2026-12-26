#!/usr/bin/env node
"use strict";

/**
 * 数据聚焦项目运维 CLI（零依赖）。
 *
 * 用途：给 data-focus agent 提供可核验的只读状态、数据目录、归档完整性检查、
 * 合规合成样例聚合与状态报告。所有归档写入都经 Aggregator / LocalArchive，
 * 不直接手改 data/ 下的 JSONL 或 manifest.json。
 */

const fs = require("fs");
const path = require("path");


const ROOT = path.resolve(__dirname, "..");
const { Aggregator, LocalArchive, keyFor } = require(path.join(ROOT, "index.js"));
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));
const {
  RECORD_SCHEMA_VERSION, RECORD_SCHEMA_FIELDS,
  CAPABILITY_CATALOG, CAPABILITY_IDS, DEFAULT_PARAMS, getCapability,
} = require(path.join(ROOT, "src/catalog.js"));
const {
  checkArchive, checkProviders, runCheck, logSummary, readJson, nowIso,
} = require(path.join(ROOT, "src/integrity.js"));
const { inspectSources } = require(path.join(ROOT, "src/source_registry.js"));
const { loadConfiguredProviders } = require(path.join(ROOT, "src/provider_loader.js"));
const { SourceRouter, loadSourcePolicy } = require(path.join(ROOT, "src/source_router.js"));
const {
  AccumulationStore, ACCUMULABLE_CAPABILITIES, DEFAULT_PRUNING, isAccumulable,
} = require(path.join(ROOT, "src/accumulation.js"));

const CAPABILITIES = CAPABILITY_IDS;

// 磁盘缓存目录（已在 .gitignore 中）。此前所有生产入口都没有传 cacheDir，
// FileCache 从未真正生效，每次取数都真实回源——这正是 AKShare 限流冷却的放大器。
// ACADEMIC_CACHE_DIR=off 可显式关闭（用于需要强制回源的核验场景）。
const DEFAULT_DATA_DIR = path.join(ROOT, "data");
const CACHE_DIR = process.env.ACADEMIC_CACHE_DIR === "off"
  ? null
  : path.resolve(process.env.ACADEMIC_CACHE_DIR || path.join(ROOT, ".cache", "provider"));
// 窗口型能力的旁路累积缓存目录：独立于 provider 缓存与 data/ 归档。
// ACADEMIC_ACCUMULATION_DIR=off 可关闭累积（用于需要「零累积」语义的核验场景）。
const ACCUMULATION_DIR = process.env.ACADEMIC_ACCUMULATION_DIR === "off"
  ? null
  : path.resolve(process.env.ACADEMIC_ACCUMULATION_DIR || path.join(ROOT, ".cache", "accumulation"));
// 累积裁剪策略：maxRows 行数上限、maxDays 数据日期跨度、maxAgeDays 合并时间 TTL、maxDataAgeDays 数据日期 TTL；0 表示关闭该维度。
function envPositiveIntOrDefault(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}
const ACCUMULATION_PRUNING = {
  maxRows: envPositiveIntOrDefault("ACADEMIC_ACCUMULATION_MAX_ROWS", DEFAULT_PRUNING.maxRows),
  maxDays: envPositiveIntOrDefault("ACADEMIC_ACCUMULATION_MAX_DAYS", DEFAULT_PRUNING.maxDays),
  maxAgeDays: envPositiveIntOrDefault("ACADEMIC_ACCUMULATION_MAX_AGE_DAYS", DEFAULT_PRUNING.maxAgeDays),
  maxDataAgeDays: envPositiveIntOrDefault("ACADEMIC_ACCUMULATION_MAX_DATA_AGE_DAYS", DEFAULT_PRUNING.maxDataAgeDays),
};

/**
 * 解析本次运行使用的缓存目录。
 *
 * 只有「跑在项目默认 data 目录」时才使用共享的项目级缓存；
 * 一旦 dataDir 是别处（测试的临时目录、受控调用的独立目录），缓存必须跟着 dataDir 走。
 * 否则临时目录的运行会读写真实项目缓存：既让测试断言被历史缓存污染，
 * 也会把测试用的假 provider 数据写进生产缓存。
 */
function resolveCacheDir(dataDir, injected) {
  if (process.env.ACADEMIC_CACHE_DIR === "off") return null;
  if (injected) return path.join(path.resolve(dataDir), ".cache");
  const resolved = path.resolve(dataDir);
  if (resolved !== path.resolve(DEFAULT_DATA_DIR)) return path.join(resolved, ".cache");
  return CACHE_DIR;
}

/**
 * 聚合写归档后的 DuckDB 读模型自动重建（fail-soft：失败只体现在结果的 read_model.ok=false，不影响归档写入）。
 * - opts.readModel === false 可显式关闭（以及 ACADEMIC_READMODEL=off）；
 * - 非默认 dataDir 默认不重建（除非显式 modelDir 或 ACADEMIC_READ_MODEL_DIR），避免在测试/试验目录产生派生文件；
 * - 仅当本次确有成功写入的记录时才尝试重建。
 */
async function maybeAutoRebuildReadModel(dataDir, opts, results) {
  if (opts && opts.readModel === false) return null;
  const wrote = Array.isArray(results) && results.some((r) => r && r.ok && (Number(r.record_count) || 0) > 0);
  if (!wrote) return null;
  try {
    const { autoRebuildReadModel } = require(path.join(ROOT, "src", "read_model.js"));
    const info = await autoRebuildReadModel(dataDir, { modelDir: opts && opts.modelDir });
    return info && info.skipped ? null : info;
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
}

function appendJsonl(file, obj) {
  if (process.env.ACADEMIC_STORAGE_BACKEND === "duckdb" && fs.existsSync(path.join(path.dirname(path.resolve(file)), "archive.duckdb"))) {
    const kind = path.basename(file, ".jsonl");
    return new DuckDBArchive(path.dirname(path.resolve(file)), { backend: "duckdb" }).appendLog(kind, obj);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + "\n", "utf8");
}

function readManifestInfo(dataDir) {
  const manifestPath = path.join(path.resolve(dataDir), "manifest.json");
  const duckPath = path.join(path.resolve(dataDir), "archive.duckdb");
  if (!fs.existsSync(manifestPath) && fs.existsSync(duckPath)) {
    const stats = new DuckDBArchive(dataDir, { readOnly: true }).stats();
    return { exists: true, storage: "duckdb", updated_at: stats.updated_at || null, created_at: null, version: 1, record_schema: RECORD_SCHEMA_VERSION, capabilities: Object.keys(stats.capabilities || {}).length, total_records: Object.values(stats.capabilities || {}).reduce((sum, c) => sum + (Number(c.total_records) || 0), 0) };
  }
  if (!fs.existsSync(manifestPath)) return { exists: false };
  try {
    const manifest = readJson(manifestPath);
    return {
      exists: true,
      updated_at: manifest.updated_at || null,
      created_at: manifest.created_at || null,
      version: manifest.version || null,
      record_schema: manifest.record_schema || null,
      capabilities: Object.keys(manifest.capabilities || {}).length,
      total_records: Object.values(manifest.capabilities || {})
        .reduce((sum, c) => sum + (Number(c.total_records) || 0), 0),
    };
  } catch (err) {
    return { exists: true, error: err.message };
  }
}

async function runStatus(options) {
  const opts = options || {};
  const dataDir = path.resolve(opts.dataDir || path.join(ROOT, "data"));
  const pkg = readJson(path.join(ROOT, "package.json"));
  const check = await runCheck(dataDir, { projectRoot: ROOT });
  let sourceRegistry;
  try {
    sourceRegistry = inspectSources({ root: ROOT });
  } catch (err) {
    sourceRegistry = { ok: false, error: err.message };
  }
  let providerLoad;
  try {
    providerLoad = loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
  } catch (err) {
    providerLoad = { ok: false, providers: [], issues: [{ source: "config", code: "PROVIDER_LOAD_FAILED", message: err.message }] };
  }
  const logStore = fs.existsSync(path.join(dataDir, "archive.duckdb")) ? new DuckDBArchive(dataDir, { readOnly: true }) : null;
  return {
    ok: check.ok,
    generated_at: nowIso(),
    project: { root: ROOT, name: pkg.name, version: pkg.version, node: process.version },
    record_schema: { version: RECORD_SCHEMA_VERSION, fields: RECORD_SCHEMA_FIELDS },
    capabilities: CAPABILITIES,
    catalog: CAPABILITY_CATALOG.map((c) => ({
      id: c.id, label: c.label, domain: c.domain, key: c.key,
      field_count: c.fields.length, default_params: c.defaultParams,
    })),
    providers: (providerLoad.providers || []).map((p) => ({
      name: p.name,
      authorization: p.authorization,
      capabilities: p.capabilities().length,
      authorization_ref: p.authorizationRef || null,
    })),
    provider_load: { ok: providerLoad.ok, issues: providerLoad.issues || [] },
    source_registry: sourceRegistry,
    archive: readManifestInfo(dataDir),
    check,
    logs: {
      aggregation: logStore ? { exists: true, entries: logStore.readLogs("aggregation_log", Number.MAX_SAFE_INTEGER).length } : logSummary(path.join(dataDir, "aggregation_log.jsonl")),
      admin_audit: logStore ? { exists: true, entries: logStore.readLogs("admin_audit", Number.MAX_SAFE_INTEGER).length } : logSummary(path.join(dataDir, "admin_audit.jsonl")),
    },
  };
}

async function runAggregate(options) {
  const opts = options || {};
  const dataDir = path.resolve(opts.dataDir || path.join(ROOT, "data"));
  const requested = opts.capability || "all";
  const targets = requested === "all" ? CAPABILITIES.slice() : [requested];
  const unsupported = targets.filter((c) => !CAPABILITIES.includes(c));
  if (unsupported.length > 0) {
    return { ok: false, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `未知 capability：${unsupported.join(", ")}` } };
  }
  fs.mkdirSync(dataDir, { recursive: true });
  let loaded;
  if (Array.isArray(opts.providers) && opts.providers.length > 0) {
    // 仅用于测试/受控注入：调用方提供的 provider 实例同样会经过 Aggregator/SourceRouter 的合规门禁。
    loaded = { ok: true, providers: opts.providers.slice(), issues: [] };
  } else {
    loaded = loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
  }
  if (!loaded.ok || loaded.providers.length === 0) {
    return {
      ok: false,
      error: {
        code: "PROVIDER_LOAD_FAILED",
        message: loaded.issues.map((i) => `${i.source}: ${i.message}`).join("；") || "没有可用的合规 provider",
        issues: loaded.issues,
      },
    };
  }
  let providers = loaded.providers;
  if (opts.source) {
    const source = String(opts.source).trim();
    providers = providers.filter((p) => p.name === source);
    if (providers.length === 0) {
      return {
        ok: false,
        error: {
          code: "SOURCE_NOT_FOUND",
          message: `未找到可用的 provider：${source}（当前可用：${loaded.providers.map((p) => p.name).join(", ")}）`,
        },
      };
    }
  }
  if (opts.failover) {
    if (opts.params !== undefined && opts.params !== null) {
      return { ok: false, error: { code: "INVALID_PARAM", message: "aggregate --failover 暂不支持 --params（failover 模式沿用默认参数）" } };
    }
    return runFailoverAggregate({
      dataDir, cacheDir: resolveCacheDir(dataDir, true), requested, targets, providers,
      policy: opts.policy || loadSourcePolicy(ROOT),
      actor: opts.actor || "academic_data_ops",
      readModel: opts.readModel, modelDir: opts.modelDir,
    });
  }
  const aggregator = new Aggregator({ providers, archiveDir: dataDir, cacheDir: resolveCacheDir(dataDir, Array.isArray(opts.providers) && opts.providers.length > 0) });
  if (opts.params !== undefined && opts.params !== null && targets.length !== 1) {
    return { ok: false, error: { code: "INVALID_PARAM", message: "aggregate 的 --params 仅在指定单个 capability 时可用" } };
  }
  const explicitParams = opts.params && typeof opts.params === "object" && !Array.isArray(opts.params) ? opts.params : null;
  const results = [];
  for (const cap of targets) {
    const res = await aggregator.aggregate(cap, explicitParams || DEFAULT_PARAMS[cap]);
    const log = {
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
      actor: "academic_data_ops",
    };
    appendJsonl(path.join(dataDir, "aggregation_log.jsonl"), log);
    results.push({
      capability: cap,
      ok: res.ok,
      record_count: res.record_count,
      archive: res.archive,
      conflicts: res.conflicts.length,
      sources: res.sources,
      errors: res.errors,
    });
  }
  const out = {
    ok: results.every((r) => r.ok),
    capability: requested,
    source: opts.source || null,
    data_dir: dataDir,
    results,
  };
  const readModel = await maybeAutoRebuildReadModel(dataDir, opts, results);
  if (readModel) out.read_model = readModel;
  return out;
}

/**
 * 策略驱动的容灾聚合（--failover）：对 config/source_policy.json 中配置了 order 的能力，
 * 依次尝试候选源，采用第一个成功源的数据写归档（只写该源，不重复请求）；没有 order 的能力
 * 沿用原有全源聚合语义。attempts / fallback_used 写入 aggregation_log.jsonl，差异不静默覆盖。
 */
async function runFailoverAggregate({ dataDir, cacheDir = resolveCacheDir(dataDir, false), requested, targets, providers, policy, actor, readModel: readModelOpt, modelDir }) {
  if (process.env.ACADEMIC_UPSTREAM_MODE === "realtime-only") throw new Error("历史 failover 聚合已停用：DuckDB-only 模式只允许实时网关访问上游");
  const router = new SourceRouter({ providers, policy, cacheDir });
  const order = (policy && policy.order) || {};
  const actorName = actor || "academic_data_ops";
  const results = [];
  let archive = null;
  for (const cap of targets) {
    const params = DEFAULT_PARAMS[cap] || {};
    const candidates = Array.isArray(order[cap]) ? order[cap] : [];
    if (candidates.length === 0) {
      // 未配置切换策略：沿用原有全源聚合语义（避免把口径不同的源当备份）。
      const aggregator = new Aggregator({ providers, archiveDir: dataDir, cacheDir });
      const res = await aggregator.aggregate(cap, params);
      appendJsonl(path.join(dataDir, "aggregation_log.jsonl"), {
        time: nowIso(), kind: "aggregation", action: "aggregate", mode: "failover-no-policy-all-sources",
        capability: cap, ok: res.ok, record_count: res.record_count,
        archive_file: res.archive ? res.archive.file : null,
        archive_total: res.archive ? res.archive.total_records : null,
        batch_id: res.archive ? res.archive.batch_id : null,
        record_schema_version: RECORD_SCHEMA_VERSION,
        conflicts: res.conflicts.length,
        sources: res.sources.map((s) => s.source),
        source_details: res.sources,
        params: res.params,
        errors: res.errors.map((e) => `${e.source}:${e.error && e.error.code}`),
        actor: actorName,
      });
      results.push({
        capability: cap, ok: res.ok, record_count: res.record_count, archive: res.archive,
        conflicts: res.conflicts.length, sources: res.sources, errors: res.errors,
        failover: false, fallback_used: false, attempts: [],
      });
      continue;
    }
    const fetched = await router.fetchWithFailover(cap, params);
    const attempts = (fetched.meta && fetched.meta.attempts) || fetched.attempts || [];
    const fallbackUsed = Boolean(fetched.meta && fetched.meta.fallback_used);
    if (!fetched.ok) {
      appendJsonl(path.join(dataDir, "aggregation_log.jsonl"), {
        time: nowIso(), kind: "aggregation", action: "aggregate", mode: "failover",
        capability: cap, ok: false, record_count: 0,
        archive_file: null, archive_total: null, batch_id: null,
        record_schema_version: RECORD_SCHEMA_VERSION, conflicts: 0,
        sources: attempts.map((a) => a.source), source_details: attempts,
        params, errors: [(fetched.error && fetched.error.code) || "ALL_SOURCES_FAILED"],
        attempts, fallback_used: fallbackUsed, actor: actorName,
      });
      results.push({
        capability: cap, ok: false, record_count: 0, archive: null, conflicts: 0,
        sources: [], errors: [fetched.error || { code: "ALL_SOURCES_FAILED" }],
        error: fetched.error || null, failover: true, fallback_used: fallbackUsed, attempts,
      });
      continue;
    }
    const chosen = providers.find((p) => p.name === fetched.source);
    if (!chosen) {
      results.push({
        capability: cap, ok: false, record_count: 0, archive: null, conflicts: 0, sources: [],
        errors: [{ code: "SOURCE_NOT_FOUND", message: `路由返回了未加载的来源：${fetched.source}` }],
        failover: true, fallback_used: fallbackUsed, attempts,
      });
      continue;
    }
    const rows = Array.isArray(fetched.data && fetched.data.rows) ? fetched.data.rows : [];
    const dataStatus = (fetched.meta && fetched.meta.data_status) || "unknown";
    const sourceDetail = {
      source: chosen.name, ok: true, count: rows.length, data_status: dataStatus,
      authorization: chosen.authorization, authorization_ref: chosen.authorizationRef || null,
    };
    let archiveInfo = null;
    if (rows.length > 0) {
      const records = rows.map((row) => ({
        capability: cap, key: keyFor(cap, params, row), source: chosen.name,
        authorization: chosen.authorization, authorization_ref: chosen.authorizationRef || null,
        data_status: dataStatus, params, value: row,
      }));
      if (!archive) archive = new LocalArchive(dataDir);
      archiveInfo = archive.append(cap, records, { params, sources: [sourceDetail], conflicts: 0 });
    }
    appendJsonl(path.join(dataDir, "aggregation_log.jsonl"), {
      time: nowIso(), kind: "aggregation", action: "aggregate", mode: "failover",
      capability: cap, ok: true, record_count: rows.length,
      archive_file: archiveInfo ? archiveInfo.file : null,
      archive_total: archiveInfo ? archiveInfo.total_records : null,
      batch_id: archiveInfo ? archiveInfo.batch_id : null,
      record_schema_version: RECORD_SCHEMA_VERSION, conflicts: 0,
      sources: [chosen.name], source_details: [sourceDetail], params, errors: [],
      attempts, fallback_used: fallbackUsed, actor: actorName,
    });
    results.push({
      capability: cap, ok: true, record_count: rows.length, archive: archiveInfo, conflicts: 0,
      sources: [sourceDetail], errors: [], source: chosen.name, failover: true,
      fallback_used: fallbackUsed, attempts,
    });
  }
  const out = { ok: results.every((r) => r.ok), capability: requested, source: null, data_dir: dataDir, mode: "failover", results };
  const readModel = await maybeAutoRebuildReadModel(dataDir, { readModel: readModelOpt, modelDir }, results);
  if (readModel) out.read_model = readModel;
  return out;
}

function formatCounts(map) {
  const entries = Object.entries(map || {});
  return entries.length ? entries.map(([k, v]) => `${k}=${v}`).join("，") : "-";
}

/**
 * 归档告警摘要：append-only 重复快照是正常快照语义，数量大但不需要逐条打印。
 * 其余告警（未登记文件、结构/契约异常等）始终逐条保留；总数与分类计数始终显示。
 */
function summarizeWarnings(warnings) {
  const list = Array.isArray(warnings) ? warnings : [];
  const duplicatePattern = /与第 \d+ 行 source\+key 重复/;
  const duplicateSnapshots = list.filter((w) => duplicatePattern.test(String(w)));
  const other = list.filter((w) => !duplicatePattern.test(String(w)));
  return {
    total: list.length,
    duplicateSnapshots: duplicateSnapshots.length,
    other,
    duplicateSamples: duplicateSnapshots.slice(0, 2),
  };
}

function renderWarningLines(warnings, opts = {}) {
  const list = Array.isArray(warnings) ? warnings : [];
  const prefix = opts.prefix || "  - WARN：";
  if (!list.length) return [];
  if (opts.allWarnings) return list.map((w) => `${prefix}${w}`);
  const summary = summarizeWarnings(list);
  const lines = [];
  if (summary.duplicateSnapshots > 0) {
    for (let i = 0; i < summary.duplicateSamples.length; i++) {
      lines.push(`${prefix}重复快照示例（${i + 1}/${summary.duplicateSnapshots}）：${summary.duplicateSamples[i]}`);
    }
    if (summary.duplicateSnapshots > summary.duplicateSamples.length) {
      lines.push(`${prefix}其余 ${summary.duplicateSnapshots - summary.duplicateSamples.length} 条重复快照告警同类已折叠（append-only 快照，非错误）`);
    }
  }
  for (const w of summary.other) lines.push(`${prefix}${w}`);
  lines.push(`${prefix}告警合计 ${summary.total} 条（重复快照 ${summary.duplicateSnapshots}、其他 ${summary.other.length}）；逐条查看加 --all-warnings，机器可读用 --json`);
  return lines;
}

function renderStatus(result, opts = {}) {
  const lines = [];
  const archiveSummary = result.check.archive.summary;
  lines.push(`# 数据聚焦项目状态（${result.generated_at}）`);
  lines.push("");
  lines.push(`- 项目：${result.project.name}@${result.project.version}（${result.project.root}）`);
  lines.push(`- Node：${result.project.node}`);
  lines.push(`- 记录结构：v${result.record_schema ? result.record_schema.version : RECORD_SCHEMA_VERSION}（新写入；历史记录允许缺省 schema_version）`);
  lines.push(`- 能力（${result.capabilities.length}）：${result.capabilities.join(" / ")}`);
  if (result.source_registry && result.source_registry.summary) {
    const s = result.source_registry.summary;
    lines.push(`- 数据源配置：已启用 ${s.enabled} / 待授权 ${s.pending_authorization} / 已排除 ${s.excluded || 0} / 阻塞 ${s.blocked}（外部源 ${s.requested_external} 个；详见 \`sources\` 命令）`);
  }
  if (result.provider_load && !result.provider_load.ok) {
    lines.push(`- Provider 加载问题：${(result.provider_load.issues || []).map((i) => `${i.source}: ${i.message}`).join("；") || "未知错误"}`);
  }
  lines.push("");
  lines.push("## 归档");
  if (result.archive.exists) {
    lines.push(`- 更新时间：${result.archive.updated_at || "-"}`);
    lines.push(`- capabilities：${result.archive.capabilities}，记录总数：${result.archive.total_records}`);
    lines.push(`- manifest：version=${result.archive.version || "-"}，record_schema=${result.archive.record_schema || "-"}`);
  } else {
    lines.push("- 尚无 manifest.json");
  }
  lines.push("");
  lines.push(`## 完整性检查：${result.check.ok ? "通过" : "失败"}`);
  lines.push(`- 归档：${result.check.archive.ok ? "通过" : "失败"}`
    + `（文件 ${archiveSummary.files}，记录 ${archiveSummary.parsed_records}）`);
  lines.push(`- 数据质量：重复快照 ${archiveSummary.duplicate_snapshots} 条，`
    + `结构 v2 ${archiveSummary.schema_v2_records} 条，历史结构 ${archiveSummary.legacy_records} 条`);
  lines.push(`- 来源：${formatCounts(archiveSummary.sources)}；授权：${formatCounts(archiveSummary.authorizations)}；`
    + `data_status：${formatCounts(archiveSummary.data_statuses)}`);
  for (const err of result.check.archive.errors) lines.push(`  - ERROR：${err}`);
  for (const line of renderWarningLines(result.check.archive.warnings, { allWarnings: opts.allWarnings })) lines.push(line);
  lines.push(`- 合成 provider 契约：${result.check.provider.ok ? "通过" : "失败"}`
    + `（${result.check.provider.name}/${result.check.provider.authorization}，`
    + `能力 ${result.check.provider.capabilities}，字段契约${result.check.provider.checks.every((c) => c.fields_match) ? "一致" : "不一致"}）`);
  for (const c of result.check.provider.checks) {
    if (!c.ok) lines.push(`  - ERROR：${c.capability} 失败（${c.error || "无数据或状态非 sample"}）`);
  }
  lines.push("");
  lines.push("## 数据目录");
  for (const cap of CAPABILITY_CATALOG) {
    lines.push(`- ${cap.id}（${cap.label}）：${cap.fields.length} 字段 · key=${cap.key} · ${cap.domain}`);
  }
  lines.push("");
  lines.push("## 日志");
  lines.push(`- 聚合日志：${result.logs.aggregation.entries} 条，最后时间 ${result.logs.aggregation.last_time || "-"}`);
  lines.push(`- 管理审计：${result.logs.admin_audit.entries} 条，最后时间 ${result.logs.admin_audit.last_time || "-"}`);
  lines.push("");
  lines.push(result.ok ? "结论：当前可运行，归档与合成样例契约一致。" : "结论：存在需要修复的问题，先处理上面的 ERROR。");
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed，如 AKShare），请以记录字段为准。");
  return lines.join("\n");
}

function renderCatalog(capabilityId) {
  const caps = capabilityId ? [getCapability(capabilityId)].filter(Boolean) : CAPABILITY_CATALOG;
  const lines = [];
  lines.push(`# 数据目录（记录结构 v${RECORD_SCHEMA_VERSION}）`);
  lines.push("");
  lines.push("## 归档记录字段");
  lines.push("");
  lines.push("| 字段 | 类型 | 必填 | 说明 |");
  lines.push("|---|---|---|---|");
  for (const f of RECORD_SCHEMA_FIELDS) {
    lines.push(`| ${f.name} | ${f.type} | ${f.required ? "是" : "否"} | ${f.description} |`);
  }
  lines.push("");
  lines.push("## 能力目录");
  for (const cap of caps) {
    lines.push("");
    lines.push(`### ${cap.id} · ${cap.label}（${cap.domain}）`);
    lines.push("");
    lines.push(cap.description);
    lines.push("");
    lines.push(`- 主键：\`${cap.key}\`（${cap.key_description}）`);
    lines.push(`- 默认参数：\`${JSON.stringify(cap.defaultParams)}\``);
    lines.push(`- 分区：${cap.partition}`);
    lines.push("");
    lines.push("| 字段 | 类型 | 单位 | 说明 |");
    lines.push("|---|---|---|---|");
    for (const f of cap.fields) {
      lines.push(`| ${f.name} | ${f.type} | ${f.unit || "-"} | ${f.description} |`);
    }
    if (cap.variants && cap.variants.length) {
      lines.push("");
      lines.push("字段变体：");
      for (const v of cap.variants) {
        lines.push(`- \`${JSON.stringify(v.params)}\`：${v.fields.map((f) => f.name).join(", ")}`);
      }
    }
  }
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议；数据目录为通用契约，实际 Provider 可能为 synthetic（sample）或 open-licensed（如 AKShare）；样例数据不代表真实行情、财务或新闻。");
  return lines.join("\n");
}

function renderSources(result) {
  const lines = [];
  lines.push("# 数据源配置与合规状态");
  lines.push("");
  lines.push(`- 配置版本：${result.version || "-"}；更新时间：${result.updated_at || "-"}`);
  const pendingEnable = (result.sources || []).filter((s) => s.status === "pending_authorization" && s.authorization === "open-licensed" && s.license_file_exists).length;
  lines.push(`- 合计 ${result.summary.total}：enabled ${result.summary.enabled} / pending_authorization ${result.summary.pending_authorization}（其中待启用 ${pendingEnable}）/ excluded ${result.summary.excluded || 0} / blocked ${result.summary.blocked}；外部源 ${result.summary.requested_external} 个`);
  lines.push(`- 策略：${result.policy}`);
  for (const s of result.sources) {
    lines.push("");
    lines.push(`## ${s.name}（${s.id}）`);
    lines.push("");
    let displayStatus = s.status;
    if (s.status === "pending_authorization" && s.authorization === "open-licensed" && s.license_file_exists) {
      displayStatus = "pending_authorization（待启用）";
    } else if (s.status === "excluded") {
      displayStatus = "excluded（已排除）";
    }
    lines.push(`- 类型：${s.kind}；状态：${displayStatus}；授权：${s.authorization || "未配置"}；许可文件：${s.authorization_ref || "-"}（${s.license_file_exists ? "存在" : "缺失/未提供"}）`);
    if (s.priority || s.credential_env) {
      const presence = typeof s.credential_env_present === "boolean"
        ? (s.credential_env_present ? "（已检测到）" : "（未检测到）") : "";
      lines.push(`- 优先接入：${s.priority || "-"}；凭据环境变量：${s.credential_env || "-"}${presence}`);
    }
    lines.push(`- 计划能力：${(s.capabilities || []).join(", ") || "-"}`);
    if (s.planned_capabilities && s.planned_capabilities.length) {
      lines.push(`- 规划能力：${s.planned_capabilities.join(", ")}`);
    }
    if (s.blockers && s.blockers.length) {
      lines.push("- 阻塞：");
      for (const b of s.blockers) lines.push(`  - ${b}`);
    }
    if (s.notes) lines.push(`- 说明：${s.notes}`);
  }
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议；当前启用的数据源仅 synthetic（data_status=sample）。");
  return lines.join("\n");
}

async function runReport(options) {
  const opts = options || {};
  const status = await runStatus(opts);
  const markdown = renderStatus(status);
  let written = null;
  if (opts.write) {
    const reportsDir = path.resolve(opts.reportsDir || path.join(ROOT, "reports"));
    fs.mkdirSync(reportsDir, { recursive: true });
    const stamp = status.generated_at.replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
    written = path.join(reportsDir, `data-focus-${stamp}.md`);
    fs.writeFileSync(written, markdown + "\n", "utf8");
  }
  return { ok: status.ok, markdown, written, status };
}

function parseParamsFlag(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (err) {
    throw new Error(`--params 不是合法 JSON：${err.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("--params 必须是 JSON 对象");
  return parsed;
}

function parseSourcesFlag(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  const list = String(raw).split(",").map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : null;
}

function createConfiguredRouter() {
  const loaded = loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
  if (!loaded.ok || loaded.providers.length === 0) {
    throw new Error(loaded.issues.map((i) => `${i.source}: ${i.message}`).join("；") || "没有可用的合规 provider");
  }
  return new SourceRouter({
    providers: loaded.providers,
    policy: loadSourcePolicy(ROOT),
    cacheDir: CACHE_DIR,
    // 空结果切换默认开启：主源返回 0 行可能是静默故障，自动尝试下一源；全空则回第一个空结果。
    emptyFallback: process.env.ACADEMIC_EMPTY_FALLBACK !== "off",
    accumulation: ACCUMULATION_DIR ? { dir: ACCUMULATION_DIR, pruning: ACCUMULATION_PRUNING } : null,
  });
}

/**
 * 只读容灾取数（不写归档）：按 source_policy.order 或 --sources 顺序尝试，失败自动切换。
 */
async function runFetch(options) {
  const opts = options || {};
  const capability = opts.capability;
  if (!CAPABILITIES.includes(capability)) {
    return { ok: false, capability, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `未知 capability：${capability}` } };
  }
  const params = opts.params && typeof opts.params === "object" ? opts.params : (DEFAULT_PARAMS[capability] || {});
  let router;
  try {
    router = opts.router || createConfiguredRouter();
  } catch (err) {
    return { ok: false, capability, params, error: { code: "PROVIDER_LOAD_FAILED", message: err.message } };
  }
  return router.fetchWithFailover(capability, params, { sources: opts.sources || undefined });
}

/**
   * 显式取窗口型能力的本地累积历史：正常容灾取数（成功即旁路 merge）后，
   * 返回按 catalog 主键去重后的全部累积行，使超出上游窗口的日期仍可回溯。
   * 累积写入 .cache/accumulation/，不写 data/ 归档。
   */
async function runAccumulated(options) {
  const opts = options || {};
  const capability = opts.capability;
  if (!CAPABILITIES.includes(capability)) {
    return { ok: false, capability, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `未知 capability：${capability}` } };
  }
  if (!isAccumulable(capability)) {
    return {
      ok: false, capability, error: {
        code: "NOT_ACCUMULABLE",
        message: `${capability} 未纳入累积白名单（主键不含日期或上游历史完整），可直接用 fetch`,
        allowed: Object.keys(ACCUMULABLE_CAPABILITIES),
      },
    };
  }
  const params = opts.params && typeof opts.params === "object" ? opts.params : (DEFAULT_PARAMS[capability] || {});
  let router;
  try {
    router = opts.router || createConfiguredRouter();
  } catch (err) {
    return { ok: false, capability, params, error: { code: "PROVIDER_LOAD_FAILED", message: err.message } };
  }
  if (!router.accumulation) {
    return { ok: false, capability, params, error: { code: "ACCUMULATION_DISABLED", message: "累积缓存未启用（ACADEMIC_ACCUMULATION_DIR=off）" } };
  }
  return router.fetchAccumulated(capability, params, { sources: opts.sources || undefined });
}

/**
   * 只读交叉校验（不写归档）：两个及以上源按主键逐字段比较，差异显式列出。
   */
async function runCrossCheck(options) {
  const opts = options || {};
  const capability = opts.capability;
  if (!CAPABILITIES.includes(capability)) {
    return { ok: false, capability, consistent: null, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `未知 capability：${capability}` }, sources: [] };
  }
  let params = opts.params && typeof opts.params === "object" ? opts.params : (DEFAULT_PARAMS[capability] || {});
  let router;
  try {
    router = opts.router || createConfiguredRouter();
  } catch (err) {
    return { ok: false, capability, params, consistent: null, error: { code: "PROVIDER_LOAD_FAILED", message: err.message }, sources: [] };
  }
  if (!(opts.params && typeof opts.params === "object")) {
    const policyParams = router && router.policy && router.policy.params && router.policy.params[capability];
    if (policyParams && typeof policyParams === "object" && !Array.isArray(policyParams)) params = policyParams;
  }
  return router.crossCheck(capability, params, { sources: opts.sources || undefined, tolerance: opts.tolerance });
}

/**
 * 把一次健康巡检结果落盘为结构化快照（reports/healthcheck-<UTC时间>.json），
 * 供后台「数据源与聚合」模块读取最近一次巡检结果；不属于 data/ 归档。
 */
function writeHealthcheckSnapshot(result, options) {
  const opts = options || {};
  const dir = path.resolve(opts.reportsDir || path.join(ROOT, "reports"));
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "-$1Z");
  const file = path.join(dir, `healthcheck-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ saved_at: nowIso(), generator: "academic_data_ops healthcheck", result }, null, 2) + "\n", "utf8");
  return { file, dir };
}

/**
 * 多源健康巡检（只读）：对 source_policy.json 中列出的能力逐项检查当前可用源数量，
 * 有 ≥2 个已加载候选源的能力实跑 crossCheck 并汇总一致/不一致/失败；
 * 单源/无源能力不发起网络请求，仅报告状态。ok = 存在多源能力且全部一致。
 */
async function runHealthCheck(options) {
  const opts = options || {};
  let router;
  let policy;
  try {
    if (opts.router) {
      router = opts.router;
      policy = opts.policy || router.policy || {};
    } else {
      const loaded = loadConfiguredProviders({ root: ROOT, includeExternal: process.env.ACADEMIC_OFFLINE !== "1" });
      if (!loaded.ok || loaded.providers.length === 0) {
        throw new Error(loaded.issues.map((i) => `${i.source}: ${i.message}`).join("；") || "没有可用的合规 provider");
      }
      policy = opts.policy || loadSourcePolicy(ROOT);
      router = new SourceRouter({ providers: loaded.providers, policy, cacheDir: CACHE_DIR });
    }
  } catch (err) {
    return {
      ok: false, error: { code: "PROVIDER_LOAD_FAILED", message: err.message }, results: [],
      summary: { total: 0, multi_source: 0, single_source: 0, no_source: 0, failover_only: 0, consistent: 0, inconsistent: 0, no_overlap: 0, failed: 0, partial_failures: 0 },
    };
  }
  const order = (policy && policy.order) || {};
  const cross = (policy && policy.crosscheck) || {};
  const caps = Array.isArray(opts.capabilities) && opts.capabilities.length > 0
    ? opts.capabilities.slice()
    : Array.from(new Set([...Object.keys(cross), ...Object.keys(order)]));
  const unknown = caps.filter((c) => !CAPABILITIES.includes(c));
  if (unknown.length > 0) {
    return {
      ok: false, error: { code: "CAPABILITY_NOT_SUPPORTED", message: `未知 capability：${unknown.join(", ")}` }, results: [],
      summary: { total: 0, multi_source: 0, single_source: 0, no_source: 0, failover_only: 0, consistent: 0, inconsistent: 0, no_overlap: 0, failed: 0, partial_failures: 0 },
    };
  }
  const names = typeof router.names === "function" ? router.names() : [];
  const results = [];
  for (const cap of caps) {
    const hasCrosscheck = Array.isArray(cross[cap]) && cross[cap].length > 0;
    const candidates = hasCrosscheck ? cross[cap].slice() : (Array.isArray(order[cap]) ? order[cap].slice() : []);
    const available = candidates.filter((name) => names.includes(name));
    const base = { capability: cap, candidates, available_sources: available };
    if (available.length < 2) {
      results.push({ ...base, multi_source: false, status: available.length === 1 ? "single_source" : "no_source" });
      continue;
    }
    if (!hasCrosscheck) {
      // 仅配置了 order（失败自动切换），没有 crosscheck 策略：不同源的条目通常不可逐条对齐，不做一致性判定。
      results.push({ ...base, multi_source: false, failover_only: true, status: "failover_only" });
      continue;
    }
    const policyParams = policy && policy.params && policy.params[cap];
    const params = (opts.params && opts.params[cap])
      || (policyParams && typeof policyParams === "object" && !Array.isArray(policyParams) ? policyParams : null)
      || DEFAULT_PARAMS[cap] || {};
    const res = await router.crossCheck(cap, params, { sources: available });
    let status;
    if (!res.ok) status = "failed";
    else if (res.consistent === true) status = "consistent";
    else if (res.consistent === false) status = "inconsistent";
    else status = "no_overlap";
    const allSources = res.sources || [];
    const sourcesFailed = allSources.filter((s) => s && s.ok === false)
      .map((s) => ({ source: s.source, error_code: s.error_code || null, error_message: s.error_message || null }));
    results.push({
      ...base, multi_source: true, status,
      overlap_keys: res.overlap_keys, matched_keys: res.matched_keys,
      compared_fields: res.compared_fields, discrepancies_count: res.discrepancies_count,
      fields_filter: res.fields_filter || null, warning: res.warning || null,
      ...(res.equivalents_applied ? { equivalents_applied: res.equivalents_applied } : {}),
      sources: allSources, sources_failed: sourcesFailed, error: res.error || null,
    });
  }
  const summary = {
    total: results.length,
    multi_source: results.filter((r) => r.multi_source).length,
    single_source: results.filter((r) => r.status === "single_source").length,
    no_source: results.filter((r) => r.status === "no_source").length,
    failover_only: results.filter((r) => r.status === "failover_only").length,
    consistent: results.filter((r) => r.status === "consistent").length,
    inconsistent: results.filter((r) => r.status === "inconsistent").length,
    no_overlap: results.filter((r) => r.status === "no_overlap").length,
    failed: results.filter((r) => r.status === "failed").length,
    partial_failures: results.filter((r) => r.multi_source && Array.isArray(r.sources_failed) && r.sources_failed.length > 0).length,
  };
  return {
    ok: summary.multi_source > 0 && summary.consistent === summary.multi_source && summary.partial_failures === 0,
    generated_at: new Date().toISOString(), summary, results,
  };
}

function parseArgs(argv) {
  const out = { command: "status", positionals: [], flags: {} };
  const rest = argv.slice();
  if (rest.length > 0 && !rest[0].startsWith("--")) out.command = rest.shift();
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg === "--json") out.flags.json = true;
    else if (arg === "--write") out.flags.write = true;
    else if (arg === "--all-warnings") out.flags.allWarnings = true;
    else if (arg === "--data-dir") out.flags.dataDir = rest[++i];
    else if (arg.startsWith("--data-dir=")) out.flags.dataDir = arg.slice("--data-dir=".length);
    else if (arg === "--source") out.flags.source = rest[++i];
    else if (arg.startsWith("--source=")) out.flags.source = arg.slice("--source=".length);
    else if (arg === "--sources") out.flags.sources = rest[++i];
    else if (arg.startsWith("--sources=")) out.flags.sources = arg.slice("--sources=".length);
    else if (arg === "--failover") out.flags.failover = true;
    else if (arg === "--no-readmodel-rebuild") out.flags.noReadModelRebuild = true;
    else if (arg === "--capabilities") out.flags.capabilities = rest[++i];
    else if (arg.startsWith("--capabilities=")) out.flags.capabilities = arg.slice("--capabilities=".length);
    else if (arg === "--reports-dir") out.flags.reportsDir = rest[++i];
    else if (arg.startsWith("--reports-dir=")) out.flags.reportsDir = arg.slice("--reports-dir=".length);
    else if (arg === "--params") out.flags.params = rest[++i];
    else if (arg.startsWith("--params=")) out.flags.params = arg.slice("--params=".length);
    else if (arg === "--help" || arg === "-h") out.flags.help = true;
    else if (arg.startsWith("--")) throw new Error(`未知参数：${arg}`);
    else out.positionals.push(arg);
  }
  return out;
}

function printHelp() {
  console.log(`用法：node tools/academic_data_ops.js <command> [options]

命令：
  status                       只读查看项目、归档与 provider 状态
  check                        只读校验 manifest/JSONL 完整性与 synthetic 契约
  catalog [capability]         查看数据目录与归档记录结构（--json 为机器可读）
  sources                      查看外部数据源配置、授权/许可状态与阻塞项（--json 为机器可读）
  aggregate [capability|all]   用合规 provider 聚合（默认 all，会追加归档；--source 可限定单个 provider；--failover 按 source_policy.order 自动切换，主源失败改用下一个源，无 order 的能力沿用全源聚合）
  fetch <capability>           只读容灾取数：按候选顺序尝试，失败自动切换到下一个源（不写归档）
  accumulated <capability>     窗口型能力累积历史：取数并合并 .cache/accumulation 中按主键去重的历史（不写归档；limitUp/brokenBoard/marketActivity/limitDown/strongPool/previousLimitUp）
  crosscheck <capability>      只读交叉校验：≥2 个源按主键逐字段比较，输出一致性与差异（不写归档）
  healthcheck                  只读多源健康巡检：对策略中列出的能力汇总多源一致/不一致/失败/单源状态（不写归档；多源能力会调用外部源；--write 另存快照 reports/healthcheck-*.json）
  report [--write]             输出 Markdown 状态报告；--write 写入 reports/

选项：
  --data-dir <dir>             指定数据目录（默认 <project>/data）
  --source <provider>          aggregate 时只使用指定 provider（名称须与配置 id 一致）
  --sources <a,b,...>          fetch/crosscheck 使用的候选 provider 顺序（缺省读 config/source_policy.json）
  --params '<json>'            fetch/crosscheck/aggregate（单个 capability、非 failover）的取数参数 JSON（缺省用数据目录默认参数）
  --failover                   aggregate 时启用策略驱动的自动切换（需要 config/source_policy.json 的 order）
  --no-readmodel-rebuild       aggregate 后不自动重建 DuckDB 读模型（默认：默认 data 目录写归档后自动重建，失败不影响归档）
  --capabilities <a,b,...>     healthcheck 只检查指定能力（缺省检查 source_policy 中列出的全部能力）
  --reports-dir <dir>          healthcheck --write 的快照目录（默认 <project>/reports）
  --json                       机器可读 JSON 输出（status/check/catalog/aggregate/healthcheck/accumulated）
  --all-warnings               status/check 文本输出逐条列出全部告警（默认折叠重复快照告警并保留计数）
  --write                      report 写入 reports/data-focus-<UTC时间>.md；healthcheck 写入 reports/healthcheck-<UTC时间>.json

环境变量：
  ACADEMIC_CACHE_DIR=off       关闭 provider 磁盘缓存（默认 .cache/provider）
  ACADEMIC_ACCUMULATION_DIR=off 关闭窗口型能力累积缓存（默认 .cache/accumulation）
  ACADEMIC_ACCUMULATION_MAX_ROWS 单能力累积行数上限，默认 5000，0 关闭行数裁剪
  ACADEMIC_ACCUMULATION_MAX_DAYS 单能力累积数据日期跨度上限(自然日)，默认 365，0 关闭跨度裁剪
  ACADEMIC_ACCUMULATION_MAX_AGE_DAYS 严格TTL(自然日)：按系统时钟与合并时间判过期，默认 365，0 关闭
  ACADEMIC_ACCUMULATION_MAX_DATA_AGE_DAYS 严格TTL(自然日)：按系统时钟与数据日期判过期，默认 365，0 关闭
  ACADEMIC_EMPTY_FALLBACK=off     关闭空结果切换（默认开启：主源0行时自动尝试下一源，全空则回第一个空结果）

退出码：0 通过；1 检查失败或命令错误。`);
}

async function main(argv) {
  const args = parseArgs(argv || process.argv.slice(2));
  const dataDir = args.flags.dataDir ? path.resolve(args.flags.dataDir) : path.join(ROOT, "data");
  if (!process.env.ACADEMIC_STORAGE_BACKEND && fs.existsSync(path.join(dataDir, "archive.duckdb"))) {
    process.env.ACADEMIC_STORAGE_BACKEND = "duckdb";
    process.env.ACADEMIC_UPSTREAM_MODE = process.env.ACADEMIC_UPSTREAM_MODE || "realtime-only";
  }
  if (args.flags.help || args.command === "help") {
    printHelp();
    return 0;
  }
  if (args.command === "status" || args.command === "check") {
    const result = args.command === "status" ? await runStatus({ dataDir }) : await runCheck(dataDir, { projectRoot: ROOT });
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else if (args.command === "status") console.log(renderStatus(result, { allWarnings: Boolean(args.flags.allWarnings) }));
    else {
      const s = result.archive.summary;
      console.log(`完整性检查：${result.ok ? "通过" : "失败"}`);
      console.log(`归档：${result.archive.ok ? "通过" : "失败"}（文件 ${s.files}，记录 ${s.parsed_records}）`);
      console.log(`数据质量：重复快照 ${s.duplicate_snapshots}，结构 v2 ${s.schema_v2_records}，历史结构 ${s.legacy_records}`);
      console.log(`合成 provider 契约：${result.provider.ok ? "通过" : "失败"}（能力 ${result.provider.capabilities}，`
        + `字段契约${result.provider.checks.every((c) => c.fields_match) ? "一致" : "不一致"}）`);
      for (const e of result.archive.errors) console.log(`ERROR：${e}`);
      for (const line of renderWarningLines(result.archive.warnings, { allWarnings: Boolean(args.flags.allWarnings), prefix: "WARN：" })) console.log(line);
      for (const c of result.provider.checks) if (!c.ok) console.log(`ERROR：provider ${c.capability} ${c.error || "失败"}`);
    }
    return result.ok ? 0 : 1;
  }
  if (args.command === "catalog") {
    const id = args.positionals[0] || "";
    if (id && !getCapability(id)) {
      console.error(`未知 capability：${id}（可选：${CAPABILITIES.join(", ")}）`);
      return 1;
    }
    if (args.flags.json) {
      console.log(JSON.stringify({
        ok: true,
        record_schema_version: RECORD_SCHEMA_VERSION,
        record_schema_fields: RECORD_SCHEMA_FIELDS,
        capabilities: id ? [getCapability(id)] : CAPABILITY_CATALOG,
      }, null, 2));
    } else {
      console.log(renderCatalog(id));
    }
    return 0;
  }
  if (args.command === "sources") {
    let result;
    try {
      result = inspectSources({ root: ROOT });
    } catch (err) {
      console.error(`读取数据源配置失败：${err.message}`);
      return 1;
    }
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else console.log(renderSources(result));
    return 0;
  }
  if (args.command === "aggregate") {
    const capability = args.positionals[0] || "all";
    const params = args.flags.params !== undefined ? parseParamsFlag(args.flags.params) : undefined;
    const result = await runAggregate({
      dataDir, capability, source: args.flags.source, failover: Boolean(args.flags.failover), params,
      readModel: !args.flags.noReadModelRebuild,
    });
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else if (!result.ok && result.error) {
      console.log(`聚合失败：${result.error.code} ${result.error.message}`);
    } else {
      console.log(`聚合 ${result.capability}${result.mode === "failover" ? "（failover 模式）" : ""}：${result.ok ? "完成" : "存在失败"}`);
      for (const r of result.results) {
        console.log(`- ${r.capability}: ok=${r.ok} records=${r.record_count} conflicts=${r.conflicts}`
          + `${r.failover ? ` source=${r.source || "-"} fallback_used=${Boolean(r.fallback_used)}` : ""}`
          + ` file=${r.archive ? r.archive.file : "-"} batch=${r.archive ? r.archive.batch_id : "-"}`);
      }
    }
    return result.ok ? 0 : 1;
  }
  if (args.command === "accumulated") {
    const capability = args.positionals[0];
    if (!capability) {
      console.error("用法：node tools/academic_data_ops.js accumulated <capability> [--sources a,b] [--params '<json>'] [--json]");
      return 1;
    }
    let params;
    let sources;
    try {
      params = parseParamsFlag(args.flags.params);
      sources = parseSourcesFlag(args.flags.sources);
    } catch (err) {
      console.error(err.message);
      return 1;
    }
    const result = await runAccumulated({ capability, params: params || undefined, sources: sources || undefined });
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else if (!result.ok) {
      console.log(`accumulated ${capability}：无法完成 ${result.error.code} ${result.error.message}`);
    } else {
      const acc = result.meta.accumulation || {};
      console.log(`accumulated ${capability}：成功，实际来源 ${result.source}，累积行 ${acc.accumulated_rows}/${result.data.count}（本次上游 ${acc.upstream_rows} 行）`);
      if (typeof acc.pruned === "number") {
        const bits = [];
        if (typeof acc.expired === "number" && acc.expired > 0) bits.push(`合并时间TTL ${acc.expired} 行`);
        if (typeof acc.expired_by_data === "number" && acc.expired_by_data > 0) bits.push(`数据日期TTL ${acc.expired_by_data} 行`);
        const detail = bits.length ? `（其中 ${bits.join("、")}）` : "";
        console.log(`本次裁剪：${acc.pruned} 行（maxRows/maxDays/maxAgeDays/maxDataAgeDays 策略）${detail}`);
      }
      console.log(`注意：${acc.note || ""}`);
    }
    return result.ok ? 0 : 1;
  }
  if (args.command === "fetch" || args.command === "crosscheck") {
    const capability = args.positionals[0];
    if (!capability) {
      console.error(`用法：node tools/academic_data_ops.js ${args.command} <capability> [--sources a,b] [--params '<json>'] [--json]`);
      return 1;
    }
    let params;
    let sources;
    try {
      params = parseParamsFlag(args.flags.params);
      sources = parseSourcesFlag(args.flags.sources);
    } catch (err) {
      console.error(err.message);
      return 1;
    }
    if (args.command === "fetch") {
      const result = await runFetch({ capability, params: params || undefined, sources: sources || undefined });
      if (args.flags.json) console.log(JSON.stringify(result, null, 2));
      else if (result.ok) {
        console.log(`fetch ${capability}：成功，实际来源 ${result.source}`);
        for (const a of (result.meta.attempts || [])) {
          const mark = a.empty_result ? "空结果→切换" : (a.ok ? "ok" : `失败(${a.error_code || "unknown"})`);
          console.log(`- ${a.source}: ${mark}`);
        }
        console.log(`fallback_used=${Boolean(result.meta.fallback_used)}`);
        if (result.meta.empty_fallback_used) {
          console.log(`空结果切换：${(result.meta.empty_sources || []).join(",")}（这些源0行，已从下一源取到数据）`);
        } else if (result.meta.empty_result) {
          console.log("所有候选源均为空结果，返回第一个源的空数据（非故障）");
        }
      } else {
        console.log(`fetch ${capability}：失败 ${result.error.code} ${result.error.message}`);
      }
      return result.ok ? 0 : 1;
    }
    const result = await runCrossCheck({ capability, params: params || undefined, sources: sources || undefined });
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else if (!result.ok) {
      console.log(`crosscheck ${capability}：无法完成 ${result.error.code} ${result.error.message}`);
      for (const s of (result.sources || [])) console.log(`- ${s.source}: ${s.ok ? `ok rows=${s.rows}` : `失败(${s.error_code || "unknown"})`}`);
    } else {
      console.log(`crosscheck ${capability}：${result.consistent === true ? "一致" : (result.consistent === false ? "存在差异" : "无法对齐主键")}`
        + `（overlap_keys=${result.overlap_keys}，matched_keys=${result.matched_keys}，compared_fields=${result.compared_fields}，discrepancies=${result.discrepancies_count}）`);
      for (const s of result.sources) console.log(`- ${s.source}: ${s.ok ? `ok rows=${s.rows}` : `失败(${s.error_code || "unknown"})`}`);
      if (result.warning) console.log(`WARN：${result.warning}`);
      for (const d of (result.discrepancies || []).slice(0, 10)) {
        console.log(`DIFF key=${d.key} field=${d.field} values=${JSON.stringify(d.values)} reason=${d.reason}`);
      }
      if (result.discrepancies_truncated) console.log("… 差异过多，已截断");
    }
    return result.ok && result.consistent === true ? 0 : 1;
  }
  if (args.command === "healthcheck") {
    let caps;
    if (args.flags.capabilities) caps = String(args.flags.capabilities).split(",").map((s) => s.trim()).filter(Boolean);
    const result = await runHealthCheck({ capabilities: caps });
    let snapshot = null;
    if (args.flags.write && result.summary && result.summary.total > 0) {
      snapshot = writeHealthcheckSnapshot(result, { reportsDir: args.flags.reportsDir });
      result.snapshot_file = snapshot.file;
    }
    if (args.flags.json) console.log(JSON.stringify(result, null, 2));
    else if (result.error && result.results.length === 0) {
      console.log(`healthcheck 失败：${result.error.code} ${result.error.message}`);
    } else {
      const s = result.summary;
      console.log(`多源健康巡检：${result.ok ? "全部多源能力一致" : "存在差异/失败/部分源失败"}（multi_source=${s.multi_source} consistent=${s.consistent} inconsistent=${s.inconsistent} no_overlap=${s.no_overlap} failed=${s.failed} partial_failures=${s.partial_failures || 0} single_source=${s.single_source} no_source=${s.no_source} failover_only=${s.failover_only}）`);
      for (const r of result.results) {
        if (r.multi_source) {
          console.log(`- ${r.capability}: ${r.status}（${r.available_sources.join(",")}；overlap=${r.overlap_keys} compared=${r.compared_fields} discrepancies=${r.discrepancies_count}${r.fields_filter ? ` fields=${r.fields_filter.join("/")}` : ""}${Array.isArray(r.sources_failed) && r.sources_failed.length ? `；失败源=${r.sources_failed.map((f) => `${f.source}:${f.error_code || "FAILED"}`).join(",")}` : ""}）`);
        } else {
          console.log(`- ${r.capability}: ${r.status}（可用 ${r.available_sources.join(",") || "无"}；候选 ${r.candidates.join(",") || "无"}）`);
        }
      }
      if (snapshot) console.log(`已写入巡检快照：${snapshot.file}`);
    }
    return result.ok ? 0 : 1;
  }
  if (args.command === "report") {
    const result = await runReport({ dataDir, write: Boolean(args.flags.write) });
    console.log(result.markdown);
    if (result.written) console.log(`\n已写入：${result.written}`);
    return result.ok ? 0 : 1;
  }
  console.error(`未知命令：${args.command}`);
  printHelp();
  return 1;
}

module.exports = {
  ROOT,
  CAPABILITIES,
  DEFAULT_PARAMS,
  checkArchive,
  checkProviders,
  runStatus,
  runCheck,
  runAggregate,
  runFailoverAggregate,
  runFetch,
  runAccumulated,
  runCrossCheck,
  runHealthCheck,
  writeHealthcheckSnapshot,
  runReport,
  renderStatus,
  renderCatalog,
  renderSources,
  summarizeWarnings,
  renderWarningLines,
  main,
};

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((err) => {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  });
}
