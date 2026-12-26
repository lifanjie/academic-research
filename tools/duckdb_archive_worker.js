#!/usr/bin/env node
"use strict";
const fs = require("fs");
const { DuckDBInstance } = require("@duckdb/node-api");
const { RECORD_SCHEMA_VERSION } = require("../src/catalog");
const { ALLOWED_AUTHORIZATION } = require("../src/service");

async function main(input) {
  const dbPath = input.dbPath;
  // 只读动作必须以 READ_ONLY 打开：既避免读路径变更文件，也允许与 API 只读实例
  // / 其他只读 worker 并发，不占用 DuckDB 的单写者锁。
  const isReadOnly = ["read", "stats", "read_logs"].includes(input.action);
  const instance = isReadOnly
    ? await DuckDBInstance.create(dbPath, { access_mode: "READ_ONLY" })
    : await DuckDBInstance.create(dbPath);
  const conn = await instance.connect();
  if (!isReadOnly) {
    await conn.run("CREATE TABLE IF NOT EXISTS records (id BIGINT, capability VARCHAR, key VARCHAR, source VARCHAR, authz VARCHAR, authorization_ref VARCHAR, data_status VARCHAR, archived_at VARCHAR, batch_id VARCHAR, params JSON, value JSON)");
    await conn.run("CREATE TABLE IF NOT EXISTS archive_meta (k VARCHAR PRIMARY KEY, v VARCHAR)");
    await conn.run("CREATE TABLE IF NOT EXISTS logs (id BIGINT, kind VARCHAR, payload JSON, created_at VARCHAR)");
    await conn.run("CREATE SEQUENCE IF NOT EXISTS archive_seq START 1");
  }
  if (input.action === "init") return { ok: true, result: { dbPath } };
  if (input.action === "append") {
    const rows = input.records || [];
    const capability = String(input.capability);
    const nowIso = new Date().toISOString();
    const batchId = input.meta && input.meta.batch_id || `batch-${nowIso.replace(/[-:.]/g, "")}-${process.pid}`;
    const prepared = rows.map((r) => {
      if (!r || typeof r !== "object" || !r.key || !r.source || !r.data_status || !Object.prototype.hasOwnProperty.call(r, "value")) throw new Error("归档记录缺少必填字段");
      if (!ALLOWED_AUTHORIZATION.has(r.authorization)) throw new Error(`归档记录 authorization 非合规值：${r.authorization}`);
      const ref = r.authorization_ref || r.authorizationRef || null;
      if (r.authorization === "open-licensed" && (!ref || !String(ref).trim())) throw new Error("open-licensed 归档记录缺少 authorization_ref");
      return { key: String(r.key), source: String(r.source), authorization: r.authorization, authorization_ref: ref, data_status: String(r.data_status), value: r.value, params: r.params || (input.meta && input.meta.params) || {} };
    });
    await conn.run("BEGIN TRANSACTION");
    try {
      const app = await conn.createAppender("records");
      for (const r of prepared) {
        app.appendBigInt(await nextId(conn)); app.appendVarchar(capability); app.appendVarchar(r.key); app.appendVarchar(r.source); app.appendVarchar(r.authorization); r.authorization_ref == null ? app.appendNull() : app.appendVarchar(String(r.authorization_ref)); app.appendVarchar(r.data_status); app.appendVarchar(nowIso); app.appendVarchar(batchId); app.appendVarchar(JSON.stringify(r.params)); app.appendVarchar(JSON.stringify(r.value)); app.endRow();
      }
      app.flushSync(); app.closeSync(); await conn.run("COMMIT");
    } catch (err) { await conn.run("ROLLBACK"); throw err; }
    const count = Number((await conn.runAndReadAll("SELECT COUNT(*) n FROM records WHERE capability = ?", [capability])).getRowObjects()[0].n);
    return { ok: true, result: { file: "archive.duckdb", written: prepared.length, total_records: count, batch_id: batchId } };
  }
  if (input.action === "read") {
    const q = input.capability ? "SELECT * FROM records WHERE capability = ? ORDER BY id" : "SELECT * FROM records ORDER BY id";
    const res = await conn.runAndReadAll(q, input.capability ? [String(input.capability)] : []);
    return { ok: true, result: res.getRowObjects().map(toRecord) };
  }
  if (input.action === "stats") {
    const rows = (await conn.runAndReadAll("SELECT capability, COUNT(*) total_records, MAX(archived_at) last_archived_at FROM records GROUP BY capability")).getRowObjects();
    const capabilities = {}; for (const r of rows) capabilities[String(r.capability)] = { total_records: Number(r.total_records), last_archived_at: r.last_archived_at, files: { duckdb: { file: "archive.duckdb", records: Number(r.total_records) } } };
    const updated = (await conn.runAndReadAll("SELECT MAX(archived_at) updated_at FROM records")).getRowObjects()[0].updated_at || null;
    return { ok: true, result: { updated_at: updated, capabilities } };
  }
  if (input.action === "append_log") {
    const app = await conn.createAppender("logs");
    app.appendBigInt(await nextId(conn)); app.appendVarchar(String(input.kind || "general")); app.appendVarchar(JSON.stringify(input.payload || {})); app.appendVarchar(new Date().toISOString()); app.endRow(); app.flushSync(); app.closeSync();
    return { ok: true, result: { written: 1 } };
  }
  if (input.action === "read_logs") {
    const q = input.kind ? "SELECT payload, created_at FROM logs WHERE kind = ? ORDER BY id DESC LIMIT ?" : "SELECT payload, created_at FROM logs ORDER BY id DESC LIMIT ?";
    const params = input.kind ? [String(input.kind), Number(input.limit) || 500] : [Number(input.limit) || 500];
    const rows = (await conn.runAndReadAll(q, params)).getRowObjects();
    return { ok: true, result: rows.map((r) => ({ ...JSON.parse(String(r.payload)), _created_at: String(r.created_at) })) };
  }
  throw new Error(`unknown action ${input.action}`);
}
async function nextId(conn) { return BigInt((await conn.runAndReadAll("SELECT nextval('archive_seq') n")).getRowObjects()[0].n); }
function toRecord(r) { return { schema_version: RECORD_SCHEMA_VERSION, capability: String(r.capability), key: String(r.key), source: String(r.source), authorization: String(r.authz), authorization_ref: r.authorization_ref == null ? null : String(r.authorization_ref), data_status: String(r.data_status), archived_at: String(r.archived_at), batch_id: String(r.batch_id), params: JSON.parse(String(r.params)), value: JSON.parse(String(r.value)) }; }
main(JSON.parse(fs.readFileSync(0, "utf8"))).then((x) => process.stdout.write(JSON.stringify(x))).catch((err) => { process.stderr.write(err.stack || String(err)); process.exitCode = 1; });
