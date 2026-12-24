"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const zlib = require("node:zlib");
const fs = require("fs");
const os = require("node:os");
const path = require("node:path");

const { LocalArchive } = require("../src/archive.js");
const { exportArchive, createExportStream, clearArchiveCache } = require("../src/data_access.js");
const { createDataApiServer } = require("../api/server.js");

function seedArchive(dataDir, n) {
  const archive = new LocalArchive(dataDir);
  const records = [];
  for (let i = 0; i < n; i++) {
    records.push({
      capability: "quote", key: `sh${String(600000 + (i % 50)).padStart(6, "0")}|2026-01-${String((i % 28) + 1).padStart(2, "0")}|${i}`,
      source: "synthetic", authorization: "synthetic", data_status: "sample",
      value: { code: "sh600000", date: "2026-01-01", close: 100 + i, pad: "x".repeat(20) },
    });
  }
  archive.append("quote", records, { params: { code: "sh600000", limit: 5 } });
}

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

async function collect(gen) {
  const chunks = [];
  for await (const chunk of gen) chunks.push(chunk);
  return chunks;
}

test("export stream: async generator chunks concatenate exactly to exportArchive output (jsonl + csv, multi-page, truncation, empty)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-export-stream-"));
  const dataDir = path.join(dir, "data");
  try {
    clearArchiveCache();
    seedArchive(dataDir, 1200);
    for (const format of ["jsonl", "csv"]) {
      const expected = exportArchive(dataDir, { capability: "quote", latest: true }, { format });
      const info = await createExportStream(dataDir, { capability: "quote", latest: true }, { format });
      assert.equal(info.total, 1200);
      assert.equal(info.count, 1200);
      assert.equal(info.truncated, false);
      assert.equal(info.contentType, expected.contentType);
      const chunks = await collect(info.chunks);
      assert.ok(chunks.length >= 3, `expected header/page chunks (>=3), got ${chunks.length}`);
      assert.equal(chunks.join(""), expected.body, `${format} streamed body equals non-streamed export`);
      if (format === "jsonl") {
        // row-aligned chunks: every chunk must contain whole NDJSON lines ending with newline
        for (const c of chunks) {
          assert.ok(c.endsWith("\n"));
          for (const line of c.split("\n").filter(Boolean)) JSON.parse(line);
        }
      }
    }
    // truncation via maxRows
    const capped = exportArchive(dataDir, { capability: "quote" }, { format: "jsonl", maxRows: 700 });
    const cappedInfo = await createExportStream(dataDir, { capability: "quote" }, { format: "jsonl", maxRows: 700 });
    assert.equal(cappedInfo.total, 1200);
    assert.equal(cappedInfo.count, 700);
    assert.equal(cappedInfo.truncated, true);
    const cappedChunks = await collect(cappedInfo.chunks);
    assert.equal(cappedChunks.join(""), capped.body);
    assert.ok(cappedChunks.length >= 2);
    // empty result
    const emptyInfo = await createExportStream(dataDir, { capability: "quote", q: "no-such-xyz" }, { format: "jsonl" });
    assert.equal(emptyInfo.total, 0);
    assert.equal(emptyInfo.count, 0);
    assert.equal(emptyInfo.truncated, false);
    assert.deepEqual(await collect(emptyInfo.chunks), []);
    const emptyCsv = await createExportStream(dataDir, { capability: "quote", q: "no-such-xyz" }, { format: "csv" });
    assert.deepEqual(await collect(emptyCsv.chunks), ["archived_at,capability,key,source,authorization,authorization_ref,data_status,schema_version,batch_id,params,value\n"]);
  } finally {
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("export stream over HTTP: chunked transfer (no Content-Length), correct headers, identity equals gzip-decompressed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-export-stream-http-"));
  const dataDir = path.join(dir, "data");
  seedArchive(dataDir, 1200);
  const realtimeGateway = { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({}), coverage: () => ({}) };
  const server = createDataApiServer({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(dir, "keys.json"), quotaFile: path.join(dir, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 1,
    realtimeGateway, sharedCacheDir: "", providerCacheDir: path.join(dir, "provider-cache"),
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    for (const format of ["jsonl", "csv"]) {
      const expected = exportArchive(dataDir, { capability: "quote", latest: true }, { format });
      const reqPath = `/api/v1/archive/export?capability=quote&latest=true&format=${format}`;
      const plain = await rawGet(port, reqPath, {});
      assert.equal(plain.status, 200);
      assert.equal(plain.headers["content-length"], undefined, "streaming must not set Content-Length");
      assert.match(String(plain.headers["transfer-encoding"] || ""), /chunked/i);
      assert.equal(plain.headers["x-export-rows"], "1200");
      assert.equal(plain.headers["x-export-truncated"], "false");
      assert.equal(plain.headers["cache-control"], "no-store");
      assert.match(String(plain.headers["content-disposition"] || ""), new RegExp(`attachment; filename="academic-quote-.*\\.${format}"`));
      assert.equal(plain.body.toString("utf8"), expected.body);

      const gz = await rawGet(port, reqPath, { "accept-encoding": "gzip" });
      assert.equal(gz.status, 200);
      assert.equal(gz.headers["content-encoding"], "gzip");
      assert.match(String(gz.headers.vary || ""), /Accept-Encoding/i);
      assert.equal(gz.headers["x-export-rows"], "1200");
      assert.equal(zlib.gunzipSync(gz.body).toString("utf8"), expected.body);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    clearArchiveCache();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
