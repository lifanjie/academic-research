#!/usr/bin/env node
"use strict";

/**
 * 由 config/public-source-candidates.json 生成 docs/public-source-candidates.md。
 * 用法：node tools/generate_candidate_docs.js [--check] [--out <path>]
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "public-source-candidates.json");
const OUT_PATH = path.join(ROOT, "docs", "public-source-candidates.md");

function loadConfig() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8").replace(/^\uFEFF/, ""));
  if (!cfg || !Array.isArray(cfg.candidates) || !cfg.candidates.length) throw new Error("candidates 不能为空");
  if (!Array.isArray(cfg.local_derivations) || !cfg.local_derivations.length) throw new Error("local_derivations 不能为空");
  const ids = new Set();
  for (const c of cfg.candidates) {
    if (!c.id || ids.has(c.id)) throw new Error(`候选 id 缺失或重复：${c.id}`);
    ids.add(c.id);
    if (c.authorization !== null) throw new Error(`候选 ${c.id} 的 authorization 必须为 null（仅候选，未授权）`);
    if (c.enabled !== false) throw new Error(`候选 ${c.id} 的 enabled 必须为 false（未确认前不得接入）`);
    if (!c.license_status) throw new Error(`候选 ${c.id} 缺少 license_status`);
    if ((cfg.excluded_do_not_reapply || []).includes(c.id)) throw new Error(`候选 ${c.id} 属于已排除源，不得重新登记为候选`);
  }
  for (const d of cfg.local_derivations) {
    if (!d.capability || !d.status || !d.note) throw new Error("local_derivations 字段不完整");
  }
  return cfg;
}

function esc(s) {
  return String(s === null || s === undefined ? "" : s).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function buildMarkdown(cfg) {
  const lines = [];
  lines.push("# 免 Key 公开源候选与本地派生评估（自动生成）", "");
  lines.push("> 本文件由 `tools/generate_candidate_docs.js` 从 `config/public-source-candidates.json` 生成，请勿手改；修改配置后运行 `npm run docs:candidates`。");
  lines.push("> " + cfg.policy);
  lines.push("> 仅为学术研究数据整理，不构成投资建议。", "");
  lines.push("## 1. 候选外部源（全部未授权、未接入、未抓取）", "");
  lines.push("| id | 名称 | 辖区 | 数据范围 | 需 Key | 访问方式 | license_status | authorization | enabled | status |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  for (const c of cfg.candidates) {
    lines.push(`| \`${esc(c.id)}\` | ${esc(c.name)} | ${esc(c.jurisdiction)} | ${esc(c.asset_scope)} | ${c.key_required ? "是" : "否"} | ${esc(c.access)} | ${esc(c.license_status)} | ${c.authorization === null ? "null" : esc(c.authorization)} | ${c.enabled ? "true" : "false"} | ${esc(c.status)} |`);
  }
  lines.push("", "### 候选审查清单（逐项完成后才可申请接入）", "");
  for (const c of cfg.candidates) {
    lines.push(`- **${c.id}**（目标：${(c.targets || []).join("；") || "—"}）`);
    if (c.reviewed_at || c.review_note) lines.push(`  - 访问/条款核对（${c.reviewed_at || "日期未记"}）：${c.review_note || "已记录，详细许可范围待确认"}`);
    for (const item of c.review_items || []) lines.push(`  - [ ] ${item}`);
  }
  lines.push("", "## 2. 本地派生候选（没有新增外部源；未实现前不计入 mapped）", "");
  lines.push("| capability | 状态 | 可能输入 | 说明 |");
  lines.push("|---|---|---|---|");
  for (const d of cfg.local_derivations) {
    lines.push(`| \`${esc(d.capability)}\` | ${esc(d.status)} | ${(d.possible_inputs || []).map((x) => `\`${esc(x)}\``).join("、") || "—"} | ${esc(d.note)} |`);
  }
  lines.push("", "## 3. 已排除源（不再申请、不抓取、不重新启用）", "");
  lines.push((cfg.excluded_do_not_reapply || []).map((x) => `\`${esc(x)}\``).join("、") || "—");
  lines.push("", "## 4. 门禁", "", "- `npm run docs:candidates:check`：配置与生成文档一致；候选必须 `authorization=null`、`enabled=false`。", "- 未完成条款核验、许可原文留存与用户确认前，不添加 provider、不发起上游请求、不进入 `data/` 或 `data-lake/`。", "");
  return lines.join("\n");
}

function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes("--check");
  const outIdx = argv.indexOf("--out");
  const outPath = outIdx >= 0 && argv[outIdx + 1] ? path.resolve(argv[outIdx + 1]) : OUT_PATH;
  const cfg = loadConfig();
  const md = buildMarkdown(cfg);
  if (check) {
    if (!fs.existsSync(outPath) || fs.readFileSync(outPath, "utf8") !== md) {
      console.error(`候选文档与配置不一致：${outPath}；请运行 npm run docs:candidates`);
      process.exit(1);
    }
    console.log(`候选/派生文档一致：${path.relative(ROOT, outPath)}（候选 ${cfg.candidates.length}；本地派生 ${cfg.local_derivations.length}；全部未授权/未接入）`);
    return;
  }
  fs.writeFileSync(outPath, md, "utf8");
  console.log(`已生成：${path.relative(ROOT, outPath)}（候选 ${cfg.candidates.length}；本地派生 ${cfg.local_derivations.length}）`);
}

if (require.main === module) {
  try { main(); } catch (err) { console.error(err && err.message ? err.message : String(err)); process.exit(1); }
}

module.exports = { loadConfig, buildMarkdown, CONFIG_PATH, OUT_PATH };
