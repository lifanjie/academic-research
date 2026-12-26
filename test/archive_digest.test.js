"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { LocalArchive } = require("../src/archive.js");
const { DuckDBArchive } = require("../src/duckdb_archive.js");
const { inspectArchive } = require("../tools/duckdb_archive_digest.js");

test("DuckDB records digest is stable, ignores logs-only changes, and changes on record append", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-digest-"));
  try {
    const archive = new LocalArchive(dir, { backend: "duckdb" });
    archive.append("quote", [{
      key: "sh600519|2026-12-15", source: "synthetic", authorization: "synthetic",
      data_status: "sample", value: { date: "2026-12-15", close: 1 },
    }]);
    const db = path.join(dir, "archive.duckdb");
    const first = await inspectArchive(db);
    assert.equal(first.ok, true);
    assert.equal(first.records, 1);
    assert.deepEqual(first.capabilities, { quote: 1 });
    assert.match(first.digest, /^[0-9a-f]{64}$/);
    const counts = await inspectArchive(db, { countsOnly: true });
    assert.equal(counts.records, 1);
    assert.equal(counts.digest, null);
    assert.deepEqual(counts.capabilities, first.capabilities);

    // logs 表增长不改变 records 摘要（生产 smoke 会追加 admin_audit）。
    new DuckDBArchive(dir).appendLog("admin_audit", { action: "smoke" });
    const afterLog = await inspectArchive(db);
    assert.equal(afterLog.records, 1);
    assert.equal(afterLog.digest, first.digest);

    // records 追加则摘要/计数改变。
    archive.append("quote", [{
      key: "sh600519|2026-12-16", source: "synthetic", authorization: "synthetic",
      data_status: "sample", value: { date: "2026-12-16", close: 2 },
    }]);
    const afterRecord = await inspectArchive(db);
    assert.equal(afterRecord.records, 2);
    assert.notEqual(afterRecord.digest, first.digest);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
