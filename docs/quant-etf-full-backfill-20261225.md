# ETF 净值与申赎篮子全量样本补齐（2026-12-25，Round 7）

> 目标：把已有 `etfNavHistory` / `etfHoldingsDetail` 能力的单只 ETF 样本从 5 日/前 10 权重扩展到更完整的本地样本，提升个人量化折溢价与篮子权重数据的可用性；使用受控聚合，不手改 `data/`、不发布生产、不 `git push`。
> 仅为学术研究数据整理，不构成投资建议；PCF 篮子基于最新价与汇率估算，不是基金定期报告持仓。

## 1. 真实刷新（临时探针 → 受控正式归档）

证据：`reports/evidence/etf-full-basket-nav-refresh-20261225.json`。

| 能力 | 参数 | 临时探针行数 | 正式归档行数 | 耗时 |
|---|---|---:|---:|---:|
| `etfNavHistory` | code=sh510300, limit=60 | 60 | 60 | ~3.6 s |
| `etfHoldingsDetail` | code=sh510300, limit=300 | 300 | 300 | ~12.6 s |

- 两次探针与正式归档均成功（`probe_error`/`archive_error` 为空）；未修改 provider 或 bridge。
- 归档 `check --json`：ok=true、errors 0、**warnings 2,737**（较前 +15 为刷新造成的 append-only 重复快照告警，非错误）；**123 能力 / 152 文件 / 31,195 条**；v2 31,142 / legacy 53。

## 2. 量化湖更新

- `quant_sync run --from archive`（证据 `reports/evidence/quant-lake-etf-full-sync-20261225.json`）：
  - `etf_daily`：55 行，新版本 `v0002-2c4b6204`（保留 v1）；
  - `etf_holdings`：**300 行**，新版本 `v0002-b4633034`（保留 v1 的 10 行快照版本；新归档中同一 snapshot_date 的 top10 行由最新归档覆盖，合并为完整 300 行）；
  - 其余 9 数据集 unchanged。
- `quant_build`（证据 `reports/evidence/quant-lake-etf-full-build-20261225.json`）：
  - 快照 `snap-20261225-073128507-b4633034`，物化 `quant-6b395d12b889-v1.duckdb`（3,420,160 B），11 数据集；`quant_verify` PASS errors=0。
- 实查：
  - `etf_daily`：sh510300 55 个交易日（2026-10-09~2026-12-24），**nav_days=55、premium_days=55**（原仅 5 天同日净值/折溢价）；派生口径 `(close/unit_nav - 1) × 100`（保留 6 位）。最后 5 个交易日示例：2026-12-18 +0.211333%、12-21 -0.03197%、12-22 -0.069396%、12-23 -0.104811%、12-24 -0.032441%。
  - `etf_holdings`：sh510300 **300 行 / 300 个证券，weight_sum=100.0%**，max_weight=4.3110%（原 top10 样本权重合计 21.7527%）；snapshot_date=2026-12-25（归档观测日）。

## 3. 读模型与门禁

- 归档新增 360 条后 `read_model.js build` 真实增量刷新：`write_mode=incremental`，rows **31,195**，size **46,936,064 B**，build_ms **1,460**，文件 `readmodel-c792e12b8fc10c9c-v3.duckdb`；`read_model.js verify` → **PASS checked=380 failures=0 fallbacks=0**（约 4.0 s）。
- 证据：`reports/evidence/readmodel-after-etf-full-20261225.json`、`reports/evidence/readmodel-verify-after-etf-full-20261225.txt`。
- `npm test -- --test-reporter=dot`：exit 0，**542 通过 / 0 失败 / 0 跳过**（约 5.9 s；本轮数据刷新未新增代码测试）。
- `api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check`：全部 exit 0。
- `node tools/academic_data_ops.js check --json`：ok=true、errors 0、warnings 2,737、31,195 条 / 152 文件 / 123 能力 / v2 31,142 / legacy 53。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，PASS errors=0。
- `git diff --check`：exit 0。

## 4. 后续

- 折溢价因子示例可基于 `etf_daily.premium_discount_pct` 扩展；未来可加入分位数/均值回归研究 SQL（需先定义窗口与样本外验证，不承诺收益）。
- 候选源/派生台账仍需用户确认与条款核验（见 `docs/public-source-candidates.md`）；生产发布与 `data-lake/` 同步/备份另行请示。
