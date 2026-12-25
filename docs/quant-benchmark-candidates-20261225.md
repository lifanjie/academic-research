# 量化读模型基准与免 Key 候选/派生评估（2026-12-25，Round 6）

> 目标：为个人量化 DuckDB 读路径留下可复现基准；为剩余 7 个无真实源能力与免 Key 公开源建立受控候选台账（全部未授权、未接入、未抓取）。
> 未发布生产、未 `git push`；仅为学术研究数据整理，不构成投资建议。

## 1. 量化 DuckDB 只读基准

- 工具：`tools/quant_benchmark.js`（`npm run quant:benchmark`），仅调用 `queryQuantDb` 只读快照，不访问上游、不写 `data/` 或 `data-lake/`。
- 配置：`--lake-dir data-lake --runs 20`；每条查询先 1 次 warmup（不计入），再顺序执行 20 次；统计 min/median/p95/mean（含 JS 包装与行物化）。
- 快照：`snap-20261225-072049925-c7491885`（11 数据集，`quant-24eb04799474-v1.duckdb` 3,420,160 B）。
- 结果（`reports/evidence/quant-benchmark-20261225.json`）：

| 查询 | 返回行数 | median ms | p95 ms |
|---|---:|---:|---:|
| `macro_count` | 1 | 24.00 | 26.02 |
| `macro_group_source` | 17 | 23.34 | 25.05 |
| `macro_filter_count` | 1 | 22.09 | 23.04 |
| `valuation_group_indicator` | 1 | 23.12 | 26.06 |
| `fundamentals_pit_count` | 1 | 22.09 | 22.95 |
| `etf_nav_premium` | 5 | 22.40 | 23.03 |
| `etf_holdings_top20` | 10 | 23.06 | 27.82 |
| `index_daily_5` | 5 | 23.50 | 24.19 |
| `wide_rows_500` | 500 | 28.01 | 32.52 |

- 9 条查询各自 median 合计 **211.61 ms**。当前 `queryQuantDb` 每次调用都会新建只读 DuckDB 连接并做权限/查询校验，~22 ms 基础开销占主导；这是单进程顺序微基准，**不是并发压测或生产 SLA**。后续优化候选：批量/复用连接、预编译、按查询类型减少包装开销；优化前应保留此基线对比。

## 2. 免 Key 公开源候选与本地派生评估（A4）

- 受控台账：`config/public-source-candidates.json`；生成文档：`docs/public-source-candidates.md`（`npm run docs:candidates` / `docs:candidates:check`）。
- 外部候选（3 个）——**全部 `license_status=unverified`、`authorization=null`、`enabled=false`、`status=candidate_license_review`，未发起任何上游请求**：
  1. `sec_edgar_xbrl`：SEC EDGAR companyfacts/XBRL（美股财务/披露，官方公开端点；需核对 fair-access、限速、缓存/再分发边界）；
  2. `cftc_cot`：CFTC Commitments of Traders（期货/期权持仓周报；需核对公布延迟/修订/免责）；
  3. `nasdaq_trader_short_interest`：Nasdaq Trader short interest / symbol lists（美股结算空头持仓与证券主数据；需核对发布日/再分发条款）。
- 7 个无真实源能力的 `local_derivations` 状态（未实现前不计入 mapped）：
  - `needs_definition`：`marketMood`、`newHigh`（公式/历史窗口/口径未定义，当前归档不足以全市场派生）；
  - `needs_field_check`：`limitReason`（先核对 `limitUp.reason` 是否已覆盖）；
  - `blocked_no_licensed_source`：`bigOrderQueue`、`bigOrderSplit`、`tailChase`、`northboundSector`（需要合规授权/逐笔或交易所披露源，不能以合成或近似替代冒充）。
- 约束：未完成条款核验、`licenses/<id>/` 原文留存与用户确认前，不实现 provider、不抓取、不写 `data/` 或 `data-lake/`，不重新启用已排除源。

## 3. 最终门禁

- `npm test -- --test-reporter=dot`：exit 0，**542 通过 / 0 失败 / 0 跳过**（约 6.2 s；541 + `source_candidates` 1）。
- `api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check`：全部 exit 0。
- `node tools/academic_data_ops.js check --json`：exit 0，ok=true、errors 0、warnings 2,722；归档 123 能力 / 152 文件 / 30,835 条；v2 30,782 / legacy 53；provider_ok=true。
- `node tools/read_model.js verify`：exit 0，PASS checked=380 failures=0 fallbacks=0（约 3.9 s）。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，PASS errors=0（11 数据集）。
- `git diff --check`：exit 0。

## 4. 证据与后续

- 基准证据：`reports/evidence/quant-benchmark-20261225.json`；候选配置/文档/测试：`config/public-source-candidates.json`、`docs/public-source-candidates.md`、`test/source_candidates.test.js`。
- 后续：按候选审查清单逐项核验条款并请用户确认（未确认前不启用）；为 `marketMood`/`newHigh`/`limitReason` 定义公式或核对字段后按 derived 流程实施；将已可计算的 ETF/LHB/finance 派生字段登记到覆盖台账并测试；生产发布与 `data-lake/` 同步/备份另行请示。
