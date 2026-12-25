"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");

const AGENTS = read("AGENTS.md");
const SKILL = read(".dsh/skills/academic-data-focus/SKILL.md");
const AGENT_README = read("agents/data-focus/README.md");
const PRESET = read("agents/data-focus/cordis.patch.yml");
const AGENT_PKG = JSON.parse(read("agents/data-focus/package.json"));

test("agent handbook fits the preset instruction budget and keeps core operating sections", () => {
  const maxBytes = Number((PRESET.match(/id: agent-instructions[\s\S]*?maxBytes:\s*(\d+)/) || [])[1]);
  assert.equal(maxBytes, 65536);
  const bytes = Buffer.byteLength(AGENTS, "utf8");
  assert.ok(bytes <= maxBytes, `AGENTS.md is ${bytes} bytes > maxBytes ${maxBytes}`);
  assert.ok(bytes > 8000, "AGENTS.md unexpectedly small; core handbook content may be missing");
  for (const phrase of [
    "先立最小可验收方案",
    "数据与合规红线",
    "常用命令",
    "汇报格式",
    "release.js deploy",
    "download_full_history.js",
    "--all-warnings",
    "不手改",
  ]) {
    assert.ok(AGENTS.includes(phrase), `AGENTS.md missing core phrase: ${phrase}`);
  }
});

test("original oversized AGENTS handbook is preserved verbatim for history", () => {
  const archived = read("docs/history/AGENTS-20261224-full.md");
  assert.equal(Buffer.byteLength(archived, "utf8"), 204700);
  assert.equal(sha256(archived), "437369e94eb890d56726960fce429e08983770651d5e5c74f3637a6cadde0f2c");
  assert.ok(archived.includes("# 数据聚焦项目运行手册（AGENTS.md）"));
  assert.ok(archived.includes("## 6. 目录约定与红线"));
});

test("data-focus preset keeps plan-mode, persona guardrails, and required tool wiring", () => {
  assert.match(PRESET, /id: preset-data-focus/);
  assert.match(PRESET, /id: data-focus/);
  assert.match(PRESET, /id: planning[\s\S]*?planMode: true/);
  assert.match(PRESET, /id: plan-mode[\s\S]*?@deepseek-ai\/dsh-plan-mode/);
  const persona = (PRESET.match(/id: persona[\s\S]*?prefix:\s*\|\s*\n([\s\S]*?)\n\s+- id: agent-instructions/) || [])[1] || "";
  assert.ok(persona.length > 3000, "persona block not found or unexpectedly short");
  for (const phrase of [
    "先立最小可验收方案",
    "status",
    "--all-warnings",
    "data:docs:check",
    "academic-research-admin.service",
    "prod_admin_smoke.js",
    "deploy/prod_smoke.js",
    "不得抓取未授权源",
    "不手改",
    "git push",
    "API Key",
    "结论 | 检查（命令 + 数字 + exit code） | 变更 | 证据 | 阻塞与下一步",
  ]) {
    assert.ok(persona.includes(phrase), `persona missing required phrase: ${phrase}`);
  }
});

test("bundle manifest points at an existing patch and no longer carries the stale 1.2.0 docs", () => {
  assert.equal(AGENT_PKG.name, "@local/dsh-data-focus");
  assert.match(AGENT_PKG.version, /^\d+\.\d+\.\d+$/);
  assert.equal(AGENT_PKG.dsh.bundle.patch, "./cordis.patch.yml");
  assert.ok(fs.existsSync(path.join(ROOT, "agents/data-focus", AGENT_PKG.dsh.bundle.patch)));
  for (const stale of ["79 个能力", "92/92", "9 文件 / 53 条记录", "10 个外部源待授权"]) {
    assert.ok(!AGENT_README.includes(stale), `agent README still contains stale baseline: ${stale}`);
  }
});

test("skill and bundle README agree with the current agent optimization contract", () => {
  assert.ok(Buffer.byteLength(SKILL, "utf8") < 24000, "skill became too large to load efficiently");
  for (const phrase of [
    "先立最小可验收方案",
    "--all-warnings",
    "release.js deploy",
    "prod_admin_smoke.js",
    "verify_history_mirror.js",
    "data:docs:check",
    "仅为学术研究数据整理，不构成投资建议",
  ]) {
    assert.ok(SKILL.includes(phrase), `skill missing required phrase: ${phrase}`);
  }
  for (const stale of ["catalog/provider capabilities **96**", "catalog **110** 个能力", "326/326", "454/454"]) {
    assert.ok(!SKILL.includes(stale), `skill still contains stale baseline: ${stale}`);
  }
  assert.ok(AGENT_README.includes("1.3.0"));
  assert.ok(AGENT_README.includes("agent-optimization-plan-20261225.md"));
  assert.ok(AGENT_README.includes("plan-mode"));
});
