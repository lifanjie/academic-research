"use strict";

/**
 * 归档完整性 / 数据质量检查（只读）。
 *
 * 被运维 CLI 与后台 API 共同复用：
 * - manifest 与 JSONL 一致性、记录来源字段合规、结构版本（schema v2）、
 *   open-licensed 的 authorization_ref、重复快照统计、日志可解析性；
 * - synthetic provider 的能力与字段契约（对照 src/catalog.js）。
 */

const fs = require("fs");
const path = require("path");

const {
  CAPABILITY_IDS, DEFAULT_PARAMS, RECORD_SCHEMA_VERSION, getCapability,
} = require("./catalog");
const { ALLOWED_AUTHORIZATION } = require("./service");
const { SyntheticProvider } = require("./synthetic_provider");
const { ProviderService } = require("./service");
const { DuckDBArchive } = require("./duckdb_archive");

function nowIso() {
  return new Date().toISOString();
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function readJsonl(file) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());
  const records = [];
  const invalid = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      records.push(JSON.parse(lines[i]));
    } catch (err) {
      invalid.push({ line: i + 1, message: err.message });
    }
  }
  return { lines: lines.length, records, invalid };
}

function isInside(base, candidate) {
  const rel = path.relative(base, candidate);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

function listJsonlRecursive(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsonlRecursive(full));
    else if (entry.isFile() && entry.name.endsWith(".jsonl")) out.push(full);
  }
  return out;
}

function logSummary(file) {
  if (!fs.existsSync(file)) {
    return { exists: false, entries: 0, invalid_lines: 0, last_time: null };
  }
  const parsed = readJsonl(file);
  const last = parsed.records[parsed.records.length - 1];
  return {
    exists: true,
    entries: parsed.records.length,
    invalid_lines: parsed.invalid.length,
    last_time: last && last.time ? last.time : null,
  };
}

function bump(map, key) {
  const k = String(key === undefined || key === null || key === "" ? "unknown" : key);
  map[k] = (map[k] || 0) + 1;
}

function validateAuthorizationRef(rec, label, projectRoot, errors) {
  const ref = rec.authorization_ref;
  const hasRef = typeof ref === "string" && ref.trim() !== "";
  if (rec.authorization === "open-licensed" && !hasRef) {
    errors.push(`${label} open-licensed 缺少 authorization_ref（须指向项目内许可文件）`);
    return;
  }
  if (!hasRef || !projectRoot) return;
  if (path.isAbsolute(ref)) {
    errors.push(`${label} authorization_ref 须为项目内相对路径：${ref}`);
    return;
  }
  const candidate = path.resolve(projectRoot, ref);
  if (!isInside(projectRoot, candidate)) {
    errors.push(`${label} authorization_ref 越界：${ref}`);
    return;
  }
  if (!fs.existsSync(candidate)) {
    errors.push(`${label} authorization_ref 指向的许可文件不存在：${ref}`);
  } else if (!fs.statSync(candidate).isFile()) {
    errors.push(`${label} authorization_ref 不是文件：${ref}`);
  }
}

function emptyCapSummary(declaredRecords) {
  return {
    manifest_records: Number.isInteger(declaredRecords) ? declaredRecords : 0,
    parsed_records: 0,
    files: 0,
    duplicate_snapshots: 0,
    legacy_records: 0,
    schema_v2_records: 0,
    last_archived_at: null,
    sources: {},
    data_statuses: {},
    authorizations: {},
  };
}

/**
 * 校验 dataDir 的 manifest / JSONL 一致性、记录来源字段与日志可解析性。
 * 只读，不会创建目录或改写任何文件。
 * @param {string} dataDir
 * @param {{projectRoot?: string}} [options] 提供 projectRoot 时额外校验 authorization_ref 指向的文件
 */
function checkArchive(dataDir, options) {
  const opts = options || {};
  const dir = path.resolve(dataDir);
  const errors = [];
  const warnings = [];
  const manifestPath = path.join(dir, "manifest.json");
  if (fs.existsSync(path.join(dir, "archive.duckdb")) && !fs.existsSync(manifestPath)) return checkDuckdbArchive(dir, options);
  let manifest = null;
  if (!fs.existsSync(dir)) {
    errors.push(`归档目录不存在：${dir}`);
  } else if (!fs.existsSync(manifestPath)) {
    errors.push("缺少 manifest.json");
  } else {
    try {
      manifest = readJson(manifestPath);
    } catch (err) {
      errors.push(`manifest.json 解析失败：${err.message}`);
    }
  }
  if (manifest && (typeof manifest !== "object" || Array.isArray(manifest))) {
    errors.push("manifest.json 顶层必须是对象");
    manifest = null;
  }
  if (manifest && !manifest.capabilities) {
    errors.push("manifest.json 缺少 capabilities");
  }
  if (manifest && manifest.capabilities && (typeof manifest.capabilities !== "object" || Array.isArray(manifest.capabilities))) {
    errors.push("manifest.json 的 capabilities 必须是对象");
  }
  if (manifest && manifest.version !== undefined && ![1, 2].includes(manifest.version)) {
    warnings.push(`manifest.version=${manifest.version} 不是已知版本（当前支持 1/2）`);
  }

  const capabilities = manifest && manifest.capabilities && typeof manifest.capabilities === "object"
    && !Array.isArray(manifest.capabilities) ? manifest.capabilities : {};
  const manifestFiles = new Map();
  let manifestTotal = 0;
  let fileTotal = 0;
  let fileCount = 0;
  const summary = {
    capabilities: Object.keys(capabilities).length,
    files: 0,
    manifest_records: 0,
    parsed_records: 0,
    duplicate_snapshots: 0,
    legacy_records: 0,
    schema_v2_records: 0,
    sources: {},
    data_statuses: {},
    authorizations: {},
    by_capability: {},
  };

  for (const [capability, info] of Object.entries(capabilities)) {
    if (!CAPABILITY_IDS.includes(capability)) {
      warnings.push(`manifest 含未知 capability：${capability}`);
    }
    if (!info || typeof info !== "object" || Array.isArray(info)) {
      errors.push(`capability ${capability} 的 manifest 信息不是对象`);
      continue;
    }
    const capSummary = emptyCapSummary(Number(info.total_records));
    summary.by_capability[capability] = capSummary;
    const files = info.files && typeof info.files === "object" && !Array.isArray(info.files) ? info.files : {};
    if (info.files !== undefined && (typeof info.files !== "object" || Array.isArray(info.files))) {
      errors.push(`capability ${capability} 的 files 必须是对象`);
    }
    let declaredSum = 0;
    for (const [partition, fileInfo] of Object.entries(files)) {
      if (!fileInfo || typeof fileInfo.file !== "string") {
        errors.push(`capability ${capability} 的 ${partition} 缺少 file 字段`);
        continue;
      }
      const target = path.resolve(dir, fileInfo.file);
      if (!isInside(dir, target)) {
        errors.push(`capability ${capability} 的归档路径越界：${fileInfo.file}`);
        continue;
      }
      manifestFiles.set(path.normalize(target), { capability, partition, declared: fileInfo.records });
      if (!fs.existsSync(target)) {
        errors.push(`归档文件缺失：${fileInfo.file}`);
        continue;
      }
      fileCount += 1;
      capSummary.files += 1;
      const parsed = readJsonl(target);
      fileTotal += parsed.records.length;
      capSummary.parsed_records += parsed.records.length;
      for (const bad of parsed.invalid) {
        errors.push(`归档文件 ${fileInfo.file} 第 ${bad.line} 行不是合法 JSON：${bad.message}`);
      }
      const declared = Number(fileInfo.records);
      if (!Number.isInteger(declared) || declared !== parsed.lines) {
        errors.push(`记录数不一致：${fileInfo.file} manifest=${fileInfo.records} 实际行数=${parsed.lines}`);
      }
      declaredSum += Number.isFinite(declared) ? declared : 0;
      const seenKeys = new Map();
      for (let i = 0; i < parsed.records.length; i++) {
        const rec = parsed.records[i];
        const label = `${fileInfo.file}#${i + 1}`;
        if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
          errors.push(`${label} 记录不是对象`);
          continue;
        }
        if (rec.capability !== capability) errors.push(`${label} capability=${rec.capability}，应为 ${capability}`);
        if (typeof rec.key !== "string" || !rec.key) errors.push(`${label} 缺少 key`);
        if (typeof rec.source !== "string" || !rec.source) errors.push(`${label} 缺少 source`);
        if (!ALLOWED_AUTHORIZATION.has(rec.authorization)) {
          errors.push(`${label} authorization 非合规值：${rec.authorization}`);
        }
        validateAuthorizationRef(rec, label, opts.projectRoot ? path.resolve(opts.projectRoot) : "", errors);
        if (typeof rec.data_status !== "string" || !rec.data_status) errors.push(`${label} 缺少 data_status`);
        if (typeof rec.archived_at !== "string" || !rec.archived_at) errors.push(`${label} 缺少 archived_at`);
        if (!("value" in rec)) errors.push(`${label} 缺少 value`);

        if (!("schema_version" in rec) || rec.schema_version === null || rec.schema_version === undefined) {
          summary.legacy_records += 1;
          capSummary.legacy_records += 1;
        } else if (!Number.isInteger(rec.schema_version) || rec.schema_version < 1 || rec.schema_version > RECORD_SCHEMA_VERSION) {
          errors.push(`${label} schema_version 非法：${rec.schema_version}（当前支持 1–${RECORD_SCHEMA_VERSION}）`);
        } else if (rec.schema_version >= 2) {
          summary.schema_v2_records += 1;
          capSummary.schema_v2_records += 1;
          if (typeof rec.batch_id !== "string" || !rec.batch_id) errors.push(`${label} 结构 v${rec.schema_version} 缺少 batch_id`);
          if (!rec.params || typeof rec.params !== "object" || Array.isArray(rec.params)) {
            errors.push(`${label} 结构 v${rec.schema_version} 缺少 params 对象`);
          }
          if (!("authorization_ref" in rec)) {
            errors.push(`${label} 结构 v${rec.schema_version} 缺少 authorization_ref 字段（synthetic 可为 null）`);
          }
        }

        bump(summary.sources, rec.source);
        bump(capSummary.sources, rec.source);
        bump(summary.data_statuses, rec.data_status);
        bump(capSummary.data_statuses, rec.data_status);
        bump(summary.authorizations, rec.authorization);
        bump(capSummary.authorizations, rec.authorization);
        if (typeof rec.archived_at === "string" && rec.archived_at) {
          if (!capSummary.last_archived_at || rec.archived_at > capSummary.last_archived_at) {
            capSummary.last_archived_at = rec.archived_at;
          }
        }

        const dupKey = `${rec.source}|${rec.key}`;
        if (seenKeys.has(dupKey)) {
          warnings.push(`${label} 与第 ${seenKeys.get(dupKey)} 行 source+key 重复（append-only 快照，非错误）`);
          summary.duplicate_snapshots += 1;
          capSummary.duplicate_snapshots += 1;
        } else {
          seenKeys.set(dupKey, i + 1);
        }
      }
    }
    const declaredTotal = Number(info.total_records);
    if (!Number.isInteger(declaredTotal) || declaredTotal !== declaredSum) {
      errors.push(`capability ${capability} total_records=${info.total_records}，但 files 记录数之和=${declaredSum}`);
    }
    manifestTotal += Number.isFinite(declaredTotal) ? declaredTotal : 0;
  }

  // 找出 manifest 未登记的 JSONL（只扫 capability 目录，不把日志当归档）。
  const scanCaps = new Set([...CAPABILITY_IDS, ...Object.keys(capabilities)]);
  for (const capability of scanCaps) {
    const capDir = path.join(dir, capability);
    if (!fs.existsSync(capDir) || !fs.statSync(capDir).isDirectory()) continue;
    for (const file of listJsonlRecursive(capDir)) {
      if (!manifestFiles.has(path.normalize(file))) {
        warnings.push(`存在 manifest 未登记的归档文件：${path.relative(dir, file).replace(/\\/g, "/")}`);
      }
    }
  }

  const logFiles = ["aggregation_log.jsonl", "admin_audit.jsonl"];
  for (const name of logFiles) {
    const parsed = logSummary(path.join(dir, name));
    if (parsed.invalid_lines > 0) warnings.push(`${name} 有 ${parsed.invalid_lines} 行无法解析`);
  }

  summary.files = fileCount;
  summary.manifest_records = manifestTotal;
  summary.parsed_records = fileTotal;

  return {
    ok: errors.length === 0,
    checked_at: nowIso(),
    dir,
    errors,
    warnings,
    summary,
  };
}

function checkDuckdbArchive(dir, options) {
  const errors = [], warnings = [];
  const summary = { capabilities: 0, files: 1, manifest_records: 0, parsed_records: 0, duplicate_snapshots: 0, legacy_records: 0, schema_v2_records: 0, sources: {}, data_statuses: {}, authorizations: {}, by_capability: {} };
  let archive;
  try { archive = new DuckDBArchive(dir, { readOnly: true }); } catch (err) { return { ok: false, checked_at: nowIso(), dir, errors: [err.message], warnings, summary }; }
  const stats = archive.stats(); const caps = Object.keys(stats.capabilities || {}); summary.capabilities = caps.length;
  for (const capability of caps) {
    const rows = archive.read(capability); const capSummary = emptyCapSummary(rows.length); capSummary.files = 1; summary.by_capability[capability] = capSummary; const seen = new Map();
    for (const [i, rec] of rows.entries()) {
      const label = `archive.duckdb:${capability}#${i + 1}`;
      if (!rec || rec.capability !== capability || !rec.key || !rec.source || !rec.data_status || !rec.archived_at || !Object.prototype.hasOwnProperty.call(rec, "value")) errors.push(`${label} 缺少必填字段`);
      if (!rec || !ALLOWED_AUTHORIZATION.has(rec.authorization)) errors.push(`${label} authorization 非合规值：${rec && rec.authorization}`);
      if (rec) validateAuthorizationRef(rec, label, options && options.projectRoot ? path.resolve(options.projectRoot) : "", errors);
      summary.schema_v2_records += 1; capSummary.schema_v2_records += 1; bump(summary.sources, rec && rec.source); bump(capSummary.sources, rec && rec.source); bump(summary.data_statuses, rec && rec.data_status); bump(capSummary.data_statuses, rec && rec.data_status); bump(summary.authorizations, rec && rec.authorization); bump(capSummary.authorizations, rec && rec.authorization);
      const dup = rec ? `${rec.source}|${rec.key}` : "invalid"; if (seen.has(dup)) { warnings.push(`${label} 与第 ${seen.get(dup)} 行 source+key 重复（append-only 快照，非错误）`); summary.duplicate_snapshots += 1; capSummary.duplicate_snapshots += 1; } else seen.set(dup, i + 1);
    }
    capSummary.parsed_records = rows.length; capSummary.manifest_records = rows.length; summary.parsed_records += rows.length; summary.manifest_records += rows.length;
  }
  return { ok: errors.length === 0, checked_at: nowIso(), dir, errors, warnings, summary };
}

function arraysEqual(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * 校验 synthetic provider 的 83 个能力与字段契约是否仍与数据目录一致。
 * 纯内存调用，不访问网络、不写缓存。
 */
async function checkProviders() {
  const provider = new SyntheticProvider();
  const service = new ProviderService({ provider });
  const declared = service.capabilities();
  const checks = [];
  for (const capability of CAPABILITY_IDS) {
    if (!declared.includes(capability)) {
      checks.push({ capability, ok: false, error: "provider 未声明该能力" });
      continue;
    }
    const spec = getCapability(capability);
    const variantSpecs = spec && spec.variants && spec.variants.length
      ? spec.variants.map((v) => ({ params: { ...spec.defaultParams, ...(v.params || {}) }, fields: v.fields }))
      : [{ params: spec.defaultParams, fields: spec.fields }];
    const variants = [];
    for (const vs of variantSpecs) {
      const res = await service.get(capability, vs.params);
      const rows = res.data && Array.isArray(res.data.rows) ? res.data.rows : [];
      const dataFields = res.data && Array.isArray(res.data.fields) ? res.data.fields : [];
      const expectedFields = vs.fields.map((f) => f.name);
      const fieldsMatch = arraysEqual(dataFields, expectedFields);
      let error = null;
      if (!res.ok) error = res.error ? res.error.code : "PROVIDER_ERROR";
      else if (rows.length === 0) error = "NO_ROWS";
      else if (!res.meta || res.meta.data_status !== "sample") error = "DATA_STATUS_NOT_SAMPLE";
      else if (!fieldsMatch) {
        error = `FIELD_CONTRACT_MISMATCH 期望=[${expectedFields.join(",")}] 实际=[${dataFields.join(",")}]`;
      }
      variants.push({
        params: vs.params,
        ok: !error,
        error,
        rows: rows.length,
        data_status: res.meta ? res.meta.data_status : null,
        fields: dataFields,
        expected_fields: expectedFields,
        fields_match: fieldsMatch,
      });
    }
    const first = variants[0] || { rows: 0, data_status: null, fields: [], expected_fields: [] };
    const failed = variants.find((v) => !v.ok);
    checks.push({
      capability,
      ok: variants.every((v) => v.ok),
      rows: first.rows,
      data_status: first.data_status,
      fields: first.fields,
      expected_fields: first.expected_fields,
      fields_match: variants.every((v) => v.fields_match),
      variants,
      error: failed ? failed.error : null,
    });
  }
  const extraCapabilities = declared.filter((c) => !CAPABILITY_IDS.includes(c));
  return {
    ok: checks.every((c) => c.ok) && extraCapabilities.length === 0,
    name: provider.name,
    authorization: provider.authorization,
    capabilities: declared.length,
    declared_capabilities: declared,
    extra_capabilities: extraCapabilities,
    checks,
  };
}

async function runCheck(dataDir, options) {
  const archive = checkArchive(dataDir, options);
  const provider = await checkProviders();
  return {
    ok: archive.ok && provider.ok,
    checked_at: nowIso(),
    record_schema_version: RECORD_SCHEMA_VERSION,
    archive,
    provider,
  };
}

module.exports = {
  checkArchive,
  checkProviders,
  runCheck,
  logSummary,
  readJsonl,
  readJson,
  nowIso,
};
