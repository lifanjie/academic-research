# DuckDB 主归档查询性能优化计划（2026-12-26）

## 目标

修正 DuckDB-only 迁移后的主归档读路径：`queryArchiveAsync` 不再先检查已过期的 JSONL 派生读模型，也不再为一次查询逐能力启动 Node worker、把整个能力读入内存。改为对 `data/archive.duckdb` 的单条只读 SQL 查询，保持 `queryArchive` 的过滤、latest 去重、排序、分页、facets 与响应结构完全一致。

基线（同一 32,664 条 / 123 能力本地归档，2026-12-26 18:36 实测）：

- `queryArchiveAsync` 全库 latest 冷查询 **34,633 ms**，热查询 **506 ms**；均为 `meta.read_model` 缺失的兼容回退路径。
- 单能力 `kline latest` 冷查询 **1,381 ms**；`ACADEMIC_READMODEL` 指标显示 8 次 `stale`。
- `DuckDBArchive.stats()` 每次约 255 ms，且 worker 以读写模式打开 `archive.duckdb`，可能改变文件 mtime。

## 非目标

- 不改归档表结构、记录信封、capability、授权门禁或公开 API 契约。
- 不写、清理或重建 `data/archive.duckdb`；不迁移日志。
- 不移除旧 JSONL 兼容路径与派生读模型代码（针对旧部署的测试须继续通过）。
- 不新增数据源、不访问上游、不做生产发布。

## 改动

1. `tools/duckdb_archive_worker.js` / `src/duckdb_archive.js`：只读动作以 `READ_ONLY` 打开，不执行 DDL；维持读写动作原行为。
2. 新增 `src/duckdb_archive_query.js`：短生命周期主 DuckDB `READ_ONLY` 连接、并发上限与参数化 SQL 查询；按归档文件 stat 指纹失效缓存；处理 capability scope、过滤、latest、排序、分页、facets、total_all、data_status。不能在请求间常驻只读实例（Windows 单文件锁会阻塞其他进程写入）。
3. `src/data_access.js`：主归档存在 `archive.duckdb` 时，`queryArchiveAsync` 优先走直接 SQL；旧 JSONL 路径继续走原派生读模型。
4. `tools/read_model.js`：主归档的 `verify` 真实对比同步基线与直接 SQL 路径的多组查询（不只 1 条）。
5. 新增 `tools/duckdb_query_benchmark.js`：可重复输出冷/热 p50/p95、行数和正确性摘要的 JSON。
6. 测试与文档：新增 `test/duckdb_archive_query.test.js` 覆盖 parity、latest 跨能力去重、分页、facets、关键字、只读不改 mtime、并发；更新 `docs/duckdb-storage.md`。

## 验收判据

- 代表性查询与 `queryArchive` 的 items/total/total_all/facets/archive/data_status 深度一致（包括 `latest=true` 跨能力去重与同时间序数决胜）。
- 查询只读：执行前后 `archive.duckdb` 的 sha256 与 mtime 不变。
- 全库 latest 冷查询相对 34,633 ms 至少改善 20 倍；热查询相对 506 ms 至少改善 10 倍（本机实测，报告 p50/p95 与绝对毫秒）。
- 主归档并发查询不抛错且结果条数一致。
- `npm test`、四个 docs check、`node tools/academic_data_ops.js check --json` 全部通过。
- 新增 `node tools/duckdb_query_benchmark.js` 与 `node tools/read_model.js verify --json` 证据。

## 验证命令

```powershell
node tools/duckdb_query_benchmark.js --data-dir data --json
node tools/read_model.js verify --data-dir data --json
npm test
npm run api:docs:check
npm run data:docs:check
npm run docs:coverage:check
npm run docs:candidates:check
node tools/academic_data_ops.js check --json
```

## 回滚

本轮不修改 `data/archive.duckdb`。代码改动可单独 `git revert`；若直接 SQL 路径异常，可回退到当前兼容路径（`queryArchive`），归档与 API 响应契约不变。

## 验收结果（2026-12-26）

- **一致性**：`node tools/read_model.js verify --data-dir data --json` → exit 0；
  `queries_checked=380, failures=0, fallbacks=0, query_modes={direct-sql:380}, primary=true`。
  临时 DuckDB 单元测试另覆盖过滤、latest 同时间快照、跨能力 latest、分页、facets、并发与
  追加后缓存失效。
- **性能**（同一归档 32,664 条 / 123 能力；优化前 1 次冷跑 + 2 次热跑，优化后 3 次冷跑
  p50/p95 + 20 次热跑；基准前后 JSON 见 `reports/evidence/`）：
  全库 latest 冷 p50 **34,191.4 → 136.0 ms**（约 251×），热 p50 **476.8 → 0.07 ms**；
  kline latest 冷 p50 **1,231.7 → 76.7 ms**；fundFlow 全历史 asc 冷 **1,220.5 → 58.7 ms**。
  完整 6 场景表见 `docs/duckdb-storage.md`。
- **只读与写入**：查询前后 `archive.duckdb` sha256/mtime 不变；查询返回后无活跃只读句柄，
  单元测试中追加成功且同一查询键能读取新记录。
- **测试与门禁**：`npm test` **594 pass / 0 fail**；四个 docs check 与 `check --json` 通过（`ok=true, errors=0, 32,664 条 / 123 能力 / 1 文件`）。
- **HTTP 冒烟**：本地 API 实际请求 `archive?capability=kline&latest=true&limit=5` 与全库关键字
  查询均返回 `meta.read_model.query_mode=direct-sql`、`sql_readers_active=0`。
- **ETag 修正**：DuckDB-only 目录没有 `manifest.json`，原 ETag 指纹恒为 `missing`，追加后
  不会失效；已改为优先取 `archive.duckdb` 的 stat 指纹并新增 DuckDB-only ETag 测试。

证据路径：`reports/evidence/duckdb-query-baseline-20261226.json`、
`reports/evidence/duckdb-query-after-20261226.json`、
`reports/evidence/readmodel-primary-verify-after-20261226.json`、
`reports/evidence/duckdb-http-smoke-20261226.json`。
