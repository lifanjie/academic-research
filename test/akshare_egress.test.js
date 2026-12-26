"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  resolveEgressConfig,
  isEgressAction,
  buildEgressChildEnv,
} = require("../src/akshare_egress.js");

test("akshare egress config defaults to Eastmoney and passes safe child env", () => {
  const config = resolveEgressConfig({}, {
    AKSHARE_EGRESS_ENABLED: "1",
    AKSHARE_EGRESS_URL: "https://egress.example/",
    AKSHARE_EGRESS_API_KEY: "test-key",
  });
  assert.ok(config);
  assert.equal(config.url, "https://egress.example");
  assert.equal(config.configError, null);
  assert.equal(config.maxAttempts, 2);
  assert.deepEqual(config.leaseRequest.providers, ["qingguo"]);
  assert.equal(isEgressAction(config, "fund_flow_minute", true), true);
  assert.equal(isEgressAction(config, "index_pe", false), false);
  const env = buildEgressChildEnv(config, { PATH: "x" });
  assert.equal(env.AKSHARE_EGRESS_ENABLED, "1");
  assert.equal(env.AKSHARE_EGRESS_API_KEY, "test-key");
  assert.deepEqual(JSON.parse(env.AKSHARE_EGRESS_LEASE_JSON).sources, ["commercial_list"]);
  assert.equal(env.AKSHARE_EGRESS_POOL_TIMEOUT_MS, "5000");
  assert.equal(env.PATH, "x");
  assert.equal(env.HTTP_PROXY, undefined);
});

test("akshare egress config supports explicit action lists, disabled and invalid input", () => {
  assert.equal(resolveEgressConfig({}, {}), null);
  const byList = resolveEgressConfig({}, {
    AKSHARE_EGRESS_ENABLED: "true",
    AKSHARE_EGRESS_URL: "https://egress.example",
    AKSHARE_EGRESS_API_KEY: "key",
    AKSHARE_EGRESS_ACTION_SCOPE: "fund_flow_batch, hot_rank",
    AKSHARE_EGRESS_MAX_ATTEMPTS: "4",
  });
  assert.equal(isEgressAction(byList, "fund_flow_batch", true), true);
  assert.equal(isEgressAction(byList, "fund_flow_minute", true), false);
  assert.equal(byList.maxAttempts, 4);
  assert.equal(resolveEgressConfig({}, {
    AKSHARE_EGRESS_ENABLED: "1",
    AKSHARE_EGRESS_URL: "https://egress.example",
    AKSHARE_EGRESS_API_KEY: "key",
    AKSHARE_EGRESS_LEASE_REQUEST: "not-json",
  }).configError.includes("JSON"), true);
  assert.equal(resolveEgressConfig({ egress: { enabled: false } }, {
    AKSHARE_EGRESS_ENABLED: "1",
  }), null);
});

test("akshare egress python harness passes with an offline fake pool", () => {
  const root = path.join(__dirname, "..");
  const python = process.env.AKSHARE_PYTHON || "python";
  const result = spawnSync(python, [path.join(__dirname, "akshare_egress_harness.py")], {
    cwd: root,
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
  });
  assert.equal(result.status, 0, `harness exit=${result.status}\nstdout=${result.stdout}\nstderr=${result.stderr}`);
  assert.match(result.stdout, /akshare_egress_harness ok leases=\d+ reports=\d+/);
});
