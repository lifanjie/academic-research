#!/usr/bin/env node
"use strict";

/**
 * 派生缓存治理 CLI（只作用于 .cache/realtime 与 .cache/provider，不触碰 data/ 归档）。
 *
 * 用法：
 *   node tools/cache_gc.js status [--json]                      只读查看两个缓存目录的文件数/字节/过期分布
 *   node tools/cache_gc.js run [--dry-run] [--json]             TTL-GC + 孤儿清理 + 容量上限（默认按策略上限）
 * 选项：
 *   --realtime-dir <dir>   默认 <project>/.cache/realtime 或 ACADEMIC_REALTIME_CACHE_DIR
 *   --provider-dir <dir>   默认 <project>/.cache/provider 或 ACADEMIC_CACHE_DIR
 *   --max-realtime-bytes <n> 默认取 config/realtime_policy.json 的 cache.max_disk_bytes（1 GiB；0=不限制容量）
 *   --max-provider-bytes <n> 默认 ACADEMIC_PROVIDER_CACHE_MAX_BYTES 或 512 MiB（0=不限制容量）
 *   --grace-ms <n>         实时缓存超过 staleUntil 后的宽限（默认 600000）
 *   --namespace <hash>     可选：覆盖实时缓存当前命名空间（默认按当前路由+策略计算）
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const {
  scanRealtimeCache, scanProviderCache, sweepRealtimeCache, sweepProviderCache,
  DEFAULT_PROVIDER_MAX_BYTES, DEFAULT_GC_GRACE_MS, DEFAULT_REALTIME_MAX_BYTES,
  envNonNegativeInt,
} = require(path.join(ROOT, "src/cache_gc.js"));

function parseArgs(argv) {
  const out = { cmd: argv[0] && !argv[0].startsWith("--") ? argv[0] : "status", json: false, dryRun: false, help: false };
  for (let i = out.cmd === argv[0] && argv[0] && !argv[0].startsWith("--") ? 1 : 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (a === "--realtime-dir") out.realtimeDir = argv[++i];
    else if (a === "--provider-dir") out.providerDir = argv[++i];
    else if (a === "--max-realtime-bytes") out.maxRealtimeBytes = Number(argv[++i]);
    else if (a === "--max-provider-bytes") out.maxProviderBytes = Number(argv[++i]);
    else if (a === "--grace-ms") out.graceMs = Number(argv[++i]);
    else if (a === "--namespace") out.namespace = argv[++i];
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function policyMaxDiskBytes() {
  try {
    const p = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "realtime_policy.json"), "utf8"));
    const n = p && p.cache && p.cache.max_disk_bytes;
    return Number.isInteger(n) && n >= 0 ? n : DEFAULT_REALTIME_MAX_BYTES;
  } catch (err) {
    return DEFAULT_REALTIME_MAX_BYTES;
  }
}

function resolveNamespace(realtimeDir, explicit) {
  if (typeof explicit === "string" && explicit) return explicit;
  try {
    const { RealtimeGateway } = require(path.join(ROOT, "src/realtime_gateway.js"));
    const gw = new RealtimeGateway({
      root: ROOT, sharedCacheDir: realtimeDir, includeExternal: process.env.ACADEMIC_OFFLINE !== "1",
      gcIntervalMs: 0, maxDiskBytes: 0,
    });
    const ns = gw.namespace || null;
    gw.close();
    return ns;
  } catch (err) {
    return null;
  }
}

function printSummary(lines, out) {
  if (out) { console.log(JSON.stringify(lines, null, 2)); return; }
  for (const line of lines) console.log(line);
}

function main(argv) {
  const args = parseArgs(argv || []);
  if (args.help) {
    console.log("用法：node tools/cache_gc.js <status|run> [--json] [--dry-run] [--realtime-dir d] [--provider-dir d] [--max-realtime-bytes n] [--max-provider-bytes n] [--grace-ms n] [--namespace hash]");
    return 0;
  }
  if (!["status", "run"].includes(args.cmd)) throw new Error(`未知子命令：${args.cmd}（只支持 status / run）`);
  const realtimeDir = path.resolve(args.realtimeDir || process.env.ACADEMIC_REALTIME_CACHE_DIR || path.join(ROOT, ".cache", "realtime"));
  const providerDir = path.resolve(args.providerDir || process.env.ACADEMIC_CACHE_DIR || path.join(ROOT, ".cache", "provider"));
  const now = Date.now();

  if (args.cmd === "status") {
    const result = {
      ok: true, checked_at: new Date(now).toISOString(),
      realtime: scanRealtimeCache(realtimeDir, { now }),
      provider: scanProviderCache(providerDir, { now }),
      disclaimer: "仅为本地派生缓存统计，不涉及 data/ 归档。",
    };
    printSummary(result, args.json);
    return 0;
  }

  const maxRealtimeBytes = Number.isFinite(args.maxRealtimeBytes) && args.maxRealtimeBytes >= 0
    ? Math.floor(args.maxRealtimeBytes) : policyMaxDiskBytes();
  const maxProviderBytes = Number.isFinite(args.maxProviderBytes) && args.maxProviderBytes >= 0
    ? Math.floor(args.maxProviderBytes) : envNonNegativeInt("ACADEMIC_PROVIDER_CACHE_MAX_BYTES", DEFAULT_PROVIDER_MAX_BYTES);
  const graceMs = Number.isFinite(args.graceMs) && args.graceMs >= 0 ? args.graceMs : DEFAULT_GC_GRACE_MS;
  // 计算当前命名空间用于孤儿清理（--namespace 可显式覆盖；失败则只按 TTL/容量清理，不动未过期文件）。
  const ns = resolveNamespace(realtimeDir, args.namespace);
  const realtime = sweepRealtimeCache(realtimeDir, {
    now, maxBytes: maxRealtimeBytes, graceMs, activeNamespace: ns, dryRun: args.dryRun,
  });
  const provider = sweepProviderCache(providerDir, {
    now, maxBytes: maxProviderBytes, graceMs: 0, dryRun: args.dryRun,
  });
  const result = {
    ok: true, ran_at: new Date(now).toISOString(), dry_run: args.dryRun,
    realtime_namespace_checked: Boolean(ns),
    realtime, provider,
    disclaimer: "仅清理派生缓存（.cache/realtime、.cache/provider）；未触碰 data/ 归档与 logs 凭据。",
  };
  printSummary(result, args.json);
  return 0;
}

if (require.main === module) {
  try {
    const code = main(process.argv.slice(2));
    if (code) process.exitCode = code;
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

module.exports = { main };
