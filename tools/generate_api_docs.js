#!/usr/bin/env node
"use strict";

/**
 * 生成 API 文档（零依赖）：
 *   - docs/api/openapi.json（由 api/openapi.js 生成）
 *   - docs/api/capabilities.md（由 src/catalog.js 生成的能力/字段参考）
 *
 * 用法：
 *   node tools/generate_api_docs.js          写入文件
 *   node tools/generate_api_docs.js --check  只检查文件是否与代码一致
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const {
  CAPABILITY_CATALOG, CAPABILITY_IDS, RECORD_SCHEMA_VERSION, RECORD_SCHEMA_FIELDS,
} = require(path.join(ROOT, "src", "catalog.js"));
const { buildOpenApiSpec } = require(path.join(ROOT, "api", "openapi.js"));
const DATA_SOURCES_CONFIG = path.join(ROOT, "config", "data_sources.json");

function loadDataSources() {
  return JSON.parse(fs.readFileSync(DATA_SOURCES_CONFIG, "utf8")).sources || [];
}

function renderOpenApi() {
  return JSON.stringify(buildOpenApiSpec(), null, 2) + "\n";
}

function renderCapabilitiesMarkdown() {
  const lines = [];
  lines.push("# 数据能力参考（自动生成）");
  lines.push("");
  lines.push("由 `node tools/generate_api_docs.js` 从 `src/catalog.js` 生成；请勿手改。");
  lines.push("");
  lines.push(`归档记录结构版本：v${RECORD_SCHEMA_VERSION}。已配置 synthetic（data_status=sample）、AKShare（全部 83 个能力，data_status=open-licensed）、World Bank WDI（macro，CC BY 4.0）、BIS（macro，WS_XRU/WS_CBPOL）、ECB（macro，EXR/FM）、Eurostat（macro，une_rt_m）、OECD（macro，CLI）与 Bank of England（macro，Bank Rate）；样例数据不代表真实行情、财务或新闻，开放许可来源请以归档记录与许可文件为准。`);
  lines.push("");
  lines.push("## 能力总表");
  lines.push("");
  lines.push("| capability | 中文名 | 域 | 字段数 | 主键 key | 默认参数 |");
  lines.push("|---|---|---|---|---|---|");
  for (const cap of CAPABILITY_CATALOG) {
    lines.push(`| \`${cap.id}\` | ${cap.label} | ${cap.domain} | ${cap.fields.length} | \`${cap.key}\` | \`${JSON.stringify(cap.defaultParams)}\` |`);
  }
  lines.push("");
  lines.push("## 已启用 Provider 覆盖");
  lines.push("");
  lines.push("| capability | 已启用 Provider |");
  lines.push("|---|---|");
  const sources = loadDataSources();
  for (const cap of CAPABILITY_CATALOG) {
    const providers = sources
      .filter((source) => source.enabled && Array.isArray(source.capabilities) && source.capabilities.includes(cap.id))
      .map((source) => `\`${source.id}\``);
    lines.push(`| \`${cap.id}\` | ${providers.length ? providers.join("、") : "-"} |`);
  }
  lines.push("");
  lines.push("## 归档记录字段");
  lines.push("");
  lines.push("| 字段 | 类型 | 必填 | 说明 |");
  lines.push("|---|---|---|---|");
  for (const f of RECORD_SCHEMA_FIELDS) {
    lines.push(`| \`${f.name}\` | ${f.type} | ${f.required ? "是" : "否"} | ${f.description} |`);
  }
  lines.push("");
  for (const cap of CAPABILITY_CATALOG) {
    lines.push(`## ${cap.id} · ${cap.label}`);
    lines.push("");
    lines.push(cap.description);
    lines.push("");
    lines.push(`- 域：${cap.domain}`);
    lines.push(`- 主键：\`${cap.key}\`（${cap.key_description}）`);
    lines.push(`- 默认参数：\`${JSON.stringify(cap.defaultParams)}\``);
    lines.push(`- 分区：${cap.partition}`);
    lines.push("");
    lines.push("| 字段 | 类型 | 单位 | 说明 |");
    lines.push("|---|---|---|---|");
    for (const f of cap.fields) {
      lines.push(`| \`${f.name}\` | ${f.type} | ${f.unit || "-"} | ${f.description} |`);
    }
    if (cap.variants && cap.variants.length) {
      lines.push("");
      lines.push("字段变体：");
      for (const v of cap.variants) {
        lines.push(`- \`${JSON.stringify(v.params)}\`：${v.fields.map((f) => `\`${f.name}\``).join(", ")}`);
      }
    }
    lines.push("");
  }
  lines.push(`能力数量：${CAPABILITY_IDS.length}。`);
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议；已配置 synthetic（sample）、AKShare（全部 83 个能力，open-licensed）、World Bank WDI（macro，CC BY 4.0）、BIS（macro，WS_XRU/WS_CBPOL）、ECB（macro，EXR/FM）、Eurostat（macro，une_rt_m）、OECD（macro，CLI）与 Bank of England（macro，Bank Rate）；归档可能包含多类来源，请以记录字段为准。");
  lines.push("");
  return lines.join("\n");
}

function targetFiles(root) {
  const base = root || ROOT;
  const apiDir = path.join(base, "docs", "api");
  return {
    apiDir,
    openapi: path.join(apiDir, "openapi.json"),
    capabilities: path.join(apiDir, "capabilities.md"),
  };
}

function writeApiDocs(options) {
  const opts = options || {};
  const root = opts.root || ROOT;
  const files = targetFiles(root);
  const openapi = renderOpenApi();
  const capabilities = renderCapabilitiesMarkdown();
  if (opts.check) {
    const issues = [];
    for (const [name, file, expected] of [
      ["openapi.json", files.openapi, openapi],
      ["capabilities.md", files.capabilities, capabilities],
    ]) {
      if (!fs.existsSync(file)) {
        issues.push(`${name} 不存在：${file}`);
        continue;
      }
      const actual = fs.readFileSync(file, "utf8");
      if (actual.replace(/\r\n/g, "\n") !== expected) issues.push(`${name} 与生成结果不一致：${file}`);
    }
    return { ok: issues.length === 0, issues, files };
  }
  fs.mkdirSync(files.apiDir, { recursive: true });
  fs.writeFileSync(files.openapi, openapi, "utf8");
  fs.writeFileSync(files.capabilities, capabilities, "utf8");
  return { ok: true, issues: [], files };
}

function main(argv) {
  const check = argv.includes("--check");
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log("用法：node tools/generate_api_docs.js [--check]\n\n生成 docs/api/openapi.json 与 docs/api/capabilities.md；--check 只校验不写入。");
    return 0;
  }
  const result = writeApiDocs({ check });
  if (check) {
    if (result.ok) {
      console.log(`API 文档与代码一致：${result.files.openapi}；${result.files.capabilities}`);
      return 0;
    }
    for (const issue of result.issues) console.error(`ERROR：${issue}`);
    return 1;
  }
  console.log(`已生成：${result.files.openapi}`);
  console.log(`已生成：${result.files.capabilities}`);
  return 0;
}

module.exports = {
  renderOpenApi,
  renderCapabilitiesMarkdown,
  writeApiDocs,
  targetFiles,
};

if (require.main === module) {
  const code = main(process.argv.slice(2));
  if (code) process.exitCode = code;
}
