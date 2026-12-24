"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createDataApiServer } = require("../api/server.js");
const { createAdminServer } = require("../admin/server.js");
const { RealtimeGateway } = require("../src/realtime_gateway.js");
const { exportArchive, DataAccessError, DISCLAIMER } = require("../src/data_access.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function req(base, method, pathname, { body, headers } = {}) {
  const h = Object.assign({}, headers || {});
  const opts = { method, headers: h };
  if (body !== undefined) { h["content-type"] = "application/json"; opts.body = JSON.stringify(body); }
  const r = await fetch(base + pathname, opts);
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch (e) { /* non-JSON body */ }
  return { status: r.status, headers: r.headers, text, data };
}

test("exportArchive: JSONL/CSV export respects filters/latest/order, ignores pagination, caps maxRows", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-export-unit-"));
  try {
    await runAggregate({ dataDir, capability: "quote" });
    await runAggregate({ dataDir, capability: "quote" });

    const latest = exportArchive(dataDir, { capability: "quote", latest: true, limit: 2, offset: 3, order: "desc" }, { format: "jsonl" });
    assert.equal(latest.format, "jsonl");
    assert.equal(latest.count, 5);
    assert.equal(latest.total, 5);
    assert.equal(latest.truncated, false);
    assert.match(latest.contentType, /application\/x-ndjson/);
    const lines = latest.body.trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 5);
    assert.ok(lines.every((r) => r.capability === "quote" && r.source === "synthetic" && r.authorization === "synthetic" && r.value && r.archived_at));
    assert.equal(new Set(lines.map((r) => r.key)).size, 5, "latest=true dedupes source+key");
    assert.ok(lines.every((r) => r.schema_version === 2 && r.batch_id), "v2 fields preserved");

    const all = exportArchive(dataDir, { capability: "quote", latest: false }, { format: "jsonl" });
    assert.equal(all.count, 10);
    assert.equal(all.total, 10);
    assert.equal(all.body.trim().split("\n").length, 10);

    const csv = exportArchive(dataDir, { capability: "quote", latest: false }, { format: "csv" });
    assert.match(csv.contentType, /text\/csv/);
    const csvLines = csv.body.replace(/\n$/, "").split("\n");
    assert.equal(csvLines.length, 11, "header + 10 records");
    assert.equal(csvLines[0], "archived_at,capability,key,source,authorization,authorization_ref,data_status,schema_version,batch_id,params,value");
    assert.ok(csvLines[1].includes(",quote,") && csvLines[1].includes(",synthetic,"));

    const filtered = exportArchive(dataDir, { capability: "quote", latest: false, source: "other" }, { format: "jsonl" });
    assert.equal(filtered.count, 0);
    assert.equal(filtered.total, 0);
    assert.equal(filtered.body, "");

    const capped = exportArchive(dataDir, { capability: "quote", latest: false }, { format: "jsonl", maxRows: 3 });
    assert.equal(capped.count, 3);
    assert.equal(capped.total, 10);
    assert.equal(capped.truncated, true);
    assert.equal(capped.body.trim().split("\n").length, 3);

    assert.throws(() => exportArchive(dataDir, { capability: "quote" }, { format: "xml" }),
      (err) => err instanceof DataAccessError && err.code === "INVALID_PARAM" && err.status === 400);
    assert.throws(() => exportArchive(dataDir, { capability: "unknown" }, { format: "jsonl" }),
      (err) => err instanceof DataAccessError && err.code === "INVALID_PARAM");
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("data API: /archive/export download and /realtime/{capability} with injected realtime gateway", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-realtime-http-"));
  await runAggregate({ dataDir, capability: "quote" });
  await runAggregate({ dataDir, capability: "quote" });
  let received = null;
  let upstreamCalls = 0;
  const fakeRouter = {
    policy: { order: {} }, services: [],
    async fetchWithFailover(cap, params, opts) {
      upstreamCalls += 1;
      received = { cap, params: { ...params }, opts: opts || {} };
      await new Promise((resolve) => setTimeout(resolve, 10));
      return {
        ok: true, source: "akshare",
        data: { count: 1, rows: [{ code: params.code, price: 1.23, name: "测试样例" }] },
        meta: { cached: false, data_status: "open-licensed", authorization: "open-licensed", disclaimer: "测试实时声明", fallback_used: false, attempts: [{ source: "akshare", ok: true }] },
      };
    },
  };
  const gateway = new RealtimeGateway({
    router: fakeRouter,
    realtimePolicy: {
      version: 1,
      cache: { default_ttl_ms: 5000, default_stale_ms: 10000, max_entries: 16 },
      upstream: { max_concurrency: 2, queue_limit: 4, queue_timeout_ms: 200 },
      capabilities: { aShareSpot: { ttl_ms: 5000, stale_ms: 10000, params: { code: "sh600519", limit: 50 } } },
    },
  });
  const server = createDataApiServer({ dataDir, realtimeGateway: gateway });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    // --- archive export ---
    let r = await req(base, "GET", "/api/v1/archive/export?capability=quote&format=jsonl&limit=1&offset=9");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /application\/x-ndjson/);
    assert.match(r.headers.get("content-disposition"), /^attachment; filename="academic-quote-\d{8}T\d{6}Z\.jsonl"$/);
    assert.equal(r.headers.get("x-export-rows"), "5");
    assert.equal(r.headers.get("x-export-truncated"), "false");
    assert.equal(r.headers.get("cache-control"), "no-store");
    const exported = r.text.trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(exported.length, 5, "limit/offset of the page API do not truncate an export; default latest=true");
    assert.ok(exported.every((x) => x.capability === "quote"));

    r = await req(base, "GET", "/api/v1/archive/export?capability=quote&format=csv&latest=false");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/csv/);
    assert.equal(r.headers.get("x-export-rows"), "10");
    assert.match(r.headers.get("content-disposition"), /\.csv"$/);
    assert.equal(r.text.replace(/\n$/, "").split("\n").length, 11);

    r = await req(base, "GET", "/api/v1/archive/export?capability=quote&format=xml");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");

    // --- realtime endpoint ---
    r = await req(base, "GET", "/api/v1/realtime/aShareSpot?code=sz000001&limit=5");
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.mode, "realtime");
    assert.equal(r.data.capability, "aShareSpot");
    assert.equal(r.data.source, "akshare");
    assert.deepEqual(r.data.params, { code: "sz000001", limit: 5 });
    assert.equal(r.data.data.rows[0].code, "sz000001");
    assert.equal(r.data.meta.cache, "miss");
    assert.equal(r.data.meta.authorization, "open-licensed");
    assert.equal(r.data.meta.data_status, "open-licensed");
    assert.equal(r.data.meta.ttl_ms, 5000);
    assert.equal(r.data.meta.disclaimer, DISCLAIMER, "upstream provider disclaimer must not be forwarded to external API responses");
    assert.ok(!r.data.meta.disclaimer.includes("测试实时声明"));
    assert.deepEqual(received, { cap: "aShareSpot", params: { code: "sz000001", limit: 5 }, opts: {} });
    assert.equal(upstreamCalls, 1);

    r = await req(base, "GET", "/api/v1/realtime/aShareSpot?code=sz000001&limit=5");
    assert.equal(r.status, 200);
    assert.equal(r.data.meta.cache, "hit");
    assert.equal(r.data.meta.disclaimer, DISCLAIMER, "cached responses keep the generic academic-research disclaimer");
    assert.equal(upstreamCalls, 1, "second request served from short-TTL cache");

    // Policy default params apply when the query string has none of them.
    r = await req(base, "GET", "/api/v1/realtime/aShareSpot");
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.params, { code: "sh600519", limit: 50 });
    assert.equal(upstreamCalls, 2);

    r = await req(base, "GET", "/api/v1/realtime/finance");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "REALTIME_NOT_SUPPORTED");
    assert.ok(Array.isArray(r.data.error.details.realtime_capabilities));

    r = await req(base, "GET", "/api/v1/realtime/nope");
    assert.equal(r.status, 404);
    assert.equal(r.data.error.code, "CAPABILITY_NOT_FOUND");

    r = await req(base, "GET", "/api/v1/realtime/aShareSpot?limit=abc");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");

    r = await req(base, "POST", "/api/v1/realtime/aShareSpot", { body: {} });
    assert.equal(r.status, 405);
    assert.equal(r.data.error.code, "METHOD_NOT_ALLOWED");

    r = await req(base, "GET", "/api/v1/health");
    assert.equal(r.data.links.realtime, "/api/v1/realtime/{capability}");
    assert.equal(r.data.links.archive_export, "/api/v1/archive/export");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("admin 8766: archive export is downloadable with admin session or API key; UI exposes download button", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-export-"));
  const dataDir = path.join(root, "data");
  const keysFile = path.join(root, "logs", "api_keys.json");
  const password = "test-academic-pass-export-123";
  const server = createAdminServer({ password, dataDir, keysFile });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "POST", "/api/login", { body: { password } });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    const admin = { Cookie: cookie };
    const adminPost = { Cookie: cookie, "X-CSRF-Token": csrf };
    for (let i = 0; i < 2; i++) {
      r = await req(base, "POST", "/api/aggregate", { body: { capability: "quote" }, headers: adminPost });
      assert.equal(r.status, 200);
      assert.equal(r.data.ok, true);
    }

    // Without credentials -> 401
    r = await req(base, "GET", "/api/archive/export?capability=quote&format=jsonl");
    assert.equal(r.status, 401);

    // Admin session download (the button in the archive tab uses these params: latest=false + format=jsonl).
    r = await req(base, "GET", "/api/archive/export?capability=quote&latest=false&format=jsonl", { headers: admin });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /application\/x-ndjson/);
    assert.match(r.headers.get("content-disposition"), /^attachment; filename="academic-quote-\d{8}T\d{6}Z\.jsonl"$/);
    assert.equal(r.headers.get("x-export-rows"), "10");
    assert.equal(r.text.trim().split("\n").length, 10);

    // API key download (external service): default latest=true
    r = await req(base, "POST", "/api/keys", { body: { label: "导出测试（自动撤销）" }, headers: adminPost });
    assert.equal(r.status, 200);
    const key = r.data.key;
    const keyId = r.data.item.id;
    r = await req(base, "GET", "/api/archive/export?capability=quote&format=csv", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/csv/);
    assert.equal(r.headers.get("x-export-rows"), "5");
    assert.match(r.headers.get("content-disposition"), /\.csv"$/);
    assert.ok(r.text.startsWith("archived_at,capability,key,source,authorization,authorization_ref,data_status,schema_version,batch_id,params,value\n"));
    r = await req(base, "GET", "/api/archive/export?capability=quote&format=jsonl", { headers: { Authorization: `Bearer ${key}` } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-export-rows"), "5");

    r = await req(base, "GET", "/api/archive/export?capability=quote&format=xml", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");

    const listed = await req(base, "GET", "/api/keys", { headers: admin });
    assert.ok(listed.data.readable_paths.includes("/api/archive/export"));

    // Invalid key on export is rejected
    r = await req(base, "GET", "/api/archive/export?capability=quote", { headers: { "X-API-Key": "afk_invalid_invalid_invalid_invalid_invalid_invalid" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");

    // revoke & cleanup
    r = await req(base, "POST", "/api/keys/revoke", { body: { id: keyId }, headers: adminPost });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/archive/export?capability=quote", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 401);

    // UI static markers
    r = await req(base, "GET", "/");
    assert.ok(r.text.includes('id="archive-download"') && r.text.includes("下载当前筛选（JSONL）"));
    r = await req(base, "GET", "/admin.js");
    assert.ok(r.text.includes("/api/archive/export?"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
