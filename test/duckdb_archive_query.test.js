"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { LocalArchive } = require("../src/archive.js");
const { DuckDBArchive } = require("../src/duckdb_archive.js");
const {
  queryArchive, queryArchiveAsync, exportArchive, createExportStream, clearArchiveCache,
  getArchiveMetrics, resetArchiveMetrics,
} = require("../src/data_access.js");
const { verify } = require("../tools/read_model.js");

const OPEN_REF = "licenses/akshare/LICENSE.md";

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix || "ar-duckdb-query-test-"));
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function comparable(res) {
  return {
    ok: res.ok, api_version: res.api_version, capability: res.capability,
    filters: res.filters, total: res.total, total_all: res.total_all,
    offset: res.offset, limit: res.limit, returned: res.returned,
    items: res.items, facets: res.facets, archive: res.archive,
    data_status: res.meta && res.meta.data_status,
  };
}

async function collectChunks(gen) {
  const chunks = [];
  for await (const chunk of gen) chunks.push(chunk);
  return chunks;
}

function seedArchive(dir) {
  const archive = new LocalArchive(dir, { backend: "duckdb" });
  archive.append("quote", [
    { key: "sh600519|2026-12-15", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-15", close: 1, note: "OLD_SNAPSHOT" } },
    { key: "sh600519|2026-12-15", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-15", close: 2, note: "LATEST_SNAPSHOT" } },
    { key: "sh600519|2026-12-14", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-14", close: 9 } },
    { key: "shared", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { scope: "quote" } },
    { key: "sh600519|2026-12-15", source: "synthetic_b", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-15", close: 3 } },
    { key: "sz000001|2026-12-15", source: "akshare", authorization: "open-licensed", authorization_ref: OPEN_REF, data_status: "open-licensed", value: { symbol: "SZ000001", close: 11 } },
  ], { batch_id: "fixture-quote" });
  archive.append("kline", [
    { key: "sh600519|2026-12-15", source: "akshare", authorization: "open-licensed", authorization_ref: OPEN_REF, data_status: "open-licensed", value: { ticker: "sh600519", close: 1500 } },
    { key: "sh600519|2026-12-14", source: "akshare", authorization: "open-licensed", authorization_ref: OPEN_REF, data_status: "open-licensed", value: { ticker: "sh600519", close: 1490 } },
    // 与 quote 的 shared 同 source/key：无 capability 的 latest 去重应取 kline（后者序数更大）。
    { key: "shared", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { scope: "kline" } },
  ], { batch_id: "fixture-kline" });
  return archive;
}

test("primary DuckDB direct SQL equals queryArchive across filters/latest/paging/facets", async () => {
  const dir = tmpDir();
  try {
    seedArchive(dir);
    clearArchiveCache();
    resetArchiveMetrics();
    const queries = [
      { latest: true, limit: 100 },
      { latest: false, limit: 100 },
      { latest: true, limit: 2, offset: 1, order: "asc" },
      { latest: false, capability: "quote", order: "desc", limit: 100 },
      { capability: "quote", latest: true, limit: 100 },
      { capability: "quote", latest: true, source: "synthetic_a", limit: 100 },
      { capability: "quote", latest: true, data_status: "sample", limit: 100 },
      { capability: "quote", latest: true, authorization: "synthetic", limit: 100 },
      { latest: true, authorization: "open-licensed", limit: 100 },
      { latest: true, q: "SH600519", limit: 100 },
      { latest: true, q: "LATEST_SNAPSHOT", limit: 100 },
      { latest: true, q: "no-such-keyword-xyz", limit: 10 },
      { latest: false, source: "no-such-source", limit: 10 },
      { latest: true, limit: 10, offset: 1000000 },
      { capability: "kline", latest: true, limit: 100 },
      { capability: "quote", latest: true, q: "sh600519", order: "asc", limit: 1, offset: 1 },
    ];
    for (const q of queries) {
      const expected = queryArchive(dir, q);
      const actual = await queryArchiveAsync(dir, q);
      assert.deepEqual(comparable(actual), comparable(expected), `parity failed for ${JSON.stringify(q)}`);
      assert.equal(actual.meta.read_model.engine, "duckdb");
      assert.equal(actual.meta.read_model.query_mode, "direct-sql");
      assert.equal(actual.meta.read_model.storage, "primary-archive");
    }
    // latest 同一 source+key 的两条同时间快照取批内后者；跨 capability 时取序数更大的 kline。
    let res = await queryArchiveAsync(dir, { capability: "quote", latest: true, limit: 100 });
    assert.equal(res.total, 5);
    assert.equal(res.items.find((x) => x.key === "sh600519|2026-12-15" && x.source === "synthetic_a").value.close, 2);
    res = await queryArchiveAsync(dir, { latest: true, limit: 100 });
    const shared = res.items.find((x) => x.key === "shared" && x.source === "synthetic_a");
    assert.equal(shared.capability, "kline");
    assert.equal(shared.value.scope, "kline");
    // 结果缓存确实命中，但不持有数据库连接。
    const before = getArchiveMetrics();
    assert.ok(before.sql_queries >= queries.length);
    assert.ok(before.sql_cache_hits >= 2);
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("primary DuckDB query path is read-only, does not block writers, and invalidates on append", async () => {
  const dir = tmpDir();
  try {
    const archive = seedArchive(dir);
    const dbPath = path.join(dir, "archive.duckdb");
    clearArchiveCache();
    const hashBefore = sha256(dbPath);
    const stBefore = fs.statSync(dbPath, { bigint: true });
    let res = await queryArchiveAsync(dir, { capability: "quote", latest: true, limit: 100 });
    assert.equal(res.total, 5);
    const stAfter = fs.statSync(dbPath, { bigint: true });
    assert.equal(sha256(dbPath), hashBefore, "query must not change archive bytes");
    assert.equal(stAfter.size, stBefore.size);
    assert.equal(stAfter.mtimeNs, stBefore.mtimeNs);
    assert.equal(getArchiveMetrics().sql_readers_active, 0, "no DuckDB handle may stay open after query");

    // stats/read 的 worker 也必须是只读打开，不能改变文件内容。
    const worker = new DuckDBArchive(dir, { readOnly: true });
    worker.stats();
    worker.read("quote");
    assert.equal(sha256(dbPath), hashBefore, "read-only worker must not change archive bytes");

    // 直接 SQL 查询关闭连接后，其他进程（这里由 worker 模拟）仍可追加，不会被常驻只读句柄锁死。
    archive.append("quote", [
      { key: "after-append", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { close: 99 } },
    ], { batch_id: "fixture-append" });
    // 同一查询键也不得命中旧结果：stat 指纹变化后必须重新读取。
    res = await queryArchiveAsync(dir, { capability: "quote", latest: true, limit: 100 });
    assert.equal(res.total, 6);
    assert.ok(res.items.some((x) => x.key === "after-append"));
    assert.equal(res.total_all, 7);
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("primary DuckDB direct SQL supports concurrent readers and verify covers every capability", async () => {
  const dir = tmpDir();
  const modelDir = path.join(dir, ".cache", "readmodel");
  try {
    seedArchive(dir);
    clearArchiveCache();
    const queries = Array.from({ length: 16 }, (_, i) => ({
      latest: true, limit: 2, offset: i % 5, q: i % 2 ? "600519" : "shared",
    }));
    const actual = await Promise.all(queries.map((q) => queryArchiveAsync(dir, q)));
    for (let i = 0; i < queries.length; i++) {
      assert.deepEqual(comparable(actual[i]), comparable(queryArchive(dir, queries[i])));
      assert.equal(actual[i].meta.read_model.query_mode, "direct-sql");
    }
    assert.equal(getArchiveMetrics().sql_readers_active, 0);

    const v = await verify({ dataDir: dir, modelDir, allCaps: true });
    assert.equal(v.ok, true, JSON.stringify(v.failure_details || v.error));
    assert.equal(v.primary, true);
    assert.equal(v.failures, 0);
    assert.equal(v.fallbacks, 0);
    assert.ok(v.queries_checked >= 17);
    assert.equal(v.query_modes["direct-sql"], v.queries_checked);
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("primary DuckDB export stream equals sync export for JSONL/CSV, filters, truncation and empty", async () => {
  const dir = tmpDir("ar-duckdb-export-stream-");
  try {
    seedArchive(dir);
    clearArchiveCache();
    const cases = [
      { format: "jsonl", query: { capability: "quote", latest: true } },
      { format: "csv", query: { capability: "quote", latest: true } },
      { format: "jsonl", query: { latest: true, q: "shared", order: "asc" } },
      { format: "csv", query: { latest: true, q: "SH600519" }, maxRows: 2 },
      { format: "jsonl", query: { latest: true }, maxRows: 3 },
      { format: "jsonl", query: { latest: true, q: "no-such-keyword-xyz" } },
      { format: "csv", query: { latest: true, q: "no-such-keyword-xyz" } },
    ];
    for (const c of cases) {
      const expected = exportArchive(dir, c.query, { format: c.format, maxRows: c.maxRows });
      const out = await createExportStream(dir, c.query, { format: c.format, maxRows: c.maxRows });
      assert.equal(out.read_model.engine, "duckdb");
      assert.equal(out.read_model.query_mode, "direct-sql-stream");
      assert.equal(out.total, expected.total);
      assert.equal(out.count, expected.count);
      assert.equal(out.truncated, expected.truncated);
      assert.equal(out.contentType, expected.contentType);
      const chunks = await collectChunks(out.chunks);
      assert.equal(chunks.join(""), expected.body, `stream body differs for ${JSON.stringify(c)}`);
      assert.equal(getArchiveMetrics().sql_readers_active, 0, "stream lease must be released");
    }
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("primary DuckDB export stream releases its reader on early cancellation and writers still work", async () => {
  const dir = tmpDir("ar-duckdb-export-cancel-");
  try {
    const archive = new LocalArchive(dir, { backend: "duckdb" });
    const records = [];
    for (let i = 0; i < 600; i++) {
      records.push({
        key: `sh600519|2026-01-${String((i % 28) + 1).padStart(2, "0")}|${i}`,
        source: "synthetic_a", authorization: "synthetic", data_status: "sample",
        value: { date: "2026-01-01", close: 100 + i },
      });
    }
    archive.append("quote", records, { batch_id: "export-cancel-fixture" });
    clearArchiveCache();
    const out = await createExportStream(dir, { capability: "quote", latest: true }, { format: "jsonl" });
    assert.ok(out.count > 500);
    const iterator = out.chunks[Symbol.asyncIterator]();
    const first = await iterator.next();
    assert.equal(first.done, false);
    assert.ok(first.value.endsWith("\n"));
    assert.equal(getArchiveMetrics().sql_readers_active, 1, "stream reader should be active while paused");
    await iterator.return();
    assert.equal(getArchiveMetrics().sql_readers_active, 0, "early return must close the stream lease");

    archive.append("quote", [{
      key: "after-export-cancel", source: "synthetic_a", authorization: "synthetic",
      data_status: "sample", value: { date: "2026-01-01", close: 1 },
    }], { batch_id: "export-cancel-append" });
    const after = await queryArchiveAsync(dir, { capability: "quote", latest: true, limit: 1, q: "after-export-cancel" });
    assert.equal(after.total, 1);
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
