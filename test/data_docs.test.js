"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { spawnSync } = require("child_process");

test("data dictionary generator output is in sync with catalog and config", () => {
  const cli = path.join(__dirname, "..", "tools", "generate_data_docs.js");
  const r = spawnSync(process.execPath, [cli, "--check"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /数据文档与代码一致/);
});
