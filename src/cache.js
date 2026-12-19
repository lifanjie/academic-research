"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function stableStringify(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((v) => stableStringify(v === undefined ? null : v)).join(",") + "]";
  }
  // 与 JSON.stringify 一致：对象中值为 undefined 的键不参与序列化。
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
}

function cacheKey(capability, params, namespace) {
  const raw = (namespace ? String(namespace) + "|" : "") + capability + "|" + stableStringify(params || {});
  return crypto.createHash("sha256").update(raw).digest("hex");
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
    const tmp = this._file(key) + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), "utf8");
    fs.renameSync(tmp, this._file(key));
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

module.exports = { FileCache, cacheKey, stableStringify };
