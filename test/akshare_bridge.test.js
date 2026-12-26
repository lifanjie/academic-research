"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  runAkshareBridge,
  detectRateLimitSignal,
  rateLimitScope,
  resetAkshareBridgeState,
} = require("../src/akshare_bridge.js");

function fakeChild(payload, options) {
  const opts = options || {};
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.stdout.setEncoding = () => {};
  child.stderr.setEncoding = () => {};
  child.kill = () => {};
  child.stdin = {
    write() {},
    end() {
      setImmediate(() => {
        if (opts.stderr) child.stderr.emit("data", opts.stderr);
        if (!opts.noStdout) child.stdout.emit("data", JSON.stringify(payload));
        child.emit("close", opts.exitCode === undefined ? 0 : opts.exitCode);
      });
    },
  };
  return child;
}

test("akshare bridge detects rate-limit signals without matching ordinary errors", () => {
  assert.equal(detectRateLimitSignal({ code: "Push2RateLimitError", message: "push2" }), true);
  assert.equal(detectRateLimitSignal({ code: "HTTP_ERROR", message: "HTTP 429 Too Many Requests" }), true);
  assert.equal(detectRateLimitSignal({ message: "请求过于频繁，请稍后再试" }), true);
  assert.equal(detectRateLimitSignal({ code: "INVALID_PARAM", message: "index 仅支持沪深300" }), false);
  assert.equal(rateLimitScope({ message: "HTTP 429" }, "fund_holdings"), "eastmoney");
  assert.equal(rateLimitScope({ message: "HTTP 429" }, "index_pe"), "global");
  assert.equal(rateLimitScope({ code: "Push2RateLimitError" }, "index_pe"), "eastmoney");
});

test("akshare bridge enters cooldown after a rate-limit payload and fails fast", async () => {
  resetAkshareBridgeState();
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    return fakeChild({ ok: false, error: { code: "RATE_LIMITED", message: "rate limit exceeded" } });
  };
  try {
    await assert.rejects(
      runAkshareBridge({ action: "x" }, { spawnImpl, stateFile: null, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED" && /RATE_LIMITED/.test(err.message)
    );
    await assert.rejects(
      runAkshareBridge({ action: "x" }, { spawnImpl, stateFile: null, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED" && /冷却期/.test(err.message)
    );
    assert.equal(spawnCount, 1);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge scopes Eastmoney cooldown to Eastmoney actions only", async () => {
  resetAkshareBridgeState();
  let spawnCount = 0;
  const spawnImpl = (cmd, args) => {
    spawnCount += 1;
    return fakeChild({ ok: false, error: { code: "Push2RateLimitError", message: "push2 rate limit exceeded" } });
  };
  const successSpawn = () => {
    spawnCount += 1;
    return fakeChild({ ok: true, rows: [] });
  };
  try {
    await assert.rejects(
      runAkshareBridge({ action: "hot_rank" }, { spawnImpl, stateFile: null, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED"
    );
    await assert.rejects(
      runAkshareBridge({ action: "fund_holdings" }, { spawnImpl, stateFile: null, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED" && /eastmoney/.test(err.message)
    );
    const result = await runAkshareBridge({ action: "index_pe" }, {
      spawnImpl: successSpawn, stateFile: null, minIntervalMs: 0, cooldownMs: 60000,
    });
    assert.equal(result.ok, true);
    await assert.rejects(
      runAkshareBridge({ action: "hot_rank" }, { spawnImpl, stateFile: null, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED" && /eastmoney/.test(err.message)
    );
    assert.equal(spawnCount, 2);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge serializes requests and spaces launches", async () => {
  resetAkshareBridgeState();
  const launches = [];
  const spawnImpl = () => {
    launches.push(Date.now());
    return fakeChild({ ok: true, rows: [] });
  };
  try {
    const results = await Promise.all([
      runAkshareBridge({ action: "a" }, { spawnImpl, stateFile: null, minIntervalMs: 80 }),
      runAkshareBridge({ action: "b" }, { spawnImpl, stateFile: null, minIntervalMs: 80 }),
    ]);
    assert.equal(results.length, 2);
    assert.equal(launches.length, 2);
    assert.ok(launches[1] - launches[0] >= 70, `spacing too small: ${launches[1] - launches[0]}ms`);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge spaces Eastmoney launches by a longer interval", async () => {
  resetAkshareBridgeState();
  const launches = [];
  const spawnImpl = () => {
    launches.push(Date.now());
    return fakeChild({ ok: true, rows: [] });
  };
  const options = {
    spawnImpl, stateFile: null, minIntervalMs: 0, eastmoneyMinIntervalMs: 90,
  };
  try {
    await runAkshareBridge({ action: "fund_holdings" }, options);
    await runAkshareBridge({ action: "fund_holdings_detail" }, options);
    assert.equal(launches.length, 2);
    assert.ok(launches[1] - launches[0] >= 80, `eastmoney spacing too small: ${launches[1] - launches[0]}ms`);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge coalesces identical in-flight requests", async () => {
  resetAkshareBridgeState();
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    return fakeChild({ ok: true, rows: [] });
  };
  const options = { spawnImpl, stateFile: null, minIntervalMs: 0 };
  try {
    const request = { action: "index_pe", params: { index: "沪深300" } };
    const [first, second] = await Promise.all([
      runAkshareBridge(request, options),
      runAkshareBridge(request, options),
    ]);
    assert.equal(spawnCount, 1);
    assert.deepEqual(first, second);
    await runAkshareBridge({ action: "index_pe", params: { index: "上证50" } }, options);
    assert.equal(spawnCount, 2);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge skips Eastmoney actions in development mode", async () => {
  resetAkshareBridgeState();
  const previous = process.env.AKSHARE_SKIP_EASTMONEY;
  process.env.AKSHARE_SKIP_EASTMONEY = "1";
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    return fakeChild({ ok: true, rows: [] });
  };
  const options = { spawnImpl, stateFile: null, minIntervalMs: 0 };
  try {
    await assert.rejects(
      runAkshareBridge({ action: "fund_holdings" }, options),
      (err) => err.code === "AKSHARE_EASTMONEY_DISABLED"
    );
    await assert.rejects(
      runAkshareBridge({ action: "hot_rank" }, options),
      (err) => err.code === "AKSHARE_EASTMONEY_DISABLED"
    );
    const result = await runAkshareBridge({ action: "index_pe" }, options);
    assert.equal(result.ok, true);
    assert.equal(spawnCount, 1);
  } finally {
    if (previous === undefined) delete process.env.AKSHARE_SKIP_EASTMONEY;
    else process.env.AKSHARE_SKIP_EASTMONEY = previous;
    resetAkshareBridgeState();
  }
});

test("akshare bridge persists cooldown for the next process", async () => {
  resetAkshareBridgeState();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akshare-cooldown-"));
  const stateFile = path.join(dir, "state.json");
  const spawnImpl = () => fakeChild({ ok: false, error: { code: "RATE_LIMITED", message: "rate limit" } });
  try {
    await assert.rejects(
      runAkshareBridge({ action: "x" }, { spawnImpl, stateFile, minIntervalMs: 0, cooldownMs: 60000 }),
      (err) => err.code === "AKSHARE_RATE_LIMITED"
    );
    const saved = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    assert.ok(saved.scopes.global.until > Date.now());
    resetAkshareBridgeState();
    let secondSpawn = 0;
    await assert.rejects(
      runAkshareBridge({ action: "x" }, {
        spawnImpl: () => { secondSpawn += 1; return fakeChild({ ok: true, rows: [] }); },
        stateFile, minIntervalMs: 0, cooldownMs: 60000,
      }),
      (err) => err.code === "AKSHARE_RATE_LIMITED" && /冷却期/.test(err.message)
    );
    assert.equal(secondSpawn, 0);
  } finally {
    resetAkshareBridgeState();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("akshare bridge injects egress env only for configured Eastmoney actions", async () => {
  resetAkshareBridgeState();
  const seen = [];
  const spawnImpl = (cmd, args, options) => {
    seen.push(options.env);
    return fakeChild({ ok: true, rows: [] });
  };
  const egress = {
    url: "http://egress.test",
    apiKey: "egress-test-key",
    leaseRequest: { country: "CN", providers: ["qingguo"] },
    actionScope: "eastmoney",
    maxAttempts: 2,
    poolTimeoutMs: 1000,
  };
  const options = { spawnImpl, stateFile: null, minIntervalMs: 0, eastmoneyMinIntervalMs: 0, egress };
  try {
    await runAkshareBridge({ action: "fund_flow_minute", params: { code: "sh600519" } }, options);
    await runAkshareBridge({ action: "etf_nav_history", params: { symbol: "510300" } }, options);
    await runAkshareBridge({ action: "index_pe" }, options);
    assert.equal(seen.length, 3);
    assert.equal(seen[0].AKSHARE_EGRESS_ENABLED, "1");
    assert.equal(seen[0].AKSHARE_EGRESS_URL, "http://egress.test");
    assert.equal(seen[0].AKSHARE_EGRESS_API_KEY, "egress-test-key");
    assert.deepEqual(JSON.parse(seen[0].AKSHARE_EGRESS_LEASE_JSON), { country: "CN", providers: ["qingguo"] });
    // fund_open_fund_info_em 是天天基金/东财接口，纳入 eastmoney scope 后也须逐请求走池。
    assert.equal(seen[1].AKSHARE_EGRESS_ENABLED, "1");
    assert.equal(seen[1].AKSHARE_EGRESS_URL, "http://egress.test");
    assert.equal(seen[1].AKSHARE_EGRESS_API_KEY, "egress-test-key");
    // 新浪/乐咕等非东财 action 仍不得注入 Egress 环境。
    assert.equal(seen[2].AKSHARE_EGRESS_ENABLED, undefined);
    assert.equal(seen[2].AKSHARE_EGRESS_API_KEY, undefined);
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge retries Eastmoney via egress without writing global cooldown", async () => {
  resetAkshareBridgeState();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akshare-egress-"));
  const stateFile = path.join(dir, "state.json");
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    return fakeChild({ ok: false, error: { code: "Push2RateLimitError", message: "push2 rate limit exceeded" } });
  };
  const egress = { url: "http://egress.test", apiKey: "key", maxAttempts: 2, poolTimeoutMs: 1000 };
  try {
    await assert.rejects(
      runAkshareBridge(
        { action: "fund_flow_minute", params: { code: "sh600519" } },
        { spawnImpl, stateFile, minIntervalMs: 0, eastmoneyMinIntervalMs: 0, cooldownMs: 60000, egress }
      ),
      (err) => err.code === "AKSHARE_RATE_LIMITED"
        && /Egress Pool/.test(err.message)
        && !/已进入/.test(err.message)
    );
    assert.equal(spawnCount, 2);
    assert.equal(fs.existsSync(stateFile), false);
  } finally {
    resetAkshareBridgeState();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("akshare bridge returns success after an egress retry and ignores old eastmoney cooldown", async () => {
  resetAkshareBridgeState();
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    if (spawnCount === 1) {
      return fakeChild({ ok: false, error: { code: "Push2RateLimitError", message: "push2 rate limit exceeded" } });
    }
    return fakeChild({ ok: true, rows: [{ code: "sh600519" }] });
  };
  const egress = {
    url: "http://egress.test", apiKey: "key", maxAttempts: 2, poolTimeoutMs: 1000,
  };
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "akshare-egress-cooldown-"));
    const stateFile = path.join(dir, "state.json");
    fs.writeFileSync(stateFile, JSON.stringify({
      scopes: { eastmoney: { until: Date.now() + 60000, reason: "old event" } },
    }));
    const result = await runAkshareBridge(
      { action: "fund_flow_minute", params: { code: "sh600519" } },
      { spawnImpl, stateFile, minIntervalMs: 0, eastmoneyMinIntervalMs: 0, egress }
    );
    assert.equal(result.ok, true);
    assert.equal(spawnCount, 2);
    fs.rmSync(dir, { recursive: true, force: true });
  } finally {
    resetAkshareBridgeState();
  }
});

test("akshare bridge rejects invalid egress config without spawning Python", async () => {
  resetAkshareBridgeState();
  let spawnCount = 0;
  const spawnImpl = () => {
    spawnCount += 1;
    return fakeChild({ ok: true, rows: [] });
  };
  try {
    await assert.rejects(
      runAkshareBridge(
        { action: "fund_flow_minute", params: { code: "sh600519" } },
        { spawnImpl, stateFile: null, minIntervalMs: 0, egress: { url: "http://egress.test" } }
      ),
      { code: "AKSHARE_EGRESS_CONFIG" }
    );
    assert.equal(spawnCount, 0);
  } finally {
    resetAkshareBridgeState();
  }
});

test("pool backoff is scoped to the lease config and checked after queuing", async () => {
  resetAkshareBridgeState();
  const seen = [];
  const options = {
    stateFile: null, minIntervalMs: 0, eastmoneyMinIntervalMs: 0,
    egress: { url: "http://egress.test", apiKey: "test-only" },
    spawnImpl(cmd, args, { env }) {
      seen.push(env);
      return fakeChild(seen.length === 1 ? { ok: false, error: {
        code: "AKSHARE_EGRESS_UNAVAILABLE", message: "HTTP 429", retry_after_seconds: 30,
      } } : { ok: true, rows: [] });
    },
  };
  const req = { action: "fund_flow_minute" };
  try {
    const results = await Promise.allSettled([
      runAkshareBridge(req, options),
      runAkshareBridge({ action: "etf_nav_history" }, options),
      runAkshareBridge(req, { ...options, egress: { ...options.egress, leaseRequest: { country: "US" } } }),
    ]);
    assert.deepEqual(results.map(r => r.reason?.code || r.status),
      ["AKSHARE_EGRESS_UNAVAILABLE", "AKSHARE_EGRESS_UNAVAILABLE", "fulfilled"]);
    assert.equal(seen.length, 2);
    assert.equal(JSON.parse(seen[1].AKSHARE_EGRESS_LEASE_JSON).country, "US");
  } finally {
    resetAkshareBridgeState();
  }
});

test("non-egress children do not inherit pool activation or credentials", async () => {
  const saved = process.env;
  process.env = { ...saved, AKSHARE_EGRESS_ENABLED: "1", AKSHARE_EGRESS_API_KEY: "test-only",
    AKSHARE_EGRESS_ACTION_SCOPE: "eastmoney" };
  try {
    let childEnv;
    await runAkshareBridge({ action: "index_pe" }, {
      stateFile: null, minIntervalMs: 0,
      spawnImpl(cmd, args, { env }) { childEnv = env; return fakeChild({ ok: true }); },
    });
    assert.equal(Object.keys(childEnv).some(k => /^AKSHARE_EGRESS_/i.test(k)), false);
    assert.equal(process.env.AKSHARE_EGRESS_ENABLED, "1");
  } finally {
    process.env = saved;
    resetAkshareBridgeState();
  }
});
