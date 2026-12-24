"use strict";

/**
 * 实时数据查询网关（只读、不写归档）。
 *
 * 与历史归档查询（本地 JSONL、进程内缓存 + cluster 多 worker）不同，实时数据受上游延迟与限流约束，
 * 因此单独采用以下并发策略：
 *   1) 按能力配置的短 TTL 内存缓存（config/realtime_policy.json）；
 *   2) 同参数在途合并（singleflight）：并发到达的相同 (capability, params) 只发起一次上游取数；
 *   3) 上游并发信号量 + 有界等待队列 + 排队超时：超出并发上限时在队列等待，队列满/超时返回 503 REALTIME_BUSY；
 *   4) 失败降级：TTL 过期后上游取数失败，在 stale_ms 窗口内返回最近一次成功快照（meta.stale=true），
 *      超出窗口返回 502 REALTIME_UPSTREAM_FAILED；不做无限重试、不绕过上游限流；
 *   5) 来源：仅使用已启用且授权为 open-licensed 的 provider，按 config/source_policy.json 的 order
 *      自动切换（无 order 时使用已加载的非 synthetic 候选源）；不使用 synthetic 样例。
 *
 * 本模块不写 data/ 归档，也不读归档；数据访问 API 的历史与实时是两条独立路径。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { loadConfiguredProviders } = require("./provider_loader");
const { SourceRouter, loadSourcePolicy } = require("./source_router");
const { DEFAULT_PARAMS, CAPABILITY_IDS } = require("./catalog");
const { DataAccessError, DISCLAIMER } = require("./data_access");
const { sweepRealtimeCache, DEFAULT_GC_GRACE_MS, DEFAULT_GC_INTERVAL_MS, DEFAULT_REALTIME_MAX_BYTES } = require("./cache_gc");

// 对外接口统一返回 academic-research 的通用声明；上游 Provider 的专属声明/许可路径不进入接口响应
// （它们仍保留在 Provider 内部响应、归档记录 attribution/license 字段与 licenses/ 许可文件中）。
const REALTIME_DISCLAIMER = DISCLAIMER;
const DEFAULT_MAX_CACHE_BYTES = 128 * 1024 * 1024; // 实时内存缓存字节预算默认 128 MiB（0 = 仅按条数限制）

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function intOr(value, fallback, min) {
  return Number.isInteger(value) && value >= min ? value : fallback;
}

function normalizePolicy(raw) {
  if (!isPlainObject(raw)) throw new Error("realtime 策略必须是对象");
  const cache = isPlainObject(raw.cache) ? raw.cache : {};
  const upstream = isPlainObject(raw.upstream) ? raw.upstream : {};
  const caps = raw.capabilities;
  if (!isPlainObject(caps) || Object.keys(caps).length === 0) throw new Error("realtime_policy.capabilities 必须是非空对象");
  const capabilities = {};
  for (const [id, spec] of Object.entries(caps)) {
    if (!CAPABILITY_IDS.includes(id)) throw new Error(`realtime_policy.capabilities 含未知能力：${id}`);
    if (!isPlainObject(spec)) throw new Error(`realtime_policy.capabilities.${id} 必须是对象`);
    const params = spec.params === undefined ? {} : spec.params;
    if (!isPlainObject(params)) throw new Error(`realtime_policy.capabilities.${id}.params 必须是对象`);
    const ttl = spec.ttl_ms === undefined ? intOr(cache.default_ttl_ms, 10000, 0) : spec.ttl_ms;
    const stale = spec.stale_ms === undefined ? intOr(cache.default_stale_ms, 300000, 0) : spec.stale_ms;
    if (!Number.isInteger(ttl) || ttl < 0) throw new Error(`realtime_policy.capabilities.${id}.ttl_ms 必须是非负整数`);
    if (!Number.isInteger(stale) || stale < 0) throw new Error(`realtime_policy.capabilities.${id}.stale_ms 必须是非负整数`);
    const persistentFields = spec.persistent_fields === undefined ? null : spec.persistent_fields;
    if (persistentFields !== null && (!Array.isArray(persistentFields) || persistentFields.length === 0 ||
        persistentFields.some((field) => typeof field !== "string" || !field.trim()) ||
        new Set(persistentFields).size !== persistentFields.length)) {
      throw new Error(`realtime_policy.capabilities.${id}.persistent_fields 必须是非空且不重复的字符串数组`);
    }
    const persistentTtl = spec.persistent_ttl_ms === undefined ? null : spec.persistent_ttl_ms;
    if (persistentTtl !== null && (!Number.isInteger(persistentTtl) || persistentTtl < ttl)) {
      throw new Error(`realtime_policy.capabilities.${id}.persistent_ttl_ms 必须是不小于 ttl_ms 的整数`);
    }
    let sources = null;
    if (spec.sources !== undefined) {
      if (!Array.isArray(spec.sources) || spec.sources.some((s) => typeof s !== "string" || !s.trim())) {
        throw new Error(`realtime_policy.capabilities.${id}.sources 必须是非空字符串数组`);
      }
      sources = spec.sources.map((s) => s.trim());
    }
    capabilities[id] = { ttl_ms: ttl, stale_ms: stale, params: { ...params }, sources,
      stale_while_revalidate: spec.stale_while_revalidate === true,
      persistent_fields: persistentFields ? persistentFields.slice() : null,
      persistent_ttl_ms: persistentTtl,
    };
  }
  return {
    version: raw.version || 1,
    cache: {
      default_ttl_ms: intOr(cache.default_ttl_ms, 10000, 0),
      default_stale_ms: intOr(cache.default_stale_ms, 300000, 0),
      max_entries: intOr(cache.max_entries, 512, 1),
      max_bytes: intOr(cache.max_bytes, DEFAULT_MAX_CACHE_BYTES, 0),
      shared_wait_ms: intOr(cache.shared_wait_ms, 30000, 1),
      gc_interval_ms: intOr(cache.gc_interval_ms, DEFAULT_GC_INTERVAL_MS, 0),
      max_disk_bytes: intOr(cache.max_disk_bytes, DEFAULT_REALTIME_MAX_BYTES, 0),
      gc_grace_ms: intOr(cache.gc_grace_ms, DEFAULT_GC_GRACE_MS, 0),
    },
    upstream: {
      max_concurrency: intOr(upstream.max_concurrency, 4, 1),
      queue_limit: intOr(upstream.queue_limit, 64, 0),
      queue_timeout_ms: intOr(upstream.queue_timeout_ms, 15000, 1),
    },
    capabilities,
  };
}

function loadRealtimePolicy(root) {
  const base = path.resolve(root || path.join(__dirname, ".."));
  const file = path.join(base, "config", "realtime_policy.json");
  if (!fs.existsSync(file)) throw new Error(`缺少实时查询策略文件：${file}`);
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, "utf8")); } catch (err) { throw new Error(`realtime_policy.json 解析失败：${err.message}`); }
  return normalizePolicy(raw);
}

function canonicalParams(params) {
  const keys = Object.keys(params || {}).sort();
  return JSON.stringify(keys.map((k) => [k, params[k]]));
}

function persistentCacheKey(capability, params) {
  // companyProfile 的固定字段只由股票代码决定，limit 等展示参数不应制造重复持久化快照。
  if (capability === "companyProfile") return `fixed:v1|${capability}|${canonicalParams({ code: params?.code || "" })}`;
  return `fixed:v1|${capability}|${canonicalParams(params)}`;
}

function normalizeRealtimeParams(raw) {
  if (raw === undefined || raw === null) return {};
  if (!isPlainObject(raw)) throw new DataAccessError("INVALID_PARAM", "params 必须是对象", 400);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (/^(api[-_]?key|x-api-key|access_token|token|authorization|cookie)$/i.test(k)) {
      throw new DataAccessError("INVALID_PARAM", "实时参数不能包含访问凭据", 400);
    }
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v) || typeof v === "object") throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是标量`, 400);
    if (k === "limit" || k === "count") {
      if (typeof v !== "number" && typeof v !== "string") throw new DataAccessError("INVALID_PARAM", `参数 ${k} 必须是整数`, 400);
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

const PROFILE_FIELDS = ["code", "founded_date", "listed_date"];
const PROFILE_TTL = 30 * 86400000;

function projectProfile(response, fields) {
  const rows = response.data.rows.map(row =>
    Object.fromEntries(fields.map(field => [field, row[field] ?? null])));
  return { ...response, data: { fields, rows, count: rows.length, units: {} } };
}

class RealtimeGateway {
  constructor(opts) {
    const options = opts || {};
    this.root = path.resolve(options.root || path.join(__dirname, ".."));
    this.includeExternal = options.includeExternal !== false;
    this.now = options.now || (() => Date.now());
    this.realtimePolicy = options.realtimePolicy ? normalizePolicy(options.realtimePolicy) : loadRealtimePolicy(this.root);
    this.policy = options.policy || null;
    const profile = options.sourceIds ?? process.env.ACADEMIC_REALTIME_SOURCES;
    this.sourceIds = profile === undefined ? null : String(profile).split(",").map(id => id.trim());
    if (this.sourceIds && (this.sourceIds.includes("") || new Set(this.sourceIds).size !== this.sourceIds.length)) {
      throw new Error("ACADEMIC_REALTIME_SOURCES 不能含空项或重复项");
    }
    this.router = options.router || null;
    this._routerError = null;
    this._loadError = null;
    this.cache = new Map();
    this.inflight = new Map();
    this.observations = new Map();
    this.routes = new Map();
    this.active = 0;
    this.waiters = [];
    this.maxConcurrency = intOr(options.maxConcurrency, this.realtimePolicy.upstream.max_concurrency, 1);
    this.queueLimit = intOr(options.queueLimit, this.realtimePolicy.upstream.queue_limit, 0);
    this.queueTimeoutMs = intOr(options.queueTimeoutMs, this.realtimePolicy.upstream.queue_timeout_ms, 1);
    this.maxCacheEntries = this.realtimePolicy.cache.max_entries;
    // 字节预算：按序列化后的响应大小近似计量（只影响进程内缓存，不改变返回内容）；
    // max_bytes=0 时退化为仅按条数限制。
    this.maxCacheBytes = intOr(options.maxCacheBytes, this.realtimePolicy.cache.max_bytes, 0);
    this.cacheBytes = 0;
    // 可选：跨 worker（多进程）共享的实时快照缓存目录；为空则仅使用进程内缓存。
    this.sharedCacheDir = options.sharedCacheDir ? path.resolve(String(options.sharedCacheDir)) : "";
    // 共享快照按有效路由和时效策略隔离。生产网关在读取磁盘前先检查许可。
    this.namespace = "";
    if (this.sourceIds || (this.sharedCacheDir && !this.router && this.includeExternal)) {
      try { this._ensureRouter(); } catch (err) {
        if (this.sourceIds && this.includeExternal) throw err;
        this.sharedCacheDir = "";
      }
    }
    if (!this.includeExternal) this.sharedCacheDir = "";
    if (this.sharedCacheDir) {
      const routes = this.realtimeCapabilities().map(id => this._sourcesFor(id, this.router));
      this.namespace = crypto.createHash("sha256").update(JSON.stringify([routes, this.realtimePolicy])).digest("hex");
    }
    this.sharedWaitMs = intOr(options.sharedWaitMs, this.realtimePolicy.cache.shared_wait_ms, 1);
    this.sharedLockStaleMs = intOr(options.sharedLockStaleMs, 30000, 1000);
    // 共享磁盘缓存的治理：TTL-GC（staleUntil + grace 之后删除）、命名空间孤儿清理、目录容量上限（LRU 按 storedAt）。
    // gc_interval_ms=0 关闭后台定时器（仍可显式调用 sweepSharedCache()）；actual 扫描在首次延迟与每个周期执行。
    this.gcIntervalMs = intOr(options.gcIntervalMs, this.realtimePolicy.cache.gc_interval_ms, 0);
    this.maxDiskBytes = intOr(options.maxDiskBytes, this.realtimePolicy.cache.max_disk_bytes, 0);
    this.gcGraceMs = intOr(options.gcGraceMs, this.realtimePolicy.cache.gc_grace_ms, 0);
    this.lastGc = null;
    this._gcTimers = [];
    this.stats = {
      requests: 0, hits: 0, misses: 0, coalesced: 0, stale_hits: 0, swr_served: 0,
      upstream_ok: 0, upstream_fail: 0, rejected_busy: 0,
      shared_hits: 0, shared_waits: 0, shared_writes: 0, shared_wait_timeouts: 0,
      gc_runs: 0, gc_removed_bytes: 0, gc_removed_files: 0,
      cache_evictions: 0,
    };
    if (this.sharedCacheDir && this.gcIntervalMs > 0) {
      const initialDelay = intOr(options.gcInitialDelayMs, Math.min(this.gcIntervalMs, 2000), 0);
      const run = () => {
        try { this.sweepSharedCache(); } catch (err) { /* 缓存治理只是维护动作，失败不影响取数 */ }
      };
      const first = setTimeout(run, initialDelay);
      if (typeof first.unref === "function") first.unref();
      this._gcTimers.push(first);
      const timer = setInterval(run, this.gcIntervalMs);
      if (typeof timer.unref === "function") timer.unref();
      this._gcTimers.push(timer);
    }
  }

  realtimeCapabilities() {
    return Object.keys(this.realtimePolicy.capabilities);
  }

  _ensureRouter() {
    if (this.router) return this.router;
    if (this._routerError) throw this._routerError;
    try {
      const loaded = loadConfiguredProviders({ root: this.root, includeExternal: this.includeExternal });
      let providers = loaded.providers.filter((p) => p.authorization === "open-licensed");
      if (this.sourceIds) {
        const byId = new Map(providers.map(p => [p.name, p]));
        providers = this.sourceIds.map(id => {
          if (!byId.has(id)) throw new Error(`实时来源未启用或不符合开放许可要求：${id}`);
          return byId.get(id);
        });
      }
      if (providers.length === 0) {
        throw new Error("没有可用的开放许可数据源（实时查询不使用 synthetic 样例）" +
          (loaded.issues && loaded.issues.length ? `：${loaded.issues.map((i) => `${i.source}:${i.message}`).join("；")}` : ""));
      }
      this.router = new SourceRouter({ providers, policy: this.policy || loadSourcePolicy(this.root) });
      return this.router;
    } catch (err) {
      this._routerError = err;
      throw err;
    }
  }

  _sourcesFor(capability, router) {
    if (this.routes.has(capability)) return this.routes.get(capability);
    const order = router?.policy?.order?.[capability];
    const spec = this.realtimePolicy.capabilities[capability];
    const candidates = order?.length ? order : spec?.sources;
    if (!router?.services?.length) return candidates?.slice();
    const available = router.services.map(s => s.provider)
      .filter(p => p.authorization === "open-licensed" && p.capabilities().includes(capability))
      .map(p => p.name);
    const allowed = candidates?.length ? candidates.filter(id => available.includes(id)) : available;
    const route = this.sourceIds ? this.sourceIds.filter(id => allowed.includes(id)) : allowed;
    this.routes.set(capability, route);
    return route;
  }

  // 仅展示本进程的被动观测，不触发取数或探测。
  coverage() {
    let router;
    try { router = this._ensureRouter(); } catch { return {}; }
    return Object.fromEntries(this.realtimeCapabilities().map(id => {
      const sources = this._sourcesFor(id, router) || [];
      return [id, sources.map(source => ({
        source, ...router.healthOf?.(source),
        last_attempt: this.observations.get(`${id}|${source}`) || null,
      }))];
    }));
  }

  _acquire() {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
      return Promise.resolve();
    }
    if (this.waiters.length >= this.queueLimit) {
      this.stats.rejected_busy += 1;
      return Promise.reject(new DataAccessError("REALTIME_BUSY", "实时上游并发已满（排队队列已满），请稍后重试", 503, { retry_after_ms: 1000, max_concurrency: this.maxConcurrency, queue_limit: this.queueLimit }));
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        this.stats.rejected_busy += 1;
        reject(new DataAccessError("REALTIME_BUSY", "实时上游并发已满，排队超时，请稍后重试", 503, { retry_after_ms: 1000, queue_timeout_ms: this.queueTimeoutMs }));
      }, this.queueTimeoutMs);
      if (typeof waiter.timer.unref === "function") waiter.timer.unref();
      this.waiters.push(waiter);
    });
  }

  _release() {
    const next = this.waiters.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve();
    } else {
      this.active = Math.max(0, this.active - 1);
    }
  }

  _putCache(key, entry) {
    const prev = this.cache.get(key);
    if (prev === entry) {
      // 命中时移到队尾（LRU），字节数不变。
      this.cache.delete(key);
      this.cache.set(key, entry);
      return;
    }
    if (prev) {
      this.cache.delete(key);
      this.cacheBytes -= Number.isFinite(prev.bytes) ? prev.bytes : 0;
    }
    if (!Number.isFinite(entry.bytes)) {
      try { entry.bytes = Buffer.byteLength(JSON.stringify(entry.response || {}), "utf8"); }
      catch (err) { entry.bytes = 0; }
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    this.cacheBytes += entry.bytes;
    while (this.cache.size > this.maxCacheEntries || (this.maxCacheBytes > 0 && this.cacheBytes > this.maxCacheBytes)) {
      if (this.cache.size === 0) break;
      const oldest = this.cache.keys().next().value;
      const old = this.cache.get(oldest);
      this.cache.delete(oldest);
      this.cacheBytes -= Number.isFinite(old.bytes) ? old.bytes : 0;
      this.stats.cache_evictions += 1;
    }
    if (this.cacheBytes < 0) this.cacheBytes = 0;
  }

  /**
   * 立即清理共享磁盘缓存：删除超过 staleUntil+gc_grace_ms 的文件、当前命名空间之外的孤儿文件、
   * 过期锁目录与陈旧临时文件；若总量超过 max_disk_bytes，则按 storedAt 从旧到新淘汰。
   * 返回清理统计；结果同时记录在 statsSnapshot().last_gc。
   */
  sweepSharedCache(options) {
    if (!this.sharedCacheDir) return null;
    const o = options || {};
    const result = sweepRealtimeCache(this.sharedCacheDir, {
      now: o.now !== undefined ? o.now : this.now(),
      graceMs: o.graceMs !== undefined ? o.graceMs : this.gcGraceMs,
      maxBytes: o.maxBytes !== undefined ? o.maxBytes : this.maxDiskBytes,
      activeNamespace: o.activeNamespace !== undefined ? o.activeNamespace : this.namespace,
      lockStaleMs: Math.max(this.sharedLockStaleMs * 4, 5 * 60 * 1000),
      tmpMaxAgeMs: 60 * 60 * 1000,
      dryRun: o.dryRun === true,
    });
    this.lastGc = result;
    this.stats.gc_runs += 1;
    this.stats.gc_removed_bytes += result.removed_bytes;
    this.stats.gc_removed_files += result.removed_files;
    return result;
  }

  /** 停止后台 GC 定时器（测试/优雅关闭用）。 */
  close() {
    for (const timer of this._gcTimers || []) {
      try { clearTimeout(timer); clearInterval(timer); } catch (err) { /* ignore */ }
    }
    this._gcTimers = [];
  }

  _freshResponse(entry, now) {
    return {
      ...entry.response,
      meta: {
        ...entry.response.meta,
        cached: true, cache: "hit",
        age_ms: Math.max(0, now - entry.storedAt),
        expires_in_ms: Math.max(0, entry.expiresAt - now),
        disclaimer: REALTIME_DISCLAIMER,
      },
    };
  }

  /** 共享磁盘缓存的键文件路径（按缓存键 SHA-256 命名，内容为 {key,storedAt,expiresAt,staleUntil,response}）。 */
  _sharedPath(key) {
    return path.join(this.sharedCacheDir, crypto.createHash("sha256").update(this.namespace + key).digest("hex") + ".json");
  }

  /** 读取共享缓存条目（读失败/文件损坏返回 null；只是加速层，不影响主流程）。 */
  _sharedRead(key) {
    if (!this.sharedCacheDir) return null;
    try {
      const o = JSON.parse(fs.readFileSync(this._sharedPath(key), "utf8"));
      if (!o || o.key !== key || !o.response || typeof o.storedAt !== "number" || typeof o.expiresAt !== "number") return null;
      return {
        response: o.response, storedAt: o.storedAt, expiresAt: o.expiresAt,
        staleUntil: typeof o.staleUntil === "number" ? o.staleUntil : o.storedAt,
      };
    } catch (err) {
      return null;
    }
  }

  /** 原子写入共享缓存（写临时文件后 rename）；仅在持有该 key 的刷新锁时调用。 */
  _sharedWrite(key, entry) {
    if (!this.sharedCacheDir) return;
    try {
      fs.mkdirSync(this.sharedCacheDir, { recursive: true });
      const target = this._sharedPath(key);
      const tmp = `${target}.${process.pid}.${crypto.randomBytes(3).toString("hex")}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ key, storedAt: entry.storedAt, expiresAt: entry.expiresAt, staleUntil: entry.staleUntil, response: entry.response }), "utf8");
      fs.renameSync(tmp, target);
      this.stats.shared_writes += 1;
    } catch (err) {
      /* 共享缓存只是加速层：写失败不影响本次取数 */
    }
  }

  /** 尝试获取某个 key 的跨进程刷新锁（目录锁，mkdir 原子）；拿不到说明别的 worker 正在刷新。 */
  _sharedTryLock(key) {
    if (!this.sharedCacheDir) return true;
    const lockPath = this._sharedPath(key) + ".lock";
    try {
      fs.mkdirSync(this.sharedCacheDir, { recursive: true });
      fs.mkdirSync(lockPath);
      return true;
    } catch (err) {
      if (!err || err.code !== "EEXIST") return true; // 目录不可用等异常：退化为无锁，不影响取数
      try {
        const st = fs.statSync(lockPath);
        if (Date.now() - st.mtimeMs > this.sharedLockStaleMs) {
          try { fs.rmdirSync(lockPath); } catch (e) { /* 由其他进程清理 */ }
          try { fs.mkdirSync(lockPath); return true; } catch (e2) { return false; }
        }
      } catch (e) { /* 锁刚消失：让本次作为 follower 进入等待/重试路径 */ }
      return false;
    }
  }

  _sharedUnlock(key) {
    if (!this.sharedCacheDir) return;
    try { fs.rmdirSync(this._sharedPath(key) + ".lock"); } catch (err) { /* ignore */ }
  }

  /** follower 等待 leader 写出新的共享快照（最多 sharedWaitMs）；返回条目或 null。 */
  async _waitForShared(key, startedAt) {
    const deadline = Date.now() + this.sharedWaitMs;
    const lockPath = this._sharedPath(key) + ".lock";
    for (;;) {
      await new Promise((resolve) => {
        const t = setTimeout(resolve, 120);
        if (typeof t.unref === "function") t.unref();
      });
      const s = this._sharedRead(key);
      if (s && (s.storedAt >= startedAt || this.now() < s.expiresAt)) return s;
      let lockExists = false;
      try { lockExists = fs.existsSync(lockPath); } catch (err) { lockExists = false; }
      if (!lockExists) return null;
      if (Date.now() >= deadline) { this.stats.shared_wait_timeouts += 1; return null; }
    }
  }

  /** 共享缓存中的新鲜命中：写入本进程内存缓存并返回（meta.shared=true）。 */
  _sharedFreshHit(key) {
    if (!this.sharedCacheDir) return null;
    const now = this.now();
    const s = this._sharedRead(key);
    if (!s || now >= s.expiresAt) return null;
    this._putCache(key, s);
    this.stats.shared_hits += 1;
    this.stats.hits += 1;
    const hit = this._freshResponse(s, now);
    hit.meta = { ...hit.meta, shared: true };
    return hit;
  }

  _staleFallback(key, err, now) {
    let entry = this.cache.get(key);
    if (this.sharedCacheDir) {
      const s = this._sharedRead(key);
      if (s && (!entry || s.storedAt > entry.storedAt)) {
        entry = s;
        if (now <= s.staleUntil) this._putCache(key, s);
      }
    }
    if (entry && now <= entry.staleUntil) {
      this.stats.stale_hits += 1;
      return {
        ...entry.response,
        ok: true,
        meta: {
          ...entry.response.meta,
          cached: true, cache: "stale", stale: true,
          disclaimer: REALTIME_DISCLAIMER,
          age_ms: Math.max(0, now - entry.storedAt),
          stale_expires_in_ms: Math.max(0, entry.staleUntil - now),
          upstream_error: err instanceof DataAccessError
            ? { code: err.code, message: err.message, details: err.details || undefined }
            : { code: "REALTIME_UPSTREAM_FAILED", message: err && err.message ? err.message : String(err) },
        },
      };
    }
    throw err;
  }

  async _load(capability, params, key) {
    this.stats.misses += 1;
    let router;
    try {
      router = this._ensureRouter();
    } catch (err) {
      const de = new DataAccessError("REALTIME_SOURCE_UNAVAILABLE", `实时数据源不可用：${err && err.message ? err.message : String(err)}`, 503, {});
      return this._staleFallback(key, de, this.now());
    }
    let sharedLockHeld = false;
    if (this.sharedCacheDir) {
      const startedAt = Date.now();
      const leader = this._sharedTryLock(key);
      if (!leader) {
        // 另一个 worker 正在刷新同一 key：等待它写出共享快照，而不是各自再打上游。
        this.stats.shared_waits += 1;
        const waited = await this._waitForShared(key, startedAt);
        if (waited) {
          this._putCache(key, waited);
          this.stats.shared_hits += 1;
          const hit = this._freshResponse(waited, this.now());
          hit.meta = { ...hit.meta, shared: true, shared_waited: true };
          return hit;
        }
        return this._staleFallback(key, new DataAccessError("REALTIME_UPSTREAM_FAILED", "实时上游取数失败：其他 worker 的刷新未产生新快照", 502, {}), this.now());
      }
      sharedLockHeld = true;
      const again = this._sharedFreshHit(key);
      if (again) {
        this._sharedUnlock(key);
        sharedLockHeld = false;
        return again;
      }
    }
    let acquired = false;
    try {
      try {
        await this._acquire();
        acquired = true;
      } catch (err) {
        return this._staleFallback(key, err, this.now());
      }
      try {
        let sources = this._sourcesFor(capability, router);
        // 只在部署白名单与能力路由的交集内调整日线或公司资料优先级，保留冷却和故障降权。
        if (["kline", "companyProfile"].includes(capability) && params.prefer && sources?.includes(params.prefer)) {
          sources = [params.prefer, ...sources.filter(id => id !== params.prefer)];
        }
        let res;
        try {
          if (sources && sources.length === 0) {
            throw new Error("部署中没有匹配的开放许可来源");
          }
          res = await router.fetchWithFailover(capability, params, sources ? { sources, applyHealth: true } : {});
        } catch (err) {
          this.stats.upstream_fail += 1;
          throw new DataAccessError("REALTIME_UPSTREAM_FAILED", `实时取数失败：${err && err.message ? err.message : String(err)}`, 502, {});
        }
        // 仅记录每个能力、来源的最后一次尝试，不保存用户参数和上游报错文本。
        for (const attempt of res?.meta?.attempts || []) {
          if (!sources?.includes(attempt.source)) continue;
          this.observations.set(`${capability}|${attempt.source}`, {
            at: new Date(this.now()).toISOString(), ok: attempt.ok,
            duration_ms: attempt.duration_ms, rows: attempt.rows ?? null,
            error_code: attempt.error_code || null,
          });
        }
        if (res && res.ok) {
          this.stats.upstream_ok += 1;
          const now = this.now();
          const spec = this.realtimePolicy.capabilities[capability];
          const ttl = spec.ttl_ms;
          const stale = spec.stale_ms;
          const authorization = (res.meta && res.meta.authorization) || null;
          const envelope = {
            ok: true,
            api_version: "v1",
            mode: "realtime",
            capability,
            params,
            source: res.source,
            provider: { name: res.source, authorization },
            data: res.data,
            meta: {
              cached: false, cache: "miss", coalesced: false,
              data_status: (res.meta && res.meta.data_status) || "unknown",
              authorization,
              disclaimer: REALTIME_DISCLAIMER,
              fetched_at: new Date(now).toISOString(),
              stored_at: new Date(now).toISOString(),
              expires_at: new Date(now + ttl).toISOString(),
              ttl_ms: ttl,
              stale_ms: stale,
              health_reordered: Boolean(res.meta?.health_reordered),
              fallback_used: Boolean(res.meta && res.meta.fallback_used),
              attempts: (res.meta && Array.isArray(res.meta.attempts)) ? res.meta.attempts : [],
              upstream_cached: Boolean(res.meta && res.meta.cached),
            },
          };
          const entry = { response: envelope, storedAt: now, expiresAt: now + ttl, staleUntil: now + stale };
          this._putCache(key, entry);
          this._sharedWrite(key, entry);
          // 只延长完整主源固定字段的寿命，降级数据和空值仍遵循原快照 TTL。
          const persistentFields = this.realtimePolicy.capabilities[capability]?.persistent_fields ||
            (capability === "companyProfile" ? PROFILE_FIELDS : null);
          const persistentTtl = this.realtimePolicy.capabilities[capability]?.persistent_ttl_ms;
          if (persistentFields && authorization === "open-licensed" &&
              !envelope.meta.fallback_used && res.data?.rows?.length === 1 &&
              persistentFields.every(f => typeof res.data.rows[0]?.[f] === "string" && res.data.rows[0][f])) {
            const fixed = projectProfile(envelope, persistentFields);
            fixed.meta = { ...envelope.meta, fixed_fields: true, ttl_ms: PROFILE_TTL,
              stale_ms: PROFILE_TTL, expires_at: new Date(now + PROFILE_TTL).toISOString() };
            const fixedTtl = persistentTtl || PROFILE_TTL;
            fixed.meta = { ...fixed.meta, ttl_ms: fixedTtl, stale_ms: fixedTtl,
              expires_at: new Date(now + fixedTtl).toISOString() };
            const snapshot = { response: fixed, storedAt: now, expiresAt: now + fixedTtl, staleUntil: now + fixedTtl };
            const fixedKey = persistentCacheKey(capability, params);
            this._putCache(fixedKey, snapshot);
            this._sharedWrite(fixedKey, snapshot);
          }
          return envelope;
        }
        this.stats.upstream_fail += 1;
        const upstreamError = (res && res.error) || { code: "REALTIME_UPSTREAM_FAILED", message: "所有候选源均未返回数据" };
        const status = upstreamError.code === "NO_ROUTING_POLICY" ? 400 : 502;
        const de = new DataAccessError(
          upstreamError.code === "NO_ROUTING_POLICY" ? "REALTIME_NOT_SUPPORTED" : "REALTIME_UPSTREAM_FAILED",
          `实时取数失败：${upstreamError.message || upstreamError.code}`,
          status,
          { upstream_error: upstreamError, attempts: (res && res.meta && res.meta.attempts) || [] }
        );
        return this._staleFallback(key, de, this.now());
      } catch (err) {
        const de = err instanceof DataAccessError
          ? err
          : new DataAccessError("REALTIME_UPSTREAM_FAILED", `实时取数失败：${err && err.message ? err.message : String(err)}`, 502, {});
        return this._staleFallback(key, de, this.now());
      } finally {
        if (acquired) this._release();
      }
    } finally {
      if (sharedLockHeld) this._sharedUnlock(key);
    }
  }

  /** SWR：取一个已过期但仍在 staleUntil 窗口内的快照（进程内优先，其次共享磁盘）；没有返回 null。 */
  _staleEntry(key, now) {
    let e = this.cache.get(key);
    if (e && !(now <= e.staleUntil)) e = null;
    if (!e && this.sharedCacheDir) {
      const s = this._sharedRead(key);
      if (s && now <= s.staleUntil) { e = s; this._putCache(key, s); }
    }
    return e && now <= e.staleUntil ? e : null;
  }

  /** SWR：后台刷新（不阻塞当前请求）；同进程同一 key 只发一个刷新，跨 worker 由 `_load` 内的共享目录锁保证只有一个 leader。 */
  _startBackgroundRefresh(capability, params, key) {
    if (this.inflight.has(key)) return;
    let p;
    p = this._load(capability, params, key).finally(() => {
      if (this.inflight.get(key) === p) this.inflight.delete(key);
    });
    p.catch(() => {}); // 无前台等待者时也处理刷新失败
    this.inflight.set(key, p);
  }

  /**
   * 实时查询入口（只读、不写归档）。
   * @param {string} capability
   * @param {object} [rawParams]
   */
  async fetch(capability, rawParams, fields) {
    const capId = typeof capability === "string" ? capability.trim() : "";
    if (!capId || !CAPABILITY_IDS.includes(capId)) {
      throw new DataAccessError("CAPABILITY_NOT_FOUND", `未知 capability：${capId}`, 404, { allowed: CAPABILITY_IDS });
    }
    const spec = this.realtimePolicy.capabilities[capId];
    if (!spec) {
      throw new DataAccessError("REALTIME_NOT_SUPPORTED", `能力 ${capId} 未开放实时查询；历史数据请使用 /api/v1/archive/${capId}`,
        400, { realtime_capabilities: this.realtimeCapabilities() });
    }
    if (this.router && this._sourcesFor(capId, this.router)?.length === 0) {
      throw new DataAccessError("REALTIME_SOURCE_UNAVAILABLE", "本部署没有支持该能力的来源", 503);
    }
    const reqParams = normalizeRealtimeParams(rawParams);
    const params = Object.assign({}, DEFAULT_PARAMS[capId] || {}, spec.params || {}, reqParams);
    const key = `${capId}|${canonicalParams(params)}`;
    if (fields !== undefined) {
      const allowedFields = this.realtimePolicy.capabilities[capId]?.persistent_fields ||
        (capId === "companyProfile" ? PROFILE_FIELDS : null);
      if (!allowedFields || !Array.isArray(fields) || !fields.length ||
          fields.length > allowedFields.length || new Set(fields).size !== fields.length ||
          !fields.every(f => allowedFields.includes(f))) {
        throw new DataAccessError("INVALID_PARAM", "fields 仅支持 companyProfile 的 code、founded_date、listed_date");
      }
      const fixedKey = persistentCacheKey(capId, params);
      const fixed = this.cache.get(fixedKey);
      const now = this.now();
      if (fixed && now < fixed.expiresAt) {
        this.stats.requests++;
        this.stats.hits++;
        this._putCache(fixedKey, fixed);
        return projectProfile(this._freshResponse(fixed, now), fields);
      }
      const shared = this._sharedFreshHit(fixedKey);
      if (shared) {
        this.stats.requests++;
        return projectProfile(shared, fields);
      }
      // 冷启动复用完整查询的在途合并、限流与失败降级。
      return projectProfile(await this.fetch(capId, reqParams), fields);
    }
    this.stats.requests += 1;
    const now = this.now();
    const entry = this.cache.get(key);
    if (entry && now < entry.expiresAt) {
      this.stats.hits += 1;
      this._putCache(key, entry); // 命中时移到队尾，按 LRU 淘汰
      return this._freshResponse(entry, now);
    }
    // 收盘快照需要等本次刷新，避免低频定时任务永远只读到上个周期的旧数据。
    const swr = spec.stale_while_revalidate && !(capId === "aShareSpot" && params.enrich === "dsh");
    const pending = this.inflight.get(key);
    // 热点请求在读共享磁盘前合并。SWR 仍立即返回可用旧值。
    if (pending && !(swr && entry && now <= entry.staleUntil)) {
      this.stats.coalesced += 1;
      const res = await pending;
      if (!res.meta.stale || this.now() <= this.cache.get(key)?.staleUntil) {
        return { ...res, meta: { ...res.meta, coalesced: true, disclaimer: REALTIME_DISCLAIMER,
          ...(res.meta.stale ? {} : { cached: false, cache: "coalesced" }) } };
      }
      throw new DataAccessError("REALTIME_UPSTREAM_FAILED", "共享的降级快照已过期", 502);
    }
    const sharedHit = pending ? null : this._sharedFreshHit(key);
    if (sharedHit) return sharedHit;
    /* stale-while-revalidate（按能力策略开启）：TTL 已过但仍在 stale 窗口内 → 立刻返回旧快照并后台刷新，
     * 调用方不再等待 12–14s 的全市场回源；冷缓存（无任何快照）仍按原逻辑阻塞取数。 */
    if (swr) {
      const staleEntry = this._staleEntry(key, now);
      if (staleEntry) {
        this.stats.stale_hits += 1;
        this.stats.swr_served += 1;
        this._startBackgroundRefresh(capId, params, key);
        return {
          ...staleEntry.response,
          ok: true,
          meta: {
            ...staleEntry.response.meta,
            cached: true, cache: "stale", stale: true,
            stale_while_revalidate: true, refreshing: true,
            disclaimer: REALTIME_DISCLAIMER,
            age_ms: Math.max(0, now - staleEntry.storedAt),
          },
        };
      }
    }
    let promise;
    promise = this._load(capId, params, key).finally(() => {
      if (this.inflight.get(key) === promise) this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }

  statsSnapshot() {
    return {
      ...this.stats,
      cache_entries: this.cache.size,
      cache_bytes: this.cacheBytes,
      max_cache_bytes: this.maxCacheBytes,
      cache_evictions: this.stats.cache_evictions,
      inflight: this.inflight.size,
      active_upstream: this.active,
      queued: this.waiters.length,
      max_concurrency: this.maxConcurrency,
      queue_limit: this.queueLimit,
      realtime_capabilities: this.realtimeCapabilities(),
      cache: {
        shared_cache_enabled: Boolean(this.sharedCacheDir),
        max_entries: this.maxCacheEntries,
        max_bytes: this.maxCacheBytes,
        max_disk_bytes: this.maxDiskBytes,
        gc_interval_ms: this.gcIntervalMs,
        gc_grace_ms: this.gcGraceMs,
      },
      last_gc: this.lastGc,
    };
  }
}

module.exports = {
  RealtimeGateway,
  loadRealtimePolicy,
  normalizePolicy,
  normalizeRealtimeParams,
  canonicalParams,
  REALTIME_DISCLAIMER,
};
