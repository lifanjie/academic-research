# `topShareholders` 备用频道：`akshare_topshareholders_sina`（新浪财经十大股东，failover-only，2026-12-17 第 42 轮新增）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 2 轮：为 ashareapi 字段对应的 `topShareholders`（十大股东：`code`/`report_period`/`holder_scope`/`rank`/`shareholder_name`/`holder_nature`/`share_class`/`shares`/`holding_ratio`/`share_change`/`share_change_text`/`change_ratio`，主键 `code|report_period|holder_scope|rank`）增加第二个获取通道——AKShare 的新浪财经 `stock_main_stock_holder`（主要股东/十大股东，按股票代码返回历史各期）。主通道（`akshare` → 东方财富 `stock_gdfx_top_10_em` + `stock_gdfx_free_top_10_em`，同时含十大股东与十大流通股东及变动数据）保持不变。

## 1. 来源与许可

- 通道：AKShare `stock_main_stock_holder(symbol=...)`（新浪财经；返回列：`编号`、`股东名称`、`持股数量`、`持股比例`、`股本性质`、`截至日期`、`公告日期`、`股东说明`、`股东总数`、`平均持股数`）；经项目受控 bridge 新 action `top_shareholders_sina` 调用（白名单、串行、最小间隔、超时与输出限制沿用 `src/akshare_bridge.js`）。
- 许可：同属 AKShare 已确认的学术研究使用范围 `licenses/akshare/LICENSE.md`（仅本人非商业学术研究、本地缓存/归档、不公开不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/akshare/LICENSE.md`，与既有 `akshare_announcement_cninfo`、`akshare_dividend_cninfo`、`akshare_shareholder_cninfo` 等备用频道一致。
- 实测（2026-12-17）：`stock_main_stock_holder(symbol="600519")` 返回 906 行、10 列；2026-09-30 期十大股东：#1 中国贵州茅台酒厂(集团)有限责任公司 681282935 股 / 54.50%；#2 贵州省国有资本运营有限责任公司 56996777 股 / 4.56%；#3 香港中央结算有限公司（股数与比例为 NaN → 映射为 null）；#4 贵州茅台酒厂(集团)技术开发有限公司 27849688 股 / 2.23%。

## 2. 行为与降级字段

- Provider：`AKShareTopShareholdersSinaProvider`（`src/akshare_provider.js`；id `akshare_topshareholders_sina`；capabilities `["topShareholders"]`）。
- 参数：`code`（默认 `sh600519`；支持裸 6 位/带前缀）；`date`（可选 `YYYY-MM-DD`/`YYYYMMDD`；不传时取接口返回数据中最新 `截至日期`）；`limit`（1–100，默认 50）。
- 映射：`编号`→`rank`、`股东名称`→`shareholder_name`、`股本性质`→`share_class`、`持股数量`→`shares`、`持股比例`→`holding_ratio`；`截至日期`（规范 `YYYY-MM-DD`）→`report_period`；`holder_scope` 固定 `"top10_holders"`；`holder_nature`/`share_change`/`share_change_text`/`change_ratio` 为 `null`（降级）；只保留 `截至日期 = report_period` 的行；`degraded=true` + `degraded_note`；按 `rank` 升序、同 rank 去重、截断 `limit`；缺名次/名称/非法日期的行跳过；无行 → `NO_DATA`。
- 与主通道的差异（故**仅 failover、不做 cross-check**）：主通道同时返回 `top10_holders` 与 `top10_float_holders` 并含 `holder_nature`/`share_change`/`share_change_text`/`change_ratio`；备用通道仅 `top10_holders`、变动字段为 null、`share_class` 来自 `股本性质`，两者口径不同不能逐键比较。
- bridge：`scripts/akshare_bridge.py` 新增常量 `TOP_SHAREHOLDERS_SINA_ACTION="top_shareholders_sina"`、加入 `ALLOWED_ACTIONS`（88→**89** 个 action）、`call_top_shareholders_sina(ak, pd, params)`（`require_symbol`；调用 `ak.stock_main_stock_holder(symbol=symbol)`；`截至日期`/`公告日期` 规范为 `YYYY-MM-DD`；返回 rows/columns）与 dispatch 分支（`source="akshare.stock_main_stock_holder"`、`symbol=require_symbol(params)`）。

## 3. 策略与容灾

- `config/data_sources.json` 新增条目 `akshare_topshareholders_sina`（enabled=true、authorization=open-licensed、authorization_ref=licenses/akshare/LICENSE.md、provider_module `src/akshare_provider.js`、provider_class `AKShareTopShareholdersSinaProvider`、capabilities `["topShareholders"]`、license_confirmed_at=2026-12-16、blockers=[]）。
- `config/source_policy.json`：新增 `order.topShareholders = ["akshare", "akshare_topshareholders_sina"]`（failover-only；**不配置** `crosscheck.topShareholders` / `equivalents.topShareholders`）。
- 拓扑影响：`resilience.summary` 由 `{total:16, crosscheck:9, failover_only:6, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}` → **`{total:17, crosscheck:9, failover_only:7, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**（failover_only 新增 `topShareholders[akshare,akshare_topshareholders_sina]`；failover_only 7 = sector、valuation、companyProfile、news、aShareSpot、announcement、topShareholders；`single_source` 仍为 fundFlow；`order.macro` 仍不配置）。

## 4. 测试与验证

- 新增 `test/akshare_topshareholders_sina.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 元数据/注册校验（inspectSources + validateProvider）与映射：默认取最新报告期 2026-09-30、仅 top10_holders、降级 null 字段、share_class ← 股本性质、按 rank 排序与去重、跳过无名次/无名称/坏日期；默认 code→`600519`；显式 date=2026-06-30 过滤与 limit=1；
  2. 策略：`order.topShareholders=["akshare","akshare_topshareholders_sina"]`、`crosscheck.topShareholders`/`equivalents.topShareholders` 为 undefined；
  3. 错误：`CAPABILITY_NOT_SUPPORTED`、非法 date → `INVALID_PARAM`、空数据/指定报告期无数据 → `NO_DATA`、bridge 失败码透传、bridge 抛错 → `AKSHARE_BRIDGE_ERROR`。
- `python -m py_compile scripts/akshare_bridge.py` → exit 0；`node --check src/akshare_provider.js` → exit 0。
- 计数断言更新：`test/sources.test.js`（total 34→35、enabled 26→27、requested_external 33→34 ×2、已启用排除列表/ids 加 `akshare_topshareholders_sina`）、`test/admin.test.js`（requested_external 34、enabled 27）、`test/http_api.test.js`、`test/mcp.test.js`（enabled 27）。生成文档已重新生成（`docs/data-dictionary.*`、`docs/api/*`）。
- 真实取数（只读）：`fetch topShareholders --sources ghost,akshare_topshareholders_sina --params '{"code":"sh600519"}' --json` → **exit 0**（约 2 秒）：`ok=true, source=akshare_topshareholders_sina, rows=10, report_period=2026-09-30, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `akshare_topshareholders_sina:ok`；#1 中国贵州茅台酒厂(集团)有限责任公司 shares=681282935 ratio=54.5 class=流通A股；#2 贵州省国有资本运营有限责任公司 shares=56996777 ratio=4.56；#3 香港中央结算有限公司 shares=null ratio=null（源数据 NaN → null）；#4 贵州茅台酒厂(集团)技术开发有限公司 shares=27849688 ratio=2.23；`holder_nature=null`。
- 受控聚合：`aggregate topShareholders --source akshare_topshareholders_sina --json` → **exit 0**（约 2 秒）、`record_count=10`、`archive={file:"topShareholders/2026-12-17.jsonl", written:10, total_records:30, batch_id:"batch-20261217T153639586Z-367c7c7e"}`。抽检：`key="sh600519|2026-09-30|top10_holders|1"`、`source="akshare_topshareholders_sina"`、`authorization="open-licensed"`、`authorization_ref="licenses/akshare/LICENSE.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={"code":"sh600519"}`、`value={report_period:"2026-09-30",holder_scope:"top10_holders",rank:1,shareholder_name:"中国贵州茅台酒厂(集团)有限责任公司",holder_nature:null,share_class:"流通A股",shares:681282935,holding_ratio:54.5,share_change:null,share_change_text:null,change_ratio:null}`。
- `check --json`（聚合后）→ **exit 0**、ok=true：**8874 条 / 95 文件 / v2 8821 / legacy 53 / duplicate_snapshots 2655 / errors 0 / provider 契约 83/83**；open-licensed 8706 / synthetic 168；`akshare_topshareholders_sina=10`、`akshare=4930`、statcan=24、`akshare_announcement_cninfo=3`、baostock=341。
- `npm test` → **264/264 通过**（261 + 新增 3）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（约 232 秒）→ exit 1：`summary={total:17, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:7, single_source:1, no_source:0}`；failover_only 7 = sector、valuation、companyProfile、news、aShareSpot、announcement、**topShareholders[akshare,akshare_topshareholders_sina]**；本次上游瞬态：`ecb:ECB_TIMEOUT`（macro 用其余 7 源 overlap 56 / compared 224 / discrepancies 0 → consistent；partial_failures=1）；其余：quote/kline/finance/tradeCalendar/dividend/shareholderCount/indexMembership consistent，indexConstituent inconsistent（4 处名称格式差异）；快照 `reports/healthcheck-20261217T154043-805Z.json`。
- 8766 重启后（PID 1104，`/api/health` ok）：`providers=27`；`akshare_topshareholders_sina` Provider enabled/open-licensed/ref `licenses/akshare/LICENSE.md`/capabilities=["topShareholders"]；`source_registry.summary={total:35, enabled:27, pending_authorization:7, blocked:0, excluded:1, requested_external:34}`；`resilience.summary={total:17, crosscheck:9, failover_only:7, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.topShareholders={mode:"failover_only", order_available:["akshare","akshare_topshareholders_sina"], crosscheck_configured:false, crosscheck_available:[]}`；`resilience.announcement` 仍 failover_only；`latest_healthcheck=healthcheck-20261217T154043-805Z.json`（topShareholders failover_only；macro consistent 56/224/0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.topShareholders` → akshare 20 / akshare_topshareholders_sina 10（均 open-licensed）；`recent_batches[0]`=新批次（topShareholders、10 条、sources=[akshare_topshareholders_sina]、batch_id、archive_file topShareholders/2026-12-17.jsonl）；`/api/overview` `archive={total_records:8874, files:95, schema_v2_records:8821, legacy_records:53, duplicate_snapshots:2655, akshare_topshareholders_sina:10, akshare_announcement_cninfo:3, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0。

## 5. 限制与说明

- 备用频道为**降级备份**：仅 `holder_scope=top10_holders`（十大股东），不含十大流通股东；`holder_nature`/`share_change`/`share_change_text`/`change_ratio` 为 null；`share_class` 来自 `股本性质`；源数据 NaN → null（如 #3 香港中央结算有限公司的持股数量/比例）。
- 仅用于主通道失败时对特定股票的十大股东检索（`order.topShareholders` failover-only，不做交叉校验/等价声明）；受 AKShare 底层（新浪财经）限流约束：bridge 串行 + 最小间隔；不重试、不绕过。
- 未加入 `crosscheck.topShareholders`：两通道范围（top10_holders + top10_float_holders vs top10_holders）与字段（变动数据缺失）口径不同。

仅为学术研究数据整理，不构成投资建议。
