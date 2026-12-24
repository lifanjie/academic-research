"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const {
  scanRealtimeCache, scanProviderCache, sweepRealtimeCache, sweepProviderCache,
  maybeSweepProviderCache, resetProviderGcState,
} = require("../src/cache_gc.js");
const { RealtimeGateway, normalizePolicy } = require("../src/realtime_gateway.js");

function tmpDir(prefix) { return fs.mkdtempSync(path.join(os.tmpdir(), prefix)); }

function realtimeFileName(namespace, key) {
  return crypto.createHash("sha256").update((namespace || "") + key).digest("hex") + ".json";
}

function writeRealtime(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj), "utf8");
  return fs.statSync(file).size;
}

function writeProvider(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2), "utf8");
  return fs.statSync(file).size;
}

test("cache_gc: realtime TTL sweep removes expired/orphan/corrupt + stale locks/tmp and keeps fresh entries", () => {
  const dir = tmpDir("ar-gc-rt-");
  try {
    const ns = "ns-current";
    const now = 10_000_000;
    const freshKey = "kline|fresh";
    const expiredKey = "kline|expired";
    const orphanKey = "kline|orphan";
    writeRealtime(path.join(dir, realtimeFileName(ns, freshKey)), { key: freshKey, storedAt: now - 1000, expiresAt: now + 5000, staleUntil: now + 50_000, response: { ok: true } });
    writeRealtime(path.join(dir, realtimeFileName(ns, expiredKey)), { key: expiredKey, storedAt: now - 1_500_000, expiresAt: now - 1_200_000, staleUntil: now - 1_000_000, response: { ok: true } });
    // same key name but written by an old namespace -> unreachable orphan for current namespace
    writeRealtime(path.join(dir, realtimeFileName("ns-old", orphanKey)), { key: orphanKey, storedAt: now - 10, expiresAt: now + 5000, staleUntil: now + 50_000, response: { ok: true } });
    fs.writeFileSync(path.join(dir, "corrupt.json"), "{not json", "utf8");
    const oldLock = path.join(dir, realtimeFileName(ns, "lock-old") + ".lock");
    const newLock = path.join(dir, realtimeFileName(ns, "lock-new") + ".lock");
    fs.mkdirSync(oldLock); fs.mkdirSync(newLock);
    const past = new Date(now - 20 * 60 * 1000); fs.utimesSync(oldLock, past, past);
    const recent = new Date(now - 1000); fs.utimesSync(newLock, recent, recent);
    const oldTmp = path.join(dir, "stale.tmp"); fs.writeFileSync(oldTmp, "x");
    fs.utimesSync(oldTmp, past, past);

    const before = scanRealtimeCache(dir, { now });
    assert.equal(before.exists, true);
    assert.equal(before.files, 4);
    assert.equal(before.fresh_files, 2); // fresh + orphan (still fresh by TTL before sweep)
    assert.equal(before.expired_files, 1);
    assert.equal(before.corrupt_files, 1);
    assert.equal(before.lock_dirs, 2);
    assert.equal(before.tmp_files, 1);

    const dry = sweepRealtimeCache(dir, { now, graceMs: 600_000, activeNamespace: ns, maxBytes: 0, tmpMaxAgeMs: 60_000, dryRun: true });
    assert.equal(dry.removed_expired, 1);
    assert.equal(dry.removed_orphan, 1);
    assert.equal(dry.removed_corrupt, 1);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName(ns, expiredKey))), true, "dry-run must not delete");

    const r = sweepRealtimeCache(dir, { now, graceMs: 600_000, activeNamespace: ns, maxBytes: 0, tmpMaxAgeMs: 60_000 });
    assert.equal(r.removed_expired, 1);
    assert.equal(r.removed_orphan, 1);
    assert.equal(r.removed_corrupt, 1);
    assert.equal(r.removed_locks, 1);
    assert.equal(r.removed_tmp, 1);
    assert.equal(r.removed_files, 4); // expired + orphan + corrupt + stale tmp
    assert.equal(r.kept_files, 1);
    assert.ok(r.kept_bytes > 0);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName(ns, freshKey))), true);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName(ns, expiredKey))), false);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName("ns-old", orphanKey))), false);
    assert.equal(fs.existsSync(path.join(dir, "corrupt.json")), false);
    assert.equal(fs.existsSync(oldLock), false);
    assert.equal(fs.existsSync(newLock), true, "recent lock dir must be kept");
    assert.equal(fs.existsSync(oldTmp), false);

    // grace: entry expired less than graceMs ago is still kept
    const nearKey = "kline|near-expiry";
    writeRealtime(path.join(dir, realtimeFileName(ns, nearKey)), { key: nearKey, storedAt: now - 200_000, expiresAt: now - 150_000, staleUntil: now - 100_000, response: { ok: true } });
    const g = sweepRealtimeCache(dir, { now, graceMs: 600_000, activeNamespace: ns });
    assert.equal(g.removed_expired, 0);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName(ns, nearKey))), true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("cache_gc: realtime capacity limit evicts oldest storedAt first and never exceeds maxBytes", () => {
  const dir = tmpDir("ar-gc-cap-");
  try {
    const now = 5_000_000_000;
    const sizes = [];
    for (const [i, name] of ["old", "mid", "new"].entries()) {
      const key = "kline|" + name;
      const payload = { key, storedAt: now - (3 - i) * 1000, expiresAt: now + 60_000, staleUntil: now + 300_000, response: { ok: true, pad: "x".repeat(400) } };
      sizes.push(writeRealtime(path.join(dir, realtimeFileName("", key)), payload));
    }
    const total = sizes.reduce((a, b) => a + b, 0);
    const maxBytes = Math.max(sizes[2], total - sizes[0]) - 1; // forces eviction of at least the oldest
    const r = sweepRealtimeCache(dir, { now, maxBytes, graceMs: 600_000 });
    assert.ok(r.kept_bytes <= maxBytes, `kept ${r.kept_bytes} <= ${maxBytes}`);
    assert.ok(r.removed_oversize >= 1);
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName("", "kline|old"))), false, "oldest evicted");
    assert.equal(fs.existsSync(path.join(dir, realtimeFileName("", "kline|new"))), true, "newest kept");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("cache_gc: provider cache TTL sweep + capacity + throttle", () => {
  const dir = tmpDir("ar-gc-prov-");
  try {
    resetProviderGcState();
    const now = 20_000_000;
    const mk = (key, expiresAt, pad) => ({ key, stored_at: new Date(now - 1000).toISOString(), expires_at: expiresAt, ttl_ms: expiresAt - now, meta: { capability: "quote" }, payload: { data: { pad } } });
    const fFresh = path.join(dir, "a".repeat(64) + ".json");
    const fOther = path.join(dir, "b".repeat(64) + ".json");
    const fExpired = path.join(dir, "c".repeat(64) + ".json");
    writeProvider(fFresh, mk("fresh", now + 60_000, "x".repeat(300)));
    writeProvider(fOther, mk("other", now + 120_000, "y".repeat(300)));
    writeProvider(fExpired, mk("expired", now - 1, "z".repeat(300)));
    fs.writeFileSync(path.join(dir, "bad.json"), "{oops", "utf8");

    const scan = scanProviderCache(dir, { now });
    assert.equal(scan.files, 4);
    assert.equal(scan.fresh_files, 2);
    assert.equal(scan.expired_files, 1);
    assert.equal(scan.corrupt_files, 1);

    const r = sweepProviderCache(dir, { now, maxBytes: 0, graceMs: 0 });
    assert.equal(r.removed_expired, 1);
    assert.equal(r.removed_corrupt, 1);
    assert.equal(r.kept_files, 2);
    assert.equal(fs.existsSync(fExpired), false);
    assert.equal(fs.existsSync(fFresh), true);

    // capacity: the entry expiring soonest is evicted first when cap forces one eviction
    const sizeFresh = fs.statSync(fFresh).size;
    const r2 = sweepProviderCache(dir, { now, maxBytes: sizeFresh + 10, graceMs: 0 });
    assert.equal(r2.removed_oversize, 1);
    assert.equal(fs.existsSync(fFresh), false, "earliest-expiring evicted");
    assert.equal(fs.existsSync(fOther), true, "later-expiring entry kept");
    assert.ok(r2.kept_bytes <= sizeFresh + 10);

    // throttle: first call sweeps, second within interval returns null, force bypasses
    resetProviderGcState();
    const s1 = maybeSweepProviderCache(dir, { now, intervalMs: 600_000 });
    assert.ok(s1 && typeof s1.scanned === "number");
    const s2 = maybeSweepProviderCache(dir, { now: now + 1000, intervalMs: 600_000 });
    assert.equal(s2, null);
    const s3 = maybeSweepProviderCache(dir, { now: now + 1000, intervalMs: 600_000, force: true });
    assert.ok(s3 && typeof s3.scanned === "number");
  } finally { resetProviderGcState(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("cache_gc: RealtimeGateway.sweepSharedCache cleans by namespace with fake clock and is reported in statsSnapshot", async () => {
  const dir = tmpDir("ar-gc-gw-");
  let gw;
  try {
    const now = 30_000_000;
    const policy = {
      cache: { default_ttl_ms: 1000, default_stale_ms: 5000, max_entries: 16, gc_interval_ms: 0, max_disk_bytes: 1_000_000, gc_grace_ms: 1000 },
      upstream: { max_concurrency: 1, queue_limit: 1, queue_timeout_ms: 100 },
      capabilities: { quote: { ttl_ms: 1000, stale_ms: 5000 } },
    };
    assert.equal(normalizePolicy(policy).cache.max_disk_bytes, 1_000_000);
    const router = { policy: { order: {} }, services: [], fetchWithFailover: async () => { throw new Error("not used"); } };
    gw = new RealtimeGateway({ router, realtimePolicy: policy, sharedCacheDir: dir, now: () => now });
    assert.ok(gw.namespace && gw.namespace.length === 64);
    const expiredKey = "quote|expired";
    writeRealtime(path.join(dir, realtimeFileName(gw.namespace, expiredKey)), { key: expiredKey, storedAt: now - 50_000, expiresAt: now - 40_000, staleUntil: now - 30_000, response: { ok: true } });
    const freshKey = "quote|fresh";
    writeRealtime(path.join(dir, realtimeFileName(gw.namespace, freshKey)), { key: freshKey, storedAt: now, expiresAt: now + 5000, staleUntil: now + 9000, response: { ok: true } });
    const r = gw.sweepSharedCache();
    assert.equal(r.removed_expired, 1);
    assert.equal(r.removed_orphan, 0);
    assert.equal(r.kept_files, 1);
    const snap = gw.statsSnapshot();
    assert.equal(snap.gc_runs, 1);
    assert.equal(snap.last_gc.removed_expired, 1);
    assert.equal(snap.cache.shared_cache_enabled, true);
    assert.equal(snap.cache.max_disk_bytes, 1_000_000);
    assert.equal(snap.cache.gc_interval_ms, 0);
  } finally {
    if (gw) gw.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
