"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { DataProvider } = require("../src/provider");
const { SourceRouter, loadSourcePolicy, applyFieldNormalizers, toHalfwidth } = require("../src/source_router");

class FakeProvider extends DataProvider {
  constructor(name, rows) {
    super({ name, authorization: "open-licensed", authorizationRef: "licenses/test/LICENSE.md" });
    this._rows = rows;
  }
  capabilities() { return ["announcement"]; }
  async fetch() { return { data: { rows: this._rows, count: this._rows.length }, source: this.name, meta: { data_status: "open-licensed" } }; }
}

const EM_BASE = "https://data.eastmoney.com/notices/detail/000039/AN202612161832800001.html";
const CN_BASE = "http://www.cninfo.com.cn/new/disclosure/detail?stockCode=000039&announcementId=1225730001&orgId=gssz0000039&announcementTime=2026-12-16";

// akshare main (Eastmoney): title prefixed with "简称:"; ASCII parentheses in 中集集团 title; 深深房 title uses full-width Ａ while row.name uses half-width A.
const AK_ROWS = [
  { code: "sz000039", name: "中集集团", date: "2026-12-16", title: "中集集团:中国国际海运集装箱(集团)股份有限公司关于第十一届董事会二〇二六年度第二十一次会议决议的公告", notice_type: "董事会决议公告", url: EM_BASE },
  { code: "sz000039", name: "中集集团", date: "2026-12-16", title: "中集集团:中国国际海运集装箱(集团)股份有限公司关于与招商蛇口、招商海通续签日常关联交易框架协议的公告", notice_type: "重大合同", url: EM_BASE + "?2" },
  { code: "sz000029", name: "深深房A", date: "2026-12-16", title: "深深房Ａ:第九届董事会第五次会议决议公告", notice_type: "董事会决议公告", url: "https://data.eastmoney.com/notices/detail/000029/AN202612161832737348.html" },
];
// cninfo backup: raw disclosure titles (full-width parentheses, no "简称:" prefix); name uses full-width Ａ.
const CN_ROWS = [
  { code: "sz000039", name: "中集集团", date: "2026-12-16", title: "中国国际海运集装箱（集团）股份有限公司关于第十一届董事会二〇二六年度第二十一次会议决议的公告", notice_type: null, url: CN_BASE },
  { code: "sz000039", name: "中集集团", date: "2026-12-16", title: "中国国际海运集装箱（集团）股份有限公司关于与招商蛇口、招商海通续签日常关联交易框架协议的公告", notice_type: null, url: CN_BASE + "?2" },
  { code: "sz000029", name: "深深房Ａ", date: "2026-12-16", title: "第九届董事会第五次会议决议公告", notice_type: null, url: CN_BASE + "?3" },
];

test("announcement policy: crosscheck on code/name/date/title with normalize rules; pinned params; order kept", () => {
  const policy = loadSourcePolicy();
  assert.deepEqual(policy.crosscheck.announcement, ["akshare", "akshare_announcement_cninfo"]);
  assert.deepEqual(policy.fields.announcement, ["code", "name", "date", "title"]);
  assert.deepEqual(policy.params.announcement, { date: "2026-12-16", code: "sz000039", days: 1, limit: 20 });
  assert.deepEqual(policy.normalize.announcement, {
    name: ["fullwidth_to_halfwidth"],
    title: ["fullwidth_to_halfwidth", "strip_name_colon_prefix"],
  });
  assert.equal(policy.key_fields.announcement, undefined);
  assert.deepEqual(policy.order.announcement, ["akshare", "akshare_announcement_cninfo"]);
  assert.equal(policy.equivalents.announcement, undefined);
});

test("normalizers: full-width ASCII → half-width; strip only the row's own 简称: prefix; non-strings untouched", () => {
  assert.equal(toHalfwidth("深深房Ａ（集团）　公告"), "深深房A(集团) 公告");
  assert.equal(
    applyFieldNormalizers(["fullwidth_to_halfwidth", "strip_name_colon_prefix"], "中集集团:中国国际海运集装箱（集团）股份有限公司公告", { name: "中集集团" }),
    "中国国际海运集装箱(集团)股份有限公司公告"
  );
  // row.name is half-width A while the title prefix is full-width Ａ: half-width first, then strip.
  assert.equal(
    applyFieldNormalizers(["fullwidth_to_halfwidth", "strip_name_colon_prefix"], "深深房Ａ:第九届董事会第五次会议决议公告", { name: "深深房A" }),
    "第九届董事会第五次会议决议公告"
  );
  // raw cninfo title without "简称:" prefix is unchanged by strip; a different company's prefix is not stripped.
  assert.equal(applyFieldNormalizers(["strip_name_colon_prefix"], "贵州茅台2026年中期权益分派实施公告", { name: "贵州茅台" }), "贵州茅台2026年中期权益分派实施公告");
  assert.equal(applyFieldNormalizers(["strip_name_colon_prefix"], "贵州茅台:贵州茅台2026年中期权益分派实施公告", { name: "贵州茅台" }), "贵州茅台2026年中期权益分派实施公告");
  assert.equal(applyFieldNormalizers(["strip_name_colon_prefix"], "五粮液:公告", { name: "贵州茅台" }), "五粮液:公告");
  assert.equal(applyFieldNormalizers(["fullwidth_to_halfwidth"], 123, { name: "x" }), 123);
  assert.equal(applyFieldNormalizers(["fullwidth_to_halfwidth"], null, { name: "x" }), null);
});

test("announcement crossCheck: 3 overlapping titles agree on code/name/date/title after normalizing key+fields; notice_type/url ignored", async () => {
  const policy = loadSourcePolicy();
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_announcement_cninfo", CN_ROWS)], policy });
  const res = await router.crossCheck("announcement", policy.params.announcement, { sources: ["akshare", "akshare_announcement_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 3);
  assert.equal(res.matched_keys, 3);
  assert.equal(res.compared_fields, 12);
  assert.equal(res.agreed_fields, 12);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.discrepancies, []);
  assert.deepEqual(res.normalized_fields, ["name", "title"]);
});

test("announcement crossCheck: a differing company short name under the same normalized key is flagged explicitly (raw + normalized values shown)", async () => {
  const policy = loadSourcePolicy();
  const cn = CN_ROWS.map((r, i) => (i === 0 ? { ...r, name: "中集集团A" } : r));
  const router = new SourceRouter({ providers: [new FakeProvider("akshare", AK_ROWS), new FakeProvider("akshare_announcement_cninfo", cn)], policy });
  const res = await router.crossCheck("announcement", policy.params.announcement, { sources: ["akshare", "akshare_announcement_cninfo"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, false);
  assert.equal(res.overlap_keys, 3);
  assert.equal(res.discrepancies_count, 1);
  assert.equal(res.discrepancies[0].field, "name");
  assert.equal(res.discrepancies[0].reason, "string_mismatch");
  assert.equal(res.discrepancies[0].values["akshare"], "中集集团");
  assert.equal(res.discrepancies[0].values["akshare_announcement_cninfo"], "中集集团A");
  assert.deepEqual(res.discrepancies[0].normalized_values, { akshare: "中集集团", akshare_announcement_cninfo: "中集集团A" });
});

test("normalize policy validation: unknown normalize rule is rejected fail-closed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "academic-policy-normalize-"));
  try {
    fs.mkdirSync(path.join(dir, "config"));
    fs.writeFileSync(path.join(dir, "config", "source_policy.json"), JSON.stringify({ normalize: { announcement: { title: ["no_such_rule"] } } }));
    assert.throws(() => loadSourcePolicy(dir), /normalize\.announcement\.title/);
    fs.writeFileSync(path.join(dir, "config", "source_policy.json"), "{broken json");
    assert.throws(() => loadSourcePolicy(dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
