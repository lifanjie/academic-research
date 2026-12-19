"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const { DataProvider, ProviderError } = require("../src/provider.js");
const { SourceRouter } = require("../src/source_router.js");
const { runHealthCheck } = require("../tools/academic_data_ops.js");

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

const ROW_A = { code: "sh600519", date: "2026-12-16", open: 1, high: 2, low: 0.5, close: 1.5, volume: 100, amount: 150, turnover: 0.1 };

function quoteProvider(name, rows) {
  return new FakeProvider(name, ["quote"], async () => ({
    source: name, data: { rows, count: rows.length }, meta: { data_status: "open-licensed" },
  }));
}

test("healthcheck reports consistent multi-source capability and single/no-source capabilities without calling them", async () => {
  const a = quoteProvider("a", [ROW_A]);
  const b = quoteProvider("b", [{ ...ROW_A }]);
  const policy = {
    order: { quote: ["a", "b"], kline: ["a"], fundFlow: ["ghost"] },
    crosscheck: { quote: ["a", "b"], kline: ["a"], fundFlow: ["ghost"] },
  };
  const router = new SourceRouter({ providers: [a, b], policy });
  const res = await runHealthCheck({ router, policy, capabilities: ["quote", "kline", "fundFlow"] });
  assert.equal(res.ok, true);
  assert.deepEqual(res.summary, { total: 3, multi_source: 1, single_source: 1, no_source: 1, failover_only: 0, consistent: 1, inconsistent: 0, no_overlap: 0, failed: 0, partial_failures: 0 });
  const byCap = Object.fromEntries(res.results.map((r) => [r.capability, r]));
  assert.equal(byCap.quote.status, "consistent");
  assert.equal(byCap.quote.overlap_keys, 1);
  assert.equal(byCap.quote.discrepancies_count, 0);
  assert.equal(byCap.kline.status, "single_source");
  assert.deepEqual(byCap.kline.available_sources, ["a"]);
  assert.equal(byCap.fundFlow.status, "no_source");
  assert.equal(byCap.kline.calls, undefined);
});

test("healthcheck flags inconsistent and failed multi-source capabilities", async () => {
  const a = quoteProvider("a", [ROW_A]);
  const b = quoteProvider("b", [{ ...ROW_A, close: 1.6 }]);
  const policy = { order: { quote: ["a", "b"] }, crosscheck: { quote: ["a", "b"] } };
  const router = new SourceRouter({ providers: [a, b], policy });
  const inconsistent = await runHealthCheck({ router, policy, capabilities: ["quote"] });
  assert.equal(inconsistent.ok, false);
  assert.equal(inconsistent.summary.inconsistent, 1);
  assert.equal(inconsistent.summary.consistent, 0);
  assert.equal(inconsistent.results[0].status, "inconsistent");
  assert.equal(inconsistent.results[0].discrepancies_count, 1);

  const failing = new FakeProvider("b", ["quote"], async () => { throw new ProviderError("HTTP_429", "rate limited"); });
  const router2 = new SourceRouter({ providers: [a, failing], policy });
  const failed = await runHealthCheck({ router: router2, policy, capabilities: ["quote"] });
  assert.equal(failed.ok, false);
  assert.equal(failed.summary.failed, 1);
  assert.equal(failed.results[0].status, "failed");
});

test("healthcheck rejects unknown capabilities and reports zero multi-source when no policy capability has two loaded sources", async () => {
  const a = quoteProvider("a", [ROW_A]);
  const policy = { order: { quote: ["a", "ghost"] }, crosscheck: { quote: ["a", "ghost"] } };
  const router = new SourceRouter({ providers: [a], policy });
  const res = await runHealthCheck({ router, policy, capabilities: ["nope"] });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "CAPABILITY_NOT_SUPPORTED");

  const res2 = await runHealthCheck({ router, policy, capabilities: ["quote"] });
  assert.equal(res2.ok, false, "no multi-source capability -> not ok");
  assert.equal(res2.summary.multi_source, 0);
  assert.equal(res2.summary.single_source, 1);
  assert.equal(res2.results[0].status, "single_source");
});

test("CLI healthcheck with offline synthetic-only environment makes no external calls and exits 1", () => {
  const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
  const env = { ...process.env, ACADEMIC_OFFLINE: "1" };
  const r = spawnSync(process.execPath, [cli, "healthcheck", "--json"], { encoding: "utf8", env, timeout: 60000 });
  assert.equal(r.status, 1, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, false);
  assert.equal(out.summary.multi_source, 0);
  assert.ok(out.summary.total >= 7, "policy lists several capabilities");
  assert.ok(out.results.every((x) => x.multi_source === false));
});

test("healthcheck reports failover_only for capabilities that have order but no crosscheck policy and does not call them", async () => {
  const never = async () => { throw new Error("should not be called for failover_only capability"); };
  const a = new FakeProvider("a", ["news"], never);
  const b = new FakeProvider("b", ["news"], never);
  const policy = { order: { news: ["a", "b"] }, crosscheck: {} };
  const router = new SourceRouter({ providers: [a, b], policy });
  const res = await runHealthCheck({ router, policy, capabilities: ["news"] });
  assert.equal(res.ok, false);
  assert.equal(res.summary.multi_source, 0);
  assert.equal(res.summary.failover_only, 1);
  assert.equal(res.results[0].status, "failover_only");
  assert.equal(res.results[0].multi_source, false);
  assert.deepEqual(res.results[0].available_sources, ["a", "b"]);
  assert.equal(a.calls.length, 0);
  assert.equal(b.calls.length, 0);
});

test("CLI healthcheck --write saves a structured snapshot JSON outside data/ (offline mode)", () => {
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-healthcheck-snap-"));
  try {
    const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
    const env = { ...process.env, ACADEMIC_OFFLINE: "1" };
    const r = spawnSync(process.execPath, [cli, "healthcheck", "--write", "--reports-dir", reportsDir, "--json"], { encoding: "utf8", env, timeout: 60000 });
    assert.equal(r.status, 1, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.ok(out.snapshot_file && out.snapshot_file.startsWith(reportsDir));
    assert.ok(fs.existsSync(out.snapshot_file));
    assert.match(path.basename(out.snapshot_file), /^healthcheck-.*\.json$/);
    const snap = JSON.parse(fs.readFileSync(out.snapshot_file, "utf8"));
    assert.equal(snap.result.summary.total, out.summary.total);
    assert.equal(snap.result.summary.multi_source, 0);
    assert.ok(snap.saved_at);
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
  }
});

test("healthcheck surfaces partial source failures inside a multi-source cross-check (consistent but not ok)", async () => {
  const a = quoteProvider("a", [ROW_A]);
  const b = quoteProvider("b", [{ ...ROW_A }]);
  const failing = new FakeProvider("c", ["quote"], async () => { throw new ProviderError("HTTP_TIMEOUT", "upstream timeout"); });
  const policy = { order: { quote: ["a", "b", "c"] }, crosscheck: { quote: ["a", "b", "c"] } };
  const router = new SourceRouter({ providers: [a, b, failing], policy });
  const res = await runHealthCheck({ router, policy, capabilities: ["quote"] });
  assert.equal(res.summary.multi_source, 1);
  assert.equal(res.summary.consistent, 1, "两个成功源在容差内一致");
  assert.equal(res.summary.failed, 0, "≥2 个源成功，能力本身不算 failed");
  assert.equal(res.summary.partial_failures, 1);
  assert.equal(res.ok, false, "存在候选源失败时整体巡检不通过");
  const r = res.results[0];
  assert.equal(r.status, "consistent");
  assert.equal(r.sources_failed.length, 1);
  assert.deepEqual([r.sources_failed[0].source, r.sources_failed[0].error_code], ["c", "HTTP_TIMEOUT"]);
  assert.equal(r.sources.length, 3);
  assert.equal(r.sources.find((s) => s.source === "c").ok, false);
  assert.equal(r.discrepancies_count, 0);

  // 全部源成功时 partial_failures 为 0 且 ok=true
  const clean = await runHealthCheck({ router: new SourceRouter({ providers: [a, b], policy: { crosscheck: { quote: ["a", "b"] } } }), capabilities: ["quote"] });
  assert.equal(clean.ok, true);
  assert.equal(clean.summary.partial_failures, 0);
  assert.deepEqual(clean.results[0].sources_failed, []);
});
