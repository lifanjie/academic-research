"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { queryArchive, sourceBreakdown, clearArchiveCache } = require("../src/data_access.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

test("archive view cache: empty -> populated -> appended manifest invalidates cache; results equal uncached", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-cache-test-"));
  try {
    clearArchiveCache();
    let r = queryArchive(dataDir, { capability: "quote", latest: true, limit: 500 });
    assert.equal(r.ok, true);
    assert.equal(r.total, 0);
    assert.equal(r.total_all, 0);

    await runAggregate({ dataDir, capability: "quote" });
    r = queryArchive(dataDir, { capability: "quote", latest: true, limit: 500 });
    assert.equal(r.total, 5);
    assert.equal(r.total_all, 5);
    const firstSnapshot = JSON.parse(JSON.stringify(r.items));

    // Second call hits the cache and must be byte-for-byte equivalent in the data fields.
    const cached = queryArchive(dataDir, { capability: "quote", latest: true, limit: 500 });
    assert.deepEqual(cached.items, firstSnapshot);
    assert.equal(cached.archive.updated_at, r.archive.updated_at);

    // Append again (new snapshot) -> manifest is atomically replaced, cache must refresh.
    await runAggregate({ dataDir, capability: "quote" });
    const latest = queryArchive(dataDir, { capability: "quote", latest: true, limit: 500 });
    assert.equal(latest.total, 5, "latest=true dedupes the two snapshots");
    assert.equal(latest.total_all, 10);
    assert.equal(latest.archive.capabilities.quote.total_records, 10);
    const all = queryArchive(dataDir, { capability: "quote", latest: false, limit: 500 });
    assert.equal(all.total, 10);

    // Compare against a cold cache to prove the cache does not change query semantics.
    const cachedItems = JSON.parse(JSON.stringify(all.items));
    clearArchiveCache();
    const cold = queryArchive(dataDir, { capability: "quote", latest: false, limit: 500 });
    assert.equal(cold.total, 10);
    assert.deepEqual(cold.items, cachedItems);

    // sourceBreakdown uses the same view and must also observe the appended snapshot.
    const bd = sourceBreakdown(dataDir);
    const quote = bd.find((c) => c.capability === "quote");
    assert.ok(quote);
    assert.equal(quote.total_records, 10);
    const synthetic = quote.sources.find((s) => s.source === "synthetic");
    assert.ok(synthetic);
    assert.equal(synthetic.records, 10);
    assert.equal(synthetic.latest_records, 5);

    await runAggregate({ dataDir, capability: "quote" });
    const quoteAfter = sourceBreakdown(dataDir).find((c) => c.capability === "quote");
    assert.equal(quoteAfter.total_records, 15, "cache invalidated after the third aggregate");
    const queryAfter = queryArchive(dataDir, { capability: "quote", latest: true, limit: 500 });
    assert.equal(queryAfter.total, 5);
    assert.equal(queryAfter.total_all, 15);

    // Query for another capability still works while the view is warm.
    const other = queryArchive(dataDir, { capability: "kline", latest: true, limit: 10 });
    assert.equal(other.ok, true);
    assert.equal(other.total, 0);
  } finally {
    clearArchiveCache();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("archive view cache: missing data dir is not created and returns empty result", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-cache-missing-"));
  const dataDir = path.join(root, "missing-data");
  try {
    clearArchiveCache();
    const r = queryArchive(dataDir, { capability: "quote", latest: true });
    assert.equal(r.ok, true);
    assert.equal(r.total, 0);
    assert.equal(r.total_all, 0);
    assert.equal(r.archive.exists, false);
    assert.equal(fs.existsSync(dataDir), false);
  } finally {
    clearArchiveCache();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
