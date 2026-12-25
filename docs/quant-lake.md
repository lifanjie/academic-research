# 个人量化不可变本地历史湖（data-lake）

> 2026-12-25 起实施（Phase 1）。本文说明 `data-lake/` 的定位、结构、命令与边界；与现有运维归档 `data/` 分离，不修改 `data/` 的 JSONL/manifest。

## 1. 定位与分层

| 层 | 路径 | 事实来源 / 可重建 | 说明 |
|---|---|---|---|
| 运维归档 | `data/` | 事实来源（append-only JSONL + manifest，fail-closed） | 数据 API / MCP / 后台 / `check` 现有语义不变 |
| 量化不可变湖 | `data-lake/parquet/` + `data-lake/manifest.json` | **量化事实来源**（版本只追加） | 以数据集为单位写版本化 Parquet（zstd），旧版本不覆盖；manifest 记录 active version、每文件 sha256/rows/bytes 与全部历史版本 |
| 量化分析快照 | `data-lake/quant-<hash>-v1.duckdb` + `current.json` | 派生、可重建 | 从 active Parquet 物化的只读 DuckDB；只读 SQL CLI 查询此快照 |
| 归档读模型 | `.cache/readmodel/` | 派生、可重建 | DuckDB v3 服务 API/MCP/后台/导出；与量化湖互不替代 |

- `data-lake/` 已在 `.gitignore`，不提交；本地持久化，不用 `.cache/` 存放。
- 正式量化湖只接受 `open-licensed` 真实数据：每行必须有 `source`、`authorization=open-licensed`、`authorization_ref` 指向项目内 `licenses/` 且文件存在。`synthetic` 行被拒绝（测试样例只能写临时目录）。
- `data-lake/_runs.jsonl` 为同步运行日志（无密钥）；`symlink`/路径越界/主键重复/缺文件/校验失败均 fail-closed。

## 2. Phase 1 数据集

| dataset | 主键 | 日期列 | 来源 | 关键字段 |
|---|---|---|---|---|
| `instruments` | `code` | — | `collectFromArchive` 从只读 `companyProfile`/`stockList` 抽取开放许可记录 | code、name、asset_type、exchange、board、list_date、delist_date、status、industry、source、authorization_ref、fetched_at |
| `trade_calendar` | `exchange,date` | `date` | `collectFromArchive` 从只读 `tradeCalendar` 抽取开放许可记录（按日期取最新快照） | exchange（CN）、date、is_open、is_last_of_week/month/quarter/year、source、authorization_ref、fetched_at |
| `bars_daily_raw` | `code,trade_date,adjust,source` | `trade_date` | provider 直连回填（当前仅 `baostock`，显式不复权 `adjustflag=3`） | code、asset_type、trade_date、adjust、OHLC、pre_close、volume（**股**，保留源单位）、amount（元）、turnover_rate（%）、pct_chg（%）、tradestatus、source、authorization_ref、fetched_at |

- `archive kline` 的复权口径在行内不显式，**不会**被当作不复权原始行写进 `bars_daily_raw`（避免假原始价）。`bars_daily_raw` 只由 `fetchDailyHistory` 显式 `adjustflag` 回填。
- Phase 2 计划（尚未实施）：`adj_factors`、`valuation_daily`、`fundamentals_pit`（`announcement_date` 为空时不得进入 PIT 历史截面）、`index_membership`、`etf_daily`/`etf_holdings`、`macro_obs`（vintage 追加）与事件/资金 mart；对应契约见已批准方案 `docs/agent-optimization-plan-20261225.md` 与后续专题文档。

## 3. 不可变、版本与点时语义

- 每次写入生成新的版本目录 `data-lake/parquet/<dataset>/v0001-<hash8>/year=YYYY/part-000.parquet`，并写临时 manifest 后原子重命名。**已有版本文件不改写**；内容未变（content_hash 相同）则复用 active version（`written=false`，幂等）。
- manifest 的 `datasets.<name>.files` 只列 active version 的文件；`versions[]` 保留历史版本供审计/复现。`verifyLake` 检查**所有历史版本文件**的字节数/sha256/行数，以及 active 数据集主键唯一性与 active rows。
- 数据修订或补充会产生新版本；要复现旧研究，可固定 manifest `snapshot_id` / 旧版本文件 hash；本阶段不提供自动删除旧版本（磁盘增长需后续 compaction/retention 策略）。
- 行级 `fetched_at` 保留抓取时间；`fundamentals_pit` 等 PIT 数据集实施时要求 `announcement_date <= as_of`，公告日缺失不得进入历史截面（当前 Phase 1 尚未落地该数据集）。
- 原始日线与复权分离：本阶段 `bars_daily_raw` 只保存显式 `adjust` 口径；后续 `adj_factors` 以版本/生效日保存，调整视图在 DuckDB SQL 中派生，不复写原始行。

## 4. 命令

```powershell
# 只读计划（不写 lake、不访问上游）
node tools/quant_sync.js plan --datasets trade_calendar,instruments --from archive --json

# 从现有 data/ 抽取参考数据集（只读 data/；写 data-lake/）
node tools/quant_sync.js run --datasets trade_calendar,instruments --from archive --json

# 从 BaoStock 显式回填不复权日线（小流量；默认最多 1 个代码请求；遵守 bridge 日预算/串行/冷却）
node tools/quant_sync.js run --datasets bars_daily_raw --from provider --provider baostock --codes sh600519 --start 2026-12-01 --end 2026-12-20 --max-requests 1 --resume --json

# 校验、物化 DuckDB、只读 SQL
node tools/quant_verify.js --lake-dir data-lake --json
node tools/quant_build.js --lake-dir data-lake --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT COUNT(*) AS n FROM trade_calendar" --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT code, trade_date, close FROM bars_daily_raw ORDER BY code, trade_date LIMIT 10" --format csv
```

- 通用参数：`--lake-dir`（默认 `data-lake` 或 `ACADEMIC_QUANT_LAKE_DIR`）、`--data-dir`、`--codes`/`--universe smoke`、`--codes-file`、`--start`/`--end`、`--max-requests`、`--resume`、`--dry-run`、`--json`。
- `--resume` 使用 manifest 中 `coverage`（source+code+start+end）跳过已覆盖区间，不重复请求上游；若请求区间变大则重新抓取并在 lake 侧去重。上游失败/限流立即停止并保留已成功数据与错误信息，不重试绕过；达到 `--max-requests` 记录 `stopped_reason=MAX_REQUESTS`，可再次运行续传。
- `quant_query` 只允许单条 `SELECT`/`WITH`，拒绝多语句、DDL/DML、外部文件读取（`read_parquet`/`read_csv`/`glob` 等）、`ATTACH/COPY/PRAGMA/LOAD`；打开只读 DuckDB 并关闭外部访问；默认最多 10,000 行（`--max-rows`），超出返回 `truncated=true`。
- `quant_build` 先执行 `verifyLake`，不通过不构建；新快照原子替换 `current.json`，旧 `quant-*.duckdb` 在无读者时清理。

## 5. 限流与本地优先

- 历史研究读取只访问 `data-lake/` 的 Parquet/DuckDB 或 `data/` 读模型，**读取路径不发上游请求**。
- `quant_sync` 是唯一把上游数据写入量化湖的入口，复用现有 `BaostockProvider` 受控 bridge（串行、最小间隔、每日预算默认 40,000、冷却/黑名单）；不做并发放大、不重试冷却中的源。
- 当前只开放小流量探索/手动同步，不配置定时任务；大规模全市场回填需按预算分批、可续传，并记录进度。
- 许可/合规：只使用 `config/data_sources.json` 中已启用且许可文件存在的来源；被排除源不启用；免 Key 不等于可归档，新源必须走覆盖台账与许可确认流程。

## 6. 已知限制与下一步

- Phase 1 只完成了参考数据集抽取 + BaoStock 不复权日线单代码/多代码回填；尚未实现：`adj_factors`、全量 A 股/ETF 历史批量回填、PIT 财务/估值/指数成员/ETF 净值和持仓数据集、事件/资金 mart、自动增量调度。
- 未执行真实全市场回填（受上游预算/限流约束）；2026-12-25 已完成真实小样本：`sh600519` 2026-12-18~2026-12-24 共 5 条不复权日线（BaoStock，预算 27/40,000，重跑 resume 0 上游请求）；证据见 `reports/evidence/quant-lake-*.json` 与 `docs/quant-phase1-report-20261225.md`。
- `quant_query` 只输出 JSON/CSV；暂无公开 HTTP 分析端点；生产发布与 `data-lake/` 同步/备份需另行评审与请示。
- 仅为学术研究数据整理，不构成投资建议。
