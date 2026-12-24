"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { runAggregate } = require("../tools/academic_data_ops.js");
const {
  queryArchive, queryArchiveAsync, exportArchive, exportArchiveAsync,
  getReadModelMetrics, resetArchiveMetrics,
} = require("../src/data_access.js");
const readModel = require("../src/read_model.js");
const { resetReadModelMetrics } = readModel;
const { verify } = require("../tools/read_model.js");

test("DuckDB read model: build, query equivalently (filters/latest/order/paging/facets), verify and reuse", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-readmodel-test-"));
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  const prevEnv = process.env.ACADEMIC_READ_MODEL_DIR;
  process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
  try {
    await runAggregate({ dataDir, capability: "quote", readModel: false });
    await runAggregate({ dataDir, capability: "kline", readModel: false });
    await runAggregate({ dataDir, capability: "quote", readModel: false }); // duplicate snapshots -> latest dedupe path
    const built = await readModel.buildReadModel({ dataDir, modelDir });
    assert.equal(built.engine, "duckdb");
    assert.ok(built.rows > 0);
    assert.equal(built.data_dir, path.resolve(dataDir));
    assert.ok(fs.existsSync(path.join(modelDir, "current.json")));
    assert.ok(fs.existsSync(path.join(modelDir, built.file)));
    const reused = await readModel.buildReadModel({ dataDir, modelDir });
    assert.equal(reused.reused, true);

    const status = readModel.modelStatus(dataDir, { modelDir });
    assert.equal(status.fresh, true);
    assert.equal(status.model.rows, built.rows);

    resetReadModelMetrics();
    resetArchiveMetrics();
    const queries = [
      { latest: true, limit: 100 },
      { latest: false, limit: 100, order: "asc" },
      { latest: true, limit: 3, offset: 1 },
      { latest: true, source: "synthetic", limit: 50 },
      { latest: true, data_status: "sample", limit: 50 },
      { latest: true, authorization: "synthetic", limit: 50 },
      { latest: true, q: "sh600519", limit: 50 },
      { latest: true, q: "no-such-keyword-xyz", limit: 10 },
      { latest: true, limit: 10, offset: 1_000_000 },
      { capability: "quote", latest: true, limit: 100 },
      { capability: "quote", latest: false, order: "asc", limit: 100 },
      { capability: "kline", latest: true, limit: 2, offset: 1 },
    ];
    for (const q of queries) {
      const expected = queryArchive(dataDir, q);
      const actual = await queryArchiveAsync(dataDir, q);
      assert.equal(actual.meta.read_model && actual.meta.read_model.engine, "duckdb", `read model should serve ${JSON.stringify(q)}`);
      assert.deepEqual(actual.items, expected.items, `items differ for ${JSON.stringify(q)}`);
      assert.equal(actual.total, expected.total);
      assert.equal(actual.total_all, expected.total_all);
      assert.equal(actual.returned, expected.returned);
      assert.deepEqual(actual.facets, expected.facets);
      assert.deepEqual(actual.filters, expected.filters);
      assert.equal(actual.meta.data_status, expected.meta.data_status);
      assert.deepEqual(actual.archive, expected.archive);
    }
    const m = getReadModelMetrics();
    assert.ok(m.hits >= queries.length);
    assert.equal(m.errors, 0);

    // exports are identical whether served via JSONL view or read model pages
    for (const format of ["jsonl", "csv"]) {
      const expected = exportArchive(dataDir, { latest: true }, { format });
      const actual = await exportArchiveAsync(dataDir, { latest: true }, { format });
      assert.equal(actual.body, expected.body);
      assert.equal(actual.count, expected.count);
      assert.equal(actual.truncated, expected.truncated);
    }

    // invalid params are rejected exactly like queryArchive
    await assert.rejects(() => queryArchiveAsync(dataDir, { capability: "no-such-cap" }), (err) => err.code === "INVALID_PARAM");
    await assert.rejects(() => queryArchiveAsync(dataDir, { order: "sideways" }), (err) => err.code === "INVALID_PARAM");

    // dual-run verification across representative + per-capability queries
    const v = await verify({ dataDir, modelDir, allCaps: true });
    assert.equal(v.ok, true, JSON.stringify(v.failure_details || v.error));
    assert.equal(v.failures, 0);
    assert.equal(v.fallbacks, 0);
    assert.ok(v.queries_checked >= 14);
  } finally {
    if (prevEnv === undefined) delete process.env.ACADEMIC_READ_MODEL_DIR; else process.env.ACADEMIC_READ_MODEL_DIR = prevEnv;
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("DuckDB read model: stale after archive append -> automatic JSONL fallback; rebuild restores duckdb path", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-readmodel-stale-"));
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  const prevEnv = process.env.ACADEMIC_READ_MODEL_DIR;
  process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
  try {
    await runAggregate({ dataDir, capability: "quote", readModel: false });
    const built = await readModel.buildReadModel({ dataDir, modelDir });
    let res = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
    assert.equal(res.meta.read_model.engine, "duckdb");
    const countBefore = res.total_all;

    // archive append -> manifest fingerprint changes -> model is stale
    await runAggregate({ dataDir, capability: "quote", readModel: false });
    resetReadModelMetrics();
    res = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
    assert.equal(res.meta.read_model, undefined, "stale model must not be used");
    assert.equal(res.total_all, countBefore * 2);
    assert.deepEqual(res.items, queryArchive(dataDir, { capability: "quote", latest: true, limit: 50 }).items);
    const m = getReadModelMetrics();
    assert.ok(m.stale >= 1);
    assert.equal(m.hits, 0);

    // status is stale until rebuild
    let status = readModel.modelStatus(dataDir, { modelDir });
    assert.equal(status.fresh, false);
    const rebuilt = await readModel.buildReadModel({ dataDir, modelDir });
    assert.equal(rebuilt.fingerprint !== built.fingerprint, true);
    status = readModel.modelStatus(dataDir, { modelDir });
    assert.equal(status.fresh, true);
    res = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
    assert.equal(res.meta.read_model.engine, "duckdb");
    assert.equal(res.total_all, countBefore * 2);
  } finally {
    if (prevEnv === undefined) delete process.env.ACADEMIC_READ_MODEL_DIR; else process.env.ACADEMIC_READ_MODEL_DIR = prevEnv;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
