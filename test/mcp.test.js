"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const { createMcpHandler, DEFAULT_PROTOCOL_VERSION } = require("../mcp/server.js");
const { runAggregate } = require("../tools/academic_data_ops.js");

async function tempArchive() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mcp-test-"));
  const dataDir = path.join(dir, "data");
  await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
  await runAggregate({ dataDir, capability: "quote", source: "synthetic" });
  return { dir, dataDir };
}

test("mcp handler: initialize negotiation, notifications, ping and tools/list", async () => {
  const { dir, dataDir } = await tempArchive();
  try {
    const handler = createMcpHandler({ dataDir });
    let res = await handler.handle({
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    assert.equal(res.id, 1);
    assert.equal(res.result.protocolVersion, "2024-11-05");
    assert.equal(res.result.capabilities.tools.listChanged, false);
  assert.equal(res.result.serverInfo.name, "academic-research");
    assert.match(res.result.instructions, /合成样例/);

    res = await handler.handle({
      jsonrpc: "2.0", id: 2, method: "initialize",
      params: { protocolVersion: "1999-01-01", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    assert.equal(res.result.protocolVersion, DEFAULT_PROTOCOL_VERSION);

    // 通知没有响应。
    res = await handler.handle({ jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(res, null);

    res = await handler.handle({ jsonrpc: "2.0", id: 3, method: "ping" });
    assert.deepEqual(res.result, {});

    res = await handler.handle({ jsonrpc: "2.0", id: 4, method: "tools/list" });
    assert.deepEqual(res.result.tools.map((t) => t.name).sort(), [
      "fetch_provider_data", "fetch_realtime_data", "get_archive_status", "get_data_dictionary", "list_capabilities", "list_sources",
      "quant_backtest", "quant_batch_query", "quant_catalog", "quant_factor", "quant_fetch", "quant_query", "quant_research", "quant_screen", "quant_status", "quant_validate", "query_archive", "query_batch",
    ]);
    assert.ok(res.result.tools.every((t) => t.annotations && t.annotations.readOnlyHint === true
      && t.annotations.destructiveHint === false));
    assert.ok(res.result.tools.filter((t) => !["fetch_realtime_data", "query_batch"].includes(t.name)).every((t) => t.annotations.openWorldHint === false));
    assert.equal(res.result.tools.find(t => t.name === "query_batch").annotations.openWorldHint, true);
    const realtimeTool = res.result.tools.find((t) => t.name === "fetch_realtime_data");
    assert.equal(realtimeTool.annotations.openWorldHint, true, "realtime tool talks to open-licensed upstream sources");
    assert.ok(realtimeTool.inputSchema.properties.capability.enum.includes("aShareSpot"));
    assert.ok(realtimeTool.inputSchema.properties.capability.enum.includes("sector"));
    const queryTool = res.result.tools.find((t) => t.name === "query_archive");
    assert.equal(queryTool.inputSchema.properties.capability.enum.length, 130);
    assert.equal(queryTool.inputSchema.properties.latest.default, true);
    const fetchTool = res.result.tools.find((t) => t.name === "fetch_provider_data");
    assert.deepEqual(fetchTool.inputSchema.required, ["capability"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp handler: tools are read-only and return archive/provider payloads; errors are tool errors", async () => {
  const { dir, dataDir } = await tempArchive();
  try {
    const handler = createMcpHandler({ dataDir });
    const call = (id, name, args) => handler.handle({
      jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args || {} },
    });

    let res = await call(1, "list_capabilities");
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.record_schema.version, 2);
    assert.equal(res.result.structuredContent.capabilities.length, 130);
    assert.equal(res.result.structuredContent.capabilities.find((c) => c.id === "quote").archive.total_records, 10);

    // 默认 latest=true：两次聚合的 quote 归并为 5 条最新快照。
    res = await call(2, "query_archive", { capability: "quote" });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.filters.latest, true);
    assert.equal(res.result.structuredContent.total, 5);
    assert.equal(res.result.structuredContent.items.length, 5);
    assert.equal(res.result.structuredContent.meta.data_status, "sample");
    assert.equal(res.result.structuredContent.meta.record_schema_version, 2);

    res = await call(3, "query_archive", { capability: "quote", latest: false, limit: 500 });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.total, 10);
    assert.ok(res.result.structuredContent.items.every((x) => x.schema_version === 2 && x.batch_id));

    res = await call(4, "fetch_provider_data", { capability: "quote", code: "sh600519", limit: 2 });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.data.rows.length, 2);
    assert.equal(res.result.structuredContent.meta.data_status, "sample");
    assert.equal(res.result.structuredContent.provider.authorization, "synthetic");

    res = await call(5, "fetch_provider_data", { capability: "kline", code: "sh600519", period: "year" });
    assert.equal(res.result.isError, true);
    assert.equal(res.result.structuredContent.ok, false);
    assert.equal(res.result.structuredContent.error.code, "INVALID_PARAM");

    res = await call(50, "fetch_provider_data", { capability: "quote", limit: true });
    assert.equal(res.result.isError, true);
    assert.equal(res.result.structuredContent.error.code, "INVALID_PARAM");

    res = await call(6, "get_archive_status");
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.archive.parsed_records, 10);
    assert.equal(res.result.structuredContent.quality.ok, true);

    res = await call(61, "list_sources");
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.summary.enabled, 36);
    assert.ok(res.result.structuredContent.sources.some((s) => s.id === "ecb" && s.status === "enabled"));
    assert.equal(res.result.structuredContent.archive.total_records, 10);

    res = await call(62, "get_data_dictionary");
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.dictionary.capabilities.length, 130);
    assert.ok(res.result.structuredContent.dictionary.providers.some((p) => p.id === "rba"));

    res = await call(7, "not_a_tool", {});
    assert.equal(res.error.code, -32602);

    res = await handler.handle({ jsonrpc: "2.0", id: 8, method: "unknown/method" });
    assert.equal(res.error.code, -32601);
    res = await handler.handle("not-an-object");
    assert.equal(res.error.code, -32600);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp stdio process: newline-delimited JSON-RPC on stdout only", { timeout: 15000 }, async () => {
  const { dir, dataDir } = await tempArchive();
  const callLogPath = path.join(dir, "api_calls.jsonl");
  const child = spawn(process.execPath, [
    path.join(__dirname, "..", "mcp", "server.js"), "--data-dir", dataDir,
    "--call-log", callLogPath,
  ], { stdio: ["pipe", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", (d) => { stderr += d; });

  const messages = [
    {
      jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    {
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "query_archive", arguments: { capability: "quote", limit: 5 } },
    },
  ];
  let closed = false;
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`stdio timeout; stdout=${stdout}; stderr=${stderr}`)), 8000);
      const check = () => {
        const lines = stdout.split("\n").filter((l) => l.trim());
        if (lines.length < 3) return;
        clearTimeout(timer);
        try {
          assert.equal(lines.length, 3);
          const parsed = lines.map((l) => JSON.parse(l));
          assert.equal(parsed[0].id, 1);
          assert.equal(parsed[0].result.protocolVersion, "2024-11-05");
          assert.equal(parsed[1].id, 2);
          assert.equal(parsed[1].result.tools.length, 18);
          assert.equal(parsed[2].id, 3);
          assert.equal(parsed[2].result.isError, false);
          assert.equal(parsed[2].result.structuredContent.total, 5);
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      child.stdout.on("data", check);
      child.on("error", reject);
      child.stdin.write(messages.map((m) => JSON.stringify(m)).join("\n") + "\n");
    });
    child.stdin.end();
    await new Promise((resolve) => {
      child.on("close", () => { closed = true; resolve(); });
      const timer = setTimeout(() => { if (!closed) { child.kill(); resolve(); } }, 2000);
      timer.unref();
    });
    assert.equal(stderr, "");
    const logLines = fs.readFileSync(callLogPath, "utf8").trim().split(/\r?\n/).filter((l) => l.trim());
    assert.equal(logLines.length, 4);
    const entries = logLines.map((l) => JSON.parse(l));
    assert.ok(entries.every((e) => e.kind === "api_call" && e.transport === "mcp_stdio"));
    const initEntry = entries.find((e) => e.rpc_method === "initialize");
    assert.equal(initEntry.ok, true);
    const notificationEntry = entries.find((e) => e.rpc_method === "notifications/initialized");
    assert.equal(notificationEntry.status, "notification");
    const callEntry = entries.find((e) => e.tool === "query_archive");
    assert.equal(callEntry.ok, true);
    assert.equal(callEntry.action, "tools/call query_archive");
    assert.equal(typeof callEntry.duration_ms, "number");
  } finally {
    child.stdin.end();
    if (child.exitCode === null) child.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp handler: fetch_realtime_data delegates to the realtime gateway and maps errors to tool errors", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mcp-realtime-"));
  try {
    const seen = [];
    const fakeGateway = {
      async fetch(capability, params) {
        seen.push({ capability, params });
        if (capability === "finance") {
          const err = new Error("能力 finance 未开放实时查询");
          err.code = "REALTIME_NOT_SUPPORTED";
          throw err;
        }
        return {
          ok: true, api_version: "v1", mode: "realtime", capability, params, source: "fake-upstream",
          provider: { name: "fake-upstream", authorization: "open-licensed" },
          data: { rows: [{ code: params.code || "sh600519", price: 1.23 }] },
          meta: { cache: "miss", cached: false, coalesced: false, data_status: "open-licensed", ttl_ms: 3000 },
        };
      },
    };
    const handler = createMcpHandler({ dataDir: path.join(dir, "data"), realtimeGateway: fakeGateway });
    let res = await handler.handle({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "fetch_realtime_data", arguments: { capability: "aShareSpot", params: { code: "sz000001", limit: 5 } } },
    });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.ok, true);
    assert.equal(res.result.structuredContent.mode, "realtime");
    assert.equal(res.result.structuredContent.capability, "aShareSpot");
    assert.equal(res.result.structuredContent.source, "fake-upstream");
    assert.deepEqual(res.result.structuredContent.params, { code: "sz000001", limit: 5 });
    assert.equal(res.result.structuredContent.data.rows[0].code, "sz000001");
    assert.equal(res.result.structuredContent.meta.cache, "miss");
    assert.deepEqual(seen, [{ capability: "aShareSpot", params: { code: "sz000001", limit: 5 } }]);
    // Omitted params -> empty object passed to gateway (gateway applies policy defaults).
    res = await handler.handle({
      jsonrpc: "2.0", id: 2, method: "tools/call",
      params: { name: "fetch_realtime_data", arguments: { capability: "sector" } },
    });
    assert.equal(res.result.isError, false);
    assert.deepEqual(seen[1], { capability: "sector", params: {} });
    // Gateway errors become tool errors with structured code.
    res = await handler.handle({
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "fetch_realtime_data", arguments: { capability: "finance" } },
    });
    assert.equal(res.result.isError, true);
    assert.equal(res.result.structuredContent.ok, false);
    assert.equal(res.result.structuredContent.error.code, "REALTIME_NOT_SUPPORTED");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp handler: query_batch returns ordered mixed results and coalesces repeated work", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-mcp-batch-"));
  try {
    let calls = 0;
    const fakeGateway = {
      async fetch(capability, params) {
        calls += 1;
        return { ok: true, capability, params, data: { rows: [{ code: "sh600519" }] }, meta: { cache: "miss" } };
      },
    };
    const handler = createMcpHandler({ dataDir: path.join(dir, "data"), realtimeGateway: fakeGateway });
    const res = await handler.handle({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: "query_batch", arguments: { queries: [
        { mode: "realtime", capability: "quote", params: { code: "sh600519" } },
        { mode: "realtime", capability: "quote", params: { code: "sh600519" } },
        { mode: "realtime", capability: "finance", params: {} },
      ] } },
    });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.total, 3);
    assert.equal(res.result.structuredContent.failed, 0);
    assert.equal(calls, 2);
    assert.equal(res.result.structuredContent.results[0].capability, "quote");
    assert.equal(res.result.structuredContent.results[1].capability, "quote");
    assert.equal(res.result.structuredContent.results[2].capability, "finance");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
