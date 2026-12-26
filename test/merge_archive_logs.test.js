"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { DuckDBArchive } = require("../src/duckdb_archive.js");
const { mergeArchiveLogs } = require("../tools/merge_archive_logs.js");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

test("merge archive logs preserves records, appends missing logs idempotently, and backs up target", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-log-merge-"));
  const fromDir = path.join(root, "old");
  const toDir = path.join(root, "new");
  const backupDir = path.join(root, "backup");
  try {
    const source = new DuckDBArchive(fromDir);
    source.appendLog("admin_audit", { action: "old-admin-event", seq: 1 });
    source.appendLog("aggregation_log", { action: "old-aggregate-event", seq: 2 });
    const target = new DuckDBArchive(toDir);
    target.appendLog("admin_audit", { action: "new-admin-event", seq: 3 });
    const from = path.join(fromDir, "archive.duckdb");
    const to = path.join(toDir, "archive.duckdb");
    const beforeSha = sha256(to);

    const res = await mergeArchiveLogs({ from, to, backupDir });
    assert.equal(res.ok, true);
    assert.equal(res.source_logs, 2);
    assert.equal(res.target_logs_before, 1);
    assert.equal(res.inserted, 2);
    assert.equal(res.target_logs_after, 3);
    assert.equal(res.target_records, 0);
    assert.ok(res.backup && fs.existsSync(res.backup));
    assert.equal(sha256(res.backup), beforeSha);
    assert.equal(res.backup_sha256, beforeSha);

    const logs = new DuckDBArchive(toDir, { readOnly: true }).readLogs(null, 100);
    assert.equal(logs.length, 3);
    const actions = logs.map((x) => x.action).sort();
    assert.deepEqual(actions, ["new-admin-event", "old-admin-event", "old-aggregate-event"]);

    const again = await mergeArchiveLogs({ from, to, backupDir });
    assert.equal(again.ok, true);
    assert.equal(again.missing_before, 0);
    assert.equal(again.inserted, 0);
    assert.equal(again.target_logs_after, 3);
    assert.equal(again.backup, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
