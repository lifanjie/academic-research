"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadConfig, buildMarkdown, OUT_PATH } = require("../tools/generate_candidate_docs.js");

test("public-source candidates and local derivations stay unlicensed until reviewed", () => {
  const cfg = loadConfig();
  assert.ok(cfg.candidates.length >= 3);
  for (const c of cfg.candidates) {
    assert.equal(c.authorization, null);
    assert.equal(c.enabled, false);
    if (c.id === "ashareapi_keyless") assert.equal(c.license_status, "terms_restricted");
    else assert.equal(c.license_status, "unverified");
    assert.ok(c.review_items.length > 0);
  }
  const capNames = new Set(cfg.local_derivations.map((d) => d.capability));
  for (const cap of ["bigOrderQueue", "bigOrderSplit", "marketMood", "newHigh", "limitReason", "tailChase", "northboundSector"]) {
    assert.ok(capNames.has(cap), `local_derivations 应覆盖 ${cap}`);
  }
  const md = buildMarkdown(cfg);
  assert.equal(fs.readFileSync(OUT_PATH, "utf8"), md, "生成文档需与配置同步（npm run docs:candidates）");
  assert.match(md, /authorization=null/);
  assert.match(md, /enabled=false/);
});
