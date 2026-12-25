"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createAdminServer } = require("../admin/server.js");
const { appendCallLog } = require("../src/call_log.js");
const { DataProvider, ProviderError } = require("../src/provider.js");
const { SourceRouter } = require("../src/source_router.js");
const { runCheck } = require("../tools/academic_data_ops.js");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function req(base, method, pathname, body, headers) {
  const opts = { method, headers: Object.assign({}, headers || {}) };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(base + pathname, opts);
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* html */ }
  return { status: r.status, headers: r.headers, text, data };
}

test("academic admin: login, sources, aggregate, archive, logs; no member management", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-test-"));
  const password = "test-academic-pass-123";
  const server = createAdminServer({ password, dataDir });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
  assert.match(r.text, /academic-research/);
    assert.match(r.text, /执行合规聚合/);
    assert.match(r.text, /外部数据源与授权状态/);
    assert.ok(!r.text.includes('data-tab="members"'));
    assert.ok(!r.text.includes('id="member-'));

    r = await req(base, "GET", "/api/health");
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);

    r = await req(base, "GET", "/api/sources");
    assert.equal(r.status, 401);

    r = await req(base, "POST", "/api/login", { password: "wrong" });
    assert.equal(r.status, 401);

    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    assert.ok(cookie && csrf);

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.providers.length, 1);
    assert.equal(r.data.providers[0].authorization, "synthetic");
    assert.equal(r.data.capabilities.length, 130);
    assert.ok(r.data.open_licensed_note);
    assert.equal(r.data.source_registry.summary.requested_external, 43);
    assert.equal(r.data.source_registry.summary.enabled, 36);
    assert.ok(r.data.source_registry.sources.some((s) => s.id === "tushare" && s.status === "excluded"));

    r = await req(base, "GET", "/api/members", undefined, { Cookie: cookie });
    assert.equal(r.status, 404);
    assert.equal(r.data.error.code, "NOT_FOUND");

    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { Cookie: cookie });
    assert.equal(r.status, 403);

    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.results[0].record_count, 5);
    assert.equal(r.data.results[0].conflicts, 0);
    assert.ok(fs.existsSync(path.join(dataDir, "quote", new Date().toISOString().slice(0, 10) + ".jsonl")));
    assert.ok(fs.existsSync(path.join(dataDir, "aggregation_log.jsonl")));

    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    assert.equal(r.data.items[0].data_status, "sample");
    assert.equal(r.data.items[0].source, "synthetic");

    r = await req(base, "POST", "/api/aggregate", { capability: "all" }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.results.length, 130);
    assert.ok(r.data.results.every((x) => x.ok));

    r = await req(base, "GET", "/api/logs", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.some((x) => x.kind === "aggregation"));
    assert.ok(r.data.items.some((x) => x.kind === "admin"));

    r = await req(base, "POST", "/api/logout", {}, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    r = await req(base, "GET", "/api/me", undefined, { Cookie: cookie });
    assert.equal(r.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("admin IA: overview, catalog, quality, archive pagination/filter and no member endpoints", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-ia-test-"));
  const password = "test-academic-pass-456";
  const server = createAdminServer({ password, dataDir });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
    for (const text of ["数据总览", "数据目录", "归档数据", "数据质量", "数据源与聚合", "日志", "仅为学术研究数据整理，不构成投资建议"]) {
      assert.ok(r.text.includes(text), `index should contain ${text}`);
    }
    assert.ok(!r.text.includes('data-tab="members"'));
    assert.ok(!r.text.includes('id="member-'));

    r = await req(base, "GET", "/api/overview");
    assert.equal(r.status, 401);
    r = await req(base, "GET", "/api/catalog");
    assert.equal(r.status, 401);
    r = await req(base, "GET", "/api/quality");
    assert.equal(r.status, 401);

    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;

    r = await req(base, "GET", "/api/catalog", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.record_schema.version, 2);
    assert.equal(r.data.capabilities.length, 130);
    const quoteCap = r.data.capabilities.find((c) => c.id === "quote");
    assert.ok(quoteCap.fields.some((f) => f.name === "turnover"));
    assert.equal(quoteCap.archive.total_records, 0);

    r = await req(base, "GET", "/api/quality", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.check.ok, false);
    assert.ok(r.data.check.archive.errors.some((e) => /缺少 manifest/.test(e)));
    assert.equal(r.data.check.provider.ok, true);

    r = await req(base, "GET", "/api/overview", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.quality.ok, false);
    assert.equal(r.data.archive.exists, false);
    assert.ok(r.data.disclaimer.includes("不构成投资建议"));

    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.results[0].record_count, 5);
    const batchId = r.data.results[0].archive.batch_id;
    assert.ok(batchId);
    assert.equal(r.data.archive.record_schema, 2);

    r = await req(base, "GET", "/api/overview", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.quality.ok, true);
    assert.equal(r.data.archive.parsed_records, 5);
    assert.equal(r.data.archive.schema_v2_records, 5);
    assert.equal(r.data.archive.legacy_records, 0);
    assert.ok(r.data.recent.some((e) => e.kind === "aggregation" && e.batch_id === batchId));

    r = await req(base, "GET", "/api/quality", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.check.ok, true);
    assert.equal(r.data.check.archive.summary.parsed_records, 5);
    assert.equal(r.data.check.archive.summary.schema_v2_records, 5);
    assert.equal(r.data.check.provider.checks.length, 130);
    assert.ok(r.data.check.provider.checks.every((c) => c.ok && c.fields_match));
    assert.equal(r.data.logs.aggregation.entries, 1);

    r = await req(base, "GET", "/api/archive?capability=quote&limit=2&offset=1", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    assert.equal(r.data.items.length, 2);
    assert.equal(r.data.offset, 1);
    assert.ok(r.data.items.every((x) => x.schema_version === 2 && x.batch_id === batchId && x.authorization_ref === null));
    assert.equal(r.data.items[0].params.code, "sh600519");

    r = await req(base, "GET", "/api/archive?capability=quote&source=synthetic&data_status=sample&q=sh600519", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    r = await req(base, "GET", "/api/archive?capability=quote&source=other", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 0);
    r = await req(base, "GET", "/api/archive?capability=unknown", undefined, { Cookie: cookie });
    assert.equal(r.status, 400);

    r = await req(base, "GET", "/api/logs?kind=aggregation", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.length >= 1);
    assert.ok(r.data.items.every((e) => e.kind === "aggregation"));
    r = await req(base, "GET", "/api/logs?kind=admin", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.every((e) => e.kind === "admin"));

    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { Cookie: cookie });
    assert.equal(r.status, 403);
    r = await req(base, "GET", "/api/members", undefined, { Cookie: cookie });
    assert.equal(r.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("admin docs & provenance: HTTP/MCP docs in UI, aggregation sources, call logs", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-docs-test-"));
  const dataDir = path.join(root, "data");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const password = "test-academic-pass-789";
  const server = createAdminServer({ password, dataDir, callLogPath });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/api/documentation");
    assert.equal(r.status, 401);
    r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
    for (const text of ["接口文档", "聚合数据来源", "最近聚合批次", "调用（API/MCP）"]) {
      assert.ok(r.text.includes(text), `index should contain ${text}`);
    }

    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;

    r = await req(base, "POST", "/api/aggregate", { capability: "quote", pad: "x".repeat(20000) }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 413);
    assert.equal(r.data.error.code, "PAYLOAD_TOO_LARGE");

    r = await req(base, "GET", "/api/documentation", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.http.endpoints.length, 14);
    const metricsEndpoint = r.data.http.endpoints.find((e) => e.path === "/api/v1/metrics");
    assert.ok(metricsEndpoint && metricsEndpoint.method === "GET");
    const exportEndpoint = r.data.http.endpoints.find((e) => e.path === "/api/v1/archive/export");
    assert.ok(exportEndpoint && exportEndpoint.method === "GET");
    const realtimeEndpoint = r.data.http.endpoints.find((e) => e.path === "/api/v1/realtime/{capability}");
    assert.ok(realtimeEndpoint && realtimeEndpoint.method === "GET");
    assert.ok(r.data.docs.some((d) => d.name === "concurrency-strategy.md"));
    const archiveEndpoint = r.data.http.endpoints.find((e) => e.path === "/api/v1/archive");
    assert.ok(archiveEndpoint);
    const latestParam = archiveEndpoint.parameters.find((p) => p.name === "latest");
    assert.equal(latestParam.default, true);
    assert.equal(latestParam.type, "boolean");
    assert.equal(r.data.mcp.tools.length, 15);
    assert.ok(r.data.mcp.tools.some((t) => t.name === "query_archive"));
    assert.ok(r.data.mcp.tools.some((t) => t.name === "fetch_realtime_data"));
    assert.equal(r.data.mcp.transports.length, 2);
    assert.equal(r.data.mcp.transports[0].id, "stdio");
    assert.ok(r.data.docs.some((d) => d.name === "http-api.md"));
    assert.ok(r.data.docs.some((d) => d.name === "mcp.md"));

    r = await req(base, "GET", "/api/docs/http-api.md", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.match(r.data.content, /HTTP API/);
    r = await req(base, "GET", "/api/docs/mcp.md", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.match(r.data.content, /MCP/);
    r = await req(base, "GET", "/api/docs/openapi.json", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.openapi, "3.1.0");
    r = await req(base, "GET", "/api/docs/unknown.md", undefined, { Cookie: cookie });
    assert.equal(r.status, 404);

    appendCallLog(callLogPath, {
      time: new Date().toISOString(), kind: "api_call", transport: "http",
      method: "GET", path: "/api/v1/catalog", action: "GET /api/v1/catalog",
      status: 200, ok: true, duration_ms: 1.5,
    });

    r = await req(base, "POST", "/api/aggregate", { capability: "quote" }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.results[0].sources[0].source, "synthetic");
    assert.equal(r.data.results[0].sources[0].authorization, "synthetic");
    const batchId = r.data.results[0].archive.batch_id;

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    const quoteBreakdown = r.data.source_breakdown.find((c) => c.capability === "quote");
    assert.ok(quoteBreakdown);
    const syntheticSource = quoteBreakdown.sources.find((s) => s.source === "synthetic");
    assert.equal(syntheticSource.records, 5);
    assert.equal(syntheticSource.latest_records, 5);
    assert.deepEqual(syntheticSource.authorizations, ["synthetic"]);
    assert.deepEqual(syntheticSource.data_statuses, ["sample"]);
    assert.equal(syntheticSource.schema_versions.v2, 5);
    const batch = r.data.recent_batches.find((b) => b.batch_id === batchId);
    assert.ok(batch);
    assert.equal(batch.sources.length, 1);
    assert.equal(batch.source_details[0].source, "synthetic");
    assert.equal(batch.source_details[0].count, 5);
    assert.equal(batch.params.code, "sh600519");

    r = await req(base, "GET", "/api/logs?kind=api_call", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 1);
    assert.equal(r.data.items[0].path, "/api/v1/catalog");
    r = await req(base, "GET", "/api/logs", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.some((e) => e.kind === "api_call"));
    assert.ok(r.data.items.some((e) => e.kind === "aggregation"));
    assert.ok(r.data.items.some((e) => e.kind === "admin"));
    r = await req(base, "GET", "/api/overview", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.logs.call_log.entries, 1);
    assert.equal(r.data.archive_coverage.capabilities_total, 130);
    assert.equal(r.data.archive_coverage.capabilities_with_open_licensed, 0);
    assert.equal(r.data.archive_coverage.capabilities_only_synthetic, 1, "仅 quote 聚合过且为 synthetic");
  assert.equal(r.data.archive_coverage.capabilities_without_records, 129);
    assert.equal(r.data.resilience_summary.crosscheck, 0, "离线仅 synthetic provider，不计入备份");
    r = await req(base, "GET", "/api/quality", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.logs.call_log.entries, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("admin empty archive: API exposes empty state without treating it as broken data", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-empty-test-"));
  const dataDir = path.join(root, "empty-data");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const password = "test-academic-pass-000";
  const server = createAdminServer({ password, dataDir, callLogPath });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
    assert.ok(r.text.includes('id="overview-empty-actions"'));
    assert.ok(r.text.includes('id="goto-sources"'));
    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];

    r = await req(base, "GET", "/api/overview", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.archive.exists, false);
    assert.equal(r.data.quality.ok, false);
    assert.ok(r.data.logs.call_log);

    r = await req(base, "GET", "/api/quality", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.archive_exists, false);
    assert.equal(r.data.check.ok, false);
    assert.ok(r.data.check.archive.errors.some((e) => /缺少 manifest\.json/.test(e)));

    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 0);
    assert.equal(r.data.archive.exists, false);

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.source_breakdown.length, 130);
    assert.ok(r.data.source_breakdown.every((c) => c.total_records === 0 && c.sources.length === 0));
    assert.deepEqual(r.data.recent_batches, []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

class AdminFakeProvider extends DataProvider {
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

const ADMIN_QUOTE_ROW = { code: "sh600519", date: "2026-12-16", open: 1, high: 2, low: 0.5, close: 1.5, volume: 100, amount: 150, turnover: 0.1 };

test("admin resilience topology & read-only healthcheck snapshot (CSRF protected)", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-resilience-test-"));
  const dataDir = path.join(root, "data");
  const reportsDir = path.join(root, "reports");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const password = "test-academic-pass-res";
  const mk = (name, rows) => new AdminFakeProvider(name, ["quote"], async () => ({
    source: name, data: { rows, count: rows.length }, meta: { data_status: "open-licensed" },
  }));
  const primary = mk("akshare", [ADMIN_QUOTE_ROW]);
  const backup = mk("akshare_sina", [{ ...ADMIN_QUOTE_ROW }]);
  const policy = {
    version: 1,
    order: {
      quote: ["akshare", "akshare_sina", "ghost"],
      news: ["akshare", "akshare_sina"],
      kline: ["akshare", "ghost"],
      fundFlow: ["ghost"],
    },
    crosscheck: { quote: ["akshare", "akshare_sina"], kline: ["akshare"], fundFlow: ["ghost"] },
    fields: { quote: ["code", "date", "close"] },
    equivalents: {
      kline: [{
        id: "fx_test_monthly_avg", unit: "USD/欧元", rel_tol: 0.0005,
        members: [
          { source: "akshare", indicator: "ecb:EUR:USD", period_transform: "as_is", value_transform: "reciprocal" },
          { source: "akshare_sina", indicator: "bis:XM:usd_exchange_rate_avg", period_transform: "as_is", value_transform: "none" },
        ],
      }],
    },
  };
  const router = new SourceRouter({ providers: [primary, backup], policy });
  const server = createAdminServer({ password, dataDir, reportsDir, callLogPath, providers: [primary, backup], policy, router });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "GET", "/");
    assert.equal(r.status, 200);
    for (const marker of ["多源容灾与交叉校验", 'id="run-healthcheck"', 'id="resilience-body"', 'id="healthcheck-body"', 'id="agg-failover"']) {
      assert.ok(r.text.includes(marker), `index should contain ${marker}`);
    }
    r = await req(base, "GET", "/api/healthcheck");
    assert.equal(r.status, 401);

    r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    const res = r.data.resilience;
    assert.ok(res);
    assert.equal(r.data.resilience_error, null);
    assert.deepEqual(res.summary, { total: 4, crosscheck: 1, failover_only: 1, single_source: 1, no_source: 1, equivalents: 1, equivalent_groups: 1 });
    const byCap = Object.fromEntries(res.capabilities.map((c) => [c.capability, c]));
    assert.equal(byCap.quote.mode, "crosscheck");
    assert.deepEqual(byCap.quote.order_available, ["akshare", "akshare_sina"]);
    assert.deepEqual(byCap.quote.crosscheck_available, ["akshare", "akshare_sina"]);
    assert.deepEqual(byCap.quote.fields_filter, ["code", "date", "close"]);
    assert.equal(byCap.quote.order.find((o) => o.source === "ghost").loaded, false);
    assert.equal(byCap.news.mode, "failover_only");
    assert.equal(byCap.news.crosscheck_configured, false);
    assert.equal(byCap.kline.mode, "single_source");
    assert.equal(byCap.quote.equivalents.length, 0);
    assert.equal(byCap.kline.equivalents.length, 1);
    assert.equal(byCap.kline.equivalents[0].id, "fx_test_monthly_avg");
    assert.equal(byCap.kline.equivalents[0].rel_tol, 0.0005);
    assert.deepEqual(byCap.kline.equivalents[0].members.map((m) => [m.source, m.indicator, m.period_transform, m.value_transform]), [
      ["akshare", "ecb:EUR:USD", "as_is", "reciprocal"],
      ["akshare_sina", "bis:XM:usd_exchange_rate_avg", "as_is", "none"],
    ]);
    assert.equal(byCap.fundFlow.mode, "no_source");
    assert.equal(r.data.archive_coverage.capabilities_total, 130);
    assert.equal(r.data.archive_coverage.capabilities_with_open_licensed, 0);
    assert.equal(r.data.archive_coverage.capabilities_without_records, 130);
    assert.equal(r.data.latest_healthcheck.exists, false);

    r = await req(base, "GET", "/api/healthcheck", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.exists, false);

    r = await req(base, "POST", "/api/healthcheck", {}, { Cookie: cookie });
    assert.equal(r.status, 403, "healthcheck POST requires CSRF");

    r = await req(base, "POST", "/api/healthcheck", {}, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.result.ok, true);
    assert.deepEqual(r.data.result.summary, {
      total: 4, multi_source: 1, single_source: 1, no_source: 1, failover_only: 1,
      consistent: 1, inconsistent: 0, no_overlap: 0, failed: 0, partial_failures: 0,
    });
    assert.ok(r.data.saved_file && fs.existsSync(r.data.saved_file));
    assert.ok(r.data.saved_file.startsWith(reportsDir));
    assert.match(path.basename(r.data.saved_file), /^healthcheck-.*\.json$/);
    const snap = JSON.parse(fs.readFileSync(r.data.saved_file, "utf8"));
    assert.equal(snap.result.summary.consistent, 1);

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.latest_healthcheck.exists, true);
    assert.equal(r.data.latest_healthcheck.result.summary.consistent, 1);
    assert.equal(r.data.latest_healthcheck.result.results.find((x) => x.capability === "quote").status, "consistent");

    r = await req(base, "GET", "/api/logs?kind=admin", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.ok(r.data.items.some((e) => e.action === "healthcheck"));

    r = await req(base, "POST", "/api/healthcheck", { capabilities: ["nope"] }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");

    assert.equal(fs.existsSync(path.join(dataDir, "manifest.json")), false, "healthcheck is read-only and must not touch the data archive");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("admin aggregate with failover=true switches to backup source, archives provenance and logs attempts", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-failover-test-"));
  const dataDir = path.join(root, "data");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const password = "test-academic-pass-fo";
  const primary = new AdminFakeProvider("akshare", ["quote"], async () => {
    throw new ProviderError("HTTP_429", "rate limited");
  });
  const rows = [
    ADMIN_QUOTE_ROW,
    { ...ADMIN_QUOTE_ROW, date: "2026-12-15", close: 1.4, volume: 90, amount: 140 },
  ];
  const backup = new AdminFakeProvider("akshare_sina", ["quote"], async () => ({
    source: "akshare_sina", data: { rows, count: rows.length }, meta: { data_status: "open-licensed" },
  }));
  const policy = { version: 1, order: { quote: ["akshare", "akshare_sina", "ghost"] }, crosscheck: { quote: ["akshare", "akshare_sina"] } };
  const server = createAdminServer({ password, dataDir, reportsDir: path.join(root, "reports"), callLogPath, providers: [primary, backup], policy });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;

    r = await req(base, "POST", "/api/aggregate", { capability: "quote", failover: true }, { Cookie: cookie });
    assert.equal(r.status, 403, "aggregate POST requires CSRF");

    r = await req(base, "POST", "/api/aggregate", { capability: "quote", failover: true }, { Cookie: cookie, "X-CSRF-Token": csrf });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.mode, "failover");
    assert.equal(r.data.failover, true);
    assert.equal(r.data.results.length, 1);
    const res = r.data.results[0];
    assert.equal(res.ok, true);
    assert.equal(res.source, "akshare_sina");
    assert.equal(res.fallback_used, true);
    assert.equal(res.record_count, 2);
    assert.equal(res.archive.written, 2);
    assert.deepEqual(res.attempts.map((a) => [a.source, a.ok, a.error_code || null]), [
      ["akshare", false, "HTTP_429"], ["akshare_sina", true, null],
    ]);
    assert.equal(primary.calls.length, 1);
    assert.equal(backup.calls.length, 1, "chosen backup must not be fetched twice");

    const logLines = fs.readFileSync(path.join(dataDir, "aggregation_log.jsonl"), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(logLines.length, 1);
    assert.equal(logLines[0].mode, "failover");
    assert.equal(logLines[0].actor, "academic_admin");
    assert.equal(logLines[0].fallback_used, true);
    assert.equal(logLines[0].attempts.length, 2);
    assert.equal(logLines[0].sources[0], "akshare_sina");

    const recLines = fs.readFileSync(path.join(dataDir, res.archive.file), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(recLines.length, 2);
    for (const rec of recLines) {
      assert.equal(rec.source, "akshare_sina");
      assert.equal(rec.authorization, "open-licensed");
      assert.equal(rec.authorization_ref, "licenses/akshare/LICENSE.md");
      assert.equal(rec.data_status, "open-licensed");
      assert.equal(rec.schema_version, 2);
      assert.ok(rec.batch_id && rec.params && rec.value);
    }

    const checked = await runCheck(dataDir, { projectRoot: path.join(__dirname, "..") });
    assert.equal(checked.ok, true);
    assert.equal(checked.archive.summary.parsed_records, 2);

    r = await req(base, "GET", "/api/archive?capability=quote", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 2);
    assert.ok(r.data.items.every((x) => x.source === "akshare_sina"));

    r = await req(base, "GET", "/api/sources", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    const failoverBatch = (r.data.recent_batches || []).find((b) => b.mode === "failover");
    assert.ok(failoverBatch, "recent_batches 暴露 failover 批次（供后台「模式 / 尝试」列展示）");
    assert.equal(failoverBatch.capability, "quote");
    assert.equal(failoverBatch.fallback_used, true);
    assert.deepEqual(failoverBatch.attempts.map((a) => [a.source, a.ok, a.error_code || null]), [
      ["akshare", false, "HTTP_429"], ["akshare_sina", true, null],
    ]);
    assert.deepEqual(failoverBatch.source_details.map((s) => s.source), ["akshare_sina"]);
    assert.equal(r.data.archive_coverage.capabilities_total, 130);
    assert.equal(r.data.archive_coverage.capabilities_with_open_licensed, 1, "quote 已有 open-licensed 记录");
    assert.equal(r.data.archive_coverage.capabilities_only_synthetic, 0);
  assert.equal(r.data.archive_coverage.capabilities_without_records, 129);
    r = await req(base, "GET", "/api/overview", undefined, { Cookie: cookie });
    assert.equal(r.status, 200);
    assert.equal(r.data.archive_coverage.capabilities_with_open_licensed, 1);
    assert.deepEqual(r.data.resilience_summary, {
      total: 1, crosscheck: 1, failover_only: 0, single_source: 0, no_source: 0,
      equivalents: 0, equivalent_groups: 0,
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("admin healthcheck rejects overlapping runs with 409 and recovers after the first finishes", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-admin-hc-busy-test-"));
  const dataDir = path.join(root, "data");
  const reportsDir = path.join(root, "reports");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const password = "test-academic-pass-busy";
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let runs = 0;
  const healthCheck = async () => {
    runs += 1;
    await gate;
    return {
      ok: false, error: { code: "PROVIDER_LOAD_FAILED", message: "no providers" }, results: [],
      summary: { total: 0, multi_source: 0, single_source: 0, no_source: 0, failover_only: 0, consistent: 0, inconsistent: 0, no_overlap: 0, failed: 0 },
    };
  };
  const server = createAdminServer({ password, dataDir, reportsDir, callLogPath, healthCheck });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await req(base, "POST", "/api/login", { password });
    assert.equal(r.status, 200);
    const cookie = r.headers.get("set-cookie").split(";")[0];
    const csrf = r.data.csrf_token;
    const headers = { Cookie: cookie, "X-CSRF-Token": csrf };

    const first = req(base, "POST", "/api/healthcheck", {}, headers);
    await new Promise((resolve) => setTimeout(resolve, 40));
    r = await req(base, "POST", "/api/healthcheck", {}, headers);
    assert.equal(r.status, 409);
    assert.equal(r.data.error.code, "HEALTHCHECK_IN_PROGRESS");
    assert.equal(runs, 1);

    release();
    const done = await first;
    assert.equal(done.status, 200);
    assert.equal(done.data.ok, true);
    assert.equal(done.data.saved_file, null, "no snapshot is written when the run failed to load providers");
    assert.equal(done.data.result.summary.total, 0);

    r = await req(base, "POST", "/api/healthcheck", {}, headers);
    assert.equal(r.status, 200, "a new run is accepted after the previous one finished");
    assert.equal(runs, 2);
  } finally {
    release();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("buildSourceResilience exposes macro equivalents from the real source policy (no network)", () => {
  const { buildSourceResilience } = require("../admin/server.js");
  const { loadSourcePolicy } = require("../src/source_router.js");
  const policy = loadSourcePolicy(path.join(__dirname, ".."));
  const providers = ["bis", "boe", "ecb", "boc", "norges", "boj"].map((name) => ({ name }));
  const res = buildSourceResilience(providers, policy);
  assert.equal(res.summary.equivalents, 1);
  assert.equal(res.summary.equivalent_groups, 8);
  assert.equal(res.summary.crosscheck, 1);
  const macro = res.capabilities.find((c) => c.capability === "macro");
  assert.equal(macro.mode, "crosscheck");
  assert.equal(macro.equivalents.length, 8);
  assert.ok(macro.equivalents.some((g) => g.id === "policy_ch_snb_policy_rate_month_end"));
  assert.ok(macro.equivalents.some((g) => g.id === "policy_cn_lpr_1y_month_end"));
  const fx = macro.equivalents.find((g) => g.id === "fx_eur_usd_monthly_avg");
  assert.equal(fx.rel_tol, 0.0005);
    assert.deepEqual(fx.members.map((m) => [m.source, m.value_transform]), [["ecb", "reciprocal"], ["bis", "none"], ["bundesbank", "reciprocal"]]);
  assert.deepEqual(res.policy.params.macro, { limit: 60 });
  // 仅已加载源计入可用性
  const partial = buildSourceResilience([{ name: "bis" }], policy);
  const macroPartial = partial.capabilities.find((c) => c.capability === "macro");
  assert.equal(macroPartial.mode, "single_source");
  assert.deepEqual(macroPartial.crosscheck_available, ["bis"]);
});

test("admin static UI is localized in Chinese for data_status/auth enums while API contracts keep raw keys", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "admin", "static", "index.html"), "utf8");
  const js = fs.readFileSync(path.join(root, "admin", "static", "admin.js"), "utf8");
  // 表头：data_status / capability / provider / key 不再直接以英文标识显示
  assert.ok(!html.includes("<th>data_status</th>"), "表头不应直接显示 data_status");
  assert.ok(!/<th>(capability|provider|key)<\/th>/.test(html), "表头不直接使用英文 capability/provider/key");
  assert.equal((html.match(/<th>数据状态<\/th>/g) || []).length, 4, "4 处「数据状态」表头（归档/质量/数据源/数据来源）");
  assert.ok(html.includes("<th>主键</th>") && html.includes("<th>提供方</th>") && html.includes("<th>能力标识</th>"));
  // 枚举值中文映射（仅界面展示）：授权、数据状态、授权类型、变换方式、动作、聚合模式
  assert.ok(js.includes('"open-licensed": "开放许可"') && js.includes('"synthetic": "合成样例"'));
  assert.ok(js.includes('"sample": "合成样例"') && js.includes('"licensed": "开放许可"'));
  assert.ok(js.includes("function authLabel(v)") && js.includes("function statusLabel(v)") && js.includes("function countKeyLabel(k)"));
  assert.ok(js.includes('"月末值"') && js.includes('"取倒数"') && js.includes('"月均值"'));
  assert.ok(js.includes('"合成样例已实现"') && js.includes('"失败"') && js.includes('"健康巡检"'));
  // 日志详情中的英文键名改为中文标签
  assert.ok(!js.includes('"records=" +') && js.includes('"记录=" +') && js.includes('" 冲突=" +') && js.includes('" 来源=" +'));
  assert.ok(!js.includes('"schema " +') && js.includes('"结构 " +'));
  assert.ok(js.includes('badge(authLabel(') && js.includes('badge(statusLabel('));
  // 接口契约（查询参数与响应字段）仍使用原始英文键，不因界面中文化而改变
  assert.ok(js.includes('params.set("data_status"'));
  assert.ok(js.includes("/api/archive?") && js.includes("/api/sources"));
});
