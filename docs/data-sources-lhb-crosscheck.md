# `lhb`（龙虎榜）交叉校验：`akshare` ↔ `akshare_lhb_sina`（4 对齐字段；固定日期取样；第 52 轮，2026-12-17/18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 12 轮：`lhb`（龙虎榜，主键 `date|code`）已有 `order.lhb=["akshare","akshare_lhb_sina"]`（failover-only；`akshare_lhb_sina` 为第 43 轮新增的新浪财经备用频道 `stock_lhb_detail_daily_sina(date)`）。本轮把 **`lhb` 从 failover-only 升级为 crosscheck**：只比较两侧都能对齐的 4 个字段 `date`/`code`/`name`/`close`，并用 `params.lhb={"date":"2026-12-17"}` 固定交叉校验/巡检的取样交易日。这是首个**新浪备用频道**被纳入交叉校验的能力（此前 crosscheck 14 项中仅 companyProfile/valuation/earningsExpress/earningsForecast 是 BaoStock 降级备份，其余为多源对齐）。

## 1. 依据（口径与对齐）

- 主通道 `akshare` `_fetchLhb(p)`：返回东财龙虎榜行（主键 `date|code`；字段含 date/code/name/reason/net_buy，以及接口额外返回的 close/pct_change/lhb_buy/lhb_sell/lhb_amount/market_amount/net_buy_ratio/amount_ratio/turnover_rate/float_market_cap/interpret/after_1d 等）。**不带 date 时**实测返回 200 行、跨 3 个交易日（2026-12-15..2026-12-17），唯一键 169 个；带 `date=2026-12-17` 时返回 74 行（同一股票可因多个原因/多榜出现重复键）。
- 备用 `akshare_lhb_sina`（新浪财经 `stock_lhb_detail_daily_sina(date)`）：按单日返回上榜个股 date/code/name/reason(指标)/close，其余字段 null。默认最新交易日 2026-12-17 → 71 行（唯一键 71）。
- 对齐比较（2026-12-17，主通道窗口与新浪行按 `date|code` 取键）：两侧均有的共同键中 `name` 不一致 0、`close` 不一致 0（数值容差内）；`reason` 文案东财 vs 新浪 **完全不同**（如东财 `"当日换手率达到20%的前5只股票"` vs 新浪 `"换手率达20%的证券"`；`reason=null` 的行如 *ST田野 亦然），71/71 均不同 → **reason 不参与比较**；`net_buy`/`lhb_buy`/`lhb_sell`/`amount_ratio`/`turnover_rate`/`interpret` 等新浪为 null → 不参与比较。
- **为何固定 date**：主通道默认不带 date 返回 200 行窗口跨 3 个交易日，窗口内最新日股票只是其中一部分 → 与新浪最新日 71 键的交集（60）会随窗口漂移甚至可能为 0；`params.lhb={"date":"2026-12-17"}` 让两源都取同一交易日：主通道 74 行、新浪 71 行、overlap 60 键（新浪其余 11 键不在主通道当日 74 行内；仅一侧存在的键不计差异），结果稳定可复现。实测交叉校验后未发现差异（discrepancies_count=0）。

## 2. 变更（策略 + 测试 + 文档；无代码/Provider/bridge 改动、无新数据写入）

| 文件 | 变更 |
|---|---|
| `config/source_policy.json` | 新增 `crosscheck.lhb=["akshare","akshare_lhb_sina"]`、`fields.lhb=["date","code","name","close"]`、`params.lhb={"date":"2026-12-17"}`（`params` 现含 macro、earningsExpress、earningsForecast、lhb）；`order.lhb=["akshare","akshare_lhb_sina"]` 保留。`crosscheck` 现 15 键、`fields` 现 9 键；未改 `src/source_router.js` 比较逻辑/容差；未改 Provider/bridge/catalog |
| `test/lhb_crosscheck.test.js`（新增，3 项）＋ `package.json` | ① policy 断言：crosscheck.lhb、fields.lhb 4 字段、order.lhb 保留、params.lhb={date:"2026-12-17"}、equivalents.lhb undefined；② FakeProvider（akshare 3 行：*ST田野/菊乐股份 + 主通道独有 sh600519；新浪 2 行：date/code/name/close + reason 文案与东财不同、其余字段 null）→ crossCheck("lhb", {}) → ok=true、consistent=true、overlap_keys=2、matched_keys=2、compared_fields=8、agreed_fields=8、discrepancies_count=0（reason 文案不同与新浪 null 字段不触发差异、主通道独有行不计差异）；③ close 改 0.54 → consistent=false、1 discrepancy、field=`close`、reason=`number_mismatch`；name 改 `*ST田野A` → field=`name`、reason=`string_mismatch`；已加入 `npm test` 脚本 |
| `test/akshare_lhb_sina.test.js` | 既有 policy 用例「failover-only（order akshare -> backup; no crosscheck）」按新事实更新：crosscheck.lhb=["akshare","akshare_lhb_sina"]、fields.lhb=["date","code","name","close"]、params.lhb={date:"2026-12-17"}、order 保留、equivalents.lhb undefined；未删除其他断言 |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 52 轮段；`AGENTS.md`（source_policy 行 lhb crosscheck+fields+params、§3 启用列表新浪龙虎榜、docs 表新增本文件、基线 295）；`.dsh/skills/academic-data-focus/SKILL.md`（第 52 轮更新条目、基线 295）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 295） |

未新增来源/能力（providers 28、配置来源 36 / 启用 28、akshare_lhb_sina 仍仅 lhb 能力）；未改 catalog 字段契约；本轮未追加归档数据。

## 3. 验证

- 只读对照（两源 fetch，2026-12-17）：主通道默认 200 行/唯一键 169（跨 2026-12-15..17）、新浪 71 行（全部 2026-12-17）；共同键 name 不一致 0、close 不一致 0、reason 不同 71/71。固定 `date=2026-12-17` 后：主通道 74 行、新浪 71 行，overlap 60 键。
- CLI `crosscheck lhb --json`（无显式 params → 使用 policy.params.lhb={date:"2026-12-17"}）→ **exit 0**：`ok=true, consistent=true, overlap_keys=60, matched_keys=60, compared_fields=240, agreed_fields=240, discrepancies_count=0`；sources：akshare ok rows **74**、akshare_lhb_sina ok rows **71**。显式 `--params '{"date":"2026-12-17"}'` 结果相同（60/240/0）。
- `npm test` → **295/295 通过**（292 + 新增 3；更新既有 policy 断言 2 处后全部通过）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（固定日期后重跑约 215 秒）→ **exit 1**：`summary={total:21, multi_source:14, consistent:13, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:6, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项，已知名称格式差异）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(56/224/0)**（本轮 `ecb:ECB_TIMEOUT` → partial_failures=1，其余 7 源一致）、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、**lhb consistent(60/240/0)**（akshare ok rows 74、akshare_lhb_sina ok rows 71）；failover_only 6 项 = sector、news、aShareSpot、announcement、topShareholders、suspension；快照 `reports/healthcheck-20261217T171849-544Z.json`（此前默认窗口快照 `healthcheck-20261217T171242-403Z.json` 亦为 lhb consistent(60/240/0)，akshare rows 200）。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据）。
- `sources --json` → total 36 / enabled 28 / pending_authorization 7 / excluded 1 / requested_external 35（不变）。
- 8766 重启后（PID 6956，`/api/health` ok）：`providers=28`；`source_registry.summary` 同上；**`resilience.summary={total:21, crosscheck:14, failover_only:6, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.policy.params={macro:{limit:60}, earningsExpress:{report_date:"20260930", code:"sh688235", limit:50}, earningsForecast:{report_date:"20260930", code:"sh688827", limit:50}, lhb:{date:"2026-12-17"}}`；`resilience.lhb={mode:"crosscheck", order_available:["akshare","akshare_lhb_sina"], crosscheck_configured:true, crosscheck_available:["akshare","akshare_lhb_sina"]}`；`resilience.earningsForecast`/`earningsExpress`/`valuation`/`companyProfile` 仍 crosscheck；`latest_healthcheck=healthcheck-20261217T171849-544Z.json`（total 21 / multi_source 14 / consistent 13 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 1 / failover_only 6 / single_source 1；lhb consistent overlap_keys 60 / compared_fields 240 / discrepancies_count 0，sources akshare ok rows 74、akshare_lhb_sina ok rows 71；macro consistent overlap 56 / compared 224 / disc 0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.lhb` → akshare 200（latest 174）/ akshare_lhb_sina 71（latest 60）/ synthetic 3（latest 1）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare_lhb_sina:71, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:14, failover_only:6, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- 交叉校验只比较 `date`/`code`/`name`/`close` 4 个字段（`fields.lhb`）；`reason` 文案东财与新浪不同（71/71 不同）不比较；`net_buy`/`lhb_buy`/`turnover_rate`/`interpret` 等仅主通道有、不比较；不比较的字段不代表一致，仅表示两源口径不可对齐。
- 默认巡检取样固定为 `params.lhb={"date":"2026-12-17"}`（历史交易日）；该日主通道 74 行、新浪 71 行、overlap 60 键（新浪其余 11 键不在主通道当日 74 行内；仅一侧存在的键不计差异、不计 discrepancy）。换日期可在 `crosscheck lhb --params '{"date":"YYYY-MM-DD"}'` 显式指定；两源按单日返回，重叠键数取决于当日主通道榜单覆盖（不同榜单/多个 reasons 可能产生重复键，crossCheck 以键的首行参与比较）。
- `order.lhb=["akshare","akshare_lhb_sina"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck` → failover_only 7→6、crosscheck 13→14，总能力数 21 不变；`single_source` 仍仅 `fundFlow`；`equivalents` 1 能力/8 组不变。

仅为学术研究数据整理，不构成投资建议。
