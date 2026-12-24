"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { aggregateMetricsSnapshots, summarizeWorker } = require("../src/metrics_aggregate.js");
const { createDataApiServer } = require("../api/server.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

function fakeSnapshot(overrides) {
  return Object.assign({
    process: { pid: 100, worker_id: 1, uptime_s: 10, rss_bytes: 1000, heap_used_bytes: 400 },
    http: { requests_total: 10, status_counts: { "200": 8, "429": 1, "503": 1 }, rate_limited: 1, quota_exceeded: 0, auth_failed: 0, gzip_responses: 2 },
    rate_limit: { allowed_total: 9, limited_total: 1, tracked_ips: 2 },
    realtime: { requests: 8, hits: 4, misses: 3, coalesced: 1, stale_hits: 1, swr_served: 1, upstream_ok: 3, upstream_fail: 1, rejected_busy: 1,
      shared_hits: 1, shared_waits: 0, shared_writes: 1, shared_wait_timeouts: 0, gc_runs: 1, gc_removed_bytes: 100, gc_removed_files: 2,
      cache_evictions: 3, cache_entries: 5, cache_bytes: 500, active_upstream: 1, queued: 0, inflight: 1 },
    archive: { view_builds: 1, view_reuses: 2, capability_loads: 2, capability_load_ms: 3, query_cache_hits: 4, query_cache_misses: 2 },
    read_model: { hits: 4, cache_hits: 2, misses: 0, stale: 0, errors: 0, last_query_ms: 1 },
    cache: {
      realtime: { files: 10, bytes: 1000, fresh_files: 5, stale_files: 3, expired_files: 2, lock_dirs: 1, tmp_files: 0 },
      provider: { files: 4, bytes: 400, expired_files: 1 },
    },
  }, overrides || {});
}

test("aggregateMetricsSnapshots: sums counters, maxes shared-dir scans, sums per-worker memory cache, derives hit rates", () => {
  const a = fakeSnapshot();
  const b = fakeSnapshot({
    process: { pid: 200, worker_id: 2, uptime_s: 20, rss_bytes: 2000, heap_used_bytes: 800 },
    http: { requests_total: 6, status_counts: { "200": 5, "503": 1 }, rate_limited: 0, quota_exceeded: 1, auth_failed: 1, gzip_responses: 1 },
    rate_limit: { allowed_total: 5, limited_total: 0, tracked_ips: 3 },
    realtime: Object.assign({}, fakeSnapshot().realtime, { requests: 4, hits: 1, misses: 2, coalesced: 1, upstream_ok: 2, upstream_fail: 0, cache_entries: 3, cache_bytes: 300 }),
    archive: { view_builds: 2, view_reuses: 0, capability_loads: 1, capability_load_ms: 5, query_cache_hits: 0, query_cache_misses: 1 },
    read_model: { hits: 1, cache_hits: 0, misses: 1, stale: 1, errors: 0, last_query_ms: 2 },
    cache: {
      realtime: { files: 12, bytes: 1200, fresh_files: 4, stale_files: 4, expired_files: 3, lock_dirs: 2, tmp_files: 1 }, // same shared dir: larger scan
      provider: { files: 3, bytes: 300, expired_files: 0 },
    },
  });
  const agg = aggregateMetricsSnapshots([a, b]);
  assert.equal(agg.workers, 2);
  assert.equal(agg.http.requests_total, 16);
  assert.equal(agg.http.status_counts["200"], 13);
  assert.equal(agg.http.status_counts["429"], 1);
  assert.equal(agg.http.status_counts["503"], 2);
  assert.equal(agg.http.rate_limited, 1);
  assert.equal(agg.http.quota_exceeded, 1);
  assert.equal(agg.http.auth_failed, 1);
  assert.equal(agg.http.gzip_responses, 3);
  assert.equal(agg.rate_limit.allowed_total, 14);
  assert.equal(agg.rate_limit.limited_total, 1);
  assert.equal(agg.rate_limit.tracked_ips, 5);
  assert.equal(agg.realtime.requests, 12);
  assert.equal(agg.realtime.hits, 5);
  assert.equal(agg.realtime.misses, 5);
  assert.equal(agg.realtime.rejected_busy, 2);
  assert.equal(agg.realtime.cache_entries_sum, 8, "per-worker in-memory cache summed");
  assert.equal(agg.realtime.cache_bytes_sum, 800);
  assert.equal(agg.archive.query_cache_hits, 4);
  assert.equal(agg.archive.query_cache_misses, 3);
  assert.equal(agg.read_model.hits, 5);
  assert.equal(agg.read_model.stale, 1);
  assert.equal(agg.process.rss_bytes_sum, 3000);
  assert.equal(agg.process.max_rss_bytes, 2000);
  // shared directory scans: max, not sum
  assert.equal(agg.cache.realtime.files, 12);
  assert.equal(agg.cache.realtime.bytes, 1200);
  assert.equal(agg.cache.realtime.expired_files, 3);
  assert.equal(agg.cache.provider.files, 4);
  assert.equal(agg.cache.provider.bytes, 400);
  // derived rates
  assert.equal(agg.hit_rates.realtime_cache_hit_rate, +(5 / 12).toFixed(4));
  assert.equal(agg.hit_rates.realtime_upstream_success_rate, +(5 / 6).toFixed(4));
  assert.equal(agg.hit_rates.archive_query_cache_hit_rate, +(4 / 7).toFixed(4));
  assert.equal(agg.hit_rates.read_model_hit_rate, +(5 / 6).toFixed(4));

  const s = summarizeWorker(b);
  assert.equal(s.pid, 200);
  assert.equal(s.worker_id, 2);
  assert.equal(s.http_requests_total, 6);
  assert.equal(s.status_429, 0);
  assert.equal(s.realtime_cache_entries, 3);
  assert.equal(s.realtime_cache_bytes, 300);
  assert.equal(s.cache_realtime_files, 12);
  assert.equal(summarizeWorker(null), null);
  assert.equal(aggregateMetricsSnapshots([]).workers, 0);
});

function rawGet(port, reqPath) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: reqPath }, (res) => {
      const chunks = []; res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    }).on("error", reject);
  });
}

test("GET /api/v1/metrics?aggregate=1 returns aggregate + workers (local + collected); local=1 returns local only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-metrics-agg-"));
  const dataDir = path.join(dir, "data");
  await runAggregate({ dataDir, capability: "quote", readModel: false });
  const remote = fakeSnapshot({ process: { pid: 777, worker_id: 2, uptime_s: 5, rss_bytes: 5000, heap_used_bytes: 2000 } });
  const server = createDataApiServer({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(dir, "keys.json"), quotaFile: path.join(dir, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 2,
    realtimeGateway: { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({ requests: 0, hits: 0, misses: 0 }), coverage: () => ({}) },
    sharedCacheDir: "", providerCacheDir: path.join(dir, "provider-cache"),
    collectWorkerMetrics: async () => [remote],
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    await rawGet(port, "/api/v1/archive/quote?latest=true&limit=5");
    const aggRes = await rawGet(port, "/api/v1/metrics?aggregate=1");
    assert.equal(aggRes.status, 200);
    const j = JSON.parse(aggRes.body);
    assert.equal(j.ok, true);
    assert.ok(j.aggregate);
    assert.equal(j.aggregate.workers, 2);
    assert.equal(j.workers.length, 2);
    assert.equal(j.collection.expected_workers, 2);
    assert.equal(j.collection.collected_workers, 2);
    assert.equal(j.collection.complete, true);
    // local worker's archive counters (>=1 request) are included in the aggregate, plus remote's fixed numbers
    assert.ok(j.aggregate.http.requests_total >= 3); // archive request + previous metrics? remote 16? remote has 10
    assert.ok(j.aggregate.http.requests_total >= 10 + 1);
    assert.equal(j.aggregate.archive.query_cache_misses >= 1, true);
    assert.equal(j.aggregate.realtime.requests, 8);
    assert.ok(j.workers.some((w) => w.pid === 777 && w.worker_id === 2));
    assert.ok(j.workers.some((w) => w.pid === process.pid));

    const localRes = await rawGet(port, "/api/v1/metrics?local=1");
    const lj = JSON.parse(localRes.body);
    assert.equal(lj.aggregate, undefined);
    assert.equal(lj.workers, undefined);
    assert.ok(lj.http.requests_total >= 1);

    // without aggregate flag in a non-cluster single-process server -> local payload only
    const plain = JSON.parse((await rawGet(port, "/api/v1/metrics")).body);
    assert.equal(plain.aggregate, undefined);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
