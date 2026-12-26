"use strict";

/**
 * 调用本机 Python AKShare 的受控 bridge。
 * 仅执行 scripts/akshare_bridge.py 中白名单 action；不拼接 shell 命令。
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { createHash } = require("node:crypto");
const { ProviderError } = require("./provider");
const {
  resolveEgressConfig,
  isEgressAction,
  buildEgressChildEnv,
} = require("./akshare_egress");

const DEFAULT_SCRIPT = path.join(__dirname, "..", "scripts", "akshare_bridge.py");
const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;
const DEFAULT_MIN_INTERVAL_MS = 250;
const DEFAULT_EASTMONEY_MIN_INTERVAL_MS = 1000;
const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000; // 东方财富 push2 提示首次限流一般约 5 分钟恢复
const DEFAULT_STATE_FILE = path.join(__dirname, "..", "logs", "akshare_rate_limit.json");

// 同一 Node 进程内串行调用 Python bridge；进程间通过冷却状态文件共享限流信号。
let queueTail = Promise.resolve();
let lastLaunchAt = 0;
let lastEastmoneyLaunchAt = 0;
const cooldowns = new Map();
// 东方财富（含 push2 行情与东方财富数据中心）的 action 集合；限流时按来源域冷却，
// 避免东财限流波及其它来源（新浪/同花顺/腾讯/交易所/巨潮/中证/乐咕等）。
const EASTMONEY_ACTIONS = new Set([
  "fund_flow_rank", "fund_flow_individual", "fund_flow_minute", "fund_flow_batch", "lhb_detail", "macro_basic", "global_news",
  "shareholder_count", "top_shareholders", "dividend_detail", "suspension_list",
  "repurchase_list", "block_trade_detail", "limit_up_pool", "broken_board_pool",
  "restricted_release_queue", "ipo_review_list", "lhb_agency_list",
  "lhb_active_seats_list", "lhb_stock_seats", "lhb_seat_rank", "research_report_list",
  "china_us_yield_list", "lhb_stock_statistic", "lhb_trader_statistic",
  "notice_report_list", "limit_down_pool", "strong_pool", "previous_limit_up_pool",
  "business_composition", "convertible_bond_list", "earnings_forecast",
  "disclosure_schedule", "earnings_express", "earnings_report", "equity_pledge",
  "equity_pledge_detail", "institutional_research", "institutional_research_detail",
  "northbound_flow", "southbound_flow", "northbound_holdings",
  "northbound_holdings_detail", "southbound_stock_stats", "hot_rank",
  "institution_ratings", "fund_holdings", "fund_holdings_detail",
  "financial_analysis_em", "etf_nav_history",
]);
// 相同 action+params 的在途调用共享同一个 Promise，避免并发重复请求外部来源（尤其是东财）。
const inflight = new Map();
const poolBackoff = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function envInt(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function detectRateLimitSignal(input) {
  const code = String((input && input.code) || "");
  const message = String((input && input.message) || "");
  return /RATE[_\s-]?LIMIT|Push2RateLimitError|Too Many Requests|HTTP\s*429|\b429\b|rate\s*limit|request\s*limit|请求过于频繁|访问过于频繁|操作过于频繁|访问频繁|频繁访问|限流/i
    .test(`${code} ${message}`);
}

function rateLimitScope(input, action) {
  const text = `${(input && input.code) || ""} ${(input && input.message) || ""}`;
  if (/push2/i.test(text)) return "eastmoney";
  if (action && EASTMONEY_ACTIONS.has(String(action))) return "eastmoney";
  return "global";
}

function actionScope(action) {
  return EASTMONEY_ACTIONS.has(String(action || "")) ? "eastmoney" : "global";
}

function resolveStateFile(opts) {
  if (opts.stateFile !== undefined) return opts.stateFile || null;
  if (process.env.AKSHARE_RATE_LIMIT_STATE === "off") return null;
  return process.env.AKSHARE_RATE_LIMIT_STATE || DEFAULT_STATE_FILE;
}

function readPersistedCooldowns(stateFile) {
  const result = new Map();
  if (!stateFile) return result;
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (raw && raw.scopes && typeof raw.scopes === "object") {
      for (const [scope, entry] of Object.entries(raw.scopes)) {
        // 兼容 2026-12-16 版本：旧 push2 作用域升级为全部东方财富 action 的 eastmoney 作用域。
        const normalized = scope === "push2" ? "eastmoney" : scope;
        const current = result.get(normalized);
        result.set(normalized, {
          until: Number(entry && entry.until) || 0,
          reason: String((entry && entry.reason) || ""),
        });
        if (current && current.until > result.get(normalized).until) result.set(normalized, current);
      }
    } else if (raw && Number(raw.until)) {
      // 兼容旧版单作用域冷却文件：按全局冷却处理。
      result.set("global", { until: Number(raw.until) || 0, reason: String(raw.reason || "") });
    }
  } catch (err) {
    return result;
  }
  return result;
}

function mergePersistedCooldowns(stateFile) {
  const persisted = readPersistedCooldowns(stateFile);
  for (const [scope, entry] of persisted) {
    const current = cooldowns.get(scope);
    if (!current || entry.until > current.until) cooldowns.set(scope, entry);
  }
}

function persistCooldowns(stateFile) {
  if (!stateFile) return;
  try {
    const now = Date.now();
    const scopes = {};
    for (const [scope, entry] of cooldowns) {
      if (entry.until > now) scopes[scope] = entry;
    }
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify({
      scopes,
      recorded_at: new Date().toISOString(),
      note: "AKShare 来源限流冷却状态（不含数据），供本机后续请求快速跳过，避免重复请求。",
    }, null, 2) + "\n", "utf8");
  } catch (err) {
    // 状态文件写入失败不影响主流程；限流错误仍会返回给调用方。
  }
}

function enterCooldown(scope, cooldownMs, reason, stateFile) {
  if (cooldownMs <= 0) return 0;
  const until = Date.now() + cooldownMs;
  const current = cooldowns.get(scope);
  const next = {
    until: Math.max(until, current ? current.until : 0),
    reason: String(reason || "").slice(0, 300),
  };
  cooldowns.set(scope, next);
  persistCooldowns(stateFile);
  return next.until;
}

function blockedByCooldown(action, options) {
  const scope = actionScope(action);
  const checks = ["global"];
  // Egress Pool 的节点各自有冷却；开启 Egress 后，历史遗留的
  // eastmoney 整体冷却不再阻断代理尝试（global 仍阻断）。
  const ignoreEastmoney = options && options.ignoreEastmoney;
  if (scope !== "global" && !(ignoreEastmoney && scope === "eastmoney")) checks.push(scope);
  let blocked = null;
  const now = Date.now();
  for (const key of checks) {
    const entry = cooldowns.get(key);
    if (entry && entry.until > now && (!blocked || entry.until > blocked.until)) {
      blocked = { scope: key, until: entry.until, reason: entry.reason };
    }
  }
  return blocked;
}

function rateLimitError(originalCode, originalMessage, cooldownMs, scope, egressManaged) {
  const prefix = originalCode ? `[${originalCode}] ` : "";
  const scopeLabel = scope === "eastmoney" ? "eastmoney（东方财富）" : "global（全局）";
  const suffix = egressManaged
    ? "；本次由 Egress Pool 逐请求轮换节点，不写入东财全局限流冷却"
    : (cooldownMs > 0
      ? `；已进入 ${scopeLabel} 限流冷却约 ${Math.ceil(cooldownMs / 1000)} 秒，期间不请求该范围（不做自动重试，避免加剧限流）`
      : "");
  return new ProviderError(
    "AKSHARE_RATE_LIMITED",
    `AKShare 来源限流：${prefix}${originalMessage || "来源返回限流信号"}${suffix}`
  );
}

function isRetryableEgressError(err) {
  if (!err) return false;
  if ([
    "AKSHARE_EGRESS_UNAVAILABLE",
    "AKSHARE_EGRESS_CONFIG",
    "AKSHARE_EGRESS_INIT_FAILED",
    "AKSHARE_PYTHON_ERROR",
    "AKSHARE_OUTPUT_TOO_LARGE",
  ].includes(err.code)) return false;
  if (err.code === "AKSHARE_RATE_LIMITED" || err.code === "AKSHARE_TIMEOUT") return true;
  if (err.code === "AKSHARE_BRIDGE_INVALID_JSON") {
    return detectRateLimitSignal({ message: err.message });
  }
  return /Timeout|timed out|ConnectionError|ProxyError|RemoteDisconnected|Connection aborted|connection reset|ECONNRESET|ECONNREFUSED/i
    .test(String(err.message || ""));
}

function runAkshareBridge(request, options) {
  const opts = options || {};
  const python = opts.pythonPath || process.env.AKSHARE_PYTHON || "python";
  const script = opts.scriptPath || DEFAULT_SCRIPT;
  const timeoutMs = opts.timeoutMs || envInt("AKSHARE_TIMEOUT_MS", 90000, 1000, 600000);
  const minIntervalMs = opts.minIntervalMs !== undefined
    ? Math.max(0, Number(opts.minIntervalMs) || 0)
    : envInt("AKSHARE_MIN_INTERVAL_MS", DEFAULT_MIN_INTERVAL_MS, 0, 10000);
  const eastmoneyMinIntervalMs = opts.eastmoneyMinIntervalMs !== undefined
    ? Math.max(0, Number(opts.eastmoneyMinIntervalMs) || 0)
    : envInt("AKSHARE_EASTMONEY_MIN_INTERVAL_MS", DEFAULT_EASTMONEY_MIN_INTERVAL_MS, 0, 60000);
  const cooldownMs = opts.cooldownMs !== undefined
    ? Math.max(0, Number(opts.cooldownMs) || 0)
    : envInt("AKSHARE_COOLDOWN_MS", DEFAULT_COOLDOWN_MS, 0, 3600000);
  const stateFile = resolveStateFile(opts);
  const spawnImpl = opts.spawnImpl || spawn;
  const skipEastmoney = opts.skipEastmoney !== undefined
    ? Boolean(opts.skipEastmoney)
    : (process.env.AKSHARE_SKIP_EASTMONEY === "1" || process.env.AKSHARE_SKIP_EASTMONEY === "true");
  const action = request && request.action;
  const isEastmoney = actionScope(action) === "eastmoney";
  const egressConfig = resolveEgressConfig(opts);
  const egressActive = isEgressAction(egressConfig, action, isEastmoney);
  if (skipEastmoney && isEastmoney) {
    return Promise.reject(new ProviderError(
      "AKSHARE_EASTMONEY_DISABLED",
      `开发模式已跳过东方财富 action：${action}（AKSHARE_SKIP_EASTMONEY=1）；不发起外部请求，非东财 action 不受影响`
    ));
  }
  if (egressActive && egressConfig.configError) {
    return Promise.reject(new ProviderError(
      "AKSHARE_EGRESS_CONFIG",
      `AKShare Egress 配置无效：${egressConfig.configError}；本次不发起请求`
    ));
  }
  // A direct call must never satisfy a pooled request, even with identical params.
  const poolKey = egressActive ? createHash("sha256").update(JSON.stringify([
    egressConfig.url, egressConfig.apiKey, egressConfig.leaseRequest,
  ])).digest("hex") : null;
  const dedupeKey = JSON.stringify([poolKey, request || {}]);
  const existing = inflight.get(dedupeKey);
  if (existing) return existing;

  const task = async () => {
    // Check inside the serial queue so already queued calls see the latest Retry-After.
    if (poolKey && poolBackoff.get(poolKey) > Date.now()) {
      throw new ProviderError("AKSHARE_EGRESS_UNAVAILABLE", "Egress Pool 退避中，本次不发起请求");
    }
    mergePersistedCooldowns(stateFile);
    const blocked = blockedByCooldown(action, { ignoreEastmoney: egressActive });
    if (blocked) {
      const remaining = Math.ceil((blocked.until - Date.now()) / 1000);
      throw new ProviderError(
        "AKSHARE_RATE_LIMITED",
        `AKShare 来源处于限流冷却期（范围：${blocked.scope}，约剩 ${remaining} 秒，原因：${blocked.reason || "来源限流"}）；本次不发起请求，避免加剧限流`
      );
    }
    const attempts = egressActive ? egressConfig.maxAttempts : 1;
    let lastError = null;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const now = Date.now();
      const waitGlobalMs = lastLaunchAt + minIntervalMs - now;
      const waitEastmoneyMs = isEastmoney ? lastEastmoneyLaunchAt + eastmoneyMinIntervalMs - now : 0;
      const waitMs = Math.max(waitGlobalMs, waitEastmoneyMs);
      if (waitMs > 0) await sleep(waitMs);
      const launchAt = Date.now();
      lastLaunchAt = launchAt;
      if (isEastmoney) lastEastmoneyLaunchAt = launchAt;
      try {
        return await spawnBridge(egressActive);
      } catch (err) {
        lastError = err;
        if (!egressActive || attempt + 1 >= attempts || !isRetryableEgressError(err)) throw err;
      }
    }
    throw lastError || new ProviderError("AKSHARE_BRIDGE_ERROR", "AKShare bridge 未返回结果");
  };

  const spawnBridge = (egressMode) => new Promise((resolve, reject) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    let child;
    let timer = null;
    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (err) reject(err);
      else resolve(value);
    };
    try {
      const baseEnv = Object.fromEntries(Object.entries(process.env)
        .filter(([name]) => !/^AKSHARE_EGRESS_/i.test(name)));
      const childEnv = egressMode ? buildEgressChildEnv(egressConfig, baseEnv) : baseEnv;
      child = spawnImpl(python, [script], {
        windowsHide: true,
        env: Object.assign({}, childEnv, { PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" }),
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      finish(new ProviderError("AKSHARE_PYTHON_ERROR", `无法启动 Python：${err.message}`));
      return;
    }
    timer = setTimeout(() => {
      try { child.kill(); } catch (err) { /* ignore */ }
      finish(new ProviderError("AKSHARE_TIMEOUT", `AKShare bridge 超时（>${timeoutMs}ms）`));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, "utf8") > MAX_OUTPUT_BYTES) {
        try { child.kill(); } catch (err) { /* ignore */ }
        finish(new ProviderError("AKSHARE_OUTPUT_TOO_LARGE", "AKShare bridge 输出超过大小限制"));
      }
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk;
    });
    child.on("error", (err) => {
      finish(new ProviderError("AKSHARE_PYTHON_ERROR", `无法启动 Python（${python}）：${err.code || err.message}`));
    });
    child.on("close", (code) => {
      if (settled) return;
      let payload;
      try {
        payload = JSON.parse(stdout);
      } catch (err) {
        const tail = (stderr || "").slice(-300).replace(/\s+/g, " ").trim();
        if (detectRateLimitSignal({ message: stderr || tail })) {
          const scope = rateLimitScope({ message: stderr || tail }, request && request.action);
          if (!egressMode) {
            enterCooldown(scope, cooldownMs, tail || "来源限流", stateFile);
          }
          finish(rateLimitError(
            "AKSHARE_BRIDGE_INVALID_JSON",
            tail || `AKShare bridge 返回非法 JSON（exit=${code}）`,
            egressMode ? 0 : cooldownMs,
            scope,
            egressMode
          ));
          return;
        }
        finish(new ProviderError(
          "AKSHARE_BRIDGE_INVALID_JSON",
          `AKShare bridge 返回非法 JSON（exit=${code}）${tail ? `：${tail}` : ""}`
        ));
        return;
      }
      if (!payload || payload.ok !== true) {
        const error = payload && payload.error ? payload.error : {};
        const originalCode = error.code || "AKSHARE_BRIDGE_ERROR";
        if (egressMode && originalCode === "AKSHARE_EGRESS_UNAVAILABLE") {
          const seconds = error.retry_after_seconds;
          if (Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 999999) {
            const now = Date.now();
            for (const [key, until] of poolBackoff) if (until <= now) poolBackoff.delete(key);
            poolBackoff.set(poolKey, now + seconds * 1000);
          }
          // Pool HTTP 429 is independent of upstream throttling.
          finish(new ProviderError(originalCode, "Egress Pool 暂时无法提供租约"));
          return;
        }
        const originalMessage = error.message || `AKShare bridge 调用失败（exit=${code}）`;
        if (detectRateLimitSignal({ code: originalCode, message: originalMessage })) {
          const scope = rateLimitScope({ code: originalCode, message: originalMessage }, request && request.action);
          if (!egressMode) {
            enterCooldown(scope, cooldownMs, originalMessage, stateFile);
          }
          finish(rateLimitError(
            originalCode,
            originalMessage,
            egressMode ? 0 : cooldownMs,
            scope,
            egressMode
          ));
          return;
        }
        finish(new ProviderError(originalCode, originalMessage));
        return;
      }
      finish(null, payload);
    });
    try {
      child.stdin.write(JSON.stringify(request));
      child.stdin.end();
    } catch (err) {
      try { child.kill(); } catch (killErr) { /* ignore */ }
      finish(new ProviderError("AKSHARE_BRIDGE_ERROR", `写入 Python 失败：${err.message}`));
    }
  });

  const run = queueTail.then(task, task);
  queueTail = run.then(() => undefined, () => undefined);
  inflight.set(dedupeKey, run);
  const release = () => {
    if (inflight.get(dedupeKey) === run) inflight.delete(dedupeKey);
  };
  run.then(release, release);
  return run;
}

function resetAkshareBridgeState() {
  queueTail = Promise.resolve();
  lastLaunchAt = 0;
  lastEastmoneyLaunchAt = 0;
  cooldowns.clear();
  inflight.clear();
  poolBackoff.clear();
}

module.exports = {
  runAkshareBridge,
  DEFAULT_SCRIPT,
  detectRateLimitSignal,
  rateLimitScope,
  resetAkshareBridgeState,
  DEFAULT_MIN_INTERVAL_MS,
  DEFAULT_COOLDOWN_MS,
  DEFAULT_STATE_FILE,
};
