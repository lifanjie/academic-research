"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const { DataProvider, ProviderError } = require("../src/provider.js");
const { runAggregate, runCheck } = require("../tools/academic_data_ops.js");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "academic-ops-failover-test-"));
}

class FakeProvider extends DataProvider {
  constructor(name, capabilities, handler) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/akshare/LICENSE.md" });
    this._caps = capabilities;
    this._handler = handler;
    this.calls = [];
  }

  capabilities() { return this._caps.slice(); }
  async fetch(capability, params) {
    this.calls.push({ capability, params });
    return this._handler(capability, params, this);
  }
}

function quoteRows() {
  return [
    { code: "sh600519", date: "2026-12-16", open: 1521.11, high: 1528.85, low: 1503.88, close: 1514.02, volume: 28208.69, amount: 4272482854, turnover: 0.225654789 },
    { code: "sh600519", date: "2026-12-15", open: 1535.8, high: 1558.73, low: 1520.9, close: 1525, volume: 36887.37, amount: 5667197701, turnover: 0.295079697 },
  ];
}

function readJsonl(file) {
  return fs.readFileSync(file, "utf8").trim().split(/\r?\n/).map((line) => JSON.parse(line));
}

test("aggregate --failover switches to backup provider, archives only its records with provenance and logs attempts", async () => {
  const dir = tmpDir();
  try {
    const primary = new FakeProvider("akshare", ["quote"], async () => {
      throw new ProviderError("AKSHARE_CALL_FAILED", "upstream timeout");
    });
    const backup = new FakeProvider("akshare_sina", ["quote"], async () => ({
      source: "akshare_sina",
      data: { rows: quoteRows(), count: 2 },
      meta: { data_status: "open-licensed" },
    }));
    const policy = { order: { quote: ["akshare", "akshare_sina"] } };
    const res = await runAggregate({ dataDir: dir, capability: "quote", failover: true, providers: [primary, backup], policy });
    assert.equal(res.ok, true);
    assert.equal(res.mode, "failover");
    assert.equal(res.results.length, 1);
    const r = res.results[0];
    assert.equal(r.ok, true);
    assert.equal(r.source, "akshare_sina");
    assert.equal(r.failover, true);
    assert.equal(r.fallback_used, true);
    assert.equal(r.record_count, 2);
    assert.equal(r.archive.written, 2);
    assert.equal(primary.calls.length, 1);
    assert.equal(backup.calls.length, 1, "chosen source must not be fetched twice");

    const records = readJsonl(path.join(dir, r.archive.file));
    assert.equal(records.length, 2);
    for (const rec of records) {
      assert.equal(rec.source, "akshare_sina");
      assert.equal(rec.authorization, "open-licensed");
      assert.equal(rec.authorization_ref, "licenses/akshare/LICENSE.md");
      assert.equal(rec.data_status, "open-licensed");
      assert.equal(rec.schema_version, 2);
      assert.ok(rec.batch_id && rec.params && rec.value);
    }
    assert.deepEqual(records.map((x) => x.key), ["sh600519|2026-12-16", "sh600519|2026-12-15"]);

    const log = readJsonl(path.join(dir, "aggregation_log.jsonl"));
    assert.equal(log.length, 1);
    assert.equal(log[0].mode, "failover");
    assert.equal(log[0].ok, true);
    assert.equal(log[0].fallback_used, true);
    assert.equal(log[0].sources[0], "akshare_sina");
    assert.equal(log[0].source_details[0].source, "akshare_sina");
    assert.equal(log[0].attempts.length, 2);
    assert.equal(log[0].attempts[0].source, "akshare");
    assert.equal(log[0].attempts[0].ok, false);
    assert.equal(log[0].attempts[0].error_code, "AKSHARE_CALL_FAILED");
    assert.equal(log[0].attempts[1].source, "akshare_sina");
    assert.equal(log[0].attempts[1].ok, true);

    const checked = await runCheck(dir);
    assert.equal(checked.ok, true);
    assert.equal(checked.archive.summary.parsed_records, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("aggregate --failover uses healthy primary and never calls the backup", async () => {
  const dir = tmpDir();
  try {
    const primary = new FakeProvider("akshare", ["quote"], async () => ({
      source: "akshare",
      data: { rows: quoteRows(), count: 2 },
      meta: { data_status: "open-licensed" },
    }));
    const backup = new FakeProvider("akshare_sina", ["quote"], async () => ({
      source: "akshare_sina",
      data: { rows: [{ code: "sh600519", date: "2026-12-16", close: 999 }], count: 1 },
      meta: { data_status: "open-licensed" },
    }));
    const policy = { order: { quote: ["akshare", "akshare_sina"] } };
    const res = await runAggregate({ dataDir: dir, capability: "quote", failover: true, providers: [primary, backup], policy });
    assert.equal(res.ok, true);
    const r = res.results[0];
    assert.equal(r.source, "akshare");
    assert.equal(r.fallback_used, false);
    assert.equal(r.attempts.length, 1);
    assert.equal(r.archive.written, 2);
    assert.equal(backup.calls.length, 0);
    const records = readJsonl(path.join(dir, r.archive.file));
    assert.ok(records.every((x) => x.source === "akshare"));
    const log = readJsonl(path.join(dir, "aggregation_log.jsonl"));
    assert.equal(log[0].fallback_used, false);
    assert.equal(log[0].attempts.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("aggregate --failover reports ALL_SOURCES_FAILED, writes no records and logs all attempts", async () => {
  const dir = tmpDir();
  try {
    const primary = new FakeProvider("akshare", ["quote"], async () => { throw new ProviderError("HTTP_429", "rate limited"); });
    const backup = new FakeProvider("akshare_sina", ["quote"], async () => { throw new ProviderError("NETWORK_ERROR", "timeout"); });
    const policy = { order: { quote: ["akshare", "akshare_sina", "baostock"] } };
    const res = await runAggregate({ dataDir: dir, capability: "quote", failover: true, providers: [primary, backup], policy });
    assert.equal(res.ok, false);
    assert.equal(res.mode, "failover");
    const r = res.results[0];
    assert.equal(r.ok, false);
    assert.equal(r.record_count, 0);
    assert.equal(r.archive, null);
    assert.equal(r.fallback_used, true);
    assert.deepEqual(r.attempts.map((a) => [a.source, a.ok, a.error_code]), [
      ["akshare", false, "HTTP_429"],
      ["akshare_sina", false, "NETWORK_ERROR"],
      ["baostock", false, "SOURCE_NOT_AVAILABLE"],
    ]);
    assert.equal(fs.existsSync(path.join(dir, "quote")), false, "no records written on total failure");
    const log = readJsonl(path.join(dir, "aggregation_log.jsonl"));
    assert.equal(log.length, 1);
    assert.equal(log[0].ok, false);
    assert.equal(log[0].record_count, 0);
    assert.equal(log[0].errors[0], "ALL_SOURCES_FAILED");
    assert.equal(log[0].attempts.length, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("aggregate --failover falls back to legacy all-source aggregation for capabilities without an order policy", async () => {
  const dir = tmpDir();
  try {
    const p = new FakeProvider("akshare", ["kline"], async () => ({
      source: "akshare",
      data: { rows: [
        { code: "sh600519", date: "2026-12-15", open: 1, high: 2, low: 0.5, close: 1.5, volume: 10, amount: 15 },
        { code: "sh600519", date: "2026-12-16", open: 1.5, high: 2.5, low: 1, close: 2, volume: 20, amount: 40 },
      ] },
      meta: { data_status: "open-licensed" },
    }));
    const res = await runAggregate({ dataDir: dir, capability: "kline", failover: true, providers: [p], policy: { order: {} } });
    assert.equal(res.ok, true);
    assert.equal(res.mode, "failover");
    const r = res.results[0];
    assert.equal(r.failover, false);
    assert.equal(r.record_count, 2);
    assert.equal(r.sources[0].source, "akshare");
    const log = readJsonl(path.join(dir, "aggregation_log.jsonl"));
    assert.equal(log[0].mode, "failover-no-policy-all-sources");
    const checked = await runCheck(dir);
    assert.equal(checked.ok, true);
    assert.equal(checked.archive.summary.parsed_records, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops CLI aggregate --failover with offline synthetic-only environment fails closed and writes nothing", () => {
  const dir = tmpDir();
  try {
    const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
    const env = { ...process.env, ACADEMIC_OFFLINE: "1" };
    const r = spawnSync(process.execPath, [cli, "aggregate", "quote", "--failover", "--data-dir", dir, "--json"], { encoding: "utf8", env });
    assert.equal(r.status, 1);
    const out = JSON.parse(r.stdout);
    assert.equal(out.ok, false);
    assert.equal(out.mode, "failover");
    const res = out.results[0];
    assert.equal(res.ok, false);
    assert.equal(res.record_count, 0);
    assert.ok(res.attempts.every((a) => a.ok === false && a.error_code === "SOURCE_NOT_AVAILABLE"));
    assert.equal(fs.existsSync(path.join(dir, "quote")), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
