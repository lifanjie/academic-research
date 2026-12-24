"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { execFileSync } = require("child_process");
const HM = require("../src/history_mirror.js");

const KEY = "test-mirror-key-placeholder";

function startServer() {
  const rows = {
    quote: [
      { source: "akshare", authorization: "open-licensed", data_status: "open-licensed", key: "sh600519|2026-12-18", value: { code: "sh600519", close: 1516.44 } },
      { source: "akshare", authorization: "open-licensed", data_status: "open-licensed", key: "sz000001|2026-12-18", value: { code: "sz000001", close: 11.7 } },
      { source: "synthetic", authorization: "synthetic", data_status: "sample", key: "sh600519|2026-12-17", value: { code: "sh600519", close: 1490 } },
    ],
    kline: [
      { source: "akshare", authorization: "open-licensed", data_status: "open-licensed", key: "sh600519|2026-12-18", value: { date: "2026-12-18", close: 1516.44 } },
      { source: "akshare", authorization: "open-licensed", data_status: "open-licensed", key: "sh600519|2026-12-17", value: { date: "2026-12-17", close: 1490 } },
    ],
  };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    if (u.pathname === "/api/v1/catalog") {
      if (req.headers["x-api-key"] !== KEY) { res.writeHead(401, { "content-type": "application/json" }); res.end('{"ok":false}'); return; }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, capabilities: [{ id: "quote", archive: { total_records: 3 } }, { id: "kline", archive: { total_records: 2 } }, { id: "empty", archive: { total_records: 0 } }] }));
      return;
    }
    if (u.pathname === "/api/v1/archive/export") {
      if (req.headers["x-api-key"] !== KEY) { res.writeHead(401, { "content-type": "application/json" }); res.end('{"ok":false,"error":{"code":"UNAUTHORIZED"}}'); return; }
      const cap = u.searchParams.get("capability");
      const format = u.searchParams.get("format");
      if (format !== "jsonl") { res.writeHead(400); res.end("bad format"); return; }
      if (cap === "boom") { res.writeHead(500, { "content-type": "application/json" }); res.end('{"ok":false,"error":"boom"}'); return; }
      if (cap === "trunc") { res.writeHead(200, { "content-type": "application/x-ndjson", "x-export-rows": "1", "x-export-truncated": "true" }); res.end('{"a":1}\n'); return; }
      const list = rows[cap] || [];
      const body = list.map((r) => JSON.stringify(r)).join("\n") + (list.length ? "\n" : "");
      res.writeHead(200, { "content-type": "application/x-ndjson", "x-export-rows": String(list.length), "x-export-truncated": "false" });
      res.end(body);
      return;
    }
    res.writeHead(404); res.end("not found");
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test("history mirror: pull -> manifest (rows/bytes/sha256) -> verify -> tamper detection", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mirror-"));
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const manifest = await HM.pullMirror({ base, apiKey: KEY, outDir: dir, capabilities: ["quote", "kline"], latest: true });
    assert.equal(manifest.files.length, 2);
    assert.equal(manifest.total_rows, 5);
    assert.equal(manifest.latest, true);
    assert.deepEqual(manifest.capabilities, ["quote", "kline"]);
    for (const f of manifest.files) {
      const text = fs.readFileSync(path.join(dir, f.file), "utf8");
      assert.equal(Buffer.byteLength(text, "utf8"), f.bytes);
      assert.equal(require("crypto").createHash("sha256").update(text).digest("hex"), f.sha256);
      assert.equal(text.split("\n").filter(Boolean).length, f.rows);
    }
    const mtext = fs.readFileSync(path.join(dir, "mirror_manifest.json"), "utf8");
    assert.ok(!mtext.includes(KEY), "manifest must not contain the API key");
    let v = HM.verifyMirror(dir);
    assert.equal(v.ok, true);
    assert.equal(v.rows, 5);
    assert.equal(v.files, 2);

    const qp = path.join(dir, "quote.jsonl");
    const before = fs.readFileSync(qp, "utf8");
    fs.appendFileSync(qp, JSON.stringify({ source: "akshare", key: "tampered", value: {} }) + "\n");
    v = HM.verifyMirror(dir);
    assert.equal(v.ok, false);
    assert.ok(v.errors.some((e) => /sha256|字节数|行数/.test(e)));
    fs.writeFileSync(qp, before, "utf8");
    assert.equal(HM.verifyMirror(dir).ok, true);

    // reader: local in-memory queries (no network)
    const reader = HM.createMirrorReader(dir);
    assert.deepEqual(reader.capabilities().sort(), ["kline", "quote"]);
    assert.equal(reader.count("quote"), 3);
    assert.equal(reader.count("nope"), 0);
    assert.equal(reader.query({ capability: "quote" }).total, 3);
    assert.equal(reader.query({ capability: "quote", source: "akshare" }).total, 2);
    assert.equal(reader.query({ capability: "quote", text: "11.7" }).items[0].key, "sz000001|2026-12-18");
    const page = reader.query({ capability: "quote", limit: 1, offset: 1 });
    assert.equal(page.total, 3);
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0].key, "sz000001|2026-12-18");
    // the synthetic record explicitly re-exported here is just mapper fixture data in this test.

    // CLI verify / query / bench (no network needed for verify/query/bench)
    const cli = path.join(__dirname, "..", "tools", "history_mirror.js");
    const vout = JSON.parse(execFileSync(process.execPath, [cli, "verify", "--dir", dir, "--json"], { encoding: "utf8" }));
    assert.equal(vout.ok, true);
    const qout = JSON.parse(execFileSync(process.execPath, [cli, "query", "--dir", dir, "--capability", "kline", "--json"], { encoding: "utf8" }));
    assert.equal(qout.total, 2);
    const bout = JSON.parse(execFileSync(process.execPath, [cli, "bench", "--dir", dir, "--rounds", "200", "--json"], { encoding: "utf8" }));
    assert.equal(bout.rounds, 200);
    assert.equal(bout.rows_loaded, 5);
    assert.equal(bout.upstream_requests, 0);
    assert.ok(bout.qps > 0);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("history mirror: --all picks only archived capabilities; failures/truncation/401 are fail-closed (no manifest written)", async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mirror-all-"));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mirror-fail-"));
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mirror-trunc-"));
  try {
    const m = await HM.pullMirror({ base, apiKey: KEY, outDir: dir1, all: true });
    assert.deepEqual(m.capabilities, ["quote", "kline"]);
    assert.equal(m.total_rows, 5);

    await assert.rejects(() => HM.pullMirror({ base, apiKey: KEY, outDir: dir2, capabilities: ["quote", "boom"] }), /HTTP 500|导出 boom 失败/);
    assert.equal(fs.existsSync(path.join(dir2, "mirror_manifest.json")), false, "no manifest after a failed pull");
    assert.equal(fs.existsSync(path.join(dir2, "quote.jsonl")), false, "no partial files written before all capabilities succeed");

    await assert.rejects(() => HM.pullMirror({ base, apiKey: KEY, outDir: dir3, capabilities: ["trunc"] }), /截断/);
    assert.equal(fs.existsSync(path.join(dir3, "mirror_manifest.json")), false);

    await assert.rejects(() => HM.pullMirror({ base, apiKey: "", outDir: dir2, capabilities: ["quote"] }), /HTTP 401/);
    assert.equal(fs.existsSync(path.join(dir2, "mirror_manifest.json")), false);

    const bad = HM.verifyMirror(dir2);
    assert.equal(bad.ok, false);
  } finally {
    await new Promise((r) => server.close(r));
    for (const d of [dir1, dir2, dir3]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("history mirror: incremental pull reuses verified unchanged files and refetches tampering", async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mirror-incremental-"));
  let exports = 0;
  const fetchImpl = async (url, init) => {
    if (String(url).includes("/api/v1/archive/export")) exports += 1;
    return fetch(url, init);
  };
  try {
    await HM.pullMirror({ base, apiKey: KEY, outDir: dir, capabilities: ["quote", "kline"], incremental: true, fetchImpl });
    assert.equal(exports, 2);
    await HM.pullMirror({ base, apiKey: KEY, outDir: dir, capabilities: ["quote", "kline"], incremental: true, fetchImpl });
    assert.equal(exports, 2, "unchanged capability files should be reused");
    fs.appendFileSync(path.join(dir, "quote.jsonl"), "{\"tampered\":true}\n");
    await HM.pullMirror({ base, apiKey: KEY, outDir: dir, capabilities: ["quote", "kline"], incremental: true, fetchImpl });
    assert.equal(exports, 3, "tampered file should be downloaded again");
    assert.equal(HM.verifyMirror(dir).ok, true);
  } finally {
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
