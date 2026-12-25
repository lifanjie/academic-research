# A2：20 个已有真实 provider 能力的归档补齐（2026-12-25，Round 3）

> 目标：把 catalog 中「已有启用真实 provider、但无归档记录」的 20 个能力逐项小流量实测并归档；剩余 7 个无真实源能力登记候选/阻塞。
> 全部写入经受控 `runAggregate` → Aggregator/LocalArchive；每个能力先在临时 `--data-dir` 探针，成功后才写正式 `data/`；每次调用间隔约 1.2 s，遇限流/冷却关键字即停（本轮未触发）。未手改 `data/`、未发布生产、未 `git push`。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 结果：20/20 成功

| 能力 | 来源 | 关键 params | 临时探针行数 | 正式归档行数 |
|---|---|---|---:|---:|
| `sectorFundFlow` | akshare | period=即时, limit=5 | 5 | 5 |
| `fundFlowMinute` | eastmoney_minute | code=sh600519, limit=10 | 10 | 10 |
| `fundFlowBatch` | tencent_fundflow | codes=sh600519,sz000001 | 2 | 2 |
| `institutionalResearchObjects` | akshare | date=20261201, limit=5 | 5 | 5 |
| `institutionRatingSummary` | akshare | limit=5 | 5 | 5 |
| `industryPe` | akshare | symbol=证监会行业分类, date=20261218, limit=10 | 10 | 10 |
| `financeSheet` | akshare | code=sh600519, statement=profit, indicator=按报告期, limit=10 | 10 | 10 |
| `financeRatios` | akshare | code=sh600519, limit=8 | 8 | 8 |
| `etfSize` | akshare | date=20261222, limit=5 | 5 | 5 |
| `etfProfile` | akshare | code=sh510300 | 1 | 1 |
| `etfHoldingsSummary` | akshare | code=sh510300 | 1 | 1 |
| `etfPcf` | akshare | code=sh510300, limit=20 | 20 | 20 |
| `financeIndicator` | akshare | code=sh600519, start_year=2024, limit=5 | 5 | 5 |
| `etfThsSpot` | akshare | limit=5 | 5 | 5 |
| `financeKeyIndicator` | akshare | code=sh600519, indicator=按报告期, limit=20 | 20 | 20 |
| `usKline` | akshare | symbol=AAPL, count=5 | 5 | 5 |
| `futuresKline` | akshare | code=hf_CL, count=5 | 5 | 5 |
| `futuresSpot` | akshare | codes=hf_CL,hf_GC | 2 | 2 |
| `fxSpot` | sina_fx | {} | 2 | 2 |
| `usSpot` | sina_us | codes=usAAPL,usNVDA | 2 | 2 |
| **合计** | — | — | **128** | **128** |

- 分批证据：`reports/evidence/a2-real-backfill-batch1-20261225.json`（10/10，61 行）、`reports/evidence/a2-real-backfill-batch2-20261225.json`（10/10，67 行），含每项 params、耗时、探针/归档错误（均为 null）。
- 所有记录均由 provider 返回真实 open-licensed 数据并带 `authorization_ref`；无 synthetic 记录进入本次归档。

## 2. 剩余 7 个无真实 provider 能力（候选/阻塞，未伪造归档）

`bigOrderQueue`、`bigOrderSplit`、`marketMood`、`newHigh`、`limitReason`、`tailChase`、`northboundSector` — 目前无已启用真实源；其中 `marketMood`/`newHigh` 等可评估从已有 `limitUp`/`brokenBoard`/日线在量化层本地派生（标 `derived`，不冒充官方统计），L2 队列/尾盘/北向分板块等需候选源与条款确认；不得用合成样例填充真实归档。

## 3. 归档与 DuckDB v3 增量结果

- 归档 `check --json`：ok=true、errors 0、warnings 2,722；**120 个能力 / 148 文件 / 30,805 条**（v2 30,752、legacy 53、synthetic provider 契约 127/127）。
- `read_model.js build`：真实增量 `write_mode=incremental`，rows **30,805**，size **46,149,632 B**，build_ms **1,600**，文件 `readmodel-decf647c5a5f52e1-v3.duckdb`（保留旧版文件由 cleanup 清理；`current.json` 已切换）。
- `read_model.js verify`：**PASS checked=371 failures=0 fallbacks=0**（新增 20 个能力使校验查询数从 311 增至 371；约 3.9 s）。
- 证据：`reports/evidence/readmodel-after-a2-20261225.json`、`reports/evidence/readmodel-verify-after-a2-20261225.txt`。

## 4. 量化湖同步

- `quant_sync run --from archive`：trade_calendar/instruments/macro_obs/valuation_daily/index_membership 复用原版本（unchanged）；`fundamentals_pit` 因新增 `financeSheet` 行更新为 **219 行**，新版本 `v0003-3b0763f8`（保留旧版 v1/v2）。
- `quant_build`：快照 `snap-20261225-065724276-3b0763f8`，文件 `quant-5bdacb31b24d-v1.duckdb`（2,633,728 B），8 数据集；`quant_verify` PASS errors=0。
- `fundamentals_pit`：219/219 行有公告日（statement_type=finance/profit）；PIT 视图继续只按 `announcement_date <= as_of` 过滤。
- 证据：`reports/evidence/quant-lake-a2-sync-20261225.json`、`reports/evidence/quant-lake-a2-build-20261225.json`。

## 5. 后续

1. A3：`indexKline`、`etfHoldingsDetail`、`etfNavHistory` 新能力与首批 ETF/LHB/finance 派生字段；ETF 全量历史/回填策略。
2. A4：7 个缺失能力的候选/派生评估与免 Key 公开源条款矩阵（先条款后接入）。
3. 独立性能压测、C4 剩余项；生产发布与 `data-lake/` 同步/备份另行请示。
