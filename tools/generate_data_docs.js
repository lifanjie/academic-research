"use strict";

/**
 * 从 src/catalog.js 与 config/data_sources.json 生成数据字典文档。
 * 用法：node tools/generate_data_docs.js [--check]
 */

const fs = require("fs");
const path = require("path");
const {
  RECORD_SCHEMA_VERSION,
  RECORD_SCHEMA_FIELDS,
  PARTITION_RULE,
  CAPABILITY_CATALOG,
} = require("../src/catalog");

const ROOT = path.resolve(__dirname, "..");
const TARGET = path.join(ROOT, "docs", "data-dictionary.md");
const TARGET_JSON = path.join(ROOT, "docs", "data-dictionary.json");
const CONFIG = path.join(ROOT, "config", "data_sources.json");

function loadConfig() {
  return JSON.parse(fs.readFileSync(CONFIG, "utf8"));
}

function escapeCell(value) {
  return String(value === undefined || value === null ? "" : value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function fieldTable(fields) {
  const lines = [];
  lines.push("| 字段 | 类型 | 单位 | 说明 |");
  lines.push("|---|---|---|---|");
  for (const field of fields) {
    lines.push(`| \`${escapeCell(field.name)}\` | ${escapeCell(field.type)} | ${escapeCell(field.unit || "-")} | ${escapeCell(field.description)} |`);
  }
  return lines;
}

function generate() {
  const config = loadConfig();
  const sources = Array.isArray(config.sources) ? config.sources : [];
  const lines = [];
  lines.push("# 数据字典（自动生成）");
  lines.push("");
  lines.push("由 `node tools/generate_data_docs.js` 从 `src/catalog.js` 与 `config/data_sources.json` 生成；请勿手改。");
  lines.push("");
  lines.push(`- 记录结构版本：v${RECORD_SCHEMA_VERSION}`);
  lines.push(`- 归档分区：${PARTITION_RULE}`);
  lines.push("- 数据状态：`synthetic` provider 为 `data_status=sample`；已启用的开放许可 provider 为 `open-licensed`，每条记录带 `authorization_ref`。");
  lines.push("");
  lines.push("## 1. 归档记录结构");
  lines.push("");
  lines.push("| 字段 | 类型 | 必填 | 说明 |");
  lines.push("|---|---|---|---|");
  for (const field of RECORD_SCHEMA_FIELDS) {
    lines.push(`| \`${escapeCell(field.name)}\` | ${escapeCell(field.type)} | ${field.required ? "是" : "否"} | ${escapeCell(field.description)} |`);
  }
  lines.push("");
  lines.push("## 2. 能力字段目录");
  for (const cap of CAPABILITY_CATALOG) {
    lines.push("");
    lines.push(`### ${cap.label}（\`${cap.id}\`）`);
    lines.push("");
    lines.push(`- 域：${cap.domain}`);
    lines.push(`- 描述：${cap.description}`);
    lines.push(`- 主键：\`${cap.key}\`（${cap.key_description || cap.key}）`);
    lines.push(`- 默认参数：\`${JSON.stringify(cap.defaultParams || {})}\``);
    lines.push("");
    lines.push(...fieldTable(cap.fields || []));
    if (Array.isArray(cap.variants) && cap.variants.length > 0) {
      lines.push("");
      lines.push("变体字段：");
      for (const variant of cap.variants) {
        lines.push("");
        lines.push(`- 参数：\`${JSON.stringify(variant.params || {})}\``);
        lines.push(`  - 字段：${(variant.fields || []).map((f) => `\`${f.name}\``).join("、")}`);
      }
    }
  }
  lines.push("");
  lines.push("## 3. 已配置 Provider");
  lines.push("");
  lines.push("| id | 名称 | kind | enabled | authorization | 能力 |");
  lines.push("|---|---|---|---|---|---|");
  for (const source of sources) {
    lines.push(`| \`${escapeCell(source.id)}\` | ${escapeCell(source.name)} | ${escapeCell(source.kind)} | ${source.enabled ? "是" : "否"} | ${escapeCell(source.authorization || "-")} | ${(source.capabilities || []).map((c) => `\`${c}\``).join("、")} |`);
  }
  lines.push("");
  lines.push("## 4. 能力覆盖矩阵（来自 config）");
  lines.push("");
  lines.push("| capability | 已启用 Provider | 未启用/待授权 Provider |");
  lines.push("|---|---|---|");
  for (const cap of CAPABILITY_CATALOG) {
    const enabledProviders = sources
      .filter((source) => source.enabled && Array.isArray(source.capabilities) && source.capabilities.includes(cap.id))
      .map((source) => `\`${source.id}\``);
    const disabledProviders = sources
      .filter((source) => !source.enabled && Array.isArray(source.capabilities) && source.capabilities.includes(cap.id))
      .map((source) => `\`${source.id}\``);
    lines.push(`| \`${cap.id}\` | ${enabledProviders.length ? enabledProviders.join("、") : "-"} | ${disabledProviders.length ? disabledProviders.join("、") : "-"} |`);
  }
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议。数据源的实际启用状态与许可/阻塞项以 `node tools/academic_data_ops.js sources --json` 为准。");
  lines.push("");
  return lines.join("\n");
}

function generateJson() {
  const config = loadConfig();
  const sources = Array.isArray(config.sources) ? config.sources : [];
  const coverage = {};
  for (const cap of CAPABILITY_CATALOG) {
    coverage[cap.id] = {
      enabled_providers: sources
        .filter((source) => source.enabled === true && Array.isArray(source.capabilities) && source.capabilities.includes(cap.id))
        .map((source) => source.id),
      disabled_providers: sources
        .filter((source) => source.enabled !== true && Array.isArray(source.capabilities) && source.capabilities.includes(cap.id))
        .map((source) => source.id),
    };
  }
  return JSON.stringify({
    record_schema_version: RECORD_SCHEMA_VERSION,
    partition_rule: PARTITION_RULE,
    record_schema_fields: RECORD_SCHEMA_FIELDS,
    capabilities: CAPABILITY_CATALOG,
    providers: sources.map((source) => ({
      id: source.id,
      name: source.name,
      kind: source.kind,
      enabled: source.enabled === true,
      authorization: source.authorization || null,
      authorization_ref: source.authorization_ref || null,
      capabilities: Array.isArray(source.capabilities) ? source.capabilities : [],
      blockers: Array.isArray(source.blockers) ? source.blockers : [],
      terms_url: source.terms_url || null,
    })),
    coverage,
  }, null, 2) + "\n";
}

function main() {
  const check = process.argv.includes("--check");
  const content = generate();
  const jsonContent = generateJson();
  if (check) {
    const existing = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, "utf8") : "";
    const existingJson = fs.existsSync(TARGET_JSON) ? fs.readFileSync(TARGET_JSON, "utf8") : "";
    if (existing !== content || existingJson !== jsonContent) {
      console.error(`数据文档与代码不一致：${TARGET} / ${TARGET_JSON}（请运行 npm run data:docs）`);
      process.exitCode = 1;
      return;
    }
    console.log(`数据文档与代码一致：${TARGET}；${TARGET_JSON}`);
    return;
  }
  fs.mkdirSync(path.dirname(TARGET), { recursive: true });
  fs.writeFileSync(TARGET, content, "utf8");
  fs.writeFileSync(TARGET_JSON, jsonContent, "utf8");
  console.log(`已生成：${TARGET}`);
  console.log(`已生成：${TARGET_JSON}`);
}

main();
