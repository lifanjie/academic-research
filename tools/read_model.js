#!/usr/bin/env node
"use strict";

/**
 * DuckDB 归档/派生读模型 CLI。主归档使用 data/archive.duckdb，旧 JSONL 仅用于兼容迁移。
 *
 * 用法：
 *   node tools/read_model.js build  [--data-dir data] [--model-dir .cache/readmodel] [--force] [--json]
 *   node tools/read_model.js status [--data-dir data] [--model-dir .cache/readmodel] [--json]
 *   node tools/read_model.js verify [--data-dir data] [--model-dir .cache/readmodel] [--no-all-caps] [--json]
 *
 * build  : 读取 manifest + 各能力 JSONL，生成版本化 DuckDB 文件与 current.json 指针（manifest 指纹一致时复用）。
 * status : 查看当前模型信息以及是否与归档 manifest 指纹一致（stale 时查询自动回退 JSONL）。
 * verify : 双跑对比——对代表性查询与每个有记录能力，比较 JSONL 视图（queryArchive）与 DuckDB 读模型
 *          （queryArchiveAsync 且必须 meta.read_model.engine=duckdb）的 items/total/total_all/facets 等是否逐条一致；
 *          任何不一致或被回退都 exit 1。
 */

const fs = require("fs");
const path = require("path");
const util = require("util");

const ROOT = path.resolve(__dirname, "..");
const { queryArchive, queryArchiveAsync } = require(path.join(ROOT, "src", "data_access.js"));
const readModel = require(path.join(ROOT, "src", "read_model.js"));
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));

function parseArgs(argv) {
  const out = { cmd: argv[0] && !argv[0].startsWith("--") ? argv[0] : "status", json: false, force: false, allCaps: true };
  const start = argv[0] && !argv[0].startsWith("--") ? 1 : 0;
  for (let i = start; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--force") out.force = true;
    else if (a === "--no-all-caps") out.allCaps = false;
    else if (a === "--data-dir") out.dataDir = argv[++i];
    else if (a === "--model-dir") out.modelDir = argv[++i];
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function comparable(res) {
  return {
    ok: res.ok, api_version: res.api_version, capability: res.capability,
    filters: res.filters, total: res.total, total_all: res.total_all,
    offset: res.offset, limit: res.limit, returned: res.returned,
    items: res.items, facets: res.facets, archive: res.archive,
    data_status: res.meta && res.meta.data_status,
  };
}

function buildQuerySet(dataDir, allCaps, capsOverride) {
  const queries = [
    { name: "all-latest-default", query: { latest: true, limit: 100 } },
    { name: "all-latest-false", query: { latest: false, limit: 100, order: "desc" } },
    { name: "all-asc-offset", query: { latest: true, limit: 50, offset: 10, order: "asc" } },
    { name: "all-deep-page", query: { latest: true, limit: 500, offset: 300 } },
    { name: "all-source-filter", query: { latest: true, source: "akshare", limit: 100 } },
    { name: "all-data-status-filter", query: { latest: true, data_status: "sample", limit: 100 } },
    { name: "all-authorization-filter", query: { latest: true, authorization: "open-licensed", limit: 100 } },
    { name: "all-keyword-hit", query: { latest: true, q: "600519", limit: 100 } },
    { name: "all-keyword-miss", query: { latest: true, q: "no-such-keyword-xyz", limit: 10 } },
    { name: "all-empty-filter-combo", query: { latest: false, source: "no-such-source", data_status: "sample", limit: 10 } },
    { name: "all-offset-beyond", query: { latest: true, limit: 10, offset: 1000000 } },
  ];
  if (allCaps) {
    let caps = Array.isArray(capsOverride) ? capsOverride : null;
    if (!caps) {
      let manifest;
      try { manifest = JSON.parse(fs.readFileSync(path.join(dataDir, "manifest.json"), "utf8")); } catch (err) { manifest = null; }
      caps = manifest && manifest.capabilities ? Object.keys(manifest.capabilities) : [];
    }
    for (const cap of caps) {
      queries.push({ name: `${cap}:latest`, query: { capability: cap, latest: true, limit: 100 } });
      queries.push({ name: `${cap}:all-asc`, query: { capability: cap, latest: false, order: "asc", limit: 100 } });
      queries.push({ name: `${cap}:latest-offset`, query: { capability: cap, latest: true, limit: 20, offset: 5 } });
    }
  }
  return queries;
}

function primaryModel(dataDir) {
  const stats = new DuckDBArchive(dataDir, { readOnly: true }).stats();
  const rows = Object.values(stats.capabilities || {}).reduce((n, x) => n + Number(x.total_records || 0), 0);
  const dbPath = path.join(dataDir, "archive.duckdb");
  return {
    model: {
      version: 1, file: dbPath, path: dbPath, rows,
      capabilities: Object.keys(stats.capabilities || {}).length,
      capabilities_with_records: Object.keys(stats.capabilities || {}).length,
      engine: "duckdb", primary: true, size_bytes: fs.statSync(dbPath).size,
    },
    stats,
  };
}

async function verify(options) {
  const dataDir = path.resolve(options.dataDir || path.join(ROOT, "data"));
  const modelDir = path.resolve(options.modelDir || readModel.defaultModelDir());
  const primaryDuck = fs.existsSync(path.join(dataDir, "archive.duckdb"));
  if (primaryDuck) {
    const { model, stats } = primaryModel(dataDir);
    process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
    const caps = Object.keys(stats.capabilities || {});
    const queries = buildQuerySet(dataDir, options.allCaps !== false, caps);
    const failures = [];
    const modes = {};
    let checked = 0;
    let fallbacks = 0;
    const started = Date.now();
    for (const { name, query } of queries) {
      const expected = queryArchive(dataDir, query);
      const actual = await queryArchiveAsync(dataDir, query);
      checked += 1;
      const rm = actual && actual.meta && actual.meta.read_model;
      const engine = rm && rm.engine;
      const mode = rm ? (rm.query_mode || `v${rm.version}`) : "fallback";
      modes[mode] = (modes[mode] || 0) + 1;
      if (engine !== "duckdb") fallbacks += 1;
      const a = comparable(expected);
      const b = comparable(actual);
      if (engine !== "duckdb" || !util.isDeepStrictEqual(a, b)) {
        const diff = {};
        for (const k of Object.keys(a)) if (!util.isDeepStrictEqual(a[k], b[k])) diff[k] = { expected: Array.isArray(a[k]) ? `[${a[k].length} items]` : a[k], actual: Array.isArray(b[k]) ? `[${b[k].length} items]` : b[k] };
        failures.push({ query: name, params: query, engine: engine || null, mode, diff: Object.keys(diff).length ? diff : "read model not used" });
      }
    }
    return {
      ok: failures.length === 0 && fallbacks === 0,
      data_dir: dataDir, model, fresh: true, primary: true, query_modes: modes,
      queries_checked: checked, failures: failures.length, fallbacks,
      duration_ms: Date.now() - started,
      failure_details: failures.slice(0, 10),
    };
  }
  const status = readModel.modelStatus(dataDir, { modelDir });
  if (!status.engine_available) return { ok: false, error: "DuckDB 引擎不可用（@duckdb/node-api 缺失或 ACADEMIC_READMODEL=off）", status };
  if (!status.model) return { ok: false, error: "读模型不存在，请先执行 build", status };
  if (!status.fresh) return { ok: false, error: "读模型与当前归档 manifest 指纹不一致（stale），请重新 build", status };
  process.env.ACADEMIC_READ_MODEL_DIR = modelDir;
  const queries = buildQuerySet(dataDir, options.allCaps !== false);
  const failures = [];
  let checked = 0;
  let fallbacks = 0;
  const started = Date.now();
  for (const { name, query } of queries) {
    const expected = queryArchive(dataDir, query);
    const actual = await queryArchiveAsync(dataDir, query);
    checked += 1;
    const engine = actual && actual.meta && actual.meta.read_model && actual.meta.read_model.engine;
    if (engine !== "duckdb") fallbacks += 1;
    const a = comparable(expected);
    const b = comparable(actual);
    if (engine !== "duckdb" || !util.isDeepStrictEqual(a, b)) {
      const diff = {};
      for (const k of Object.keys(a)) if (!util.isDeepStrictEqual(a[k], b[k])) diff[k] = { expected: Array.isArray(a[k]) ? `[${a[k].length} items]` : a[k], actual: Array.isArray(b[k]) ? `[${b[k].length} items]` : b[k] };
      failures.push({ query: name, params: query, engine: engine || null, diff: Object.keys(diff).length ? diff : "read model not used" });
    }
  }
  return {
    ok: failures.length === 0 && fallbacks === 0,
    data_dir: dataDir, model: status.model, fresh: status.fresh,
    queries_checked: checked, failures: failures.length, fallbacks,
    duration_ms: Date.now() - started,
    failure_details: failures.slice(0, 10),
  };
}

async function main(argv) {
  const args = parseArgs(argv || []);
  if (args.help) {
    console.log("用法：node tools/read_model.js <build|status|verify> [--data-dir d] [--model-dir d] [--force] [--no-all-caps] [--json]");
    return 0;
  }
  const dataDir = path.resolve(args.dataDir || path.join(ROOT, "data"));
  const modelDir = path.resolve(args.modelDir || readModel.defaultModelDir());
  let out;
  const primaryDuck = fs.existsSync(path.join(dataDir, "archive.duckdb"));
  if (primaryDuck) {
    const { model } = primaryModel(dataDir);
    if (args.cmd === "build" || args.cmd === "status") { out = args.cmd === "build" ? { ok: true, action: "primary", model } : { ok: true, model, fresh: true, engine_available: true, primary: true, model_dir: modelDir }; if (args.json) console.log(JSON.stringify(out, null, 2)); else console.log(`${args.cmd === "build" ? "primary" : "fresh"}: file=${model.file} rows=${model.rows} caps=${model.capabilities_with_records}/${model.capabilities} size=${model.size_bytes} engine=duckdb`); return 0; }
    if (args.cmd === "verify") {
      out = await verify({ dataDir, modelDir, allCaps: args.allCaps });
      if (!args.json) {
        console.log(`verify ${out.ok ? "PASS" : "FAIL"} checked=${out.queries_checked || 0} failures=${out.failures || 0} fallbacks=${out.fallbacks || 0} duration_ms=${out.duration_ms || 0}`);
        if (out.error) console.log(`error: ${out.error}`);
      }
      if (args.json) console.log(JSON.stringify(out, null, 2));
      return out.ok ? 0 : 1;
    }
  }
  if (args.cmd === "build") {
    const info = await readModel.buildReadModel({ dataDir, modelDir, force: args.force === true });
    out = { ok: true, action: args.force ? "rebuilt" : (info.reused ? "reused" : "built"), model: info };
  } else if (args.cmd === "status") {
    out = readModel.modelStatus(dataDir, { modelDir });
  } else if (args.cmd === "verify") {
    out = await verify({ dataDir, modelDir, allCaps: args.allCaps });
    if (!args.json) {
      console.log(`verify ${out.ok ? "PASS" : "FAIL"} checked=${out.queries_checked || 0} failures=${out.failures || 0} fallbacks=${out.fallbacks || 0} duration_ms=${out.duration_ms || 0}`);
      if (out.error) console.log(`error: ${out.error}`);
    }
    if (args.json) console.log(JSON.stringify(out, null, 2));
    return out.ok ? 0 : 1;
  } else {
    throw new Error(`未知子命令：${args.cmd}`);
  }
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else {
    if (out.model) {
      console.log(`${out.action || (out.fresh ? "fresh" : "stale")}: file=${out.model.file} rows=${out.model.rows} caps=${out.model.capabilities_with_records}/${out.model.capabilities} size=${out.model.size_bytes} fingerprint=${out.model.fingerprint}`);
    } else console.log("model: none");
  }
  return 0;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code || 0; }).catch((err) => { console.error(err && err.stack ? err.stack : String(err)); process.exitCode = 1; });
}

module.exports = { main, verify, buildQuerySet, comparable };
