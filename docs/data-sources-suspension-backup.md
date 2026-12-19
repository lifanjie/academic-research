# `suspension` 备用能力：`baostock`（BaoStock 日线 tradestatus=0 推导停牌交易日，failover-only，2026-12-17 第 44 轮新增）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 4 轮：为 ashareapi 字段对应的 `suspension`（停牌/复牌：`date`/`code`/`name`/`suspend_date`/`suspend_until`/`suspend_period`/`suspend_reason`/`market`/`expected_resume_date`，主键 `date|code`）增加第二个获取通道——**复用已启用的 BaoStock Provider**（`query_history_k_data_plus` 日线字段 `tradestatus`：`1` 正常交易、`0` 停牌；BaoStock 官方免费 API，许可记录 `licenses/baostock/TERMS.md`；不新增外部依赖、不新增数据源登记）。主通道（`akshare` → 东财 `stock_tfp_em(date)`，按日全市场停牌清单，含停牌时间/期限/原因/所属市场/预计复牌时间）保持不变。

## 1. 来源与许可

- 通道：BaoStock `query_history_k_data_plus(code, fields, start_date, end_date, frequency="d", adjustflag="3")`，经既有受控 `scripts/baostock_bridge.py` 的 `kline_history` action（`KLINE_FIELDS` 已包含 `tradestatus`，本轮 **未新增** bridge action）与 `src/baostock_bridge.js`（串行队列、默认最小间隔 1000ms、每日预算默认 40000 次（官方上限 50000）、黑名单 fail-closed、不重试不换 IP）。
- 许可：`licenses/baostock/TERMS.md`（BaoStock 官方公开说明摘录；仅本人非商业学术研究、本地缓存/归档、不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/baostock/TERMS.md`。
- 实测（2026-12-17）：`akshare` 主通道 `fetch suspension --params '{"date":"20261217"}'` 返回 6 只停牌（sh600180 *ST瑞茂 suspend_date=2026-12-15；sh603183 建研院 suspend_date=2026-12-16；sh603213 镇洋发展 2026-12-04；sh603359 *ST东珠 2026-12-15；sh688311 盟升电子 2026-12-16；另有 1 只）。BaoStock 直接探测：sh.603183 于 2026-12-16 `tradestatus=0`（无成交，close 沿用 4.59、volume 空）、2026-12-17 恢复 `tradestatus=1`；sh.600180 于 2026-12-15..2026-12-17 连续 `tradestatus=0`。与主通道 `suspend_date` 一致（600180 自 12-15 起、603183 12-16 停牌）。

## 2. 行为与降级字段

- Provider：`BaostockProvider`（`src/baostock_provider.js`）新增能力 `suspension`（capabilities 8→9：quote/kline/tradeCalendar/indexConstituent/indexMembership/companyProfile/valuation/finance/**suspension**）；`config/data_sources.json` 的 baostock.capabilities 同步加入 `suspension`。
- 参数：`code`（默认 `sh600519`；裸 6 位/带前缀，内部转 `sh.600519`）；`date`（可选 `YYYY-MM-DD`，单日查询 → start=end=date）；`start_date`+`end_date`（可选，须同时给且均为 `YYYY-MM-DD`、start≤end）；都未给时 end=当前上海日期（`now+8h` 的 UTC 日期）、start=end-30 天。
- 取数：调用既有 `kline_history` action（`{code: toBsCode(code), start_date, end_date, frequency:"d", adjustflag:"3"}`）；仅保留 `tradestatus` 去空白后等于 `"0"` 的日线行；按 `date` 去重、升序；日期非法行跳过。无停牌行 → `NO_DATA`（明确失败，不把「无停牌」误报为成功空集）。
- 映射：`date`=该交易日（tradestatus=0）、`code`=规范代码（sh/sz/bj 前缀）；`name`、`suspend_date`、`suspend_until`、`suspend_period`、`suspend_reason`、`market`、`expected_resume_date` 全部为 `null`（降级；停牌期间无成交，close/volume 为空，不引用）；`degraded=true` + `degraded_note`；`date_range={start,end}` 回显窗口；`fields` 与 catalog `suspension` 9 字段顺序一致。
- 与主通道差异（故**仅 failover、不做 cross-check**）：主通道按「某日全市场」返回并带停牌原因/期限/市场/预计复牌等；备用通道按「单只股票 + 日期区间」返回、只回答「哪些交易日 tradestatus=0」；两者口径不同，不能逐键比较。

## 3. 策略与容灾

- `config/source_policy.json`：新增 `order.suspension = ["akshare", "baostock"]`（failover-only；**不配置** `crosscheck.suspension` / `equivalents.suspension`）。未新增 config 来源条目、未新增 bridge action（akshare bridge 仍 90 个 action；baostock bridge 仍 7 个 action）。
- 拓扑影响：`resilience.summary` 由 `{total:18, crosscheck:9, failover_only:8, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}` → **`{total:19, crosscheck:9, failover_only:9, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；failover_only 9 = sector、valuation、companyProfile、news、aShareSpot、announcement、topShareholders、lhb、**suspension[akshare,baostock]**；`single_source` 仍为 fundFlow；`order.macro` 仍不配置。配置来源 36 / 启用 28 不变（baostock 已启用，新增的是其 suspension 能力）。

## 4. CLI 改进：`aggregate --params`（单个 capability、非 failover）

- `tools/academic_data_ops.js`：`runAggregate` 现在接受 `opts.params`（仅当 targets 为单个 capability 且未启用 `--failover` 时）；显式 params 会传给 `Aggregator.aggregate(cap, params)` 并写入归档记录 `params` 与 `aggregation_log.jsonl`；`aggregate all --params` 或 `--failover --params` 返回 `INVALID_PARAM`（failover 模式仍沿用默认参数）。CLI 用法文本同步：`--params '<json>'  fetch/crosscheck/aggregate（单个 capability、非 failover）的取数参数 JSON`。
- 原因：suspension 备用通道按单只股票 + 日期窗口取数，默认 `{}`（未给 code/date → sh600519 近 30 天可能无停牌 → NO_DATA）；受控聚合需显式传 `{"code":"sh600180","start_date":"2026-12-10","end_date":"2026-12-17"}`。仍走 `Aggregator`/`LocalArchive`，不手改 `data/`。

## 5. 测试与验证

- 新增 `test/baostock_suspension.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 能力包含 suspension + inspectSources/validateProvider 通过；bridge stub 返回 tradestatus 1/0 混合行（含重复 0 行、坏日期、null）→ 仅保留 tradestatus=0 的 2026-12-16；默认窗口（now=2026-12-17 12:00 上海）`{start:"2026-11-17", end:"2026-12-17"}`；显式 date 单日；显式 start_date/end_date 区间；请求参数 `{code:"sh.603183", ..., frequency:"d", adjustflag:"3"}`；9 字段全部存在、降级字段为 null；
  2. 策略 `order.suspension=["akshare","baostock"]`、无 crosscheck/equivalents；
  3. 错误：不支持能力 → CAPABILITY_NOT_SUPPORTED；非法 date/只给 start_date/start>end → INVALID_PARAM；正常行无停牌 → NO_DATA；bridge 哨兵错误码透传；bridge 抛错 → BAOSTOCK_BRIDGE_ERROR。
- 更新既有断言：`test/baostock.test.js` capabilities 列表加 `"suspension"`；`test/sources.test.js` 的 baostock.capabilities 断言加 `"suspension"`。`test/ops.test.js` 新增「ops aggregate accepts explicit params for a single capability and rejects params for all/failover」（合成 quote 单源聚合 params 写入归档记录与日志；all/failover+params 返回 INVALID_PARAM）。
- `npm test` → **271/271 通过**（267 + 新增 baostock_suspension 3 + ops 1）。
- 真实取数（只读）：`fetch suspension --sources ghost,baostock --params '{"code":"sh600180","start_date":"2026-12-10","end_date":"2026-12-17"}' --json` → **exit 0**（约 4 秒）：`ok=true, source=baostock, rows=3, range=2026-12-10..2026-12-17, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；rows：`2026-12-15|sh600180`、`2026-12-16|sh600180`、`2026-12-17|sh600180`（name/suspend_date/suspend_reason 均 null）；与主通道 sh600180 自 2026-12-15 停牌一致。
- 受控聚合（新 CLI 能力）：`aggregate suspension --source baostock --params '{"code":"sh600180","start_date":"2026-12-10","end_date":"2026-12-17"}' --json` → **exit 0**（约 1 秒）、`record_count=3`、`archive={file:"suspension/2026-12-17.jsonl", written:3, total_records:9, batch_id:"batch-20261217T160009937Z-0e48fd53"}`。抽检：`key="2026-12-15|sh600180"`、`source="baostock"`、`authorization="open-licensed"`、`authorization_ref="licenses/baostock/TERMS.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={"code":"sh600180","start_date":"2026-12-10","end_date":"2026-12-17"}`、`value={date:"2026-12-15",code:"sh600180",name:null,suspend_date:null,suspend_until:null,suspend_period:null,suspend_reason:null,market:null,expected_resume_date:null}`；`aggregation_log.jsonl` 末条：`{time:"2026-12-17T16:00:09.939Z", capability:"suspension", ok:true, record_count:3, sources:["baostock"], params:{...}, batch_id:"batch-20261217T160009937Z-0e48fd53", archive_file:"suspension/2026-12-17.jsonl"}`。
- `check --json`（聚合后）→ **exit 0**、ok=true：**8948 条 / 97 文件 / v2 8895 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8780 / synthetic 168；`baostock=344`（原 341 + 3）、`akshare=4930`、statcan=24、`akshare_announcement_cninfo=3`、`akshare_topshareholders_sina=10`、`akshare_lhb_sina=71`。
- `api:docs:check`、`data:docs:check` → exit 0（生成文档在 baostock capabilities 更新后已重新生成）。`node --check src/baostock_provider.js`、`node --check tools/academic_data_ops.js` → exit 0。
- 全量 `healthcheck --write --json`（约 154 秒）→ exit 1：`summary={total:19, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:9, single_source:1, no_source:0}`；failover_only 9（含 **suspension[akshare,baostock]**）；本次上游瞬态：`ecb:ECB_TIMEOUT`（macro 用其余 7 源 overlap 56 / compared 224 / discrepancies 0 → consistent；partial_failures=1）；其余：quote/kline/finance/tradeCalendar/dividend/shareholderCount/indexMembership consistent，indexConstituent inconsistent（4 处名称格式差异）；快照 `reports/healthcheck-20261217T160344-457Z.json`。
- 8766 重启后（PID 18824，`/api/health` ok）：`providers=28`（不变）；`baostock` Provider capabilities `["quote","kline","tradeCalendar","indexConstituent","indexMembership","companyProfile","valuation","finance","suspension"]`、authorization open-licensed、ref `licenses/baostock/TERMS.md`；`source_registry.summary={total:36, enabled:28, pending_authorization:7, blocked:0, excluded:1, requested_external:35}`；`resilience.summary={total:19, crosscheck:9, failover_only:9, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.suspension={mode:"failover_only", order_available:["akshare","baostock"], crosscheck_configured:false, crosscheck_available:[]}`；`latest_healthcheck=healthcheck-20261217T160344-457Z.json`（suspension failover_only；macro consistent 56/224/0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.suspension` → akshare 6 / baostock 3（均 open-licensed）；`recent_batches[0]`=新批次（suspension、3 条、sources=[baostock]、archive_file suspension/2026-12-17.jsonl、params 含 code/start_date/end_date）；`/api/overview` `archive={total_records:8948, files:97, schema_v2_records:8895, legacy_records:53, duplicate_snapshots:2666, baostock:344, akshare_lhb_sina:71, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0、dup 2666。

## 6. 限制与说明

- 备用通道为**降级备份**：按单只股票 + 日期区间回答「哪些交易日 tradestatus=0」；仅 `date`/`code` 有值，`name`/`suspend_date`/`suspend_until`/`suspend_period`/`suspend_reason`/`market`/`expected_resume_date` 为 null；无法区分临时停牌 1 小时与全天停牌（BaoStock 日线口径）；无停牌记录 → `NO_DATA`。
- 仅用于主通道失败时的停牌判断（`order.suspension` failover-only，不做交叉校验/等价声明）；受 BaoStock 官方限制：每日 50000 次、不支持并发；项目经既有 bridge 串行 + 预算 40000 + 黑名单保护；不重试、不换 IP。
- `aggregate --params` 仅单个 capability 且非 failover；不要用它覆盖历史数据或修复数据，只做追加。

仅为学术研究数据整理，不构成投资建议。
