# 量化数据底座与 DuckDB 优化 · 阶段 1 实施报告（2026-12-25）

> 依据用户批准的四项目标方案执行：ashareapi 字段补齐、个人量化数据源、不可变本地历史、DuckDB 最大化利用。
> 本报告覆盖已完成的阶段 1（覆盖台账 + 读模型 v3 + 量化湖内核 + 真实小样本验证）；阶段 2/3 见 §6。生产未发布。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 阶段结果摘要

| 工作包 | 结果 | 关键证据 |
|---|---|---|
| A1 ashareapi 覆盖台账 | 91 端点 / 1,367 字段全部归类：mapped 932、derived 132、candidate 194、unavailable 8、platform 101；外部原始缺口 202（candidate+unavailable） | `config/ashareapi-coverage.json`；`docs/ashareapi-pro-field-coverage.md`、`docs/coverage-gaps.md`、`docs/source-coverage.md`（自动生成）；`npm run docs:coverage:check` exit 0 |
| C1/C2 DuckDB 读模型 v3 | 类型化列、增量刷新、原子发布、后台归档+导出切 DuckDB、流式导出单流；真实归档 9,907 行/100 能力构建 v3；旧模型 v2 忽略并重建为 v3 | `src/read_model.js`、`src/data_access.js`、`admin/server.js`；`node tools/read_model.js verify` **PASS checked=311 failures=0 fallbacks=0** |
| B1-B3 量化湖内核 | 新增 `data-lake/` 不可变 Parquet 版本 + manifest、`quant.duckdb` 物化只读快照与受限 SQL CLI；`trade_calendar` 31、`instruments` 51、`bars_daily_raw` 5（真实 BaoStock 小样本） | `src/quant_lake.js`、`tools/quant_sync.js`/`quant_verify.js`/`quant_build.js`/`quant_query.js`、`docs/quant-lake.md` |
| 测试 | `npm test` **537 通过 / 0 失败 / 0 跳过**（原 525 + coverage 3 + read_model_v3 3 + quant_lake 6） | 最终测试日志；`test/coverage_docs.test.js`、`test/read_model_v3.test.js`、`test/quant_lake.test.js` |
| 现有归档 | 未手改/未写入 `data/`：`check --json` ok=true、errors 0、warnings 2,722、100 能力 / 127 文件 / 9,907 条、v2 9,854 / legacy 53 | `node tools/academic_data_ops.js check --json`；`data/manifest.json` sha256 `65faa11a…54c3` |

## 2. A1 覆盖台账与文档生成

- 受控源：`config/ashareapi-coverage.json`（313,258 B），从既有只读覆盖报告迁移，保留历史 mapped/note；分类口径：
  - `mapped` 932：必须指向 `src/catalog.js` 中真实存在的 capability.field（生成器逐条校验，0 个无效 target）；
  - `derived` 132：候选派生（ETF 均值/收益/曲线/规模变化、LHB 胜率/席位聚合、finance FCFE/FCFF、macro FormerValue 等）；**未实现验证前不计入 mapped**；
  - `candidate` 194：尚无合规映射/来源的外部原始字段；
  - `unavailable` 8：auction（历史无合规公开源）、dehydrated（版权/未授权）等；
  - `platform` 101：平台自研/非外部数据，不纳入外部缺口。
- 生成器 `tools/generate_coverage_docs.js`（`npm run docs:coverage` / `docs:coverage:check`）：输出覆盖报告、缺口清单、来源覆盖总览与 `docs/coverage-summary.json`；来源总览由配置/策略/许可检查自动生成，消除旧手工 96 能力/37 来源等过期数字；同时修正 `AGENTS.md` 的专题文档链接拼写。
- 测试 `test/coverage_docs.test.js` 3 项通过；`docs:coverage:check` exit 0。

## 3. C1/C2 DuckDB 读模型 v3

- `src/read_model.js`：
  - `MODEL_VERSION=3`；`records/latest_cap/latest_all/cap_counts/facets/meta/source_files` 表；列含 `capability/cap_rank/ord/rec_key/src/authz/dstatus/archived_at_text/search_text/record_json`。
  - **增量刷新**：识别新增 JSONL 尾部（按 manifest 文件 records 与旧 `source_files` 对比），在临时 DB 中复制旧模型 → 只 appender 新行 → SQL 重算受影响能力 `latest_cap` 与 counts、`latest_all`、`facets` → 校验行数/能力计数后原子切 `current.json`；旧版本文件保留直至新指针发布后清理。不满足增量前提（分区顺序异常、行数不符、模型/目录/能力顺序不符、解析错误等）自动回退全量重建。
  - **流式导出**：`openReadModelStream` 用单条 DuckDB 流逐批 `fetchChunk()` 读取，替代每 500 行重复查询；`createExportStream` 优先走 DuckDB 单流，失败/模型过期回退 JSONL 分页；JSONL/CSV 输出与同步导出逐字节一致。
  - 查询语义保持与 `queryArchive` 对齐（filters/latest/order/pagination/facets/total/total_all）；模型过期自动回退 JSONL；未改动公开响应结构，仅在 `meta.read_model` 增加 `version: 3` 与 `write_mode`。
- 接口切换：`admin/server.js` 的 `/api/archive` 改为 `queryArchiveAsync`（DuckDB），`/api/archive/export` 改为 `createExportStream` 流式写出并保留安全头（`no-store`/`nosniff`/`X-Export-*`）；API、MCP、批量、导出原有 DuckDB 路径保持。
- 实测：
  - 本地真实归档构建：`readmodel-cf5ea6a594cc5161-v3.duckdb`，9,907 行，13,643,776 B，全量 build_ms=600；`verify PASS checked=311 failures=0 fallbacks=0 duration_ms≈3,077`。
  - `test/read_model_v3.test.js` 3 项通过：增量刷新 + 强制全量回退 + SQL 等价；DuckDB 单流导出 JSONL/CSV 字节一致 + 截断；后台归档/导出实际走 DuckDB 且安全头保持。
  - 既有 `read_model.test.js`、`read_model_auto.test.js`、`export_stream.test.js`、`admin.test.js`、`etag.test.js`、`http_api.test.js` 全部通过。

## 4. B1-B3 量化不可变湖（Phase 1）

- 新增 `src/quant_lake.js`：版本化不可变 Parquet（zstd）+ 原子 `manifest.json` + 所有历史版本 sha256/字节数/行数校验 + 主键唯一性；拒绝 `synthetic`/缺 `authorization_ref`/许可文件不存在的行。
- 新增 CLI：`tools/quant_sync.js`（`plan`/`run`，`--from archive|provider`、`--datasets`、`--codes/--universe`、`--start/--end`、`--max-requests`、`--resume`、`--dry-run`、`--json`）、`tools/quant_verify.js`、`tools/quant_build.js`、`tools/quant_query.js`（只读单条 SELECT/WITH、拒绝写/外部访问关键字、默认 10,000 行上限）。
- `src/baostock_provider.js` 新增 `fetchDailyHistory(code, {start_date,end_date,adjustflag})`，走同一受控 bridge；保留源单位（volume 股、amount 元、turnover/pct %），显式复权口径（默认 3 不复权），不受 kline count≤100/默认 qfq 限制。
- 真实数据落地（2026-12-25）：
  - `data-lake/`（gitignored）：`trade_calendar` 31 行（v0001-a38b0a68）、`instruments` 51 行（v0001-c8084406），来自只读 `data/` 中开放许可记录；
  - `bars_daily_raw` 5 行（v0001-b2cfcf35）：`sh600519` 2026-12-18~2026-12-24，BaoStock 不复权；BaoStock 预算计数 26→27 / 40,000，无 block；重跑 `--resume` 结果 `fetched_codes=0, skipped_covered=1, added_rows=0, written=false`，零上游请求；
  - `quant_verify` PASS snapshot `snap-20261225-062657672-b2cfcf35`，errors=0；`quant_build` 生成 `quant-831496c7a32d-v1.duckdb`（1,323,008 B）；`quant_query` 查询 bars/trade_calendar 返回正确 5/31 行；只读/禁写/禁外部读取测试通过。
- 测试 `test/quant_lake.test.js` 6 项通过：版本不可变/幂等/篡改 fail-closed；provenance 拒绝；DuckDB 物化与受限 SQL；archive 抽取 + fake provider 续传/覆盖；CLI 全链路；BaoStock `fetchDailyHistory` 单测。
- 证据：`reports/evidence/quant-lake-archive-sync-20261225.json`、`quant-lake-baostock-smoke-20261225.json`、`quant-lake-baostock-resume-20261225.json`、`quant-lake-verify-20261225.json`、`quant-lake-build-20261225.json`、`quant-lake-query-bars-20261225.json`（reports 已 gitignore）。

## 5. 最终门禁（2026-12-25）

```text
npm test -- --test-reporter=dot  → exit 0；tests 537 / pass 537 / fail 0 / skipped 0
npm run api:docs:check           → exit 0
npm run data:docs:check          → exit 0
npm run docs:coverage:check      → exit 0（91 端点 / 1367 字段；mapped 932；外部原始缺口 202）
node tools/academic_data_ops.js check --json → exit 0；ok=true；errors 0；warnings 2722；100 能力 / 127 文件 / 9907 条；v2 9854 / legacy 53
node tools/read_model.js verify  → exit 0；PASS checked=311 failures=0 fallbacks=0
node tools/quant_verify.js --lake-dir data-lake → exit 0；PASS；errors=0
git diff --check                 → exit 0
```

- 生产未发布（需另行明确指令）；不涉及 `git push`；`data/` 未写入；`data-lake/` 已忽略不入 git。
- 阶段 1 变更随独立提交入库（提交哈希见最终汇报/`git log`）。

## 6. 尚未完成（阶段 2/3，继续在已批准方案内推进）

1. A2：20 个已有真实 provider 但无归档记录的能力逐项小流量实测/归档（失败留冷却/错误证据，不绕过）；7 个仅 synthetic/无真实源能力候选/阻塞台账。
2. A3：`indexKline`、`etfHoldingsDetail`、`etfNavHistory` 新能力与首批 ETF/LHB/finance 派生字段，覆盖台账/文档/测试同步；ETF 全市场/全历史批量和量化因子 SQL 尚未实施。
3. 量化湖 Phase 2 数据集：`adj_factors`、`valuation_daily`、`fundamentals_pit`（缺公告日不进 PIT 视图）、`index_membership`、`etf_daily`/`etf_holdings`、`macro_obs` vintage、事件/资金 mart；指数/行业估值与外部免 Key 源评估（许可闸门）。
4. C3/C4 深化：独立性能压测脚本与基准报告、更多 DuckDB 读模型索引/资源参数验证、生产发布与 `data-lake/` 备份/同步方案（需用户另行确认）。
