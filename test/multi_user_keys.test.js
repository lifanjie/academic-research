"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createAdminServer } = require("../admin/server.js");
const { createDataApiServer } = require("../api/server.js");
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
        data: { rows: [] },
        meta: { cache: "miss", cached: false, coalesced: false, data_status: "open-licensed", authorization: "open-licensed", ttl_ms: 3000 },
      };
    },
  };
}

test("multi-user keys: create users, allocate multiple keys per user, isolate revocation, propagate to 8787 workers", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-multiuser-"));
  const dataDir = path.join(root, "data");
  const keysFile = path.join(root, "logs", "api_keys.json");
  const password = "test-academic-pass-multiuser-123";
  await runAggregate({ dataDir, capability: "quote" });
  const admin = createAdminServer({ password, dataDir, keysFile });
  const api1 = createDataApiServer({ dataDir, keysFile, requireKey: true, realtimeGateway: fakeRealtimeGateway() });
  const api2 = createDataApiServer({ dataDir, keysFile, requireKey: true, realtimeGateway: fakeRealtimeGateway() });
  const [adminPort, api1Port, api2Port] = await Promise.all([listen(admin), listen(api1), listen(api2)]);
  const adminBase = `http://127.0.0.1:${adminPort}`;
  const a1 = `http://127.0.0.1:${api1Port}`;
  const a2 = `http://127.0.0.1:${api2Port}`;
  try {
    // --- login ---
    let r = await req(adminBase, "POST", "/api/login", { body: { password } });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    const adminGet = { Cookie: cookie };
    const adminPost = { Cookie: cookie, "X-CSRF-Token": csrf };

    // --- users/list initially: only virtual default user ---
    r = await req(adminBase, "GET", "/api/users", { headers: adminGet });
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 1);
    assert.equal(r.data.items[0].id, "usr_default");
    assert.equal(r.data.items[0].name, "默认用户");
    assert.equal(r.data.items[0].key_count, 0);

    // --- create users + validation ---
    r = await req(adminBase, "POST", "/api/users", { body: { name: "研究平台 A", note: "团队 A" }, headers: adminPost });
    assert.equal(r.status, 200);
    const userA = r.data.user;
    assert.match(userA.id, /^usr_/);
    assert.equal(userA.name, "研究平台 A");
    assert.equal(userA.status, "active");
    r = await req(adminBase, "POST", "/api/users", { body: { name: "张三", note: "个人研究" }, headers: adminPost });
    assert.equal(r.status, 200);
    const userB = r.data.user;
    // duplicates / empty / reserved -> 400 INVALID_PARAM
    r = await req(adminBase, "POST", "/api/users", { body: { name: "研究平台 A" }, headers: adminPost });
    assert.equal(r.status, 400); assert.equal(r.data.error.code, "INVALID_PARAM");
    r = await req(adminBase, "POST", "/api/users", { body: { name: "  " }, headers: adminPost });
    assert.equal(r.status, 400);
    r = await req(adminBase, "POST", "/api/users", { body: { name: "默认用户" }, headers: adminPost });
    assert.equal(r.status, 400);
    r = await req(adminBase, "POST", "/api/users", { body: { name: "no csrf" }, headers: adminGet });
    assert.equal(r.status, 403); assert.equal(r.data.error.code, "CSRF_FAILED");

    // --- allocate multiple keys to A, one to B, one to default ---
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "A-主key", user_id: userA.id }, headers: adminPost });
    assert.equal(r.status, 200);
    const aKey1 = r.data.key; const aItem1 = r.data.item;
    assert.equal(aItem1.user_id, userA.id); assert.equal(aItem1.user_name, "研究平台 A");
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "A-备用key", user_id: userA.id }, headers: adminPost });
    assert.equal(r.status, 200);
    const aKey2 = r.data.key; const aItem2 = r.data.item;
    assert.equal(aItem2.user_id, userA.id); assert.equal(aItem2.user_name, "研究平台 A");
    assert.notEqual(aKey1, aKey2);
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "B-唯一key", user_id: userB.id }, headers: adminPost });
    assert.equal(r.status, 200);
    const bKey = r.data.key; const bItem = r.data.item;
    assert.equal(bItem.user_name, "张三");
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "无归属（默认用户）" }, headers: adminPost });
    assert.equal(r.status, 200);
    const dKey = r.data.key; const dItem = r.data.item;
    assert.equal(dItem.user_id, "usr_default"); assert.equal(dItem.user_name, "默认用户");
    // invalid user -> 400; unknown user_id on revoke -> 404
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "x", user_id: "usr_nope" }, headers: adminPost });
    assert.equal(r.status, 400); assert.equal(r.data.error.code, "INVALID_PARAM");
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: "usr_nope" }, headers: adminPost });
    assert.equal(r.status, 404); assert.equal(r.data.error.code, "USER_NOT_FOUND");

    // --- list users/keys reflects allocation ---
    r = await req(adminBase, "GET", "/api/users", { headers: adminGet });
    assert.equal(r.status, 200);
    const rowA = r.data.items.find((u) => u.id === userA.id);
    assert.equal(rowA.key_count, 2); assert.equal(rowA.active_key_count, 2);
    assert.equal(r.data.items.find((u) => u.id === userB.id).key_count, 1);
    assert.equal(r.data.items.find((u) => u.id === "usr_default").key_count, 1);
    assert.equal(r.data.summary.active_keys, 4);
    r = await req(adminBase, "GET", `/api/keys?user_id=${encodeURIComponent(userA.id)}`, { headers: adminGet });
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 2);
    assert.ok(r.data.items.every((k) => k.user_id === userA.id && k.user_name === "研究平台 A"));
    assert.ok(!r.text.includes(aKey1) && !r.text.includes("hash"));

    // --- every key works on both 8787 instances (REST + MCP) ---
    for (const key of [aKey1, aKey2, bKey, dKey]) {
      r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": key } });
      assert.equal(r.status, 200);
    }
    r = await req(a2, "GET", "/api/v1/archive/quote", { headers: { Authorization: `Bearer ${aKey1}` } });
    assert.equal(r.status, 200);
    r = await req(a2, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" }, headers: { "X-API-Key": bKey } });
    assert.equal(r.status, 200);

    // --- key API cannot manage users or keys ---
    r = await req(adminBase, "GET", "/api/users", { headers: { "X-API-Key": aKey1 } });
    assert.equal(r.status, 403); assert.equal(r.data.error.code, "API_KEY_FORBIDDEN");
    r = await req(adminBase, "POST", "/api/users", { body: { name: "x" }, headers: { "X-API-Key": aKey1 } });
    assert.equal(r.status, 403); assert.equal(r.data.error.code, "API_KEY_FORBIDDEN");
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: userB.id }, headers: { "X-API-Key": aKey1 } });
    assert.equal(r.status, 403);

    // --- revoke one A key: only that key fails; A's second key & B's key still valid ---
    r = await req(adminBase, "POST", "/api/keys/revoke", { body: { id: aItem1.id }, headers: adminPost });
    assert.equal(r.status, 200);
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": aKey1 } });
    assert.equal(r.status, 401); assert.equal(r.data.error.code, "INVALID_API_KEY");
    r = await req(a2, "GET", "/api/v1/catalog", { headers: { "X-API-Key": aKey2 } });
    assert.equal(r.status, 200);
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": bKey } });
    assert.equal(r.status, 200);

    // --- revoke user B: all B keys fail on 8787 + 8766; A's & default keys unaffected ---
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: userB.id }, headers: adminPost });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.status, "revoked");
    assert.equal(r.data.revoked_keys, 1);
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": bKey } });
    assert.equal(r.status, 401); assert.equal(r.data.error.code, "INVALID_API_KEY");
    r = await req(a2, "POST", "/mcp", { body: { jsonrpc: "2.0", id: 2, method: "tools/list" }, headers: { "Authorization": `Bearer ${bKey}` } });
    assert.equal(r.status, 401); assert.equal(r.data.error.code, "INVALID_API_KEY");
    r = await req(adminBase, "GET", "/api/archive?capability=quote", { headers: { "X-API-Key": bKey } });
    assert.equal(r.status, 401);
    r = await req(a2, "GET", "/api/v1/catalog", { headers: { "X-API-Key": aKey2 } });
    assert.equal(r.status, 200);
    r = await req(a2, "GET", "/api/v1/catalog", { headers: { "X-API-Key": dKey } });
    assert.equal(r.status, 200);
    // cannot create a new key for revoked user
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "x", user_id: userB.id }, headers: adminPost });
    assert.equal(r.status, 400); assert.equal(r.data.error.code, "INVALID_PARAM");
    // idempotent user revoke: 0 more keys
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: userB.id }, headers: adminPost });
    assert.equal(r.status, 200); assert.equal(r.data.revoked_keys, 0);

    // --- revoke user A: remaining A key fails; default key still valid ---
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: userA.id }, headers: adminPost });
    assert.equal(r.status, 200); assert.equal(r.data.revoked_keys, 1);
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": aKey2 } });
    assert.equal(r.status, 401);
    r = await req(a2, "GET", "/api/v1/catalog", { headers: { "X-API-Key": dKey } });
    assert.equal(r.status, 200);
    // revoke default user -> default key invalid, create without user_id rejected
    r = await req(adminBase, "POST", "/api/users/revoke", { body: { id: "usr_default" }, headers: adminPost });
    assert.equal(r.status, 200); assert.equal(r.data.revoked_keys, 1);
    r = await req(a1, "GET", "/api/v1/catalog", { headers: { "X-API-Key": dKey } });
    assert.equal(r.status, 401);
    r = await req(adminBase, "POST", "/api/keys", { body: { label: "x" }, headers: adminPost });
    assert.equal(r.status, 400);
    r = await req(adminBase, "GET", "/api/users", { headers: adminGet });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.every((u) => u.status === "revoked"));
    assert.equal(r.data.summary.active_keys, 0);

    // --- audit records user actions without secrets; stored file has users[] and no plaintext ---
    const audit = fs.readFileSync(path.join(dataDir, "admin_audit.jsonl"), "utf8");
    assert.ok(audit.includes("user_create") && audit.includes("user_revoke"));
    for (const k of [aKey1, aKey2, bKey, dKey]) assert.ok(!audit.includes(k), "audit log must not contain plaintext keys");
    const stored = fs.readFileSync(keysFile, "utf8");
    assert.ok(!stored.includes(aKey1) && !stored.includes(bKey) && !stored.includes(dKey));
    const parsedStore = JSON.parse(stored);
    assert.equal(parsedStore.version, 2);
    assert.ok(parsedStore.users.some((u) => u.id === userA.id && u.revoked_at));
    assert.ok(parsedStore.keys.every((k) => typeof k.user_id === "string" && k.user_id));

    // --- static UI markers ---
    r = await req(adminBase, "GET", "/");
    assert.ok(r.text.includes('id="create-user"') && r.text.includes('id="users-body"') && r.text.includes('id="key-user"'));
    r = await req(adminBase, "GET", "/admin.js");
    assert.ok(r.text.includes("/api/users") && r.text.includes("revokeUser") && r.text.includes("user_create"));
    await req(adminBase, "POST", "/api/logout", { headers: adminPost, body: {} });
  } finally {
    await Promise.all([admin, api1, api2].map((s) => new Promise((resolve) => s.close(resolve))));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
