"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getKeyPlan, listKeyPlans } = require("./key_plans.js");

function sleepMs(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { const end = Date.now() + ms; while (Date.now() < end) {} }
}

class KeyBilling {
  constructor(options) {
    const o = options || {};
    this.store = o.store;
    this.filePath = path.resolve(o.filePath || path.join(process.cwd(), "logs", "key_orders.json"));
    this.secret = String(o.secret || process.env.ACADEMIC_PAYMENT_WEBHOOK_SECRET || "");
  }
  plans() { return listKeyPlans(); }
  _validateOrderId(raw, required) {
    const id = String(raw || "").trim();
    if (!id && !required) return `ORD-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    if (!id || !/^[A-Za-z0-9_.-]{4,100}$/.test(id)) throw new Error("缺少或不合法的 order_id");
    return id;
  }
  _cleanContact(raw) {
    return String(raw || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  }
  _read() { try { return JSON.parse(fs.readFileSync(this.filePath, "utf8")); } catch (e) { if (e.code === "ENOENT") return { version: 1, orders: {} }; throw e; } }
  _write(v) { fs.mkdirSync(path.dirname(this.filePath), { recursive: true }); const tmp = `${this.filePath}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(v, null, 2), { mode: 0o600 }); fs.renameSync(tmp, this.filePath); }
  _withOrderLock(fn) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const lock = `${this.filePath}.lock`; const started = Date.now();
    while (true) {
      try { fs.mkdirSync(lock); break; } catch (e) {
        if (!e || e.code !== "EEXIST") throw e;
        try { if (Date.now() - fs.statSync(lock).mtimeMs > 15000) fs.rmdirSync(lock); } catch (ignored) {}
        if (Date.now() - started > 5000) throw new Error("支付订单存储正被其他进程占用，请稍后重试");
        sleepMs(10);
      }
    }
    try { return fn(); } finally { try { fs.rmdirSync(lock); } catch (e) {} }
  }
  _signature(body, raw) { return crypto.createHmac("sha256", this.secret).update(raw === undefined ? JSON.stringify(body) : raw).digest("hex"); }
  verify(body, signature, raw) {
    if (!this.secret || typeof signature !== "string") return false;
    const expected = this._signature(body, raw);
    return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  }
  issueManual(input) {
    const x = input || {}; const plan = getKeyPlan(x.plan || "free");
    const orderId = this._validateOrderId(x.order_id || `MAN-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, true);
    return this._issueOrder({ ...x, order_id: orderId }, plan, "manual", false);
  }
  createPending(input) {
    const x = input || {}; const plan = getKeyPlan(x.plan || "");
    const orderId = this._validateOrderId(x.order_id, false);
    return this._withOrderLock(() => {
      const db = this._read(); if (!db.orders || typeof db.orders !== "object") db.orders = {};
      if (db.orders[orderId]) throw new Error(`订单号已存在：${orderId}`);
      const order = {
        order_id: orderId, source: x.source || "manual", status: "pending", plan: plan.id,
        amount_cents: plan.price_cents, key_id: null, key_prefix: null,
        created_at: new Date().toISOString(), issued_at: null, contact: this._cleanContact(x.contact),
        label: String(x.label || `${plan.name} · ${orderId}`).slice(0, 60), user_id: x.user_id || null,
        payment_provider: String(x.payment_provider || "").slice(0, 40), payment_reference: String(x.payment_reference || "").slice(0, 120),
      };
      db.orders[orderId] = order; this._write(db); return this._publicOrder(order, null);
    });
  }
  issuePayment(input) {
    const x = input || {}; const orderId = String(x.order_id || "").trim();
    if (!orderId || !/^[A-Za-z0-9_.-]{4,100}$/.test(orderId)) throw new Error("缺少或不合法的 order_id");
    const plan = getKeyPlan(x.plan || "");
    return this._issueOrder(x, plan, "payment", true);
  }
  _issueOrder(input, plan, source, idempotent) {
    const x = input || {}; const orderId = String(x.order_id || "").trim();
    if (!orderId || !/^[A-Za-z0-9_.-]{4,100}$/.test(orderId)) throw new Error("缺少或不合法的 order_id");
    return this._withOrderLock(() => {
      const db = this._read();
      if (!db.orders || typeof db.orders !== "object") db.orders = {};
      if (db.orders[orderId]) {
        const existing = db.orders[orderId];
        if (existing.plan && existing.plan !== plan.id) throw new Error(`订单号已绑定其他套餐：${orderId}`);
        if (["cancelled", "refunded", "failed"].includes(existing.status)) throw new Error(`订单状态不允许发放 key：${existing.status}`);
        if (existing.key_id) {
          if (idempotent) return { ...existing, idempotent: true };
          throw new Error(`订单号已存在：${orderId}`);
        }
        if (!idempotent) throw new Error(`订单号已存在：${orderId}`);
        const created = this.store.create(existing.label || `${plan.name} · ${orderId}`, existing.user_id || "", x.allowed_ips, { plan: plan.id, expires_at: x.expires_at, order_id: orderId });
        existing.source = source; existing.status = "paid"; existing.key_id = created.item.id; existing.key_prefix = created.item.prefix;
        existing.issued_at = new Date().toISOString(); existing.contact = existing.contact || this._cleanContact(x.contact);
        existing.payment_provider = existing.payment_provider || String(x.payment_provider || "").slice(0, 40);
        existing.payment_reference = existing.payment_reference || String(x.payment_reference || "").slice(0, 120);
        this._write(db);
        return { ...existing, key: created.key, item: created.item, idempotent: false };
      }
      const created = this.store.create(x.label || `${plan.name} · ${orderId}`, x.user_id || "", x.allowed_ips, { plan: plan.id, expires_at: x.expires_at, order_id: orderId });
      const now = new Date().toISOString();
      const order = { order_id: orderId, source, status: "paid", plan: plan.id, amount_cents: plan.price_cents, key_id: created.item.id, key_prefix: created.item.prefix, created_at: now, issued_at: now, contact: this._cleanContact(x.contact), label: created.item.label, user_id: created.item.user_id, payment_provider: String(x.payment_provider || "").slice(0, 40), payment_reference: String(x.payment_reference || "").slice(0, 120) };
      db.orders[orderId] = order; this._write(db);
      return { ...order, key: created.key, item: created.item, idempotent: false };
    });
  }
  _publicOrder(order, key) {
    const k = key || null;
    let status = order.status || "paid";
    if (["refunded", "cancelled", "failed"].includes(status)) status = order.status;
    else if (k && k.revoked_at) status = "revoked";
    else if (k && k.expires_at && Date.parse(k.expires_at) <= Date.now()) status = "expired";
    return { ...order, status, key: k ? { id: k.id, prefix: k.prefix, label: k.label, plan: k.plan, user_id: k.user_id, user_name: k.user_name, created_at: k.created_at, use_count: k.use_count, revoked_at: k.revoked_at, expires_at: k.expires_at } : null };
  }
  listOrders(filters) {
    const f = filters || {}; const db = this._read(); const keys = new Map(this.store.list().map((k) => [k.id, k]));
    return Object.values(db.orders || {}).map((o) => this._publicOrder(o, keys.get(o.key_id))).filter((o) => {
      if (f.order_id && o.order_id !== f.order_id) return false;
      if (f.status && o.status !== f.status) return false;
      if (f.plan && o.plan !== f.plan) return false;
      if (f.source && o.source !== f.source) return false;
      if (f.contact && !String(o.contact || "").toLowerCase().includes(String(f.contact).toLowerCase())) return false;
      if (f.q && ![o.order_id, o.contact, o.label, o.key_prefix, o.payment_reference].some((v) => String(v || "").toLowerCase().includes(String(f.q).toLowerCase()))) return false;
      if (f.since && String(o.created_at || o.issued_at || "") < String(f.since)) return false;
      if (f.until && String(o.created_at || o.issued_at || "") > String(f.until)) return false;
      return true;
    }).sort((a, b) => String(b.issued_at || "").localeCompare(String(a.issued_at || "")));
  }
  queryOrders(filters) {
    const f = filters || {}; const all = this.listOrders(f);
    const limit = Math.min(200, Math.max(1, Number.isInteger(Number(f.limit)) ? Number(f.limit) : 50));
    const offset = Math.max(0, Number.isInteger(Number(f.offset)) ? Number(f.offset) : 0);
    return { items: all.slice(offset, offset + limit), total: all.length, limit, offset, has_more: offset + limit < all.length };
  }
  summary() {
    const orders = this.listOrders(); const byPlan = {}; let revenue = 0;
    for (const o of orders) {
      byPlan[o.plan] = (byPlan[o.plan] || 0) + 1;
      if (["paid", "active", "issued"].includes(o.status)) revenue += Number(o.amount_cents) || 0;
    }
    return {
      total_orders: orders.length,
      pending_orders: orders.filter((o) => o.status === "pending").length,
      issued_orders: orders.filter((o) => ["paid", "active", "issued"].includes(o.status)).length,
      revoked_orders: orders.filter((o) => ["revoked", "refunded", "cancelled"].includes(o.status)).length,
      revenue_cents: revenue,
      by_plan: byPlan,
      generated_at: new Date().toISOString(),
    };
  }
  getOrder(orderId) { return this.listOrders({ order_id: String(orderId || "").trim() })[0] || null; }
  revokeOrder(orderId) {
    const id = String(orderId || "").trim();
    return this._withOrderLock(() => {
      const db = this._read(); const order = db.orders && db.orders[id];
      if (!order) return null;
      if (order.key_id) this.store.revoke(order.key_id);
      order.status = "revoked"; order.revoked_at = order.revoked_at || new Date().toISOString();
      this._write(db);
      return this._publicOrder(order, this.store.list().find((k) => k.id === order.key_id));
    });
  }
  refundOrder(orderId) {
    const id = String(orderId || "").trim();
    return this._withOrderLock(() => {
      const db = this._read(); const order = db.orders && db.orders[id];
      if (!order) return null;
      if (order.key_id) this.store.revoke(order.key_id);
      order.status = "refunded"; order.refunded_at = order.refunded_at || new Date().toISOString();
      this._write(db); return this._publicOrder(order, this.store.list().find((k) => k.id === order.key_id));
    });
  }
  setStatus(orderId, status) {
    const allowed = new Set(["pending", "paid", "cancelled", "failed"]); const next = String(status || "").trim().toLowerCase();
    if (!allowed.has(next)) throw new Error("不支持的订单状态");
    const id = String(orderId || "").trim();
    return this._withOrderLock(() => {
      const db = this._read(); const order = db.orders && db.orders[id]; if (!order) return null;
      if (order.key_id && next !== "paid") throw new Error("已发放 key 的订单只能通过撤销或退款处理");
      order.status = next; order.updated_at = new Date().toISOString(); this._write(db);
      return this._publicOrder(order, this.store.list().find((k) => k.id === order.key_id));
    });
  }
}
module.exports = { KeyBilling };
