#!/usr/bin/env node
"use strict";

/**
 * 个人量化本地湖同步 CLI（默认只读 data/；仅写 data-lake/ 或 --lake-dir；不修改 data/）。
 *
 * 用法：
 *   node tools/quant_sync.js plan  [--datasets trade_calendar,instruments] [--from archive|provider] [选项]
 *   node tools/quant_sync.js run   [--datasets trade_calendar,instruments] [--from archive] [--json]
 *   node tools/quant_sync.js run   --datasets bars_daily_raw --from provider --provider baostock --codes sh600519 --start 2026-12-01 --end 2026-12-20 --resume --max-requests 1
 *
 * 选项：--lake-dir <dir>（默认 data-lake 或 ACADEMIC_QUANT_LAKE_DIR）、--data-dir <dir>、--codes/-universe、--codes-file、--max-requests、--resume、--dry-run、--json。
 * 同步日志追加到 <lake-dir>/_runs.jsonl（不含密钥）。上游错误/限流立即停止，不重试绕过。
 */
const fs = require("fs");
const path = require("path");
const lake = require("../src/quant_lake.js");

function parseArgs(argv) {
  const out = { cmd: argv[0] && !argv[0].startsWith("--") ? argv[0] : "plan", flags: {} };
  const start = argv[0] && !argv[0].startsWith("--") ? 1 : 0;
  const take = (i, name) => { if (i + 1 >= argv.length) throw new Error(`缺少 ${name} 的参数`); return argv[i + 1]; };
  for (let i = start; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") out.flags.json = true;
    else if (a === "--resume") out.flags.resume = true;
    else if (a === "--dry-run") out.flags.dryRun = true;
    else if (a === "--lake-dir") out.flags.lakeDir = take(i++, a);
    else if (a.startsWith("--lake-dir=")) out.flags.lakeDir = a.slice("--lake-dir=".length);
    else if (a === "--data-dir") out.flags.dataDir = take(i++, a);
    else if (a.startsWith("--data-dir=")) out.flags.dataDir = a.slice("--data-dir=".length);
    else if (a === "--datasets") out.flags.datasets = take(i++, a);
    else if (a.startsWith("--datasets=")) out.flags.datasets = a.slice("--datasets=".length);
    else if (a === "--from") out.flags.from = take(i++, a);
    else if (a.startsWith("--from=")) out.flags.from = a.slice("--from=".length);
    else if (a === "--provider") out.flags.provider = take(i++, a);
    else if (a === "--codes" || a === "--universe") out.flags.codes = take(i++, a);
    else if (a.startsWith("--codes=")) out.flags.codes = a.slice("--codes=".length);
    else if (a.startsWith("--universe=")) out.flags.codes = a.slice("--universe=".length);
    else if (a === "--codes-file") out.flags.codesFile = take(i++, a);
    else if (a === "--start") out.flags.start = take(i++, a);
    else if (a === "--end") out.flags.end = take(i++, a);
    else if (a === "--max-requests") out.flags.maxRequests = Number(take(i++, a));
    else if (a.startsWith("--max-requests=")) out.flags.maxRequests = Number(a.slice("--max-requests=".length));
    else if (a === "--help" || a === "-h") out.flags.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function help() {
  console.log(`用法：node tools/quant_sync.js <plan|run> [选项]
  --datasets <a,b,...>      数据集（默认 archive: trade_calendar,instruments,macro_obs,valuation_daily,index_membership,etf_daily,etf_holdings,index_daily,fundamentals_pit；provider: bars_daily_raw）
  --from <archive|provider> 来源（默认 archive）
  --provider <baostock>     provider 直连回填（bars_daily_raw 或 adj_factors）
  --codes / --universe <v>  逗号代码或 smoke（默认 sh600519）
  --codes-file <file>       每行一个代码（# 开头忽略）
  --start / --end <date>    provider 回填日期范围（YYYY-MM-DD，必填）
  --max-requests <n>        provider 最多实际请求代码数（默认 1；超出停止并记录 stopped_reason）
  --resume                  跳过 manifest.coverage 已覆盖的 source+code+[start,end]
  --dry-run / plan          只输出计划，不写 lake、不访问上游
  --lake-dir <dir>          默认 data-lake（或 ACADEMIC_QUANT_LAKE_DIR）
  --data-dir <dir>          archive 来源目录，默认 data/
  --json                    机器可读输出`);
}

function parseCodes(flags) {
  if (flags.codesFile) {
    return fs.readFileSync(path.resolve(flags.codesFile), "utf8").split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  }
  const raw = flags.codes !== undefined ? String(flags.codes) : "smoke";
  if (raw === "smoke") return ["sh600519"];
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

function appendRunLog(lakeDir, entry) {
  try {
    fs.mkdirSync(lakeDir, { recursive: true });
    fs.appendFileSync(path.join(lakeDir, "_runs.jsonl"), JSON.stringify(entry) + "\n", "utf8");
  } catch (err) { /* 运行日志写失败不影响主结果，但会在输出中体现？保持静默避免二次错误 */ }
}

async function main(argv) {
  const args = parseArgs(argv || process.argv.slice(2));
  if (args.flags.help) { help(); return 0; }
  if (!["plan", "run"].includes(args.cmd)) throw new Error(`未知子命令：${args.cmd}`);
  const lakeDir = path.resolve(args.flags.lakeDir || lake.defaultLakeDir());
  const dataDir = path.resolve(args.flags.dataDir || path.join(lake.ROOT, "data"));
  const from = args.flags.from || "archive";
  if (!["archive", "provider"].includes(from)) throw new Error("--from 只支持 archive / provider");
  const datasets = (args.flags.datasets || (from === "provider" ? "bars_daily_raw" : "trade_calendar,instruments,macro_obs,valuation_daily,index_membership,etf_daily,etf_holdings,index_daily,fundamentals_pit")).split(",").map((s) => s.trim()).filter(Boolean);
  for (const d of datasets) if (!lake.DATASETS[d]) throw new Error(`未知 dataset：${d}`);
  const dryRun = args.cmd === "plan" || args.flags.dryRun === true;
  const manifest = lake.loadManifest(lakeDir);
  const startedAt = new Date().toISOString();
  let out;
  if (from === "archive") {
    if (datasets.includes("bars_daily_raw")) throw new Error("bars_daily_raw 不能从 archive kline 回填（复权口径不显式）；请用 --from provider --provider baostock");
    const collected = lake.collectFromArchive(dataDir, datasets);
    const results = [];
    for (const dataset of datasets) {
      const rows = collected[dataset] || [];
      if (dryRun) {
        results.push({ dataset, rows_to_write: rows.length, active_rows: manifest.datasets[dataset]?.rows || 0, active_version: manifest.datasets[dataset]?.active_version || null, written: false, dry_run: true });
      } else if (rows.length === 0) {
        results.push({ dataset, rows_to_write: 0, active_rows: manifest.datasets[dataset]?.rows || 0, written: false, reason: "empty" });
      } else {
        const w = await lake.writeDatasetVersion(lakeDir, dataset, rows, {});
        results.push({ dataset, rows_to_write: rows.length, ...w });
      }
    }
    out = { ok: true, command: args.cmd, from, dry_run: dryRun, lake_dir: lakeDir, results };
  } else {
    if (datasets.length !== 1 || !["bars_daily_raw", "adj_factors"].includes(datasets[0])) throw new Error("provider 回填当前只支持 --datasets bars_daily_raw 或 adj_factors（一次一个）");
    const dataset = datasets[0];
    if (args.flags.provider && args.flags.provider !== "baostock") throw new Error("provider 回填当前只支持 baostock（已启用 open-licensed）");
    if (!args.flags.start || !args.flags.end) throw new Error("provider 回填必须提供 --start 与 --end（YYYY-MM-DD）");
    const codes = parseCodes(args.flags);
    const plan = { command: args.cmd, from, dry_run: dryRun, lake_dir: lakeDir, dataset, provider: "baostock", codes, start: args.flags.start, end: args.flags.end, max_requests: Number.isInteger(args.flags.maxRequests) && args.flags.maxRequests > 0 ? args.flags.maxRequests : 1, resume: Boolean(args.flags.resume) };
    if (dryRun) {
      out = { ok: true, ...plan, active_rows: manifest.datasets[dataset]?.rows || 0, coverage_entries: (manifest.datasets[dataset]?.coverage || []).length };
    } else {
      // lazy require，避免 plan 模式加载 Python bridge 依赖
      const { BaostockProvider } = require("../src/baostock_provider.js");
      const provider = new BaostockProvider({});
      const r = dataset === "adj_factors"
        ? await lake.syncAdjFactorsFromProvider({ lakeDir, provider, codes, start: args.flags.start, end: args.flags.end, maxRequests: plan.max_requests, resume: plan.resume, dryRun: false })
        : await lake.syncBarsFromProvider({ lakeDir, provider, codes, start: args.flags.start, end: args.flags.end, maxRequests: plan.max_requests, resume: plan.resume, dryRun: false });
      out = { ...plan, ...r };
    }
  }
  const finishedAt = new Date().toISOString();
  out.started_at = startedAt;
  out.finished_at = finishedAt;
  if (!dryRun) appendRunLog(lakeDir, { kind: "quant_sync", command: args.cmd, from, datasets, ok: out.ok, started_at: startedAt, finished_at: finishedAt, results: out.results || null, dataset: out.dataset || null, fetched_codes: out.fetched_codes, skipped_covered: out.skipped_covered, added_rows: out.added_rows, written: out.written, version: out.version, stopped_reason: out.stopped_reason || null, errors: out.errors || [] });
  if (args.flags.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`[quant_sync] ${args.cmd} from=${from} dry_run=${dryRun} ok=${out.ok}`);
    if (out.results) for (const r of out.results) console.log(`- ${r.dataset}: rows=${r.rows_to_write} written=${Boolean(r.written)}${r.version ? " version=" + r.version : ""}${r.reason ? " reason=" + r.reason : ""}`);
    else console.log(`- ${out.dataset}: fetched_codes=${out.fetched_codes || 0} skipped_covered=${out.skipped_covered || 0} added_rows=${out.added_rows || 0} written=${Boolean(out.written)}${out.version ? " version=" + out.version : ""}${out.stopped_reason ? " stopped_reason=" + out.stopped_reason : ""}`);
    for (const e of (out.errors || [])) console.log(`! ${e}`);
  }
  return out.ok ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }).catch((err) => { console.error(err && err.message ? err.message : String(err)); process.exitCode = 1; });
}

module.exports = { parseArgs, parseCodes, main };
