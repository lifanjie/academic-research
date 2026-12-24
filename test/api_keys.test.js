"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const { ApiKeyStore } = require("../src/api_keys.js");

test("ApiKeyStore: high-entropy key, hash-only storage, authenticate, usage tracking, revoke, reload", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-unit-"));
  const file = path.join(dir, "logs", "api_keys.json");
  try {
    const store = new ApiKeyStore(file);
    assert.deepEqual(store.list(), []);
    assert.equal(store.authenticate("afk_too-short"), null);
    assert.equal(store.authenticate("not-a-key-but-long-enough-string"), null);

    const a = store.create("  研究平台  同步 ");
    assert.match(a.key, /^afk_[A-Za-z0-9_-]{30,}$/);
    assert.equal(a.item.label, "研究平台 同步");
    assert.equal(a.item.prefix, a.key.slice(0, 12));
    assert.equal(a.item.status, "active");
    assert.ok(!("hash" in a.item) && !("key" in a.item));

    const raw = fs.readFileSync(file, "utf8");
    assert.ok(!raw.includes(a.key), "plaintext key must never be stored");
    const digest = crypto.createHash("sha256").update(a.key).digest("hex");
    assert.ok(raw.includes(digest), "only the sha256 digest is stored");
    assert.equal(JSON.parse(raw).keys.length, 1);

    const principal = store.authenticate(a.key);
    assert.ok(principal);
    assert.equal(principal.id, a.item.id);
    assert.equal(principal.label, "研究平台 同步");
    assert.equal(store.authenticate(a.key + "x"), null);
    assert.equal(store.authenticate(a.key.slice(0, -1)), null);

    store.flush();
    const reloaded = new ApiKeyStore(file);
    const item = reloaded.list().find((k) => k.id === a.item.id);
    assert.equal(item.use_count, 1);
    assert.ok(item.last_used_at);

    const b = reloaded.create("second");
    assert.notEqual(a.key, b.key);
    assert.equal(reloaded.list().length, 2);

    const revoked = reloaded.revoke(a.item.id);
    assert.equal(revoked.status, "revoked");
    assert.ok(revoked.revoked_at);
    assert.equal(reloaded.authenticate(a.key), null, "revoked key is rejected immediately");
    assert.ok(reloaded.authenticate(b.key), "other keys stay valid");
    assert.equal(reloaded.revoke("key_does_not_exist"), null);
    // Idempotent revoke keeps original timestamp.
    assert.equal(reloaded.revoke(a.item.id).revoked_at, revoked.revoked_at);

    const store2 = new ApiKeyStore(file);
    assert.equal(store2.authenticate(a.key), null, "revocation is visible to a fresh store instance");
    assert.ok(store2.authenticate(b.key));

    assert.equal(store2.create("").item.label, "未命名服务");
    assert.equal(store2.create("x".repeat(80)).item.label.length, 60);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ApiKeyStore: corrupt key file fails closed (no key accepted, management errors, file untouched)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-corrupt-"));
  const file = path.join(dir, "api_keys.json");
  try {
    const good = new ApiKeyStore(file);
    const created = good.create("valid");
    fs.writeFileSync(file, "{not valid json", "utf8");
    const broken = new ApiKeyStore(file);
    assert.equal(broken.authenticate(created.key), null);
    assert.throws(() => broken.list(), /fail-closed|无法解析/);
    assert.throws(() => broken.create("x"), /fail-closed|无法解析/);
    assert.throws(() => broken.revoke(created.item.id), /fail-closed|无法解析/);
    assert.equal(fs.readFileSync(file, "utf8"), "{not valid json", "corrupt file must not be silently rebuilt");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ApiKeyStore: cross-instance refresh, revocation wins over concurrent usage flush, usage deltas merge without lost updates", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-mp-"));
  const file = path.join(dir, "logs", "api_keys.json");
  try {
    const admin = new ApiKeyStore(file);   // writer (e.g. 8766 admin)
    const workerA = new ApiKeyStore(file); // reader (e.g. 8787 worker 1)
    const workerB = new ApiKeyStore(file); // reader (e.g. 8787 worker 2)

    const k1 = admin.create("服务一");
    assert.ok(workerA.authenticate(k1.key), "worker loaded before later keys still accepts the key");
    const k2 = admin.create("服务二"); // rewrites file; workers must refresh by stamp
    assert.ok(workerA.authenticate(k2.key), "workerA sees newly created key without restart");
    assert.ok(workerB.authenticate(k1.key));
    assert.ok(workerB.authenticate(k1.key));
    assert.ok(workerB.authenticate(k1.key)); // workerB pending usage for k1 = 3

    // Revoke k1 while workers still hold pending usage for it.
    const revoked = admin.revoke(k1.item.id);
    assert.equal(revoked.status, "revoked");
    assert.equal(workerA.authenticate(k1.key), null, "revocation visible to workerA immediately after refresh");
    assert.equal(workerB.authenticate(k1.key), null, "revocation visible to workerB immediately after refresh");

    // Flush workers' pending usage: must merge into the current file and never un-revoke k1 or drop k2.
    workerA.flush();
    workerB.flush();
    assert.equal(fs.existsSync(file + ".lock"), false, "lock directory cleaned up");
    const fresh = new ApiKeyStore(file);
    const items = fresh.list();
    const i1 = items.find((x) => x.id === k1.item.id);
    const i2 = items.find((x) => x.id === k2.item.id);
    assert.equal(i1.status, "revoked");
    assert.ok(i1.revoked_at);
    assert.equal(i2.status, "active");
    assert.equal(i1.use_count, 4, "workerA's 1 + workerB's 3 usages are merged");
    assert.equal(i2.use_count, 1);
    assert.equal(fresh.authenticate(k1.key), null);
    assert.ok(fresh.authenticate(k2.key));

    // Two stale instances creating keys sequentially must not lose each other's key.
    const k3 = workerA.create("三");
    const k4 = workerB.create("四");
    const all = new ApiKeyStore(file).list();
    assert.ok(all.some((x) => x.id === k3.item.id), "workerA's key kept");
    assert.ok(all.some((x) => x.id === k4.item.id), "workerB's key kept after locking+reload");
    assert.equal(all.length, 4);
    assert.equal(fs.existsSync(file + ".lock"), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ApiKeyStore: multi-user registry, multiple keys per user, user/key revocation isolation, legacy v1 migration", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-users-"));
  const file = path.join(dir, "logs", "api_keys.json");
  try {
    // Legacy v1 file: no users array, key has no user_id -> belongs to virtual 默认用户.
    const legacyRaw = "afk_" + "A".repeat(32);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      version: 1,
      keys: [{ id: "key_legacy", label: "旧 key", prefix: legacyRaw.slice(0, 12), hash: crypto.createHash("sha256").update(legacyRaw).digest("hex"), created_at: "2026-12-19T00:00:00.000Z", last_used_at: null, use_count: 0, revoked_at: null }],
    }), "utf8");
    const store = new ApiKeyStore(file);
    const legacyAuth = store.authenticate(legacyRaw);
    assert.ok(legacyAuth);
    assert.equal(legacyAuth.user_id, "usr_default");
    assert.equal(legacyAuth.user_name, "默认用户");
    let users = store.listUsers();
    assert.ok(users.some((u) => u.id === "usr_default" && u.active_key_count === 1));
    let keys = store.list();
    assert.equal(keys[0].user_id, "usr_default");
    assert.equal(keys[0].user_name, "默认用户");

    // Users registry.
    const ua = store.createUser("研究平台 A", "团队 A");
    const ub = store.createUser("张三", "个人");
    assert.match(ua.id, /^usr_/);
    assert.equal(ua.status, "active");
    assert.equal(ub.name, "张三");
    assert.throws(() => store.createUser("研究平台 A"), /已存在/);
    const uab = store.createUser("Research B", "");
    assert.notEqual(uab.id, ua.id);
    assert.throws(() => store.createUser("research b"), /已存在/);
    assert.throws(() => store.createUser("   "), /不能为空/);
    assert.throws(() => store.createUser("默认用户"), /保留名称/);
    assert.equal(store.listUsers().length, 4, "默认用户 + 3 real users (duplicate names rejected)");

    // Multiple keys per user.
    const a1 = store.create("A-主key", ua.id);
    const a2 = store.create("A-备用key", ua.id);
    const b1 = store.create("B-key", ub.id);
    assert.equal(a1.item.user_id, ua.id);
    assert.equal(a1.item.user_name, "研究平台 A");
    assert.equal(a2.item.user_name, "研究平台 A");
    assert.equal(b1.item.user_name, "张三");
    assert.notEqual(a1.key, a2.key);
    assert.throws(() => store.create("x", "usr_nope"), /不存在/);

    // Usage per user (pending deltas merged into listUsers).
    assert.ok(store.authenticate(a1.key));
    assert.ok(store.authenticate(a2.key));
    assert.ok(store.authenticate(b1.key));
    users = store.listUsers();
    const uaRow = users.find((u) => u.id === ua.id);
    assert.equal(uaRow.key_count, 2);
    assert.equal(uaRow.active_key_count, 2);
    assert.equal(uaRow.use_count, 2);
    assert.ok(uaRow.last_used_at);
    assert.equal(users.find((u) => u.id === ub.id).use_count, 1);

    // Revoke single key: only that key fails; sibling key still valid.
    assert.equal(store.revoke(a1.item.id).status, "revoked");
    assert.equal(store.authenticate(a1.key), null);
    assert.ok(store.authenticate(a2.key));

    // Revoke user B: all B keys invalid; user marked revoked; cannot create new keys for B.
    const rvB = store.revokeUser(ub.id);
    assert.equal(rvB.user.status, "revoked");
    assert.equal(rvB.revoked_keys, 1);
    assert.equal(store.authenticate(b1.key), null);
    assert.throws(() => store.create("x", ub.id), /已撤销/);
    assert.throws(() => store.createUser("张三"), /已存在/);
    // Idempotent revoke keeps timestamps, revokes 0 more keys.
    const again = store.revokeUser(ub.id);
    assert.equal(again.revoked_keys, 0);
    assert.equal(again.user.revoked_at, rvB.user.revoked_at);
    assert.equal(store.revokeUser("usr_nope"), null);

    // User A still valid; revoke A invalidates remaining key; legacy default key unaffected.
    assert.ok(store.authenticate(a2.key));
    const rvA = store.revokeUser(ua.id);
    assert.equal(rvA.revoked_keys, 1);
    assert.equal(store.authenticate(a2.key), null);
    assert.ok(store.authenticate(legacyRaw));

    // Revoke default user: legacy key invalid; create() without user_id now rejected explicitly.
    const rvD = store.revokeUser("usr_default");
    assert.equal(rvD.revoked_keys, 1);
    assert.equal(rvD.user.id, "usr_default");
    assert.equal(store.authenticate(legacyRaw), null);
    assert.throws(() => store.create("no-user"), /已撤销/);

    // Persisted file v2: users array, user_id on new keys, no plaintext anywhere.
    const rawText = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(rawText);
    assert.equal(parsed.version, 2);
    assert.ok(Array.isArray(parsed.users) && parsed.users.length >= 4);
    assert.ok(parsed.keys.every((k) => typeof k.hash === "string"));
    assert.ok(!rawText.includes(a1.key) && !rawText.includes(a2.key) && !rawText.includes(b1.key));
    assert.ok(parsed.users.some((u) => u.id === ua.id && u.revoked_at));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ApiKeyStore: legacy v1 key is migrated to usr_default on first write (usage flush), without changing its secret", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-migrate-"));
  const file = path.join(dir, "logs", "api_keys.json");
  try {
    const rawKey = "afk_" + "B".repeat(32);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({
      version: 1,
      keys: [{ id: "key_old", label: "旧 key", prefix: rawKey.slice(0, 12), hash: crypto.createHash("sha256").update(rawKey).digest("hex"), created_at: "2026-12-19T00:00:00.000Z", last_used_at: null, use_count: 0, revoked_at: null }],
    }), "utf8");
    const worker = new ApiKeyStore(file);
    assert.ok(worker.authenticate(rawKey));
    assert.equal(worker.list()[0].user_id, "usr_default", "in-memory view maps legacy key to default user");
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).version, 1, "no write on read");
    worker.flush();
    const migrated = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(migrated.version, 2);
    assert.ok(migrated.users.some((u) => u.id === "usr_default" && u.name === "默认用户"));
    assert.equal(migrated.keys[0].user_id, "usr_default");
    assert.equal(migrated.keys[0].use_count, 1);
    assert.equal(migrated.keys[0].hash, crypto.createHash("sha256").update(rawKey).digest("hex"), "hash unchanged");
    assert.ok(!fs.readFileSync(file, "utf8").includes(rawKey));
    const fresh = new ApiKeyStore(file);
    assert.equal(fresh.listUsers().find((u) => u.id === "usr_default").use_count, 1);
    const auth = fresh.authenticate(rawKey);
    assert.equal(auth.user_id, "usr_default");
    assert.equal(fresh.listUsers().find((u) => u.id === "usr_default").use_count, 2, "pending usage included in user summary");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ApiKeyStore: institution IP whitelist is persisted and enforced", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-apikey-ip-"));
  const file = path.join(dir, "keys.json");
  try {
    const store = new ApiKeyStore(file);
    const created = store.create("prod", "", ["203.0.113.10"]);
    assert.equal(store.authenticate(created.key, "203.0.113.10").ip_allowed, true);
    assert.equal(store.authenticate(created.key, "203.0.113.11").ip_allowed, false);
    const item = store.setAllowedIps(created.item.id, ["203.0.113.11"]);
    assert.deepEqual(item.allowed_ips, ["203.0.113.11"]);
    const reloaded = new ApiKeyStore(file);
    assert.equal(reloaded.authenticate(created.key, "203.0.113.10").ip_allowed, false);
    assert.equal(reloaded.authenticate(created.key, "203.0.113.11").ip_allowed, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
