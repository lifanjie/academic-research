"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { TencentFundFlowProvider } = require("../src/tencent_fundflow_provider.js");

test("tencent fundFlowBatch maps todayFundFlow and labels flow_source=tencent", async () => {
  const urls = [];
  const p = new TencentFundFlowProvider({ fetchJson: async (url) => {
    urls.push(url);
    const code = /code=([^&]+)/.exec(url)[1];
    if (code === "sh600519") return { data: { todayFundFlow: { stockCode: "sh600519", mainNetIn: "261704000", mainInRate: "27", superFlow: "84834814" } } };
    if (code === "sz000001") return { data: { todayFundFlow: { stockCode: "sz000001", mainNetIn: "-33281264", mainInRate: "-1.8", superFlow: "-57822768" } } };
    return { data: { todayFundFlow: { stockCode: "sh688981", mainNetIn: "0", mainInRate: "0", superFlow: null } } };
  } });
  const res = await p.fetch("fundFlowBatch", { codes: "sh600519,sz000001,sh688981,sh600519" });
  assert.equal(urls.length, 3);
  assert.ok(urls.every((u) => u.includes("proxy.finance.qq.com/cgi/cgi-bin/fundflow/hsfundtab?")));
  assert.deepEqual(res.data.rows.map((r) => r.code), ["sh600519", "sz000001", "sh688981"]);
  assert.deepEqual(res.data.rows[0], { code: "sh600519", name: null, main_net: 261704000, main_pct: 27, super_large_net: 84834814, flow_source: "tencent" });
  assert.equal(res.data.rows[1].super_large_net, -57822768);
  assert.equal(res.data.rows[2].main_net, 0);
  assert.equal(res.data.rows[2].super_large_net, null);
  assert.equal(res.source, "tencent_fundflow");
  assert.match(res.meta.disclaimer, /不可.*混比|分档不同/);
});

test("tencent fundFlowBatch caps codes at 60 and handles empty/unsupported", async () => {
  let called = 0;
  const p = new TencentFundFlowProvider({ fetchJson: async () => { called++; return { data: {} }; } });
  const tooMany = Array.from({ length: 61 }, (_, i) => "sh" + String(600000 + i)).join(",");
  await assert.rejects(p.fetch("fundFlowBatch", { codes: tooMany }), { code: "INVALID_PARAM" });
  await assert.rejects(p.fetch("fundFlowBatch", { codes: "bj920001" }), { code: "INVALID_PARAM" });
  await assert.rejects(p.fetch("fundFlowBatch", { codes: "sh600519" }), { code: "NO_DATA" });
  assert.equal(called, 1);
  await assert.rejects(p.fetch("quote", {}), { code: "CAPABILITY_NOT_SUPPORTED" });
});
