"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { QuantReadCache } = require("../src/quant_cache");
test("quant read cache preserves key semantics and quota", () => {
  const cache = new QuantReadCache({ maxEntries: 1, ttlMs: 10 });
  cache.set({ q: 1 }, { value: 1 }, 0);
  assert.deepEqual(cache.get({ q: 1 }, 5), { value: 1 });
  cache.set({ q: 2 }, { value: 2 }, 5);
  assert.equal(cache.get({ q: 1 }, 6), null);
  assert.equal(cache.get({ q: 2 }, 20), null);
  assert.equal(cache.stats().entries, 0);
});
