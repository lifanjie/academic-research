"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { createDataApiServer, isLoopbackHost } = require("../api/server.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

async function request(base, method, pathname, body, headers) {
  const opts = { method, headers: Object.assign({}, headers || {}) };
  if (body !== undefined) {
    if (!opts.headers["Content-Type"]) opts.headers["Content-Type"] = "application/json";
    opts.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  const r = await fetch(base + pathname, opts);
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (err) { /* non-JSON */ }
  return { status: r.status, headers: r.headers, text, data };
}

async function withApi(options, fn) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-api-test-"));
  const server = createDataApiServer(Object.assign({ dataDir }, options || {}));
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    return await fn({ base, dataDir, server });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

test("data API: health, openapi, catalog, provider, status and archive query semantics", async () => {
  await withApi({}, async ({ base, dataDir }) => {
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });

    let r = await request(base, "GET", "/api/v1/health");
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
  assert.equal(r.data.service, "academic-research");
    assert.equal(r.data.api_version, "v1");
    assert.equal(r.data.capabilities, 130);
    assert.equal(r.data.links.catalog, "/api/v1/catalog");
    assert.match(r.data.disclaimer, /不构成投资建议/);

    r = await request(base, "GET", "/api/v1/openapi.json");
    assert.equal(r.status, 200);
    assert.equal(r.data.openapi, "3.1.0");
    assert.ok(r.data.paths["/api/v1/archive/{capability}"]);
    assert.ok(r.data.paths["/api/v1/provider/{capability}"]);
    assert.equal(r.data.components.schemas.Record.properties.schema_version.type, "integer");

    r = await request(base, "GET", "/api/v1/catalog");
    assert.equal(r.status, 200);
    assert.equal(r.data.record_schema.version, 2);
    assert.equal(r.data.capabilities.length, 130);
    const quoteCap = r.data.capabilities.find((c) => c.id === "quote");
    assert.ok(quoteCap.fields.some((f) => f.name === "close" && f.unit === "元"));
    assert.equal(quoteCap.archive.total_records, 10);
    assert.equal(quoteCap.provider, "synthetic");
    assert.equal(quoteCap.data_status, "sample");

    r = await request(base, "GET", "/api/v1/status");
    assert.equal(r.status, 200);
    assert.equal(r.data.archive.parsed_records, 10);
    assert.equal(r.data.archive.schema_v2_records, 10);
    assert.equal(r.data.quality.ok, true);
    assert.equal(r.data.quality.provider_ok, true);
    assert.equal(r.data.logs.aggregation.entries, 2);

    r = await request(base, "GET", "/api/v1/sources");
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.summary.enabled, 36);
    assert.ok(r.data.sources.some((s) => s.id === "eurostat" && s.status === "enabled"));
    const akshare = r.data.sources.find((s) => s.id === "akshare");
    assert.ok(akshare);
    assert.equal(akshare.license_file_exists, true);
    assert.equal(akshare.provider_class, "AKShareProvider");
    assert.equal(r.data.archive.total_records, 10);
    assert.equal(r.data.archive.sources.synthetic, 10);

    r = await request(base, "GET", "/api/v1/data-dictionary");
    assert.equal(r.status, 200);
    assert.equal(r.data.dictionary.capabilities.length, 130);
    assert.ok(r.data.dictionary.providers.some((p) => p.id === "oecd"));

    r = await request(base, "GET", "/api/v1/provider/quote?code=sh600519&limit=2");
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.capability, "quote");
    assert.equal(r.data.params.limit, 2);
    assert.equal(r.data.provider.authorization, "synthetic");
    assert.equal(r.data.provider.authorization_ref, null);
    assert.equal(r.data.data.rows.length, 2);
    assert.equal(r.data.meta.data_status, "sample");
    assert.match(r.data.meta.disclaimer, /合成样例/);

    r = await request(base, "GET", "/api/v1/provider/kline?code=sh600519&period=year");
    assert.equal(r.status, 400);
    assert.equal(r.data.ok, false);
    assert.equal(r.data.error.code, "INVALID_PARAM");

    r = await request(base, "GET", "/api/v1/provider/unknown");
    assert.equal(r.status, 404);
    assert.equal(r.data.error.code, "CAPABILITY_NOT_FOUND");

    // 默认 latest=true：同一 source+key 只返回最新快照。
    r = await request(base, "GET", "/api/v1/archive/quote?limit=2&offset=1");
    assert.equal(r.status, 200);
    assert.equal(r.data.capability, "quote");
    assert.equal(r.data.filters.latest, true);
    assert.equal(r.data.total, 5);
    assert.equal(r.data.total_all, 10);
    assert.equal(r.data.items.length, 2);
    assert.equal(r.data.offset, 1);
    assert.equal(r.data.meta.data_status, "sample");
    assert.equal(r.data.meta.record_schema_version, 2);
    assert.equal(r.data.archive.capabilities.quote.total_records, 10);

    // latest=false：返回全部追加快照。
    r = await request(base, "GET", "/api/v1/archive?capability=quote&latest=false&limit=500");
    assert.equal(r.status, 200);
    assert.equal(r.data.filters.latest, false);
    assert.equal(r.data.total, 10);
    assert.equal(r.data.items.length, 10);
    assert.ok(r.data.items.every((x) => x.schema_version === 2 && x.batch_id && x.params.code === "sh600519"));
    assert.ok(r.data.items.every((x) => x.authorization_ref === null));

    // 筛选、关键词与排序。
    r = await request(base, "GET", "/api/v1/archive/quote?source=synthetic&data_status=sample&authorization=synthetic&q=sh600519");
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    r = await request(base, "GET", "/api/v1/archive/quote?source=other");
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 0);
    assert.equal(r.data.meta.data_status, "none");
    r = await request(base, "GET", "/api/v1/archive/quote?order=asc&latest=false&limit=10");
    assert.equal(r.status, 200);
    assert.equal(r.data.filters.order, "asc");
    assert.equal(r.data.items.length, 10);
    assert.ok(r.data.items[0].archived_at <= r.data.items[9].archived_at);
    const oldest = r.data.items[0].archived_at;
    r = await request(base, "GET", "/api/v1/archive/quote?order=desc&latest=false&limit=10");
    assert.equal(r.status, 200);
    assert.ok(r.data.items[0].archived_at >= r.data.items[9].archived_at);
    assert.ok(r.data.items[0].archived_at >= oldest);
    // offset 超出范围时，data_status 仍反映结果集而不是当前空分页。
    r = await request(base, "GET", "/api/v1/archive/quote?offset=100&limit=10");
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
    assert.equal(r.data.items.length, 0);
    assert.equal(r.data.meta.data_status, "sample");
    // 空 latest 查询参数按默认 true 处理。
    r = await request(base, "GET", "/api/v1/archive/quote?latest=");
    assert.equal(r.status, 200);
    assert.equal(r.data.filters.latest, true);
    assert.equal(r.data.total, 5);

    // 参数与路由错误。
    r = await request(base, "GET", "/api/v1/archive/quote?latest=maybe");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");
    r = await request(base, "GET", "/api/v1/archive?capability=unknown");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");
    r = await request(base, "GET", "/api/v1/archive/unknown");
    assert.equal(r.status, 404);
    assert.equal(r.data.error.code, "CAPABILITY_NOT_FOUND");
    r = await request(base, "GET", "/api/v1/nope");
    assert.equal(r.status, 404);
    r = await request(base, "GET", "/api/v1/archive/%E0%A4%A");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, "INVALID_PARAM");
    r = await request(base, "POST", "/api/v1/catalog", {});
    assert.equal(r.status, 405);
    assert.equal(r.headers.get("allow"), "GET");
    r = await request(base, "POST", "/not-an-api", {});
    assert.equal(r.status, 404);
    r = await request(base, "GET", "/api/v1/catalog", undefined, { Origin: "https://evil.example" });
    assert.equal(r.status, 403);
    assert.equal(r.data.error.code, "FORBIDDEN_ORIGIN");
  });
});

test("data API: optional bearer token protects data routes but not health/openapi", async () => {
  await withApi({ token: "test-api-token-123" }, async ({ base, dataDir }) => {
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
    let r = await request(base, "GET", "/api/v1/health");
    assert.equal(r.status, 200);
    r = await request(base, "GET", "/api/v1/openapi.json");
    assert.equal(r.status, 200);
    r = await request(base, "GET", "/api/v1/catalog");
    assert.equal(r.status, 401);
    assert.equal(r.data.error.code, "UNAUTHORIZED");
    assert.match(r.headers.get("www-authenticate"), /Bearer/);
    r = await request(base, "GET", "/api/v1/catalog", undefined, { Authorization: "Bearer wrong" });
    assert.equal(r.status, 401);
    r = await request(base, "GET", "/api/v1/catalog", undefined, { Authorization: "Bearer test-api-token-123" });
    assert.equal(r.status, 200);
    assert.equal(r.data.capabilities.length, 130);
    r = await request(base, "GET", "/api/v1/archive/quote");
    assert.equal(r.status, 401);
    r = await request(base, "GET", "/api/v1/archive/quote", undefined, { Authorization: "Bearer test-api-token-123" });
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 5);
  });
});

test("data API only accepts loopback hosts", () => {
  assert.equal(isLoopbackHost("127.0.0.1"), true);
  assert.equal(isLoopbackHost("127.8.9.10"), true);
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("::1"), true);
  assert.equal(isLoopbackHost("[::1]"), true);
  assert.equal(isLoopbackHost("0.0.0.0"), false);
  assert.equal(isLoopbackHost("192.168.1.10"), false);
  assert.equal(isLoopbackHost("example.com"), false);
  assert.throws(() => createDataApiServer({ host: "0.0.0.0", dataDir: os.tmpdir() }), /回环/);
});

test("data API read-only: querying a missing data directory does not create it", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-api-readonly-test-"));
  const dataDir = path.join(root, "missing-data");
  const server = createDataApiServer({ dataDir });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    let r = await request(base, "GET", "/api/v1/catalog");
    assert.equal(r.status, 200);
    assert.equal(r.data.capabilities.length, 130);
    r = await request(base, "GET", "/api/v1/archive/quote");
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 0);
    assert.equal(r.data.meta.data_status, "none");
    r = await request(base, "GET", "/api/v1/status");
    assert.equal(r.status, 200);
    assert.equal(r.data.quality.ok, false);
    assert.equal(fs.existsSync(dataDir), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("data API writes HTTP/MCP call log when callLogPath is configured", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-api-calllog-test-"));
  const dataDir = path.join(root, "data");
  const callLogPath = path.join(root, "logs", "api_calls.jsonl");
  const server = createDataApiServer({ dataDir, callLogPath });
  const port = await listen(server);
  const base = `http://127.0.0.1:${port}`;
  try {
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
    let r = await request(base, "GET", "/api/v1/catalog");
    assert.equal(r.status, 200);
    r = await request(base, "GET", "/api/v1/archive/quote?limit=2");
    assert.equal(r.status, 200);
    r = await request(base, "GET", "/api/v1/archive/unknown");
    assert.equal(r.status, 404);
    r = await request(base, "POST", "/mcp", {
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "query_archive", arguments: { capability: "quote", limit: 2 } },
    });
    assert.equal(r.status, 200);
    await new Promise((resolve) => setTimeout(resolve, 20));

    const lines = fs.readFileSync(callLogPath, "utf8").trim().split(/\r?\n/).filter((l) => l.trim());
    assert.ok(lines.length >= 4);
    const entries = lines.map((l) => JSON.parse(l));
    assert.ok(entries.every((e) => e.kind === "api_call" && typeof e.duration_ms === "number"));
    assert.ok(entries.every((e) => !("authorization" in e) && !("token" in e)));
    assert.ok(entries.some((e) => e.transport === "http" && e.method === "GET"
      && e.path === "/api/v1/catalog" && e.status === 200 && e.ok === true));
    assert.ok(entries.some((e) => e.transport === "http" && e.path === "/api/v1/archive/unknown"
      && e.status === 404 && e.ok === false));
    assert.ok(entries.some((e) => e.transport === "mcp_http" && e.rpc_method === "tools/call"
      && e.tool === "query_archive" && e.ok === true && e.action === "MCP tools/call query_archive"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("data API: per-IP rolling rate limit returns 429 with retry metadata", async () => {
  await withApi({ rateLimitPerMinute: 2 }, async ({ base }) => {
    const first = await request(base, "GET", "/api/v1/catalog?view=summary");
    const second = await request(base, "GET", "/api/v1/catalog?view=summary");
    const blocked = await request(base, "GET", "/api/v1/catalog?view=summary");
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.error.code, "RATE_LIMITED");
    assert.equal(blocked.headers.get("x-ratelimit-limit"), "2");
    assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
    const health = await request(base, "GET", "/api/v1/health");
    assert.equal(health.status, 200, "health probe remains available while data requests are limited");
  });
});

test("data API: MCP Streamable HTTP endpoint (stateless JSON response mode)", async () => {
  await withApi({}, async ({ base, dataDir }) => {
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
    // initialize
    let r = await request(base, "POST", "/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.jsonrpc, "2.0");
    assert.equal(r.data.id, 1);
    assert.equal(r.data.result.protocolVersion, "2025-03-26");
  assert.equal(r.data.result.serverInfo.name, "academic-research");
    assert.equal(r.data.result.capabilities.tools.listChanged, false);

    // 通知返回 202 且无响应体
    r = await request(base, "POST", "/mcp", { jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(r.status, 202);
    assert.equal(r.text, "");

    // tools/list
    r = await request(base, "POST", "/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.result.tools.map((t) => t.name).sort(), [
      "fetch_provider_data", "fetch_realtime_data", "get_archive_status", "get_data_dictionary", "list_capabilities", "list_sources",
      "quant_backtest", "quant_batch_query", "quant_catalog", "quant_factor", "quant_fetch", "quant_query", "quant_research", "quant_screen", "quant_status", "quant_validate", "query_archive", "query_batch",
    ]);
    assert.ok(r.data.result.tools.every((t) => t.annotations && t.annotations.readOnlyHint === true));

    // tools/call
    r = await request(base, "POST", "/mcp", {
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "query_archive", arguments: { capability: "quote", latest: false, limit: 2 } },
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.result.isError, false);
    assert.equal(r.data.result.structuredContent.total, 5);
    assert.equal(r.data.result.structuredContent.items.length, 2);
    assert.equal(r.data.result.structuredContent.meta.data_status, "sample");
    assert.match(r.data.result.content[0].text, /"items"/);

    // parse error / content type / method / origin
    r = await request(base, "POST", "/mcp", "{not-json");
    assert.equal(r.status, 400);
    assert.equal(r.data.error.code, -32700);
    r = await request(base, "POST", "/mcp", { jsonrpc: "2.0", id: 4, method: "tools/list" },
      { "Content-Type": "text/plain" });
    assert.equal(r.status, 415);
    r = await request(base, "GET", "/mcp");
    assert.equal(r.status, 405);
    r = await request(base, "POST", "/mcp", { jsonrpc: "2.0", id: 5, method: "tools/list" },
      { Origin: "https://evil.example" });
    assert.equal(r.status, 403);
  });
});

test("data API: batch endpoint preserves order, coalesces duplicates and isolates item errors", async () => {
  await withApi({}, async ({ base, dataDir }) => {
    await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
    const r = await request(base, "POST", "/api/v1/batch", {
      queries: [
        { mode: "archive", capability: "quote", params: { limit: 1 } },
        { mode: "archive", capability: "unknown", params: { limit: 1 } },
        { mode: "archive", capability: "quote", params: { limit: 1 } },
      ],
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.ok, true);
    assert.equal(r.data.total, 3);
    assert.equal(r.data.failed, 1);
    assert.equal(r.data.results[0].ok, true);
    assert.equal(r.data.results[1].ok, false);
    assert.equal(r.data.results[1].error.code, "INVALID_PARAM");
    assert.equal(r.data.results[2].ok, true);
    assert.deepEqual(r.data.results[2].items, r.data.results[0].items);
  });
});

test("REST and MCP: same authenticated catalog and one realtime cache", async () => {
  const { RealtimeGateway } = require("../src/realtime_gateway");
  const gateway = new RealtimeGateway({ sourceIds: "akshare,baostock" });
  let calls = 0;
  gateway.router.fetchWithFailover = async () => {
    calls++;
    return { ok: true, source: "akshare", data: { rows: [] }, meta: { authorization: "open-licensed" } };
  };
  const auth = { Authorization: "Bearer local-test" };
  await withApi({ realtimeGateway: gateway, token: "local-test" }, async ({ base }) => {
    const get = route => request(base, "GET", "/api/v1/" + route, undefined, auth);
    const call = (name, args) => request(base, "POST", "/mcp", {
      jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args },
    }, auth);
    assert.equal((await get("catalog?api_key=invalid")).status, 400);
    assert.equal((await get("catalog?category=invalid")).status, 400);
    assert.equal((await request(base, "POST", "/mcp", {}, { ...auth, "X-API-Key": "another" })).status, 400);
    const full = (await get("catalog?view=summary")).data;
    assert.equal(full.categories.length, 12);
    assert.ok(full.capabilities.every(c => c.category && !c.fields));
    const quote = full.capabilities.find(c => c.id === "quote");
    assert.equal(quote.realtime.backup_count, 1);
    const rest = await get("catalog?view=summary&category=market");
    const mcp = await call("list_capabilities", { view: "summary", category: "market" });
    assert.deepEqual(mcp.data.result.structuredContent.capabilities, rest.data.capabilities);
    assert.ok(rest.data.capabilities.every(c => c.category === "market"));
    assert.equal((await get("realtime/quote?limit=2")).status, 200);
    const result = await call("fetch_realtime_data", { capability: "quote", params: { limit: 2 } });
    assert.equal(result.data.result.structuredContent.meta.cache, "hit");
    assert.equal(calls, 1);
    const invalid = await call("fetch_realtime_data", { capability: "quote", params: { token: "invalid" } });
    assert.equal(invalid.data.result.structuredContent.error.code, "INVALID_PARAM");
    assert.equal(calls, 1);
  });
});
