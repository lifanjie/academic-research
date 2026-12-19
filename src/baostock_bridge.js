"use strict";

/**
 * 调用本机 Python BaoStock SDK 的受控 bridge。
 * - 仅执行 scripts/baostock_bridge.py 中白名单 action；不拼接 shell；
 * - 进程内严格串行（官方访问限制：不支持并发），相邻请求默认间隔 >= 1000ms；
 * - 每日请求预算：官方上限 50,000 次/日，项目默认 40,000 次/日（预留 10,000），按北京时间日期计数，超限直接拒绝不发起请求；
 * - 黑名单 fail-closed：登录/查询返回 10001011 或 BAOSTOCK_BLACKLISTED 时写入 block 状态文件，人工清除前不再发起任何 BaoStock 请求；
 * - 不重试、不换 IP、不绕过限流。
 */

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { ProviderError } = require("./provider");

const DEFAULT_SCRIPT = path.join(__dirname, "..", "scripts", "baostock_bridge.py");
const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;
const DEFAULT_MIN_INTERVAL_MS = 1000;
const DEFAULT_DAILY_CAP = 40000;
const OFFICIAL_DAILY_LIMIT = 50000;
const DEFAULT_USAGE_FILE = path.join(__dirname, "..", "logs", "baostock_usage.json");
const DEFAULT_BLOCK_FILE = path.join(__dirname, "..", "logs", "baostock_block.json");

let queueTail = Promise.resolve();
let lastLaunchAt = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function envInt(name, fallback, min, max) {
  const raw = process.env[name];
  const n = Number(raw);
  if (raw === undefined || raw === "" || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function shanghaiDate(nowMs) {
  return new Date(nowMs + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    return null;
  }
}

function writeJson(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
  } catch (err) {
    // 状态文件写失败不影响主流程（预算仍按内存串行执行；黑名单错误仍会返回给调用方）。
  }
}

function checkBlocked(blockFile) {
  if (!blockFile) return null;
  const blk = readJson(blockFile);
  if (blk && blk.blocked === true) return blk;
  return null;
}

function consumeDailyQuota(usageFile, nowMs, dailyCap) {
  if (!usageFile || !(dailyCap > 0)) return { allowed: true, count: null, date: shanghaiDate(nowMs), cap: dailyCap };
  const today = shanghaiDate(nowMs);
  const prev = readJson(usageFile) || {};
  const count = prev.date === today ? Number(prev.count) || 0 : 0;
  if (count >= dailyCap) return { allowed: false, count, date: today, cap: dailyCap };
  const next = { date: today, count: count + 1, daily_cap: dailyCap, updated_at: new Date(nowMs).toISOString(), note: "BaoStock 每日请求预算计数（不含数据）；官方上限 50000 次/日，项目默认上限 40000 次/日" };
  writeJson(usageFile, next);
  return { allowed: true, count: next.count, date: today, cap: dailyCap };
}

function runBaostockBridge(request, options) {
  const opts = options || {};
  const python = opts.pythonPath || process.env.BAOSTOCK_PYTHON || "python";
  const script = opts.scriptPath || DEFAULT_SCRIPT;
  const timeoutMs = opts.timeoutMs || envInt("BAOSTOCK_TIMEOUT_MS", 90000, 1000, 600000);
  const minIntervalMs = opts.minIntervalMs !== undefined
    ? Math.max(0, Number(opts.minIntervalMs) || 0)
    : envInt("BAOSTOCK_MIN_INTERVAL_MS", DEFAULT_MIN_INTERVAL_MS, 0, 60000);
  const dailyCap = opts.dailyCap !== undefined
    ? Math.min(OFFICIAL_DAILY_LIMIT, Math.max(0, Math.trunc(Number(opts.dailyCap) || 0)))
    : envInt("BAOSTOCK_DAILY_CAP", DEFAULT_DAILY_CAP, 0, OFFICIAL_DAILY_LIMIT);
  const usageFile = opts.usageFile !== undefined ? opts.usageFile : (process.env.BAOSTOCK_USAGE_FILE || DEFAULT_USAGE_FILE);
  const blockFile = opts.blockFile !== undefined ? opts.blockFile : (process.env.BAOSTOCK_BLOCK_FILE || DEFAULT_BLOCK_FILE);
  const nowFn = typeof opts.now === "function" ? opts.now : () => Date.now();
  const spawnImpl = opts.spawnImpl || spawn;

  const task = async () => {
    const blocked = checkBlocked(blockFile);
    if (blocked) {
      throw new ProviderError(
        "BAOSTOCK_BLACKLISTED",
        `BaoStock 处于黑名单/停用保护状态（${blocked.at || "未知时间"}：${blocked.reason || "访问受限"}）；不发起请求。请按官方要求通过 QQ 群联系管理员解封，并人工复核后再处理 ${blockFile}`
      );
    }
    const now1 = nowFn();
    const waitMs = lastLaunchAt + minIntervalMs - now1;
    if (waitMs > 0) await sleep(waitMs);
    const launchAt = nowFn();
    const quota = consumeDailyQuota(usageFile, launchAt, dailyCap);
    if (!quota.allowed) {
      throw new ProviderError(
        "BAOSTOCK_DAILY_LIMIT",
        `BaoStock 每日请求预算已用尽（${quota.date}：${quota.count}/${dailyCap}，官方上限 ${OFFICIAL_DAILY_LIMIT}/日）；本次不发起请求。请改用其他来源或等次日预算重置`
      );
    }
    lastLaunchAt = launchAt;
    return spawnBridge();
  };

  const spawnBridge = () => new Promise((resolve, reject) => {
    let settled = false;
    let child;
    let stdout = "";
    let stderr = "";
    const finish = (err, payload) => {
      if (settled) return;
      settled = true;
      if (err) reject(err); else resolve(payload);
    };
    try {
      child = spawnImpl(python, ["-X", "utf8", script], { stdio: ["pipe", "pipe", "pipe"], env: process.env, windowsHide: true });
    } catch (err) {
      finish(new ProviderError("BAOSTOCK_PYTHON_ERROR", `无法启动 Python（${python}）：${err.message}`));
      return;
    }
    const timer = setTimeout(() => {
      try { child.kill(); } catch (err) { /* ignore */ }
      finish(new ProviderError("BAOSTOCK_TIMEOUT", `BaoStock bridge 超时（>${timeoutMs}ms）`));
    }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, "utf8") > MAX_OUTPUT_BYTES) {
        try { child.kill(); } catch (err) { /* ignore */ }
        clearTimeout(timer);
        finish(new ProviderError("BAOSTOCK_OUTPUT_TOO_LARGE", "BaoStock bridge 输出超过大小限制"));
      }
    });
    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4000) stderr += chunk;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      finish(new ProviderError("BAOSTOCK_PYTHON_ERROR", `无法启动 Python（${python}）：${err.code || err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (settled) return;
      let payload;
      try {
        payload = JSON.parse(stdout);
      } catch (err) {
        const tail = (stderr || "").slice(-300).replace(/\s+/g, " ").trim();
        finish(new ProviderError("BAOSTOCK_BRIDGE_INVALID_JSON", `BaoStock bridge 返回非法 JSON（exit=${code}）${tail ? `：${tail}` : ""}`));
        return;
      }
      if (!payload || payload.ok !== true) {
        const error = payload && payload.error ? payload.error : {};
        const originalCode = error.code || "BAOSTOCK_BRIDGE_ERROR";
        const originalMessage = error.message || `BaoStock bridge 调用失败（exit=${code}）`;
        if (originalCode === "BAOSTOCK_BLACKLISTED" || /10001011/.test(originalMessage)) {
          if (blockFile) {
            writeJson(blockFile, {
              blocked: true,
              at: new Date(nowFn()).toISOString(),
              reason: String(originalMessage).slice(0, 300),
              note: "BaoStock 返回黑名单/访问受限；已停止后续请求。请按官方访问规则通过官方 QQ 群联系管理员解封，并人工确认后再处理本文件",
            });
          }
          finish(new ProviderError("BAOSTOCK_BLACKLISTED", `BaoStock 返回黑名单/访问受限：${originalMessage}；已停止后续请求（不重试、不换 IP），请按官方要求解封并人工处理 ${blockFile || "(未配置 block 文件)"}`));
          return;
        }
        finish(new ProviderError(originalCode, originalMessage));
        return;
      }
      finish(null, payload);
    });
    try {
      child.stdin.write(JSON.stringify(request || {}));
      child.stdin.end();
    } catch (err) {
      try { child.kill(); } catch (killErr) { /* ignore */ }
      finish(new ProviderError("BAOSTOCK_BRIDGE_ERROR", `写入 Python 失败：${err.message}`));
    }
  });

  const run = queueTail.then(task, task);
  queueTail = run.then(() => undefined, () => undefined);
  return run;
}

function resetBaostockBridgeState() {
  queueTail = Promise.resolve();
  lastLaunchAt = 0;
}

module.exports = {
  runBaostockBridge,
  resetBaostockBridgeState,
  DEFAULT_SCRIPT,
  DEFAULT_MIN_INTERVAL_MS,
  DEFAULT_DAILY_CAP,
  OFFICIAL_DAILY_LIMIT,
  DEFAULT_USAGE_FILE,
  DEFAULT_BLOCK_FILE,
};
