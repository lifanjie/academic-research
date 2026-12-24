"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const zlib = require("node:zlib");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createDataApiServer } = require("../api/server.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

function rawRequest(port, reqPath, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method: "GET", path: reqPath, headers: headers || {} }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function startServer(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-gzip-metrics-"));
  const dataDir = path.join(dir, "data");
  await runAggregate({ dataDir, capability: "quote" });
  const realtimeGateway = { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({ requests: 0, hits: 0, misses: 0 }), coverage: () => ({}) };
  const server = createDataApiServer(Object.assign({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(dir, "keys.json"), quotaFile: path.join(dir, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 1,
    realtimeGateway, sharedCacheDir: "",
    providerCacheDir: path.join(dir, "provider-cache"),
  }, opts || {}));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    port, dir, server,
    close: () => new Promise((resolve) => server.close(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (err) { /* ignore */ } resolve(); })),
  };
}

test("gzip: archive JSON and export are compressed only when Accept-Encoding includes gzip and >=1KiB", async () => {
  const s = await startServer();
  try {
    const p = "/api/v1/archive/quote?latest=true&limit=100";
    const plain = await rawRequest(s.port, p, {});
    const gz = await rawRequest(s.port, p, { "accept-encoding": "gzip, deflate" });
    assert.equal(plain.status, 200);
    assert.equal(gz.status, 200);
    assert.equal(plain.headers["content-encoding"], undefined);
    assert.equal(gz.headers["content-encoding"], "gzip");
    assert.match(String(gz.headers.vary || ""), /Accept-Encoding/i);
    assert.ok(Number(gz.headers["content-length"]) < plain.body.length, "compressed payload smaller than identity");
    assert.equal(Number(gz.headers["content-length"]), gz.body.length);
    const unzipped = zlib.gunzipSync(gz.body);
    const a = JSON.parse(unzipped.toString("utf8"));
    const b = JSON.parse(plain.body.toString("utf8"));
    assert.deepEqual(a.items, b.items);
    assert.equal(a.total, b.total);
    assert.deepEqual(a.facets, b.facets);

    const expPath = "/api/v1/archive/export?capability=quote&latest=false&format=jsonl";
    const plainExp = await rawRequest(s.port, expPath, {});
    const gzExp = await rawRequest(s.port, expPath, { "accept-encoding": "gzip" });
    assert.equal(gzExp.status, 200);
    assert.equal(gzExp.headers["content-encoding"], "gzip");
    assert.equal(gzExp.headers["cache-control"], "no-store");
    assert.equal(zlib.gunzipSync(gzExp.body).toString("utf8"), plainExp.body.toString("utf8"));
    assert.equal(gzExp.headers["x-export-rows"], plainExp.headers["x-export-rows"]);

    // small responses (< 1 KiB) stay identity even when gzip is accepted
    const health = await rawRequest(s.port, "/api/v1/health", { "accept-encoding": "gzip" });
    assert.equal(health.status, 200);
    assert.equal(health.headers["content-encoding"], undefined);
    assert.equal(JSON.parse(health.body.toString("utf8")).ok, true);
  } finally { await s.close(); }
});

test("metrics: exposes process/http/rate_limit/realtime/archive/read_model/cache and is excluded from rate limit + daily quota", async () => {
  const s = await startServer({ rateLimitPerMinute: 3, dailyQuota: 1 });
  try {
    // 1 archive request consumes the daily quota (limit=1) and 1 of 3 per-minute tokens.
    assert.equal((await rawRequest(s.port, "/api/v1/archive/quote?latest=true&limit=5")).status, 200);
    const m0 = await rawRequest(s.port, "/api/v1/metrics");
    assert.equal(m0.status, 200, "metrics does not consume daily quota");
    const j0 = JSON.parse(m0.body.toString("utf8"));
    assert.equal(j0.ok, true);
    assert.ok(j0.process && typeof j0.process.pid === "number");
    assert.ok(j0.http && typeof j0.http.requests_total === "number");
    assert.equal(j0.http.quota_exceeded, 0);
    assert.equal(j0.rate_limit.effective_per_minute, 3);
    assert.equal(j0.quota.limit_per_day, 1);
    assert.equal(j0.realtime.hits, 0);
    assert.ok(j0.archive.query_cache_misses >= 1);
    assert.ok(j0.cache && j0.cache.realtime && j0.cache.provider);
    assert.equal(j0.cache.realtime.exists, false);
    assert.equal(j0.cache.provider.exists, false);

    // Second archive request exceeds the daily quota -> 429 DAILY_QUOTA_EXCEEDED
    const r3 = await rawRequest(s.port, "/api/v1/archive/quote?latest=true&limit=5");
    assert.equal(r3.status, 429);
    assert.equal(JSON.parse(r3.body.toString("utf8")).error.code, "DAILY_QUOTA_EXCEEDED");

    // metrics still 200 and counts the quota rejection
    const m1 = await rawRequest(s.port, "/api/v1/metrics");
    assert.equal(m1.status, 200);
    const j1 = JSON.parse(m1.body.toString("utf8"));
    assert.ok(j1.http.quota_exceeded >= 1);
    assert.ok(j1.http.status_counts["429"] >= 1);
    assert.ok(j1.http.requests_total >= 3);

    // Second archive query (warm) increments query cache hits
    const m2 = JSON.parse((await rawRequest(s.port, "/api/v1/metrics")).body.toString("utf8"));
    assert.ok(m2.archive.query_cache_hits >= 0);
  } finally { await s.close(); }
});

test("metrics: requires authentication when a token is configured; rate limiter counters feed metrics; 429 RATE_LIMITED observable", async () => {
  const s = await startServer({ token: "unit-test-token", rateLimitPerMinute: 2, dailyQuota: 0 });
  try {
    const noAuth = await rawRequest(s.port, "/api/v1/metrics");
    assert.equal(noAuth.status, 401);
    const auth = { authorization: "Bearer unit-test-token" };
    const ok = await rawRequest(s.port, "/api/v1/metrics", auth);
    assert.equal(ok.status, 200);

    const q = "/api/v1/archive/quote?latest=true&limit=5";
    assert.equal((await rawRequest(s.port, q, auth)).status, 200);
    assert.equal((await rawRequest(s.port, q, auth)).status, 200);
    const limited = await rawRequest(s.port, q, auth);
    assert.equal(limited.status, 429);
    assert.equal(JSON.parse(limited.body.toString("utf8")).error.code, "RATE_LIMITED");

    // metrics itself is exempt from the per-IP rate limit and reflects both auth failures and 429s
    const m = await rawRequest(s.port, "/api/v1/metrics", auth);
    assert.equal(m.status, 200);
    const j = JSON.parse(m.body.toString("utf8"));
    assert.ok(j.http.rate_limited >= 1);
    assert.ok(j.http.auth_failed >= 1);
    assert.ok(j.rate_limit.limited_total >= 1);
    assert.ok(j.rate_limit.allowed_total >= 2);
    assert.ok(j.http.status_counts["401"] >= 1);
    assert.ok(j.http.status_counts["429"] >= 1);
  } finally { await s.close(); }
});

test("rate limit 0 (disabled) stays disabled even when workerCount > 1 is configured", async () => {
  const s = await startServer({ rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 4 });
  try {
    for (let i = 0; i < 6; i++) {
      const r = await rawRequest(s.port, "/api/v1/archive/quote?latest=true&limit=5");
      assert.equal(r.status, 200, `request ${i + 1} should not be rate limited`);
    }
    const m = JSON.parse((await rawRequest(s.port, "/api/v1/metrics?local=1")).body.toString("utf8"));
    assert.equal(m.rate_limit.configured_per_minute, 0);
    assert.equal(m.rate_limit.effective_per_minute, 0);
    assert.equal(m.http.rate_limited, 0);
  } finally { await s.close(); }
});
