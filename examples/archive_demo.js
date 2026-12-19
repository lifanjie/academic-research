"use strict";

/**
 * 多源聚合 + 本地归档演示（仅合成样例，不访问外部网络）。
 * 运行：node examples/archive_demo.js [archiveDir]
 */
const path = require("path");
const { SyntheticProvider, Aggregator, LocalArchive } = require("../index");

(async () => {
  class AltSyntheticProvider extends SyntheticProvider {
    constructor() { super(); this.name = "synthetic_b"; }
    async fetch(capability, params) {
      const res = await super.fetch(capability, params);
      if (capability === "quote") {
        res.data.rows = res.data.rows.map((row, i) => (i === 0 ? { ...row, close: row.close + 0.5 } : row));
      }
      return res;
    }
  }
  const outDir = path.resolve(process.argv[2] || "archive-sample");
  const agg = new Aggregator({
    providers: [new SyntheticProvider(), new AltSyntheticProvider()],
    archiveDir: outDir,
  });
  const res = await agg.aggregate("quote", { code: "sh600519", limit: 3 });
  console.log(JSON.stringify({
    ok: res.ok, capability: res.capability, record_count: res.record_count,
    sources: res.sources, conflicts: res.conflicts, archive: res.archive,
  }, null, 2));
  const archive = new LocalArchive(outDir);
  console.log("manifest:", JSON.stringify(archive.stats(), null, 2));
  console.log("NOTE: 合成样例数据，仅用于验证多源聚合/归档结构，不构成投资建议");
})();
