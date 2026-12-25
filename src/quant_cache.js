"use strict";

const crypto = require("crypto");

class QuantReadCache {
  constructor({ maxEntries = 256, ttlMs = 300000 } = {}) {
    this.maxEntries = Math.max(1, Number(maxEntries) || 256);
    this.ttlMs = Math.max(1, Number(ttlMs) || 300000);
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
  }
  key(input) { return crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex"); }
  get(input, now = Date.now()) {
    const key = this.key(input); const item = this.map.get(key);
    if (!item || item.expiresAt <= now) { if (item) this.map.delete(key); this.misses++; return null; }
    this.map.delete(key); this.map.set(key, item); this.hits++; return item.value;
  }
  set(input, value, now = Date.now()) {
    const key = this.key(input); this.map.delete(key); this.map.set(key, { value, expiresAt: now + this.ttlMs });
    while (this.map.size > this.maxEntries) this.map.delete(this.map.keys().next().value);
    return value;
  }
  stats() { return { entries: this.map.size, max_entries: this.maxEntries, ttl_ms: this.ttlMs, hits: this.hits, misses: this.misses }; }
}

module.exports = { QuantReadCache };
