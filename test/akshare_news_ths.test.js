"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { AKShareProvider, AKShareNewsProvider } = require("../src/akshare_provider.js");
const { SourceRouter, loadSourcePolicy } = require("../src/source_router.js");
const { inspectSources } = require("../src/source_registry.js");
const { validateProvider } = require("../src/provider_loader.js");

const NOW = () => Date.UTC(2026, 11, 16);

test("akshare_news_ths metadata and news mapping (title/content/time/link -> contract fields)", async () => {
  const calls = [];
  const bridge = async (request) => {
    calls.push(request);
    return {
      ok: true,
      rows: [
        { "标题": "OpenAI高管讨论春季IPO计划", "内容": "据知情人士透露，部分 OpenAI 高管已探讨最早在 2 月底公开 IPO 申报", "发布时间": "2026-12-17 00:52:55", "链接": "https://news.10jqka.com.cn/a" },
        { "标题": "Anthropic携手Arm开发软件标准", "内容": "Anthropic PBC正与Arm Holdings Plc合作开发一项软件标准", "发布时间": "2026-12-17 00:40:54", "链接": "https://news.10jqka.com.cn/b" },
        { "标题": "", "内容": "无标题条目应跳过", "发布时间": "2026-12-17 00:30:00", "链接": "https://news.10jqka.com.cn/c" },
        { "标题": "坏时间条目", "内容": "bad time", "发布时间": "not-a-time", "链接": "https://news.10jqka.com.cn/d" },
      ],
    };
  };
  const provider = new AKShareNewsProvider({ bridge, now: NOW });
  assert.equal(provider.name, "akshare_news_ths");
  assert.equal(provider.authorization, "open-licensed");
  assert.equal(provider.authorizationRef, "licenses/akshare/LICENSE.md");
  assert.deepEqual(provider.capabilities(), ["news"]);
  const source = inspectSources().sources.find((s) => s.id === "akshare_news_ths");
  assert.equal(source.status, "enabled");
  assert.doesNotThrow(() => validateProvider(provider, source));

  const res = await provider.fetch("news", { limit: 2 });
  assert.equal(res.source, "akshare_news_ths");
  assert.equal(res.meta.data_status, "open-licensed");
  assert.equal(res.data.count, 2);
  assert.deepEqual(res.data.fields, ["time", "title", "source", "url", "summary"]);
  assert.deepEqual(res.data.rows[0], {
    time: "2026-12-17T00:52:55+08:00",
    title: "OpenAI高管讨论春季IPO计划",
    source: "ths",
    url: "https://news.10jqka.com.cn/a",
    summary: "据知情人士透露，部分 OpenAI 高管已探讨最早在 2 月底公开 IPO 申报",
  });
  assert.equal(res.data.rows[1].time, "2026-12-17T00:40:54+08:00");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, "global_news_ths");
  assert.deepEqual(calls[0].params, {});
});

test("akshare_news_ths rejects unsupported capability and maps bridge failures", async () => {
  const bridge = async () => { throw new Error("bridge should not be called"); };
  const provider = new AKShareNewsProvider({ bridge, now: NOW });
  await assert.rejects(() => provider.fetch("quote", {}), (err) => err.code === "CAPABILITY_NOT_SUPPORTED");
  const failed = new AKShareNewsProvider({ bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream" } }), now: NOW });
  await assert.rejects(() => failed.fetch("news", {}), (err) => err.code === "AKSHARE_CALL_FAILED");
  const thrown = new AKShareNewsProvider({ bridge: async () => { throw new Error("spawn failed"); }, now: NOW });
  await assert.rejects(() => thrown.fetch("news", {}), (err) => err.code === "AKSHARE_BRIDGE_ERROR" && /spawn failed/.test(err.message));
});

test("news is failover-only in policy and SourceRouter switches from akshare (Eastmoney) to akshare_news_ths", async () => {
  const policy = loadSourcePolicy(require("path").resolve(__dirname, ".."));
  assert.deepEqual(policy.order.news, ["akshare", "akshare_news_ths"]);
  assert.equal(policy.crosscheck.news, undefined, "news feeds are not key-aligned; no crosscheck policy");

  const failingEm = new AKShareProvider({
    bridge: async () => ({ ok: false, error: { code: "AKSHARE_CALL_FAILED", message: "upstream timeout" } }),
    now: NOW,
  });
  const ths = new AKShareNewsProvider({
    bridge: async () => ({ ok: true, rows: [{ "标题": "标题A", "内容": "内容A", "发布时间": "2026-12-17 00:52:55", "链接": "https://news.10jqka.com.cn/a" }] }),
    now: NOW,
  });
  const router = new SourceRouter({ providers: [failingEm, ths], policy });
  const res = await router.fetchWithFailover("news", { limit: 1 }, { sources: ["akshare", "akshare_news_ths"] });
  assert.equal(res.ok, true);
  assert.equal(res.source, "akshare_news_ths");
  assert.equal(res.meta.fallback_used, true);
  assert.equal(res.data.rows.length, 1);
  assert.equal(res.data.rows[0].title, "标题A");
  assert.equal(res.data.rows[0].source, "ths");
  assert.deepEqual(res.meta.attempts.map((a) => [a.source, a.ok, a.error_code || null]),
    [["akshare", false, "AKSHARE_CALL_FAILED"], ["akshare_news_ths", true, null]]);
});
