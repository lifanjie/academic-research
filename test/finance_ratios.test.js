"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { AKShareProvider } = require("../src/akshare_provider.js");

const rawProfit = [
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "parent_holder_net_profit", value: 64467425981.95, single: 19950545560.09 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "parent_holder_net_profit_ttm", value: 82160746371.45, single: null },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "index_deduct_holder_net_profit", value: 64324824599.18, single: 19860616953.17 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "net_profit_ttm", value: 85128663305.54, single: null },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "operating_income", value: 130970743649.04, single: 40267482684.56 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "operating_income_ttm", value: 171355138507.97, single: null },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "operating_costs", value: 13645718932.9, single: 4171956367.02 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "profit_total", value: 89017661971.63, single: 27579242794.34 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "financial_interest_expenses", value: 31912633.12, single: 10878041.96 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "financial_interest_income", value: 402102001.51, single: 135527905.37 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "parent_holder_net_profit", value: 64626746712.18, single: 19223784481.98946 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "operating_income", value: 128453707655.86, single: null },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "parent_holder_net_profit", value: 52876217064.12, single: null },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "operating_income", value: 103268354688.44, single: null },
];
const rawBalance = [
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "equity", value: 1250081601 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "parent_holder_equity_total", value: 271204740541.63 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "assets_total", value: 318304891882.72 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "total_debt", value: 37883274859.87 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "contract_debt", value: 2084485744.75 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "deposits_and_deposits", value: 17272307944.65 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "lease_debt", value: 196289702.23 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "year_non_current_debt", value: 65827981.78 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "accounts_payable", value: 3027434194.1 },
  { report_date: "2025-12-31", report_name: "2025年报", report_period: "2025-4", quarter_name: "2025四季度", metric_name: "accounts_payable", value: 4007309049.87 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "equity", value: 1250081601 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "parent_holder_equity_total", value: 257069964386.23 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "assets_total", value: 300000000000 },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "equity", value: 1250081601 },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "parent_holder_equity_total", value: 200000000000 },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "assets_total", value: 250000000000 },
];
const rawCashflow = [
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "act_cash_flow_net_ttm", value: 107384382666.37 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "cash_net_addition_ttm", value: 36488641685.98 },
  { report_date: "2026-09-30", report_name: "2026三季报", report_period: "2026-3", quarter_name: "2026三季度", metric_name: "act_cash_flow_net", value: 84058979832.29, single: 13368229713.23 },
  { report_date: "2025-09-30", report_name: "2025三季报", report_period: "2025-3", quarter_name: "2025三季度", metric_name: "act_cash_flow_net_ttm", value: null },
  { report_date: "2023-09-30", report_name: "2023三季报", report_period: "2023-3", quarter_name: "2023三季度", metric_name: "act_cash_flow_net_ttm", value: null },
];

test("financeRatios derives verified ratios from THS three statements", async () => {
  const requests = [];
  const bridge = async (req) => {
    requests.push(req.action);
    if (req.action === "profit_sheet_ths") return { ok: true, rows: rawProfit };
    if (req.action === "balance_sheet_ths") return { ok: true, rows: rawBalance };
    if (req.action === "cash_flow_sheet_ths") return { ok: true, rows: rawCashflow };
    if (req.action === "finance_key_indicator_ths") return { ok: true, rows: [{ report_date: "2026-09-30", metric_name: "business_cycle", value: 1215.4999 }] };
    return { ok: false };
  };
  const p = new AKShareProvider({ bridge });
  const res = await p.fetch("financeRatios", { code: "sh600519", limit: 1 });
  assert.deepEqual(requests.sort(), ["balance_sheet_ths", "cash_flow_sheet_ths", "finance_key_indicator_ths", "profit_sheet_ths"]);
  assert.equal(res.data.count, 1);
  assert.equal(res.data.fields.length, 27);
  const r = res.data.rows[0];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, `${a} !~ ${b}`);
  near(r.eps, 51.570574);
  near(r.eps_ttm, 65.724307);
  near(r.roe_ttm, 30.294731);
  near(r.roe_q, 7.356267);
  near(r.roe_cut, 23.718179);
  near(r.roe_cut_q, 7.323108);
  near(r.roa_ttm, 26.744378);
  near(r.main_income_ps, 104.769754);
  near(r.operating_revenue_ps_ttm, 137.075162);
  near(r.operating_cashflow_ps_ttm, 85.901898);
  near(r.cashflow_ps_ttm, 29.189008);
  near(r.ebit, 88647472603.24);
  near(r.roe_yoy_q, -1.6284);
  near(r.nppcc_grow_rate_3y, 6.83);
  near(r.or_com_grow_rate_3y, 8.2436);
  near(r.interest_bear_debt, 17534425628.66);
  near(r.debt_ratio_cut_ad_recp, 11.320835);
  near(r.oper_cash_in_to_due_debt_q, 20307.8225);
  near(r.net_oper_cycle, 1145.9037);
  assert.equal(r.code, "sh600519");
  await assert.rejects(p.fetch("financeRatios", { code: "XYZ" }), (err) => err.code === "INVALID_PARAM");
});

test("financeRatios returns NO_DATA when balance is unavailable", async () => {
  const bridge = async (req) => ({ ok: true, rows: req.action === "profit_sheet_ths" ? rawProfit : (req.action === "cash_flow_sheet_ths" ? rawCashflow : []) });
  const p = new AKShareProvider({ bridge });
  await assert.rejects(p.fetch("financeRatios", { code: "sh600519" }), (err) => err.code === "NO_DATA");
  await assert.rejects(p.fetch("notSupported", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
});
