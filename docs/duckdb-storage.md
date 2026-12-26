# DuckDB 归档存储

正式归档可使用单文件 DuckDB 后端。文件路径是 `<data-dir>/archive.duckdb`，表内保存完整记录信封和追加序号，不再按 capability 写 JSONL。实时网关仍只调用上游 provider，实时响应不会写入该文件。

## 迁移

```powershell
node tools/migrate_to_duckdb.js --data-dir data --target data-duckdb
```

迁移工具只读旧的 JSONL 归档，目标目录已存在 `archive.duckdb` 时拒绝覆盖。迁移完成后应使用目标目录做完整性检查。

## 使用 DuckDB 后端

```powershell
$env:ACADEMIC_STORAGE_BACKEND = "duckdb"
node tools/academic_data_ops.js check --data-dir data-duckdb --json
node tools/academic_data_ops.js fetch quote --data-dir data-duckdb --params '{"code":"sh600519","limit":5}' --json
```

`LocalArchive`、数据 API 查询和完整性检查会识别 `archive.duckdb`。API、后台、MCP 和运维 CLI 默认设置 `ACADEMIC_STORAGE_BACKEND=duckdb`。旧 JSONL 目录只保留为迁移备份，不参与运行时读取。

生产单元同时设置 `ACADEMIC_UPSTREAM_MODE=realtime-only`。历史归档接口只读 DuckDB，实时网关才会访问上游 provider。显式历史聚合会被拒绝，避免运行时重新依赖外部历史源。

本地一次性历史回填（仅使用已授权的 open-licensed provider）可在单次命令环境显式设置
`ACADEMIC_STORAGE_BACKEND=duckdb` 与 `ACADEMIC_UPSTREAM_MODE=archive-backfill`，并传
`--no-readmodel-rebuild`；不得把 `archive-backfill` 写入生产 systemd unit。回填后必须运行
`check`、`read_model.js verify` 与只读 API 复核。2026-12-26 已据此回填 8 个主要指数、10 个
ETF、10 只 A 股与 8 只美股 + 4 个美股指数：新增 65,038 + 83,115 条；随后回填
`etfNavHistory` sh510300 全历史 3,561 条，归档现为 **184,378 条**
（`indexKline` 最早 2006-06-06，`etfKlineHistory` 最早 2006-06-06，`etfNavHistory`
2012-05-04 起，`kline` 约 2022-11 起，`usKline` 最早 1985-02-04），详见
`docs/plan-key-for-and-egress-20261226.md`、`docs/plan-history-kline-20261226.md` 与
`docs/plan-etfnav-history-20261226.md`。

生产发布工具已支持 DuckDB-only 单文件归档：`release.js deploy` 不带 `--sync-data` 时识别
远端 `data/archive.duckdb` 并保留生产 data/logs；`deploy --sync-data` 自动合并发布前备份
的旧 logs；`release.js sync-data` 走 DuckDB 分支（上传 sha、records 能力计数守卫、备份、
原子替换、合并旧 logs、check/verify/smoke）；`release.js verify-data` 在 raw sha 因 smoke
追加 logs 不一致时，用 records 逻辑摘要（不含 logs）判定并输出 `logical_records`。
详见 `docs/plan-duckdb-release-tooling-20261226.md`。

## 主归档直接查询（2026-12-26 优化）

`queryArchiveAsync` 发现 `<data-dir>/archive.duckdb` 后直接查询主归档，不再先检查
`.cache/readmodel`，也不再为一次查询逐 capability 启动 worker 并把整个能力读入内存。
旧 JSONL 目录仍保留派生读模型兼容路径；`ACADEMIC_READMODEL=off` 只影响旧路径。

实现位于 `src/duckdb_archive_query.js`：

- 参数化 SQL 复刻 `queryArchive` 的 capability/source/data_status/authorization/关键字过滤、
  `latest` 的 `(source,key)` 去重、`archived_at` 与写入序号排序、分页、facets、`total_all`
  和 `data_status` 推导。同一时间快照的决胜序为 `cap_rank` 再 `id`，与同步基线一致。
- `READ_ONLY` 实例仅在单次查询期间持有，退出前立即关闭；不常驻持有文件句柄，避免 Windows
  上只读进程阻塞其他进程的归档写入。`ACADEMIC_DUCKDB_POOL_SIZE` 限制同时打开的只读查询数
  （默认 4）。
- 元数据、facets、结果按归档文件 stat 指纹（`mtimeNs:size:ino`）做内存缓存；追加后指纹
  变化会自动重建。结果缓存最多 128 条，查询返回的 `meta.read_model` 标记
  `{engine:"duckdb", storage:"primary-archive", query_mode:"direct-sql", ...}`。
- `tools/duckdb_archive_worker.js` 的 `read` / `stats` / `read_logs` 动作改用 `READ_ONLY`
  且不执行 DDL；写入动作仍使用读写连接。

可直接复跑的验证与基准：

```powershell
node tools/read_model.js verify --data-dir data --json
node tools/duckdb_query_benchmark.js --data-dir data --cold-runs 3 --warm-runs 20 --json
```

2026-12-26 优化验收时实测（32,664 条 / 123 能力；优化前为 1 次冷跑 + 2 次热跑，优化后为 3 次冷跑
取 p50/p95 + 20 次热跑；冷查询前清空进程内存缓存，热查询为同一查询键命中结果缓存；基准
为本机 Node 进程墙钟时间，非并发压测）：

| 场景 | 优化前冷 p50 | 优化后冷 p50 | 优化前热 p50 | 优化后热 p50 |
|---|---:|---:|---:|---:|
| 全库 latest（limit=100） | 34,191.4 ms | 136.0 ms | 476.8 ms | 0.07 ms |
| kline latest | 1,231.7 ms | 76.7 ms | 484.8 ms | 0.09 ms |
| fundFlow 全历史 asc | 1,220.5 ms | 58.7 ms | 484.6 ms | 0.07 ms |
| kline 关键字 600519 | 1,226.2 ms | 67.8 ms | 492.5 ms | 0.06 ms |
| 全库 source=akshare latest | 35,113.7 ms | 94.1 ms | 508.7 ms | 0.06 ms |
| 全库深分页 latest（offset=10000） | 35,036.8 ms | 97.0 ms | 505.4 ms | 0.06 ms |

`node tools/read_model.js verify --data-dir data --json` 对比 380 条查询，`failures=0`、
`fallbacks=0`，全部由 `direct-sql` 提供。前后基准证据在
`reports/evidence/duckdb-query-baseline-20261226.json`、
`reports/evidence/duckdb-query-after-20261226.json` 与
`reports/evidence/readmodel-primary-verify-after-20261226.json`（`reports/` 不入 git）。

历史日线回填后归档为 **180,817 条 / 123 能力**（当时基准），同一基准复测（1 次冷跑 + 5 次热跑）
全库 latest 冷查询 **425.5 ms**、热 p50 **0.09 ms**（`latest` 去重后 total=176,882）；数据
较优化验收时增长约 5.5 倍后直接 SQL 路径仍保持毫秒级热查询。中间 97,702 条时复测为
386.1 ms / 0.09 ms。证据为 `reports/evidence/duckdb-query-after-history-20261226.json` 与
`reports/evidence/duckdb-query-after-kline-backfill-20261226.json`。

### 主归档单流导出

`createExportStream` / `exportArchiveAsync` 检测到 `archive.duckdb` 后直接用一个只读
lease 计算 total，再用 `conn.stream` 按归档顺序逐 chunk 读取（每次最多 500 条聚合输出），
不经 `.cache/readmodel`、不分页重跑 SQL。生成器结束或调用方提前 `return()` 都会关闭连接；
JSONL/CSV 列顺序与转义、`maxRows`、`truncated` 语义与同步导出一致。旧 JSONL 目录仍走
原有派生读模型流式路径。

2026-12-26 基准时实测（归档 180,817 条）：`kline latest` 导出 5,000 行 **985 → 286 ms**；
全库 latest 导出 20,000 行 **10,727 → 522 ms**；全库 latest 176,882 行（100,857,589 字节）
单流导出 **2,139 ms**。证据：`reports/evidence/duckdb-export-baseline-20261226.json`、
`duckdb-export-after-20261226.json`、`duckdb-export-full-after-20261226.json`。

### 已知边界

- 结果缓存与 facets 缓存以文件 stat 指纹失效；同 stat 的被替换文件不会自动识别（正常写入
  会改变 size/mtime）。直接 SQL 异常时仍会回退同步 `queryArchive`（大归档全库回退较慢，
  但语义正确）。
- 直接 SQL 路径关闭句柄后写入可继续；若恰有查询正在进行，其他进程的 DuckDB 写入仍可能遇到
  单文件锁，届时按实际错误返回，不在本模块静默重试或绕过。
