# `suspension`（停牌）交叉校验：`akshare` ↔ `baostock`（2 个键字段；固定 date+code 取样；第 55 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 15 轮：`suspension`（停牌，主键 `date|code`，9 字段）已有 `order.suspension=["akshare","baostock"]`（failover-only；BaoStock 为第 44 轮新增的降级备份：`query_history_k_data_plus` 日线 `tradestatus=0` 推导停牌交易日，仅 `date`/`code` 有值）。本轮把 **`suspension` 从 failover-only 升级为 crosscheck**：在 `params.suspension={"date":"2026-12-17","code":"sh600180"}` 固定取样下，比较两侧唯一都有值的 2 个键字段 `date`/`code`；主通道 akshare 当日返回全市场停牌清单（6 行，含 sh600180），BaoStock 只返回该股票当日的停牌行（1 行）。

## 1. 依据（口径与对齐）

- 主通道 `akshare` `_fetchSuspension(p)`：`date`（可选，默认当日；忽略 `code`）；`stock_tfp_em(date)` 返回当日全部停牌股票。实测 `date=2026-12-17` → 6 行：`sh600180 *ST瑞茂`（suspend_date 2026-12-15、连续停牌、刊登重要公告、上交所风险警示板）、`sh603183 建研院`、`sh603213 镇洋发展`、`sh603359 *ST东珠`、`sh688311 盟升电子`、`sz301611 珂玛科技`。
- 备用 `baostock` `_fetchSuspension(p)`：`code`（默认 sh600519）、`date`（单日，YYYY-MM-DD）或 `start_date`/`end_date`（窗口；默认近 30 天）；`query_history_k_data_plus(code, ..., fields含tradestatus)` → `tradestatus=0` 的交易日。实测 `{date:"2026-12-17", code:"sh600180"}` → 1 行：`date=2026-12-17, code=sh600180`，`name`/`suspend_date`/`suspend_until`/`suspend_period`/`suspend_reason`/`market`/`expected_resume_date` 均 null（7 字段）。
- 对齐：主键 `date|code` = `2026-12-17|sh600180` 重叠 1 键（主通道其余 5 只停牌股 BaoStock 未返回 → 仅一侧存在，不计差异）；比较字段 `date`、`code` 严格相等（2 字段）；其余 7 字段 BaoStock 为 null、不列入 `fields.suspension`、不参与比较。**性质**：这是“同一股票同一日两源都标记为停牌”的一致性校验；由于仅键字段可比，若日期或代码不一致，key 不同 → 无重叠键（`overlap_keys=0`、`consistent=null`、healthcheck `no_overlap`），**不会**产生 field discrepancy（不静默通过，但也不是“不一致”判定）。

## 2. 变更（策略 + 测试 + 文档；无代码/Provider/bridge 改动、无新数据写入）

| 文件 | 变更 |
|---|---|
| `config/source_policy.json` | 新增 `crosscheck.suspension=["akshare","baostock"]`、`fields.suspension=["date","code"]`、`params.suspension={"date":"2026-12-17","code":"sh600180"}`（`params` 现含 macro、earningsExpress、earningsForecast、lhb、aShareSpot、suspension 六项）；`order.suspension=["akshare","baostock"]` 保留。`crosscheck` 现 18 键、`fields` 现 12 键；未改 `src/source_router.js` 比较逻辑/容差；未改 Provider/bridge/catalog |
| `test/suspension_crosscheck.test.js`（新增，3 项）＋ `package.json` | ① policy 断言：crosscheck.suspension、fields ["date","code"]、params {date:"2026-12-17",code:"sh600180"}、order 保留、equivalents undefined；② FakeProvider：akshare 6 行（含 sh600180 全字段 + 其余 5 只）+ baostock 1 行（仅 date/code）→ crossCheck("suspension", policy.params.suspension) → ok=true、consistent=true、overlap_keys=1、matched_keys=1、compared_fields=2、agreed_fields=2、discrepancies_count=0（主通道其余 5 行与备用 null 字段不计差异）；③ baostock 日期改 2026-12-16 → overlap_keys=0、consistent=null（no_overlap，不是静默通过）；已加入 `npm test` 脚本 |
| `test/baostock_suspension.test.js` | 既有 policy 用例（failover-only / no crosscheck）按新事实更新：crosscheck.suspension=["akshare","baostock"]、fields.suspension=["date","code"]、params.suspension={date:"2026-12-17",code:"sh600180"}、order 保留、equivalents undefined；未删其他断言 |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 55 轮段；`AGENTS.md`（baostock_provider 行 suspension、data_sources 行 baostock suspension、source_policy 行 suspension crosscheck+fields+params 与 params 六项、§3 启用列表 BaoStock suspension、docs 表新增本文件与补回 `docs/public-data-sources.md` 行、基线 305）；`.dsh/skills/academic-data-focus/SKILL.md`（第 55 轮更新条目、基线 305）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 305） |

未新增来源/能力（providers 28、配置来源 36 / 启用 28、baostock 仍 11 能力）；未改 catalog 字段契约；本轮未追加归档数据。

## 3. 验证

- 真实取数对照：`fetch suspension --sources akshare --params '{"date":"20261217"}'` → 6 行（sh600180 等）；`fetch suspension --sources baostock --params '{"date":"2026-12-17","code":"sh600180"}'` → 1 行（date 2026-12-17、code sh600180，其余 null）。
- CLI `crosscheck suspension --json`（无显式 params → 使用 policy.params.suspension）→ **exit 0**：`ok=true, consistent=true, overlap_keys=1, matched_keys=1, compared_fields=2, agreed_fields=2, discrepancies_count=0, fields_only_one_source=0`；sources：akshare ok rows **6**、baostock ok rows **1**。
- `npm test` → **305/305 通过**（302 + 新增 3；更新既有 policy 断言 1 处后全部通过）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（约 217 秒）→ **exit 1**：`summary={total:21, multi_source:17, consistent:16, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:3, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项，已知名称格式差异）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(82/328/0)**（本轮 8 源全部成功、partial_failures=0）、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、aShareSpot(1/10/0)、**suspension consistent(1/2/0)**（akshare ok rows 6、baostock ok rows 1）；failover_only 3 项 = sector、news、announcement；快照 `reports/healthcheck-20261217T174614-972Z.json`。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据）。
- `sources --json` → total 36 / enabled 28 / pending_authorization 7 / excluded 1 / requested_external 35（不变）。
- 8766 重启后（PID 18500，`/api/health` ok）：`providers=28`；`source_registry.summary` 同上；**`resilience.summary={total:21, crosscheck:17, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.policy.params={macro:{limit:60}, earningsExpress:{report_date:"20260930", code:"sh688235", limit:50}, earningsForecast:{report_date:"20260930", code:"sh688827", limit:50}, lhb:{date:"2026-12-17"}, aShareSpot:{code:"sh600519"}, suspension:{date:"2026-12-17", code:"sh600180"}}`；`resilience.suspension={mode:"crosscheck", order_available:["akshare","baostock"], crosscheck_configured:true, crosscheck_available:["akshare","baostock"]}`；`resilience.aShareSpot` 仍 crosscheck；`latest_healthcheck=healthcheck-20261217T174614-972Z.json`（total 21 / multi_source 17 / consistent 16 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 0 / failover_only 3 / single_source 1；suspension consistent overlap_keys 1 / compared_fields 2 / discrepancies_count 0，sources akshare ok rows 6、baostock ok rows 1；macro consistent overlap 82 / compared 328 / disc 0、failed=[]）；`source_breakdown.suspension` → akshare 6（latest 6）/ baostock 3（latest 3）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:17, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- 交叉校验只比较 `date`/`code` 2 个键字段；BaoStock 备份的其余 7 字段（name/suspend_date/suspend_until/suspend_period/suspend_reason/market/expected_resume_date）为 null 不参与比较；因此只能验证“该股票在该日两源均标记为停牌”，不能核对停牌原因/期限/复牌日等（这些字段仅主通道有）。
- **无 field discrepancy 能力**：因比较字段即键字段，日期/代码不同会导致无重叠键（`overlap_keys=0`、`consistent=null`、healthcheck `no_overlap`）而不是 `number_mismatch`/`string_mismatch`；测试已覆盖该行为，属显式未通过而非静默通过。
- **固定取样** `params.suspension={"date":"2026-12-17","code":"sh600180"}`：主通道按 date 返回当日全部停牌（忽略 code），BaoStock 按 code+date 返回单只；换日期/股票需 `--params '{"date":"2026-12-17","code":"sh600180"}'` 显式指定（日期须为真实交易日；BaoStock 需 YYYY-MM-DD）。历史日期主通道可能无数据（返回空或 NO_DATA）→ 无重叠键。
- `order.suspension=["akshare","baostock"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck` → failover_only 4→3、crosscheck 16→17，总能力数 21 不变；`single_source` 仍仅 `fundFlow`；`equivalents` 1 能力/8 组不变。

仅为学术研究数据整理，不构成投资建议。
