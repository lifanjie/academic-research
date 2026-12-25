# 量化数据底座 · 最终验收报告（2026-12-25）

> 范围：按已批准方案的已实施部分做最终验收与留证。生产发布未执行（按约定需用户另行明确请示）；本报告不代表全部 ashareapi 字段均已补齐。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 验收结论

| 方案目标 | 状态 | 最终证据 |
|---|---|---|
| ashareapi 覆盖台账与生成文档 | **完成**：91 端点 / 1,367 字段全部分类；mapped 932 / derived 132 / candidate 194 / unavailable 8 / platform 101；外部原始缺口 202 已显式留账 | `config/ashareapi-coverage.json`、`docs/ashareapi-pro-field-coverage.md`、`docs/coverage-gaps.md`、`docs/source-coverage.md`、`docs/coverage-summary.json`；`docs:coverage:check` exit 0 |
| 字段/能力补齐（阶段 2 已执行部分） | **完成并验证**：新增 `indexKline`、`etfHoldingsDetail`、`etfNavHistory`（catalog 127→130）；为 20 个已有真实 provider 无归档能力补齐真实归档；`disclosureSchedule` 4 个报告期补齐并使 PIT 公告日覆盖 0/210→219/219 | `docs/quant-a3-capabilities-20261225.md`、`docs/quant-a2-backfill-20261225.md`、`docs/quant-pit-announcement-backfill-20261225.md`、`docs/quant-etf-full-backfill-20261225.md` |
| 个人量化数据源与不可变本地历史湖 | **完成（参考数据集层）**：`data-lake/` 版本化 Parquet + manifest + 物化 `quant.duckdb`；11 数据集；真实数据与口径/限制记录完整 | `src/quant_lake.js`、`tools/quant_*.js`、`docs/quant-lake.md`、`docs/quant-etf-lake-20261225.md`、`docs/quant-etf-full-backfill-20261225.md` |
| DuckDB 读模型 v3 / 流式查询 / 量化分析层 | **完成**：v3 类型化模型、真实增量与全量回退、原子发布、动态模型过期回退、DuckDB 单流导出替代分页、admin 归档/导出切 DuckDB、量化只读 SQL CLI 与因子示例 | `src/read_model.js`、`src/data_access.js`、`admin/server.js`、`docs/quant-lake.md`、`sql/factors/` |
| 验证与证据 | **完成**：最终门禁全绿；10 个本地提交（`0e74850` … `7191ec1`）与本地报告/JSON 证据 | 本报告 §2/§3 |
| 免 Key 候选源/派生评估 | **完成评估台账，接入未获批**：3 个外部候选全部 `authorization=null`、`enabled=false`、`license_status=unverified`；7 个无真实源能力登记派生状态；未抓取、未接入 | `config/public-source-candidates.json`、`docs/public-source-candidates.md`、`docs/quant-benchmark-candidates-20261225.md` |
| 生产发布 / `data-lake/` 同步 | **未执行（按约定待另行请示）** | 生产仍为之前版本；未执行 `git push` |

## 2. 最终状态（本轮实测）

- `npm test -- --test-reporter=dot`：exit 0，**542 通过 / 0 失败 / 0 跳过**（约 6.2 s）。
- `npm run api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check`：全部 exit 0。
- `node tools/academic_data_ops.js check --json`：exit 0；`ok=true`、errors 0、warnings **2,737**（append-only 重复快照告警，非损坏）；归档 **123 能力 / 152 文件 / 31,195 条**；结构 v2 31,142 / legacy 53；provider 契约 130 能力通过。
- `node tools/read_model.js verify`：exit 0，**PASS checked=380 failures=0 fallbacks=0**（约 3.9 s）；当前模型 v3：31,195 行，46,936,064 B，`readmodel-c792e12b8fc10c9c-v3.duckdb`；最近一次构建为真实增量 `write_mode=incremental`，build_ms=1,460。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，**PASS errors=0**；快照 `snap-20261225-073128507-b4633034`，物化 `quant-6b395d12b889-v1.duckdb`（3,420,160 B）；**11 数据集**：
  - `instruments` 51、`trade_calendar` 31、`bars_daily_raw` 5、`adj_factors` 5、`macro_obs` 2,020、`valuation_daily` 60、`index_membership` 1,200、`etf_daily` 55、`etf_holdings` 300、`index_daily` 5、`fundamentals_pit` 219。
  - `fundamentals_pit` 219/219 行有公告日；`etf_daily` 55/55 个交易日有同日 NAV 与折溢价；`etf_holdings` 300 个证券、权重合计 100.0%（快照观测日 2026-12-25）。
- 最终只读基准（`reports/evidence/quant-benchmark-final-20261225.json`）：9 条查询 × 20 次（各 1 warmup）；单进程顺序中位合计 **213.66 ms**（`etf_nav_premium` 返回 55 行，median 22.64 ms；`etf_holdings_top20` 20 行，23.40 ms；`wide_rows_500` 28.28 ms）。属于微基准，不是并发 SLA。
- `git diff --check` exit 0；最终工作区干净（本报告提交后）。

## 3. 交付物索引

- 阶段报告：`docs/quant-phase1-report-20261225.md`、`docs/quant-phase2-progress-20261225.md`、`docs/quant-pit-announcement-backfill-20261225.md`、`docs/quant-a2-backfill-20261225.md`、`docs/quant-a3-capabilities-20261225.md`、`docs/quant-etf-lake-20261225.md`、`docs/quant-benchmark-candidates-20261225.md`、`docs/quant-etf-full-backfill-20261225.md`。
- 主要工具：`tools/generate_coverage_docs.js`、`tools/quant_sync.js`、`tools/quant_verify.js`、`tools/quant_build.js`、`tools/quant_query.js`、`tools/quant_benchmark.js`、`tools/generate_candidate_docs.js`。
- 主要测试：`test/coverage_docs.test.js`、`test/read_model_v3.test.js`、`test/quant_lake.test.js`、`test/source_candidates.test.js` 及既有全量测试。
- 因子 SQL 示例：`sql/factors/momentum.sql`、`sql/factors/pit_value.sql`、`sql/factors/README.md`。
- 提交顺序（本地，未 push）：`0e74850` → `5abbb4e` → `610acbf` → `49d4cc1` → `6fa39a3` → `eb197ba` → `28aa22e` → `7191ec1`。

## 4. 残余缺口与后续决策（不冒充已完成）

1. **字段覆盖**：覆盖台账中 derived 132 为待实现/待验证候选，candidate 194 + unavailable 8 为外部原始缺口；本报告不声称全部 ashareapi 字段已补齐。可继续对可验证派生字段逐项定义公式、加测试并登记；需要新授权源的字段保持未接入。
2. **7 个无真实 provider 能力**：`marketMood`/`newHigh` 需先定公式；`limitReason` 需核对 `limitUp.reason`；`bigOrderQueue`/`bigOrderSplit`/`tailChase`/`northboundSector` 需合规授权源；均未用合成/近似数据冒充真实归档。
3. **候选外部源**：`sec_edgar_xbrl`、`cftc_cot`、`nasdaq_trader_short_interest` 均需核对条款、留存 `licenses/<id>/` 原文并经用户确认，当前保持未授权/未接入；已排除源不重新启用。
4. **样本范围**：量化湖为参考数据集层样本（如 sh510300 55 个交易日、sh600519 少量日线、4 个报告期披露日程、300 只证券篮子）；全市场/全历史回填需另按预算与授权分批执行，不能把样本外推为全市场覆盖。
5. **生产发布**：未 `git push`、未部署新代码、未同步 `data/` 或 `data-lake/`；需用户明确请示后按 `docs/aliyun-production-release.md` 执行发布门禁、生产读模型 build/verify、双服务与冒烟。
