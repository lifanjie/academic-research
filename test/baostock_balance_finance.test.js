"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { BaostockProvider } = require("../src/baostock_provider");

const NOW = Date.UTC(2026, 11, 17, 2, 0, 0);

test("baostock finance balance ratios: current_ratio/quick_ratio mapped (倍, round6) only for periods with profit rows; missing balance rows degrade gracefully", async () => {
  const calls = [];
  const bridge = async (req) => {
    calls.push(req);
    const { year, quarter } = req.params;
    if (req.action === "profit_data" && year === 2026 && quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", gpMargin: "0.895811", npMargin: "0.509405", MBRevenue: "133283652508.95", netProfit: "66717143218.04" }] };
    }
    if (req.action === "profit_data") return { ok: true, rows: [] };
    if (req.action === "balance_data" && year === 2026 && quarter === 3) {
      // 超长小数应 round6；liabilityToAsset 不映射
      return { ok: true, rows: [{ statDate: "2026-09-30", currentRatio: "7.1866531234", quickRatio: "5.550459", liabilityToAsset: "0.119016" }] };
    }
    if (req.action === "balance_data") return { ok: true, rows: [] };
    if (req.action === "dupont_data" && year === 2026 && quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", dupontAssetTurn: "0.4284694321", dupontAssetStoEquity: "1.2060651234", dupontROE: "0.249950", dupontNitogr: "0.500565" }] };
    }
    if (req.action === "dupont_data") return { ok: true, rows: [] };
    throw new Error("unexpected action " + req.action);
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  assert.equal(res.source, "baostock");
  assert.equal(res.data.count, 8);
  const byMetric = Object.fromEntries(res.data.rows.map((r) => [r.metric, r]));
  assert.equal(byMetric.current_ratio.value, 7.186653);
  assert.equal(byMetric.current_ratio.unit, "倍");
  assert.equal(byMetric.quick_ratio.value, 5.550459);
  assert.equal(byMetric.quick_ratio.unit, "倍");
  assert.equal(byMetric.debt_to_assets, undefined, "liabilityToAsset intentionally not mapped");
  assert.equal(byMetric.asset_turnover.value, 0.428469);
  assert.equal(byMetric.asset_turnover.unit, "次");
  assert.equal(byMetric.equity_multiplier.value, 1.206065);
  assert.equal(byMetric.equity_multiplier.unit, "倍");
  assert.equal(byMetric.roe, undefined, "dupontROE intentionally not mapped");
  // only profit hit periods trigger balance_data
  assert.deepEqual(calls.map((c) => c.action).filter((a) => a === "balance_data").length, 1);
  assert.deepEqual(calls.map((c) => c.action).filter((a) => a === "dupont_data").length, 1);
  assert.deepEqual(calls.map((c) => c.action), ["profit_data", "profit_data", "balance_data", "dupont_data"]);
});

test("baostock finance: balance_data NO_DATA / empty rows leaves the 4 profit metrics intact (no error, no fabricated ratios)", async () => {
  const bridge = async (req) => {
    if (req.action === "profit_data" && req.params.year === 2026 && req.params.quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", gpMargin: "0.895811", npMargin: "0.509405", MBRevenue: "133283652508.95", netProfit: "66717143218.04" }] };
    }
    if (req.action === "balance_data") return { ok: true, rows: [] };
    if (req.action === "dupont_data") return { ok: true, rows: [] };
    return { ok: true, rows: [] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  assert.equal(res.source, "baostock");
  assert.equal(res.data.count, 4);
  assert.deepEqual(res.data.rows.map((r) => r.metric), ["gross_margin", "net_margin", "total_revenue", "net_profit_total"]);
  assert.equal(res.data.rows.some((r) => r.metric === "current_ratio" || r.metric === "quick_ratio"), false);
  assert.equal(res.data.rows.some((r) => r.metric === "asset_turnover" || r.metric === "equity_multiplier"), false);
});

test("baostock finance dupont metrics: asset_turnover (次) / equity_multiplier (倍) only when dupont rows exist; missing dupont rows still keep profit+balance metrics", async () => {
  const bridge = async (req) => {
    if (req.action === "profit_data" && req.params.year === 2026 && req.params.quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", gpMargin: "0.895811", npMargin: "0.509405", MBRevenue: "133283652508.95", netProfit: "66717143218.04" }] };
    }
    if (req.action === "balance_data" && req.params.year === 2026 && req.params.quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", currentRatio: "7.186653", quickRatio: "5.550459" }] };
    }
    if (req.action === "dupont_data" && req.params.year === 2026 && req.params.quarter === 3) {
      return { ok: true, rows: [{ statDate: "2026-09-30", dupontAssetTurn: "0.428469", dupontAssetStoEquity: "1.206065" }] };
    }
    return { ok: true, rows: [] };
  };
  const provider = new BaostockProvider({ bridge, now: NOW });
  const res = await provider.fetch("finance", { code: "sh600519", limit: 1 });
  assert.equal(res.source, "baostock");
  assert.equal(res.data.count, 8);
  const byMetric = Object.fromEntries(res.data.rows.map((r) => [r.metric, r]));
  assert.equal(byMetric.asset_turnover.value, 0.428469);
  assert.equal(byMetric.asset_turnover.unit, "次");
  assert.equal(byMetric.equity_multiplier.value, 1.206065);
  assert.equal(byMetric.equity_multiplier.unit, "倍");
  assert.equal(res.data.rows.filter((r) => r.metric === "asset_turnover").length, 1, "no duplicate metric rows");
});
