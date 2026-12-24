"use strict";

// Public commercial tiers. Values are deliberately kept in one module so the
// admin UI, API authentication and payment callback share the same contract.
const KEY_PLANS = Object.freeze({
  free: { id: "free", name: "免费版", price_cents: 0, quota_total: 2000, daily_limit: 500, rate_limit_per_minute: 10 },
  trial: { id: "trial", name: "体验版", price_cents: 990, quota_total: 10000, daily_limit: 10000, rate_limit_per_minute: 30 },
  standard: { id: "standard", name: "标准版", price_cents: 2990, quota_total: 100000, daily_limit: 100000, rate_limit_per_minute: 120 },
  professional: { id: "professional", name: "专业版", price_cents: 9900, quota_total: 500000, daily_limit: 500000, rate_limit_per_minute: 300 },
  institution: { id: "institution", name: "机构版", price_cents: 19900, quota_total: null, daily_limit: 100000, rate_limit_per_minute: 600, subscription_days: 30 },
});

function getKeyPlan(id) {
  const key = String(id || "free").trim().toLowerCase();
  const plan = KEY_PLANS[key];
  if (!plan) throw new Error(`未知套餐：${id}`);
  return { ...plan };
}
function listKeyPlans() { return Object.values(KEY_PLANS).map((p) => ({ ...p })); }
module.exports = { KEY_PLANS, getKeyPlan, listKeyPlans };
