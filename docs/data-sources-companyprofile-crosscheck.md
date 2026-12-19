# `companyProfile` 交叉校验：`akshare` ↔ `baostock`（4 字段对齐子集，第 48 轮，2026-12-17/18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 8 轮：在第 47 轮给 BaoStock `companyProfile` 降级备份补上 `industry` 之后，`akshare` 与 `baostock` 在 `code`/`short_name`/`listed_date`/`industry` 4 个字段上口径一致，本轮据此把 **`companyProfile` 从 failover-only 升级为 crosscheck（4 字段对齐子集）**——同时保留 failover `order`（主源失败仍可切换），这是本项目首次将「降级备份」纳入交叉校验的能力。

## 1. 依据（为什么可以对齐）

- 主通道 `akshare`（`stock_profile_cninfo` → `companyProfile`，26 字段）：sh600519 `code=sh600519, short_name=贵州茅台, listed_date=2001-08-27, industry=酒、饮料和精制茶制造业, company_name=贵州茅台酒股份有限公司, market=上交所, ...`。
- 备用 `baostock`（`stock_basic` + 第 47 轮 `stock_industry`，仅 4 字段有值）：sh600519 `code=sh600519, short_name=贵州茅台, listed_date=2001-08-27, industry=酒、饮料和精制茶制造业`；其余 22 字段为 null（`company_name`/`market`/`registered_capital_wan` 等）。
- `SourceRouter.crossCheck` 的 `fields.<cap>`（`allowField` 集合）只比较列出的字段；未列出的字段（含 baostock 的 null）不参与比较，因此不会因 `company_name`/`market` 等 null 触发 `null_mismatch`。比较的 4 个字段在两侧均有值且完全一致（字符串按 trim 后严格相等；`code` 相同；`listed_date` 同为 `2001-08-27`）。

## 2. 变更（仅策略 + 测试；无代码逻辑改动）

| 文件 | 变更 |
|---|---|
| `config/source_policy.json` | `crosscheck.companyProfile = ["akshare","baostock"]`；`fields.companyProfile = ["code","short_name","listed_date","industry"]`；`order.companyProfile = ["akshare","baostock"]` 保留（failover 仍可用）。`crosscheck` 现有 11 个键（quote/kline/finance/tradeCalendar/fundFlow/indexConstituent/dividend/shareholderCount/macro/indexMembership/**companyProfile**）；`fields` 现有 5 个键（indexConstituent/dividend/shareholderCount/indexMembership/**companyProfile**）。**未改** `src/source_router.js` 比较逻辑（`fields` 子集过滤为既有能力，`AGENTS.md` 已记录 `fields.indexMembership`/`fields.dividend` 等先例）。 |
| `test/companyprofile_crosscheck.test.js`（新增，3 项）＋ `package.json` | ① policy 断言：`crosscheck.companyProfile=["akshare","baostock"]`、`fields.companyProfile=["code","short_name","listed_date","industry"]`、`order.companyProfile` 保留；② 用 FakeProvider 模拟 akshare 全字段行与 baostock 仅 4 字段有值（其余 null）行 → `crossCheck` 返回 ok=true、consistent=true、overlap_keys=1、matched_keys=1、compared_fields=4、agreed_fields=4、discrepancies_count=0；③ 把 baostock `industry` 改为「货币金融服务」→ consistent=false、discrepancies_count=1、`discrepancies[0].field="industry"`、reason=`string_mismatch`（显式报差异、不静默覆盖）；已加入 `npm test` 脚本 |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 48 轮段；`AGENTS.md`（source_policy 行 companyProfile 说明、docs 表新增本文件、基线 283）；`.dsh/skills/academic-data-focus/SKILL.md`（第 48 轮更新条目、基线 283）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 283） |

## 3. 验证

- CLI `crosscheck companyProfile --sources akshare,baostock --params '{"code":"sh600519"}' --json` → **exit 0**：`ok=true, consistent=true, overlap_keys=1, compared_fields=4, discrepancies_count=0`（来源 akshare、baostock 均 ok）。
- `npm test` → **283/283 通过**（280 + 新增 companyprofile_crosscheck 3 项）。
- 全量 `healthcheck --write --json`（约 191 秒）→ **exit 1**：`summary={total:21, multi_source:10, consistent:9, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:10, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（已知名称格式差异，唯一不一致项）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(82/328/0)**（本轮 8 源全部成功、无 partial_failures）、indexMembership(300/600/0)、**companyProfile consistent(1/4/0)**；failover_only 10 项 = sector、valuation、news、aShareSpot、announcement、topShareholders、lhb、suspension、earningsForecast、earningsExpress；快照 `reports/healthcheck-20261217T163605-043Z.json`。
- `api:docs:check`、`data:docs:check` → exit 0（生成了文档未变仍通过）；`node tools/academic_data_ops.js check --json` → exit 0、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据，仅策略/测试/巡检变化）。
- 8766 重启后（PID 14384，`/api/health` ok）：`providers=28`；`source_registry.summary={total:36, enabled:28, pending_authorization:7, blocked:0, excluded:1, requested_external:35}`；**`resilience.summary={total:21, crosscheck:10, failover_only:10, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.companyProfile={mode:"crosscheck", order_available:["akshare","baostock"], crosscheck_configured:true, crosscheck_available:["akshare","baostock"]}`；`latest_healthcheck=healthcheck-20261217T163605-043Z.json`（total 21 / multi_source 10 / consistent 9 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 0 / failover_only 10 / single_source 1；companyProfile consistent，overlap_keys 1 / compared_fields 4 / discrepancies_count 0，sources akshare ok rows 1、baostock ok rows 1；macro consistent overlap 82 / compared 328 / disp 0、failed=[]）；`source_breakdown.companyProfile` → akshare 1 / baostock 1（均 open-licensed）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次（batch-20261217T162752093Z-fea298cf，1 条）；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:10, failover_only:10, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- 交叉校验的字段范围仅 `code`/`short_name`/`listed_date`/`industry`（`fields.companyProfile`）；其余 22 字段（含 `company_name`/`market`/`registered_capital_wan` 等）不比较（baostock 为 null）。不是全字段校验。
- 若某只股票 baostock 的 `stock_industry` 失败导致 `industry=null`，交叉校验会对其报 `null_mismatch`（discrepancy），这是符合预期的显式差异（而非静默通过）；主通道或备用通道任一失败时 crossCheck 仍按既有逻辑记录失败源（failover 仍由 `order` 承担）。
- `order.companyProfile=["akshare","baostock"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck`（mode=crosscheck），因此 `failover_only` 由 11→10、`crosscheck` 9→10，总能力数 21 不变。
- 未修改 `src/source_router.js`、Provider、bridge、catalog 字段契约；无新数据写入。

仅为学术研究数据整理，不构成投资建议。
