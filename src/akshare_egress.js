"use strict";

/**
 * AKShare 东财出口（Egress Pool）配置解析。
 *
 * 这里只负责把环境配置转换为 Python bridge 可用的租约参数；真正的逐请求
 * 租约申请/回写由 scripts/akshare_egress.py 在子进程内完成。这样做的好处是
 * 一个 AkShare action 内分页发出的每个 HTTP 请求都能独立换出口，而不是只按
 * 顶层 action 绑定一个代理。
 */

const DEFAULT_EGRESS_URL = "https://egress.lifanjie.cn";
const DEFAULT_LEASE_REQUEST = Object.freeze({
  country: "CN",
  protocols: ["http"],
  sources: ["commercial_list"],
  providers: ["qingguo"],
});
const TRUTHY = new Set(["1", "true", "yes", "on"]);

function truthy(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return TRUTHY.has(String(value).trim().toLowerCase());
}

function boundedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function parseLeaseRequest(raw) {
  if (raw === undefined || raw === null || raw === "") return { value: { ...DEFAULT_LEASE_REQUEST } };
  if (typeof raw === "object" && !Array.isArray(raw)) return { value: raw };
  try {
    const parsed = JSON.parse(String(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { error: "AKSHARE_EGRESS_LEASE_REQUEST 必须是 JSON 对象" };
    }
    return { value: parsed };
  } catch (err) {
    return { error: "AKSHARE_EGRESS_LEASE_REQUEST 不是合法 JSON" };
  }
}

function parseActionScope(raw) {
  if (raw === undefined || raw === null || raw === "") return "eastmoney";
  if (Array.isArray(raw)) {
    const items = raw.map((item) => String(item || "").trim()).filter(Boolean);
    return items.length ? new Set(items) : "eastmoney";
  }
  const text = String(raw).trim();
  if (!text || text === "eastmoney" || text === "all") return text || "eastmoney";
  const items = text.split(",").map((item) => item.trim()).filter(Boolean);
  if (items.includes("all")) return "all";
  if (items.includes("eastmoney")) return "eastmoney";
  return items.length ? new Set(items) : "eastmoney";
}

/**
 * @param {object} opts runAkshareBridge 的 options
 * @param {NodeJS.ProcessEnv} env
 * @returns {null|object} null 表示未开启；开启但配置不完整时带 configError
 */
function resolveEgressConfig(opts, env = process.env) {
  const explicit = opts && opts.egress;
  if (explicit === false || explicit === null) return null;
  const hasExplicitObject = explicit && typeof explicit === "object" && !Array.isArray(explicit);
  const enabled = hasExplicitObject ? explicit.enabled !== false : truthy(env.AKSHARE_EGRESS_ENABLED);
  if (!enabled) return null;

  const source = explicit || {};
  const urlValue = source.url !== undefined
    ? source.url
    : (env.AKSHARE_EGRESS_URL || DEFAULT_EGRESS_URL);
  const url = String(urlValue || "").trim().replace(/\/+$/, "");
  const apiKey = String(
    source.apiKey !== undefined ? source.apiKey : (env.AKSHARE_EGRESS_API_KEY || "")
  ).trim();
  const leaseParsed = parseLeaseRequest(
    source.leaseRequest !== undefined
      ? source.leaseRequest
      : env.AKSHARE_EGRESS_LEASE_REQUEST
  );
  const scope = parseActionScope(
    source.actionScope !== undefined
      ? source.actionScope
      : env.AKSHARE_EGRESS_ACTION_SCOPE
  );
  const maxAttempts = boundedInt(
    source.maxAttempts !== undefined ? source.maxAttempts : env.AKSHARE_EGRESS_MAX_ATTEMPTS,
    2, 1, 5
  );
  const poolTimeoutMs = boundedInt(
    source.poolTimeoutMs !== undefined ? source.poolTimeoutMs : env.AKSHARE_EGRESS_POOL_TIMEOUT_MS,
    5000, 200, 60000
  );

  let configError = null;
  if (!/^https?:\/\//.test(url)) configError = "AKSHARE_EGRESS_URL 必须是 http(s) URL";
  else if (!apiKey) configError = "AKSHARE_EGRESS_API_KEY 未设置";
  else if (leaseParsed.error) configError = leaseParsed.error;

  return {
    enabled: true,
    url,
    apiKey,
    leaseRequest: leaseParsed.value || { ...DEFAULT_LEASE_REQUEST },
    scope,
    maxAttempts,
    poolTimeoutMs,
    configError,
  };
}

/**
 * 当前 action 是否需要走 Egress Pool。
 * @param {object|null} config
 * @param {string} action
 * @param {boolean} isEastmoney
 */
function isEgressAction(config, action, isEastmoney) {
  if (!config || !config.enabled) return false;
  if (config.scope === "all") return true;
  if (config.scope === "eastmoney") return Boolean(isEastmoney);
  if (config.scope instanceof Set) return config.scope.has(String(action || ""));
  return false;
}

/**
 * 只在子进程环境中放置本次 action 的 Egress 配置；不修改当前进程的全局代理。
 * 不在任何日志/错误中输出 apiKey 或 proxy_url。
 */
function buildEgressChildEnv(config, baseEnv = process.env) {
  if (!config || config.configError) throw new Error("invalid egress config");
  return {
    ...baseEnv,
    AKSHARE_EGRESS_ENABLED: "1",
    AKSHARE_EGRESS_URL: config.url,
    AKSHARE_EGRESS_API_KEY: config.apiKey,
    AKSHARE_EGRESS_LEASE_JSON: JSON.stringify(config.leaseRequest),
    AKSHARE_EGRESS_POOL_TIMEOUT_MS: String(config.poolTimeoutMs),
  };
}

module.exports = {
  DEFAULT_EGRESS_URL,
  DEFAULT_LEASE_REQUEST,
  resolveEgressConfig,
  isEgressAction,
  buildEgressChildEnv,
  _parseLeaseRequest: parseLeaseRequest,
};
