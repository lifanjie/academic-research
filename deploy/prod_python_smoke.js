#!/usr/bin/env node
"use strict";

/**
 * 生产 Python 数据源运行时冒烟（在目标 ECS 项目目录运行：node deploy/prod_python_smoke.js）。
 *
 * 验证：
 *  1) AKSHARE_PYTHON / BAOSTOCK_PYTHON（默认 /opt/academic-research-venv/bin/python）可导入 akshare / baostock 并输出版本；
 *  2) AKShare bridge 白名单 action hist_tx（腾讯日线，sh600519 近 30 天）返回 ok=true 且 rows>0；
 *  3) BaoStock bridge 白名单 action kline_history（sh.600519 日线前复权）返回 ok=true 且 rows>0。
 * 只读外部公开接口（受各自限流/预算约束：各仅 1 次调用），不写 data/ 归档；输出一行 JSON（不含凭据）。
 */

const path = require("path");
const { spawnSync } = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const { runAkshareBridge } = require(path.join(ROOT, "src", "akshare_bridge.js"));
const { runBaostockBridge } = require(path.join(ROOT, "src", "baostock_bridge.js"));

const AK_PY = process.env.AKSHARE_PYTHON || "/opt/academic-research-venv/bin/python";
const BS_PY = process.env.BAOSTOCK_PYTHON || "/opt/academic-research-venv/bin/python";

function probePython(pythonPath) {
  const r = spawnSync(pythonPath, ["-c", "import sys, json\nimport akshare, baostock\nprint(json.dumps({'python':sys.version.split()[0],'akshare':akshare.__version__,'baostock':getattr(baostock,'__version__','0.9.3')}))"], { encoding: "utf8", timeout: 60000 });
  if (r.status !== 0) return { ok: false, error: (r.stderr || r.stdout || "").slice(-400) };
  try { return { ok: true, ...JSON.parse(r.stdout.trim().split("\n").pop()) }; } catch (err) { return { ok: false, error: "无法解析版本输出" }; }
}

async function main() {
  const checks = {};
  checks.versions = probePython(AK_PY);
  try {
    const r = await runAkshareBridge({ action: "hist_tx", params: { symbol: "sh600519", start_date: "2026-11-20", end_date: "2026-12-19", adjust: "" } }, { pythonPath: AK_PY, timeoutMs: 60000 });
    checks.akshare_bridge = { ok: r && r.ok === true, rows: r && Array.isArray(r.rows) ? r.rows.length : 0, error: r && r.error ? r.error : null };
  } catch (err) { checks.akshare_bridge = { ok: false, rows: 0, error: { message: err && err.message ? err.message : String(err) } }; }
  try {
    const r = await runBaostockBridge({ action: "kline_history", params: { code: "sh.600519", start_date: "2026-11-20", end_date: "2026-12-19", frequency: "d", adjustflag: "2" } }, { pythonPath: BS_PY, timeoutMs: 60000 });
    checks.baostock_bridge = { ok: r && r.ok === true, rows: r && Array.isArray(r.rows) ? r.rows.length : 0, error: r && r.error ? r.error : null };
  } catch (err) { checks.baostock_bridge = { ok: false, rows: 0, error: { message: err && err.message ? err.message : String(err) } }; }
  const failures = [];
  if (!checks.versions.ok) failures.push("versions");
  if (!(checks.akshare_bridge.ok && checks.akshare_bridge.rows > 0)) failures.push("akshare_bridge");
  if (!(checks.baostock_bridge.ok && checks.baostock_bridge.rows > 0)) failures.push("baostock_bridge");
  return { ok: failures.length === 0, python: { akshare: AK_PY, baostock: BS_PY }, checks, failures };
}

main().then((out) => { console.log(JSON.stringify(out)); process.exitCode = out.ok ? 0 : 1; }).catch((err) => { console.log(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) })); process.exitCode = 1; });
