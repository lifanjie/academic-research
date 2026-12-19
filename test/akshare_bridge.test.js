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
