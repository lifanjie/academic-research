"use strict";

/**
 * 外部数据源配置与合规状态检查（只读）。
 *
 * config/data_sources.json 登记已申请接入的数据源及其授权/许可状态；
 * 本模块只校验配置和许可文件，不访问网络、不加载 Provider 代码。
 * 外部源必须：authorization=open-licensed、authorization_ref 指向 licenses/ 内许可文件、
 * provider 已实现并接入聚合入口，才能从 pending/blocked 变为 enabled。
 */

const fs = require("fs");
const path = require("path");
const { CAPABILITY_IDS } = require("./catalog");

const ROOT = path.resolve(__dirname, "..");
const CONFIG_REL = path.join("config", "data_sources.json");
const ALLOWED_AUTHORIZATION = new Set(["synthetic", "open-licensed"]);

class SourceRegistryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SourceRegistryError";
    this.code = code || "SOURCE_REGISTRY_ERROR";
  }
}

function resolveInside(root, relativePath) {
  if (typeof relativePath !== "string" || !relativePath.trim() || path.isAbsolute(relativePath)) return null;
  const base = path.resolve(root);
  const candidate = path.resolve(base, relativePath);
  const rel = path.relative(base, candidate);
  if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) return null;
  return candidate;
}

function loadSourceConfig(root) {
  const base = path.resolve(root || ROOT);
  const file = path.join(base, CONFIG_REL);
  if (!fs.existsSync(file)) throw new SourceRegistryError("CONFIG_NOT_FOUND", `数据源配置文件不存在：${file}`);
  let config;
  try {
    config = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    throw new SourceRegistryError("CONFIG_INVALID_JSON", `数据源配置不是合法 JSON：${err.message}`);
  }
  if (!config || typeof config !== "object" || !Array.isArray(config.sources)) {
    throw new SourceRegistryError("CONFIG_INVALID_STRUCTURE", "数据源配置缺少 sources 数组");
  }
  const seen = new Set();
  for (const item of config.sources) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id.trim()) {
      throw new SourceRegistryError("CONFIG_INVALID_SOURCE", "数据源条目缺少有效 id");
    }
    if (seen.has(item.id)) throw new SourceRegistryError("CONFIG_DUPLICATE_ID", `数据源 id 重复：${item.id}`);
    seen.add(item.id);
  }
  return config;
}

function inspectSource(root, raw) {
  const configuredEnabled = raw.enabled === true;
  const excluded = raw.excluded === true;
  const kind = raw.kind === "synthetic" ? "synthetic" : "external";
  const authorization = raw.authorization === undefined ? null : raw.authorization;
  const authorizationRef = typeof raw.authorization_ref === "string" && raw.authorization_ref.trim()
    ? raw.authorization_ref.trim() : null;
  const credentialEnv = typeof raw.credential_env === "string" && raw.credential_env.trim()
    ? raw.credential_env.trim() : null;
  const credentialEnvPresent = credentialEnv ? Boolean(process.env[credentialEnv]) : null;
  const blockers = Array.isArray(raw.blockers) ? raw.blockers.slice() : [];
  const capabilities = Array.isArray(raw.capabilities)
    ? raw.capabilities.filter((c) => CAPABILITY_IDS.includes(c))
    : [];
  const invalidCapabilities = Array.isArray(raw.capabilities)
    ? raw.capabilities.filter((c) => !CAPABILITY_IDS.includes(c))
    : [];
  let status = "pending_authorization";
  let licenseFileExists = false;
  let licensePath = null;
  let licenseProblem = null;
  if (authorizationRef) {
    const licensesDir = path.resolve(root, "licenses");
    const candidate = resolveInside(root, authorizationRef);
    if (!candidate) {
      licenseProblem = "authorization_ref 必须是项目内相对路径";
    } else if (!candidate.startsWith(licensesDir + path.sep)) {
      licenseProblem = "authorization_ref 必须位于 licenses/ 目录内";
    } else if (!fs.existsSync(candidate)) {
      licenseProblem = `许可文件不存在：${authorizationRef}`;
    } else if (!fs.statSync(candidate).isFile()) {
      licenseProblem = `authorization_ref 不是文件：${authorizationRef}`;
    } else if (!fs.readFileSync(candidate, "utf8").trim()) {
      licenseProblem = `许可文件为空：${authorizationRef}`;
    } else {
      licenseFileExists = true;
      licensePath = candidate;
    }
  } else if (configuredEnabled && kind === "external") {
    licenseProblem = "缺少 authorization_ref（项目内相对路径）";
  }

  if (excluded) {
    status = configuredEnabled ? "blocked" : "excluded";
    blockers.length = 0;
    blockers.push(raw.exclusion_reason || "用户已排除该数据源");
    if (configuredEnabled) blockers.push("excluded 数据源不能设置为 enabled=true");
  } else if (!configuredEnabled) {
    status = kind === "synthetic" ? "disabled" : "pending_authorization";
    if (blockers.length === 0) blockers.push("配置中 enabled=false：尚未启用");
    if (licenseProblem) blockers.push(licenseProblem);
  } else if (kind === "synthetic") {
    if (authorization !== "synthetic") {
      status = "blocked";
      blockers.push("synthetic 数据源的 authorization 必须为 synthetic");
    } else {
      status = "enabled";
    }
  } else {
    // 外部数据源：许可与实现齐备前一律不视为 enabled。
    if (!ALLOWED_AUTHORIZATION.has(authorization) || authorization !== "open-licensed") {
      status = "blocked";
      blockers.push("外部数据源必须使用 authorization=open-licensed 并提供许可文件");
    } else if (!licenseFileExists) {
      status = "blocked";
      blockers.push(licenseProblem || "缺少有效的许可文件");
    } else {
      let moduleOk = false;
      if (typeof raw.provider_module !== "string" || !raw.provider_module.trim()) {
        blockers.push("未配置 provider_module（Provider 尚未实现）");
      } else {
        const modulePath = resolveInside(root, raw.provider_module);
        if (!modulePath || !fs.existsSync(modulePath)) {
          blockers.push(`provider 模块不存在：${raw.provider_module}`);
        } else if (typeof raw.provider_class !== "string" || !raw.provider_class.trim()) {
          blockers.push("未配置 provider_class");
        } else {
          moduleOk = true;
        }
      }
      // 是否真正可加载由 provider_loader 在聚合前校验（实例化、授权、能力）。
      if (credentialEnv && !credentialEnvPresent) {
        blockers.push(`缺少凭据环境变量：${credentialEnv}`);
      }
      if (blockers.length === 0 && moduleOk) status = "enabled";
      else status = "blocked";
    }
  }

  if (invalidCapabilities.length > 0) {
    blockers.push(`未知 capability：${invalidCapabilities.join(", ")}`);
    if (status === "enabled") status = "blocked";
  }

  return {
    id: raw.id,
    name: raw.name || raw.id,
    kind,
    category: raw.category || null,
    access: raw.access || null,
    configured_enabled: configuredEnabled,
    status,
    authorization,
    authorization_ref: authorizationRef,
    license_file_exists: licenseFileExists,
    license_path: licensePath ? path.relative(root, licensePath).replace(/\\/g, "/") : null,
    provider_module: raw.provider_module || null,
    provider_class: raw.provider_class || null,
    excluded,
    exclusion_reason: raw.exclusion_reason || null,
    credential_env: credentialEnv,
    credential_env_present: credentialEnvPresent,
    priority: raw.priority || null,
    license_confirmed_at: raw.license_confirmed_at || null,
    license_scope: raw.license_scope || null,
    capabilities,
    planned_capabilities: Array.isArray(raw.planned_capabilities)
      ? raw.planned_capabilities.filter((c) => CAPABILITY_IDS.includes(c)) : [],
    invalid_capabilities: invalidCapabilities,
    planned_extra_fields: raw.planned_extra_fields && typeof raw.planned_extra_fields === "object"
      ? raw.planned_extra_fields : {},
    terms_url: raw.terms_url || null,
    blockers,
    notes: raw.notes || "",
  };
}

function inspectSources(options) {
  const opts = options || {};
  const root = path.resolve(opts.root || ROOT);
  const config = loadSourceConfig(root);
  const sources = config.sources.map((raw) => inspectSource(root, raw));
  const summary = {
    total: sources.length,
    enabled: sources.filter((s) => s.status === "enabled").length,
    pending_authorization: sources.filter((s) => s.status === "pending_authorization").length,
    blocked: sources.filter((s) => s.status === "blocked").length,
    excluded: sources.filter((s) => s.status === "excluded").length,
    requested_external: sources.filter((s) => s.kind === "external").length,
  };
  return {
    ok: true,
    version: config.version || null,
    updated_at: config.updated_at || null,
    policy: config.policy || "",
    config_path: path.join(root, CONFIG_REL).replace(/\\/g, "/"),
    summary,
    sources,
  };
}

module.exports = {
  ROOT,
  CONFIG_REL,
  SourceRegistryError,
  resolveInside,
  loadSourceConfig,
  inspectSources,
};
