"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { RECORD_SCHEMA_VERSION } = require("./catalog");
const { ALLOWED_AUTHORIZATION } = require("./service");
const { DuckDBArchive } = require("./duckdb_archive");

/**
 * 本地归档层：把归一化记录追加写入 DuckDB 文件。旧 JSONL 仅用于迁移兼容。
 * 每条记录保留来源 provider、授权类型、data_status 与归档时间，支持后续多源对拍。
 */
class LocalArchive {
  constructor(archiveDir, opts) {
    this.dir = path.resolve(archiveDir);
    this.backend = (opts && opts.backend) || process.env.ACADEMIC_STORAGE_BACKEND
      || (fs.existsSync(path.join(this.dir, "archive.duckdb")) ? "duckdb" : "jsonl");
    if (this.backend === "duckdb") {
      this.duckdb = new DuckDBArchive(this.dir, opts);
      return;
    }
    this.now = (opts && opts.now) || (() => Date.now());
    this.readOnly = Boolean(opts && opts.readOnly);
    // 只读打开（数据 API / 后台浏览）不创建目录，避免只读接口产生文件系统副作用。
    if (!this.readOnly) fs.mkdirSync(this.dir, { recursive: true });
    this.manifestPath = path.join(this.dir, "manifest.json");
    this.manifest = this._loadManifest();
  }

  _loadManifest() {
    if (fs.existsSync(this.manifestPath)) {
      let m;
      try {
        m = JSON.parse(fs.readFileSync(this.manifestPath, "utf8"));
      } catch (err) {
        // 不静默重建：已有 manifest 损坏时宁可报错，也不覆盖用户数据。
        throw new Error(`manifest.json 解析失败：${err.message}`);
      }
      if (!m || typeof m !== "object" || Array.isArray(m) || !m.capabilities
        || typeof m.capabilities !== "object" || Array.isArray(m.capabilities)) {
        throw new Error("manifest.json 结构不合法：缺少 capabilities 对象");
      }
      return m;
    }
    return {
      version: 2,
      record_schema: RECORD_SCHEMA_VERSION,
      created_at: new Date(this.now()).toISOString(),
      updated_at: null,
      capabilities: {},
    };
  }

  _saveManifest() {
    this.manifest.version = Math.max(Number(this.manifest.version) || 1, 2);
    this.manifest.record_schema = RECORD_SCHEMA_VERSION;
    this.manifest.updated_at = new Date(this.now()).toISOString();
    const tmp = this.manifestPath + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.manifest, null, 2), "utf8");
    fs.renameSync(tmp, this.manifestPath);
  }

  /**
   * 追加记录。records: [{capability,key,source,authorization,data_status,value?}...]
   * 返回 {file, written, total_records}
   */
  append(capability, records, meta) {
    if (this.duckdb) return this.duckdb.append(capability, records, meta);
    if (this.readOnly) throw new Error("LocalArchive 以只读模式打开，禁止 append");
    if (!Array.isArray(records) || records.length === 0) {
      return { file: null, written: 0, total_records: this._total(capability) };
    }
    const nowIso = new Date(this.now()).toISOString();
    const partition = (meta && meta.partition) || nowIso.slice(0, 10);
    const batchId = (meta && typeof meta.batch_id === "string" && meta.batch_id)
      || `batch-${nowIso.replace(/[-:.]/g, "")}-${crypto.randomBytes(4).toString("hex")}`;
    // 先整体校验并归一化；任一条不合规都不写入，避免半批数据落盘。
    const prepared = records.map((r) => {
      if (!r || typeof r !== "object" || Array.isArray(r)) throw new Error("归档记录必须是对象");
      if (typeof r.key !== "string" || !r.key) throw new Error("归档记录缺少 key");
      if (typeof r.source !== "string" || !r.source) throw new Error(`归档记录缺少 source（key=${r.key}）`);
      if (typeof r.data_status !== "string" || !r.data_status) {
        throw new Error(`归档记录缺少 data_status（key=${r.key}）`);
      }
      if (!Object.prototype.hasOwnProperty.call(r, "value")) {
        throw new Error(`归档记录缺少 value（key=${r.key}）`);
      }
      if (!ALLOWED_AUTHORIZATION.has(r.authorization)) {
        throw new Error(`归档记录 authorization 非合规值：${r.authorization}（key=${r.key}）`);
      }
      const authorizationRef = r.authorization_ref || r.authorizationRef || null;
      if (r.authorization === "open-licensed" && (typeof authorizationRef !== "string" || !authorizationRef.trim())) {
        throw new Error(`open-licensed 归档记录缺少 authorization_ref（key=${r.key}）`);
      }
      const params = r.params && typeof r.params === "object" && !Array.isArray(r.params)
        ? r.params
        : ((meta && meta.params && typeof meta.params === "object") ? meta.params : {});
      return {
        schema_version: RECORD_SCHEMA_VERSION,
        capability,
        key: r.key,
        source: r.source,
        authorization: r.authorization,
        authorization_ref: authorizationRef,
        data_status: r.data_status,
        archived_at: nowIso,
        batch_id: batchId,
        params,
        value: r.value,
      };
    });
    const capDir = path.join(this.dir, sanitize(capability));
    fs.mkdirSync(capDir, { recursive: true });
    const file = path.join(capDir, partition + ".jsonl");
    const lines = prepared.map((r) => JSON.stringify(r));
    fs.appendFileSync(file, lines.join("\n") + "\n", "utf8");
    const cap = this.manifest.capabilities[capability] || { total_records: 0, files: {} };
    cap.total_records = (cap.total_records || 0) + prepared.length;
    cap.last_archived_at = nowIso;
    cap.last_batch_id = batchId;
    cap.files = cap.files || {};
    cap.files[partition] = {
      file: path.relative(this.dir, file).replace(/\\/g, "/"),
      records: ((cap.files[partition] && cap.files[partition].records) || 0) + prepared.length,
      last_batch_id: batchId,
    };
    this.manifest.capabilities[capability] = cap;
    this._saveManifest();
    return {
      file: path.relative(this.dir, file).replace(/\\/g, "/"),
      written: prepared.length,
      total_records: cap.total_records,
      batch_id: batchId,
    };
  }

  _total(capability) {
    return (this.manifest.capabilities[capability] && this.manifest.capabilities[capability].total_records) || 0;
  }

  /** 读取某 capability 的全部归档记录（按写入顺序）。 */
  read(capability) {
    if (this.duckdb) return this.duckdb.read(capability);
    const cap = this.manifest.capabilities[capability];
    if (!cap || !cap.files) return [];
    const out = [];
    for (const part of Object.keys(cap.files).sort()) {
      const raw = cap.files[part] && cap.files[part].file;
      if (typeof raw !== "string" || !raw) continue;
      const file = path.resolve(this.dir, raw);
      const rel = path.relative(this.dir, file);
      // 只读取归档目录内的文件；越界条目由 check 报告，读取端直接跳过。
      if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) continue;
      if (!fs.existsSync(file)) continue;
      for (const line of fs.readFileSync(file, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try { out.push(JSON.parse(line)); } catch (err) { /* skip corrupt line */ }
      }
    }
    return out;
  }

  stats() {
    if (this.duckdb) return this.duckdb.stats();
    return {
      dir: this.dir,
      exists: fs.existsSync(this.manifestPath),
      updated_at: this.manifest.updated_at,
      capabilities: this.manifest.capabilities,
    };
  }
}

function sanitize(name) {
  return String(name).replace(/[^A-Za-z0-9_\-]/g, "_");
}

module.exports = { LocalArchive };
