"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { ApiKeyStore } = require("../src/api_keys.js");
const { KeyBilling } = require("../src/key_billing.js");
const { createAdminServer } = require("../admin/server.js");
const { createDataApiServer } = require("../api/server.js");

test("key plans attach quota metadata and payment issuance is idempotent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-key-billing-"));
  try {
    const store = new ApiKeyStore(path.join(dir, "keys.json"));
    const billing = new KeyBilling({ store, filePath: path.join(dir, "orders.json"), secret: "test-secret" });
    const manual = billing.issueManual({ plan: "professional", label: "研究" });
    assert.equal(manual.item.plan, "professional");
    assert.equal(manual.item.quota_total, 500000);
    assert.equal(store.authenticate(manual.key).daily_limit, 500000);
    const body = { order_id: "NP-123456", plan: "trial", status: "paid", contact: "test" };
    const sig = crypto.createHmac("sha256", "test-secret").update(JSON.stringify(body)).digest("hex");
    assert.equal(billing.verify(body, sig), true);
    const first = billing.issuePayment(body);
    const second = billing.issuePayment(body);
    assert.equal(first.idempotent, false);
    assert.equal(second.idempotent, true);
    assert.equal(store.list().filter((x) => x.plan === "trial").length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("pending orders support payment issuance, summary, and refund lifecycle", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-order-lifecycle-"));
  try {
    const store = new ApiKeyStore(path.join(dir, "keys.json"));
    const billing = new KeyBilling({ store, filePath: path.join(dir, "orders.json"), secret: "secret" });
    const pending = billing.createPending({ order_id: "NP-PENDING-1", plan: "standard", contact: "buyer@example.test" });
    assert.equal(pending.status, "pending");
    assert.equal(pending.key, null);
    assert.equal(billing.summary().pending_orders, 1);
    const issued = billing.issuePayment({ order_id: "NP-PENDING-1", plan: "standard", status: "paid", payment_provider: "testpay", payment_reference: "tx-1" });
    assert.equal(issued.idempotent, false);
    assert.match(issued.key, /^afk_/);
    assert.equal(billing.getOrder("NP-PENDING-1").status, "paid");
    assert.equal(billing.getOrder("NP-PENDING-1").contact, "buyer@example.test");
    assert.equal(billing.summary().issued_orders, 1);
    const refunded = billing.refundOrder("NP-PENDING-1");
    assert.equal(refunded.status, "refunded");
    assert.equal(store.authenticate(issued.key), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("admin endpoints issue manual keys and accept signed payment callbacks", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-billing-"));
  const server = createAdminServer({ password: "billing-pass", dataDir: path.join(dir, "data"), keysFile: path.join(dir, "keys.json"), ordersFile: path.join(dir, "orders.json"), paymentWebhookSecret: "webhook-secret" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let response = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "billing-pass" }) });
    const cookie = response.headers.get("set-cookie").split(";")[0];
    const login = await response.json();
    const headers = { "content-type": "application/json", Cookie: cookie, "X-CSRF-Token": login.csrf_token };
    response = await fetch(`${base}/api/keys/issue`, { method: "POST", headers, body: JSON.stringify({ plan: "standard", label: "手动", order_id: "MAN-TEST-1" }) });
    let payload = await response.json();
    assert.equal(response.status, 200); assert.equal(payload.item.plan, "standard"); assert.equal(payload.order_id, "MAN-TEST-1"); assert.match(payload.key, /^afk_/);
    response = await fetch(`${base}/api/orders`, { headers });
    payload = await response.json();
    assert.equal(response.status, 200); assert.ok(payload.items.some((o) => o.order_id === "MAN-TEST-1" && o.key.id === payload.items.find((x) => x.order_id === "MAN-TEST-1").key.id));
    const body = JSON.stringify({ order_id: "NP-webhook-1", plan: "trial", status: "paid" });
    const signature = crypto.createHmac("sha256", "webhook-secret").update(body).digest("hex");
    response = await fetch(`${base}/api/billing/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-payment-signature": signature }, body });
    payload = await response.json();
    assert.equal(response.status, 200); assert.equal(payload.item.plan, "trial"); assert.match(payload.key, /^afk_/);
    response = await fetch(`${base}/api/billing/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-payment-signature": signature }, body });
    payload = await response.json();
    assert.equal(response.status, 200); assert.equal(payload.idempotent, true); assert.equal(payload.key, undefined);
    response = await fetch(`${base}/api/orders/revoke`, { method: "POST", headers, body: JSON.stringify({ order_id: "MAN-TEST-1" }) });
    payload = await response.json();
    assert.equal(response.status, 200); assert.equal(payload.order.status, "revoked");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("API enforces the key tier RPM limit", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-key-rate-"));
  const store = new ApiKeyStore(path.join(dir, "keys.json"));
  const created = store.create("limited", "", [], { plan: "free", rate_limit_per_minute: 2 });
  const server = createDataApiServer({ host: "127.0.0.1", requireKey: true, keysFile: path.join(dir, "keys.json"), dataDir: path.join(dir, "data"), quotaFile: path.join(dir, "quota.jsonl"), rateLimitPerMinute: 0 });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/v1/catalog`;
    for (let i = 0; i < 2; i++) assert.equal((await fetch(url, { headers: { "X-API-Key": created.key } })).status, 200);
    const limited = await fetch(url, { headers: { "X-API-Key": created.key } });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, "KEY_RATE_LIMITED");
  } finally { await new Promise((resolve) => server.close(resolve)); fs.rmSync(dir, { recursive: true, force: true }); }
});
