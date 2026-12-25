"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateStudy, splitByDate, walkForward } = require("../src/quant_validation.js");

test("validation splits time series and creates walk-forward folds", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, return: i ? 0.01 : -0.01 }));
  assert.equal(splitByDate(rows, "2026-01-06").in_sample.length, 5);
  assert.equal(walkForward(rows, { train_size: 4, test_size: 2, step: 2 }).length, 3);
});

test("validation blocks future leakage and missing explicit fees", () => {
  const out = validateStudy({ as_of: "2026-01-10", split_date: "2026-01-06", observations: [{ date: "2026-01-01", return: 0.1 }, { date: "2026-01-06", return: 0.1 }], signals: [{ date: "2026-01-11" }], fundamentals_pit: [{ announcement_date: "2026-01-11" }] });
  assert.equal(out.ok, true);
  assert.equal(out.data.status, "blocked");
  assert.ok(out.data.issues.some((x) => x.code === "FUTURE_SIGNAL"));
  assert.ok(out.data.issues.some((x) => x.code === "FEES_NOT_EXPLICIT"));
});

test("validation passes when sample size, CI and direction rules are met", () => {
  const observations = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), return: 0.01 }));
  const out = validateStudy({ observations, split_date: "2026-01-31", as_of: "2026-03-01", fees_explicit: true, min_samples: 30 });
  assert.equal(out.data.status, "pass");
  assert.equal(out.data.direction_consistent, true);
  assert.ok(out.data.out_sample.win_rate_ci_lower > 0);
});
