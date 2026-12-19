# `finance` 的 BaoStock 备份指标扩展：新增流动比率 / 速动比率（query_balance_data；第 59 轮，新目标第 19 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 19 轮。`finance` 已有 3 源交叉校验 `order/crosscheck.finance=["akshare","akshare_em","baostock"]`；BaoStock 备份（`BaostockProvider._fetchFinance`）此前仅用 `query_profit_data` 映射 4 个指标（gross_margin、net_margin、total_revenue、net_profit_total）。本轮扩展数据源字段映射：BaoStock bridge 新增白名单 action `balance_data` → `bs.query_balance_data`，把其中的 `currentRatio`/`quickRatio` 映射为 `current_ratio`/`quick_ratio`（单位「倍」，round6），与主通道 akshare 及 akshare_em 的同名指标对齐；不改变契约字段（finance 仍是 report_period/metric/value/unit 长表）、不新增来源/许可、不放松容差。

## 1. 依据（实测对齐，sh600519）

- 主通道 akshare finance 最新 4 期（2026-09-30、2026-06-30、2026-03-31、2025-12-31）：
  - current_ratio：7.186652、5.589543、7.060728、5.090026（倍）
  - quick_ratio：5.550459、4.274995、5.482484、3.851832（倍）
- BaoStock `query_balance_data(code="sh.600519", year, quarter)`（2026Q3、Q2、Q1、2025Q4）：
  - currentRatio：7.186653、5.589543、7.060729、5.090027
  - quickRatio：5.550459、4.274995、5.482485、3.851832
  - 差异均 ≤ 1e-6（主通道 6 位小数 vs BaoStock 6 位小数末位差 1），在默认 `abs_tol=rel_tol=1e-6` 内通过（allowed = max(1e-6, 1e-6×|value|) ≈ 7.2e-6 / 5.6e-6…）；未改容差。
- akshare_em finance 同 4 期（更精细小数）：current_ratio 7.1866527669、5.5895434943、7.0607288438、5.0900269176；quick_ratio 5.5504590042、4.2749950642、5.4824847385、3.8518323721，与两者在默认容差内一致。
- 未映射（沿用/新增排除说明）：`roeAvg`（平均 ROE 与主通道 roe 口径不同）、`YOYNI`（净利润同比与主通道归母净利润增长率不同）、`liabilityToAsset`（BaoStock 0.119016 比率×100→11.9016% vs 主通道 debt_to_assets 11.901568%，差 3.2e-5 > allowed≈1.19e-5，超默认容差）——不为了增加指标而放宽校验或改容差。

## 2. 变更

| 文件 | 变更 |
|---|---|
| `scripts/baostock_bridge.py` | `ALLOWED_ACTIONS` 增加 `balance_data`（10→11 个 action）；新增 `_balance_data(params)` → `bs.query_balance_data(code=..., year=..., quarter=...)`（校验 code 形如 sh.600519、year 1990..2100、quarter 1..4；`_check` 错误码映射沿用）；main 分发增加 `elif action == "balance_data"`；未改登录/预算/限流逻辑 |
| `src/baostock_provider.js` | `_fetchFinance`：ORDER 增加 `current_ratio`、`quick_ratio`（共 6 指标）；在 `profit_data` 命中报告期后再调用 `_call("balance_data", {code: bsCode, year, quarter}, "balance_data")`（空季度不额外调用）；按 statDate 匹配 balance 行，`round6(num(currentRatio))`→`current_ratio` 倍、`round6(num(quickRatio))`→`quick_ratio` 倍（仅当值非 null）；`degraded_note` 更新说明 6 指标、query_balance_data、排除 liabilityToAsset 的原因；排序 ORDER 含新指标；其余逻辑不变 |
| `test/baostock.test.js` | finance 用例按新事实更新：bridge stub 增加 balance_data（2026Q3/Q2 返回 currentRatio/quickRatio/liabilityToAsset），期望 6 指标 ×2 期 = 12 行；first 列表追加 current_ratio 7.186653 倍、quick_ratio 5.550459 倍；rows[6]（原 rows[4]）为 2026-06-30 gross_margin 89.555212；rows[11] quick_ratio 4.274995；断言 degraded_note 含 query_balance_data/current_ratio；调用顺序 `[profit_data 2026 4, profit_data 2026 3, balance_data 2026 3, profit_data 2026 2, balance_data 2026 2]`（2026Q4 无 profit 行不调用 balance） |
| `test/baostock_balance_finance.test.js`（新增，2 项）＋ `package.json` | ① balance ratios：currentRatio "7.1866531234" round6→7.186653、quickRatio 5.550459 倍映射；liabilityToAsset 不映射（debt_to_assets undefined）；balance_data 仅对 profit 命中报告期调用（calls 顺序 profit, profit, balance）；② balance_data 返回空 rows → 仅 4 个 profit 指标、不伪造比率、不报错；已加入 `npm test` 脚本 |
| 文档 | 新增本文件；`README.md` 第 59 轮段；`.dsh/skills/academic-data-focus/SKILL.md`（第 59 轮更新条目、finance 3 源降级 6 指标、归档计数 9452/108/v2 9399/open-licensed 9284/dup 2680/baostock 413）；`AGENTS.md`（baostock_provider 行 finance 6 指标说明、baostock_bridge.py 行 11 个 action + balance_data、基线 312）；`docs/source-coverage.md`（归档计数与第 59 轮说明）、`docs/multi-source-status.md`（基线 312）；`docs/data-sources.md` 状态表新增行 |

未新增来源/许可（providers 28、配置来源 36 / 启用 28 不变）；未改 catalog 契约、策略容差、其他 Provider。

## 3. 验证

- 真实取数（CLI fresh 进程，新代码）：`fetch finance --sources baostock --params '{"code":"sh600519"}' --json` → ok=true、rows **22**（此前 14）；metrics = gross_margin, net_margin, net_profit_total, current_ratio, quick_ratio, total_revenue；current_ratio 4 期 7.186653/5.589543/7.060729/5.090027 倍；quick_ratio 4 期 5.550459/4.274995/5.482485/3.851832 倍。
- 真实交叉校验：`crosscheck finance --json` → **exit 0**：ok=true、consistent=true、overlap_keys=76、matched_keys=76、compared_fields=304、agreed_fields=304、discrepancies_count=0、fields_only_one_source=0；sources：akshare rows **108**、akshare_em rows **72**、baostock rows **22**（adata/efinance SOURCE_NOT_AVAILABLE，未启用）。说明：current_ratio/quick_ratio 的 8 个 (period,metric) 键此前已在 akshare∩akshare_em 重叠集合内（overlap_keys 仍 76、compared_fields 仍 304×每键 4 字段），本轮起 baostock 也参与这 8 键的数值比较（每键 3 源），无差异。
- `npm test` → **312/312 通过**（310 + 新增 2；既有 finance 用例更新后全过）；`python -m py_compile scripts/baostock_bridge.py` exit 0；`node --check src/baostock_provider.js` exit 0；`api:docs:check`、`data:docs:check` exit 0。
- 数据聚合：`aggregate finance --source baostock --params '{"code":"sh600519"}' --json` → **exit 0**、ok=true、record_count **22**、file `finance/2026-12-17.jsonl`、written 22、file_total **254**、batch_id **`batch-20261217T181448053Z-48c20be8`**、conflicts 0、errors []。归档：**9452 条 / 108 文件 / v2 9399 / legacy 53 / duplicate_snapshots 2680 / errors 0 / provider 契约 83/83**；open-licensed **9284** / synthetic 168；baostock **413**（+22；其中 finance 归档 36 = 旧 14 + 新 22，latest 22；+14 条旧键快照 → dup 2666→2680）。
- 全量 `healthcheck --write --json`（约 192 秒）→ **exit 1**：快照 **`reports/healthcheck-20261217T181814-064Z.json`**；`summary={total:21, multi_source:18, consistent:17, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:2, single_source:1, no_source:0}`；finance=consistent(76/304/0)（akshare 108 行 / akshare_em 72 行 / baostock **22** 行）；其余多源：quote(5/40/0)、kline(5/35/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(82/328/0)**（本轮 8 源全部成功、partial_failures=0）、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、aShareSpot(1/10/0)、suspension(1/2/0)、announcement(3/12/0)；failover_only 2 = sector、news。
- 8766 已重启加载新 Provider 代码（job `pwsh-70ef514e36ab441b`，**PID 11964**，`/api/health` ok）：`providers=28`；`resilience.summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.finance={mode:"crosscheck", order_available:["akshare","akshare_em","baostock"], crosscheck_configured:true, crosscheck_available:["akshare","akshare_em","baostock"]}`；`latest_healthcheck=healthcheck-20261217T181814-064Z.json`（summary 如上；latest finance consistent overlap_keys 76 / compared_fields 304 / discrepancies_count 0，sources akshare rows 108、akshare_em rows 72、baostock rows 22；macro 82/328/0 failed=[]）；`source_breakdown.finance` → akshare records 140（latest 108）、akshare_em 72（latest 72）、baostock **36（latest 22）**、synthetic 6（latest 2）；`recent_batches[0]` = finance/baostock（record_count 22、file finance/2026-12-17.jsonl、batch-20261217T181448053Z-48c20be8）；`/api/overview` archive `{total_records:9452, files:108, schema_v2_records:9399, legacy_records:53, duplicate_snapshots:2680, baostock:413, akshare:4930, akshare_em:72, akshare_sina:10, easyquotation:1}`、archive_coverage 83/83；`/api/quality` ok=true、errors 0、dup 2680。

## 4. 限制与说明

- 仅新增 2 个指标（current_ratio/quick_ratio），BaoStock finance 现 6 指标（gross_margin/net_margin/total_revenue/net_profit_total/current_ratio/quick_ratio）+ 对应季度 report_period；不映射 roeAvg/YOYNI/liabilityToAsset（口径/精度差异，超默认容差），其他主通道指标仍不在 BaoStock 输出（降级备份）。
- 方向性验证仅 sh600519 最近 4 期实测；其他标的/报告期的数值若出现源端舍入差超出默认容差，`crosscheck finance` 会显式报 discrepancy（不放宽容差、不静默通过）。
- current_ratio/quick_ratio 的 8 个键原已由 akshare∩akshare_em 覆盖，因此 `overlap_keys`/`compared_fields` 计数不变（76/304），但本轮起 baostock 作为第三源参与这 8 键比较（disc=0）。
- `balance_data` 仅在 `profit_data` 命中报告期后调用，避免空季度额外请求；BaoStock bridge 仍串行、遵守每日预算/最小间隔，未变。
- 归档为快照追加：本次 22 条写入使 finance 文件 232→254；旧 14 条 baostock finance 键作为旧快照保留（dup +14，append-only 正常语义，非损坏）。

仅为学术研究数据整理，不构成投资建议。
