# 个人量化不可变本地历史湖（data-lake）

> 2026-12-25 起实施（Phase 1）。本文说明 `data-lake/` 的定位、结构、命令与边界；与现有运维归档 `data/` 分离，不修改 `data/` 的 JSONL/manifest。

## 1. 定位与分层

| 层 | 路径 | 事实来源 / 可重建 | 说明 |
|---|---|---|---|
| 运维归档 | `data/` | 事实来源（append-only JSONL + manifest，fail-closed） | 数据 API / MCP / 后台 / `check` 现有语义不变 |
| 量化不可变湖 | `data-lake/parquet/`、`data-lake/parts/` + `data-lake/manifest.json` | **量化事实来源** | 小数据集整版写入；大历史按不可变 part 追加。manifest 记录 sha256/rows/bytes、数据集引用集合与逻辑快照；旧文件不覆盖 |
| 量化分析快照 | `data-lake/quant-<hash>-v1.duckdb` + `current.json` + `snapshots/<snapshot_id>.json` | 派生、可重建 | 从 active Parquet/parts 物化的只读 DuckDB。每次构建保留独立快照，支持固定 `snapshot_id` 的并发/可复算读取 |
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
| `macro_obs` | `indicator,period,source` | `period`（VARCHAR，按前 4 位分年） | `collectFromArchive` 只读抽取 `macro` 开放许可观测（同 indicator/period/source 取最新快照） | indicator、period、value、unit、indicator_name、attribution、source、authorization_ref、fetched_at（本次抓取时间作为 vintage 观测时间） |
| `valuation_daily` | `code,trade_date,indicator,source` | `trade_date` | `collectFromArchive` 只读抽取 `valuation` 开放许可记录（长表：PE/PB 等指标各一行） | code、trade_date、indicator、value、unit、source、authorization_ref、fetched_at |
| `fund_flow_daily` | `code,trade_date,source` | `trade_date` | `collectFromArchive` 只读抽取 `fundFlow`（东财个股历史资金流）开放许可记录，按 `code+trade_date+source` 取最新归档快照；不接收 synthetic | code、trade_date、main_net/small_net/medium_net/large_net/super_large_net、close、pct_change、各单净占比、total_net/retail_net、main_net_5d/10d/20d、source、authorization_ref、fetched_at；金额单位元、占比/涨跌幅为 % |
| `index_membership` | `index_code,snapshot_date,code,source` | `snapshot_date` | `collectFromArchive` 只读抽取 `indexMembership`（用其 `trade_date`）与 `indexConstituent`（无日期，用采集归档日 `archived_at` 作为观测日） | index_code、snapshot_date、code、name、weight_pct（可空）、source、authorization_ref、fetched_at；不同来源指数代码前缀可能不同（`000300` vs `sh000300`） |
| `fundamentals_pit` | `code,report_period,metric,statement_type,source` | `report_period` | `collectFromArchive` 只读抽取 `finance`（statement_type=`finance`）与 `financeSheet`（取 `statement`）；公告日优先取源行 `announcement_date` 等字段，缺失时按同 code+report_period 取 `earningsReport.announcement_date` / `disclosureSchedule.actual_disclosure` 的最早实际披露日（不把预约日/预告日冒充正式公告日） | code、report_period、announcement_date（可空）、metric、value、unit、statement_type、source、authorization_ref、fetched_at。**公告日为空的记录仍在原始表，但不得用于 PIT 历史截面**（查询时须 `announcement_date IS NOT NULL AND announcement_date <= as_of`） |
| `events` | `event_type,event_date,code,event_key,source` | `event_date` | `collectFromArchive` 从分红、停复牌、涨跌停、IPO、解禁、公告、财务事件、回购和大宗交易能力统一抽取；同一来源快照按主键保留最新归档 | event_type/subtype、event_date、effective_date、announcement_date、status、direction、value、unit、reason、limit_up/down、tradable、raw_capability、source、authorization_ref、fetched_at |
| `adj_factors` | `code,trade_date,factor_type,source` | `trade_date` | provider 直连派生（当前仅 `baostock`）：同区间后复权（adjustflag=1）与不复权（3）收盘价比值 | code、trade_date、factor（hfq_close/raw_close）、factor_type（hfq）、base_adjust（none）、source、authorization_ref、fetched_at；与 `bars_daily_raw` 分离，原始行不复写 |
| `etf_daily` | `code,trade_date,source` | `trade_date` | `collectFromArchive` 只读抽取 `etfKlineHistory`（OHLCV/成交额），并按同 `code+date` 左连接 `etfNavHistory` 的净值字段 | code、trade_date、open/high/low/close、volume（份）、amount（元）、unit_nav（可空）、accumulated_nav（可空，源值）、daily_return_pct（可空，源值 %）、premium_discount_pct（派生：(close/unit_nav-1)×100，仅同日有净值时计算，保留 6 位）、source、authorization_ref、fetched_at |
| `etf_holdings` | `code,snapshot_date,security_code,market_code,source` | `snapshot_date` | `collectFromArchive` 只读抽取 `etfHoldingsDetail`（腾讯 PCF 申赎篮子估值，不是基金定期报告持仓） | code、snapshot_date（归档观测日 archived_at，不是官方持仓报告日）、security_code/name、market_code、quantity、latest_price、currency、fx_rate、market_value、valuation_method、weight_pct、source、authorization_ref、fetched_at；若上游 limit 截断，weight_pct 合计只是样本权重，不代表全篮子 |
| `index_daily` | `index_code,trade_date,source` | `trade_date` | `collectFromArchive` 只读抽取 `indexKline`（新浪指数历史日线） | index_code、trade_date、open/high/low/close、volume（源单位，未核实）、source、authorization_ref、fetched_at；无成交额字段 |
| `instruments_history` | `code,source` | — | P0 BaoStock `stock_basic_all`：证券主数据（含来源返回的历史退市证券的 `outDate`） | code、name、security_type、exchange、board、list_date、delist_date、status、来源/许可、fetched_at；当前实测仅 sh/sz，不代表交易所全覆盖 |

- `archive kline` 的复权口径在行内不显式，**不会**被当作不复权原始行写进 `bars_daily_raw`（避免假原始价）。`bars_daily_raw` 只由 `fetchDailyHistory` 显式 `adjustflag` 回填。
- Phase 2 已落地参考数据集：`macro_obs`、`valuation_daily`、`fund_flow_daily`、`index_membership`、`fundamentals_pit`、`adj_factors`、`etf_daily`、`etf_holdings`、`index_daily`、`events`（见上表；公告日为空的记录不得用于 PIT 历史截面）。`events` 是统一研究 mart，保留原始能力和溯源，不替代 `data/` 归档。
- `fund_flow_daily` 于 2026-12-26 新增：从本地已归档的 `fundFlow` 开放许可记录抽取历史个股资金流（例如 `node tools/quant_sync.js run --datasets fund_flow_daily --from archive --json`），再 `quant_verify`/`quant_build` 后即可在 quant DuckDB 中查询；synthetic 样例不入正式湖。

## 3. 不可变、版本与点时语义

- 每次写入生成新的版本目录 `data-lake/parquet/<dataset>/v0001-<hash8>/year=YYYY/part-000.parquet`，并写临时 manifest 后原子重命名。**已有版本文件不改写**；内容未变（content_hash 相同）则复用 active version（`written=false`，幂等）。
- manifest 的 `datasets.<name>.files` 只列 active version 的文件；`versions[]` 保留历史版本供审计/复现。`verifyLake` 检查**所有历史版本文件**的字节数/sha256/行数，以及 active 数据集主键唯一性与 active rows。
- 数据修订或补充会产生新版本；要复现旧研究，可固定 manifest `snapshot_id` / 旧版本文件 hash；本阶段不提供自动删除旧版本（磁盘增长需后续 compaction/retention 策略）。
- 行级 `fetched_at` 保留抓取时间；`fundamentals_pit` 要求 `announcement_date <= as_of`，公告日缺失不得进入历史截面。2026-12-25 已归档 `disclosureSchedule` 2025-12-31/2026-03-31/2026-06-30/2026-09-30 共 20,770 行真实记录；A2 补齐 20 个真实 provider 能力后又加入 `financeSheet` 数据，`fundamentals_pit` 当前 219 条中公告日非空 **219** 条（statement_type=finance/profit）；未匹配到实际披露日的记录仍 fail-closed 排除。
- 原始日线与复权分离：`bars_daily_raw` 只保存显式 `adjust` 口径；`adj_factors` 单独按交易日保存 hfq/raw 因子；调整视图在 DuckDB SQL 中派生，不复写原始行。

### 3.1 parts-v2 与逻辑快照

- `addDatasetPart` 把一段互不重复的键写成 `parts/<dataset>/pNNNNN-<hash>/year=YYYY/*.parquet`；每次发布只追加 part，不重写已有文件。`manifest.datasets.<ds>.parts[]` 是活动集合。
- `manifest.snapshots[snapshot_id]` 记录当时引用的 part ID 或整版版本；`snapshots/<snapshot_id>.json` 指向该快照的 DuckDB 构建物。旧 DuckDB 文件不再自动删除，分页游标和进行中的读取始终属于一个快照。
- `verify` 对 parts 校验路径边界、字节数、sha256、行数、active 总行数以及**跨 part 主键唯一性**。修订不能静默覆盖已有键，需另建去重版本；v1 整版文件继续只读兼容。
- P0 同步以 `manifest.datasets.<ds>.coverage[]` 记录已请求的 `source+code+kind+[start,end]`，`quant_backfill.js` 根据最大已覆盖日计算下一段的起点；没有数据的区间只写 coverage，不伪造零值行。

## 4. 命令

```powershell
# 只读计划（不写 lake、不访问上游）
node tools/quant_sync.js plan --datasets trade_calendar,instruments --from archive --json

# 从现有 data/ 抽取参考数据集（只读 data/；写 data-lake/）
node tools/quant_sync.js run --datasets trade_calendar,instruments --from archive --json
node tools/quant_sync.js run --datasets fund_flow_daily --from archive --json

# 从 BaoStock 显式回填不复权日线（小流量；默认最多 1 个代码请求；遵守 bridge 日预算/串行/冷却）
node tools/quant_sync.js run --datasets bars_daily_raw --from provider --provider baostock --codes sh600519 --start 2026-12-01 --end 2026-12-20 --max-requests 1 --resume --json

# P0 开放许可历史底座（首次 prepare 后，run 自动按 coverage 续传/按新 as_of 增量）
node tools/quant_sync.js p0 prepare --as-of 2026-12-24 --json
node tools/quant_sync.js p0 plan --as-of 2026-12-24 --json
node tools/quant_sync.js p0 run --as-of 2026-12-24 --batch-size 20 --max-requests 200 --json
node tools/quant_sync.js p0 status --json
node tools/quant_coverage.js --as-of 2026-12-24 --out reports/evidence/quant-coverage-p0.json
node tools/quant_sync.js p0 repair --code sh600015 --start 2020-03-03 --as-of 2026-12-24 --json

# 校验、物化 DuckDB、只读 SQL
node tools/quant_verify.js --lake-dir data-lake --json
node tools/quant_build.js --lake-dir data-lake --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT COUNT(*) AS n FROM trade_calendar" --json
node tools/quant_query.js --lake-dir data-lake --sql "SELECT code, trade_date, close FROM bars_daily_raw ORDER BY code, trade_date LIMIT 10" --format csv
```

- 通用参数：`--lake-dir`（默认 `data-lake` 或 `ACADEMIC_QUANT_LAKE_DIR`）、`--data-dir`、`--codes`/`--universe smoke`、`--codes-file`、`--start`/`--end`、`--max-requests`、`--resume`、`--dry-run`、`--json`。
- `--resume` 使用 manifest 中 `coverage`（source+code+start+end）跳过已覆盖区间，不重复请求上游；若请求区间变大则重新抓取并在 lake 侧去重。上游失败/限流立即停止并保留已成功数据与错误信息，不重试绕过；达到 `--max-requests` 记录 `stopped_reason=MAX_REQUESTS`，可再次运行续传。
- `quant_query` 只允许单条 `SELECT`/`WITH`，拒绝多语句、DDL/DML、外部文件读取（`read_parquet`/`read_csv`/`glob` 等）、`ATTACH/COPY/PRAGMA/LOAD`；打开只读 DuckDB 并关闭外部访问；默认最多 10,000 行（`--max-rows`），超出返回 `truncated=true`。
- 示例因子 SQL 在 `sql/factors/`：`momentum.sql`（4 日动量示例）与 `pit_value.sql`（PIT 财务+估值截面；公告日覆盖不足时结果为空而非绕过 PIT）。
- `quant_build` 先执行 `verifyLake`，不通过不构建；新快照原子替换 `current.json` 并注册 `snapshots/<snapshot_id>.json`，旧读模型保留供固定快照读取。
- P0 回填只走已启用的 BaoStock bridge（串行、最小 1 秒间隔、默认 40,000 请求/日、黑名单/冷却 fail-closed）。遇到超时、限流或预算耗尽立即停在已发布 part 的边界；下一次 `p0 run` 从未完成代码/日期继续，不并发、不重试绕过。
- `p0 prepare` 额外读取 `stock_basic_all`；原始日线每次同时请求 `adjustflag=3/1` 计算 hfq 因子，绝不用前复权序列反推原始价。
- `p0 run` 对单代码长区间默认按 10 年窗口分段（`ACADEMIC_P0_CHUNK_YEARS`，1–30），降低单次响应体积/超时风险；预计请求数相应增加。`p0 repair` 必须由操作者给出对账确认的代码与缺口起始日，只补指定范围，不自动跳过代码，也不绕过任何来源限制。
- `quant_coverage` 以“交易日历 ∩ 上市区间”估算应有交易日，区分 `not_requested`（未抓取，不是缺口）和已请求代码的 `requested_with_missing_rows`。日历差异可能含停牌等非交易日，工具不将其自动定为来源缺失；需要逐项看成因。真实对账曾发现 `sh600015` 单次读取在 2020-03-02 截断，缺失尾段 1,655 行，经 `p0 repair --start 2020-03-03` 补回后该代码预期/实际行数一致。

## 5. 限流与本地优先

- 历史研究读取只访问 `data-lake/` 的 Parquet/DuckDB 或 `data/` 读模型，**读取路径不发上游请求**。HTTP/MCP 的字段化接口见 `docs/quant-query-api.md`；原始 SQL 仍仅本机 CLI。
- `quant_sync` 是唯一把上游数据写入量化湖的入口，复用现有 `BaostockProvider` 受控 bridge（串行、最小间隔、每日预算默认 40,000、冷却/黑名单）；不做并发放大、不重试冷却中的源。
- 当前只开放小流量探索/手动同步，不配置定时任务；大规模全市场回填需按预算分批、可续传，并记录进度。
- 许可/合规：只使用 `config/data_sources.json` 中已启用且许可文件存在的来源；被排除源不启用；免 Key 不等于可归档，新源必须走覆盖台账与许可确认流程。

## 6. 已知限制与下一步

- P0 的真实覆盖、断点、失败代码与上游用量必须从当次 `p0 status`、manifest.coverage 和报告读取；不能把已启动回填说成全市场完成。BaoStock 当前返回证券仅覆盖 sh/sz，北交所缺失须显式留账，不用其他未授权源补洞。
- 本轮只做 P0（证券主数据/日历、股票日线与复权因子）。ETF、指数、PIT 财务/估值/事件的系统回填仍属后续层级；已有归档抽取/样本数据不冒充全历史。
- 上游是单代码长区间读取，历史越深响应越慢；默认 bridge 超时为 90 秒，已观测到长历史代码超时并安全暂停。可按受控环境变量提高单次超时后人工恢复，但不得并发放大、绕过限流或跨源拼接同一序列。
- 生产发布、跨机复制 `data-lake/`、定时增量任务未执行；本轮只提供可重复的手动增量命令和本机并发读取。生产读模型需在生产机重建，湖泊文件也不可直接视作可移植读模型。
- 仅为学术研究数据整理，不构成投资建议。
