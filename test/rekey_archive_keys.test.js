"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { LocalArchive } = require("../src/archive.js");
const { rekeyArchiveKeys } = require("../tools/rekey_archive_keys.js");

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

test("rekey archive keys: dry-run, backup, only key changes, idempotent", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ar-rekey-"));
  const dataDir = path.join(dir, "data");
  const backupDir = path.join(dir, "backups");
  try {
    const archive = new LocalArchive(dataDir, { backend: "duckdb" });
    const row = { time: "2026-12-16", open: 1, high: 2, low: 1, close: 2, volume: 10, amount: 20 };
    archive.append("etfKlineHistory", [{
      key: JSON.stringify(row), source: "akshare", authorization: "open-licensed",
      authorization_ref: "licenses/akshare/LICENSE.md", data_status: "open-licensed", value: row,
    }], { params: { code: "sh510300", limit: 50 } });
    archive.append("quote", [{
      key: "sh600519|2026-12-15", source: "synthetic", authorization: "synthetic",
      data_status: "sample", value: { date: "2026-12-15", close: 1 },
    }]);
    const dbPath = path.join(dataDir, "archive.duckdb");
    const beforeSha = sha256(dbPath);
    const beforeRow = archive.read("etfKlineHistory")[0];

    const dry = await rekeyArchiveKeys({ dataDir, backupDir, apply: false });
    assert.equal(dry.ok, true);
    assert.equal(dry.applied, false);
    assert.equal(dry.would_update, 1);
    assert.deepEqual(dry.by_capability, { etfKlineHistory: 1 });
    assert.equal(sha256(dbPath), beforeSha, "dry-run must not modify archive");
    assert.equal(fs.existsSync(backupDir), false, "dry-run must not create backup dir");

    const applied = await rekeyArchiveKeys({ dataDir, backupDir, apply: true });
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(applied.applied, true);
    assert.equal(applied.updated, 1);
    assert.equal(applied.after.total_records, 2);
    assert.equal(applied.after.distinct_ids, 2);
    assert.equal(applied.after.json_like_keys, 0);
    assert.equal(applied.non_key_changes.non_key_changed_forward, 0);
    assert.equal(applied.non_key_changes.non_key_changed_reverse, 0);
    assert.ok(fs.existsSync(applied.backup));
    assert.equal(sha256(applied.backup), beforeSha);
    assert.equal(applied.backup_sha256, beforeSha);

    const read = new LocalArchive(dataDir, { backend: "duckdb" });
    const afterRow = read.read("etfKlineHistory")[0];
    assert.equal(afterRow.key, "sh510300|2026-12-16");
    assert.deepEqual({ ...afterRow, key: undefined }, { ...beforeRow, key: undefined });
    assert.equal(read.stats().capabilities.etfKlineHistory.total_records, 1);

    const rerun = await rekeyArchiveKeys({ dataDir, backupDir, apply: true });
    assert.equal(rerun.ok, true);
    assert.equal(rerun.would_update, 0);
    assert.equal(rerun.applied, false);
    assert.equal(rerun.after, undefined);

    // 修复后仍可继续经 LocalArchive 受控追加。
    read.append("etfKlineHistory", [{
      key: "sh510300|2026-12-17", source: "akshare", authorization: "open-licensed",
      authorization_ref: "licenses/akshare/LICENSE.md", data_status: "open-licensed",
      value: { time: "2026-12-17", close: 3 },
    }], { params: { code: "sh510300" } });
    assert.equal(read.stats().capabilities.etfKlineHistory.total_records, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
