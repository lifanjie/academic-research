"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const lake = require("../src/quant_lake.js");
const query = require("../src/quant_query_service.js");

const LICENSE_REF = "licenses/baostock/TERMS.md";
const PROV = { source: "baostock", authorization: "open-licensed", authorization_ref: LICENSE_REF, fetched_at: "2026-12-25T00:00:00Z", revision: 0 };

function bar(date, close) {
  return {
    code: "sh600519", asset_type: "stock", trade_date: date, adjust: "none", open: close - 1, high: close + 1, low: close - 2,
    close, pre_close: close - 0.5, volume: 1000, amount: 100000, turnover_rate: 1, pct_chg: 1, tradestatus: 1, ...PROV,
  };
}
function factor(date, value) {
  return { code: "sh600519", trade_date: date, factor: value, factor_type: "hfq", base_adjust: "none", ...PROV };
}

async function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-quant-query-"));
  const lakeDir = path.join(root, "lake");
  await lake.addDatasetPart(lakeDir, "bars_daily_raw", [bar("2026-12-21", 101), bar("2026-12-22", 102), bar("2026-12-23", 103)], { now: () => new Date("2026-12-25T01:00:00Z") });
  await lake.addDatasetPart(lakeDir, "adj_factors", [factor("2026-12-21", 2), factor("2026-12-22", 2), factor("2026-12-23", 4)], { now: () => new Date("2026-12-25T01:00:00Z") });
  const first = await lake.buildQuantDb(lakeDir, { now: () => new Date("2026-12-25T02:00:00Z") });
  return { root, lakeDir, first, service: new query.QuantQueryService({ lakeDir, poolSize: 2, waitTimeoutMs: 1000 }) };
}

function closeService(service) {
  for (const p of service.pools.values()) p.closeIfIdle();
}

test("typed query pins snapshot, paginates with cursor binding, and filters with bound values", async () => {
  const f = await fixture();
  try {
    const first = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["code", "trade_date", "close"], codes: ["sh600519"], date_from: "2026-12-21", limit: 2 }, { service: f.service });
    assert.equal(first.ok, true);
    assert.equal(first.meta.returned, 2);
    assert.equal(first.meta.truncated, true);
    assert.ok(first.meta.next_cursor);
    assert.equal(first.meta.columns.find((c) => c.name === "close").unit, "CNY");
    assert.equal(first.evidence.snapshot_id, f.first.snapshot_id);
    assert.equal(first.data[0].trade_date, "2026-12-21");

    const next = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["code", "trade_date", "close"], codes: ["sh600519"], date_from: "2026-12-21", limit: 2, cursor: first.meta.next_cursor }, { service: f.service });
    assert.equal(next.ok, true);
    assert.deepEqual(next.data.map((r) => r.close), [103]);
    assert.equal(next.meta.truncated, false);
    assert.equal(next.meta.next_cursor, null);

    const mismatch = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["close"], codes: ["sh600519"], date_from: "2026-12-21", limit: 2, cursor: first.meta.next_cursor }, { service: f.service });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.error.code, "CURSOR_MISMATCH");

    const bound = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["close"], where: [{ field: "source", op: "=", value: "baostock' OR 1=1 --" }], limit: 1 }, { service: f.service });
    assert.equal(bound.ok, true, "value is bound as data, not interpolated into SQL");
    assert.equal(bound.data.length, 0);
    const badField = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["close; DROP TABLE bars_daily_raw"], limit: 1 }, { service: f.service });
    assert.equal(badField.ok, false);
    assert.equal(badField.error.code, "UNKNOWN_FIELD");
  } finally {
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("new snapshot is queryable while an old pinned snapshot keeps its rows and cursor", async () => {
  const f = await fixture();
  try {
    const oldPage1 = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date", "close"], limit: 2 }, { service: f.service });
    await lake.addDatasetPart(f.lakeDir, "bars_daily_raw", [bar("2026-12-24", 104), bar("2026-12-25", 105)], { now: () => new Date("2026-12-25T03:00:00Z") });
    const second = await lake.buildQuantDb(f.lakeDir, { now: () => new Date("2026-12-25T04:00:00Z") });
    assert.notEqual(second.snapshot_id, f.first.snapshot_id);
    assert.ok(fs.existsSync(f.first.path), "old DuckDB file must remain for in-flight/pinned readers");

    const current = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 10 }, { service: f.service });
    assert.equal(current.data.length, 5);
    assert.equal(current.evidence.snapshot_id, second.snapshot_id);

    const oldAgain = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 10, snapshot_id: f.first.snapshot_id }, { service: f.service });
    assert.equal(oldAgain.data.length, 3);
    assert.equal(oldAgain.evidence.snapshot_id, f.first.snapshot_id);
    const oldNext = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date", "close"], limit: 2, cursor: oldPage1.meta.next_cursor, snapshot_id: f.first.snapshot_id }, { service: f.service });
    assert.equal(oldNext.ok, true);
    assert.deepEqual(oldNext.data.map((r) => r.close), [103]);
    assert.equal(oldNext.evidence.snapshot_id, f.first.snapshot_id);

    const missing = await query.runTypedQuery({ dataset: "bars_daily_raw", snapshot_id: "snap-does-not-exist", limit: 1 }, { service: f.service });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, "SNAPSHOT_NOT_BUILT");
    assert.equal(missing.meta.status, 410);
  } finally {
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("adjusted views are explicit and qfq anchors to the pinned snapshot latest factor", async () => {
  const f = await fixture();
  try {
    const raw = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date", "close", "adjust"], limit: 10 }, { service: f.service });
    assert.deepEqual(raw.data.map((r) => r.close), [101, 102, 103]);
    assert.ok(raw.data.every((r) => r.adjust === "none"));
    const hfq = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date", "close", "adjust"], adjust: "hfq", limit: 10 }, { service: f.service });
    assert.deepEqual(hfq.data.map((r) => r.close), [202, 204, 412]);
    assert.ok(hfq.data.every((r) => r.adjust === "hfq"));
    assert.equal(hfq.meta.adjust, "hfq");
    const qfq = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["close"], adjust: "qfq", limit: 10 }, { service: f.service });
    assert.deepEqual(qfq.data.map((r) => r.close), [50.5, 51, 103]);
    const wrong = await query.runTypedQuery({ dataset: "adj_factors", fields: ["factor"], adjust: "hfq" }, { service: f.service });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.error.code, "INVALID_ADJUST");
  } finally {
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("connection pool bounds waiting and batch/status remain local read-only", async () => {
  const f = await fixture();
  const pool = new query.SnapshotConnectionPool(f.first.path, { size: 1, waitTimeoutMs: 10 });
  try {
    const c1 = await pool._acquire(10);
    await assert.rejects(() => pool._acquire(10), /等待超时/);
    pool._release(c1);
    assert.equal(pool.inUse, 0);
    assert.equal(pool.stats().total, 1);
  } finally { pool.closeIfIdle(); }
  try {
    const batch = await query.batchTypedQueries({ queries: [
      { dataset: "bars_daily_raw", fields: ["code"], limit: 1 },
      { dataset: "bars_daily_raw", fields: ["no_such_field"], limit: 1 },
    ], concurrency: 2 }, { service: f.service });
    assert.equal(batch.ok, true);
    assert.equal(batch.meta.succeeded, 1);
    assert.equal(batch.meta.failed, 1);
    assert.equal(batch.data[1].error.code, "UNKNOWN_FIELD");
    const status = await query.lakeStatus({ details: true }, { service: f.service });
    assert.equal(status.ok, true);
    assert.equal(status.data.built, true);
    const ds = status.data.datasets.find((x) => x.dataset === "bars_daily_raw");
    assert.equal(ds.min_date, "2026-12-21");
    assert.equal(ds.max_date, "2026-12-23");
    assert.equal(status.meta.read_only, true);
  } finally {
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("cursor request renews a snapshot lease and releases it on the last page", async () => {
  const f = await fixture();
  let clock = 1_000_000;
  const service = new query.QuantQueryService({ lakeDir: f.lakeDir, cursorLeaseMs: 1000, now: () => clock });
  try {
    const first = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1 }, { service });
    const pool = Array.from(service.pools.values())[0];
    assert.equal(pool.stats().leases, 1);
    const firstExpiry = query.decodeCursor(first.meta.next_cursor).lease_expires_at;
    clock += 500;
    const second = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1, cursor: first.meta.next_cursor }, { service });
    const secondExpiry = query.decodeCursor(second.meta.next_cursor).lease_expires_at;
    assert.ok(secondExpiry > firstExpiry, "续页应换发租约过期时间");
    const last = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1, cursor: second.meta.next_cursor }, { service });
    assert.equal(last.ok, true);
    assert.equal(pool.stats().leases, 0, "最后一页应立即释放租约");
  } finally {
    closeService(service);
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("expired cursor lease asks the client to restart from the first page", async () => {
  const f = await fixture();
  let clock = 2_000_000;
  const service = new query.QuantQueryService({ lakeDir: f.lakeDir, cursorLeaseMs: 1000, now: () => clock });
  try {
    const first = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1 }, { service });
    clock += 1001;
    const expired = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1, cursor: first.meta.next_cursor }, { service });
    assert.equal(expired.ok, false);
    assert.equal(expired.error.code, "SNAPSHOT_EXPIRED");
    assert.equal(expired.meta.status, 410);
  } finally {
    closeService(service);
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

test("active page lease protects a pinned snapshot while a newer snapshot pool is created", async () => {
  const f = await fixture();
  const service = new query.QuantQueryService({ lakeDir: f.lakeDir, maxSnapshots: 1 });
  try {
    const oldPage = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1 }, { service });
    await lake.addDatasetPart(f.lakeDir, "bars_daily_raw", [bar("2026-12-24", 104)], { now: () => new Date("2026-12-25T03:00:00Z") });
    const newer = await lake.buildQuantDb(f.lakeDir, { now: () => new Date("2026-12-25T04:00:00Z") });
    const current = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 10 }, { service });
    assert.equal(current.evidence.snapshot_id, newer.snapshot_id);
    const oldNext = await query.runTypedQuery({ dataset: "bars_daily_raw", fields: ["trade_date"], limit: 1, cursor: oldPage.meta.next_cursor }, { service });
    assert.equal(oldNext.ok, true);
    assert.ok(service.pools.size >= 2, "活动租约应允许旧快照池暂留，避免翻页失效");
  } finally {
    for (const pool of service.pools.values()) { for (const token of pool.leases.keys()) pool.releaseLease(token); pool.closeIfIdle(); }
    closeService(f.service);
    fs.rmSync(f.root, { recursive: true, force: true });
  }
});

