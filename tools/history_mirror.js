#!/usr/bin/env node
"use strict";

/**
 * history_mirror.js — 历史数据"先下载保存，再本地高并发读"的运维 CLI。
 *
 * 用法：
 *   node tools/history_mirror.js pull --out <dir> [--base http://127.0.0.1:8787] [--capabilities quote,kline,... | --all] [--latest true|false] [--api-key-file <file>] [--json]
 *   node tools/history_mirror.js verify --dir <dir> [--json]
 *   node tools/history_mirror.js query --dir <dir> --capability quote [--source akshare] [--q 600519] [--limit 10] [--offset 0] [--json]
 *   node tools/history_mirror.js bench --dir <dir> [--rounds 5000] [--json]
 *
 * API Key：优先环境变量 ACADEMIC_API_KEY；或 --api-key-file 指向仅含 key 的文件（不打印、不写入 manifest）。
 * 输出目录只写镜像文件与 mirror_manifest.json；不修改 data/ 归档。
 */

const fs = require("fs");
const path = require("path");
const HM = require("../src/history_mirror.js");

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (k === "json" || k === "all" || k === "help" || k === "incremental") out[k] = true;
      else if (k === "no-latest") out.latest = "false";
      else out[k] = argv[++i];
    } else out._.push(a);
  }
  return out;
}

function keyOf(args) {
  if (process.env.ACADEMIC_API_KEY && String(process.env.ACADEMIC_API_KEY).trim()) return String(process.env.ACADEMIC_API_KEY).trim();
  if (args["api-key-file"]) return fs.readFileSync(String(args["api-key-file"]), "utf8").trim();
  return "";
}

function help() {
  console.log(`用法：
  node tools/history_mirror.js pull --out <dir> [--base http://127.0.0.1:8787] [--capabilities quote,kline,... | --all] [--latest true|false] [--incremental] [--api-key-file <file>] [--json]
  node tools/history_mirror.js verify --dir <dir> [--json]
  node tools/history_mirror.js query --dir <dir> --capability quote [--source akshare] [--q 600519] [--limit 10] [--offset 0] [--json]
  node tools/history_mirror.js bench --dir <dir> [--rounds 5000] [--json]

说明：pull 从数据 API 的 /api/v1/archive/export?format=jsonl 下载归档快照到本地镜像目录（manifest 含 rows/bytes/sha256）；
     verify 校验镜像完整；query/bench 使用进程内内存读取器（零网络）——历史数据先保存、再高并发本地读。
     pull --incremental 根据归档能力指纹复用未变化的本地文件，只重新下载发生变化或校验失败的能力。
     API Key 取 ACADEMIC_API_KEY 或 --api-key-file；不会打印/落盘。仅为学术研究数据整理，不构成投资建议。`);
}

async function main(argv) {
  const args = parseArgs(argv || []);
  const cmd = args._[0];
  if (!cmd || cmd === "help" || args.help) { help(); return 0; }
  const dir = args.dir || args.out || "";

  if (cmd === "pull") {
    const outDir = args.out || args.dir;
    if (!outDir) { console.error("pull 需要 --out <dir>"); return 1; }
    const caps = args.capabilities ? String(args.capabilities).split(",").map((s) => s.trim()).filter(Boolean) : [];
    const all = Boolean(args.all) || caps.length === 0;
    const latest = !(args.latest === "false" || args.latest === "0");
    const base = args.base || process.env.ACADEMIC_API_BASE || "http://127.0.0.1:8787";
    const timeoutMs = args.timeout ? parseInt(args.timeout, 10) : undefined;
    const manifest = await HM.pullMirror({ base: base, apiKey: keyOf(args), outDir: outDir, capabilities: caps, all: all, latest: latest, incremental: Boolean(args.incremental), timeoutMs: timeoutMs });
    if (args.json) { console.log(JSON.stringify(manifest, null, 2)); return 0; }
    console.log(`已下载历史镜像 → ${path.resolve(outDir)}（latest=${manifest.latest}）`);
    for (const f of manifest.files) console.log(`  ${f.capability.padEnd(22)} ${String(f.rows).padStart(7)} 行  ${String(f.bytes).padStart(10)} bytes  sha256=${f.sha256.slice(0, 12)}…`);
    console.log(`合计：${manifest.files.length} 个能力 / ${manifest.total_rows} 行 / ${manifest.total_bytes} bytes；manifest=${path.join(path.resolve(outDir), HM.MIRROR_MANIFEST)}`);
    return 0;
  }

  if (!dir) { console.error(cmd + " 需要 --dir <dir>"); return 1; }

  if (cmd === "verify") {
    const v = HM.verifyMirror(dir);
    if (args.json) { console.log(JSON.stringify(v, null, 2)); }
    else {
      console.log(`镜像校验 ${v.ok ? "✓ 通过" : "✗ 失败"}：${v.files} 个文件 / ${v.rows} 行` + (v.errors.length ? `；${v.errors.join("；")}` : ""));
    }
    return v.ok ? 0 : 1;
  }

  if (cmd === "query") {
    if (!args.capability) { console.error("query 需要 --capability <id>"); return 1; }
    const reader = HM.createMirrorReader(dir);
    const res = reader.query({
      capability: args.capability, source: args.source || undefined, text: args.q || undefined,
      limit: args.limit ? parseInt(args.limit, 10) : 10, offset: args.offset ? parseInt(args.offset, 10) : 0,
    });
    if (args.json) { console.log(JSON.stringify(res, null, 2)); return 0; }
    console.log(`capability=${args.capability} total=${res.total} offset=${res.offset} limit=${res.limit} returned=${res.items.length}`);
    for (const it of res.items.slice(0, 5)) console.log("  " + JSON.stringify(it).slice(0, 300));
    return 0;
  }

  if (cmd === "bench") {
    const reader = HM.createMirrorReader(dir);
    const caps = reader.capabilities().filter((c) => reader.count(c) > 0);
    if (!caps.length) { console.error("镜像为空，无法 bench"); return 1; }
    const rounds = Math.max(1, parseInt(args.rounds || "5000", 10) || 5000);
    const t0 = process.hrtime.bigint();
    let returned = 0;
    for (let i = 0; i < rounds; i++) {
      const cap = caps[i % caps.length];
      const res = reader.query({ capability: cap, limit: 50, offset: i % Math.max(1, reader.count(cap) - 49) });
      returned += res.items.length;
    }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const out = {
      mode: "local-memory", rounds: rounds, qps: Math.round((rounds / ms) * 100) / 100, elapsed_ms: Math.round(ms * 100) / 100,
      rows_loaded: caps.reduce((a, c) => a + reader.count(c), 0), capabilities: caps.length, items_returned: returned, upstream_requests: 0,
    };
    if (args.json) console.log(JSON.stringify(out, null, 2)); else console.log(`本地内存读取 bench：${out.rounds} 次查询 / ${out.elapsed_ms}ms → ${out.qps} qps（${out.capabilities} 个能力 / ${out.rows_loaded} 行，零上游请求）`);
    return 0;
  }

  console.error("未知子命令：" + cmd); help(); return 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { main };
