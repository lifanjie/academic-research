"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { runAggregate } = require("../tools/academic_data_ops.js");
const { queryArchive, queryArchiveAsync, exportArchive, exportArchiveAsync, createExportStream } = require("../src/data_access.js");
const readModel = require("../src/read_model.js");
const { verify } = require("../tools/read_model.js");
const { createAdminServer } = require("../admin/server.js");

function tmpRoot(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), label));
}

function withModelDir(modelDir, fn) {
  const prev = process.env.ACADEMIC_READ_MODEL_DIR;
  process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
  return Promise.resolve().then(fn).finally(() => {
    if (prev === undefined) delete process.env.ACADEMIC_READ_MODEL_DIR; else process.env.ACADEMIC_READ_MODEL_DIR = prev;
  });
}

test("read model v3: incremental refresh appends only new JSONL tail, preserves SQL parity and atomic pointer", async () => {
  const root = tmpRoot("ar-readmodel-v3-inc-");
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  try {
    await withModelDir(modelDir, async () => {
      await runAggregate({ dataDir, capability: "quote", readModel: false });
      await runAggregate({ dataDir, capability: "kline", readModel: false });
      const first = await readModel.buildReadModel({ dataDir, modelDir });
      assert.equal(first.version, 3);
      assert.equal(first.write_mode, "full");
      assert.equal(first.rows, 10);
      assert.ok(fs.existsSync(path.join(modelDir, "current.json")));
      const firstFile = first.file;

      // unchanged manifest reuses the active model
      const reused = await readModel.buildReadModel({ dataDir, modelDir });
      assert.equal(reused.reused, true);
      assert.equal(reused.file, firstFile);

      // append new snapshots -> old model stale -> incremental build on the next build call
      await runAggregate({ dataDir, capability: "quote", readModel: false });
      let stale = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
      assert.equal(stale.meta.read_model, undefined, "stale v3 model must fall back to JSONL before rebuild");
      readModel.resetReadModelMetrics();
      const inc = await readModel.buildReadModel({ dataDir, modelDir });
      assert.equal(inc.version, 3);
      assert.equal(inc.write_mode, "incremental");
      assert.equal(inc.rows, 15);
      assert.notEqual(inc.file, firstFile, "new manifest fingerprint gets a new versioned model file");
      const m = readModel.getReadModelMetrics();
      assert.equal(m.incremental_builds, 1);
      assert.equal(m.full_builds, 0);

      const status = readModel.modelStatus(dataDir, { modelDir });
      assert.equal(status.fresh, true);
      assert.equal(status.model.version, 3);
      assert.equal(status.model.rows, 15);
      const v = await verify({ dataDir, modelDir, allCaps: true });
      assert.equal(v.ok, true, JSON.stringify(v.failure_details || v.error));
      assert.equal(v.failures, 0);
      assert.equal(v.fallbacks, 0);
      const actual = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
      assert.equal(actual.meta.read_model.engine, "duckdb");
      assert.equal(actual.meta.read_model.version, 3);
      assert.equal(actual.meta.read_model.write_mode, "incremental");
      assert.deepEqual(actual.items, queryArchive(dataDir, { capability: "quote", latest: true, limit: 50 }).items);

      // force rebuild remains available as an explicit escape hatch
      const forced = await readModel.buildReadModel({ dataDir, modelDir, force: true });
      assert.equal(forced.write_mode, "full");
      assert.equal(forced.rows, 15);
      assert.equal((await verify({ dataDir, modelDir, allCaps: true })).ok, true);
      const oldFiles = fs.readdirSync(modelDir).filter((f) => /^readmodel-.*\.duckdb$/.test(f));
      assert.equal(oldFiles.length, 1, "old model versions should be cleaned after pointer switch");
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("read model v3: streaming export uses one DuckDB stream and matches JSONL/CSV export byte-for-byte", async () => {
  const root = tmpRoot("ar-readmodel-v3-export-");
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  try {
    await withModelDir(modelDir, async () => {
      await runAggregate({ dataDir, capability: "quote", readModel: false });
      await runAggregate({ dataDir, capability: "kline", readModel: false });
      await readModel.buildReadModel({ dataDir, modelDir });

      for (const format of ["jsonl", "csv"]) {
        const expected = exportArchive(dataDir, { latest: true }, { format });
        const out = await createExportStream(dataDir, { latest: true }, { format });
        assert.equal(out.read_model && out.read_model.engine, "duckdb");
        assert.equal(out.read_model.version, 3);
        const chunks = [];
        for await (const chunk of out.chunks) chunks.push(chunk);
        const body = chunks.join("");
        assert.equal(body, expected.body, `${format} streaming body differs`);
        assert.equal(out.count, expected.count);
        assert.equal(out.total, expected.total);
        assert.equal(out.truncated, expected.truncated);
        const asyncOut = await exportArchiveAsync(dataDir, { latest: true }, { format });
        assert.equal(asyncOut.body, expected.body, `${format} async export body differs`);
      }

      const expectedLatestTotal = exportArchive(dataDir, { latest: true }, { format: "jsonl" }).total;
      const truncated = await createExportStream(dataDir, { latest: true }, { format: "jsonl", maxRows: 3 });
      assert.equal(truncated.read_model.engine, "duckdb");
      assert.equal(truncated.total, expectedLatestTotal);
      assert.equal(truncated.count, 3);
      assert.equal(truncated.truncated, true);
      const parts = [];
      for await (const c of truncated.chunks) parts.push(c);
      const lines = parts.join("").split("\n").filter(Boolean);
      assert.equal(lines.length, 3);
      assert.ok(lines.every((l) => JSON.parse(l).capability));
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("admin archive and export routes use the DuckDB read model and keep security headers", async () => {
  const root = tmpRoot("ar-readmodel-v3-admin-");
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  const password = "test-readmodel-admin-pass-789";
  try {
    await withModelDir(modelDir, async () => {
      await runAggregate({ dataDir, capability: "quote", readModel: false });
      await readModel.buildReadModel({ dataDir, modelDir });
      const server = createAdminServer({ password, dataDir });
      const port = await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
      const base = `http://127.0.0.1:${port}`;
      try {
        let r = await fetch(base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
        assert.equal(r.status, 200);
        const cookie = r.headers.get("set-cookie").split(";")[0];
        r = await fetch(base + "/api/archive?capability=quote&latest=true", { headers: { Cookie: cookie } });
        assert.equal(r.status, 200);
        const archive = await r.json();
        assert.equal(archive.meta.read_model.engine, "duckdb");
        assert.equal(archive.meta.read_model.version, 3);
        assert.equal(archive.total, 5);

        r = await fetch(base + "/api/archive/export?capability=quote&latest=true&format=jsonl", { headers: { Cookie: cookie } });
        assert.equal(r.status, 200);
        const body = await r.text();
        assert.equal(r.headers.get("x-export-rows"), "5");
        assert.equal(r.headers.get("x-export-truncated"), "false");
        assert.equal(r.headers.get("cache-control"), "no-store");
        assert.equal(r.headers.get("x-content-type-options"), "nosniff");
        assert.equal(body.trim().split("\n").length, 5);
        assert.equal(body, exportArchive(dataDir, { capability: "quote", latest: true }, { format: "jsonl" }).body);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
