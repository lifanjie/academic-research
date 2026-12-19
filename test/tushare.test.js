"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TushareProvider, normalizeCode } = require("../src/tushare_provider.js");
const { validateProvider } = require("../src/provider_loader.js");
const { inspectSources } = require("../src/source_registry.js");

function jsonResponse(payload) {
  return { ok: true, status: 200, async json() { return payload; } };
}

function dailyPayload() {
  return {
    code: 0,
    msg: null,
    data: {
      fields: ["ts_code", "trade_date", "open", "high", "low", "close", "pre_close", "change", "pct_chg", "vol", "amount"],
      items: [
        ["600519.SH", "20261215", 150, 152, 149, 151, 149, 2, 1.34, 1000, 50000],
        ["600519.SH", "20261214", 148, 150, 147, 149, 147, 2, 1.36, 900, 45000],
      ],
    },
  };
}

function basicPayload() {
  return {
    code: 0,
    msg: null,
    data: {
      fields: ["ts_code", "trade_date", "turnover_rate", "volume_ratio", "pe_ttm", "pb", "total_mv", "circ_mv"],
      items: [
        ["600519.SH", "20261215", 0.5, 1.1, 20.5, 8.2, 2000000, 2000000],
        ["600519.SH", "20261214", 0.4, 1.0, 20.3, 8.1, 1990000, 1990000],
      ],
    },
  };
}

test("tushare provider maps daily + daily_basic fields, units and extra fields without exposing token", async () => {
  const calls = [];
  const token = "tushare-test-secret-token";
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    if (body.api_name === "daily") return jsonResponse(dailyPayload());
    if (body.api_name === "daily_basic") return jsonResponse(basicPayload());
    throw new Error("unexpected api");
  };
  const provider = new TushareProvider({ token, fetchImpl, now: () => Date.UTC(2026, 11, 16) });
  assert.deepEqual(provider.capabilities(), ["quote", "finance", "fundFlow", "lhb"]);
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/tushare/LICENSE.md");
  const tushareSource = inspectSources().sources.find((s) => s.id === "tushare");
  assert.doesNotThrow(() => validateProvider(provider, tushareSource));

  const result = await provider.fetch("quote", { code: "sh600519", limit: 2 });
  assert.equal(result.source, "tushare");
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.data.code, "sh600519");
  assert.equal(result.data.count, 2);
  assert.deepEqual(result.data.rows.map((r) => r.date), ["2026-12-15", "2026-12-14"]);
  const first = result.data.rows[0];
  assert.equal(first.open, 150);
  assert.equal(first.close, 151);
  assert.equal(first.volume, 1000);
  assert.equal(first.amount, 50000 * 1000);
  assert.equal(first.turnover, 0.5);
  assert.equal(first.turnover_rate, 0.5);
  assert.equal(first.volume_ratio, 1.1);
  assert.equal(first.pe_ttm, 20.5);
  assert.equal(first.pb, 8.2);
  assert.equal(first.total_mv, 2000000);
  assert.equal(first.circ_mv, 2000000);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((c) => c.url === "https://api.tushare.pro"));
  assert.ok(calls.every((c) => !c.url.includes(token)));
  assert.ok(calls.every((c) => c.body.token === token));
  const dailyCall = calls.find((c) => c.body.api_name === "daily");
  assert.equal(dailyCall.body.params.ts_code, "600519.SH");
  assert.match(dailyCall.body.params.start_date, /^\d{8}$/);
  assert.match(dailyCall.body.params.end_date, /^\d{8}$/);
});

test("tushare provider normalizes stock codes and honors limit", async () => {
  assert.deepEqual(normalizeCode("sh600519"), { project: "sh600519", ts: "600519.SH" });
  assert.deepEqual(normalizeCode("000001.SZ"), { project: "sz000001", ts: "000001.SZ" });
  assert.deepEqual(normalizeCode("920001"), { project: "bj920001", ts: "920001.BJ" });
  assert.throws(() => normalizeCode("not-a-code"), (err) => err.code === "INVALID_PARAM");
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    return jsonResponse(body.api_name === "daily" ? dailyPayload() : basicPayload());
  };
  const provider = new TushareProvider({ token: "t", fetchImpl, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("quote", { code: "600519.SH", limit: 1 });
  assert.equal(result.data.count, 1);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.ok(calls.every((c) => c.params.ts_code === "600519.SH"));
});

test("tushare provider requires env token and reports permission errors without token leakage", async () => {
  const providerWithoutToken = new TushareProvider({ token: "", fetchImpl: async () => jsonResponse(dailyPayload()) });
  await assert.rejects(
    providerWithoutToken.fetch("quote", { code: "sh600519" }),
    (err) => err.code === "TUSHARE_TOKEN_MISSING" && /TUSHARE_TOKEN/.test(err.message)
  );

  const token = "secret-token-should-not-leak";
  const provider = new TushareProvider({
    token,
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body);
      if (body.api_name === "daily_basic") {
        return jsonResponse({ code: 2002, msg: "抱歉，您没有访问该接口的权限", data: null });
      }
      return jsonResponse(dailyPayload());
    },
  });
  await assert.rejects(
    provider.fetch("quote", { code: "sh600519" }),
    (err) => err.code === "TUSHARE_PERMISSION_DENIED" && /2000/.test(err.message) && !err.message.includes(token)
  );
});

test("tushare provider rejects unsupported capabilities", async () => {
  const provider = new TushareProvider({ token: "t", fetchImpl: async () => jsonResponse(dailyPayload()) });
  await assert.rejects(
    provider.fetch("kline", { code: "sh600519" }),
    (err) => err.code === "CAPABILITY_NOT_SUPPORTED"
  );
});

test("tushare provider maps fina_indicator to finance long rows with dedupe and units", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.api_name !== "fina_indicator") throw new Error("unexpected api");
    return jsonResponse({
      code: 0,
      msg: null,
      data: {
        fields: [
          "ts_code", "ann_date", "end_date", "eps", "roe", "roe_waa",
          "netprofit_margin", "grossprofit_margin", "debt_to_assets", "current_ratio", "quick_ratio",
        ],
        items: [
          ["600519.SH", "20261028", "20260930", 1.2, 12.5, 12.3, 20.1, 91.2, 20.5, 3.1, 2.8],
          ["600519.SH", "20260828", "20260630", 1.1, 11.0, 10.8, 19.5, 90.0, 21.0, 3.0, 2.7],
          ["600519.SH", "20261020", "20260930", 9.9, 99, 99, 99, 99, 99, 99, 99],
        ],
      },
    });
  };
  const provider = new TushareProvider({ token: "t", fetchImpl });
  const result = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  assert.equal(result.meta.data_status, "open-licensed");
  assert.equal(result.data.count, 8);
  assert.ok(result.data.rows.every((r) => r.report_period === "2026-09-30"));
  const byMetric = Object.fromEntries(result.data.rows.map((r) => [r.metric, r]));
  assert.equal(byMetric.eps.value, 1.2);
  assert.equal(byMetric.eps.unit, "元");
  assert.equal(byMetric.roe.value, 12.5);
  assert.equal(byMetric.roe.unit, "%");
  assert.equal(byMetric.gross_margin.value, 91.2);
  assert.equal(byMetric.current_ratio.unit, "倍");
  assert.equal(byMetric.eps.ann_date, "20261028");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].params.ts_code, "600519.SH");
});

test("tushare provider maps moneyflow amounts to yuan and requested capabilities", async () => {
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    if (body.api_name !== "moneyflow") throw new Error("unexpected api");
    return jsonResponse({
      code: 0,
      msg: null,
      data: {
        fields: [
          "ts_code", "trade_date", "buy_sm_amount", "sell_sm_amount",
          "buy_md_amount", "sell_md_amount", "buy_lg_amount", "sell_lg_amount",
          "buy_elg_amount", "sell_elg_amount", "net_mf_amount",
        ],
        items: [
          ["600519.SH", "20261215", 100, 80, 200, 150, 300, 100, 500, 300, 1000],
          ["600519.SH", "20261214", 90, 70, 180, 130, 250, 110, 450, 280, 800],
        ],
      },
    });
  };
  const provider = new TushareProvider({ token: "t", fetchImpl, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("fundFlow", { code: "sh600519", limit: 2 });
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].main_net, 1000 * 10000);
  assert.equal(result.data.rows[0].small_net, 20 * 10000);
  assert.equal(result.data.rows[0].medium_net, 50 * 10000);
  assert.equal(result.data.rows[0].large_net, 200 * 10000);
  assert.equal(result.data.rows[0].super_large_net, 200 * 10000);
  assert.equal(result.data.rows[1].date, "2026-12-14");
});

test("tushare provider resolves trade date and maps top_list to lhb rows", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.api_name === "trade_cal") {
      return jsonResponse({
        code: 0,
        msg: null,
        data: {
          fields: ["exchange", "cal_date", "is_open", "pretrade_date"],
          items: [
            ["SSE", "20261211", "1", "20261210"],
            ["SSE", "20261212", "0", "20261211"],
            ["SSE", "20261214", "1", "20261211"],
            ["SSE", "20261215", "1", "20261214"],
          ],
        },
      });
    }
    if (body.api_name === "top_list") {
      return jsonResponse({
        code: 0,
        msg: null,
        data: {
          fields: [
            "trade_date", "ts_code", "name", "close", "pct_change", "turnover_rate",
            "amount", "l_sell", "l_buy", "l_amount", "net_amount", "net_rate",
            "amount_rate", "float_values", "reason",
          ],
          items: [
            ["20261215", "000001.SZ", "平安银行", 12.5, 3.2, 2.1, 1000000, 300000, 500000, 800000, 200000, 20, 80, 10000000, "日涨幅偏离值达到7%的前五只证券"],
            ["20261215", "600519.SH", "贵州茅台", 1500, -1.2, 0.5, 2000000, 900000, 400000, 1300000, -500000, -25, 65, 30000000, "日跌幅偏离值达到7%的前五只证券"],
          ],
        },
      });
    }
    throw new Error("unexpected api");
  };
  const provider = new TushareProvider({ token: "t", fetchImpl, now: () => Date.UTC(2026, 11, 16) });
  const result = await provider.fetch("lhb", { limit: 10 });
  assert.equal(result.data.count, 2);
  assert.equal(result.data.rows[0].date, "2026-12-15");
  assert.equal(result.data.rows[0].code, "sh600519");
  assert.equal(result.data.rows[1].code, "sz000001");
  assert.equal(result.data.rows[0].net_buy, -500000);
  assert.equal(result.data.rows[0].name, "贵州茅台");
  assert.match(result.data.rows[0].reason, /跌幅偏离值/);
  assert.equal(result.data.rows[0].pct_change, -1.2);
  assert.equal(result.data.rows[0].float_values, 30000000);
  const calCall = calls.find((c) => c.api_name === "trade_cal");
  assert.ok(calCall);
  assert.equal(calCall.params.is_open, "1");
  const listCall = calls.find((c) => c.api_name === "top_list");
  assert.equal(listCall.params.trade_date, "20261215");

  calls.length = 0;
  await provider.fetch("lhb", { date: "2026-12-14" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].api_name, "top_list");
  assert.equal(calls[0].params.trade_date, "20261214");
});
