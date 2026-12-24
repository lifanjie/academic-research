"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { DataProvider, ProviderError } = require("../src/provider");
const { SourceRouter, loadSourcePolicy, compareValues, projectEquivalentRows, DEFAULT_TOLERANCE } = require("../src/source_router");
const { spawnSync } = require("child_process");

class FakeProvider extends DataProvider {
  constructor(name, opts) {
    const o = opts || {};
    super({ name, authorization: o.authorization || "synthetic", authorizationRef: o.authorizationRef });
    this._caps = o.capabilities || ["quote"];
    this._handler = o.fetch;
    this.calls = [];
  }

  capabilities() { return this._caps.slice(); }

  async fetch(capability, params) {
    this.calls.push({ capability, params });
    return this._handler(capability, params);
  }
}

function okProvider(name, rows) {
  return new FakeProvider(name, {
    fetch: async () => ({ data: { rows, count: rows.length }, source: name, meta: { data_status: "open-licensed" } }),
  });
}

function failingProvider(name, code, message) {
  return new FakeProvider(name, {
    fetch: async () => { throw new ProviderError(code || "HTTP_429", message || "rate limited"); },
  });
}

test("loadSourcePolicy reads config/source_policy.json and rejects invalid shapes", () => {
  const root = path.resolve(__dirname, "..");
  const policy = loadSourcePolicy(root);
  assert.equal(policy.version, 1);
  assert.ok(policy.order.quote.includes("akshare"));
  assert.ok(policy.order.quote.includes("akshare_sina"));
  assert.ok(policy.order.quote.includes("baostock"));
  assert.ok(policy.crosscheck.kline.includes("akshare_sina"));
  assert.ok(policy.crosscheck.kline.includes("baostock"));
  assert.equal(policy.defaults.abs_tol, 1e-6);
  assert.ok(policy.field_tolerances.volume.rel_tol > 0);
  assert.ok(policy.field_tolerances.turnover.abs_tol > 0);
  assert.equal(policy.order.macro, undefined, "macro 指标命名空间不同，不应默认配置跨源切换");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "source-policy-test-"));
  try {
    fs.mkdirSync(path.join(dir, "config"));
    fs.writeFileSync(path.join(dir, "config", "source_policy.json"), JSON.stringify({ order: { quote: "akshare" } }));
    assert.throws(() => loadSourcePolicy(dir), /非空字符串数组/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("fetchWithFailover switches to next source on provider error and records attempts", async () => {
  const a = failingProvider("a", "HTTP_429", "限流");
  const b = okProvider("b", [{ code: "sh600519", date: "2026-12-16", close: 1514.02 }]);
  const router = new SourceRouter({ providers: [a, b], policy: { order: { quote: ["a", "b"] } }, now: () => 1000 });
  const res = await router.fetchWithFailover("quote", { code: "sh600519", limit: 1 });
  assert.equal(res.ok, true);
  assert.equal(res.source, "b");
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.meta.attempts.length, 2);
  assert.equal(res.meta.attempts[0].source, "a");
  assert.equal(res.meta.attempts[0].ok, false);
  assert.equal(res.meta.attempts[0].error_code, "HTTP_429");
  assert.equal(res.meta.attempts[1].ok, true);
  assert.equal(res.meta.attempts[1].rows, 1);
  assert.equal(a.calls.length, 1);
  assert.equal(b.calls.length, 1);
});

test("fetchWithFailover returns primary result without calling backups when primary succeeds", async () => {
  const a = okProvider("a", [{ code: "sh600519", date: "2026-12-16", close: 1 }]);
  const b = okProvider("b", [{ code: "sh600519", date: "2026-12-16", close: 2 }]);
  const router = new SourceRouter({ providers: [a, b], policy: { order: { quote: ["a", "b"] } } });
  const res = await router.fetchWithFailover("quote", {});
  assert.equal(res.ok, true);
  assert.equal(res.source, "a");
  assert.equal(res.meta.fallback_used, false);
  assert.equal(res.meta.attempts.length, 1);
  assert.equal(b.calls.length, 0);
});

test("fetchWithFailover skips unavailable/non-supporting sources and stops on INVALID_PARAM", async () => {
  const miss = new FakeProvider("capMiss", { capabilities: ["kline"], fetch: async () => ({ data: { rows: [] } }) });
  const a = failingProvider("a", "INVALID_PARAM", "bad code");
  const b = okProvider("b", [{ code: "x", date: "2026-12-16", close: 1 }]);
  const router = new SourceRouter({
    providers: [miss, a, b],
    policy: { order: { quote: ["ghost", "capMiss", "a", "b"] } },
  });
  const res = await router.fetchWithFailover("quote", { code: "bad" });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, "ALL_SOURCES_FAILED");
  assert.deepEqual(res.meta.attempts.map((x) => x.source), ["ghost", "capMiss", "a"]);
  assert.deepEqual(res.meta.attempts.map((x) => x.error_code), ["SOURCE_NOT_AVAILABLE", "CAPABILITY_NOT_SUPPORTED", "INVALID_PARAM"]);
  assert.equal(b.calls.length, 0, "INVALID_PARAM 不应在备用源上重复请求");

  const noPolicy = new SourceRouter({ providers: [a] });
  const res2 = await noPolicy.fetchWithFailover("quote", { code: "sh600519" });
  assert.equal(res2.ok, false);
  assert.equal(res2.error.code, "NO_ROUTING_POLICY");
});

test("fetchWithFailover honours explicit sources and only uses synthetic when explicitly requested", async () => {
  const a = failingProvider("a", "HTTP_500", "boom");
  const b = okProvider("b", [{ code: "sh600519", date: "2026-12-16", close: 1 }]);
  const synthetic = okProvider("synthetic", [{ code: "sh600519", date: "2026-12-16", close: 999 }]);
  const router = new SourceRouter({ providers: [synthetic, a, b], policy: { order: { quote: ["a", "b"] } } });
  const res = await router.fetchWithFailover("quote", {}, { sources: ["b"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "b");
  assert.equal(a.calls.length, 0);
  assert.equal(synthetic.calls.length, 0);
  const res2 = await router.fetchWithFailover("quote", {}, { sources: ["synthetic"] });
  assert.equal(res2.ok, true);
  assert.equal(res2.source, "synthetic");
});

test("crossCheck reports consistent when sources match within tolerance", async () => {
  const rowsA = [
    { code: "sh600519", date: "2026-12-16", close: 1514.02, volume: 28209, pe: 22.1 },
    { code: "sh600519", date: "2026-12-15", close: 1539.8, volume: 27609, pe: 22.4 },
  ];
  const rowsB = [
    { code: "sh600519", date: "2026-12-16", close: 1514.0200001, volume: 28209 },
    { code: "sh600519", date: "2026-12-15", close: 1539.8, volume: 27609 },
  ];
  const a = okProvider("a", rowsA);
  const b = okProvider("b", rowsB);
  const router = new SourceRouter({ providers: [a, b] });
  const res = await router.crossCheck("quote", { code: "sh600519" }, { sources: ["a", "b"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 8);
  assert.equal(res.agreed_fields, 8);
  assert.equal(res.fields_only_one_source, 2);
  assert.equal(res.discrepancies_count, 0);
  assert.equal(res.discrepancies.length, 0);
  assert.equal(res.warning, null);
});

test("crossCheck flags numeric discrepancies, keeps source values separate and counts only_in_source", async () => {
  const a = okProvider("a", [
    { code: "sh600519", date: "2026-12-16", close: 10 },
    { code: "sh600519", date: "2026-12-15", close: 20 },
  ]);
  const b = okProvider("b", [
    { code: "sh600519", date: "2026-12-16", close: 10.5 },
    { code: "sh600519", date: "2026-12-14", close: 30 },
  ]);
  const router = new SourceRouter({ providers: [a, b] });
  const res = await router.crossCheck("quote", { code: "sh600519" }, { sources: ["a", "b"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, false);
  assert.equal(res.overlap_keys, 1);
  assert.equal(res.matched_keys, 0);
  assert.equal(res.discrepancies_count, 1);
  assert.deepEqual(res.discrepancies[0], {
    key: "sh600519|2026-12-16", field: "close",
    values: { a: 10, b: 10.5 }, reason: "number_mismatch",
  });
  assert.deepEqual(res.only_in_source, { a: 1, b: 1 });
  assert.deepEqual(res.sources.map((s) => [s.source, s.ok, s.rows]), [["a", true, 2], ["b", true, 2]]);
});

test("crossCheck returns INSUFFICIENT_SOURCES when fewer than two sources succeed", async () => {
  const a = okProvider("a", [{ code: "sh600519", date: "2026-12-16", close: 10 }]);
  const b = failingProvider("b", "HTTP_429", "limit");
  const router = new SourceRouter({ providers: [a, b] });
  const res = await router.crossCheck("quote", {}, { sources: ["a", "b"] });
  assert.equal(res.ok, false);
  assert.equal(res.consistent, null);
  assert.equal(res.error.code, "INSUFFICIENT_SOURCES");
  assert.equal(res.sources.length, 2);
  assert.equal(res.sources[1].ok, false);
  assert.equal(res.sources[1].error_code, "HTTP_429");
});

test("crossCheck reports NO_OVERLAPPING_KEYS when sources use different indicator namespaces", async () => {
  const a = new FakeProvider("a", {
    capabilities: ["macro"],
    fetch: async () => ({ data: { rows: [{ indicator: "a", period: "2026-01", value: 1 }] }, meta: { data_status: "open-licensed" } }),
  });
  const b = new FakeProvider("b", {
    capabilities: ["macro"],
    fetch: async () => ({ data: { rows: [{ indicator: "b", period: "2026-01", value: 1 }] }, meta: { data_status: "open-licensed" } }),
  });
  const router = new SourceRouter({ providers: [a, b] });
  const res = await router.crossCheck("macro", {}, { sources: ["a", "b"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, null);
  assert.equal(res.warning, "NO_OVERLAPPING_KEYS");
  assert.equal(res.overlap_keys, 0);
  assert.equal(res.discrepancies_count, 0);
});

test("compareValues handles nulls, trimmed strings and type mismatch", () => {
  assert.equal(compareValues(null, null, DEFAULT_TOLERANCE).equal, true);
  assert.equal(compareValues(null, 1, DEFAULT_TOLERANCE).reason, "null_mismatch");
  assert.equal(compareValues(" sh600519 ", "sh600519", DEFAULT_TOLERANCE).equal, true);
  assert.equal(compareValues("1", 1, DEFAULT_TOLERANCE).reason, "type_mismatch");
  assert.equal(compareValues(1, 1.0000001, DEFAULT_TOLERANCE).equal, true);
  assert.equal(compareValues(1, 1.01, DEFAULT_TOLERANCE).reason, "number_mismatch");
});

test("SourceRouter enforces provider authorization gate", () => {
  const bad = new FakeProvider("bad", { authorization: "none", fetch: async () => ({ data: { rows: [] } }) });
  assert.throws(() => new SourceRouter({ providers: [bad] }), /未授权数据源|PROVIDER_NOT_AUTHORIZED/);
  const missingRef = new FakeProvider("openNoRef", { authorization: "open-licensed", authorizationRef: "", fetch: async () => ({ data: { rows: [] } }) });
  assert.throws(() => new SourceRouter({ providers: [missingRef] }), /authorizationRef|AUTHORIZATION_REF_REQUIRED/);
});

test("ops CLI fetch works read-only with explicit synthetic source; crosscheck needs two successful sources", () => {
  const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
  const env = { ...process.env, ACADEMIC_OFFLINE: "1" };
  const fetched = spawnSync(process.execPath, [
    cli, "fetch", "quote", "--sources", "synthetic",
    "--params", JSON.stringify({ code: "sh600519", limit: 2 }), "--json",
  ], { encoding: "utf8", env });
  assert.equal(fetched.status, 0, fetched.stderr);
  const res = JSON.parse(fetched.stdout);
  assert.equal(res.ok, true);
  assert.equal(res.source, "synthetic");
  assert.equal(res.data.rows.length, 2);
  assert.equal(res.meta.fallback_used, false);
  assert.equal(res.meta.attempts[0].source, "synthetic");

  const checked = spawnSync(process.execPath, [
    cli, "crosscheck", "quote", "--sources", "synthetic", "--json",
  ], { encoding: "utf8", env });
  assert.equal(checked.status, 1);
  const cc = JSON.parse(checked.stdout);
  assert.equal(cc.ok, false);
  assert.equal(cc.error.code, "INSUFFICIENT_SOURCES");
  assert.equal(cc.consistent, null);
});

function licensedMacroProvider(name, rows) {
  return new FakeProvider(name, {
    authorization: "open-licensed", authorizationRef: "licenses/bis/LICENSE.md", capabilities: ["macro"],
    fetch: async () => ({ data: { rows, count: rows.length }, source: name, meta: { data_status: "open-licensed" } }),
  });
}

test("loadSourcePolicy parses macro params and equivalents and rejects invalid transforms", () => {
  const root = path.resolve(__dirname, "..");
  const policy = loadSourcePolicy(root);
  assert.deepEqual(policy.params.macro, { limit: 60 });
  assert.equal(policy.crosscheck.macro.length, 9);
  assert.ok(policy.crosscheck.macro.includes("bundesbank"));
  assert.equal(policy.order.macro, undefined);
  assert.equal(policy.equivalents.macro.length, 8);
  const ch = policy.equivalents.macro.find((g) => g.id === "policy_ch_snb_policy_rate_month_end");
  assert.ok(ch);
  assert.equal(ch.members[0].source, "snb");
  assert.equal(ch.members[0].indicator, "snb:policy_rate");
  assert.equal(ch.members[1].indicator, "bis:CH:policy_rate");
  assert.equal(ch.members[0].period_transform, "as_is");
  const cn = policy.equivalents.macro.find((g) => g.id === "policy_cn_lpr_1y_month_end");
  assert.ok(cn);
  assert.equal(cn.members[0].source, "akshare");
  assert.equal(cn.members[0].indicator, "lpr_1y");
  assert.equal(cn.members[0].period_transform, "month_end");
  assert.equal(cn.members[1].indicator, "bis:CN:policy_rate");
  assert.ok(policy.crosscheck.macro.includes("akshare"));
  const fx = policy.equivalents.macro.find((g) => g.id === "fx_eur_usd_monthly_avg");
  assert.ok(fx);
  assert.equal(fx.rel_tol, 0.0005);
  assert.equal(fx.members[0].source, "ecb");
  assert.equal(fx.members[0].value_transform, "reciprocal");
  assert.equal(fx.members[0].period_transform, "as_is");
  assert.equal(fx.members[1].indicator, "bis:XM:usd_exchange_rate_avg");
  assert.equal(fx.members[2].source, "bundesbank");
  assert.equal(fx.members[2].indicator, "bundesbank:EUR:USD");
  assert.equal(fx.members[2].period_transform, "monthly_average");
  assert.equal(fx.members[2].value_transform, "reciprocal");
  assert.equal(fx.members[2].min_observations, 15);
  const jpy = policy.equivalents.macro.find((g) => g.id === "fx_usd_jpy_monthly_avg");
  assert.equal(jpy.members[0].period_transform, "monthly_average");
  assert.equal(jpy.members[0].min_observations, 15);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "source-policy-eq-test-"));
  try {
    fs.mkdirSync(path.join(dir, "config"));
    const write = (obj) => fs.writeFileSync(path.join(dir, "config", "source_policy.json"), JSON.stringify(obj));
    const base = (member) => ({
      equivalents: { macro: [{ id: "g1", unit: "%", members: [
        { source: "a", indicator: "a:x", ...member },
        { source: "b", indicator: "b:y" },
      ] }] },
    });
    write(base({ period_transform: "median" }));
    assert.throws(() => loadSourcePolicy(dir), /period_transform/);
    write(base({ value_transform: "inverse" }));
    assert.throws(() => loadSourcePolicy(dir), /value_transform/);
    write({ equivalents: { macro: [{ id: "g|1", unit: "%", members: [{ source: "a", indicator: "x" }, { source: "b", indicator: "y" }] }] } });
    assert.throws(() => loadSourcePolicy(dir), /id 必须是/);
    write({ equivalents: { macro: [{ id: "g1", unit: "%", members: [{ source: "a", indicator: "x" }] }] } });
    assert.throws(() => loadSourcePolicy(dir), /至少需要 2 个成员/);
    write({ params: { macro: { limit: 0 } } });
    assert.deepEqual(loadSourcePolicy(dir).params, { macro: { limit: 0 } });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("crossCheck projects equivalent macro indicators, applies group tolerance and ignores non-equivalent rows", async () => {
  const ecbRows = [
    { indicator: "ecb:EUR:USD", period: "2026-11", value: 1.1063523809523812, unit: "美元/欧元" },
    { indicator: "ecb:EUR:USD", period: "2026-10", value: 1.1201590909090908, unit: "美元/欧元" },
    { indicator: "ecb:main_refinancing_rate", period: "2026-11-30", value: 2.65, unit: "%" },
  ];
  const bisRows = [
    { indicator: "bis:XM:usd_exchange_rate_avg", period: "2026-11", value: 0.903968, unit: "本币/美元" },
    { indicator: "bis:XM:usd_exchange_rate_avg", period: "2026-10", value: 0.892741, unit: "本币/美元" },
    { indicator: "bis:XM:usd_exchange_rate", period: "2026-11", value: 0.917936, unit: "本币/美元" },
  ];
  const group = {
    id: "fx_eur_usd_monthly_avg", unit: "USD/欧元", rel_tol: 0.0005,
    members: [
      { source: "ecb", indicator: "ecb:EUR:USD", period_transform: "as_is", value_transform: "reciprocal" },
      { source: "bis", indicator: "bis:XM:usd_exchange_rate_avg", period_transform: "as_is", value_transform: "none" },
    ],
  };
  const ecb = licensedMacroProvider("ecb", ecbRows);
  const bis = licensedMacroProvider("bis", bisRows);
  const router = new SourceRouter({ providers: [ecb, bis], policy: { crosscheck: { macro: ["ecb", "bis"] }, equivalents: { macro: [group] } } });
  const res = await router.crossCheck("macro", {}, { sources: ["ecb", "bis"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 8, "2 个规范键 × 4 字段");
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.only_in_source, { ecb: 0, bis: 0 }, "非等价原生行不参与比较");
  assert.deepEqual(res.equivalents_applied, ["fx_eur_usd_monthly_avg"]);
  assert.deepEqual(res.compared_field_names, ["indicator", "period", "unit", "value"]);

  // 去掉组级容差后，同一数据在默认 1e-6 容差下暴露采样差异（证明容差来自 equivalents 组）
  const strictRouter = new SourceRouter({
    providers: [ecb, bis],
    policy: { equivalents: { macro: [{ ...group, rel_tol: undefined, abs_tol: undefined }] } },
  });
  const strict = await strictRouter.crossCheck("macro", {}, { sources: ["ecb", "bis"] });
  assert.equal(strict.consistent, false);
  assert.equal(strict.discrepancies_count, 2);
  assert.equal(strict.discrepancies[0].field, "value");
  assert.equal(strict.discrepancies[0].reason, "number_mismatch");

  // BIS 平均口径偏离超过组容差 → 显式报告差异
  const bisBad = licensedMacroProvider("bis", [
    { indicator: "bis:XM:usd_exchange_rate_avg", period: "2026-11", value: 0.92, unit: "本币/美元" },
    { indicator: "bis:XM:usd_exchange_rate_avg", period: "2026-10", value: 0.892741, unit: "本币/美元" },
  ]);
  const badRouter = new SourceRouter({ providers: [ecb, bisBad], policy: { equivalents: { macro: [group] } } });
  const bad = await badRouter.crossCheck("macro", {}, { sources: ["ecb", "bis"] });
  assert.equal(bad.consistent, false);
  assert.equal(bad.discrepancies_count, 1);
  assert.equal(bad.discrepancies[0].key, "fx_eur_usd_monthly_avg|2026-11");
  assert.ok(bad.matched_keys === 1 && bad.overlap_keys === 2);
});

test("equivalent projections: monthly_average needs min observations; month_end drops the newest possibly-partial month", async () => {
  const nov = Array.from({ length: 20 }, (_, i) => ({
    indicator: "boj:usd_jpy", period: `2026-11-${String(i + 1).padStart(2, "0")}`, value: i === 0 ? 101 : 100, unit: "日元/美元",
  }));
  const decPartial = Array.from({ length: 5 }, (_, i) => ({
    indicator: "boj:usd_jpy", period: `2026-12-${String(i + 1).padStart(2, "0")}`, value: 110, unit: "日元/美元",
  }));
  const boj = licensedMacroProvider("boj", nov.concat(decPartial));
  const bis = licensedMacroProvider("bis", [
    { indicator: "bis:JP:usd_exchange_rate_avg", period: "2026-11", value: 100.05, unit: "本币/美元" },
    { indicator: "bis:JP:usd_exchange_rate_avg", period: "2026-12", value: 110, unit: "本币/美元" },
  ]);
  const group = {
    id: "fx_usd_jpy_monthly_avg", unit: "JPY/美元",
    members: [
      { source: "boj", indicator: "boj:usd_jpy", period_transform: "monthly_average", min_observations: 15 },
      { source: "bis", indicator: "bis:JP:usd_exchange_rate_avg" },
    ],
  };
  assert.deepEqual(projectEquivalentRows("boj", nov.concat(decPartial), [group]), [
    { indicator: "fx_usd_jpy_monthly_avg", period: "2026-11", value: 100.05, unit: "JPY/美元" },
  ]);
  const router = new SourceRouter({ providers: [boj, bis], policy: { equivalents: { macro: [group] } } });
  const res = await router.crossCheck("macro", {}, { sources: ["boj", "bis"] });
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 1, "BOJ 的 12 月观测不足 15 条被剔除，BIS 的 12 月只落单边");
  assert.equal(res.matched_keys, 1);
  assert.equal(res.only_in_source.bis, 1);

  const boeRows = [
    { indicator: "boe:bank_rate", period: "2026-10-29", value: 3.75 }, { indicator: "boe:bank_rate", period: "2026-10-30", value: 3.75 },
    { indicator: "boe:bank_rate", period: "2026-11-27", value: 4 }, { indicator: "boe:bank_rate", period: "2026-11-30", value: 4 },
    { indicator: "boe:bank_rate", period: "2026-12-16", value: 4 },
  ];
  const policyGroup = {
    id: "policy_gb_bank_rate_month_end", unit: "%",
    members: [{ source: "boe", indicator: "boe:bank_rate", period_transform: "month_end" }, { source: "bis", indicator: "bis:GB:policy_rate" }],
  };
  assert.deepEqual(projectEquivalentRows("boe", boeRows, [policyGroup]), [
    { indicator: "policy_gb_bank_rate_month_end", period: "2026-10", value: 3.75, unit: "%" },
    { indicator: "policy_gb_bank_rate_month_end", period: "2026-11", value: 4, unit: "%" },
  ]);
  const boe = licensedMacroProvider("boe", boeRows);
  const bisPolicy = licensedMacroProvider("bis", [
    { indicator: "bis:GB:policy_rate", period: "2026-12", value: 4 }, { indicator: "bis:GB:policy_rate", period: "2026-11", value: 4 },
    { indicator: "bis:GB:policy_rate", period: "2026-10", value: 3.75 },
  ]);
  const r2 = new SourceRouter({ providers: [boe, bisPolicy], policy: { equivalents: { macro: [policyGroup] } } });
  const res2 = await r2.crossCheck("macro", {}, { sources: ["boe", "bis"] });
  assert.equal(res2.consistent, true);
  assert.equal(res2.overlap_keys, 2);
  assert.equal(res2.only_in_source.bis, 1, "BIS 多出的 12 月只落单边");
});

test("source policy never lists an enabled provider for a capability it does not declare", () => {
  const root = path.resolve(__dirname, "..");
  const config = JSON.parse(fs.readFileSync(path.join(root, "config", "data_sources.json"), "utf8"));
  const policy = loadSourcePolicy(root);
  const enabled = new Map((config.sources || []).filter((s) => s.enabled === true).map((s) => [s.id, s]));
  const mismatches = [];
  for (const section of ["order", "crosscheck"]) {
    for (const [cap, list] of Object.entries(policy[section] || {})) {
      for (const name of list) {
        const src = enabled.get(name);
        if (src && Array.isArray(src.capabilities) && !src.capabilities.includes(cap)) {
          mismatches.push(`${section}.${cap} -> ${name}`);
        }
      }
    }
  }
  assert.deepEqual(mismatches, [], "已启用的 provider 只有在声明了该能力时才能出现在 order/crosscheck 中");
  // easyquotation 只声明 aShareSpot：不得出现在 quote 的候选里（否则每次 quote 校验都会记一条 CAPABILITY_NOT_SUPPORTED 失败源）
  assert.ok(!policy.order.quote.includes("easyquotation"));
  assert.ok(!policy.crosscheck.quote.includes("easyquotation"));
  assert.ok(policy.order.aShareSpot.includes("easyquotation"));
});

test("loadSourcePolicy parses key_fields/fields/crosscheck for indexMembership and rejects invalid key_fields", () => {
  const root = path.resolve(__dirname, "..");
  const policy = loadSourcePolicy(root);
  assert.deepEqual(policy.crosscheck.indexMembership, ["akshare", "baostock"]);
  assert.deepEqual(policy.fields.indexMembership, ["index_code", "code"]);
  assert.deepEqual(policy.key_fields.indexMembership, ["index_code", "code"]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "source-policy-keyfields-test-"));
  try {
    fs.mkdirSync(path.join(dir, "config"));
    const write = (obj) => fs.writeFileSync(path.join(dir, "config", "source_policy.json"), JSON.stringify(obj));
    write({ key_fields: { indexMembership: [] } });
    assert.throws(() => loadSourcePolicy(dir), /key_fields\.indexMembership 必须是非空字符串数组/);
    write({ key_fields: { indexMembership: "index_code" } });
    assert.throws(() => loadSourcePolicy(dir), /key_fields\.indexMembership 必须是非空字符串数组/);
    write({ key_fields: { indexMembership: ["index_code", 7] } });
    assert.throws(() => loadSourcePolicy(dir), /key_fields\.indexMembership 必须是非空字符串数组/);
    write({ key_fields: [] });
    assert.throws(() => loadSourcePolicy(dir), /key_fields 必须是对象/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("crossCheck key_fields override aligns rows across differing snapshot dates and compares only fields_filter", async () => {
  const indexA = new FakeProvider("akshare", {
    authorization: "open-licensed", authorizationRef: "licenses/akshare/LICENSE.md", capabilities: ["indexMembership"],
    fetch: async () => ({ data: { rows: [
      { trade_date: "2026-12-16", index_code: "000300", index_name: "沪深300", code: "sh600000", name: "浦发银行", name_en: "X", exchange: "上交所" },
      { trade_date: "2026-12-16", index_code: "000300", index_name: "沪深300", code: "sz000001", name: "平安银行", name_en: "Y", exchange: "深交所" },
    ] }, meta: { data_status: "open-licensed" } }),
  });
  const indexB = new FakeProvider("baostock", {
    authorization: "open-licensed", authorizationRef: "licenses/baostock/TERMS.md", capabilities: ["indexMembership"],
    fetch: async () => ({ data: { rows: [
      { trade_date: "2026-12-14", index_code: "000300", index_name: null, code: "sh600000", name: "浦发银行", name_en: null, exchange: null },
      { trade_date: "2026-12-14", index_code: "000300", index_name: null, code: "sz000001", name: "平安银行", name_en: null, exchange: null },
    ] }, meta: { data_status: "open-licensed" } }),
  });
  // 默认 keyFor（含 trade_date）下，不同快照日期无法对齐
  const noOverride = new SourceRouter({ providers: [indexA, indexB] });
  const raw = await noOverride.crossCheck("indexMembership", { index: "000300", limit: 300 }, { sources: ["akshare", "baostock"], fields: ["index_code", "code"] });
  assert.equal(raw.overlap_keys, 0);
  assert.equal(raw.warning, "NO_OVERLAPPING_KEYS");
  assert.equal(raw.consistent, null);
  // 配置 key_fields 后按 index_code|code 对齐，只比较 fields 过滤后的字段（不比较 trade_date/name/exchange 等）
  const router = new SourceRouter({
    providers: [indexA, indexB],
    policy: { key_fields: { indexMembership: ["index_code", "code"] }, fields: { indexMembership: ["index_code", "code"] } },
  });
  const res = await router.crossCheck("indexMembership", { index: "000300", limit: 300 }, { sources: ["akshare", "baostock"] });
  assert.equal(res.ok, true);
  assert.equal(res.consistent, true);
  assert.equal(res.overlap_keys, 2);
  assert.equal(res.matched_keys, 2);
  assert.equal(res.compared_fields, 4);
  assert.equal(res.discrepancies_count, 0);
  assert.deepEqual(res.key_fields, ["index_code", "code"]);
  assert.deepEqual(res.fields_filter, ["index_code", "code"]);
  assert.deepEqual(res.only_in_source, { akshare: 0, baostock: 0 });
  assert.deepEqual(res.compared_field_names, ["code", "index_code"]);
  // key_fields 只影响对齐键，不会把不在 fields_filter 中的字段拿来比较
  const mismatch = new FakeProvider("baostock", {
    authorization: "open-licensed", authorizationRef: "licenses/baostock/TERMS.md", capabilities: ["indexMembership"],
    fetch: async () => ({ data: { rows: [
      { trade_date: "2026-12-14", index_code: "000300", name: null, code: "sh600000", extra: "ignored" },
    ] }, meta: { data_status: "open-licensed" } }),
  });
  const router2 = new SourceRouter({ providers: [indexA, mismatch], policy: { key_fields: { indexMembership: ["index_code", "code"] }, fields: { indexMembership: ["index_code", "code"] } } });
  const res2 = await router2.crossCheck("indexMembership", { index: "000300", limit: 300 }, { sources: ["akshare", "baostock"] });
  assert.equal(res2.overlap_keys, 1, "第二源只返回 1 行 → overlap 仅 sh600000");
  assert.equal(res2.compared_fields, 2);
  assert.equal(res2.consistent, true);
  assert.deepEqual(res2.only_in_source, { akshare: 1, baostock: 0 });
});

// ——— 空结果切换（源静默故障/降级）———

test("fetchWithFailover：主源空结果时切换到有数据的备用源", async () => {
  const empty = okProvider("empty", []);
  const good = okProvider("good", [{ code: "sh600519", date: "2026-12-21", close: 1 }]);
  const router = new SourceRouter({
    providers: [empty, good], policy: { order: { quote: ["empty", "good"] } },
  });
  const res = await router.fetchWithFailover("quote", {});
  assert.equal(res.ok, true);
  assert.equal(res.source, "good", "主源空结果 → 采用有数据的备用源");
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.meta.empty_fallback_used, true, "应标注发生过空结果切换");
  assert.deepEqual(res.meta.empty_sources, ["empty"]);
  assert.equal(res.meta.attempts.length, 2);
  assert.equal(res.meta.attempts[0].empty_result, true);
});

test("fetchWithFailover：全部源空结果时返回第一个空结果（不报错、不降权）", async () => {
  const a = okProvider("a", []);
  const b = okProvider("b", []);
  const router = new SourceRouter({
    providers: [a, b], policy: { order: { quote: ["a", "b"] } },
  });
  const res = await router.fetchWithFailover("quote", {});
  assert.equal(res.ok, true);
  assert.equal(res.source, "a", "全空时保持第一个源的空结果（原语义）");
  assert.equal(res.data.rows.length, 0);
  assert.equal(res.meta.empty_result, true);
  assert.equal(res.meta.attempts.length, 2);
  assert.equal(router.healthOf("a").failures, 0, "空结果不算故障，不降权");
  assert.equal(router.healthOf("b").failures, 0);
});

test("fetchWithFailover：空结果切换后成功源恢复主源健康度排序", async () => {
  const failing = failingProvider("failing", "HTTP_429");
  const empty = okProvider("empty", []);
  const good = okProvider("good", [{ code: "x" }]);
  const router = new SourceRouter({
    providers: [failing, empty, good], policy: { order: { quote: ["failing", "empty", "good"] } },
  });
  // 连续失败让 failing 降权
  await router.fetchWithFailover("quote", {});
  await router.fetchWithFailover("quote", {});
  assert.equal(router.healthOf("failing").demoted, true);
  // 空结果源不降权，仍排在 good 前
  const res = await router.fetchWithFailover("quote", {});
  assert.equal(res.source, "good");
  assert.equal(router.healthOf("empty").demoted, false, "空结果不降权");
});

test("fetchWithFailover：emptyFallback=false 关闭空结果切换，恢复原语义", async () => {
  const empty = okProvider("empty", []);
  const good = okProvider("good", [{ code: "x" }]);
  const router = new SourceRouter({
    providers: [empty, good], policy: { order: { quote: ["empty", "good"] } },
    emptyFallback: false,
  });
  const res = await router.fetchWithFailover("quote", {});
  assert.equal(res.source, "empty", "关闭后第一个空结果立即返回");
  assert.equal(res.meta.empty_result, undefined);
  assert.equal(good.calls.length, 0, "关闭后不请求备用源");
});
