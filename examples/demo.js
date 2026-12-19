"use strict";

/**
 * 阶段一示例：合成数据 + 本地文件缓存（不访问外部网络）。
 * 运行：node examples/demo.js
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ProviderService, SyntheticProvider } = require("../index");

(async () => {
  const cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "zhidaapi-provider-demo-"));
  const service = new ProviderService({ provider: new SyntheticProvider(), cacheDir });

  const first = await service.get("quote", { code: "sh600519", limit: 2 });
  console.log("1st call:", JSON.stringify({ ok: first.ok, cached: first.meta.cached, source: first.source, data_status: first.meta.data_status, rows: first.data.rows.length }));
  const second = await service.get("quote", { code: "sh600519", limit: 2 });
  console.log("2nd call:", JSON.stringify({ ok: second.ok, cached: second.meta.cached, source: second.source, cache_key: second.meta.cache_key.slice(0, 12) + "…" }));
  const bad = await service.get("unknown_capability", { code: "sh600519" });
  console.log("unsupported:", JSON.stringify({ ok: bad.ok, error: bad.error }));
  console.log("cache stats:", JSON.stringify(service.cache.stats()));
  console.log("NOTE:", first.meta.disclaimer);
  fs.rmSync(cacheDir, { recursive: true, force: true });
})();
