"use strict";

/**
 * 数据 API / MCP 调用日志（append-only JSONL）。
 *
 * 默认写入 <project>/logs/api_calls.jsonl，与归档 data/ 分离；
 * 不记录 Authorization/Cookie/token，不阻断主请求（写失败只写 stderr）。
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_CALL_LOG_PATH = path.join(ROOT, "logs", "api_calls.jsonl");

function resolveCallLogPath(value) {
  if (value === false || value === null || value === "") return "";
  if (value === undefined) return DEFAULT_CALL_LOG_PATH;
  return path.resolve(String(value));
}

function appendCallLog(filePath, entry) {
  if (!filePath) return false;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, JSON.stringify(entry) + "\n", "utf8");
    return true;
  } catch (err) {
    console.error("[call-log] 写入失败：", err && err.message ? err.message : String(err));
    return false;
  }
}

function createCallLogger(filePath) {
  if (!filePath) return null;
  const target = path.resolve(filePath);
  return (entry) => appendCallLog(target, entry);
}

function readCallLog(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return { entries: [], invalid_lines: 0 };
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter((l) => l.trim());
  const entries = [];
  let invalid = 0;
  for (const line of lines) {
    try { entries.push(JSON.parse(line)); } catch (err) { invalid += 1; }
  }
  return { entries, invalid_lines: invalid };
}

module.exports = {
  ROOT,
  DEFAULT_CALL_LOG_PATH,
  resolveCallLogPath,
  appendCallLog,
  createCallLogger,
  readCallLog,
};
