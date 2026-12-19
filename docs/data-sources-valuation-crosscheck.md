# `valuation` 交叉校验：`akshare` ↔ `baostock`（5 字段；BaoStock value 2 位小数对齐，第 49 轮，2026-12-17/18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 9 轮：`valuation` 已有 `order.valuation=["akshare","baostock"]`（failover-only；BaoStock 仅覆盖 市盈率(TTM)/市净率 两指标）。本轮核对发现 BaoStock 原始 `peTTM`/`pbMRQ` 为 6 位小数，而主通道 `akshare`（百度估值）为 2 位小数；将 BaoStock 侧 `value` 四舍五入到 2 位小数后，两者在 sh600519 近一年 peTTM、pbMRQ 各 22 个共同日期上**全部相等**，据此将 **`valuation` 从 failover-only 升级为 crosscheck**（比较 `code`/`indicator`/`date`/`value`/`unit` 5 个字段；`order` failover 仍保留）。

## 1. 依据（精度对齐）

- 主通道 `akshare`：`valuation_baidu`（百度股市通）→ `valuation` 契约（`code`/`indicator`/`date`/`value`/`unit`，主键 `code|indicator|date`）；支持四指标（总市值/市盈率(TTM)/市盈率(静)/市净率）与周期 近一年/近三年/近五年/近十年/全部（默认 `{code:"sh600519", indicator:"市盈率(TTM)", period:"近一年", limit:30}`）。实测 sh600519：2026-12-17 市盈率(TTM)=23.01、2026-12-16=23.04、2026-12-15=23.2；市净率 2026-12-17=6.97、2026-12-16=6.98。
- 备用 `baostock`：`query_history_k_data_plus` 的 `peTTM`/`pbMRQ`（`valuation_history` action）→ 同 5 字段契约；仅支持 `市盈率(TTM)`/`市净率`，单位「倍」。原始值实测 sh600519：2026-12-17 peTTM=23.005188、2026-12-16=23.035922、2026-12-15=23.202983；pbMRQ 2026-12-17=6.96936、2026-12-16=6.978671。
- 四舍五入到 2 位小数后（`Math.round(v*100)/100`）：peTTM → 23.01 / 23.04 / 23.2；pbMRQ → 6.97 / 6.98 / 7.03，与主通道完全一致。**对照结果**（`fetch valuation` 两源，`period=近一年`、`limit=30`）：peTTM 两侧各 30 行、22 个共同日期，按 2 位小数舍入后 **22/22 一致、0 不一致**；pbMRQ 同样 **22/22 一致、0 不一致**（仅一侧存在的日期不计差异）。

## 2. 变更

| 文件 | 变更 |
|---|---|
| `src/baostock_provider.js` | `_fetchValuation`：`rawValue = num(r[target.field])`；`value = Math.round(rawValue * 100) / 100`（原为原始全精度值）；`degraded_note` 更新：「value 为 BaoStock 原始值四舍五入到 2 位小数（第 49 轮起，与主通道百度估值 2 位小数对齐；实测 sh600519 近一年 peTTM/pbMRQ 22 个共同日期全部一致）」。其余逻辑（indicator 映射 市盈率(TTM)→peTTM / 市净率→pbMRQ、单位 倍、周期窗口、排序/去重/limit、不支持的指标/周期报 INVALID_PARAM）不变 |
| `config/source_policy.json` | `crosscheck.valuation = ["akshare","baostock"]`；`fields.valuation = ["code","indicator","date","value","unit"]`；`order.valuation` 仍 `["akshare","baostock"]`（failover 保留）。`crosscheck` 现有 12 个键（新增 valuation）；`fields` 现有 6 个键（新增 valuation）；未改 `src/source_router.js` 比较逻辑；未改 `field_tolerances`（不放松任何容差；value 在 2 位小数精度下严格一致） |
| `test/valuation_crosscheck_alignment.test.js`（新增，3 项）＋ `package.json` | ① BaoStock `_fetchValuation` 四舍五入：stub `peTTM` 23.005188/23.035922/23.202983 → 23.01/23.04/23.2；`pbMRQ` 6.96936/6.978671 → 6.97/6.98；unit 倍；degraded_note 含「四舍五入到 2 位小数」；② policy 断言：`crosscheck.valuation=["akshare","baostock"]`、`fields.valuation=[5 字段]`、`order.valuation` 保留；③ FakeProvider crossCheck：3 个共同日期、5 字段一致 → ok=true、consistent=true、overlap_keys=3、compared_fields=15、agreed_fields=15、discrepancies_count=0；把 baostock 一个 value 改为 23.05 → consistent=false、discrepancies_count=1、field=`value`、reason=`number_mismatch`（显式报差、不静默覆盖）；已加入 `npm test` 脚本 |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 49 轮段；`AGENTS.md`（baostock_provider 行 valuation 说明、data_sources 行、source_policy 行 valuation crosscheck+fields、启用源列表、docs 表、基线 286）；`.dsh/skills/academic-data-focus/SKILL.md`（第 49 轮更新条目、基线 286）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 286） |

未新增来源/能力（baostock 仍 11 能力、providers 28、配置来源 36 / 启用 28）；未改 catalog 字段契约；未追加归档数据。

## 3. 验证

- CLI `crosscheck valuation --sources akshare,baostock --params '{"code":"sh600519","indicator":"市盈率(TTM)","period":"近一年","limit":30}' --json` → **exit 0**：`ok=true, consistent=true, overlap_keys=22, compared_fields=110, discrepancies_count=0, fields_only_one_source=0`（两源各 30 行）。市净率同一参数（indicator=市净率）→ **exit 0**：`ok=true, consistent=true, overlap_keys=22, compared_fields=110, discrepancies_count=0`。
- `npm test` → **286/286 通过**（283 + 新增 valuation_crosscheck_alignment 3 项）；`api:docs:check`、`data:docs:check` → exit 0；`node --check src/baostock_provider.js` → exit 0。
- 全量 `healthcheck --write --json`（约 248 秒）→ **exit 1**：`summary={total:21, multi_source:11, consistent:10, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:9, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项，已知名称格式差异）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(56/224/0)**（本轮 `ecb:ECB_TIMEOUT` → partial_failures=1，其余 7 源一致）、indexMembership(300/600/0)、companyProfile(1/4/0)、**valuation consistent(22/110/0)**；failover_only 9 项 = sector、news、aShareSpot、announcement、topShareholders、lhb、suspension、earningsForecast、earningsExpress；快照 `reports/healthcheck-20261217T164519-547Z.json`。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据）。
- `sources --json` → total 36 / enabled 28 / pending_authorization 7 / excluded 1 / requested_external 35（不变）。
- 8766 重启后（PID 22692，`/api/health` ok）：`providers=28`；`source_registry.summary` 同上；**`resilience.summary={total:21, crosscheck:11, failover_only:9, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.valuation={mode:"crosscheck", order_available:["akshare","baostock"], crosscheck_configured:true, crosscheck_available:["akshare","baostock"]}`；`resilience.companyProfile` 仍 crosscheck；`latest_healthcheck=healthcheck-20261217T164519-547Z.json`（total 21 / multi_source 11 / consistent 10 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 1 / failover_only 9 / single_source 1；valuation consistent，overlap_keys 22 / compared_fields 110 / discrepancies_count 0，sources akshare ok rows 30、baostock ok rows 30；macro consistent overlap 56 / compared 224 / disc 0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.valuation` → akshare 30（latest 30，open-licensed；baostock 尚未聚合 valuation 快照，本轮未追加）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:11, failover_only:9, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- `valuation` 交叉校验仅覆盖 `市盈率(TTM)` 与 `市净率` 两指标（`fields.valuation` 5 字段）；`总市值`/`市盈率(静)` 仅主源支持；BaoStock 侧 `value` 为原始值四舍五入到 2 位小数（不改变主源精度），在 2 位小数精度下与主通道相等（未放宽全局 `field_tolerances`，默认 `abs_tol=rel_tol=1e-6` 仍生效）。
- 默认取数参数 `{code:"sh600519", indicator:"市盈率(TTM)", period:"近一年", limit:30}` 下两源各 30 行，共同键 22 个（仅一侧存在的日期计入 `fields_only_one_source`，本期为 0 差异不计）；健康巡检覆盖 22 个重叠日期的 110 个字段比较。
- 若某日 BaoStock 原始值经 2 位小数舍入后与主通道（百度估值）不同（如边界 0.005 的舍入方向不同），会显式产生 `value` 的 `number_mismatch` discrepancy（不静默通过）；备用通道不支持的两个指标调用仍返回 `INVALID_PARAM`。
- `order.valuation=["akshare","baostock"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck` → failover_only 10→9、crosscheck 10→11，总能力数 21 不变。

仅为学术研究数据整理，不构成投资建议。
