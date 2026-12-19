# `finance` 的 BaoStock 备份指标再扩展：新增总资产周转率 / 权益乘数（query_dupont_data；第 60 轮，新目标第 20 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 20 轮。继第 59 轮新增 current_ratio/quick_ratio（BaoStock finance 4→6 指标）后，本轮继续扩展 BaoStock 备份的财务指标映射：bridge 新增白名单 action `dupont_data` → `bs.query_dupont_data`，把 `dupontAssetTurn` 映射为 `asset_turnover`（次，round6）、`dupontAssetStoEquity` 映射为 `equity_multiplier`（倍，round6），与主通道 akshare 的 `asset_turnover`/`equity_multiplier` 同名同单位对齐；BaoStock finance 现 **8 指标**。不改变契约字段、不放宽容差、不新增来源/许可。

## 1. 依据（实测对齐，sh600519 近 4 期）

- 主通道 akshare finance：
  - asset_turnover（次）：2026-09-30 0.428468、2026-06-30 0.301126、2026-03-31 0.175399、2025-12-31 0.570869
  - equity_multiplier（倍）：1.206065、1.235927、1.209922、1.261721
- BaoStock `query_dupont_data(code="sh.600519", year, quarter)`：
  - dupontAssetTurn：0.428469、0.301127、0.175399、0.570869
  - dupontAssetStoEquity：1.206065、1.235927、1.209923、1.261721
  - 差异 ≤1e-6，在默认 `abs_tol=rel_tol=1e-6` 内通过（例如 0.428469 vs 0.428468：diff≈1e-6，allowed=max(1e-6, 4.28e-7)=1e-6，浮点下 9.9999999997e-7≤1e-6；1.209923 vs 1.209922：allowed≈1.21e-6>diff≈1e-6）。未改容差。
- 不映射：`dupontROE`（平均 ROE 与主通道 roe 口径不同：0.24995 vs 24.47%）、`dupontNitogr`（净利率口径与主通道 net_margin 不同）、`inventory_turnover`（BaoStock `INVTurnRatio` 0.222210 vs 主通道 0.222209：diff 在 IEEE-754 浮点下为 1.000000000001e-6，略超默认 `abs_tol=1e-6`，未放宽校验；见下）。

## 2. 变更

| 文件 | 变更 |
|---|---|
| `scripts/baostock_bridge.py` | `ALLOWED_ACTIONS` 增加 `dupont_data`（11→12 个 action）；新增 `_dupont_data(params)` → `bs.query_dupont_data(code=..., year=..., quarter=...)`（校验 code 形如 sh.600519、year/quarter 同 `_year_quarter`；`_check` 错误码映射沿用）；main 分发增加 `elif action == "dupont_data"`；未改登录/预算/限流逻辑 |
| `src/baostock_provider.js` | `_fetchFinance`：ORDER 增加 `asset_turnover`、`equity_multiplier`（共 8 指标：gross_margin、net_margin、total_revenue、net_profit_total、current_ratio、quick_ratio、asset_turnover、equity_multiplier）；在 profit 命中报告期后（balance_data 之后）调用 `dupont_data`（同一 y/q）；按 statDate 匹配 dupont 行，`round6(num(dupontAssetTurn))`→asset_turnover「次」、`round6(num(dupontAssetStoEquity))`→equity_multiplier「倍」；仅非 null 值输出；`degraded_note` 更新为 8 指标（query_profit_data + query_balance_data + query_dupont_data），并说明不映射 roeAvg/dupontROE、YOYNI、liabilityToAsset、inventory_turnover（浮点边界）的原因；其余逻辑不变 |
| `test/baostock.test.js` | finance 用例 stub 增加 dupont_data（2026Q3/Q2 返回 dupontAssetTurn/dupontAssetStoEquity/dupontROE/dupontNitogr），期望 8 指标×2 期=16 行；first 列表追加 asset_turnover 0.428469 次、equity_multiplier 1.206065 倍；rows[8]（原 rows[6]）为 2026-06-30 gross_margin 89.555212；rows[13] quick_ratio 4.274995；rows[15] equity_multiplier 1.235927；断言 degraded_note 含 query_dupont_data；调用顺序 `[profit 2026 4, profit 2026 3, balance 2026 3, dupont 2026 3, profit 2026 2, balance 2026 2, dupont 2026 2]` |
| `test/baostock_balance_finance.test.js` | 更新前两项（stub 增加 dupont_data；首项 count 6→8，断言 asset_turnover 0.428469 次、equity_multiplier 1.206065 倍、roe undefined；calls 顺序 profit,profit,balance,dupont；第二项 dupont 空 rows 时仍仅 4 个 profit 指标）；新增第 3 项：dupont 指标映射与不重复行；→ 3 项；`package.json` 已有该文件，无需改脚本；测试 312→313 |
| 文档 | 新增本文件；`README.md` 第 60 轮段；`.dsh/skills/academic-data-focus/SKILL.md`（第 60 轮更新条目、finance 8 指标、归档计数 9482/108/v2 9429/open-licensed 9314/dup 2702/baostock 443）；`AGENTS.md`（baostock_provider 行 finance 8 指标、baostock_bridge.py 行 12 个 action + dupont_data、基线 313）；`docs/source-coverage.md`（归档计数与第 60 轮说明）、`docs/multi-source-status.md`（基线 313）；`docs/data-sources.md` 状态表新增行 |

未新增来源/许可（providers 28、配置来源 36 / 启用 28 不变）；未改 catalog 契约、策略容差、其他 Provider。

## 3. 验证

- 真实取数（CLI fresh 进程）：`fetch finance --sources baostock --params '{"code":"sh600519"}' --json` → ok=true、rows **30**（第 59 轮为 22，旧 14）；metrics = gross_margin, net_margin, net_profit_total, current_ratio, quick_ratio, asset_turnover, equity_multiplier, total_revenue（8 个）；asset_turnover 4 期 0.428469/0.301127/0.175399/0.570869 次；equity_multiplier 4 期 1.206065/1.235927/1.209923/1.261721 倍。
- 真实交叉校验：`crosscheck finance --json` → **exit 0**：ok=true、consistent=true、overlap_keys=**80**、matched_keys=80、compared_fields=**320**、agreed_fields=320、discrepancies_count=0、fields_only_one_source=0；sources：akshare rows 108、akshare_em rows 72、baostock rows **30**（adata/efinance SOURCE_NOT_AVAILABLE）。相比第 59 轮（76/304/0）：equity_multiplier 4 个 (period,metric) 键由「仅 akshare」变为「akshare+baostock」重叠，新增 4 键×4 字段=16 个比较字段（76→80、304→320）；asset_turnover 4 键原已由 akshare∩akshare_em 覆盖（baostock 现加入为第三源，计数不变）；全部一致、无差异。
- `npm test` → **313/313 通过**（312 + 1；既有 finance 用例与新文件前两项按 8 指标更新后全过）；`python -m py_compile scripts/baostock_bridge.py` exit 0；`node --check src/baostock_provider.js` exit 0；`api:docs:check`、`data:docs:check` exit 0。
- 数据聚合：`aggregate finance --source baostock --params '{"code":"sh600519"}' --json` → **exit 0**、ok=true、record_count **30**、file `finance/2026-12-17.jsonl`、written 30、file_total **284**、batch_id **`batch-20261217T182421341Z-b01712cd`**、conflicts 0、errors []。归档：**9482 条 / 108 文件 / v2 9429 / legacy 53 / duplicate_snapshots 2702 / errors 0 / provider 契约 83/83**；open-licensed **9314** / synthetic 168；baostock **443**（+30；其中 finance 归档 66 = 旧 14 + 第 59 轮 22 + 本轮 30，latest 30；+22 条旧键快照 → dup 2680→2702）。
- 全量 `healthcheck --write --json`（约 205 秒）→ **exit 1**：快照 **`reports/healthcheck-20261217T182758-425Z.json`**；`summary={total:21, multi_source:18, consistent:17, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:2, single_source:1, no_source:0}`；finance=consistent(**80/320/0**)（akshare 108 行 / akshare_em 72 行 / baostock **30** 行）；macro 本轮 7 源 consistent(56/224/0)（`ecb:ECB_TIMEOUT` → partial_failures=1）；其余：quote(5/40/0)、kline(5/35/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项）、dividend(6/42/0)、shareholderCount(1/5/0)、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、aShareSpot(1/10/0)、suspension(1/2/0)、announcement(3/12/0)；failover_only 2 = sector、news。
- 8766 已重启加载新 Provider 代码（job `pwsh-a82175453bbd4ec4`，**PID 15080**，`/api/health` ok）：`providers=28`；`resilience.summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.finance={mode:"crosscheck", order_available:["akshare","akshare_em","baostock"], crosscheck_configured:true, crosscheck_available:["akshare","akshare_em","baostock"]}`；`latest_healthcheck=healthcheck-20261217T182758-425Z.json`（summary 如上；latest finance consistent overlap_keys 80 / compared_fields 320 / discrepancies_count 0，sources akshare rows 108、akshare_em rows 72、baostock rows 30；macro consistent overlap 56 / compared 224 / disc 0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.finance` → akshare records 140（latest 108）、akshare_em 72（latest 72）、baostock **66（latest 30）**、synthetic 6（latest 2）；`recent_batches[0]` = finance/baostock（record_count 30、file finance/2026-12-17.jsonl、batch-20261217T182421341Z-b01712cd）；`/api/overview` archive `{total_records:9482, files:108, schema_v2_records:9429, legacy_records:53, duplicate_snapshots:2702, baostock:443, akshare:4930, akshare_em:72, akshare_sina:10, easyquotation:1}`、archive_coverage 83/83；`/api/quality` ok=true、errors 0、dup 2702。

## 4. 限制与说明

- BaoStock finance 现 8 指标（gross_margin/net_margin/total_revenue/net_profit_total/current_ratio/quick_ratio/asset_turnover/equity_multiplier）；不映射 roeAvg/dupontROE（ROE 口径不同：dupontROE 0.24995 vs 主通道 roe 24.47）、YOYNI、liabilityToAsset（3.2e-5 偏差超容差）、inventory_turnover（INVTurnRatio 0.222210 vs 主通道 0.222209；diff 在 IEEE-754 浮点下为 1.000000000001e-6 > 默认 abs_tol=1e-6，未放宽校验）、dupontNitogr（净利率口径与主通道 net_margin 不同：0.500565→50.0565% vs 50.940493%）；其余主通道指标仍不在 BaoStock 输出（降级备份）。
- 方向性验证仅 sh600519 最近 4 期实测；其他标的/报告期的源端舍入差若超默认容差，`crosscheck finance` 会显式报 discrepancy（不放宽容差、不静默通过）。
- asset_turnover 4 键原已由 akshare∩akshare_em 覆盖（overlap/compared 不因 baostock 增加而变），equity_multiplier 4 键因 baostock 加入而新增重叠（76→80、304→320）。
- `dupont_data`（与 `balance_data` 同）仅在 `profit_data` 命中报告期后调用，避免空季度额外请求；BaoStock bridge 仍串行、遵守每日预算/最小间隔，未变。
- 归档为快照追加：本轮 30 条写入使 finance 文件 254→284；旧 22 条 baostock finance 键作为旧快照保留（dup +22，append-only 正常语义，非损坏）。

仅为学术研究数据整理，不构成投资建议。
