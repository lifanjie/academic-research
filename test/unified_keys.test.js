"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createAdminServer } = require("../admin/server.js");
const { createDataApiServer } = require("../api/server.js");
const { ApiKeyStore } = require("../src/api_keys.js");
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

function fakeRealtimeGateway() {
  return {
    async fetch(capability, params) {
      return {
        ok: true, api_version: "v1", mode: "realtime", capability, params, source: "fake-upstream",
        provider: { name: "fake-upstream", authorization: "open-licensed" },
        data: { rows: [{ code: params.code || "sh600519" }] },
        meta: { cache: "miss", cached: false, coalesced: false, data_status: "open-licensed", authorization: "open-licensed", ttl_ms: 3000 },
      };
    },
  };
}

test("unified keys: key generated in 8766 works on 8787 REST/export/realtime/MCP across instances; revoke propagates", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-unified-keys-"));
  const dataDir = path.join(root, "data");
  const keysFile = path.join(root, "logs", "api_keys.json");
  const password = "test-academic-pass-unified-123";
  await runAggregate({ dataDir, capability: "quote" });
  await runAggregate({ dataDir, capability: "quote" });
  const admin = createAdminServer({ password, dataDir, keysFile });
  const api1 = createDataApiServer({ dataDir, keysFile, requireKey: true, realtimeGateway: fakeRealtimeGateway() });
  const api2 = createDataApiServer({ dataDir, keysFile, requireKey: true, realtimeGateway: fakeRealtimeGateway() });
  const [adminPort, api1Port, api2Port] = await Promise.all([listen(admin), listen(api1), listen(api2)]);
  const adminBase = `http://127.0.0.1:${adminPort}`;
  const a1 = `http://127.0.0.1:${api1Port}`;
  const a2 = `http://127.0.0.1:${api2Port}`;
  try {
    // --- 8787 without any credential: protected routes 401, health/openapi public ---
    for (const p of ["/api/v1/catalog", "/api/v1/archive/quote", "/api/v1/archive/export?capability=quote", "/api/v1/realtime/aShareSpot?code=sh600519"]) {
      const r = await req(a1, "GET", p);
      assert.equal(r.status, 401, p + " must require key");
      assert.equal(r.data.error.code, "UNAUTHORIZED");
      assert.match(r.headers.get("www-authenticate"), /Bearer/);
    }
    let r = await req(a2, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "UNAUTHORIZED");
    assert.equal((await req(a1, "GET", "/api/v1/health")).status, 200);
    assert.equal((await req(a1, "GET", "/api/v1/openapi.json")).status, 200);

    // --- generate key in 8766 admin ---
    r = await req(adminBase, "POST", "/api/login", { body: { password } });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    const adminPost = { Cookie: cookie, "X-CSRF-Token": csrf };
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "统一密钥验收（自动撤销）" }, headers: adminPost });
    assert.equal(r.status, 200);
    const key = r.data.key;
    const keyId = r.data.item.id;
    assert.match(key, /^afk_/);

    // --- same key works on both 8787 instances (independent ApiKeyStore instances) + every access form ---
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 200);
    assert.equal(r.data.capabilities.length, 130);

    r = await req(a2, "GET", "/api/v1/archive/quote?latest=true&limit=500", { headers: { Authorization: `Bearer ${key}` } });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    assert.equal(r.data.total_all, 10);

    r = await req(a1, "GET", "/api/v1/archive/export?capability=quote&format=jsonl", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-export-rows"), "5");
    assert.match(r.headers.get("content-disposition"), /attachment; filename="academic-quote-/);
    assert.equal(r.text.trim().split("\n").length, 5);

    r = await req(a2, "GET", "/api/v1/realtime/aShareSpot?code=sh600519&limit=5", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.mode, "realtime");
    assert.equal(r.data.source, "fake-upstream");
    assert.deepEqual(r.data.params, { code: "sh600519", limit: "5" });

    // MCP Streamable HTTP on both instances uses the same key (Bearer or X-API-Key)
    r = await req(a1, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" }, headers: { Authorization: `Bearer ${key}` } });
    assert.equal(r.status, 200);
    assert.equal(r.data.result.tools.length, 18);
    assert.ok(r.data.result.tools.some((t) => t.name === "fetch_realtime_data"));
    r = await req(a2, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "query_archive", arguments: { capability: "quote" } } }, headers: { "X-API-Key": key } });
    assert.equal(r.status, 200);
    assert.equal(r.data.result.isError, false);
    assert.equal(r.data.result.structuredContent.total, 5);

    // invalid keys are rejected with INVALID_API_KEY
    for (const headers of [{ "X-API-Key": "afk_invalid_invalid_invalid_invalid_invalid_invalid" }, { Authorization: "Bearer wrong-token" }]) {
      r = await req(a1, "GET", "/api/v1/catalog", { headers });
      assert.equal(r.status, 401);
      assert.equal(r.data.error.code, "INVALID_API_KEY");
    }
    r = await req(a1, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 3, method: "tools/list" }, headers: { "X-API-Key": "afk_invalid_invalid_invalid_invalid_invalid_invalid" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");

    // --- revoke in 8766: both 8787 instances must reject the old key on the next request ---
    r = await req(adminBase, "POST", "/api/keys/revoke", { body: { id: keyId }, headers: adminPost });
    assert.equal(r.status, 200);
    assert.equal(r.data.item.status, "revoked");
    for (const base of [a1, a2]) {
      r = await req(base, "GET", "/api/v1/catalog", { headers: { "X-API-Key": key } });
      assert.equal(r.status, 401);
      assert.equal(r.data.error.code, "INVALID_API_KEY");
      r = await req(base, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 4, method: "tools/list" }, headers: { Authorization: `Bearer ${key}` } });
      assert.equal(r.status, 401);
      assert.equal(r.data.error.code, "INVALID_API_KEY");
    }
    r = await req(adminBase, "GET", "/api/archive?capability=quote", { headers: { "X-API-Key": key } });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");

    // --- a second, still-active key keeps working on 8787 after the first is revoked ---
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "统一密钥-第二个" }, headers: adminPost });
    assert.equal(r.status, 200);
    const key2 = r.data.key; const key2Id = r.data.item.id;
    r = await req(a2, "GET", "/api/v1/archive/quote", { headers: { "X-API-Key": key2 } });
    assert.equal(r.status, 200);
    r = await req(adminBase, "POST", "/api/keys/revoke", { body: { id: key2Id }, headers: adminPost });
    assert.equal(r.status, 200);
    await req(adminBase, "POST", "/api/logout", { headers: adminPost, body: {} });
  } finally {
    await Promise.all([admin, api1, api2].map((s) => new Promise((resolve) => s.close(resolve))));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("unified keys: 8787 keeps legacy static token compatibility and accepts dynamic keys alongside it", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-unified-legacy-"));
  const dataDir = path.join(root, "data");
  const keysFile = path.join(root, "logs", "api_keys.json");
  await runAggregate({ dataDir, capability: "quote" });
  const store = new ApiKeyStore(keysFile);
  const created = store.create("legacy-compat");
  const server = createDataApiServer({ dataDir, keysFile, token: "legacy-static-token-123" });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/api/v1/catalog");
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "UNAUTHORIZED");
    r = await req(base, "GET", "/api/v1/catalog", { headers: { Authorization: "Bearer legacy-static-token-123" } });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/v1/catalog", { headers: { Authorization: `Bearer ${created.key}` } });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/v1/catalog", { headers: { "X-API-Key": created.key } });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/v1/catalog", { headers: { Authorization: "Bearer wrong" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");
    // Without token and without requireKey, the legacy open mode is unchanged.
    const open = createDataApiServer({ dataDir, keysFile });
    const openPort = await listen(open);
    try {
      r = await req(`http://127.0.0.1:${openPort}`, "GET", "/api/v1/catalog");
      assert.equal(r.status, 200);
    } finally {
      await new Promise((resolve) => open.close(resolve));
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
