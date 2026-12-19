# `aShareSpot`（全市场行情快照）交叉校验：`akshare` ↔ `easyquotation`（10 个报价字段；指定 code 取样；第 54 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 14 轮：`aShareSpot`（行情快照，主键 `code`，14 字段）已有 `order.aShareSpot=["akshare","easyquotation"]`（failover-only；`easyquotation` 为 aShareSpot 指定 code 的备用通道，MIT 许可）。本轮把 **`aShareSpot` 从 failover-only 升级为 crosscheck**：在 `params.aShareSpot={"code":"sh600519"}` 固定取样下，只比较两侧精度一致的 10 个报价字段 `code`/`name`/`price`/`change`/`bid`/`ask`/`prev_close`/`open`/`high`/`low`；主通道及备用均支持 `code` 参数（主通道过滤全市场结果、easyquotation 仅支持指定 code 查询）。

## 1. 依据（口径与对齐）

- 主通道 `akshare` `_fetchAShareSpot(p)`：`limit` 1–500（默认 50）、`code` 可选过滤（`normalizeCode`）；内部拉全市场快照后按 code 过滤。实测 `{code:"sh600519"}` → 1 行：`code=sh600519, name=贵州茅台, price=1512, change=-2.02, change_pct=-0.133, bid=1512, ask=1512.03, prev_close=1514.02, open=1508, high=1524.1, low=1506.06, volume=2390963, amount=3616596255, ticktime=15:34:58`（2026-12-17 收盘后快照）。
- 备用 `easyquotation`（MIT；`a_share_spot` bridge，仅支持指定 code）：实测 `{code:"sh600519"}` → 1 行：`code=sh600519, name=贵州茅台, price=1512, change=-2.02, change_pct=-0.13, bid=1512, ask=1512.03, prev_close=1514.02, open=1508, high=1524.1, low=1506.06, volume=2391000, amount=3616600000, ticktime=16:14:55`。
- 对齐：10 个字段完全一致（code/name 字符串相等；price 1512、change -2.02、bid 1512、ask 1512.03、prev_close 1514.02、open 1508、high 1524.1、low 1506.06 数值相等，在默认 `abs_tol=rel_tol=1e-6` 内）。**不参与比较**（精度/时点不同，不列入 `fields.aShareSpot`）：`change_pct`（主通道三位小数 -0.133 vs easy 两位小数 -0.13）、`volume`（2390963 vs 2391000，easy 取整至 100 股）、`amount`（3616596255 vs 3616600000，easy 取整至万级）、`ticktime`（15:34:58 vs 16:14:55，两源快照时刻不同）。
- 实时性注意：aShareSpot 为实时/收盘快照型数据；盘前/收盘后两源报价稳定一致；**盘中**两源抓取时刻可能相差数秒，price/change/bid/ask/high/low 可能不同 → crossCheck 会显式报 `number_mismatch`（这是快照时刻差异，不是数据损坏）；若需要稳定巡检建议在盘前/收盘后运行（当前每日 08:30 计划巡检在盘前）。

## 2. 变更（策略 + 测试 + 文档；无代码/Provider/bridge 改动、无新数据写入）

| 文件 | 变更 |
|---|---|
| `config/source_policy.json` | 新增 `crosscheck.aShareSpot=["akshare","easyquotation"]`、`fields.aShareSpot=["code","name","price","change","bid","ask","prev_close","open","high","low"]`、`params.aShareSpot={"code":"sh600519"}`（`params` 现含 macro、earningsExpress、earningsForecast、lhb、aShareSpot 五项）；`order.aShareSpot=["akshare","easyquotation"]` 保留。`crosscheck` 现 17 键、`fields` 现 11 键；未改 `src/source_router.js` 比较逻辑/容差；未改 Provider/bridge/catalog |
| `test/asharespot_crosscheck.test.js`（新增，3 项）＋ `package.json` | ① policy 断言：crosscheck.aShareSpot、fields 10 字段、params {code:"sh600519"}、order 保留、equivalents undefined；② FakeProvider：akshare 14 字段行（change_pct -0.133、volume 2390963、amount 3616596255、ticktime 15:34:58）+ easyquotation 14 字段行（change_pct -0.13、volume 2391000、amount 3616600000、ticktime 16:14:55）→ crossCheck("aShareSpot", policy.params.aShareSpot) → ok=true、consistent=true、overlap_keys=1、matched_keys=1、compared_fields=10、agreed_fields=10、discrepancies_count=0（被排除的舍入/时刻字段不触发差异）；③ price 改 1512.5 → consistent=false、1 discrepancy、field=`price`、reason=`number_mismatch`；name 改「贵州茅台A」→ field=`name`、string_mismatch；已加入 `npm test` 脚本 |
| `test/easyquotation.test.js` | 既有 policy 测试（failover-only no crosscheck）按新事实更新：crosscheck.aShareSpot=["akshare","easyquotation"]、fields.aShareSpot 10 字段、params.aShareSpot={code:"sh600519"}、order 保留；未删其他断言（failover 行为测试保留） |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 54 轮段；`AGENTS.md`（source_policy 行 aShareSpot crosscheck+fields+params 与 params 五项、data_sources 行 easyquotation 说明、docs 表新增本文件、基线 302）；`.dsh/skills/academic-data-focus/SKILL.md`（第 54 轮更新条目、基线 302）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 302） |

未新增来源/能力（providers 28、配置来源 36 / 启用 28、easyquotation 仍仅 aShareSpot 能力）；未改 catalog 字段契约；本轮未追加归档数据。

## 3. 验证

- 真实取数对照（`--params '{"code":"sh600519"}'`）：akshare 1 行、easyquotation 1 行；10 个比较字段完全一致（见上）；change_pct/volume/amount/ticktime 差异如预期（不比较）。
- CLI `crosscheck aShareSpot --json`（无显式 params → 使用 policy.params.aShareSpot）→ **exit 0**：`ok=true, consistent=true, overlap_keys=1, matched_keys=1, compared_fields=10, agreed_fields=10, discrepancies_count=0, fields_only_one_source=0`；sources：akshare ok rows **1**、easyquotation ok rows **1**。
- `npm test` → **302/302 通过**（299 + 新增 3；更新既有 policy 断言 1 处后全部通过）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（约 341 秒）→ **exit 1**：`summary={total:21, multi_source:16, consistent:15, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:4, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项，已知名称格式差异）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(82/328/0)**（本轮 8 源全部成功、partial_failures=0）、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、**aShareSpot consistent(1/10/0)**（akshare ok rows 1、easyquotation ok rows 1）；failover_only 4 项 = sector、news、announcement、suspension；快照 `reports/healthcheck-20261217T173831-012Z.json`。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据）。
- `sources --json` → total 36 / enabled 28 / pending_authorization 7 / excluded 1 / requested_external 35（不变）。
- 8766 重启后（PID 22644，`/api/health` ok）：`providers=28`；`source_registry.summary` 同上；**`resilience.summary={total:21, crosscheck:16, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.policy.params={macro:{limit:60}, earningsExpress:{report_date:"20260930", code:"sh688235", limit:50}, earningsForecast:{report_date:"20260930", code:"sh688827", limit:50}, lhb:{date:"2026-12-17"}, aShareSpot:{code:"sh600519"}}`；`resilience.aShareSpot={mode:"crosscheck", order_available:["akshare","easyquotation"], crosscheck_configured:true, crosscheck_available:["akshare","easyquotation"]}`；`resilience.topShareholders` 仍 crosscheck；`latest_healthcheck=healthcheck-20261217T173831-012Z.json`（total 21 / multi_source 16 / consistent 15 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 0 / failover_only 4 / single_source 1；aShareSpot consistent overlap_keys 1 / compared_fields 10 / discrepancies_count 0，sources akshare ok rows 1、easyquotation ok rows 1；macro consistent overlap 82 / compared 328 / disc 0、failed=[]）；`source_breakdown.aShareSpot` → akshare 50（latest 50，open-licensed；easyquotation 尚未聚合 aShareSpot 快照）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:16, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- 交叉校验只比较 `code`/`name`/`price`/`change`/`bid`/`ask`/`prev_close`/`open`/`high`/`low` 10 字段；easyquotation 的 `change_pct` 两位小数（主通道三位）、`volume`/`amount` 取整、`ticktime` 为独立快照时刻 → 均不参与比较（不比较不代表一致）。
- **固定取样** `params.aShareSpot={"code":"sh600519"}`：easyquotation 仅支持指定 code 查询（无 code 会 INVALID_PARAM），主通道支持 code 过滤；更换股票用 `crosscheck aShareSpot --params '{"code":"sh600519"}'` 显式指定（其他股票的字段精度/存在性未逐一核验，若某字段不一致会显式报 discrepancy）。
- **实时性**：aShareSpot 为实时/收盘快照型能力；盘前/收盘后两源报价稳定一致；盘中两源抓取时刻不同可能导致 price/change/bid/ask/high/low 报显式 `number_mismatch`（快照时刻差异，不是数据损坏）。计划巡检在每日 08:30（盘前）运行较稳定。
- `order.aShareSpot=["akshare","easyquotation"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck` → failover_only 5→4、crosscheck 15→16，总能力数 21 不变；`single_source` 仍仅 `fundFlow`；`equivalents` 1 能力/8 组不变。

仅为学术研究数据整理，不构成投资建议。
