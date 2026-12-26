# 主归档 DuckDB 单流导出优化计划（2026-12-26 目标轮 4）

## 目标

`createExportStream` 目前在 DuckDB-only 主归档上先尝试过期的 `.cache/readmodel`（立即失败），
再按 500 条一页循环调用 `queryArchiveAsync`。对 180,817 条归档的全库导出需要数百次
COUNT + 窗口去重 + 排序查询；本机基线：

- `kline latest` 导出 5,000 行（maxRows=5000）：**985 ms**；
- 全库 latest 导出 20,000 行：**10,727 ms**（total=176,882）；
- 按此估全量导出约需 90 秒以上（未实际跑全量基线，避免无效耗时）。

目标：主归档存在 `archive.duckdb` 时，直接用一条 READ_ONLY DuckDB 流式查询按 chunk
读取，逐块输出 JSONL/CSV；不加载全量结果到内存，不依赖 `.cache/readmodel`。

## 非目标

- 不改变导出的列顺序、CSV 转义、JSONL 行格式、`maxRows` / `truncated` / HTTP headers 语义。
- 不改旧 JSONL 目录的派生读模型流式路径。
- 不修改归档记录或查询语义，不发布生产。
- 不新增数据源或访问上游。

## 改动

1. `src/duckdb_archive_query.js`：
   - 抽出 `buildSelection(parsed)` 共享过滤 / latest / 排序 SQL；
   - 把只读连接改成可持有的短生命周期 lease（带并发 slot），查询结束/流结束后释放；
   - 新增 `openDuckDBArchiveStream(dataDir, parsed, {maxRows})`：单连接计算 total，再用
     `conn.stream` 按归档顺序读取（最多 maxRows 行），返回 `{total,count,truncated,rows,model,close}`。
2. `src/data_access.js`：`createExportStream` 在检测到主归档时优先调用上述单流；异常 fail-soft
   回退现有分页/读模型；复用统一的 JSONL/CSV chunk 生成器。
3. 测试：`test/duckdb_archive_query.test.js` 新增主归档 JSONL/CSV 与 `exportArchive` 逐字节一致、
   maxRows 截断、空结果、过滤/latest/order、流结束后无活跃只读连接、流提前 return 释放连接。
4. 文档：本计划、`docs/duckdb-storage.md`、必要时 `AGENTS.md`。

## 验收判据

- 主归档导出流与同步 `exportArchive` 的 JSONL/CSV 字节、count、total、truncated 一致。
- 20,000 行导出较基线 10,727 ms 至少快 5×；5,000 行导出明显优于 985 ms。
- 导出完成后 `sql_readers_active=0`；提前取消 async iterator 后同样归零；导出后追加仍可用。
- `npm test`、四个 docs check、`check --json`、`read_model.js verify` 通过。

## 验证命令

```powershell
node --test test/duckdb_archive_query.test.js
node tools/duckdb_query_benchmark.js --data-dir data --cold-runs 1 --warm-runs 5 --json
node tools/read_model.js verify --data-dir data --json
npm test
npm run api:docs:check; npm run data:docs:check
npm run docs:coverage:check; npm run docs:candidates:check
node tools/academic_data_ops.js check --json
```

## 回滚

本轮只改代码，不改归档数据。若单流路径异常，保留现有 fail-soft 逻辑自动回退分页导出；
代码可单独 `git revert`。基线证据保留于 `reports/evidence/duckdb-export-baseline-20261226.json`。

## 验收结果（2026-12-26）

- 主归档导出改走单条 `READ_ONLY` 流式查询；`test/duckdb_archive_query.test.js` 新增 2 项：
  JSONL/CSV、过滤、latest、排序、`maxRows` 截断、空结果与同步 `exportArchive` 逐字节一致；
  提前取消 async iterator 后 `sql_readers_active=0`，随后仍可写入。
- 基准（同一 180,817 条归档）：`kline latest` 5,000 行 **985 → 286 ms**（3.4×）；
  全库 latest 20,000 行 **10,727 → 522 ms**（20.5×）；全库 latest 176,882 行（100,857,589
  字节，354 chunks）单流导出 **2,139 ms**，`truncated=false`、完成后无活跃只读连接。
- 证据：`reports/evidence/duckdb-export-baseline-20261226.json`、
  `reports/evidence/duckdb-export-after-20261226.json`、
  `reports/evidence/duckdb-export-full-after-20261226.json`。
- `npm test` 新增 2 项后 **602 pass / 0 fail**；四个 docs check 与 `check --json` 通过。
  首次并行测试出现 3 个测试服务的 undici `bad port` 偶发错误，原样重跑后 602/602 通过；
  未改测试断言，后续发布前再跑一次门禁。
