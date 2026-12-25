# 量化数据底座 · 阶段 2 进展报告（2026-12-25，Round 1）

> 本报告记录阶段 2 在当前轮完成的部分：量化湖新增 5 个数据集 + 真实数据抽取/回填 + PIT/复权口径验证 + 示例因子 SQL。
> 生产未发布、未 `git push`；仅为学术研究数据整理，不构成投资建议。
>
> **后续更新（同轮 Round 2）**：已归档 4 个报告期的真实 `disclosureSchedule`（共 20,770 行），`fundamentals_pit` 公告日覆盖由 0/210 提升为 **210/210**，`pit_value.sql` 返回 2 行；详见 `docs/quant-pit-announcement-backfill-20261225.md`。本报告 §2/§3 的归档 9,907 条为当时快照。

## 1. 本轮完成

1. **量化湖新增数据集**（`src/quant_lake.js`）：
   - `macro_obs`：只读抽取 `macro` 开放许可观测 2,020 行（13 个年度分区），覆盖 akshare/worldbank/bis/oecd/eurostat/treasury/ecb/boc 等来源；保留 indicator/period/value/unit/indicator_name/attribution/source/fetched_at。
   - `valuation_daily`：只读抽取 `valuation` 60 行（长表：code/trade_date/indicator/value/unit/source）。
   - `index_membership`：只读抽取 `indexMembership` + `indexConstituent` 共 1,200 行；`indexConstituent` 无官方生效日，snapshot_date 明确使用归档观测日（不是官方生效日）。
   - `fundamentals_pit`：只读抽取 `finance` + `financeSheet` 共 210 行；保留 `announcement_date`（可空）。**实测 210 行中公告日非空 0 行** → 不满足 PIT 的截面被 fail-closed 排除，`pit_value.sql` 当前返回 0 行；后续需补公告日期来源（`disclosureSchedule`/`earningsReport`/源端公告日）后再启用历史截面。
   - `adj_factors`：BaoStock Provider 新增 `fetchAdjustFactorHistory`，由同区间后复权（adjustflag=1）/不复权（3）收盘价比值推导每日 hfq 因子；真实小样本 `sh600519` 2026-12-18~24 得 5 行（因子约 7.801343），与 `bars_daily_raw` 分开保存，原始日线不复写。
2. **CLI/查询**：`quant_sync` 默认从 archive 抽取全部 6 个归档数据集；provider 回填支持 `bars_daily_raw` 或 `adj_factors`（一次一个）；`quant_query` 支持 SQL 文件前导 `--`/`/* */` 注释（安全校验先剥离注释/字面量，仍拒绝多语句、写/外部读取关键字）。
3. **示例因子 SQL**：新增 `sql/factors/momentum.sql`、`sql/factors/pit_value.sql`、`sql/factors/README.md`；真实快照上 momentum 查询返回 1 行（sh600519 2026-12-24，4 日动量 0.6799%），pit_value 返回 0 行（公告日缺失，预期 fail-closed）。
4. **新增测试**：`test/quant_lake.test.js` 从 6 项增至 8 项（Phase 2 归档采集 + PIT 过滤；adj_factors 续传 + BaoStock 因子推导）。

## 2. 真实数据结果（本地 `data-lake/`，gitignored）

| 数据集 | active rows | active version | 备注 |
|---|---:|---|---|
| `instruments` | 51 | v0001-c8084406 | 来自 `companyProfile`/`stockList` |
| `trade_calendar` | 31 | v0001-a38b0a68 | 来自 `tradeCalendar` 2026-12 |
| `bars_daily_raw` | 5 | v0001-b2cfcf35 | sh600519 2026-12-18~24，不复权 |
| `adj_factors` | 5 | v0001-f7fbb314 | 同上区间，hfq/raw 因子 |
| `macro_obs` | 2,020 | v0001-6c58e169 | 13 年分区文件 |
| `valuation_daily` | 60 | v0001-85675c7b | 长表（PE TTM/市净率） |
| `index_membership` | 1,200 | v0001-18a53cbf | 2 来源 |
| `fundamentals_pit` | 210 | v0001-2d66bbfa | 公告日非空 0（PIT 不可用） |

- 快照 `snap-20261225-063748249-f7fbb314`，物化 `quant-8c0e1730ffe3-v1.duckdb`（2,633,728 B）；`quant_verify` PASS errors=0。
- BaoStock 预算计数 27 → 29 / 40,000（`adj_factors` 2 次 bridge 调用：raw+hfq）；无 block/冷却绕过。
- `data-lake` 所有版本共 21 个 active Parquet 文件 / 95,785 B；`data/` 归档未变（9,907 条 / errors 0）。

## 3. 门禁

```text
npm test -- --test-reporter=dot → exit 0；tests 539 / pass 539 / fail 0 / skipped 0（约 5.9 s）
npm run api:docs:check          → exit 0
npm run data:docs:check         → exit 0
npm run docs:coverage:check     → exit 0（91 端点 / 1367 字段；mapped 932；外部原始缺口 202）
node tools/academic_data_ops.js check --json → exit 0；ok=true；errors 0；9,907 条
node tools/quant_verify.js --lake-dir data-lake → exit 0；PASS；8 数据集/errors 0
git diff --check                → exit 0
```

## 4. 日志与证据

- 覆盖/来源文档/台账、`docs/quant-lake.md`、`AGENTS.md`、skill、agent README 已同步。
- 实测证据：`reports/evidence/quant-lake-p2-plan-20261225.json`、`quant-lake-p2-sync-20261225.json`、`quant-lake-p2-verify-20261225.json`、`quant-lake-p2-build-20261225.json`、`quant-lake-adjfactors-smoke-20261225.json`、`quant-lake-factor-momentum-20261225.json`、`quant-lake-factor-pit-value-20261225.json`。

## 5. 下一步（仍在已批准方案内）

1. 为 `fundamentals_pit` 补公告日期来源（优先现有 `disclosureSchedule`/`earningsReport`/财务源行字段），验证 PIT 覆盖率后启用 `pit_value` 截面；在覆盖前不改用报告期冒充公告日。
2. A2：对 20 个已有真实 provider 但无归档记录的能力逐项小流量实测/归档（失败保留冷却/错误证据，不绕过）。
3. A3：`indexKline`、`etfHoldingsDetail`、`etfNavHistory` 新能力与 ETF/LHB/finance 派生字段；`etf_daily`/`etf_holdings` 数据集。
4. A4：免 Key 公开源候选矩阵与条款核对；C4：独立性能基准与生产发布/同步另行请示。
