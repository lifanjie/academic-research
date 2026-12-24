"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createAdminServer } = require("../admin/server.js");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function req(base, method, pathname, body, headers) {
  const opts = { method, headers: Object.assign({}, headers || {}) };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(base + pathname, opts);
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* non-JSON */ }
  return { status: r.status, headers: r.headers, text, data };
}

test("admin 8766 API keys: generate once, hash-only storage, read-only key access, revoke", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-apikeys-test-"));
  const dataDir = path.join(root, "data");
  const keysFile = path.join(root, "logs", "api_keys.json");
  const password = "test-academic-pass-keys-123";
  const server = createAdminServer({ password, dataDir, keysFile });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    // --- external callers without a key are rejected ---
    let r = await req(base, "GET", "/api/archive?capability=quote");
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "UNAUTHORIZED");
    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { "X-API-Key": "afk_invalid_invalid_invalid_invalid_invalid" });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");
    // key management never works without an admin session
    r = await req(base, "GET", "/api/keys");
    assert.equal(r.status, 401);
    r = await req(base, "POST", "/api/keys", { label: "x" }, { "X-API-Key": "afk_invalid_invalid_invalid_invalid_invalid" });
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, "API_KEY_FORBIDDEN");

    // --- admin login + aggregate data via session ---
    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    const admin = { Cookie: cookie };
    const adminPost = { Cookie: cookie, "X-CSRF-Token": csrf };
    for (let i = 0; i < 2; i++) {
      r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, adminPost);
      assert.equal(r.status, 200);
      assert.equal(r.data.ok, true);
    }

    // --- key generation requires session + CSRF ---
    r = await req(base, "POST", "/api/keys", { label: "no csrf" }, admin);
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, "CSRF_FAILED");
    r = await req(base, "POST", "/api/keys", { label: "研究平台 数据同步" }, adminPost);
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    const key = r.data.key;
    const item = r.data.item;
    assert.match(key, /^afk_[A-Za-z0-9_-]{30,}$/);
    assert.equal(item.label, "研究平台 数据同步");
    assert.equal(item.prefix, key.slice(0, 12));
    assert.equal(item.status, "active");
    assert.ok(!("hash" in item) && !("key" in item));
    const stored = fs.readFileSync(keysFile, "utf8");
    assert.ok(!stored.includes(key), "plaintext key must not be persisted");
    assert.ok(stored.includes(require("crypto").createHash("sha256").update(key).digest("hex")));

    // --- list never returns plaintext or hash ---
    r = await req(base, "GET", "/api/keys", undefined, admin);
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 1);
    assert.ok(!r.text.includes(key));
    assert.ok(!r.text.includes("hash"));
    assert.ok(Array.isArray(r.data.readable_paths) && r.data.readable_paths.includes("/api/archive"));

    // --- external service calls with X-API-Key: read-only data endpoints work ---
    r = await req(base, "GET", "/api/archive?capability=quote&limit=500", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.total, 5, "8766 /api/archive defaults to latest=true (deduped snapshots)");
    assert.equal(r.data.total_all, 10);
    assert.equal(r.data.items.length, 5);
    assert.ok(r.data.items.every((x) => x.capability === "quote" && x.source));
    r = await req(base, "GET", "/api/archive?capability=quote&latest=false&limit=500", undefined, { Authorization: `Bearer ${key}` });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 10, "Authorization: Bearer <key> also accepted; latest=false returns all snapshots");
    r = await req(base, "GET", "/api/archive?capability=quote&limit=2", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 2);
    assert.equal(r.data.limit, 2);
    r = await req(base, "GET", "/api/catalog", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    assert.equal(r.data.capabilities.length, 110);
    r = await req(base, "GET", "/api/documentation", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    r = await req(base, "GET", "/api/docs/http-api.md", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/healthcheck", undefined, { "X-API-Key": key });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);

    // --- API keys are read-only and cannot reach admin/write endpoints ---
    for (const p of ["/api/keys", "/api/overview", "/api/quality", "/api/sources", "/api/logs", "/api/me", "/api/unknown", "/api/members"]) {
      r = await req(base, "GET", p, undefined, { "X-API-Key": key });
      assert.equal(r.status, 403, `GET ${p} must be forbidden for API keys`);
      assert.equal(r.data.error.code, "API_KEY_FORBIDDEN");
    }
    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { "X-API-Key": key });
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, "API_KEY_FORBIDDEN");
    r = await req(base, "POST", "/api/healthcheck", {}, { "X-API-Key": key });
    assert.equal(r.status, 403);
    r = await req(base, "POST", "/api/keys/revoke", { id: item.id }, { "X-API-Key": key });
    assert.equal(r.status, 403);
    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { "X-API-Key": "afk_forged_forged_forged_forged_forged_forged", Cookie: "academic_admin=forged" });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");

    // --- usage tracked in list ---
    r = await req(base, "GET", "/api/keys", undefined, admin);
    assert.equal(r.status, 200);
    const used = r.data.items.find((k) => k.id === item.id);
    assert.ok(used && used.use_count >= 6 && used.last_used_at, "authorized key calls are counted");

    // --- a valid admin session still works as before ---
    r = await req(base, "GET", "/api/archive?capability=quote&limit=500", undefined, admin);
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    r = await req(base, "GET", "/api/archive?capability=quote&latest=false&limit=500", undefined, admin);
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 10);

    // --- revoke: immediate 401 for external callers ---
    r = await req(base, "POST", "/api/keys/revoke", { id: item.id }, adminPost);
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.item.status, "revoked");
    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { "X-API-Key": key });
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "INVALID_API_KEY");
    // Unknown id -> 404; missing id -> 400
    r = await req(base, "POST", "/api/keys/revoke", { id: "key_nope" }, adminPost);
    assert.equal(r.status, 404);
    r = await req(base, "POST", "/api/keys/revoke", {}, adminPost);
    assert.equal(r.status, 400);
    // Audit recorded, without plaintext key
    const audit = fs.readFileSync(path.join(dataDir, "admin_audit.jsonl"), "utf8");
    assert.ok(audit.includes("apikey_create") && audit.includes("apikey_revoke"));
    assert.ok(!audit.includes(key), "audit log must not contain the plaintext key");

    // --- static UI exposes the key panel ---
    r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("统一 API Key（多用户 · 8766 只读接口 + 8787 数据 API）"));
    assert.ok(r.text.includes('id="create-user"') && r.text.includes('id="users-body"') && r.text.includes('id="key-user"'));
    assert.ok(r.text.includes('id="generate-key"') && r.text.includes('id="keys-body"'));
    r = await req(base, "GET", "/admin.js");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes("/api/keys") && r.text.includes("X-API-Key"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
