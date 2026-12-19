# `earningsForecast` 备用能力：`baostock`（BaoStock 业绩预告，failover-only，2026-12-17 第 45 轮新增）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 5 轮：为 ashareapi 字段对应的 `earningsForecast`（业绩预告：`report_date`/`code`/`name`/`indicator`/`forecast_change`/`forecast_value`/`forecast_change_pct`/`forecast_reason`/`forecast_type`/`prior_year_value`/`announcement_date`，主键 `report_date|code|indicator`）增加第二个获取通道——**复用已启用 BaoStock Provider**（`query_forecast_report`，官方免费 API，许可记录 `licenses/baostock/TERMS.md`；不新增外部依赖/数据源登记）。主通道（`akshare` → 东财 `stock_yjyg_em(date)`，按报告期全市场、含多个预测指标/业绩变动/预测数值/变动原因/上年同期值）保持不变。

## 1. 来源与许可

- 通道：BaoStock `query_forecast_report(code, start_date, end_date)`（业绩预告）；经 `scripts/baostock_bridge.py` 新增白名单 action `forecast_report`（7→**8** 个 action；`_forecast_report(params)`：校验 `CODE_RE` 形如 `sh.600519`、`_validate_range` YYYY-MM-DD 且 start≤end、`_quiet(bs.query_forecast_report, code, start_date=..., end_date=...)`、`_check`、按 fields/rows 输出）与既有 `src/baostock_bridge.js`（串行队列、默认最小间隔 1000ms、每日预算默认 40000 次（官方上限 50000）、黑名单 fail-closed、不重试不换 IP）。
- 许可：`licenses/baostock/TERMS.md`（仅本人非商业学术研究、本地缓存/归档、不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/baostock/TERMS.md`。
- 实测（2026-12-17）：`bs.query_forecast_report("sh.688827", start_date="2026-09-01", end_date="2026-12-17")` → 字段 `['code','profitForcastExpPubDate','profitForcastExpStatDate','profitForcastType','profitForcastAbstract','profitForcastChgPctUp','profitForcastChgPctDwn']`；行 `['sh.688827','2026-11-04','2026-09-30','预增','预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。','57.890000','37.650000']`。`sh.688033 *ST天宜` 2026-09-30 行：预增/减亏类型「减亏」，摘要「…亏损:22,000万元至28,000万元,同比上年增长:24.53%至40.7%…」，上限 40.70 / 下限 24.53。主通道同日 `stock_yjyg_em(date="20260930")` 对 sh688827 返回 3 个预测指标（归母净利润、扣非净利润、营业收入），其中归母净利润 `forecast_change_pct=47.77`、`forecast_type=预增`、`announcement_date=2026-11-04`——与 BaoStock 的 (57.89+37.65)/2=**47.77** 及类型/公告日期一致。

## 2. 行为与降级字段

- Provider：`BaostockProvider`（`src/baostock_provider.js`）capabilities 9→**10**（追加 `earningsForecast`）；`config/data_sources.json` 的 baostock.capabilities 同步加入 `earningsForecast`；新增 `EARNINGS_FORECAST_FIELDS`（11 字段，与 catalog 顺序一致）与 `_fetchEarningsForecast(p)`。
- 参数：`code`（默认 `sh600519`；裸 6 位/带前缀，转 `sh.600519`）；`report_date`（可选 `YYYY-MM-DD`/`YYYYMMDD`，按 BaoStock `profitForcastExpStatDate`（报告期/统计日期）过滤）；`start_date`+`end_date`（可选，须同时给且合法、start≤end）；都未给窗口时 end=当前上海日期（`now+8h` 的 UTC 日期）、start=end-730 天；`limit`（1–500，默认 50）。
- 取数：`this._call("forecast_report", { code: toBsCode(code), start_date: startDate, end_date: endDate }, "forecast_report")`；逐行映射：
  - `report_date` ← `profitForcastExpStatDate`（须为合法 `YYYY-MM-DD`；非法跳过；若给了 `report_date` 则只保留相等行）；
  - `code` ← `normalizeCode(row.code)`（`sh.688827`→`sh688827`）；
  - `name` = `null`；
  - `indicator` = 固定 `"归属于上市公司股东的净利润"`（BaoStock `profitForcast*` 字段为归母净利润预告；摘要亦写明「归属于上市公司股东的净利润」）；
  - `forecast_change` = `null`；`forecast_value` = `null`；
  - `forecast_change_pct` = `(profitForcastChgPctUp + profitForcastChgPctDwn) / 2`（两值均为数值时；保留 6 位小数；任一缺失则 `null`）；**这是对上下限的显式中点计算**，与主通道东财披露的变动幅度一致（47.77、32.615）；
  - `forecast_reason` ← `profitForcastAbstract`（摘要文本，含预计利润区间与同比说明——非严格的「业绩变动原因」，降级使用，见 degraded_note）；
  - `forecast_type` ← `profitForcastType`（如 预增/略增/减亏）；
  - `prior_year_value` = `null`；
  - `announcement_date` ← `profitForcastExpPubDate`（`YYYY-MM-DD` 或 null）；
  - `forecastType` 与 `abstract` 均为空的行跳过。
- 排序：`report_date` 降序、`announcement_date` 降序；按 `report_date|code|indicator` 去重（同一报告期保留最新公告）；截断 `limit`；无行 → `NO_DATA`（明确失败）。
- 返回：`data={code, report_date(请求的报告期或 null), date_range:{start,end}, count, fields, units:{forecast_value:"元", forecast_change_pct:"%", prior_year_value:"元"}, degraded:true, degraded_note, rows}`；`degraded_note` 说明仅归母净利润预告、indicator 固定、pct 为上下限中点、reason 为摘要、null 字段及与主通道口径差异。
- 与主通道差异（故**仅 failover、不做 cross-check**）：主通道按报告期返回全市场、含 3 类预测指标（归母/扣非/营收）、业绩变动文本、预测数值、变动原因、上年同期值；备用通道按单只股票 + 日期窗口、仅归母净利润 1 行、缺 name/forecast_change/forecast_value/prior_year_value。**主通道不支持 code 过滤**（返回报告期全市场），无法与备用通道的单股结果做稳定逐键交叉校验，故不加入 crosscheck。

## 3. 策略与容灾

- `config/source_policy.json`：新增 `order.earningsForecast = ["akshare", "baostock"]`（failover-only；**不配置** `crosscheck.earningsForecast` / `equivalents.earningsForecast`）。未新增 config 来源条目（baostock 已启用）。
- 拓扑影响：`resilience.summary` 由 `{total:19, crosscheck:9, failover_only:9, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}` → **`{total:20, crosscheck:9, failover_only:10, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；failover_only 10 = sector、valuation、companyProfile、news、aShareSpot、announcement、topShareholders、lhb、suspension、**earningsForecast[akshare,baostock]**；`single_source` 仍为 fundFlow；`order.macro` 仍不配置。配置来源 36 / 启用 28 不变。

## 4. 测试与验证

- 新增 `test/baostock_earnings_forecast.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 能力包含 earningsForecast + inspectSources/validateProvider 通过；bridge stub 返回 sh.688827 2026-09-30 两行（旧披露 2026-10-20 + 新披露 2026-11-04）、2025-12-31 行、坏日期行、空 type/abstract 行 → 默认窗口 2024-12-17..2026-12-17、2 行（2026-09-30、2025-12-31）；首行 indicator 「归属于上市公司股东的净利润」、pct 47.77、forecast_reason 摘要、forecast_type 预增、announcement_date 2026-11-04、name/forecast_change/forecast_value/prior_year_value null；第二行 pct 7.5；请求 `{code:"sh.688827",start_date:"2024-12-17",end_date:"2026-12-17"}`；显式 report_date=20260930 → 1 行（保留最新公告 pct 47.77）；显式 range + report_date=2025-12-31 + limit=1；
  2. 策略 `order.earningsForecast=["akshare","baostock"]`、无 crosscheck/equivalents；
  3. 错误：不支持能力 → CAPABILITY_NOT_SUPPORTED；非法 report_date/只给 start_date/start>end → INVALID_PARAM；空行 → NO_DATA（含 report_date 与默认两种消息）；bridge 错误码透传；bridge 抛错 → BAOSTOCK_BRIDGE_ERROR。
- 更新既有断言：`test/baostock.test.js`、`test/sources.test.js` 的 capabilities 列表加 `"earningsForecast"`。`python -m py_compile scripts/baostock_bridge.py`、`node --check src/baostock_provider.js` → exit 0。
- `npm test` → **274/274 通过**（271 + 新增 3）。
- 真实取数（只读）：`fetch earningsForecast --sources ghost,baostock --params '{"code":"sh688827","report_date":"20260930"}' --json` → **exit 0**（约 3 秒）：`ok=true, source=baostock, rows=1, report_date=2026-09-30, range=2024-12-18..2026-12-18（上海日期已为 12-18）, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；row：`2026-09-30|sh688827|indicator=归属于上市公司股东的净利润|type=预增|pct=47.77|ann=2026-11-04|name/change/value/prior=null`；reason 摘要「预计2026年1-9月归属于上市公司股东的净利润盈利:6,800万元至7,800万元,同比上年增长:37.65%至57.89%。」。与主通道同日 sh688827 归母净利润行（pct 47.77、type 预增、ann 2026-11-04、indicator 同名）一致；主通道另有扣非/营业收入两行、备用通道不含（已文档化）。
- 受控聚合（`aggregate --params`）：`aggregate earningsForecast --source baostock --params '{"code":"sh688827","report_date":"20260930"}' --json` → **exit 0**（约 1 秒）、`record_count=1`、`archive={file:"earningsForecast/2026-12-17.jsonl", written:1, total_records:51, batch_id:"batch-20261217T161140300Z-270926d2"}`。抽检：`key="2026-09-30|sh688827|归属于上市公司股东的净利润"`、`source="baostock"`、`authorization="open-licensed"`、`authorization_ref="licenses/baostock/TERMS.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={"code":"sh688827","report_date":"20260930"}`、`value={report_date:"2026-09-30",code:"sh688827",name:null,indicator:"归属于上市公司股东的净利润",forecast_change:null,forecast_value:null,forecast_change_pct:47.77,forecast_reason:"预计2026年1-9月…",forecast_type:"预增",prior_year_value:null,announcement_date:"2026-11-04"}`；`aggregation_log.jsonl` 末条同批次（time 2026-12-17T16:11:40.302Z，params 含 code/report_date）。
- `check --json` → **exit 0**、ok=true：**8949 条 / 98 文件 / v2 8896 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8781 / synthetic 168；`baostock=345`（341+3 suspension+1 earningsForecast）、`akshare=4930`、statcan=24、`akshare_announcement_cninfo=3`、`akshare_topshareholders_sina=10`、`akshare_lhb_sina=71`。
- `api:docs:check`、`data:docs:check` → exit 0（生成文档在 baostock capabilities 更新后已重新生成）。
- 全量 `healthcheck --write --json`（约 137 秒）→ exit 1：`summary={total:20, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:10, single_source:1, no_source:0}`；failover_only 10（含 **earningsForecast[akshare,baostock]**）；本次上游瞬态：`ecb:ECB_HTTP_ERROR`（ECB API 返回 HTTP 503；macro 用其余 7 源 overlap 56 / compared 224 / discrepancies 0 → consistent；partial_failures=1）；其余：quote/kline/finance/tradeCalendar/dividend/shareholderCount/indexMembership consistent，indexConstituent inconsistent（4 处名称格式差异）；快照 `reports/healthcheck-20261217T161408-990Z.json`。
- 8766 重启后（PID 23040，`/api/health` ok）：`providers=28`（不变）；`baostock` Provider capabilities `["quote","kline","tradeCalendar","indexConstituent","indexMembership","companyProfile","valuation","finance","suspension","earningsForecast"]`、authorization open-licensed、ref `licenses/baostock/TERMS.md`；`source_registry.summary={total:36, enabled:28, pending_authorization:7, blocked:0, excluded:1, requested_external:35}`；`resilience.summary={total:20, crosscheck:9, failover_only:10, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.earningsForecast={mode:"failover_only", order_available:["akshare","baostock"], crosscheck_configured:false, crosscheck_available:[]}`；`latest_healthcheck=healthcheck-20261217T161408-990Z.json`（earningsForecast failover_only；macro consistent 56/224/0、failed=[ecb:ECB_HTTP_ERROR HTTP 503]）；`source_breakdown.earningsForecast` → akshare 50 / baostock 1（均 open-licensed）；`recent_batches[0]`=新批次（earningsForecast、1 条、sources=[baostock]、archive_file earningsForecast/2026-12-17.jsonl、params 含 code/report_date）；`/api/overview` `archive={total_records:8949, files:98, schema_v2_records:8896, legacy_records:53, duplicate_snapshots:2666, baostock:345, akshare_lhb_sina:71, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0、dup 2666。

## 5. 限制与说明

- 备用通道为**降级备份**：仅覆盖「归属于上市公司股东的净利润」预告 1 行/报告期；`name`/`forecast_change`/`forecast_value`/`prior_year_value` 为 null；`forecast_change_pct` 为 BaoStock 上下限中点（`(up+down)/2`，显式计算，与主通道东财一致）；`forecast_reason` 为 BaoStock 摘要文本（不是主通道的结构化「业绩变动原因」）；`indicator` 固定为「归属于上市公司股东的净利润」。
- 仅用于主通道失败时的业绩预告检索（`order.earningsForecast` failover-only，不做交叉校验/等价声明）；受 BaoStock 官方限制：每日 50000 次、不支持并发；项目经既有 bridge 串行 + 预算 40000 + 黑名单保护；不重试、不换 IP；无数据 → `NO_DATA`。
- 主通道默认一次返回报告期全市场（limit 50/2000），备用通道默认只查 code（默认 sh600519）——failover 后调用方应带 `code`（与 `report_date`）以获得目标股票的结果；未带 `report_date` 时返回窗口内各报告期（降序，最多 limit 行）。

仅为学术研究数据整理，不构成投资建议。
