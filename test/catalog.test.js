"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  CAPABILITY_CATALOG, CAPABILITY_IDS, RECORD_SCHEMA_VERSION,
  SyntheticProvider, Aggregator, LocalArchive, checkArchive, checkProviders,
} = require("../index");

test("capability catalog is the single contract for 130 provider capabilities", async () => {
  assert.equal(CAPABILITY_IDS.length, 130);
  assert.equal(new Set(CAPABILITY_IDS).size, 130);
  assert.equal(RECORD_SCHEMA_VERSION, 2);
  for (const cap of CAPABILITY_CATALOG) {
    assert.ok(cap.id && cap.label && cap.description, `${cap.id} metadata`);
    assert.ok(cap.key && cap.key_description, `${cap.id} key`);
    assert.ok(Array.isArray(cap.fields) && cap.fields.length > 0, `${cap.id} fields`);
    assert.ok(cap.defaultParams && typeof cap.defaultParams === "object", `${cap.id} defaultParams`);
    for (const f of cap.fields) assert.ok(f.name && f.type && f.description, `${cap.id} field metadata`);
  }
  const provider = new SyntheticProvider();
  assert.deepEqual(provider.capabilities(), CAPABILITY_IDS);
  const result = await checkProviders();
  assert.equal(result.ok, true);
  assert.equal(result.capabilities, 130);
  assert.deepEqual(result.extra_capabilities, []);
  assert.ok(result.checks.every((c) => c.ok && c.data_status === "sample" && c.fields_match));
  const hot = result.checks.find((c) => c.capability === "hot");
  assert.equal(hot.variants.length, 3);
  assert.ok(hot.variants.every((v) => v.ok && v.data_status === "sample" && v.fields_match));
});

test("open-licensed provenance is archived and checked against license files", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-license-test-"));
  const dataDir = path.join(root, "data");
  const licenseDir = path.join(root, "licenses", "demo");
  fs.mkdirSync(licenseDir, { recursive: true });
  fs.writeFileSync(path.join(licenseDir, "LICENSE.md"), "Demo open license for academic research use\n", "utf8");
  class DemoLicenseProvider extends SyntheticProvider {
    constructor() {
      super();
      this.name = "demo-open";
      this.authorization = "open-licensed";
      this.authorizationRef = "licenses/demo/LICENSE.md";
    }
    async fetch(capability, params) {
      const res = await super.fetch(capability, params);
      res.meta = { data_status: "open-licensed", disclaimer: "开放许可测试夹具，仅用于自动化测试" };
      return res;
    }
  }
  try {
    const agg = new Aggregator({ providers: [new DemoLicenseProvider()], archiveDir: dataDir });
    const res = await agg.aggregate("quote", { code: "sh600519", limit: 2 });
    assert.equal(res.ok, true);
    assert.equal(res.record_count, 2);
    const records = new LocalArchive(dataDir).read("quote");
    assert.equal(records.length, 2);
    assert.ok(records.every((r) =>
      r.authorization === "open-licensed"
      && r.authorization_ref === "licenses/demo/LICENSE.md"
      && r.data_status === "open-licensed"
      && r.schema_version === 2));
    const good = checkArchive(dataDir, { projectRoot: root });
    assert.equal(good.ok, true, good.errors.join("; "));
    assert.equal(good.summary.authorizations["open-licensed"], 2);
    assert.equal(good.summary.schema_v2_records, 2);
    assert.equal(good.summary.legacy_records, 0);

    fs.rmSync(path.join(licenseDir, "LICENSE.md"));
    const missing = checkArchive(dataDir, { projectRoot: root });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => /许可文件不存在/.test(e)));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("legacy archive records stay readable and are counted alongside schema v2", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-legacy-test-"));
  try {
    const legacyRecord = {
      capability: "quote", key: "sh600519|2026-12-15", source: "synthetic",
      authorization: "synthetic", data_status: "sample",
      archived_at: "2026-12-15T00:00:00.000Z", value: { date: "2026-12-15", close: 1 },
    };
    fs.mkdirSync(path.join(dir, "quote"), { recursive: true });
    fs.writeFileSync(path.join(dir, "quote", "2026-12-15.jsonl"), JSON.stringify(legacyRecord) + "\n", "utf8");
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({
      version: 1,
      created_at: "2026-12-15T00:00:00.000Z",
      updated_at: "2026-12-15T00:00:00.000Z",
      capabilities: {
        quote: {
          total_records: 1,
          files: { "2026-12-15": { file: "quote/2026-12-15.jsonl", records: 1 } },
        },
      },
    }, null, 2), "utf8");

    let checked = checkArchive(dir, { projectRoot: dir });
    assert.equal(checked.ok, true, checked.errors.join("; "));
    assert.equal(checked.summary.legacy_records, 1);
    assert.equal(checked.summary.schema_v2_records, 0);

    const archive = new LocalArchive(dir, { now: () => Date.UTC(2026, 11, 16) });
    archive.append("quote", [{
      key: "sh600519|2026-12-16", source: "synthetic", authorization: "synthetic",
      data_status: "sample", value: { date: "2026-12-16", close: 2 },
    }]);
    checked = checkArchive(dir, { projectRoot: dir });
    assert.equal(checked.ok, true, checked.errors.join("; "));
    assert.equal(checked.summary.parsed_records, 2);
    assert.equal(checked.summary.legacy_records, 1);
    assert.equal(checked.summary.schema_v2_records, 1);
    assert.equal(archive.read("quote").length, 2);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    assert.equal(manifest.version, 2);
    assert.equal(manifest.record_schema, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("checkArchive rejects non-object manifest capabilities/files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-integrity-structure-test-"));
  try {
    const manifestPath = path.join(dir, "manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify({ version: 2, capabilities: [] }), "utf8");
    let checked = checkArchive(dir, { projectRoot: dir });
    assert.equal(checked.ok, false);
    assert.ok(checked.errors.some((e) => /capabilities 必须是对象/.test(e)));

    fs.writeFileSync(manifestPath, JSON.stringify({
      version: 2,
      capabilities: { quote: { total_records: 0, files: [] } },
    }), "utf8");
    checked = checkArchive(dir, { projectRoot: dir });
    assert.equal(checked.ok, false);
    assert.ok(checked.errors.some((e) => /files 必须是对象/.test(e)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
