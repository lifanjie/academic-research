"use strict";

/**
 * 按 config/data_sources.json 加载已启用的 Provider。
 * - 只在聚合入口使用；不联网、不读取凭据；
 * - 外部 Provider 必须具备有效许可文件、实现模块与正确授权声明；
 * - 任何配置/加载错误都 fail-closed（不静默跳过已启用的源）。
 */

const path = require("path");
const { DataProvider } = require("./provider");
const { CAPABILITY_IDS } = require("./catalog");
const { ROOT, inspectSources, resolveInside } = require("./source_registry");

function loadProviderModule(root, source) {
  const modulePath = resolveInside(root, source.provider_module);
  if (!modulePath) throw new Error(`provider_module 不在项目目录内：${source.provider_module}`);
  const mod = require(modulePath);
  const Ctor = mod && mod[source.provider_class];
  if (typeof Ctor !== "function") {
    throw new Error(`provider 模块未导出类：${source.provider_class}（${source.provider_module}）`);
  }
  return new Ctor({ root, source });
}

function validateProvider(provider, source) {
  if (!(provider instanceof DataProvider)) throw new Error("Provider 必须继承 DataProvider");
  if (provider.name !== source.id) {
    throw new Error(`provider.name（${provider.name}）必须等于配置 id（${source.id}）`);
  }
  if (provider.authorization !== source.authorization) {
    throw new Error(`provider.authorization（${provider.authorization}）与配置（${source.authorization}）不一致`);
  }
  if (source.authorization === "open-licensed") {
    if (provider.authorizationRef !== source.authorization_ref) {
      throw new Error("open-licensed provider 的 authorizationRef 必须与配置 authorization_ref 一致");
    }
  } else if (source.authorization === "synthetic" && provider.authorizationRef) {
    throw new Error("synthetic provider 不应设置 authorizationRef");
  }
  const capabilities = typeof provider.capabilities === "function" ? provider.capabilities() : null;
  if (!Array.isArray(capabilities) || capabilities.length === 0) {
    throw new Error("provider.capabilities() 必须返回非空数组");
  }
  for (const capability of capabilities) {
    if (!CAPABILITY_IDS.includes(capability)) {
      throw new Error(`provider 声明了未知能力：${capability}`);
    }
  }
  for (const capability of source.capabilities) {
    if (!capabilities.includes(capability)) {
      throw new Error(`provider 缺少配置声明的能力：${capability}`);
    }
  }
  return capabilities;
}

function loadConfiguredProviders(options) {
  const opts = options || {};
  const root = path.resolve(opts.root || ROOT);
  const includeExternal = opts.includeExternal !== false;
  const registry = inspectSources({ root });
  const providers = [];
  const issues = [];
  for (const source of registry.sources) {
    if (!source.configured_enabled) continue;
    if (!includeExternal && source.kind !== "synthetic") continue;
    if (source.status !== "enabled") {
      issues.push({
        source: source.id,
        code: "SOURCE_NOT_READY",
        message: source.blockers.join("；") || "数据源未满足启用条件",
      });
      continue;
    }
    try {
      const provider = loadProviderModule(root, source);
      validateProvider(provider, source);
      providers.push(provider);
    } catch (err) {
      issues.push({ source: source.id, code: "PROVIDER_LOAD_FAILED", message: err.message });
    }
  }
  return { ok: issues.length === 0, root, providers, issues, registry };
}

module.exports = {
  loadConfiguredProviders,
  loadProviderModule,
  validateProvider,
};
