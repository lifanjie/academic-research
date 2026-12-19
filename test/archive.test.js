"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  SyntheticProvider, DataProvider, Aggregator, LocalArchive, keyFor, detectConflicts,
} = require("../index");

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix || "zhidaapi-archive-test-"));
}

class VariantProvider extends SyntheticProvider {
  constructor(name, delta) {
    super();
    this.name = name;
    this.delta = delta;
  }
  async fetch(capability, params) {
    const res = await super.fetch(capability, params);
    if (capability === "quote") {
      res.data.rows = res.data.rows.map((row, i) => (i === 0 ? { ...row, close: row.close + this.delta } : row));
    }
    return res;
  }
}

test("archive append/read/stats persists JSONL and manifest", () => {
  const dir = tmpDir();
  try {
    let now = 1000000;
    const archive = new LocalArchive(dir, { now: () => now });
    const r1 = archive.append("quote", [
      { key: "sh600519|2026-12-15", source: "synthetic_a", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-15", close: 1 } },
    ]);
    assert.equal(r1.written, 1);
    assert.equal(r1.total_records, 1);
    assert.ok(fs.existsSync(path.join(dir, "quote", "1970-01-01.jsonl")));
    const r2 = archive.append("quote", [
      { key: "sh600519|2026-12-14", source: "synthetic_b", authorization: "synthetic", data_status: "sample", value: { date: "2026-12-14", close: 2 } },
    ]);
    assert.equal(r2.total_records, 2);
    const all = new LocalArchive(dir).read("quote");
    assert.equal(all.length, 2);
    assert.equal(all[0].source, "synthetic_a");
    assert.equal(all[0].schema_version, 2);
    assert.ok(all[0].batch_id);
    assert.equal(all[0].authorization_ref, null);
    assert.deepEqual(all[0].params, {});
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    assert.equal(manifest.version, 2);
    assert.equal(manifest.record_schema, 2);
    assert.ok(manifest.capabilities.quote.last_batch_id);
    assert.equal(new LocalArchive(dir).stats().capabilities.quote.total_records, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("aggregator merges multiple compliant providers, detects conflicts, archives provenance", async () => {
  const dir = tmpDir();
  try {
    const agg = new Aggregator({
      providers: [new VariantProvider("synthetic_a", 0), new VariantProvider("synthetic_b", 1)],
      archiveDir: dir,
    });
    const res = await agg.aggregate("quote", { code: "sh600519", limit: 2 });
    assert.equal(res.ok, true);
    assert.equal(res.sources.length, 2);
    assert.equal(res.record_count, 4);
    assert.equal(res.conflicts.length, 1);
    assert.equal(res.conflicts[0].key, "sh600519|2026-12-15");
    assert.deepEqual(res.conflicts[0].sources.sort(), ["synthetic_a", "synthetic_b"]);
    assert.equal(res.archive.written, 4);
    const saved = new LocalArchive(dir).read("quote");
    assert.equal(saved.length, 4);
    assert.ok(saved.every((r) => r.data_status === "sample" && r.source.startsWith("synthetic_")));
    assert.ok(saved.every((r) => r.schema_version === 2 && r.batch_id === res.archive.batch_id));
    assert.deepEqual(saved[0].params, { code: "sh600519", limit: 2 });
    assert.equal(saved[0].authorization_ref, null);
    await agg.aggregate("quote", { code: "sh600519", limit: 1 });
    assert.equal(new LocalArchive(dir).stats().capabilities.quote.total_records, 6);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("aggregator accepts synthetic and future authorized providers via service gate, rejects unauthorized", () => {
  class BadProvider extends DataProvider {
    constructor() { super({ name: "bad", authorization: "none" }); }
  }
  assert.throws(() => new Aggregator({ providers: [new BadProvider()] }), (err) => err.code === "PROVIDER_NOT_AUTHORIZED");
});

test("aggregator handles partial provider failure and archives successful records", async () => {
  const dir = tmpDir();
  try {
    class FailProvider extends SyntheticProvider {
      constructor() { super(); this.name = "failing"; }
      async fetch() { throw new Error("boom"); }
    }
    const agg = new Aggregator({ providers: [new SyntheticProvider(), new FailProvider()], archiveDir: dir });
    const res = await agg.aggregate("kline", { code: "sh600519", period: "day", count: 2 });
    assert.equal(res.ok, true);
    assert.equal(res.errors.length, 1);
    assert.equal(res.errors[0].source, "failing");
    assert.equal(res.record_count, 2);
    assert.equal(new LocalArchive(dir).read("kline").length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("keyFor produces stable record keys per capability", () => {
  assert.equal(keyFor("quote", { code: "sh600519" }, { date: "2026-12-15" }), "sh600519|2026-12-15");
  assert.equal(keyFor("macro", {}, { indicator: "gdp", period: "2026-Q3" }), "gdp|2026-Q3");
  assert.equal(keyFor("sector", {}, { code: "pt01" }), "pt01");
});

test("detectConflicts ignores value key order", () => {
  const conflicts = detectConflicts([
    { key: "k", source: "a", value: { a: 1, b: 2 } },
    { key: "k", source: "b", value: { b: 2, a: 1 } },
  ]);
  assert.deepEqual(conflicts, []);
  const found = detectConflicts([
    { key: "k", source: "a", value: { a: 1 } },
    { key: "k", source: "b", value: { a: 2 } },
  ]);
  assert.equal(found.length, 1);
  assert.equal(found[0].key, "k");
});

test("archive fails closed on corrupt manifest and validates records before writing", () => {
  const dir = tmpDir();
  try {
    const manifestPath = path.join(dir, "manifest.json");
    fs.writeFileSync(manifestPath, "{broken", "utf8");
    assert.throws(() => new LocalArchive(dir), /manifest\.json 解析失败/);
    assert.equal(fs.readFileSync(manifestPath, "utf8"), "{broken");

    fs.writeFileSync(manifestPath, JSON.stringify({ version: 1, capabilities: {} }), "utf8");
    const archive = new LocalArchive(dir);
    assert.throws(() => archive.append("quote", [
      { key: "k", source: "s", authorization: "unauthorized", data_status: "sample", value: {} },
    ]), /非合规值/);
    assert.throws(() => archive.append("quote", [
      { key: "k", source: "s", authorization: "open-licensed", data_status: "open-licensed", value: {} },
    ]), /authorization_ref/);
    assert.throws(() => archive.append("quote", [
      { key: "k", source: "s", authorization: "synthetic", data_status: "sample" },
    ]), /缺少 value/);
    assert.throws(() => archive.append("quote", [
      { key: "k", source: "s", authorization: "synthetic", value: {} },
    ]), /缺少 data_status/);
    // 一批中有一条不合规时整批不写入。
    assert.throws(() => archive.append("quote", [
      { key: "ok", source: "s", authorization: "synthetic", data_status: "sample", value: { ok: true } },
      { key: "bad", source: "s", authorization: "none", data_status: "sample", value: {} },
    ]), /非合规值/);
    assert.equal(archive.read("quote").length, 0);
    const ok = archive.append("quote", [
      { key: "k1", source: "s", authorization: "synthetic", data_status: "sample", value: { ok: true } },
    ]);
    assert.equal(ok.written, 1);
    assert.ok(ok.batch_id);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("LocalArchive readOnly mode does not create directories and rejects append", () => {
  const root = tmpDir();
  try {
    const missing = path.join(root, "not-created");
    const archive = new LocalArchive(missing, { readOnly: true });
    assert.equal(fs.existsSync(missing), false);
    assert.deepEqual(archive.read("quote"), []);
    assert.throws(() => archive.append("quote", [{
      key: "k", source: "s", authorization: "synthetic", data_status: "sample", value: {},
    }]), /只读模式/);
    assert.equal(fs.existsSync(missing), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
