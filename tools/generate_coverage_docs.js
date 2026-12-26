#!/usr/bin/env node
"use strict";

/**
 * 从受控覆盖台账 config/ashareapi-coverage.json 与来源配置生成覆盖文档。
 *
 * 输出（均为生成文件，请勿手改）：
 *   docs/ashareapi-pro-field-coverage.md
 *   docs/coverage-gaps.md
 *   docs/source-coverage.md
 *   docs/coverage-summary.json
 *
 * 用法：
 *   node tools/generate_coverage_docs.js
 *   node tools/generate_coverage_docs.js --check
 */

const fs = require("fs");
const path = require("path");
const { CAPABILITY_IDS, CAPABILITY_CATALOG } = require("../src/catalog");
const { inspectSources } = require("../src/source_registry");

const ROOT = path.resolve(__dirname, "..");
const COVERAGE_FILE = path.join(ROOT, "config", "ashareapi-coverage.json");
const DATA_SOURCES_FILE = path.join(ROOT, "config", "data_sources.json");
const SOURCE_POLICY_FILE = path.join(ROOT, "config", "source_policy.json");
const REALTIME_POLICY_FILE = path.join(ROOT, "config", "realtime_policy.json");
const OUTPUTS = {
  coverage: path.join(ROOT, "docs", "ashareapi-pro-field-coverage.md"),
  gaps: path.join(ROOT, "docs", "coverage-gaps.md"),
  sources: path.join(ROOT, "docs", "source-coverage.md"),
  summary: path.join(ROOT, "docs", "coverage-summary.json"),
};
const CLASSIFICATIONS = ["mapped", "derived", "candidate", "unavailable", "platform"];
const ACCESS_SCOPES = ["free", "standard_or_above", "pro_unlocked", "institution_only", "platform", "unknown"];
const CLASSIFICATION_LABELS = {
  mapped: "已映射（项目能力字段）",
  derived: "可派生（候选，待实现/验证）",
  candidate: "待补源/待映射",
  unavailable: "暂无合规公开源/仅前瞻候选",
  platform: "平台自研/非外部数据",
};
const PRIORITY_ORDER = { P0: 0, P1: 1, P2: 2 };
const ELLIPSIS = "…";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function escapeCell(value) {
  return String(value === undefined || value === null ? "" : value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function codeList(items) {
  return items.length ? items.map((x) => `\`${x}\``).join("、") : "—";
}

function priorityRank(p) {
  return Object.prototype.hasOwnProperty.call(PRIORITY_ORDER, p) ? PRIORITY_ORDER[p] : 9;
}

/** 载入并严格校验受控覆盖台账；任何未分类、重复或无效 target 都 fail-closed。 */
function loadCoverage() {
  let doc;
  try {
    doc = readJson(COVERAGE_FILE);
  } catch (err) {
    throw new Error(`无法读取 ${path.relative(ROOT, COVERAGE_FILE)}：${err.message}`);
  }
  const errors = [];
  if (!doc || typeof doc !== "object" || !Array.isArray(doc.endpoints)) errors.push("缺少 endpoints 数组");
  const capFields = new Map(CAPABILITY_CATALOG.map((c) => [c.id, new Set((c.fields || []).map((f) => f.name))]));
  const seenSlugs = new Set();
  const seenPaths = new Set();
  for (const ep of (doc && doc.endpoints) || []) {
    const where = `端点 ${ep && ep.slug ? ep.slug : "(未知)"}`;
    if (!ep || typeof ep.slug !== "string" || !ep.slug.trim()) { errors.push("存在缺少 slug 的端点"); continue; }
    if (seenSlugs.has(ep.slug)) errors.push(`${where}：slug 重复`);
    seenSlugs.add(ep.slug);
    if (typeof ep.path === "string") {
      if (seenPaths.has(ep.path)) errors.push(`${where}：path 重复 ${ep.path}`);
      seenPaths.add(ep.path);
    }
    if (!Array.isArray(ep.fields)) { errors.push(`${where}：fields 不是数组`); continue; }
    if (ep.access_scope && !ACCESS_SCOPES.includes(ep.access_scope)) errors.push(`${where}：未知 access_scope ${ep.access_scope}`);
    const seenFields = new Set();
    for (const field of ep.fields) {
      if (!field || typeof field.name !== "string" || !field.name.trim()) { errors.push(`${where}：存在缺少 name 的字段`); continue; }
      if (seenFields.has(field.name)) errors.push(`${where}：字段重复 ${field.name}`);
      seenFields.add(field.name);
      if (!CLASSIFICATIONS.includes(field.classification)) {
        errors.push(`${where} / ${field.name}：未知 classification ${JSON.stringify(field.classification)}（允许 ${CLASSIFICATIONS.join("/")}）`);
        continue;
      }
      if (field.classification === "mapped") {
        const target = field.target || {};
        if (!CAPABILITY_IDS.includes(target.capability)) {
          errors.push(`${where} / ${field.name}：mapped target capability 不存在 ${JSON.stringify(target.capability)}`);
        } else if (!capFields.get(target.capability).has(target.field)) {
          errors.push(`${where} / ${field.name}：mapped target 字段不存在 ${target.capability}.${target.field}`);
        }
      }
    }
  }
  if (errors.length) throw new Error(`覆盖台账校验失败（${errors.length} 项）：\n- ${errors.slice(0, 30).join("\n- ")}`);
  return doc;
}

function summarizeCoverage(doc) {
  const counts = Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0]));
  const endpointsByStatus = {};
  const endpointsByPriority = {};
  const endpointsByAccessScope = {};
  const gapsByPriority = {};
  const endpoints = [];
  for (const ep of doc.endpoints) {
    const c = Object.fromEntries(CLASSIFICATIONS.map((k) => [k, 0]));
    for (const f of ep.fields) c[f.classification] += 1;
    for (const k of CLASSIFICATIONS) counts[k] += c[k];
    endpointsByStatus[ep.status] = (endpointsByStatus[ep.status] || 0) + 1;
    const priority = ep.priority || null;
    const pKey = priority || "unprioritized";
    endpointsByPriority[pKey] = (endpointsByPriority[pKey] || 0) + 1;
    if (ep.access_scope) endpointsByAccessScope[ep.access_scope] = (endpointsByAccessScope[ep.access_scope] || 0) + 1;
    if (!gapsByPriority[pKey]) gapsByPriority[pKey] = { derived: 0, candidate: 0, unavailable: 0 };
    gapsByPriority[pKey].derived += c.derived;
    gapsByPriority[pKey].candidate += c.candidate;
    gapsByPriority[pKey].unavailable += c.unavailable;
    const total = ep.fields.length;
    endpoints.push({
      slug: ep.slug,
      path: ep.path,
      status: ep.status,
      priority,
      access_scope: ep.access_scope || null,
      project_capabilities: ep.project_capabilities || [],
      total,
      ...c,
      non_mapped: total - c.mapped,
    });
  }
  endpoints.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || b.non_mapped - a.non_mapped || a.slug.localeCompare(b.slug));
  const fieldsTotal = endpoints.reduce((a, e) => a + e.total, 0);
  return {
    version: doc.version,
    updated_at: doc.updated_at,
    generated_from: "config/ashareapi-coverage.json",
    endpoints_total: endpoints.length,
    fields_total: fieldsTotal,
    classifications: counts,
    external_fields: fieldsTotal - counts.platform,
    external_non_mapped: counts.derived + counts.candidate + counts.unavailable,
    external_raw_gaps: counts.candidate + counts.unavailable,
    endpoints_by_status: Object.fromEntries(Object.entries(endpointsByStatus).sort(([a], [b]) => a.localeCompare(b))),
    endpoints_by_priority: Object.fromEntries(Object.entries(endpointsByPriority).sort(([a], [b]) => priorityRank(a) - priorityRank(b) || a.localeCompare(b))),
    endpoints_by_access_scope: Object.fromEntries(Object.entries(endpointsByAccessScope).sort(([a], [b]) => a.localeCompare(b))),
    endpoints_without_observed_fields: endpoints.filter((e) => e.total === 0).length,
    gaps_by_priority: Object.fromEntries(Object.entries(gapsByPriority).sort(([a], [b]) => priorityRank(a) - priorityRank(b) || a.localeCompare(b))),
    endpoints,
  };
}

function renderCoverageMarkdown(doc, summary) {
  const lines = [];
  lines.push("# ashareapi 端点与字段覆盖台账（自动生成）");
  lines.push("");
  lines.push("> 由 `node tools/generate_coverage_docs.js` 从 `config/ashareapi-coverage.json` 生成；**请勿手改**。更新覆盖状态请改受控台账并重新运行生成器。");
  lines.push("> ashareapi 仅作字段核对基准；本项目归档只接受 `synthetic` 或 `open-licensed` 数据，未映射字段不等于已实现，派生候选在公式与样例验证前不计入 `mapped`。");
  lines.push("");
  lines.push(`- 台账版本：v${doc.version}；更新：${doc.updated_at || "-"}`);
  lines.push(`- 迁移来源：\`${doc.migrated_from || "-"}\`（${doc.migration_note || ""}）`);
  lines.push("");
  lines.push("## 1. 汇总");
  lines.push("");
  lines.push("| 指标 | 数量 | 说明 |");
  lines.push("|---|---:|---|");
  const c = summary.classifications;
  lines.push(`| 端点 | ${summary.endpoints_total} | 公共契约合并端点（含机构版专属；访问级别见下表） |`);
  lines.push(`| 字段清单未核对端点 | ${summary.endpoints_without_observed_fields} | 新发现/机构专属端点，空字段数组不代表没有字段 |`);
  lines.push(`| 字段总计 | ${summary.fields_total} | 含平台/派生字段 |`);
  for (const k of CLASSIFICATIONS) lines.push(`| ${k} | ${c[k]} | ${CLASSIFICATION_LABELS[k]} |`);
  lines.push(`| 外部字段（不含 platform） | ${summary.external_fields} | total − platform |`);
  lines.push(`| 外部未映射（非 mapped） | ${summary.external_non_mapped} | derived + candidate + unavailable |`);
  lines.push(`| 外部原始缺口 | ${summary.external_raw_gaps} | candidate + unavailable（不含候选派生） |`);
  lines.push("");
  lines.push("**口径**：`mapped` 必须指向 `src/catalog.js` 中存在的能力字段；`derived` 是待实现/待验证的本地派生候选；`candidate` 是尚未找到/接入合规来源的原始字段；`unavailable` 是当前无合规公开源或仅保留前瞻采集的字段；`platform` 是平台自研/非外部数据，不纳入外部数据缺口。");
  lines.push("");
  lines.push("### 端点状态分布");
  lines.push("");
  lines.push("| status | 端点数 |");
  lines.push("|---|---:|");
  for (const [k, v] of Object.entries(summary.endpoints_by_status)) lines.push(`| ${k} | ${v} |`);
  if (Object.keys(summary.endpoints_by_access_scope).length) {
    lines.push("", "### 访问级别分布（不是数据许可）", "", "| access_scope | 端点数 |", "|---|---:|");
    for (const k of ACCESS_SCOPES) if (Object.prototype.hasOwnProperty.call(summary.endpoints_by_access_scope, k)) lines.push(`| ${k} | ${summary.endpoints_by_access_scope[k]} |`);
  }
  lines.push("");
  lines.push("## 2. 端点覆盖总表（按优先级与未映射字段数排序）");
  lines.push("");
  lines.push("| 优先级 | 端点 | path | access_scope | status | 项目能力 | 总数 | mapped | derived | candidate | unavailable | platform |");
  lines.push("|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|");
  for (const e of summary.endpoints) {
    lines.push(`| ${e.priority || "—"} | \`${escapeCell(e.slug)}\` | ${escapeCell(e.path)} | ${escapeCell(e.access_scope || "—")} | ${escapeCell(e.status)} | ${escapeCell((e.project_capabilities || []).join(", ") || "—")} | ${e.total} | ${e.mapped} | ${e.derived} | ${e.candidate} | ${e.unavailable} | ${e.platform} |`);
  }
  lines.push("");
  lines.push("## 3. P0/P1 端点字段缺口明细");
  const bySlug = new Map(doc.endpoints.map((e) => [e.slug, e]));
  for (const row of summary.endpoints.filter((e) => ["P0", "P1"].includes(e.priority) && e.non_mapped > 0)) {
    const ep = bySlug.get(row.slug);
    lines.push("");
    lines.push(`### ${row.priority} · \`${ep.slug}\` — ${ep.path}（${ep.status}）`);
    lines.push("");
    lines.push(`- 项目能力：${codeList(ep.project_capabilities || [])}`);
    lines.push(`- 计数：mapped ${row.mapped} / derived ${row.derived} / candidate ${row.candidate} / unavailable ${row.unavailable}（总 ${row.total}）`);
    lines.push(`- 来源路线：${ep.source_route || "—"}`);
    for (const cls of ["candidate", "derived", "unavailable"]) {
      const list = ep.fields.filter((f) => f.classification === cls);
      if (!list.length) continue;
      lines.push(`- ${cls}：${codeList(list.map((f) => f.name))}`);
      const notes = Array.from(new Set(list.map((f) => f.note).filter(Boolean)));
      for (const note of notes) lines.push(`  - 备注：${note}`);
    }
    if (ep.note) lines.push(`- 来源/历史备注：${ep.note}`);
  }
  lines.push("");
  lines.push("> 更完整的缺口清单（含 P2 与全部平台/派生字段）见 `docs/coverage-gaps.md`；机器可读汇总见 `docs/coverage-summary.json`。");
  lines.push("");
  return lines.join("\n");
}

function renderGapsMarkdown(doc, summary) {
  const lines = [];
  lines.push("# ashareapi 未映射字段与数据源缺口清单（自动生成）");
  lines.push("");
  lines.push("> 由 `node tools/generate_coverage_docs.js` 生成；请改 `config/ashareapi-coverage.json` 后重新生成，勿手改本文件。");
  lines.push("");
  lines.push(`- 台账版本 v${doc.version}；更新 ${doc.updated_at || "-"}`);
  lines.push(`- 外部原始缺口 candidate+unavailable：${summary.external_raw_gaps}；候选派生 derived：${summary.classifications.derived}；平台性字段（不追源）：${summary.classifications.platform}`);
  lines.push("");
  lines.push("## 1. 按优先级的待办计数");
  lines.push("");
  lines.push("| 优先级 | derived | candidate | unavailable |");
  lines.push("|---|---:|---:|---:|");
  for (const [p, v] of Object.entries(summary.gaps_by_priority)) lines.push(`| ${p} | ${v.derived} | ${v.candidate} | ${v.unavailable} |`);
  lines.push("");
  const bySlug = new Map(doc.endpoints.map((e) => [e.slug, e]));
  for (const cls of ["candidate", "unavailable", "derived"]) {
    lines.push(`## ${cls === "candidate" ? "2" : cls === "unavailable" ? "3" : "4"}. ${CLASSIFICATION_LABELS[cls]}（\`${cls}\`）`);
    lines.push("");
    for (const row of summary.endpoints.filter((e) => e[cls] > 0 && (e.priority || e[cls] > 0))) {
      const ep = bySlug.get(row.slug);
      const fields = ep.fields.filter((f) => f.classification === cls);
      if (!fields.length) continue;
      lines.push(`### ${ep.priority || "—"} · \`${ep.slug}\`（${fields.length}）`);
      lines.push("");
      lines.push(`${codeList(fields.map((f) => f.name))}`);
      const notes = Array.from(new Set(fields.map((f) => f.note).filter(Boolean)));
      for (const note of notes) lines.push(`- 备注：${note}`);
      if (ep.source_route) lines.push(`- 来源路线：${ep.source_route}`);
      lines.push("");
    }
  }
  lines.push("## 5. 平台性/非外部字段（不追源）");
  lines.push("");
  for (const row of summary.endpoints.filter((e) => e.platform > 0)) {
    const ep = bySlug.get(row.slug);
    lines.push(`- \`${ep.slug}\`（${ep.path}，${ep.status}）：${ep.fields.filter((f) => f.classification === "platform").length} 个字段（详见台账 JSON）`);
  }
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议。未映射/派生候选均不代表已实现或已验证字段；接入新源必须遵守 `AGENTS.md` 的许可与授权红线。");
  lines.push("");
  return lines.join("\n");
}

function renderSourceCoverageMarkdown(doc) {
  const registry = inspectSources({ root: ROOT });
  const dataConfig = readJson(DATA_SOURCES_FILE);
  const policy = readJson(SOURCE_POLICY_FILE);
  const realtime = readJson(REALTIME_POLICY_FILE);
  const rawById = new Map((dataConfig.sources || []).map((s) => [s.id, s]));
  const enabled = registry.sources.filter((s) => s.status === "enabled");
  const excluded = registry.sources.filter((s) => s.status === "excluded");
  const pendingOrBlocked = registry.sources.filter((s) => !["enabled", "excluded"].includes(s.status));
  const lines = [];
  lines.push("# 数据源覆盖总览（自动生成）");
  lines.push("");
  lines.push("> 由 `node tools/generate_coverage_docs.js` 从 `config/data_sources.json`、`config/source_policy.json`、`config/realtime_policy.json` 与许可文件检查生成；**请勿手改**。");
  lines.push("> 运行态（归档计数、provider 加载、限流/冷却、最新健康）以 `node tools/academic_data_ops.js sources --json`、`status --json` 与 `check --json` 为准；本页不写入易过期的归档数字。");
  lines.push("");
  lines.push(`- 来源配置版本：v${registry.version || "-"}；配置更新：${registry.updated_at || "-"}；覆盖台账更新：${doc.updated_at || "-"}`);
  lines.push(`- 合计 ${registry.summary.total}：enabled **${registry.summary.enabled}** / pending_authorization ${registry.summary.pending_authorization} / blocked ${registry.summary.blocked} / excluded ${registry.summary.excluded}（外部源 ${registry.summary.requested_external} 个）`);
  lines.push("- 合规规则：归档只接受 `synthetic` 或 `open-licensed`（非空 `authorization_ref` 指向 `licenses/` 文件）；未确认许可不启用，已排除源不申请、不抓取、不重新启用。");
  lines.push("");
  lines.push("## 1. 已启用来源");
  lines.push("");
  lines.push("| id | 名称 | kind | authorization | 许可文件 | 配置能力数 | 说明 |");
  lines.push("|---|---|---|---|---|---:|---|");
  for (const s of enabled) {
    const raw = rawById.get(s.id) || {};
    const capCount = s.id === "synthetic" ? `${(raw.capabilities || []).length}（配置列表；provider 实际以合成契约校验为准）` : String((raw.capabilities || []).length);
    const note = s.kind === "synthetic" ? "合成样例，data_status=sample，不代表真实行情/财务/新闻" : (s.license_scope || raw.notes || raw.exclusion_reason || "").slice(0, 90);
    lines.push(`| \`${escapeCell(s.id)}\` | ${escapeCell(s.name)} | ${escapeCell(s.kind)} | ${escapeCell(s.authorization || "-")} | ${s.authorization_ref ? `\`${escapeCell(s.authorization_ref)}\`` : "—"} | ${capCount} | ${escapeCell(note)} |`);
  }
  lines.push("");
  lines.push("## 2. 已排除来源");
  lines.push("");
  if (!excluded.length) lines.push("- 无");
  else {
    lines.push("| id | 名称 | 原因 |");
    lines.push("|---|---|---|");
    for (const s of excluded) lines.push(`| \`${escapeCell(s.id)}\` | ${escapeCell(s.name)} | ${escapeCell((s.blockers || []).join("；") || "用户已排除")} |`);
  }
  lines.push("");
  if (pendingOrBlocked.length) {
    lines.push("## 3. 待授权/阻塞来源");
    lines.push("");
    lines.push("| id | 状态 | authorization | 阻塞项 |");
    lines.push("|---|---|---|---|");
    for (const s of pendingOrBlocked) lines.push(`| \`${escapeCell(s.id)}\` | ${escapeCell(s.status)} | ${escapeCell(s.authorization || "-")} | ${escapeCell((s.blockers || []).join("；") || "—")} |`);
    lines.push("");
  }
  lines.push("## 4. 多源策略与实时策略");
  lines.push("");
  lines.push(`- source_policy v${policy.version || "-"}（更新 ${policy.updated_at || "-"}）：容灾顺序 \`order\` 覆盖 ${Object.keys(policy.order || {}).length} 个能力；交叉校验 \`crosscheck\` 覆盖 ${Object.keys(policy.crosscheck || {}).length} 个能力；派生等价 \`equivalents\`：${Object.keys(policy.equivalents || {}).join(", ") || "无"}。`);
  const orderCaps = Object.keys(policy.order || {}).map((c) => `\`${c}\``).join("、") || "—";
  const crossCaps = Object.keys(policy.crosscheck || {}).map((c) => `\`${c}\``).join("、") || "—";
  lines.push(`- 容灾能力：${orderCaps}`);
  lines.push(`- 交叉校验能力：${crossCaps}`);
  lines.push(`- realtime_policy v${realtime.version || "-"}：开放 ${Object.keys(realtime.capabilities || {}).length} 个实时能力（仅 open-licensed，只读、不写归档）；缓存/限流/GC 参数以配置文件为准。`);
  lines.push("");
  lines.push("## 5. 能力覆盖与缺口入口");
  lines.push("");
  lines.push("- ashareapi 字段覆盖：`docs/ashareapi-pro-field-coverage.md`；未映射与数据源候选清单：`docs/coverage-gaps.md`；受控台账：`config/ashareapi-coverage.json`。");
  lines.push("- 项目能力与字段契约：`docs/data-dictionary.md` / `docs/data-dictionary.json`（由 `npm run data:docs` 生成）；接口：`docs/api/*`。");
  lines.push("- 新数据源接入流程与许可红线：`AGENTS.md`、`.dsh/skills/academic-data-focus/SKILL.md`、`docs/data-sources.md`、`docs/public-data-sources.md`、`licenses/`。");
  lines.push("");
  lines.push("> 仅为学术研究数据整理，不构成投资建议。公开可访问或免 Key 不等于许可允许程序化归档；以各来源条款与用户确认记录为准。");
  lines.push("");
  return lines.join("\n");
}

function generateAll() {
  const doc = loadCoverage();
  const summary = summarizeCoverage(doc);
  const files = {
    coverage: renderCoverageMarkdown(doc, summary),
    gaps: renderGapsMarkdown(doc, summary),
    sources: renderSourceCoverageMarkdown(doc),
    summary: JSON.stringify(summary, null, 2) + "\n",
  };
  return { doc, summary, files };
}

function main() {
  const check = process.argv.includes("--check");
  const { summary, files } = generateAll();
  if (check) {
    const mismatches = [];
    for (const [key, target] of Object.entries(OUTPUTS)) {
      const existing = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
      if (existing !== files[key]) mismatches.push(path.relative(ROOT, target));
    }
    if (mismatches.length) {
      console.error(`覆盖/来源文档与受控配置不一致：${mismatches.join("、")}（请运行 npm run docs:coverage）`);
      process.exitCode = 1;
      return;
    }
    console.log(`覆盖/来源文档一致：${Object.values(OUTPUTS).map((p) => path.relative(ROOT, p)).join("；")}（${summary.endpoints_total} 端点 / ${summary.fields_total} 字段；mapped ${summary.classifications.mapped}，外部原始缺口 ${summary.external_raw_gaps}）`);
    return;
  }
  fs.mkdirSync(path.dirname(OUTPUTS.coverage), { recursive: true });
  for (const [key, target] of Object.entries(OUTPUTS)) fs.writeFileSync(target, files[key], "utf8");
  console.log(`已生成：${Object.values(OUTPUTS).map((p) => path.relative(ROOT, p)).join("；")}`);
  console.log(`覆盖汇总：端点数 ${summary.endpoints_total}，字段总数 ${summary.fields_total}；${CLASSIFICATIONS.map((k) => `${k}=${summary.classifications[k]}`).join("，")}`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err && err.stack ? err.stack : String(err));
    process.exitCode = 1;
  }
}

module.exports = {
  COVERAGE_FILE, OUTPUTS, CLASSIFICATIONS, loadCoverage, summarizeCoverage,
  renderCoverageMarkdown, renderGapsMarkdown, renderSourceCoverageMarkdown,
  generateAll, main,
};
