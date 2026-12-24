"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { IpRateLimiter } = require("../src/ip_rate_limiter");

test("IP rate limiter enforces a rolling window and releases quota after expiry", () => {
  let now = 1000;
  const limiter = new IpRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  assert.equal(limiter.check("127.0.0.1").remaining, 0);
  const blocked = limiter.check("127.0.0.1");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterMs, 1000);
  assert.equal(limiter.check("127.0.0.2").allowed, true, "different IP has an independent quota");
  now += 1001;
  assert.equal(limiter.check("127.0.0.1").allowed, true);
});

test("IP rate limiter can be disabled with limit zero", () => {
  const limiter = new IpRateLimiter({ limit: 0 });
  assert.equal(limiter.check("127.0.0.1").allowed, true);
  assert.equal(limiter.check("127.0.0.1").limited, false);
});
