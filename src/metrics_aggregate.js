"use strict";

/**
 * 多 worker 指标聚合（纯函数，供 GET /api/v1/metrics?aggregate=1 与测试使用）。
 *
 * 约定：
 * - 计数类指标跨 worker 求和（HTTP 请求/状态码、限流的放行/拒绝、实时网关 hits/misses/coalesced/上游成败/GC、
 *   归档视图/查询缓存、读模型 hits/stale/errors、进程 RSS/heap 总量）。
 * - 共享磁盘缓存目录扫描（cache.realtime / cache.provider）是同一目录的重复观测 → 取各 worker 的最大值，
 *   不做求和（避免重复计数）。
 * - 每 worker 的进程内实时缓存（cache_entries / cache_bytes）之和反映全部 worker 的常驻内存占用。
 * - 同时给出每个 worker 的摘要（workers 数组）与派生命中率。
 */

function num(v) { return typeof v === "number" && Number.isFinite(v) ? v : (Number.isFinite(Number(v)) ? Number(v) : 0); }
function obj(v) { return v && typeof v === "object" ? v : {}; }

const SUM_FIELDS = {
  http: ["requests_total", "rate_limited", "quota_exceeded", "auth_failed", "gzip_responses"],
  realtime: ["requests", "hits", "misses", "coalesced", "stale_hits", "swr_served", "upstream_ok", "upstream_fail",
    "rejected_busy", "shared_hits", "shared_waits", "shared_writes", "shared_wait_timeouts",
    "gc_runs", "gc_removed_bytes", "gc_removed_files", "cache_evictions", "active_upstream", "queued", "inflight"],
  archive: ["view_builds", "view_reuses", "capability_loads", "capability_load_ms", "query_cache_hits", "query_cache_misses"],
  read_model: ["hits", "cache_hits", "misses", "stale", "errors"],
  rate_limit: ["allowed_total", "limited_total", "tracked_ips"],
};

const MAX_FIELDS = {
  "cache.realtime": ["files", "bytes", "fresh_files", "fresh_bytes", "stale_files", "stale_bytes", "expired_files", "expired_bytes", "corrupt_files", "lock_dirs", "tmp_files"],
  "cache.provider": ["files", "bytes", "fresh_files", "fresh_bytes", "expired_files", "expired_bytes", "corrupt_files", "tmp_files"],
};

function summarizeWorker(snap) {
  if (!snap || typeof snap !== "object") return null;
  const p = obj(snap.process); const h = obj(snap.http); const sc = obj(h.status_counts);
  const rt = obj(snap.realtime); const ar = obj(snap.archive); const rm = obj(snap.read_model);
  const cr = obj(obj(snap.cache).realtime); const cp = obj(obj(snap.cache).provider);
  return {
    pid: p.pid === undefined ? null : p.pid,
    worker_id: p.worker_id === undefined ? null : p.worker_id,
    uptime_s: p.uptime_s === undefined ? null : p.uptime_s,
    rss_bytes: num(p.rss_bytes), heap_used_bytes: num(p.heap_used_bytes),
    http_requests_total: num(h.requests_total),
    status_429: num(sc["429"]), status_503: num(sc["503"]), status_502: num(sc["502"]),
    rate_limited: num(h.rate_limited), quota_exceeded: num(h.quota_exceeded), auth_failed: num(h.auth_failed),
    realtime_requests: num(rt.requests), realtime_hits: num(rt.hits), realtime_misses: num(rt.misses),
    realtime_coalesced: num(rt.coalesced), realtime_stale_hits: num(rt.stale_hits), realtime_rejected_busy: num(rt.rejected_busy),
    realtime_cache_entries: num(rt.cache_entries), realtime_cache_bytes: num(rt.cache_bytes),
    realtime_active_upstream: num(rt.active_upstream), realtime_queued: num(rt.queued),
    archive_query_cache_hits: num(ar.query_cache_hits), archive_query_cache_misses: num(ar.query_cache_misses),
    read_model_hits: num(rm.hits), read_model_stale: num(rm.stale), read_model_errors: num(rm.errors),
    cache_realtime_files: num(cr.files), cache_realtime_bytes: num(cr.bytes),
    cache_provider_files: num(cp.files), cache_provider_bytes: num(cp.bytes),
  };
}

function aggregateMetricsSnapshots(snapshots) {
  const list = Array.isArray(snapshots) ? snapshots.filter((s) => s && typeof s === "object") : [];
  const out = {
    workers: list.length,
    collected_at: new Date().toISOString(),
    http: { status_counts: {} },
    rate_limit: {},
    realtime: { cache_entries_sum: 0, cache_bytes_sum: 0 },
    archive: {},
    read_model: {},
    process: { rss_bytes_sum: 0, heap_used_bytes_sum: 0, max_rss_bytes: 0, max_heap_used_bytes: 0 },
    cache: { realtime: {}, provider: {} },
    notes: {
      counters: "计数类指标为各 worker 求和",
      shared_cache_dirs: "cache.realtime / cache.provider 为同一共享目录的扫描结果，取各 worker 最大值（非求和）",
      realtime_memory_cache: "realtime.cache_entries_sum / cache_bytes_sum 为各 worker 进程内缓存之和",
    },
  };
  for (const snap of list) {
    for (const [group, fields] of Object.entries(SUM_FIELDS)) {
      for (const f of fields) out[group][f] = num(out[group][f]) + num(obj(snap[group])[f]);
    }
    const sc = obj(obj(snap.http).status_counts);
    for (const [code, cnt] of Object.entries(sc)) out.http.status_counts[code] = num(out.http.status_counts[code]) + num(cnt);
    const rt = obj(snap.realtime);
    out.realtime.cache_entries_sum += num(rt.cache_entries);
    out.realtime.cache_bytes_sum += num(rt.cache_bytes);
    const p = obj(snap.process);
    out.process.rss_bytes_sum += num(p.rss_bytes);
    out.process.heap_used_bytes_sum += num(p.heap_used_bytes);
    out.process.max_rss_bytes = Math.max(out.process.max_rss_bytes, num(p.rss_bytes));
    out.process.max_heap_used_bytes = Math.max(out.process.max_heap_used_bytes, num(p.heap_used_bytes));
    const cache = obj(snap.cache);
    for (const [key, fields] of Object.entries(MAX_FIELDS)) {
      const sub = key.split(".")[1];
      for (const f of fields) {
        out.cache[sub][f] = Math.max(num(out.cache[sub][f]), num(obj(cache[sub])[f]));
      }
    }
  }
  for (const [key, fields] of Object.entries(MAX_FIELDS)) {
    const sub = key.split(".")[1];
    for (const f of fields) if (out.cache[sub][f] === undefined) out.cache[sub][f] = 0;
  }
  const r = out.realtime, a = out.archive, rm = out.read_model;
  const realtimeRequests = Math.max(1, r.requests);
  out.hit_rates = {
    realtime_cache_hit_rate: r.requests ? +(r.hits / realtimeRequests).toFixed(4) : null,
    realtime_upstream_success_rate: (r.upstream_ok + r.upstream_fail) ? +(r.upstream_ok / (r.upstream_ok + r.upstream_fail)).toFixed(4) : null,
    archive_query_cache_hit_rate: (a.query_cache_hits + a.query_cache_misses) ? +(a.query_cache_hits / (a.query_cache_hits + a.query_cache_misses)).toFixed(4) : null,
    read_model_hit_rate: (rm.hits + rm.misses) ? +(rm.hits / (rm.hits + rm.misses)).toFixed(4) : null,
  };
  return out;
}

module.exports = { aggregateMetricsSnapshots, summarizeWorker };
