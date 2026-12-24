"use strict";
const fs = require("fs");
const path = require("path");

class DailyQuota {
  constructor(options) {
    const opts = options || {};
    this.filePath = path.resolve(opts.filePath || path.join(process.cwd(), "logs", "api_quota.jsonl"));
    this.limit = Number.isInteger(opts.limit) ? Math.max(0, opts.limit) : 100000;
    this.now = opts.now || (() => Date.now());
    this.counts = new Map();
    this.loaded = false;
    this.offset = 0;
  }
  _day(ms) { return new Date(ms).toISOString().slice(0, 10); }
  _load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      for (const line of raw.split("\n")) {
        try { const row = JSON.parse(line); if (row && row.day && row.key) { const k = `${row.day}|${row.key}`; this.counts.set(k, (this.counts.get(k) || 0) + 1); } } catch (err) { /* ignore malformed rows */ }
      }
      this.offset = Buffer.byteLength(raw);
    } catch (err) { if (err.code !== "ENOENT") throw err; }
  }
  check(key, limitOverride) {
    const effectiveLimit = Number.isInteger(limitOverride) ? Math.max(0, limitOverride) : this.limit;
    if (effectiveLimit <= 0) return { allowed: true, limited: false, limit: effectiveLimit };
    this._load();
    this._sync();
    const now = this.now();
    const day = this._day(now);
    const id = String(key || "unknown");
    const mapKey = `${day}|${id}`;
    const used = this.counts.get(mapKey) || 0;
    const resetAt = Date.parse(`${day}T23:59:59.999Z`) + 1;
    if (used >= effectiveLimit) return { allowed: false, limited: true, limit: effectiveLimit, used, remaining: 0, resetAt };
    this.counts.set(mapKey, used + 1);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const line = `${JSON.stringify({ day, key: id, at: new Date(now).toISOString() })}\n`;
    fs.appendFileSync(this.filePath, line, { encoding: "utf8", mode: 0o600 });
    this.offset += Buffer.byteLength(line);
    return { allowed: true, limited: true, limit: effectiveLimit, used: used + 1, remaining: effectiveLimit - used - 1, resetAt };
  }

  _sync() {
    if (!this.loaded) this._load();
    try {
      const size = fs.statSync(this.filePath).size;
      if (size <= this.offset) return;
      const fd = fs.openSync(this.filePath, "r");
      const buf = Buffer.alloc(size - this.offset);
      fs.readSync(fd, buf, 0, buf.length, this.offset);
      fs.closeSync(fd);
      this.offset = size;
      for (const line of buf.toString("utf8").split("\n")) {
        try { const row = JSON.parse(line); if (row && row.day && row.key) { const k = `${row.day}|${row.key}`; this.counts.set(k, (this.counts.get(k) || 0) + 1); } } catch (err) { /* partial line is retried on next stat change */ }
      }
    } catch (err) { if (err.code !== "ENOENT") throw err; }
  }
}
module.exports = { DailyQuota };
