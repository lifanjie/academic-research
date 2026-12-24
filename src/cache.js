"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  maybeSweepProviderCache, envNonNegativeInt,
  DEFAULT_PROVIDER_MAX_BYTES, DEFAULT_GC_INTERVAL_MS,
} = require("./cache_gc");

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((v) => stableStringify(v === undefined ? null : v)).join(",") + "]";
  }
  // 与 JSON.stringify 一致：对象中值为 undefined 的键不参与序列化。
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
}

/**
 * 缓存键。
 *
 * namespace 决定「谁与谁共享同一份缓存」：
 * - 传入 provider 名（默认）→ 按源隔离：同一参数下每个源各存一份，互不命中；
 * - 传入共享域标识（如 `shared:open-licensed`）→ 跨源共享：主源失败切换到备用源时，
 *   备用源可以直接命中主源此前为同一组参数写下的结果，避免 failover 时重新回源。
 *
 * 共享只允许在同一 authorization 内发生：synthetic 与 open-licensed 的数据
 * 性质不同（样例 vs 真实数据），绝不能互相命中，因此共享域必须带 authorization。
 */
function cacheKey(capability, params, namespace) {
  const raw = (namespace ? String(namespace) + "|" : "") + capability + "|" + stableStringify(params || {});
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/** 跨源共享域标识：同一 authorization 内的源共享同一命名空间。 */
function sharedNamespace(authorization) {
  return `shared:${String(authorization || "unknown")}`;
}

/**
 * 本地文件缓存层：一个 key 一个 JSON 文件，原子写，支持 TTL 与注入时钟。
 * 不区分数据来源；由 ProviderService 决定哪些能力/数据可写入缓存。
 */
class FileCache {
  constructor(cacheDir, opts) {
    this.cacheDir = path.resolve(cacheDir);
    this.now = (opts && opts.now) || (() => Date.now());
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  _file(key) {
    return path.join(this.cacheDir, key + ".json");
  }

  read(key) {
    const file = this._file(key);
    if (!fs.existsSync(file)) return null;
    try {
      const record = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!record || typeof record !== "object" || Array.isArray(record)) return null;
      if (!record.payload || typeof record.payload !== "object" || Array.isArray(record.payload)) return null;
      if (!Number.isFinite(record.expires_at)) return null;
      if (record.expires_at <= this.now()) return null;
      return record;
    } catch (err) {
      return null;
    }
  }

  write(key, payload, ttlMs, meta) {
    const now = this.now();
    const record = {
      key,
      stored_at: new Date(now).toISOString(),
      expires_at: now + ttlMs,
      ttl_ms: ttlMs,
      meta: meta || {},
      payload,
    };
    // 多 worker 可能同时写同一键，临时文件必须唯一，避免互相覆盖后 rename 失败或写入半截内容。
    const tmp = `${this._file(key)}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), "utf8");
    try {
      fs.renameSync(tmp, this._file(key));
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch (cleanupErr) { /* ignore cleanup failure */ }
      throw err;
    }
    // 写后按节流触发 provider 缓存 TTL-GC 与容量上限（只清派生缓存；失败不影响本次写入）。
    try {
      maybeSweepProviderCache(this.cacheDir, {
        now,
        maxBytes: envNonNegativeInt("ACADEMIC_PROVIDER_CACHE_MAX_BYTES", DEFAULT_PROVIDER_MAX_BYTES),
        graceMs: 0,
        intervalMs: envNonNegativeInt("ACADEMIC_CACHE_GC_INTERVAL_MS", DEFAULT_GC_INTERVAL_MS),
      });
    } catch (err) { /* ignore maintenance failure */ }
    return record;
  }

  delete(key) {
    try { fs.unlinkSync(this._file(key)); return true; } catch (err) { return false; }
  }

  stats() {
    const files = fs.existsSync(this.cacheDir) ? fs.readdirSync(this.cacheDir).filter((f) => f.endsWith(".json")) : [];
    let valid = 0;
    let expired = 0;
    for (const f of files) {
      try {
        const rec = JSON.parse(fs.readFileSync(path.join(this.cacheDir, f), "utf8"));
        if (typeof rec.expires_at === "number" && rec.expires_at > this.now()) valid += 1;
        else expired += 1;
      } catch (err) { expired += 1; }
    }
    return { total: files.length, valid, expired };
  }
}

module.exports = { FileCache, cacheKey, sharedNamespace, stableStringify };
