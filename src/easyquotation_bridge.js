"use strict";

/** easyquotation 受控 bridge：仅执行白名单 action a_share_spot；不拼接 shell；超时/输出上限。 */

const path = require("path");
const { spawn } = require("child_process");
const { ProviderError } = require("./provider");

const DEFAULT_SCRIPT = path.join(__dirname, "..", "scripts", "easyquotation_bridge.py");
const MAX_OUTPUT_BYTES = 20 * 1024 * 1024;

function runEasyQuotationBridge(request, options) {
  const opts = options || {};
  const python = opts.pythonPath || process.env.EASYQUOTATION_PYTHON || "python";
  const script = opts.scriptPath || DEFAULT_SCRIPT;
  const timeoutMs = opts.timeoutMs || 60000;
  return new Promise((resolve, reject) => {
    let settled = false;
    let stdout = "";
    let stderr = "";
    const finish = (err, payload) => { if (settled) return; settled = true; if (err) reject(err); else resolve(payload); };
    let child;
    try {
      child = spawn(python, ["-X", "utf8", script], { stdio: ["pipe", "pipe", "pipe"], env: process.env, windowsHide: true });
    } catch (err) {
      finish(new ProviderError("EASYQUOTATION_PYTHON_ERROR", `无法启动 Python（${python}）：${err.message}`));
      return;
    }
    const timer = setTimeout(() => { try { child.kill(); } catch (e) { /* ignore */ } finish(new ProviderError("EASYQUOTATION_TIMEOUT", `easyquotation bridge 超时（>${timeoutMs}ms）`)); }, timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (Buffer.byteLength(stdout, "utf8") > MAX_OUTPUT_BYTES) { try { child.kill(); } catch (e) { /* ignore */ } clearTimeout(timer); finish(new ProviderError("EASYQUOTATION_OUTPUT_TOO_LARGE", "easyquotation bridge 输出超过大小限制")); }
    });
    child.stderr.on("data", (chunk) => { if (stderr.length < 4000) stderr += chunk; });
    child.on("error", (err) => { clearTimeout(timer); finish(new ProviderError("EASYQUOTATION_PYTHON_ERROR", `无法启动 Python（${python}）：${err.code || err.message}`)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (settled) return;
      let payload;
      try { payload = JSON.parse(stdout); } catch (err) {
        const tail = (stderr || "").slice(-300).replace(/\s+/g, " ").trim();
        finish(new ProviderError("EASYQUOTATION_BRIDGE_INVALID_JSON", `easyquotation bridge 返回非法 JSON（exit=${code}）${tail ? `：${tail}` : ""}`));
        return;
      }
      if (!payload || payload.ok !== true) {
        const error = payload && payload.error ? payload.error : {};
        finish(new ProviderError(error.code || "EASYQUOTATION_BRIDGE_ERROR", error.message || `easyquotation bridge 调用失败（exit=${code}）`));
        return;
      }
      finish(null, payload);
    });
    try { child.stdin.write(JSON.stringify(request || {})); child.stdin.end(); } catch (err) { try { child.kill(); } catch (e) { /* ignore */ } finish(new ProviderError("EASYQUOTATION_BRIDGE_ERROR", `写入 Python 失败：${err.message}`)); }
  });
}

module.exports = { runEasyQuotationBridge, DEFAULT_SCRIPT };
