"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createMcpHandler } = require("../mcp/server");
const { createDataApiServer } = require("../api/server");

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}

test("quant MCP and REST transports expose read-only agent tools", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-quant-transport-"));
  const dataDir = path.join(root, "data");
  const handler = createMcpHandler({ dataDir, projectRoot: path.resolve(__dirname, "..") });
  try {
    const listed = await handler.handle({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    assert.ok(listed.result.tools.some((tool) => tool.name === "quant_catalog"));
    const catalog = await handler.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "quant_catalog", arguments: {} } });
    assert.equal(catalog.result.isError, false);
    assert.equal(catalog.result.structuredContent.data.read_only, true);

    const server = createDataApiServer({ dataDir });
    const port = await listen(server);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/v1/quant`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "quant_catalog", args: {} }),
      });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data.read_only, true);
      assert.ok(body.data.factors.length > 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
