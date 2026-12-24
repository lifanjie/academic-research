"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DailyQuota } = require("../src/daily_quota");
test("DailyQuota: persists per-principal daily usage and blocks at limit", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-quota-"));
  let now = Date.parse("2026-12-24T10:00:00Z");
  try {
    const file = path.join(dir, "quota.jsonl");
    const quota = new DailyQuota({ filePath: file, limit: 2, now: () => now });
    assert.equal(quota.check("key_a").allowed, true);
    assert.equal(quota.check("key_a").remaining, 0);
    assert.equal(quota.check("key_a").allowed, false);
    assert.equal(quota.check("key_b").allowed, true);
    const reloaded = new DailyQuota({ filePath: file, limit: 2, now: () => now });
    assert.equal(reloaded.check("key_a").allowed, false);
    now += 86400000;
    assert.equal(reloaded.check("key_a").allowed, true);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
