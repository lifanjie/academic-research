"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createDataApiServer } = require("../api/server.js");
const { runAggregate } = require("../tools/academic_data_ops.js");
const { LocalArchive } = require("../src/archive.js");

function rawGet(port, reqPath, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, method: "GET", path: reqPath, headers: headers || {} }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("ETag: archive query returns weak ETag, 304 on If-None-Match, invalidates on manifest change, separate per query/capability", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-etag-"));
  const dataDir = path.join(dir, "data");
  await runAggregate({ dataDir, capability: "quote" });
  await runAggregate({ dataDir, capability: "kline" });
  const server = createDataApiServer({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(dir, "keys.json"), quotaFile: path.join(dir, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 1,
    realtimeGateway: { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({}), coverage: () => ({}) },
    sharedCacheDir: "", providerCacheDir: path.join(dir, "provider-cache"),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const p = "/api/v1/archive?latest=true&limit=5";
    const first = await rawGet(port, p, {});
    assert.equal(first.status, 200);
    const etag = first.headers.etag;
    assert.match(String(etag), /^W\/"[0-9a-f]{24}"$/);
    assert.equal(first.headers["cache-control"], "no-cache");
    assert.equal(JSON.parse(first.body.toString("utf8")).ok, true);

    // exact match -> 304 empty body
    const second = await rawGet(port, p, { "if-none-match": etag });
    assert.equal(second.status, 304);
    assert.equal(second.body.length, 0);
    assert.equal(second.headers.etag, etag);
    assert.equal(second.headers["cache-control"], "no-cache");

    // weak comparison + list form
    const list = await rawGet(port, p, { "if-none-match": `W/"deadbeef", ${etag.replace(/^W\//, "")}` });
    assert.equal(list.status, 304);

    // gzip request with matching ETag still returns 304 without a body
    const gz304 = await rawGet(port, p, { "if-none-match": etag, "accept-encoding": "gzip" });
    assert.equal(gz304.status, 304);
    assert.equal(gz304.body.length, 0);
    assert.equal(gz304.headers["content-encoding"], undefined);

    // 200 gzip response exposes the same weak ETag
    const gz200 = await rawGet(port, p, { "accept-encoding": "gzip" });
    assert.equal(gz200.status, 200);
    assert.equal(gz200.headers.etag, etag);
    assert.equal(gz200.headers["content-encoding"], "gzip");

    // different query parameters -> different ETag, 200
    const other = await rawGet(port, "/api/v1/archive?latest=false&limit=5", { "if-none-match": etag });
    assert.equal(other.status, 200);
    assert.notEqual(other.headers.etag, etag);

    // capability path endpoint has its own ETag and supports 304
    const capPath = "/api/v1/archive/quote?latest=true&limit=5";
    const cap1 = await rawGet(port, capPath, {});
    assert.equal(cap1.status, 200);
    assert.notEqual(cap1.headers.etag, etag);
    const cap2 = await rawGet(port, capPath, { "if-none-match": cap1.headers.etag });
    assert.equal(cap2.status, 304);
    const kline = await rawGet(port, "/api/v1/archive/kline?latest=true&limit=5", { "if-none-match": cap1.headers.etag });
    assert.equal(kline.status, 200);
    assert.notEqual(kline.headers.etag, cap1.headers.etag);

    // manifest change (append) invalidates old ETags -> 200 with a new ETag
    await runAggregate({ dataDir, capability: "quote" });
    const after = await rawGet(port, p, { "if-none-match": etag });
    assert.equal(after.status, 200);
    assert.notEqual(after.headers.etag, etag);
    const allSnapshots = JSON.parse(after.body.toString("utf8"));
    assert.ok(allSnapshots.total_all > 5);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ETag: DuckDB-only archive uses archive.duckdb fingerprint and invalidates after append", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-etag-duckdb-"));
  const dataDir = path.join(dir, "data");
  const archive = new LocalArchive(dataDir, { backend: "duckdb" });
  archive.append("quote", [
    { key: "sh600519|2026-12-15", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-15", close: 1 } },
  ]);
  const server = createDataApiServer({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(dir, "keys.json"), quotaFile: path.join(dir, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 1,
    realtimeGateway: { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({}), coverage: () => ({}) },
    sharedCacheDir: "", providerCacheDir: path.join(dir, "provider-cache"),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const p = "/api/v1/archive?latest=true&limit=5";
    const first = await rawGet(port, p, {});
    assert.equal(first.status, 200);
    const etag = first.headers.etag;
    assert.match(String(etag), /^W\/"[0-9a-f]{24}"$/);
    const firstBody = JSON.parse(first.body.toString("utf8"));
    assert.equal(firstBody.total_all, 1);
    assert.equal(firstBody.meta.read_model.query_mode, "direct-sql");
    const second = await rawGet(port, p, { "if-none-match": etag });
    assert.equal(second.status, 304);
    assert.equal(second.body.length, 0);

    // 查询返回后不应持有 DuckDB 只读句柄；追加成功并改变 archive.duckdb 指纹。
    archive.append("quote", [
      { key: "sh600519|2026-12-14", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-14", close: 2 } },
    ]);
    const after = await rawGet(port, p, { "if-none-match": etag });
    assert.equal(after.status, 200);
    assert.notEqual(after.headers.etag, etag);
    const afterBody = JSON.parse(after.body.toString("utf8"));
    assert.equal(afterBody.total_all, 2);
    assert.equal(afterBody.meta.read_model.query_mode, "direct-sql");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
