"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const {
  checkArchive, runAggregate, runCheck, runReport, runStatus,
  summarizeWarnings, renderWarningLines,
} = require("../tools/academic_data_ops.js");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "academic-ops-test-"));
}

test("ops aggregate writes compliant records and check passes", async () => {
  const dir = tmpDir();
  try {
    const res = await runAggregate({ dataDir: dir, capability: "quote" });
    assert.equal(res.ok, true);
    assert.equal(res.results[0].record_count, 5);
    assert.ok(fs.existsSync(path.join(dir, "manifest.json")));
    assert.ok(fs.existsSync(path.join(dir, "aggregation_log.jsonl")));
    const logLines = fs.readFileSync(path.join(dir, "aggregation_log.jsonl"), "utf8")
      .trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(logLines.length, 1);
    assert.equal(logLines[0].sources[0], "synthetic");
    assert.equal(logLines[0].source_details[0].source, "synthetic");
    assert.equal(logLines[0].source_details[0].count, 5);
    assert.equal(logLines[0].source_details[0].authorization, "synthetic");
    assert.deepEqual(logLines[0].params, { code: "sh600519", limit: 5 });
    const checked = await runCheck(dir);
    assert.equal(checked.ok, true);
    assert.equal(checked.archive.summary.parsed_records, 5);
    assert.equal(checked.provider.ok, true);
    assert.ok(checked.provider.checks.every((c) => c.ok && c.data_status === "sample"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops check detects manifest count drift and corrupt archive files", async () => {
  const dir = tmpDir();
  try {
    await runAggregate({ dataDir: dir, capability: "hot" });
    const manifestPath = path.join(dir, "manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.capabilities.hot.total_records += 7;
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    const bad = checkArchive(dir);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => /total_records|记录数不一致/.test(e)));

    const file = path.join(dir, "hot", Object.keys(manifest.capabilities.hot.files)[0] + ".jsonl");
    fs.appendFileSync(file, "{not-json}\n");
    const bad2 = checkArchive(dir);
    assert.equal(bad2.ok, false);
    assert.ok(bad2.errors.some((e) => /不是合法 JSON|记录数不一致/.test(e)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops aggregate can restrict to a single provider", async () => {
  const dir = tmpDir();
  try {
    const res = await runAggregate({ dataDir: dir, capability: "quote", source: "synthetic" });
    assert.equal(res.ok, true);
    assert.equal(res.source, "synthetic");
    assert.equal(res.results[0].record_count, 5);
    assert.deepEqual(res.results[0].sources.map((s) => s.source), ["synthetic"]);
    const logLines = fs.readFileSync(path.join(dir, "aggregation_log.jsonl"), "utf8")
      .trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.equal(logLines.length, 1);
    assert.deepEqual(logLines[0].sources, ["synthetic"]);
    const bad = await runAggregate({ dataDir: dir, capability: "quote", source: "not_a_provider" });
    assert.equal(bad.ok, false);
    assert.equal(bad.error.code, "SOURCE_NOT_FOUND");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops aggregate accepts explicit params for a single capability and rejects params for all/failover", async () => {
  const dir = tmpDir();
  try {
    const params = { code: "sh600519", limit: 7 };
    const res = await runAggregate({ dataDir: dir, capability: "quote", source: "synthetic", params });
    assert.equal(res.ok, true);
    const files = fs.readdirSync(path.join(dir, "quote")).filter((f) => f.endsWith(".jsonl"));
    assert.equal(files.length, 1);
    const records = fs.readFileSync(path.join(dir, "quote", files[0]), "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
    assert.ok(records.length > 0);
    assert.deepEqual(records[0].params, params);
    const log = JSON.parse(fs.readFileSync(path.join(dir, "aggregation_log.jsonl"), "utf8").trim().split(/\r?\n/).pop());
    assert.deepEqual(log.params, params);
    const all = await runAggregate({ dataDir: dir, capability: "all", params });
    assert.equal(all.ok, false);
    assert.equal(all.error.code, "INVALID_PARAM");
    const failover = await runAggregate({ dataDir: dir, capability: "quote", source: "synthetic", failover: true, params });
    assert.equal(failover.ok, false);
    assert.equal(failover.error.code, "INVALID_PARAM");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops check reports orphan JSONL files as warnings", () => {
  const dir = tmpDir();
  try {
    fs.mkdirSync(path.join(dir, "quote"), { recursive: true });
    fs.writeFileSync(path.join(dir, "quote", "1970-01-01.jsonl"), "");
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({
      version: 1, capabilities: {},
    }));
    const res = checkArchive(dir);
    assert.equal(res.ok, true);
    assert.ok(res.warnings.some((w) => /未登记/.test(w)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops status and report run read-only", async () => {
  const dir = tmpDir();
  try {
    const status = await runStatus({ dataDir: dir });
  assert.equal(status.project.name, "academic-research");
  assert.equal(status.capabilities.length, 130);
    assert.equal(status.record_schema.version, 2);
    assert.equal(status.catalog.length, 130);
    assert.equal(status.archive.exists, false);
    assert.equal(status.ok, false);
    const report = await runReport({ dataDir: dir });
    assert.match(report.markdown, /数据聚焦项目状态/);
    assert.equal(report.written, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ops catalog command prints schema v2 data dictionary and rejects unknown capability", () => {
  const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
  const ok = spawnSync(process.execPath, [cli, "catalog", "--json"], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.record_schema_version, 2);
  assert.equal(parsed.capabilities.length, 130);
  const quote = parsed.capabilities.find((c) => c.id === "quote");
  assert.ok(quote.fields.some((f) => f.name === "close" && f.unit === "元"));
  assert.equal(quote.key, "code|date");
  assert.ok(parsed.record_schema_fields.some((f) => f.name === "batch_id"));

  const bad = spawnSync(process.execPath, [cli, "catalog", "unknown"], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /未知 capability/);
});

test("ops warning summary folds duplicate snapshots, keeps other warnings and total counts", () => {
  const warnings = [
    "quote/2026-12-15.jsonl#7 与第 1 行 source+key 重复（append-only 快照，非错误）",
    "quote/2026-12-15.jsonl#8 与第 2 行 source+key 重复（append-only 快照，非错误）",
    "quote/2026-12-15.jsonl#9 与第 3 行 source+key 重复（append-only 快照，非错误）",
    "orphan/1970-01-01.jsonl 未登记在 manifest 中",
  ];
  const summary = summarizeWarnings(warnings);
  assert.equal(summary.total, 4);
  assert.equal(summary.duplicateSnapshots, 3);
  assert.equal(summary.other.length, 1);
  assert.match(summary.other[0], /未登记/);

  const lines = renderWarningLines(warnings, { prefix: "WARN：" });
  const text = lines.join("\n");
  assert.equal((text.match(/^WARN：/gm) || []).length, lines.length);
  assert.match(text, /重复快照示例（1\/3）/);
  assert.match(text, /重复快照示例（2\/3）/);
  assert.match(text, /其余 1 条重复快照告警同类已折叠/);
  assert.ok(!text.includes("#9 与第 3 行"), "third duplicate warning should be folded");
  assert.match(text, /orphan\/1970-01-01\.jsonl 未登记在 manifest 中/);
  assert.match(text, /告警合计 4 条（重复快照 3、其他 1）/);

  const all = renderWarningLines(warnings, { allWarnings: true, prefix: "WARN：" });
  assert.equal(all.length, 4);
  assert.ok(all.every((line) => line.startsWith("WARN：")));
  assert.ok(all.some((line) => line.includes("#9 与第 3 行")));
});

test("ops CLI status and check default to concise warning summaries while --json and --all-warnings keep full data", async () => {
  const dir = tmpDir();
  try {
    await runAggregate({ dataDir: dir, capability: "quote" });
    await runAggregate({ dataDir: dir, capability: "quote" });
    fs.writeFileSync(path.join(dir, "quote", "1970-01-01.jsonl"), "");
    const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
    const run = (args) => spawnSync(process.execPath, [cli, ...args, "--data-dir", dir], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });

    const json = run(["check", "--json"]);
    assert.equal(json.status, 0, json.stderr);
    const parsed = JSON.parse(json.stdout);
    const warnings = parsed.archive.warnings;
    assert.ok(warnings.length >= 3);
    assert.ok(warnings.some((w) => /source\+key 重复/.test(w)));
    assert.ok(warnings.some((w) => /未登记/.test(w)));

    const text = run(["check"]);
    assert.equal(text.status, 0, text.stderr);
    assert.match(text.stdout, new RegExp(`告警合计 ${warnings.length} 条`));
    assert.match(text.stdout, /其他 1/);
    assert.match(text.stdout, /未登记/);
    assert.match(text.stdout, /逐条查看加 --all-warnings/);
    const warnLines = (text.stdout.match(/^WARN：/gm) || []).length;
    assert.ok(warnLines >= 4 && warnLines < warnings.length, `expected folded WARN lines, got ${warnLines}/${warnings.length}`);

    const all = run(["check", "--all-warnings"]);
    assert.equal(all.status, 0, all.stderr);
    assert.equal((all.stdout.match(/^WARN：/gm) || []).length, warnings.length);
    assert.ok(all.stdout.includes(warnings[warnings.length - 1]));

    const statusText = run(["status"]);
    assert.equal(statusText.status, 0, statusText.stderr);
    assert.match(statusText.stdout, new RegExp(`告警合计 ${warnings.length} 条`));
    assert.match(statusText.stdout, /其他 1/);
    assert.match(statusText.stdout, /未登记/);
    assert.ok(Buffer.byteLength(statusText.stdout, "utf8") < 20000);

    const statusJson = run(["status", "--json"]);
    assert.equal(statusJson.status, 0, statusJson.stderr);
    const statusParsed = JSON.parse(statusJson.stdout);
    assert.equal(statusParsed.check.archive.warnings.length, warnings.length);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
