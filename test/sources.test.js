"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const {
  inspectSources, SourceRegistryError,
} = require("../src/source_registry.js");
const { loadConfiguredProviders } = require("../src/provider_loader.js");
const { Aggregator } = require("../index.js");

test("source registry lists registered external sources with their compliance status", () => {
  const result = inspectSources();
  assert.equal(result.ok, true);
  assert.equal(result.summary.total, 44);
  assert.equal(result.summary.enabled, 36);
  assert.equal(result.summary.pending_authorization, 0);
  assert.equal(result.summary.blocked, 0);
  assert.equal(result.summary.excluded, 8);
  assert.equal(result.summary.requested_external, 43);
  const ids = result.sources.map((s) => s.id);
  for (const id of [
    "eastmoney", "sina_finance", "tencent_finance", "baostock", "statcan", "akshare_announcement_cninfo", "akshare_topshareholders_sina", "akshare_lhb_sina", "tushare",
    "akshare", "worldbank", "bis", "ecb", "eurostat", "oecd", "boe", "treasury", "boc", "rba", "snb", "boj", "fed", "norges", "nbs", "pbc", "sse", "szse",
    "eastmoney_minute", "sina_us", "eastmoney_fundflow", "tencent_fundflow",
  ]) {
    assert.ok(ids.includes(id), `${id} should be registered`);
  }
  const synthetic = result.sources.find((s) => s.id === "synthetic");
  assert.equal(synthetic.status, "enabled");
  assert.equal(synthetic.kind, "synthetic");
  for (const source of result.sources.filter((s) => s.kind === "external" && s.id !== "tushare" && s.id !== "baostock" && s.id !== "easyquotation" && s.id !== "akshare" && s.id !== "akshare_sina" && s.id !== "akshare_em" && s.id !== "akshare_csindex" && s.id !== "akshare_news_ths" && s.id !== "akshare_dividend_cninfo" && s.id !== "akshare_shareholder_cninfo" && s.id !== "akshare_sector_sina" && s.id !== "worldbank" && s.id !== "bis" && s.id !== "ecb" && s.id !== "eurostat" && s.id !== "oecd" && s.id !== "boe" && s.id !== "treasury" && s.id !== "boc" && s.id !== "rba" && s.id !== "snb" && s.id !== "boj" && s.id !== "fed" && s.id !== "norges" && s.id !== "statcan" && s.id !== "imf" && s.id !== "bundesbank" && s.id !== "bcb" && s.id !== "akshare_announcement_cninfo" && s.id !== "akshare_topshareholders_sina" && s.id !== "akshare_lhb_sina" && s.id !== "sina_fx" && s.id !== "eastmoney_minute" && s.id !== "sina_us" && s.id !== "eastmoney_fundflow" && s.id !== "tencent_fundflow")) {
    assert.notEqual(source.status, "enabled");
    assert.equal(source.authorization, null);
    assert.equal(source.authorization_ref, null);
    assert.equal(source.license_file_exists, false);
    assert.ok(source.blockers.length > 0, `${source.id} should expose blockers`);
    assert.ok(source.capabilities.length > 0, `${source.id} should list planned capabilities`);
    assert.ok(Object.keys(source.planned_extra_fields).length > 0, `${source.id} should list planned fields`);
    assert.ok(source.notes.length > 0, `${source.id} should include compliance notes`);
  }
  const tushare = result.sources.find((s) => s.id === "tushare");
  assert.equal(tushare.status, "excluded");
  assert.equal(tushare.authorization, "open-licensed");
  assert.equal(tushare.authorization_ref, "licenses/tushare/LICENSE.md");
  assert.equal(tushare.license_file_exists, true);
  assert.equal(tushare.provider_module, "src/tushare_provider.js");
  assert.equal(tushare.provider_class, "TushareProvider");
  assert.equal(tushare.excluded, true);
  assert.equal(tushare.priority, null);
  assert.equal(tushare.credential_env, null);
  assert.equal(tushare.license_confirmed_at, "2026-12-16");
  assert.deepEqual(tushare.capabilities, ["quote", "finance", "fundFlow", "lhb"]);
  assert.ok(tushare.blockers.some((b) => /排除/.test(b)));
  const akshare = result.sources.find((s) => s.id === "akshare");
  assert.equal(akshare.status, "enabled");
  assert.equal(akshare.authorization, "open-licensed");
  assert.equal(akshare.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshare.license_file_exists, true);
  assert.equal(akshare.provider_module, "src/akshare_provider.js");
  assert.equal(akshare.provider_class, "AKShareProvider");
  assert.equal(akshare.priority, "user-selected-2026-12-16");
  assert.equal(akshare.license_confirmed_at, "2026-12-16");
  assert.deepEqual(akshare.capabilities, ["quote", "kline", "finance", "fundFlow", "lhb", "lhbList", "macro", "news", "sector", "sectorFundFlow", "bigOrder", "bigOrderFlow", "bigOrderRank", "bigOrderHistory", "hot", "tradeCalendar", "technical", "shareholderCount", "topShareholders", "dividend", "suspension", "indexConstituent", "buyback", "blockTrade", "limitUp", "brokenBoard", "restrictedRelease", "ipoReview", "lhbAgency", "lhbActiveSeats", "lhbSeats", "lhbSeatRank", "researchReport", "chinaBondYield", "chinaUsYield", "lhbStockStats", "lhbTraderStats", "announcement", "limitDown", "strongPool", "previousLimitUp", "companyProfile", "businessComposition", "etfSpot", "convertibleBond", "convertibleBondTerms", "shareCapital", "valuation", "controllerHoldings", "aShareSpot", "conceptSummary", "boardIndex", "earningsForecast", "disclosureSchedule", "earningsExpress", "earningsReport", "equityPledge", "equityPledgeDetail", "managementHoldings", "managementHoldingsBse", "managementHoldingsThs", "institutionalResearch", "institutionalResearchDetail", "institutionalResearchObjects", "marginTrading", "marginSummary", "northboundFlow", "southboundFlow", "northboundHoldings", "northboundHoldingsDetail", "etfShares", "indexWeights", "newIpo", "southboundStockStats", "marketActivity", "highLowStats", "marketValuation", "marketPb", "indexPe", "indexPb", "marketDividendYield", "institutionRatings", "institutionRatingSummary", "profitForecast", "profitForecastNet", "esgRating", "fundHoldings", "fundHoldingsDetail", "buffettIndex", "equityBondSpread", "indexMembership", "indexList", "etfKlineHistory", "minute", "sectorList", "flash", "search", "stockList", "industryPe", "financeSheet", "financeRatios", "etfPcf", "financeIndicator", "etfThsSpot", "etfSize", "etfProfile", "etfHoldingsSummary", "financeKeyIndicator", "usKline", "futuresKline", "futuresSpot", "youziSeats", "dabanDaily", "dabanLadder", "lhbDetail", "bigOrderFlowFull"]);
  assert.deepEqual(akshare.blockers, []);
  const akshareSina = result.sources.find((s) => s.id === "akshare_sina");
  assert.equal(akshareSina.status, "enabled");
  assert.equal(akshareSina.authorization, "open-licensed");
  assert.equal(akshareSina.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareSina.license_file_exists, true);
  assert.equal(akshareSina.provider_module, "src/akshare_provider.js");
  assert.equal(akshareSina.provider_class, "AKShareSinaProvider");
  assert.deepEqual(akshareSina.capabilities, ["quote", "kline", "technical"]);
  assert.deepEqual(akshareSina.blockers, []);
  const akshareEm = result.sources.find((s) => s.id === "akshare_em");
  assert.equal(akshareEm.status, "enabled");
  assert.equal(akshareEm.authorization, "open-licensed");
  assert.equal(akshareEm.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareEm.license_file_exists, true);
  assert.equal(akshareEm.provider_module, "src/akshare_provider.js");
  assert.equal(akshareEm.provider_class, "AKShareEmProvider");
  assert.deepEqual(akshareEm.capabilities, ["finance"]);
  assert.deepEqual(akshareEm.blockers, []);
  const akshareCsindex = result.sources.find((s) => s.id === "akshare_csindex");
  assert.equal(akshareCsindex.status, "enabled");
  assert.equal(akshareCsindex.authorization, "open-licensed");
  assert.equal(akshareCsindex.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareCsindex.license_file_exists, true);
  assert.equal(akshareCsindex.provider_module, "src/akshare_provider.js");
  assert.equal(akshareCsindex.provider_class, "AKShareCsindexProvider");
  assert.deepEqual(akshareCsindex.capabilities, ["indexConstituent"]);
  assert.deepEqual(akshareCsindex.blockers, []);
  const akshareNewsThs = result.sources.find((s) => s.id === "akshare_news_ths");
  assert.equal(akshareNewsThs.status, "enabled");
  assert.equal(akshareNewsThs.authorization, "open-licensed");
  assert.equal(akshareNewsThs.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareNewsThs.license_file_exists, true);
  assert.equal(akshareNewsThs.provider_module, "src/akshare_provider.js");
  assert.equal(akshareNewsThs.provider_class, "AKShareNewsProvider");
  assert.deepEqual(akshareNewsThs.capabilities, ["news"]);
  assert.deepEqual(akshareNewsThs.blockers, []);
  const akshareDividendCninfo = result.sources.find((s) => s.id === "akshare_dividend_cninfo");
  assert.equal(akshareDividendCninfo.status, "enabled");
  assert.equal(akshareDividendCninfo.authorization, "open-licensed");
  assert.equal(akshareDividendCninfo.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareDividendCninfo.license_file_exists, true);
  assert.equal(akshareDividendCninfo.provider_module, "src/akshare_provider.js");
  assert.equal(akshareDividendCninfo.provider_class, "AKShareDividendCninfoProvider");
  assert.deepEqual(akshareDividendCninfo.capabilities, ["dividend"]);
  assert.deepEqual(akshareDividendCninfo.blockers, []);
  const akshareShareholderCninfo = result.sources.find((s) => s.id === "akshare_shareholder_cninfo");
  assert.equal(akshareShareholderCninfo.status, "enabled");
  assert.equal(akshareShareholderCninfo.authorization, "open-licensed");
  assert.equal(akshareShareholderCninfo.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareShareholderCninfo.license_file_exists, true);
  assert.equal(akshareShareholderCninfo.provider_module, "src/akshare_provider.js");
  assert.equal(akshareShareholderCninfo.provider_class, "AKShareShareholderCninfoProvider");
  assert.deepEqual(akshareShareholderCninfo.capabilities, ["shareholderCount"]);
  assert.deepEqual(akshareShareholderCninfo.blockers, []);
  const akshareSectorSina = result.sources.find((s) => s.id === "akshare_sector_sina");
  assert.equal(akshareSectorSina.status, "enabled");
  assert.equal(akshareSectorSina.authorization, "open-licensed");
  assert.equal(akshareSectorSina.authorization_ref, "licenses/akshare/LICENSE.md");
  assert.equal(akshareSectorSina.license_file_exists, true);
  assert.equal(akshareSectorSina.provider_module, "src/akshare_provider.js");
  assert.equal(akshareSectorSina.provider_class, "AKShareSectorSinaProvider");
  assert.deepEqual(akshareSectorSina.capabilities, ["sector"]);
  assert.deepEqual(akshareSectorSina.blockers, []);
  const baostock = result.sources.find((s) => s.id === "baostock");
  assert.equal(baostock.status, "enabled");
  assert.equal(baostock.authorization, "open-licensed");
  assert.equal(baostock.authorization_ref, "licenses/baostock/TERMS.md");
  assert.equal(baostock.license_file_exists, true);
  assert.equal(baostock.provider_module, "src/baostock_provider.js");
  assert.equal(baostock.provider_class, "BaostockProvider");
  assert.deepEqual(baostock.capabilities, ["quote", "kline", "tradeCalendar", "indexConstituent", "indexMembership", "companyProfile", "valuation", "finance", "suspension", "earningsForecast", "earningsExpress", "minute", "technical"]);
  assert.deepEqual(baostock.blockers, []);
  const easyquotation = result.sources.find((s) => s.id === "easyquotation");
  assert.equal(easyquotation.status, "enabled");
  assert.equal(easyquotation.authorization, "open-licensed");
  assert.equal(easyquotation.authorization_ref, "licenses/easyquotation/LICENSE.md");
  assert.equal(easyquotation.license_file_exists, true);
  assert.equal(easyquotation.provider_module, "src/easyquotation_provider.js");
  assert.equal(easyquotation.provider_class, "EasyQuotationProvider");
  assert.deepEqual(easyquotation.capabilities, ["aShareSpot"]);
  assert.deepEqual(easyquotation.blockers, []);
  const eastmoneyMinute = result.sources.find((s) => s.id === "eastmoney_minute");
  assert.equal(eastmoneyMinute.status, "enabled");
  assert.equal(eastmoneyMinute.authorization, "open-licensed");
  assert.equal(eastmoneyMinute.authorization_ref, "licenses/eastmoney-minute/USER-AUTHORIZATION.md");
  assert.equal(eastmoneyMinute.license_file_exists, true);
  assert.equal(eastmoneyMinute.provider_module, "src/eastmoney_minute_provider.js");
  assert.equal(eastmoneyMinute.provider_class, "EastmoneyMinuteProvider");
  assert.deepEqual(eastmoneyMinute.capabilities, ["fundFlowMinute"]);
  assert.deepEqual(eastmoneyMinute.blockers, []);
  const sinaUs = result.sources.find((s) => s.id === "sina_us");
  assert.equal(sinaUs.status, "enabled");
  assert.equal(sinaUs.authorization, "open-licensed");
  assert.equal(sinaUs.authorization_ref, "licenses/sina_us/USER-AUTHORIZATION.md");
  assert.equal(sinaUs.license_file_exists, true);
  assert.equal(sinaUs.provider_module, "src/sina_us_provider.js");
  assert.equal(sinaUs.provider_class, "SinaUsProvider");
  assert.deepEqual(sinaUs.capabilities, ["usSpot"]);
  assert.deepEqual(sinaUs.blockers, []);
  const eastmoneyFundflow = result.sources.find((s) => s.id === "eastmoney_fundflow");
  assert.equal(eastmoneyFundflow.status, "enabled");
  assert.equal(eastmoneyFundflow.authorization, "open-licensed");
  assert.equal(eastmoneyFundflow.authorization_ref, "licenses/eastmoney-fundflow/USER-AUTHORIZATION.md");
  assert.equal(eastmoneyFundflow.license_file_exists, true);
  assert.equal(eastmoneyFundflow.provider_module, "src/eastmoney_fundflow_provider.js");
  assert.equal(eastmoneyFundflow.provider_class, "EastmoneyFundFlowProvider");
  assert.deepEqual(eastmoneyFundflow.capabilities, ["fundFlowBatch"]);
  assert.deepEqual(eastmoneyFundflow.blockers, []);
  const tencentFundflow = result.sources.find((s) => s.id === "tencent_fundflow");
  assert.equal(tencentFundflow.status, "enabled");
  assert.equal(tencentFundflow.authorization, "open-licensed");
  assert.equal(tencentFundflow.authorization_ref, "licenses/tencent-fundflow/USER-AUTHORIZATION.md");
  assert.equal(tencentFundflow.license_file_exists, true);
  assert.equal(tencentFundflow.provider_module, "src/tencent_fundflow_provider.js");
  assert.equal(tencentFundflow.provider_class, "TencentFundFlowProvider");
  assert.deepEqual(tencentFundflow.capabilities, ["fundFlowBatch"]);
  assert.deepEqual(tencentFundflow.blockers, []);
});

test("source registry validates license files and provider readiness; synthetic cannot be mislabeled", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-source-registry-test-"));
  const configDir = path.join(root, "config");
  const licenseDir = path.join(root, "licenses", "demo");
  const srcDir = path.join(root, "src");
  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(licenseDir, { recursive: true });
  fs.mkdirSync(srcDir, { recursive: true });
  const configPath = path.join(configDir, "data_sources.json");
  const base = {
    version: 1,
    updated_at: "2026-12-16",
    policy: "test",
    sources: [{
      id: "demo", name: "Demo", kind: "external", enabled: true,
      authorization: "open-licensed", authorization_ref: "licenses/demo/LICENSE.md",
      provider_module: "src/demo_provider.js", provider_class: "DemoProvider",
      capabilities: ["quote"], planned_extra_fields: { quote: ["pe_ttm"] },
    }],
  };
  try {
    fs.writeFileSync(configPath, JSON.stringify(base, null, 2), "utf8");
    let result = inspectSources({ root });
    assert.equal(result.sources[0].status, "blocked");
    assert.equal(result.sources[0].license_file_exists, false);
    assert.ok(result.sources[0].blockers.some((b) => /许可文件不存在/.test(b)));

    fs.writeFileSync(path.join(licenseDir, "LICENSE.md"), "许可条款：仅限本项目学术研究使用。\n", "utf8");
    result = inspectSources({ root });
    assert.equal(result.sources[0].status, "blocked");
    assert.equal(result.sources[0].license_file_exists, true);
    assert.ok(result.sources[0].blockers.some((b) => /provider 模块不存在/.test(b)));

    fs.writeFileSync(path.join(srcDir, "demo_provider.js"), "module.exports = {};\n", "utf8");
    result = inspectSources({ root });
    assert.equal(result.sources[0].license_file_exists, true);
    assert.equal(result.sources[0].status, "enabled");
    assert.ok(!result.sources[0].blockers.some((b) => /尚未接入/.test(b)));
    const loadedBad = loadConfiguredProviders({ root });
    assert.equal(loadedBad.ok, false);
    assert.equal(loadedBad.issues[0].code, "PROVIDER_LOAD_FAILED");

    const badAuth = JSON.parse(JSON.stringify(base));
    badAuth.sources[0].authorization = "authorized";
    fs.writeFileSync(configPath, JSON.stringify(badAuth, null, 2), "utf8");
    result = inspectSources({ root });
    assert.equal(result.sources[0].status, "blocked");
    assert.ok(result.sources[0].blockers.some((b) => /authorization=open-licensed/.test(b)));

    const traversal = JSON.parse(JSON.stringify(base));
    traversal.sources[0].authorization_ref = "../LICENSE.md";
    fs.writeFileSync(configPath, JSON.stringify(traversal, null, 2), "utf8");
    result = inspectSources({ root });
    assert.equal(result.sources[0].status, "blocked");
    assert.equal(result.sources[0].license_file_exists, false);
    assert.ok(result.sources[0].blockers.some((b) => /项目内相对路径/.test(b)));

    fs.writeFileSync(configPath, JSON.stringify({
      version: 1, sources: [
        { id: "dup", name: "A", kind: "external", enabled: false },
        { id: "dup", name: "B", kind: "external", enabled: false },
      ],
    }, null, 2), "utf8");
    assert.throws(() => inspectSources({ root }), SourceRegistryError);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("7 application-required sources are excluded with enabled=false/authorization=null and retain reviewed TERMS files (non-license)", () => {
  const root = path.resolve(__dirname, "..");
  const registry = inspectSources({ root });
  const pendingIds = ["eastmoney", "sina_finance", "tencent_finance", "nbs", "pbc", "sse", "szse"];
  const pending = registry.sources.filter((s) => pendingIds.includes(s.id));
  assert.equal(pending.length, 7);
  for (const s of pending) {
    assert.equal(s.status, "excluded", `${s.id} 应已被用户排除`);
    assert.equal(s.excluded, true, `${s.id}.excluded 应为 true`);
    assert.equal(s.configured_enabled, false, `${s.id} 不得启用`);
    assert.equal(s.authorization, null, `${s.id} 仍未取得授权`);
    assert.match(s.exclusion_reason, /2026-12-21/, `${s.id} 记录用户排除决定日期`);
    assert.match(s.exclusion_reason, /需要申请|另行授权/, `${s.id} 说明排除原因`);
  }
  const config = JSON.parse(fs.readFileSync(path.join(root, "config", "data_sources.json"), "utf8"));
  for (const id of pendingIds) {
    const entry = config.sources.find((x) => x.id === id);
    assert.equal(entry.enabled, false, `${id}.enabled 必须保持 false`);
    assert.equal(entry.excluded, true, `${id}.excluded 必须为 true（用户 2026-12-21 决定排除）`);
    assert.match(entry.exclusion_reason, /2026-12-21/, `${id} 记录用户排除决定日期`);
    assert.equal(entry.authorization, null, `${id}.authorization 必须保持 null（未取得授权）`);
    assert.ok(Array.isArray(entry.blockers) && entry.blockers.length >= 2, `${id} 需保留未授权阻塞项`);
    assert.ok(entry.blockers.join(" ").includes("2026-12-17"), `${id}.blockers 记录 2026-12-17 条款复核`);
    assert.ok(typeof entry.terms_url === "string" && entry.terms_url.startsWith("https://"), `${id}.terms_url 已记录官方条款地址`);
    const termsPath = path.join(root, "licenses", id, "TERMS.md");
    assert.ok(fs.existsSync(termsPath), `${id} 应有条款摘录与评估 licenses/${id}/TERMS.md`);
    const terms = fs.readFileSync(termsPath, "utf8");
    assert.ok(terms.includes("本文件不是许可文件"), `${id} TERMS.md 明确非许可文件`);
    assert.ok(terms.includes("authorization=null") && terms.includes("enabled=false"), `${id} TERMS.md 记录保持未授权/未启用`);
    assert.ok(terms.includes("条款原文摘录"), `${id} TERMS.md 含条款原文摘录`);
  }
  // nbs 接入就绪评估（设计稿）：待用户确认、未实现 Provider、未调用数据接口
  const nbsPlan = path.join(root, "docs", "data-sources-nbs.md");
  assert.ok(fs.existsSync(nbsPlan), "nbs 就绪评估 docs/data-sources-nbs.md 存在");
  const plan = fs.readFileSync(nbsPlan, "utf8");
  assert.ok(plan.includes("待用户确认") && plan.includes("尚未实现 Provider") && plan.includes("尚未调用任何 NBS 数据接口"));
  const nbsTerms = fs.readFileSync(path.join(root, "licenses", "nbs", "TERMS.md"), "utf8");
  assert.ok(nbsTerms.includes("用户可以在本网站下载和使用国家统计局发布的统计数据"), "nbs 条款摘录包含三.1 正面条款原文");
  assert.ok(nbsTerms.includes("www.stats.gov.cn"), "nbs 条款摘录包含署名网址要求");
});

test("ops sources command exposes source registry as JSON", () => {
  const cli = path.join(__dirname, "..", "tools", "academic_data_ops.js");
  const r = spawnSync(process.execPath, [cli, "sources", "--json"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const parsed = JSON.parse(r.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.requested_external, 43);
  assert.equal(parsed.summary.enabled, 36);
  assert.equal(parsed.summary.pending_authorization, 0);
  assert.equal(parsed.summary.excluded, 8);
  assert.equal(parsed.sources.find((s) => s.id === "tushare").status, "excluded");
  assert.ok(parsed.policy.includes("open-licensed"));
});

test("provider loader loads a licensed provider and preserves extra fields through aggregation", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "academic-provider-loader-test-"));
  const configDir = path.join(root, "config");
  const licenseDir = path.join(root, "licenses", "demo");
  const srcDir = path.join(root, "src");
  fs.mkdirSync(configDir, { recursive: true });
  fs.mkdirSync(licenseDir, { recursive: true });
  fs.mkdirSync(srcDir, { recursive: true });
  const repoProvider = path.join(__dirname, "..", "src", "provider.js");
  const providerCode = `"use strict";
const { DataProvider } = require(${JSON.stringify(repoProvider)});
class DemoProvider extends DataProvider {
  constructor() {
    super({ name: "demo", authorization: "open-licensed", authorizationRef: "licenses/demo/LICENSE.md" });
  }
  capabilities() { return ["quote"]; }
  async fetch() {
    return {
      source: this.name,
      data: {
        code: "sh600519",
        count: 1,
        fields: ["date", "open", "high", "low", "close", "volume", "amount", "pe_ttm", "provider_extra"],
        units: { price: "元" },
        rows: [{
          code: "sh600519", date: "2026-12-16", open: 1, high: 2, low: 0.5, close: 1.5,
          volume: 100, amount: 150, pe_ttm: 10.5, provider_extra: "kept"
        }]
      },
      meta: { data_status: "licensed", disclaimer: "test fixture only" }
    };
  }
}
module.exports = { DemoProvider };
`;
  try {
    fs.writeFileSync(path.join(configDir, "data_sources.json"), JSON.stringify({
      version: 1,
      updated_at: "2026-12-16",
      policy: "test",
      sources: [{
        id: "demo", name: "Demo", kind: "external", enabled: true,
        authorization: "open-licensed", authorization_ref: "licenses/demo/LICENSE.md",
        provider_module: "src/demo_provider.js", provider_class: "DemoProvider",
        capabilities: ["quote"], planned_extra_fields: { quote: ["pe_ttm"] },
      }],
    }, null, 2), "utf8");
    fs.writeFileSync(path.join(licenseDir, "LICENSE.md"), "许可条款：仅限本项目学术研究使用。\n", "utf8");
    fs.writeFileSync(path.join(srcDir, "demo_provider.js"), providerCode, "utf8");
    const loaded = loadConfiguredProviders({ root });
    assert.equal(loaded.ok, true, JSON.stringify(loaded.issues));
    assert.equal(loaded.providers.length, 1);
    assert.equal(loaded.providers[0].name, "demo");
    assert.equal(loaded.providers[0].authorization, "open-licensed");

    const archiveDir = path.join(root, "archive");
    const agg = new Aggregator({ providers: loaded.providers, archiveDir });
    const res = await agg.aggregate("quote", { code: "sh600519", limit: 1 });
    assert.equal(res.ok, true);
    assert.equal(res.record_count, 1);
    assert.equal(res.records[0].key, "sh600519|2026-12-16");
    assert.equal(res.records[0].authorization, "open-licensed");
    assert.equal(res.records[0].authorization_ref, "licenses/demo/LICENSE.md");
    assert.equal(res.records[0].value.pe_ttm, 10.5);
    assert.equal(res.records[0].value.provider_extra, "kept");
    const archiveFiles = fs.readdirSync(path.join(archiveDir, "quote"));
    assert.equal(archiveFiles.length, 1);
    assert.match(archiveFiles[0], /^\d{4}-\d{2}-\d{2}\.jsonl$/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
