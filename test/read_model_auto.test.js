"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { runAggregate } = require("../tools/academic_data_ops.js");
const readModel = require("../src/read_model.js");
const { queryArchiveAsync, resetArchiveMetrics } = require("../src/data_access.js");
const { resetReadModelMetrics } = readModel;

test("auto rebuild after aggregate: default-enabled with configured model dir; rebuilds on each append; opt-out and non-default skip", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-readmodel-auto-"));
  const dataDir = path.join(root, "data");
  const modelDir = path.join(root, "readmodel");
  const prevModelDir = process.env.ACADEMIC_READ_MODEL_DIR;
  const prevOff = process.env.ACADEMIC_READMODEL;
  try {
    // 1) non-default dataDir without configured model dir -> skipped (no derived files created)
    delete process.env.ACADEMIC_READ_MODEL_DIR;
    delete process.env.ACADEMIC_READMODEL;
    const skip = await readModel.autoRebuildReadModel(dataDir, {});
    assert.equal(skip.skipped, true);
    assert.equal(skip.reason, "non-default-data-dir");

    // 2) configured model dir -> aggregate triggers automatic build
    process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
    resetReadModelMetrics();
    resetArchiveMetrics();
    const first = await runAggregate({ dataDir, capability: "quote" });
    assert.equal(first.ok, true);
    assert.ok(first.read_model && first.read_model.ok === true, `read_model result: ${JSON.stringify(first.read_model)}`);
    assert.equal(first.read_model.reused, false);
    assert.equal(first.read_model.rows, 5);
    assert.equal(readModel.modelStatus(dataDir, { modelDir }).fresh, true);
    let r = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
    assert.equal(r.meta.read_model.engine, "duckdb");
    assert.equal(r.total_all, 5);

    // 3) another aggregate appends -> model automatically rebuilt for the new manifest fingerprint
    const second = await runAggregate({ dataDir, capability: "quote" });
    assert.equal(second.ok, true);
    assert.ok(second.read_model && second.read_model.ok === true);
    assert.equal(second.read_model.reused, false);
    assert.equal(second.read_model.rows, 10);
    assert.equal(readModel.modelStatus(dataDir, { modelDir }).fresh, true);
    r = await queryArchiveAsync(dataDir, { capability: "quote", latest: true, limit: 50 });
    assert.equal(r.meta.read_model.engine, "duckdb");
    assert.equal(r.total_all, 10);
    assert.equal(r.total, 5);

    // 4) opt-out (readModel:false): archive append succeeds, model stays stale and queries fall back to JSONL
    const third = await runAggregate({ dataDir, capability: "kline", readModel: false });
    assert.equal(third.ok, true);
    assert.equal(third.read_model, undefined);
    assert.equal(readModel.modelStatus(dataDir, { modelDir }).fresh, false);
    resetReadModelMetrics();
    r = await queryArchiveAsync(dataDir, { capability: "kline", latest: true, limit: 50 });
    assert.equal(r.meta.read_model, undefined, "stale model falls back to JSONL view");
    assert.ok(readModel.getReadModelMetrics().stale >= 1);

    // 5) explicit rebuild restores DuckDB path; ACADEMIC_READMODEL=off makes auto rebuild skip
    const rebuilt = await readModel.autoRebuildReadModel(dataDir, { modelDir });
    assert.equal(rebuilt.ok, true);
    r = await queryArchiveAsync(dataDir, { capability: "kline", latest: true, limit: 50 });
    assert.equal(r.meta.read_model.engine, "duckdb");
    process.env.ACADEMIC_READMODEL = "off";
    const disabled = await readModel.autoRebuildReadModel(dataDir, { modelDir });
    assert.equal(disabled.skipped, true);
    assert.equal(disabled.reason, "disabled");
  } finally {
    if (prevModelDir === undefined) delete process.env.ACADEMIC_READ_MODEL_DIR; else process.env.ACADEMIC_READ_MODEL_DIR = prevModelDir;
    if (prevOff === undefined) delete process.env.ACADEMIC_READMODEL; else process.env.ACADEMIC_READMODEL = prevOff;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
