"use strict";

/**
 * 历史数据本地镜像（"先下载保存，再高并发本地读"）。
 *
 * 用途：把 academic-research 数据 API 的归档导出（GET /api/v1/archive/export?format=jsonl）下载到本地目录，
 * 生成 mirror_manifest.json（每文件 rows / bytes / sha256 / sha256 校验），之后由 createMirrorReader 在进程内
 * 直接读内存（零上游请求、零网络），供下游（如 D:\dsh 8008 看板的历史数据）高并发查询。
 *
 * 语义：
 *   - 只读：不写 data/ 归档；只写调用方指定的 outDir（镜像目录）。
 *   - latest=true（默认）导出的记录按 source+key 只保留最新快照（由服务端 queryArchive 语义决定）；
 *     latest=false 导出全部快照。
 *   - fail-closed：任一能力导出失败/被截断/行数不符/JSON 非法 → 抛错且不更新 manifest（不会把残缺镜像当成功）。
 *   - 不含 API Key：请求头里的 key 由调用方传入，不写入 manifest/文件/日志。
 *   - 许可：镜像数据来自本地归档（开放许可来源，仅限学术研究、不再分发）；请勿把镜像目录公开或再次分发。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const MIRROR_MANIFEST = "mirror_manifest.json";
const MIRROR_VERSION = 1;

function sha256(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

async function archiveFingerprints(opts) {
  const o = opts || {};
  const f = o.fetchImpl || fetch;
  const base = normalizeBase(o.base);
  const headers = { accept: "application/json" };
  if (o.apiKey) headers["x-api-key"] = String(o.apiKey);
  const r = await withTimeout(f(base + "/api/v1/catalog", { headers }), o.timeoutMs, "catalog");
  if (!r.ok) throw new Error(`catalog 请求失败：HTTP ${r.status}`);
  const j = await r.json();
  const caps = Array.isArray(j && j.capabilities) ? j.capabilities : [];
  return Object.fromEntries(caps.filter((c) => c && c.id).map((c) => [String(c.id), {
    total_records: Number(c.archive && c.archive.total_records) || 0,
    last_archived_at: c.archive && c.archive.last_archived_at ? String(c.archive.last_archived_at) : null,
  }]));
}

function normalizeBase(base) {
  return String(base || "http://127.0.0.1:8787").replace(/\/+$/, "");
}

function withTimeout(promise, ms, label) {
  if (!Number.isInteger(ms) || ms <= 0) return promise;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label || "请求"}超时（${ms}ms）`)), ms);
    if (typeof timer.unref === "function") timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** `all:true` 时从 /api/v1/catalog 取"有归档记录"的能力列表。 */
async function listArchivedCapabilities(opts) {
  const o = opts || {};
  const f = o.fetchImpl || fetch;
  const base = normalizeBase(o.base);
  const headers = { accept: "application/json" };
  if (o.apiKey) headers["x-api-key"] = String(o.apiKey);
  const r = await withTimeout(f(base + "/api/v1/catalog", { headers }), o.timeoutMs, "catalog");
  if (!r.ok) throw new Error(`catalog 请求失败：HTTP ${r.status}`);
  const j = await r.json();
  const caps = Array.isArray(j && j.capabilities) ? j.capabilities : [];
  return caps
    .filter((c) => c && c.id && (c.archive ? Number(c.archive.total_records) > 0 : true))
    .map((c) => String(c.id));
}

/**
 * 下载归档快照到本地镜像目录。
 * @param {object} opts { base, apiKey, outDir, capabilities?: string[], all?: boolean, latest?: boolean, timeoutMs?, fetchImpl? }
 * @returns {Promise<object>} manifest
 */
async function pullMirror(opts) {
  const o = opts || {};
  const base = normalizeBase(o.base);
  const outDir = path.resolve(String(o.outDir || "."));
  const f = o.fetchImpl || fetch;
  const latest = o.latest !== false;
  const timeoutMs = Number.isInteger(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : 180000;
  const incremental = o.incremental === true;
  let caps = Array.isArray(o.capabilities) ? o.capabilities.map((c) => String(c).trim()).filter(Boolean) : [];
  if (o.all && caps.length === 0) caps = await listArchivedCapabilities({ base, apiKey: o.apiKey, fetchImpl: f, timeoutMs });
  caps = Array.from(new Set(caps));
  if (caps.length === 0) throw new Error("未指定 capabilities（或用 all:true 拉取全部有归档记录的能力）");

  let previous = null;
  let fingerprints = null;
  if (incremental) {
    try { previous = JSON.parse(fs.readFileSync(path.join(outDir, MIRROR_MANIFEST), "utf8")); } catch (err) { previous = null; }
    fingerprints = await archiveFingerprints({ base, apiKey: o.apiKey, fetchImpl: f, timeoutMs });
  }

  const fetched = [];
  const reused = [];
  for (const cap of caps) {
    const old = previous && previous.base === base && previous.latest === latest &&
      previous.source_fingerprints && previous.source_fingerprints[cap];
    const current = fingerprints && fingerprints[cap];
    const oldFile = previous && Array.isArray(previous.files) ? previous.files.find((x) => x.capability === cap) : null;
    if (incremental && old && current && JSON.stringify(old) === JSON.stringify(current) && oldFile && oldFile.file) {
      const target = path.join(outDir, oldFile.file);
      try {
        const text = fs.readFileSync(target, "utf8");
        const rows = text.split("\n").filter(Boolean).length;
        if (Buffer.byteLength(text, "utf8") === oldFile.bytes && rows === oldFile.rows && sha256(text) === oldFile.sha256) {
          reused.push({ ...oldFile, latest });
          continue;
        }
      } catch (err) { /* damaged or missing local file: fetch it again */ }
    }
    const url = `${base}/api/v1/archive/export?format=jsonl&capability=${encodeURIComponent(cap)}&latest=${latest ? "true" : "false"}`;
    const headers = { accept: "application/x-ndjson" };
    if (o.apiKey) headers["x-api-key"] = String(o.apiKey);
    let r;
    try {
      r = await withTimeout(f(url, { headers }), timeoutMs, `导出 ${cap}`);
    } catch (err) {
      throw new Error(`导出 ${cap} 失败：${err && err.message ? err.message : String(err)}`);
    }
    if (!r.ok) {
      let detail = "";
      try { detail = (await r.text()).slice(0, 200); } catch (err) { /* ignore */ }
      throw new Error(`导出 ${cap} 失败：HTTP ${r.status} ${detail}`.trim());
    }
    const text = await r.text();
    const rowsHeader = r.headers && typeof r.headers.get === "function" ? r.headers.get("x-export-rows") : null;
    const truncHeader = r.headers && typeof r.headers.get === "function" ? r.headers.get("x-export-truncated") : null;
    if (String(truncHeader) === "true") {
      throw new Error(`导出 ${cap} 被截断（X-Export-Truncated=true）；镜像不完整，拒绝写入 manifest`);
    }
    const body = String(text == null ? "" : text).replace(/\r\n/g, "\n");
    const lines = body.split("\n").filter((line) => line.length > 0);
    let parsed = 0;
    for (const line of lines) {
      try { JSON.parse(line); parsed += 1; } catch (err) { throw new Error(`导出 ${cap} 的 JSONL 第 ${parsed + 1} 行非法：${err.message}`); }
    }
    if (rowsHeader != null && String(rowsHeader).trim() !== "" && String(parsed) !== String(rowsHeader).trim()) {
      throw new Error(`导出 ${cap} 行数不一致：X-Export-Rows=${rowsHeader}，实际解析=${parsed}`);
    }
    fetched.push({ capability: cap, file: `${cap}.jsonl`, rows: parsed, bytes: Buffer.byteLength(body, "utf8"), sha256: sha256(body), text: body });
  }

  fs.mkdirSync(outDir, { recursive: true });
  const files = [];
  const byCapability = new Map(reused.map((x) => [x.capability, x]));
  for (const item of fetched) {
    const target = path.join(outDir, item.file);
    const tmp = path.join(outDir, `.${item.file}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, item.text, "utf8");
    fs.renameSync(tmp, target);
    byCapability.set(item.capability, { capability: item.capability, file: item.file, rows: item.rows, bytes: item.bytes, sha256: item.sha256, latest });
  }
  for (const cap of caps) if (byCapability.has(cap)) files.push(byCapability.get(cap));
  const manifest = {
    version: MIRROR_VERSION,
    generated_at: new Date().toISOString(),
    base,
    latest,
    incremental,
    source_fingerprints: Object.fromEntries(caps.map((cap) => [cap, fingerprints && fingerprints[cap] ? fingerprints[cap] :
      (previous && previous.source_fingerprints && previous.source_fingerprints[cap]) || null])),
    capabilities: files.map((x) => x.capability),
    files,
    total_rows: files.reduce((a, x) => a + x.rows, 0),
    total_bytes: files.reduce((a, x) => a + x.bytes, 0),
    note: "本地历史快照（来自 academic-research 数据 API 的归档导出）；仅限本地学术研究使用，不再分发；latest=true 表示每个 source+key 只保留最新快照。",
  };
  const mtmp = path.join(outDir, `.${MIRROR_MANIFEST}.${process.pid}.tmp`);
  fs.writeFileSync(mtmp, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.renameSync(mtmp, path.join(outDir, MIRROR_MANIFEST));
  return manifest;
}

/** 校验镜像目录：manifest 中每个文件存在、字节数/sha256/行数/JSON 合法性与 manifest 一致。 */
function verifyMirror(dir) {
  const d = path.resolve(String(dir || "."));
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(d, MIRROR_MANIFEST), "utf8"));
  } catch (err) {
    return { ok: false, errors: [`无法读取 ${MIRROR_MANIFEST}：${err.message}`], files: 0, rows: 0 };
  }
  const errors = [];
  let rows = 0;
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  for (const f of files) {
    const fp = path.join(d, String(f.file || ""));
    if (!f.file || !fs.existsSync(fp)) { errors.push(`缺少文件 ${f.file || "(未登记文件名)"}`); continue; }
    const text = fs.readFileSync(fp, "utf8");
    const bytes = Buffer.byteLength(text, "utf8");
    const hash = sha256(text);
    if (bytes !== f.bytes) errors.push(`${f.file} 字节数不一致：manifest=${f.bytes} 实际=${bytes}`);
    if (hash !== f.sha256) errors.push(`${f.file} sha256 不一致`);
    let n = 0;
    for (const line of text.split("\n")) {
      if (!line) continue;
      try { JSON.parse(line); n += 1; } catch (err) { errors.push(`${f.file} 第 ${n + 1} 行非法 JSON`); break; }
    }
    if (n !== f.rows) errors.push(`${f.file} 行数不一致：manifest=${f.rows} 实际=${n}`);
    rows += n;
  }
  if (manifest.total_rows != null && manifest.total_rows !== rows) errors.push(`total_rows 不一致：manifest=${manifest.total_rows} 实际=${rows}`);
  return { ok: errors.length === 0, errors, files: files.length, rows, manifest };
}

/**
 * 本地内存读取器：一次性载入镜像文件到内存，query 为同步纯内存过滤（高并发本地读）。
 * @param {string} dir 镜像目录
 */
function createMirrorReader(dir) {
  const d = path.resolve(String(dir || "."));
  const manifest = JSON.parse(fs.readFileSync(path.join(d, MIRROR_MANIFEST), "utf8"));
  const byCap = new Map();
  for (const f of manifest.files || []) {
    const text = fs.readFileSync(path.join(d, String(f.file)), "utf8");
    const items = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      items.push(JSON.parse(line));
    }
    byCap.set(f.capability, items);
  }
  return {
    manifest,
    capabilities() { return Array.from(byCap.keys()); },
    count(capability) { const a = byCap.get(capability); return a ? a.length : 0; },
    /** @param {{capability:string, source?:string, text?:string, limit?:number, offset?:number}} q */
    query(q) {
      const o = q || {};
      let items = byCap.get(o.capability) || [];
      if (o.source) items = items.filter((x) => x && x.source === o.source);
      if (o.text) {
        const needle = String(o.text).toLowerCase();
        items = items.filter((x) => JSON.stringify(x).toLowerCase().includes(needle));
      }
      const total = items.length;
      const offset = Number.isInteger(o.offset) && o.offset > 0 ? o.offset : 0;
      const limit = Number.isInteger(o.limit) && o.limit > 0 ? o.limit : 100;
      return { total, offset, limit, items: items.slice(offset, offset + limit) };
    },
  };
}

module.exports = {
  MIRROR_MANIFEST, MIRROR_VERSION,
  pullMirror, listArchivedCapabilities, verifyMirror, createMirrorReader,
};
