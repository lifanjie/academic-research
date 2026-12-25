# PIT 公告日期补齐与真实增量刷新（2026-12-25，Round 2）

> 目标：解决 `fundamentals_pit` 公告日覆盖 0/210 的数据缺口，并验证 DuckDB v3 在真实归档追加上的增量刷新。
> 仅使用已启用、开放许可的 AKShare provider（`disclosureSchedule`），小流量串行调用，不绕过限流/冷却；未发布生产、未 `git push`。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 数据补齐

- 先以临时 `data-dir` 探针确认 `disclosureSchedule` 参数可用：`report_date=2025-12-31, limit=6000` → 5,172 行（证据 `reports/evidence/pit-disclosure-probe-20261225.json`）。
- 正式归档（受控 `runAggregate`，经 Aggregator/LocalArchive 写入 `data/`，未手改任何文件）：

| report_date | 归档行数 | 耗时（约） | 结果 |
|---|---:|---:|---|
| 2025-12-31 | 5,172 | 6.7 s | ok |
| 2026-03-31 | 5,179 | 7.4 s | ok |
| 2026-06-30 | 5,200 | 7.2 s | ok |
| 2026-09-30 | 5,219 | 8.3 s | ok |
| **合计** | **20,770** | — | 全部成功；每次调用间等待约 1.2 s，失败即停策略未触发 |

- 归档变化：记录 9,907 → **30,677**；文件 127 → **128**；能力 100 不变；v2 9,854 → 30,624；legacy 53；errors 0；重复快照 WARN 2,722 不变（证据 `check --json`）。
- 证据：`reports/evidence/pit-disclosure-archive-20261225.json`（只读探针与正式归档的完整结果/错误/耗时，无密钥）。

## 2. PIT 关联逻辑（`src/quant_lake.js`）

- `collectFromArchive` 的 `fundamentals_pit` 分支新增公告日索引：
  - `earningsReport.announcement_date` 与 `disclosureSchedule.actual_disclosure` 按 `(code, report_date)` 作为实际披露日候选；
  - 源行自带 `announcement_date` 等字段优先；缺失时取同 key 的最早实际披露日（`min` 以保守确定可用日）；
  - **不使用 `first_appointment` 预约日、不使用业绩预告日** 冒充正式报告公告日；仍无实际披露日的记录保持 `announcement_date=null`，PIT 查询排除。
- 新增测试（`test/quant_lake.test.js` Phase 2 collectors）：构造 `earningsReport` / `disclosureSchedule` + 无公告日 `finance` 行，验证补齐日期、忽略预约日、PIT 过滤仅返回 `announcement_date <= as_of` 的记录。

## 3. 量化湖与 DuckDB v3 真实增量

- `node tools/quant_sync.js run --datasets fundamentals_pit --from archive`：210 行，新版本 `v0002-a8340b87`（旧 `v0001-2d66bbfa` 保留）；新 active 分区 year=2025（53 行）+ year=2026（157 行）。
- `quant_build`：快照 `snap-20261225-064747639-a8340b87`，物化 `quant-5c0bf787f3b2-v1.duckdb`（2,633,728 B）；8 个数据集。
- PIT 覆盖（`quant_query`）：`fundamentals_pit` 210 行，**公告日非空 210**（min 2026-04-17，max 2026-10-31）。`pit_value.sql` 返回 **2 行**：sh600519 的 `net_margin=50.940493`、`roe=24.47`（report_period 2026-09-30，announcement_date 2026-10-31），搭配 lake 内最新市盈率(TTM) `23.01`（valuation_daily 2026-12-17）。
- 归档读模型真实增量刷新（此前只有临时目录测试生效）：`read_model.js build` → `write_mode=**incremental**`，旧模型 v3 复制 + 只解析新增行，rows **30,677**，build_ms **1,408**，新文件 `readmodel-5631ed4cfd0f809a-v3.duckdb`（41,431,040 B）；随后 `read_model.js verify` → **PASS checked=311 failures=0 fallbacks=0**（约 3.3 s）。
- 证据：`reports/evidence/readmodel-after-disclosure-20261225.json`、`readmodel-verify-after-disclosure-20261225.txt`、`quant-lake-pit-enriched-sync-20261225.json`、`quant-lake-pit-enriched-build-20261225.json`、`quant-pit-coverage-after-20261225.json`、`quant-lake-factor-pit-value-20261225.json`。

## 4. 门禁（本轮结束）

- `npm test -- --test-reporter=dot`：exit 0；tests 539 / pass 539 / fail 0 / skipped 0（duration ≈ 6.0 s）。
- `api:docs:check`、`data:docs:check`、`docs:coverage:check`：全部 exit 0。
- `node tools/academic_data_ops.js check --json`：exit 0，ok=true、errors 0、warnings 2,722、**30,677 条 / 128 文件 / 100 能力 / v2 30,624 / legacy 53**、provider_ok=true。
- `node tools/read_model.js verify`：exit 0，**PASS checked=311 failures=0 fallbacks=0 duration_ms≈3,362**。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，PASS errors=0，8 数据集；快照 `snap-20261225-064747639-a8340b87`。
- `git diff --check`：exit 0；`data/` 只经受控聚合写入，未手改；无 `git push`、无生产发布。

## 5. 后续

1. 20 个已有真实 provider 但无归档记录的能力（A2）继续小流量实测；`indexKline`、`etfHoldingsDetail`、`etfNavHistory`（A3）与 ETF/LHB/finance 派生字段。
2. 现有 `disclosureSchedule` 仅覆盖 4 个报告期；更早报告期与更完整股票范围的公告日覆盖需继续按需回填（不重试绕过）。
3. A4 免 Key 公开源候选矩阵/条款核对、独立性能基准；生产发布与 `data-lake/` 同步另行请示。
