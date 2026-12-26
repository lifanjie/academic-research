#!/usr/bin/env node
"use strict";

/**
 * 全量下载历史数据到本地（带 sha256 清单校验的本地镜像）。
 *
 * 两种来源：
 * 1) 默认（离线自导出，无需 API Key）：在进程内临时启动一个只读数据 API（回环随机端口、关闭鉴权/限流/调用日志），
 *    通过 HTTP `/api/v1/archive/export` 把本地 data/ 归档中全部有记录的能力导出到本地镜像目录；
 * 2) `--base <url>`（远程/已运行 API）：调用 history_mirror.pullMirror 从指定数据 API 下载，可用
 *    `--api-key-file <file>` 或环境变量 ACADEMIC_API_KEY 提供只读 API Key（不打印、不落盘）。
 *
 * 默认 `latest=false`：导出全部 append-only 快照（全量历史）；`--latest true` 可只导出每 source+key 最新快照。
 * 下载后执行 verifyMirror（逐文件 rows/bytes/sha256/JSON 校验），并写出 full_history_summary.json。
 * 只写 --out 指定的镜像目录，不修改 data/ 归档、不修改 logs/。
 *
 * 用法：
 *   node tools/download_full_history.js [--out .cache/history-full] [--data-dir data] [--latest false|true] [--json]
 *   node tools/download_full_history.js --base http://127.0.0.1:8787 --api-key-file <path> --out <dir> --json
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..");
const { pullMirror, verifyMirror } = require(path.join(ROOT, "src", "history_mirror.js"));
const { verifyHistoryCompleteness } = require(path.join(ROOT, "tools", "verify_history_mirror.js"));
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));

function parseArgs(argv) {
  const out = { out: path.join(ROOT, ".cache", "history-full"), dataDir: path.join(ROOT, "data"), latest: false, json: false, base: "", apiKeyFile: "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--data-dir") out.dataDir = argv[++i];
    else if (a === "--latest") out.latest = String(argv[++i]).toLowerCase() === "true";
    else if (a === "--base") out.base = argv[++i];
    else if (a === "--api-key-file") out.apiKeyFile = argv[++i];
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function readArchiveManifest(dataDir) {
  if (fs.existsSync(path.join(path.resolve(dataDir), "archive.duckdb")) && !fs.existsSync(path.join(path.resolve(dataDir), "manifest.json"))) {
    const stats = new DuckDBArchive(dataDir, { readOnly: true }).stats();
    return { exists: true, storage: "duckdb", updated_at: stats.updated_at || null, records: Object.values(stats.capabilities || {}).reduce((s, c) => s + Number(c.total_records || 0), 0), capabilities: Object.keys(stats.capabilities || {}).length };
  }
  try {
    const m = JSON.parse(fs.readFileSync(path.join(path.resolve(dataDir), "manifest.json"), "utf8"));
    const caps = Object.keys(m.capabilities || {});
    const total = Object.values(m.capabilities || {}).reduce((s, c) => s + (Number(c.total_records) || 0), 0);
    return { exists: true, updated_at: m.updated_at || null, records: total, capabilities: caps.length };
  } catch (err) {
    return { exists: false, error: err && err.message ? err.message : String(err) };
  }
}

async function localDownload(opts) {
  const { createDataApiServer } = require(path.join(ROOT, "api", "server.js"));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ar-full-history-"));
  const dataDir = path.resolve(opts.dataDir);
  const outDir = path.resolve(opts.out);
  const realtimeStub = { sharedCacheDir: "", fetch: async () => ({ ok: true }), statsSnapshot: () => ({}), coverage: () => ({}) };
  const server = createDataApiServer({
    host: "127.0.0.1", port: 0, dataDir, requireKey: false, token: "",
    keysFile: path.join(tmp, "keys.json"), quotaFile: path.join(tmp, "quota.jsonl"),
    callLogPath: "", rateLimitPerMinute: 0, dailyQuota: 0, workerCount: 1,
    realtimeGateway: realtimeStub, sharedCacheDir: "", providerCacheDir: path.join(tmp, "provider-cache"),
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const manifest = await pullMirror({
      base: `http://127.0.0.1:${port}`, outDir, all: true, latest: opts.latest, timeoutMs: 180000,
    });
    return { manifest, base: `http://127.0.0.1:${port}`, source: "local-archive-http-export" };
  } finally {
    await new Promise((resolve) => server.close(resolve));
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
}

async function main(argv) {
  const args = parseArgs(argv || []);
  if (args.help) {
    console.log("用法：node tools/download_full_history.js [--out .cache/history-full] [--data-dir data] [--latest false|true] [--base url --api-key-file file] [--json]");
    return 0;
  }
  const outDir = path.resolve(args.out);
  const started = Date.now();
  let pulled;
  if (args.base) {
    let apiKey = process.env.ACADEMIC_API_KEY || "";
    if (!apiKey && args.apiKeyFile) apiKey = fs.readFileSync(path.resolve(args.apiKeyFile), "utf8").trim();
    const manifest = await pullMirror({ base: args.base, apiKey, outDir, all: true, latest: args.latest, timeoutMs: 180000 });
    pulled = { manifest, base: args.base, source: "remote-api" };
  } else {
    pulled = await localDownload(args);
  }
  const verified = verifyMirror(outDir);
  const archiveManifest = readArchiveManifest(args.dataDir);
  const completeness = verifyHistoryCompleteness({ mirrorDir: outDir, dataDir: args.dataDir, requireAllSnapshots: !args.latest });
  const allOk = verified.ok === true && completeness.ok === true;
  const mirrorManifestPath = path.join(outDir, "mirror_manifest.json");
  const summary = {
    ok: allOk,
    generated_at: new Date().toISOString(),
    duration_ms: Date.now() - started,
    source: pulled.source,
    latest: args.latest,
    out_dir: outDir,
    capabilities: Array.isArray(pulled.manifest.capabilities) ? pulled.manifest.capabilities.length : 0,
    files: verified.files,
    rows: verified.rows,
    total_bytes: verified.total_bytes !== undefined ? verified.total_bytes : pulled.manifest.total_bytes,
    mirror_manifest_sha256: fs.existsSync(mirrorManifestPath) ? sha256File(mirrorManifestPath) : null,
    verified,
    completeness: { ok: completeness.ok, errors: completeness.errors, coverage: completeness.coverage },
    archive_manifest: archiveManifest,
    expected_full_rows: args.latest ? null : archiveManifest.records,
    rows_match_archive: args.latest ? null : completeness.coverage.rows_complete,
    per_capability_complete: completeness.coverage.per_capability_complete,
    disclaimer: "镜像数据仅用于学术研究数据整理，不构成投资建议；synthetic 为合成样例，open-licensed 以每条记录 authorization_ref 为准。",
  };
  if (!verified.ok) throw new Error(`镜像校验失败：${(verified.errors || []).join("；")}`);
  if (!completeness.ok) throw new Error(`全量完整性核对失败：${completeness.errors.join("；")}`);
  fs.writeFileSync(path.join(outDir, "full_history_summary.json"), JSON.stringify(summary, null, 2), "utf8");
  if (args.json) console.log(JSON.stringify(summary, null, 2));
  else console.log(`全量历史镜像完成：${summary.capabilities} 能力 / ${summary.rows} 行 / ${summary.total_bytes} 字节 → ${outDir}（verify=${verified.ok ? "ok" : "fail"}，逐能力完整=${summary.per_capability_complete ? "ok" : "fail"}）`);
  return summary.ok ? 0 : 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { main, parseArgs };
