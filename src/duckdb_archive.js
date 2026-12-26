"use strict";

// Synchronous facade over the asynchronous DuckDB Node API. The worker is
// short-lived by design so existing synchronous archive callers remain safe.
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const WORKER = path.join(ROOT, "tools", "duckdb_archive_worker.js");

function call(dbPath, action, payload) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const input = JSON.stringify({ dbPath, action, ...(payload || {}) });
  const result = cp.spawnSync(process.execPath, [WORKER], {
    input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error((result.stderr || result.stdout || "DuckDB worker failed").trim());
  let out;
  try { out = JSON.parse(result.stdout || "{}"); } catch (err) { throw new Error(`DuckDB worker 输出非法：${err.message}`); }
  if (!out.ok) throw new Error(out.error || "DuckDB archive operation failed");
  return out.result;
}

class DuckDBArchive {
  constructor(archiveDir, opts) {
    this.dir = path.resolve(archiveDir);
    this.dbPath = path.join(this.dir, "archive.duckdb");
    this.readOnly = Boolean(opts && opts.readOnly);
    if (!this.readOnly) fs.mkdirSync(this.dir, { recursive: true });
    if (this.readOnly && !fs.existsSync(this.dbPath)) return;
    // 只读打开不能再走 init 的 DDL：否则读写连接会与并发只读实例冲突并刷新文件元数据。
    if (this.readOnly) return;
    call(this.dbPath, "init");
  }
  append(capability, records, meta) {
    if (this.readOnly) throw new Error("DuckDBArchive 以只读模式打开，禁止 append");
    if (!Array.isArray(records) || records.length === 0) return { file: "archive.duckdb", written: 0, total_records: this._total(capability) };
    return call(this.dbPath, "append", { capability, records, meta: meta || {} });
  }
  read(capability) {
    if (!fs.existsSync(this.dbPath)) return [];
    return call(this.dbPath, "read", { capability });
  }
  stats() {
    if (!fs.existsSync(this.dbPath)) return { dir: this.dir, exists: false, updated_at: null, capabilities: {} };
    return { dir: this.dir, exists: true, ...call(this.dbPath, "stats") };
  }
  appendLog(kind, payload) { if (this.readOnly) throw new Error("DuckDBArchive 以只读模式打开，禁止 appendLog"); return call(this.dbPath, "append_log", { kind, payload }); }
  readLogs(kind, limit) { if (!fs.existsSync(this.dbPath)) return []; return call(this.dbPath, "read_logs", { kind, limit }); }
  _total(capability) { const s = this.stats(); return s.capabilities[capability] ? s.capabilities[capability].total_records : 0; }
}

module.exports = { DuckDBArchive };
