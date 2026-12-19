"use strict";

/**
 * 数据访问核心（HTTP API / MCP / 后台共用）。
 *
 * 只读归档与只读 provider 调用；不包含任何写归档/聚合能力。
 * 返回结构统一带 disclaimer / data_status，遵循 synthetic / open-licensed 合规边界。
 */

const fs = require("fs");
const path = require("path");

const {
  RECORD_SCHEMA_VERSION, RECORD_SCHEMA_FIELDS, CAPABILITY_CATALOG,
  CAPABILITY_IDS, DEFAULT_PARAMS, getCapability,
} = require("./catalog");
const { LocalArchive } = require("./archive");
const { SyntheticProvider } = require("./synthetic_provider");
const { ProviderService } = require("./service");
const { runCheck, logSummary } = require("./integrity");
const { inspectSources } = require("./source_registry");

const ROOT = path.resolve(__dirname, "..");
const PACKAGE = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const API_VERSION = "v1";
const DISCLAIMER = "仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization 为准。";
const ALLOWED_AUTHORIZATIONS = ["synthetic", "open-licensed"];

class DataAccessError extends Error {
  constructor(code, message, status, details) {
    super(message);
    this.name = "DataAccessError";
    this.code = code || "DATA_ACCESS_ERROR";
    this.status = status || 400;
    this.details = details || {};
  }
}

function nowIso() {
  return new Date().toISOString();
}

function readArchiveMeta(dataDir) {
  const dir = path.resolve(dataDir);
  const manifestPath = path.join(dir, "manifest.json");
  const base = {
    dir, exists: false, created_at: null, updated_at: null,
    version: null, record_schema: null, capabilities: {},
  };
  if (!fs.existsSync(manifestPath)) return base;
  try {
    const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    return {
      ...base,
      exists: true,
      created_at: m.created_at || null,
      updated_at: m.updated_at || null,
      version: m.version || null,
      record_schema: m.record_schema || null,
      capabilities: m.capabilities && typeof m.capabilities === "object" && !Array.isArray(m.capabilities)
        ? m.capabilities
        : {},
    };
  } catch (err) {
    return { ...base, exists: true, error: "manifest.json 解析失败" };
  }
}

function toInteger(value, defaultValue, min, max, name) {
  if (value === undefined || value === null || value === "") return defaultValue;
  let n;
  if (typeof value === "number") n = value;
  else if (typeof value === "string" && /^-?\d+$/.test(value.trim())) n = Number(value.trim());
  else throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 ${min}–${max} 的整数`, 400);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 ${min}–${max} 的整数`, 400);
  }
  return n;
}

function toBoolean(value, defaultValue, name) {
  if (value === undefined || value === null || value === "") return defaultValue;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (v === "true" || v === "1") return true;
    if (v === "false" || v === "0") return false;
  }
  throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是 true 或 false`, 400);
}

function toText(value, name) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  throw new DataAccessError("INVALID_PARAM", `参数 ${name} 必须是字符串`, 400);
}

function normalizeProviderParams(raw) {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new DataAccessError("INVALID_PARAM", "params 必须是对象", 400);
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) || typeof v === "object") {
      throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是标量`, 400);
    }
    if (k === "limit" || k === "count") {
      if (typeof v !== "number" && typeof v !== "string") {
        throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是整数`, 400);
      }
      const n = typeof v === "number" ? v : Number(v);
      if (!Number.isInteger(n)) throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是整数`, 400);
      out[k] = n;
    } else if (typeof v === "boolean") {
      out[k] = v;
    } else {
      out[k] = String(v);
    }
  }
  return out;
}

function bump(map, key) {
  const k = String(key === undefined || key === null || key === "" ? "unknown" : key);
  map[k] = (map[k] || 0) + 1;
}

function dedupeLatest(rows) {
  const map = new Map();
  for (const item of rows) {
    const dedupeKey = `${item.rec.source}|${item.rec.key}`;
    const prev = map.get(dedupeKey);
    if (!prev) { map.set(dedupeKey, item); continue; }
    const a = String(item.rec.archived_at || "");
    const b = String(prev.rec.archived_at || "");
    if (a > b || (a === b && item.seq > prev.seq)) map.set(dedupeKey, item);
  }
  return Array.from(map.values());
}

/**
 * 查询本地归档（只读）。
 * @param {string} dataDir
 * @param {{capability?: string, source?: string, data_status?: string, authorization?: string,
 *          q?: string, latest?: boolean, order?: string, limit?: number, offset?: number}} [query]
 */
function queryArchive(dataDir, query) {
  const q = query || {};
  const capability = q.capability ? String(q.capability).trim() : "";
  if (capability && !CAPABILITY_IDS.includes(capability)) {
    throw new DataAccessError("INVALID_PARAM", `未知 capability：${capability}`, 400, { allowed: CAPABILITY_IDS });
  }
  const source = toText(q.source, "source");
  const dataStatus = toText(q.data_status, "data_status");
  const authorization = toText(q.authorization, "authorization");
  if (authorization && !ALLOWED_AUTHORIZATIONS.includes(authorization)) {
    throw new DataAccessError("INVALID_PARAM", `authorization 只支持：${ALLOWED_AUTHORIZATIONS.join(" / ")}`, 400);
  }
  const keyword = toText(q.q, "q").toLowerCase();
  const latest = toBoolean(q.latest, false, "latest");
  let order = q.order === undefined || q.order === null || q.order === "" ? "desc" : String(q.order).trim().toLowerCase();
  if (order !== "asc" && order !== "desc") {
    throw new DataAccessError("INVALID_PARAM", "order 只支持 asc / desc", 400);
  }
  const limit = toInteger(q.limit, 100, 1, 500, "limit");
  const offset = toInteger(q.offset, 0, 0, 1000000000, "offset");

  const archive = new LocalArchive(dataDir, { readOnly: true });
  const stats = archive.stats();
  const manifestCaps = Object.keys(stats.capabilities || {});
  const capsToRead = capability ? [capability] : Array.from(new Set([...CAPABILITY_IDS, ...manifestCaps]));
  const all = [];
  for (const c of capsToRead) {
    for (const rec of archive.read(c)) all.push({ rec, seq: all.length });
  }

  const facets = { sources: {}, data_statuses: {}, authorizations: {} };
  for (const { rec } of all) {
    bump(facets.sources, rec.source);
    bump(facets.data_statuses, rec.data_status);
    bump(facets.authorizations, rec.authorization);
  }

  let filtered = all.filter(({ rec }) => {
    if (source && rec.source !== source) return false;
    if (dataStatus && rec.data_status !== dataStatus) return false;
    if (authorization && rec.authorization !== authorization) return false;
    if (keyword) {
      const haystack = [
        rec.capability, rec.key, rec.source, rec.batch_id,
        rec.authorization, rec.data_status, JSON.stringify(rec.value || ""),
      ].join(" ").toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
  if (latest) filtered = dedupeLatest(filtered);
  filtered.sort((a, b) => {
    const c = String(a.rec.archived_at || "").localeCompare(String(b.rec.archived_at || ""));
    if (c !== 0) return order === "asc" ? c : -c;
    return order === "asc" ? a.seq - b.seq : b.seq - a.seq;
  });
  const items = filtered.slice(offset, offset + limit).map((x) => x.rec);
  // data_status 反映本次查询结果集（而非仅当前分页），避免 offset 超出范围时误报 none。
  const statuses = new Set(filtered.map((x) => x.rec.data_status).filter(Boolean));
  const responseStatus = filtered.length === 0 ? "none" : (statuses.size === 1 ? Array.from(statuses)[0] : "mixed");

  return {
    ok: true,
    api_version: API_VERSION,
    capability: capability || null,
    filters: {
      source: source || null,
      data_status: dataStatus || null,
      authorization: authorization || null,
      q: keyword || null,
      latest,
      order,
    },
    total: filtered.length,
    total_all: all.length,
    offset,
    limit,
    returned: items.length,
    items,
    facets,
    archive: stats,
    meta: {
      record_schema_version: RECORD_SCHEMA_VERSION,
      data_status: responseStatus,
      generated_at: nowIso(),
      disclaimer: DISCLAIMER,
    },
  };
}

function catalogPayload(dataDir) {
  const meta = readArchiveMeta(dataDir);
  const provider = new SyntheticProvider();
  return {
    ok: true,
    api_version: API_VERSION,
    record_schema: { version: RECORD_SCHEMA_VERSION, fields: RECORD_SCHEMA_FIELDS },
    provider: {
      name: provider.name,
      authorization: provider.authorization,
      authorization_ref: provider.authorizationRef || null,
    },
    capabilities: CAPABILITY_CATALOG.map((c) => {
      const info = meta.capabilities[c.id];
      return {
        ...c,
        archive: {
          total_records: info ? Number(info.total_records) || 0 : 0,
          files: info && info.files ? Object.keys(info.files).length : 0,
          last_archived_at: info && info.last_archived_at ? info.last_archived_at : null,
        },
        provider: provider.name,
        authorization: provider.authorization,
        data_status: "sample",
      };
    }),
    disclaimer: DISCLAIMER,
  };
}

async function fetchProviderData(capability, rawParams) {
  const capId = typeof capability === "string" ? capability.trim() : "";
  const spec = getCapability(capId);
  if (!spec) {
    throw new DataAccessError("INVALID_PARAM", `未知 capability：${capId}`, 400, { allowed: CAPABILITY_IDS });
  }
  const params = normalizeProviderParams(rawParams);
  const provider = new SyntheticProvider();
  const service = new ProviderService({ provider });
  const res = await service.get(capId, params);
  if (!res.ok) {
    const code = res.error && res.error.code ? res.error.code : "PROVIDER_ERROR";
    const clientError = ["INVALID_PARAM", "PARAM_MISSING", "CAPABILITY_NOT_SUPPORTED"].includes(code);
    throw new DataAccessError(
      code,
      res.error && res.error.message ? res.error.message : "provider 调用失败",
      clientError ? 400 : 502,
      res.error && res.error.details
    );
  }
  return {
    ok: true,
    api_version: API_VERSION,
    capability: capId,
    params,
    provider: {
      name: provider.name,
      authorization: provider.authorization,
      authorization_ref: provider.authorizationRef || null,
    },
    source: res.source,
    data: res.data,
    meta: {
      ...res.meta,
      data_status: res.meta && res.meta.data_status ? res.meta.data_status : "unknown",
      disclaimer: (res.meta && res.meta.disclaimer) || DISCLAIMER,
    },
  };
}

async function statusPayload(dataDir, opts) {
  const options = opts || {};
  const check = await runCheck(dataDir, { projectRoot: options.projectRoot || ROOT });
  const meta = readArchiveMeta(dataDir);
  const s = check.archive.summary;
  return {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    project: { name: PACKAGE.name, version: PACKAGE.version },
    capabilities: { total: CAPABILITY_IDS.length, ids: CAPABILITY_IDS },
    archive: {
      dir: meta.dir,
      exists: meta.exists,
      error: meta.error || null,
      updated_at: meta.updated_at,
      created_at: meta.created_at,
      manifest_version: meta.version,
      manifest_record_schema: meta.record_schema,
      capabilities: Object.keys(meta.capabilities || {}).length,
      files: s.files,
      total_records: s.manifest_records,
      parsed_records: s.parsed_records,
      schema_v2_records: s.schema_v2_records,
      legacy_records: s.legacy_records,
      duplicate_snapshots: s.duplicate_snapshots,
      sources: s.sources,
      data_statuses: s.data_statuses,
      authorizations: s.authorizations,
    },
    quality: {
      ok: check.ok,
      checked_at: check.checked_at,
      provider_ok: check.provider.ok,
      error_count: check.archive.errors.length,
      warning_count: check.archive.warnings.length,
    },
    logs: {
      aggregation: logSummary(path.join(meta.dir, "aggregation_log.jsonl")),
      admin_audit: logSummary(path.join(meta.dir, "admin_audit.jsonl")),
    },
    disclaimer: DISCLAIMER,
  };
}

/**
 * 配置的数据源清单（只读；不访问网络、不加载 Provider 代码）。
 * 返回 source_registry 的摘要与脱敏后的数据源条目，供 HTTP API / MCP 客户端判断当前覆盖范围。
 */
function sourcesPayload(opts) {
  const options = opts || {};
  const root = path.resolve(options.projectRoot || ROOT);
  const info = inspectSources({ root });
  const sources = info.sources.map((source) => ({
    id: source.id,
    name: source.name,
    kind: source.kind,
    category: source.category,
    status: source.status,
    configured_enabled: source.configured_enabled,
    excluded: source.excluded,
    authorization: source.authorization,
    authorization_ref: source.authorization_ref,
    license_file_exists: source.license_file_exists,
    provider_module: source.provider_module,
    provider_class: source.provider_class,
    priority: source.priority,
    license_confirmed_at: source.license_confirmed_at,
    license_scope: source.license_scope,
    terms_url: source.terms_url,
    capabilities: source.capabilities,
    blockers: source.blockers,
    notes: source.notes,
  }));
  const payload = {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    config: {
      version: info.version,
      updated_at: info.updated_at,
    },
    summary: info.summary,
    sources,
    disclaimer: DISCLAIMER,
  };
  if (options.dataDir) {
    try {
      const bySource = {};
      let total = 0;
      for (const cap of sourceBreakdown(options.dataDir)) {
        for (const source of cap.sources || []) {
          bySource[source.source] = (bySource[source.source] || 0) + source.records;
          total += source.records;
        }
      }
      payload.archive = { total_records: total, sources: bySource };
    } catch (err) {
      payload.archive = { error: err && err.message ? err.message : String(err) };
    }
  }
  return payload;
}

/**
 * 机器可读数据字典（供研究脚本/客户端读取 docs/data-dictionary.json）。
 * 只读，不访问网络；字典由 tools/generate_data_docs.js 生成。
 */
function dataDictionaryPayload(opts) {
  const options = opts || {};
  const root = path.resolve(options.projectRoot || ROOT);
  const file = path.join(root, "docs", "data-dictionary.json");
  if (!fs.existsSync(file)) {
    throw new DataAccessError("DATA_DICTIONARY_NOT_FOUND", "数据字典 JSON 不存在", 404, { path: file });
  }
  let dictionary;
  try {
    dictionary = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new DataAccessError("DATA_DICTIONARY_INVALID", "数据字典 JSON 无法解析", 500, { path: file });
  }
  return {
    ok: true,
    api_version: API_VERSION,
    generated_at: nowIso(),
    dictionary,
    disclaimer: DISCLAIMER,
  };
}

/**
 * 按能力 × 来源汇总归档记录（只读），供后台展示“聚合数据来源”。
 * records 为全部历史快照数；latest_records 为按 source+key 去重后的最新快照数。
 */
function sourceBreakdown(dataDir) {
  const archive = new LocalArchive(dataDir, { readOnly: true });
  const stats = archive.stats();
  const ids = Array.from(new Set([...CAPABILITY_IDS, ...Object.keys(stats.capabilities || {})]));
  return ids.map((cap) => {
    const spec = getCapability(cap);
    const records = archive.read(cap);
    const bySource = new Map();
    for (const rec of records) {
      if (!rec || typeof rec !== "object") continue;
      const source = rec.source || "unknown";
      let item = bySource.get(source);
      if (!item) {
        item = {
          source, records: 0, keys: new Map(),
          authorizations: new Set(), authorizationRefs: new Set(), dataStatuses: new Set(),
          lastArchivedAt: null, schemaVersions: {},
        };
        bySource.set(source, item);
      }
      item.records += 1;
      const prev = item.keys.get(rec.key);
      if (prev === undefined || String(rec.archived_at || "") > prev) {
        item.keys.set(rec.key, String(rec.archived_at || ""));
      }
      if (rec.authorization) item.authorizations.add(rec.authorization);
      if (rec.authorization_ref) item.authorizationRefs.add(rec.authorization_ref);
      if (rec.data_status) item.dataStatuses.add(rec.data_status);
      if (rec.archived_at && (!item.lastArchivedAt || rec.archived_at > item.lastArchivedAt)) {
        item.lastArchivedAt = rec.archived_at;
      }
      const sv = rec.schema_version ? `v${rec.schema_version}` : "legacy";
      item.schemaVersions[sv] = (item.schemaVersions[sv] || 0) + 1;
    }
    return {
      capability: cap,
      label: spec ? spec.label : cap,
      exists: Boolean(stats.capabilities && stats.capabilities[cap]),
      total_records: records.length,
      sources: Array.from(bySource.values()).map((item) => ({
        source: item.source,
        records: item.records,
        latest_records: item.keys.size,
        authorizations: Array.from(item.authorizations),
        authorization_refs: Array.from(item.authorizationRefs),
        data_statuses: Array.from(item.dataStatuses),
        last_archived_at: item.lastArchivedAt,
        schema_versions: item.schemaVersions,
      })).sort((a, b) => b.records - a.records || a.source.localeCompare(b.source)),
    };
  });
}

module.exports = {
  API_VERSION,
  DISCLAIMER,
  ALLOWED_AUTHORIZATIONS,
  DEFAULT_PARAMS,
  DataAccessError,
  readArchiveMeta,
  queryArchive,
  catalogPayload,
  fetchProviderData,
  statusPayload,
  sourcesPayload,
  dataDictionaryPayload,
  sourceBreakdown,
};
