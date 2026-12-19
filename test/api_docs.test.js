"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");

const {
  renderOpenApi, renderCapabilitiesMarkdown, targetFiles,
} = require("../tools/generate_api_docs.js");

test("generated API docs are in sync with code (openapi.json + capabilities.md)", () => {
  const files = targetFiles();
  assert.ok(fs.existsSync(files.openapi), "docs/api/openapi.json should exist; run tools/generate_api_docs.js");
  assert.ok(fs.existsSync(files.capabilities), "docs/api/capabilities.md should exist; run tools/generate_api_docs.js");
  assert.equal(
    fs.readFileSync(files.openapi, "utf8").replace(/\r\n/g, "\n"),
    renderOpenApi()
  );
  assert.equal(
    fs.readFileSync(files.capabilities, "utf8").replace(/\r\n/g, "\n"),
    renderCapabilitiesMarkdown()
  );

  const spec = JSON.parse(renderOpenApi());
  assert.equal(spec.openapi, "3.1.0");
  for (const p of [
    "/api/v1/health", "/api/v1/openapi.json", "/api/v1/catalog", "/api/v1/status",
    "/api/v1/archive", "/api/v1/archive/{capability}", "/api/v1/provider/{capability}",
  ]) {
    assert.ok(spec.paths[p], `OpenAPI path missing: ${p}`);
  }
  assert.equal(spec.components.schemas.Record.properties.authorization.enum.length, 2);
  assert.equal(spec.paths["/api/v1/archive"].get.parameters.length, 9);
});
