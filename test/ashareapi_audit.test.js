"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const audit = require("../src/ashareapi_audit.js");
const { probeContract, buildProbePlan } = require("../tools/ashareapi_audit.js");

function fixture() {
  const endpointsHtml = `<html><body>共 4 个端点 免费 1 个 付费 3 个
    <a href="/docs/endpoints/free">free</a><a href="/docs/endpoints/std">std</a>
    <a href="/docs/endpoints/pro">pro</a><a href="/docs/endpoints/inst">inst</a></body></html>`;
  const tierHtml = `<h3>本档解锁 1 个</h3><a href="/docs/endpoints/pro">/v1/pro</a>
    <h3>标准版 已有的 2 个</h3><a href="/docs/endpoints/free">/v1/free</a><a href="/docs/endpoints/std">/v1/std</a>
    <h3>机构版才有的 1 个</h3><a href="/docs/endpoints/inst">/v1/inst</a>`;
  const openapi = { openapi: "3.1.0", paths: {} };
  for (const [p, tag] of [["/v1/free", "free"], ["/v1/std", "pro"], ["/v1/pro", "pro"], ["/v1/inst", "pro"]]) {
    openapi.paths[p] = { get: { summary: p, tags: [tag], parameters: [{ name: "code", in: "query", required: p !== "/v1/free", schema: { type: "string" } }] } };
  }
  const ledger = { version: 1, endpoints: [{ slug: "pro", path: "/v1/pro", status: "partial", fields: [{ name: "close", classification: "candidate" }] }] };
  return { endpointsHtml, tierHtml, openapi, ledger };
}

test("ashareapi contract snapshot separates access scope from data licence", () => {
  const f = fixture();
  const c = audit.buildContract({ ...f, capturedAt: "2026-12-25" });
  assert.deepEqual(audit.validateContract(c), []);
  assert.equal(c.summary.endpoints_total, 4);
  assert.equal(c.summary.by_access_scope.free, 1);
  assert.equal(c.summary.by_access_scope.standard_or_above, 1);
  assert.equal(c.summary.by_access_scope.pro_unlocked, 1);
  assert.equal(c.summary.by_access_scope.institution_only, 1);
  assert.equal(c.summary.pro_listed_total, 3);
  assert.equal(c.policy.keyless_is_not_open_license, true);
  assert.equal(c.policy.archive_allowed_from_this_source, false);
  assert.deepEqual(c.endpoints.find((e) => e.path === "/v1/pro").documented_fields, ["close"]);

  const enriched = audit.enrichLedger(f.ledger, c);
  assert.equal(enriched.endpoints.length, 4);
  assert.equal(enriched.endpoints.find((e) => e.path === "/v1/inst").access_scope, "institution_only");
  assert.deepEqual(enriched.endpoints.find((e) => e.path === "/v1/inst").fields, []);
});

test("ashareapi probe keeps only schema metadata and never persists credential/response values", async () => {
  const f = fixture();
  const contract = audit.buildContract({ ...f, capturedAt: "2026-12-25" });
  assert.ok(buildProbePlan(contract, { execute: false }).some((x) => x.path === "/v1/pro" && x.action === "planned"));
  const secret = "ct-SUPER-SECRET-PRO-KEY";
  const seenAuth = [];
  const fakeFetch = async (url, options) => {
    seenAuth.push(options.headers.authorization);
    if (url.endsWith("/v1/usage")) return { status: 200, text: JSON.stringify({ ok: true, data: { tier: "pro", used: 10 } }) };
    return { status: 200, text: JSON.stringify({ ok: true, data: [{ code: "sh600519", close: 1500.123456789, secretValue: "VALUE-MUST-NOT-LEAVE-MEMORY" }] }) };
  };
  const result = await probeContract(contract, { credential: secret, execute: true, fetchImpl: fakeFetch, maxRequests: 5, maxRows: 100, maxQuotaUnits: 100 });
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes("VALUE-MUST-NOT-LEAVE-MEMORY"), false);
  assert.equal(serialized.includes("1500.123456789"), false);
  assert.ok(result.calls.some((c) => c.path === "/v1/pro" && c.fields.includes("close")));
  assert.ok(seenAuth.every((x) => x === `Bearer ${secret}`));
});

test("ashareapi probe stops on first rate limit and redacts errors", async () => {
  const f = fixture();
  const contract = audit.buildContract({ ...f, capturedAt: "2026-12-25" });
  let calls = 0;
  const fakeFetch = async (url) => {
    calls += 1;
    if (url.endsWith("/v1/usage")) return { status: 200, text: JSON.stringify({ ok: true, data: { tier: "pro" } }) };
    return { status: 429, text: JSON.stringify({ ok: false, error: "rate limited" }) };
  };
  const result = await probeContract(contract, { credential: "ct-secret", execute: true, fetchImpl: fakeFetch });
  assert.equal(result.stopped_reason, "RATE_LIMITED_STOP");
  assert.equal(result.calls.length, 1);
  assert.equal(calls, 3, "usage before/after plus one rate-limited call; no retry");
  assert.equal(result.calls[0].ok, false);
  assert.equal(Object.prototype.hasOwnProperty.call(result.calls[0], "payload"), false);
});

test("ashareapi probe credential loader fails closed and never echoes values", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ashare-probe-key-"));
  try {
    const file = path.join(dir, "key.txt");
    fs.writeFileSync(file, "ct-file-secret\n", "utf8");
    assert.equal(audit.loadProbeCredential({ ASHAREAPI_PRO_KEY_FILE: file }), "ct-file-secret");
    assert.equal(audit.loadProbeCredential({ ASHAREAPI_PRO_KEY: "ct-env-secret" }), "ct-env-secret");
    assert.throws(() => audit.loadProbeCredential({ ASHAREAPI_PRO_KEY: "ct-inline", ASHAREAPI_PRO_KEY_FILE: file }), /只能设置一个/);
    assert.throws(() => audit.loadProbeCredential({}), /缺少/);
    assert.equal(audit.redactSecret("Authorization: Bearer ct-secret?key=abc", "ct-secret").includes("ct-secret"), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("ashareapi probe reads top-level usage tier and records empty envelopes without stopping", async () => {
  const f = fixture();
  const contract = audit.buildContract({ ...f, capturedAt: "2026-12-25" });
  const fakeFetch = async (url) => {
    if (url.endsWith("/v1/usage")) return { status: 200, text: JSON.stringify({ ok: true, tier: "pro", total_calls: 2, total_left: 98 }) };
    if (url.includes("/v1/std")) return { status: 200, text: JSON.stringify({ ok: false, data: {} }) };
    return { status: 200, text: JSON.stringify({ ok: true, data: [{ code: "sh600519", close: 1 }] }) };
  };
  const result = await probeContract(contract, { credential: "ct-test", execute: true, fetchImpl: fakeFetch, maxRequests: 10 });
  assert.equal(result.usage.tier, "pro");
  assert.equal(result.calls.length, 3, "free + standard + pro-unlocked GET endpoints are all metadata probes");
  const empty = result.calls.find((x) => x.path === "/v1/std");
  assert.equal(empty.ok, true);
  assert.equal(empty.empty_result, true);
  assert.equal(empty.rows, 0);
  assert.ok(result.calls.find((x) => x.path === "/v1/pro").fields.includes("close"));
  const applied = audit.attachProbeMetadata(f.ledger, result);
  assert.ok(applied.addedFields >= 1);
  assert.equal(applied.ledger.endpoints.find((x) => x.path === "/v1/pro").fields.find((x) => x.name === "close").classification, "candidate");
  assert.equal(applied.ledger.endpoints.find((x) => x.path === "/v1/pro").latest_probe.status, "fields_observed");
});
