"use strict";

/**
 * 派生缓存目录的治理：只读扫描（供 /api/v1/metrics）与 TTL-GC / 容量淘汰（供实时网关与运维 CLI）。
 *
 * 只作用于派生缓存目录（默认 .cache/realtime 与 .cache/provider），绝不触碰 data/ 归档、
 * logs/api_keys.json、logs/api_quota.jsonl 等持久数据。删除缓存只意味着下次回源/重建。
 *
 * 支持两种目录格式：
 * - realtime: <sha256>.json，内容为 {key, storedAt, expiresAt, staleUntil, response}（可含 .lock 目录与 .tmp 文件）
 * - provider: <sha256>.json，内容为 {key, stored_at, expires_at, ttl_ms, meta, payload}（pretty JSON，可含 .tmp 文件）
 *
 * 为了不在扫描时反序列化巨型响应（例如 kline 单文件约 4.6 MB），优先只读取文件头部
 * 提取过期时间与 key；头部缺失时再回退到整文件 JSON.parse。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_REALTIME_MAX_BYTES = 1024 * 1024 * 1024; // 1 GiB
const DEFAULT_PROVIDER_MAX_BYTES = 512 * 1024 * 1024; // 512 MiB
const DEFAULT_GC_GRACE_MS = 10 * 60 * 1000; // stale 窗口结束后再保留 10 分钟
const DEFAULT_GC_INTERVAL_MS = 5 * 60 * 1000;
const DEFAULT_TMP_MAX_AGE_MS = 60 * 60 * 1000;

function envNonNegativeInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function readHead(filePath, bytes) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(bytes || 2048);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n).toString("utf8");
  } finally {
    try { fs.closeSync(fd); } catch (err) { /* ignore */ }
  }
}

function parseKeyLiteral(literal) {
  try { return JSON.parse(literal); } catch (err) { return undefined; }
}

/** 实时共享快照头部：{"key":"...","storedAt":<ms>,"expiresAt":<ms>,"staleUntil":<ms>,"response":...} */
function parseRealtimeHeader(filePath, size) {
  let head;
  try { head = readHead(filePath, 2048); } catch (err) { return { ok: false }; }
  const km = /"key"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(head);
  const sm = /"storedAt"\s*:\s*(\d+)/.exec(head);
  const em = /"expiresAt"\s*:\s*(\d+)/.exec(head);
  const um = /"staleUntil"\s*:\s*(\d+)/.exec(head);
  if (km && sm && em && um) {
    return {
      ok: true, size,
      key: parseKeyLiteral(km[1]),
      storedAt: Number(sm[1]), expiresAt: Number(em[1]), staleUntil: Number(um[1]),
    };
  }
  // 头部字段顺序/空白异常时回退整文件解析（少见的兼容路径；超大文件仍会尝试一次）。
  try {
    const o = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!o || typeof o !== "object" || typeof o.response !== "object") return { ok: false };
    if (typeof o.storedAt !== "number" || typeof o.expiresAt !== "number") return { ok: false };
    return {
      ok: true, size,
      key: typeof o.key === "string" ? o.key : undefined,
      storedAt: o.storedAt, expiresAt: o.expiresAt,
      staleUntil: typeof o.staleUntil === "number" ? o.staleUntil : o.storedAt,
    };
  } catch (err) {
    return { ok: false };
  }
}

/** provider 文件缓存头部（pretty JSON）：{key, stored_at, expires_at, ttl_ms, meta, payload} */
function parseProviderHeader(filePath, size) {
  let head;
  try { head = readHead(filePath, 2048); } catch (err) { return { ok: false }; }
  const km = /"key"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(head);
  const em = /"expires_at"\s*:\s*(\d+)/.exec(head);
  const sm = /"stored_at"\s*:\s*"([^"]*)"/.exec(head);
  if (km && em) {
    const storedMs = sm ? Date.parse(sm[1]) : NaN;
    return {
      ok: true, size,
      key: parseKeyLiteral(km[1]),
      storedAt: Number.isFinite(storedMs) ? storedMs : null,
      expiresAt: Number(em[1]),
    };
  }
  try {
    const o = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!o || typeof o !== "object" || !o.payload || typeof o.payload !== "object") return { ok: false };
    if (!Number.isFinite(o.expires_at)) return { ok: false };
    const storedMs = Date.parse(o.stored_at);
    return { ok: true, size, key: typeof o.key === "string" ? o.key : undefined,
      storedAt: Number.isFinite(storedMs) ? storedMs : null, expiresAt: o.expires_at };
  } catch (err) {
    return { ok: false };
  }
}

function emptyScan(dir) {
  return {
    dir: path.resolve(dir), exists: false, files: 0, bytes: 0,
    fresh_files: 0, fresh_bytes: 0, stale_files: 0, stale_bytes: 0,
    expired_files: 0, expired_bytes: 0, corrupt_files: 0, corrupt_bytes: 0,
    lock_dirs: 0, tmp_files: 0,
  };
}

/** 只读扫描实时共享缓存（供指标；不修改任何文件）。 */
function scanRealtimeCache(dir, options) {
  const o = options || {};
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const out = emptyScan(dir);
  if (!dir || !fs.existsSync(dir)) return out;
  out.exists = true;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return out; }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name.endsWith(".lock")) out.lock_dirs += 1;
      continue;
    }
    if (!ent.isFile()) continue;
    if (ent.name.endsWith(".tmp")) { out.tmp_files += 1; continue; }
    if (!ent.name.endsWith(".json")) continue;
    let st;
    try { st = fs.statSync(full); } catch (err) { continue; }
    out.files += 1; out.bytes += st.size;
    const h = parseRealtimeHeader(full, st.size);
    if (!h.ok) { out.corrupt_files += 1; out.corrupt_bytes += st.size; continue; }
    if (now < h.expiresAt) { out.fresh_files += 1; out.fresh_bytes += st.size; }
    else if (now <= h.staleUntil) { out.stale_files += 1; out.stale_bytes += st.size; }
    else { out.expired_files += 1; out.expired_bytes += st.size; }
  }
  return out;
}

/** 只读扫描 provider 文件缓存（供指标；不修改任何文件）。 */
function scanProviderCache(dir, options) {
  const o = options || {};
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const out = emptyScan(dir);
  if (!dir || !fs.existsSync(dir)) return out;
  out.exists = true;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { return out; }
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    if (ent.name.endsWith(".tmp")) { out.tmp_files += 1; continue; }
    if (!ent.name.endsWith(".json")) continue;
    const full = path.join(dir, ent.name);
    let st;
    try { st = fs.statSync(full); } catch (err) { continue; }
    out.files += 1; out.bytes += st.size;
    const h = parseProviderHeader(full, st.size);
    if (!h.ok) { out.corrupt_files += 1; out.corrupt_bytes += st.size; continue; }
    if (now < h.expiresAt) { out.fresh_files += 1; out.fresh_bytes += st.size; }
    else { out.expired_files += 1; out.expired_bytes += st.size; }
  }
  return out;
}

function normalizeSweepOptions(options) {
  const o = options || {};
  return {
    now: Number.isFinite(o.now) ? o.now : Date.now(),
    graceMs: Number.isFinite(o.graceMs) && o.graceMs >= 0 ? o.graceMs : undefined,
    maxBytes: Number.isFinite(o.maxBytes) && o.maxBytes >= 0 ? Math.floor(o.maxBytes) : 0,
    lockStaleMs: Number.isFinite(o.lockStaleMs) && o.lockStaleMs >= 0 ? o.lockStaleMs : 10 * 60 * 1000,
    tmpMaxAgeMs: Number.isFinite(o.tmpMaxAgeMs) && o.tmpMaxAgeMs >= 0 ? o.tmpMaxAgeMs : DEFAULT_TMP_MAX_AGE_MS,
    activeNamespace: typeof o.activeNamespace === "string" && o.activeNamespace ? o.activeNamespace : null,
    dryRun: o.dryRun === true,
  };
}

function baseSweepResult(dir, opts, extra) {
  return Object.assign({
    dir: path.resolve(dir), dry_run: opts.dryRun, now: opts.now,
    max_bytes: opts.maxBytes, scanned: 0,
    removed_expired: 0, removed_orphan: 0, removed_corrupt: 0, removed_oversize: 0,
    removed_tmp: 0, removed_locks: 0, removed_files: 0, removed_bytes: 0,
    skipped_errors: 0, kept_files: 0, kept_bytes: 0, duration_ms: 0,
  }, extra || {});
}

/** TTL-GC + 命名空间孤儿清理 + 容量上限（按 storedAt 旧→新淘汰）实时共享缓存。 */
function sweepRealtimeCache(dir, options) {
  const opts = normalizeSweepOptions(options);
  const graceMs = opts.graceMs !== undefined ? opts.graceMs : DEFAULT_GC_GRACE_MS;
  const started = Date.now();
  const res = baseSweepResult(dir, opts, { grace_ms: graceMs, namespace_checked: Boolean(opts.activeNamespace) });
  if (!dir || !fs.existsSync(dir)) { res.duration_ms = Date.now() - started; return res; }
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { res.skipped_errors += 1; res.duration_ms = Date.now() - started; return res; }
  const kept = [];
  function unlinkItem(item, bucket) {
    res[bucket] += 1;
    if (opts.dryRun) { res.removed_files += 1; res.removed_bytes += item.size; item.removed = true; return true; }
    try {
      fs.unlinkSync(item.file);
      res.removed_files += 1; res.removed_bytes += item.size; item.removed = true;
      return true;
    } catch (err) {
      res.skipped_errors += 1;
      return false;
    }
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name.endsWith(".lock")) {
        try {
          const st = fs.statSync(full);
          if (opts.now - st.mtimeMs > opts.lockStaleMs) {
            res.removed_locks += 1;
            if (!opts.dryRun) { try { fs.rmdirSync(full); } catch (err) { res.removed_locks -= 1; res.skipped_errors += 1; } }
          }
        } catch (err) { /* lock vanished */ }
      }
      continue;
    }
    if (!ent.isFile()) continue;
    if (ent.name.endsWith(".tmp")) {
      try {
        const st = fs.statSync(full);
        if (opts.now - st.mtimeMs > opts.tmpMaxAgeMs) {
          res.removed_tmp += 1;
          if (!opts.dryRun) { try { fs.unlinkSync(full); res.removed_files += 1; res.removed_bytes += st.size; } catch (err) { res.skipped_errors += 1; } }
        }
      } catch (err) { /* vanished */ }
      continue;
    }
    if (!ent.name.endsWith(".json")) continue;
    res.scanned += 1;
    let st;
    try { st = fs.statSync(full); } catch (err) { res.skipped_errors += 1; continue; }
    const item = { file: full, size: st.size, removed: false };
    const h = parseRealtimeHeader(full, st.size);
    if (!h.ok) { unlinkItem(item, "removed_corrupt"); continue; }
    item.storedAt = Number.isFinite(h.storedAt) ? h.storedAt : st.mtimeMs;
    if (opts.activeNamespace && typeof h.key === "string") {
      const expected = crypto.createHash("sha256").update(opts.activeNamespace + h.key).digest("hex") + ".json";
      if (ent.name !== expected) { unlinkItem(item, "removed_orphan"); continue; }
    }
    if (!Number.isFinite(h.staleUntil) || opts.now > h.staleUntil + graceMs) { unlinkItem(item, "removed_expired"); continue; }
    kept.push(item);
  }
  let total = kept.reduce((sum, item) => sum + item.size, 0);
  if (opts.maxBytes > 0 && total > opts.maxBytes) {
    // 最旧的先淘汰；同一 storedAt 按文件名稳定排序，保证结果可复现。
    kept.sort((a, b) => a.storedAt - b.storedAt || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    for (const item of kept) {
      if (total <= opts.maxBytes) break;
      if (unlinkItem(item, "removed_oversize")) total -= item.size;
    }
  }
  const alive = kept.filter((item) => !item.removed);
  res.kept_files = alive.length;
  res.kept_bytes = alive.reduce((sum, item) => sum + item.size, 0);
  res.duration_ms = Date.now() - started;
  return res;
}

/** TTL-GC + 容量上限（按 expiresAt 先到期先淘汰）provider 文件缓存。 */
function sweepProviderCache(dir, options) {
  const opts = normalizeSweepOptions(options);
  const graceMs = opts.graceMs !== undefined ? opts.graceMs : 0;
  const started = Date.now();
  const res = baseSweepResult(dir, opts, { grace_ms: graceMs });
  if (!dir || !fs.existsSync(dir)) { res.duration_ms = Date.now() - started; return res; }
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (err) { res.skipped_errors += 1; res.duration_ms = Date.now() - started; return res; }
  const kept = [];
  function unlinkItem(item, bucket) {
    res[bucket] += 1;
    if (opts.dryRun) { res.removed_files += 1; res.removed_bytes += item.size; item.removed = true; return true; }
    try {
      fs.unlinkSync(item.file);
      res.removed_files += 1; res.removed_bytes += item.size; item.removed = true;
      return true;
    } catch (err) {
      res.skipped_errors += 1;
      return false;
    }
  }
  for (const ent of entries) {
    if (!ent.isFile()) continue;
    const full = path.join(dir, ent.name);
    if (ent.name.endsWith(".tmp")) {
      try {
        const st = fs.statSync(full);
        if (opts.now - st.mtimeMs > opts.tmpMaxAgeMs) {
          res.removed_tmp += 1;
          if (!opts.dryRun) { try { fs.unlinkSync(full); res.removed_files += 1; res.removed_bytes += st.size; } catch (err) { res.skipped_errors += 1; } }
        }
      } catch (err) { /* vanished */ }
      continue;
    }
    if (!ent.name.endsWith(".json")) continue;
    res.scanned += 1;
    let st;
    try { st = fs.statSync(full); } catch (err) { res.skipped_errors += 1; continue; }
    const item = { file: full, size: st.size, removed: false };
    const h = parseProviderHeader(full, st.size);
    if (!h.ok) { unlinkItem(item, "removed_corrupt"); continue; }
    item.expiresAt = h.expiresAt;
    item.storedAt = Number.isFinite(h.storedAt) ? h.storedAt : st.mtimeMs;
    if (opts.now > h.expiresAt + graceMs) { unlinkItem(item, "removed_expired"); continue; }
    kept.push(item);
  }
  let total = kept.reduce((sum, item) => sum + item.size, 0);
  if (opts.maxBytes > 0 && total > opts.maxBytes) {
    kept.sort((a, b) => a.expiresAt - b.expiresAt || a.storedAt - b.storedAt || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    for (const item of kept) {
      if (total <= opts.maxBytes) break;
      if (unlinkItem(item, "removed_oversize")) total -= item.size;
    }
  }
  const alive = kept.filter((item) => !item.removed);
  res.kept_files = alive.length;
  res.kept_bytes = alive.reduce((sum, item) => sum + item.size, 0);
  res.duration_ms = Date.now() - started;
  return res;
}

/** 进程内节流：同一目录在 intervalMs 内最多真正扫描一次（由 FileCache.write 在写后调用）。 */
const providerGcLast = new Map();
function maybeSweepProviderCache(dir, options) {
  const o = options || {};
  if (!dir) return null;
  const now = Number.isFinite(o.now) ? o.now : Date.now();
  const intervalMs = Number.isFinite(o.intervalMs) && o.intervalMs >= 0 ? o.intervalMs : DEFAULT_GC_INTERVAL_MS;
  const key = path.resolve(dir);
  const prev = providerGcLast.get(key);
  if (o.force !== true && prev !== undefined && now >= prev && now - prev < intervalMs) return null;
  providerGcLast.set(key, now);
  try {
    return sweepProviderCache(dir, Object.assign({}, o, { now, graceMs: o.graceMs === undefined ? 0 : o.graceMs }));
  } catch (err) {
    return null;
  }
}
function resetProviderGcState() { providerGcLast.clear(); }

module.exports = {
  DEFAULT_REALTIME_MAX_BYTES, DEFAULT_PROVIDER_MAX_BYTES, DEFAULT_GC_GRACE_MS, DEFAULT_GC_INTERVAL_MS,
  envNonNegativeInt,
  scanRealtimeCache, scanProviderCache,
  sweepRealtimeCache, sweepProviderCache, maybeSweepProviderCache, resetProviderGcState,
};
