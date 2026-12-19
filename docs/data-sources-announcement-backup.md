# `announcement` 备用频道：`akshare_announcement_cninfo`（巨潮资讯公告，failover-only，2026-12-17 第 41 轮新增）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 1 轮：为 ashareapi 字段对应的 `announcement`（上市公司公告：`code`/`name`/`title`/`notice_type`/`date`/`url`，主键 `code|date|title`）增加**第二个获取通道**——AKShare 的巨潮资讯公告接口 `stock_zh_a_disclosure_report_cninfo`。主通道（`akshare` → 东方财富 `stock_notice_report`，按日全市场公告）保持不变。

## 1. 来源与许可

- 通道：AKShare `stock_zh_a_disclosure_report_cninfo(symbol, market="沪深京", start_date, end_date)`，底层为巨潮资讯网（cninfo）公告检索；经项目受控 bridge 新 action `announcement_cninfo` 调用（白名单、串行、最小间隔、超时与输出限制沿用 `src/akshare_bridge.js`；不发散请求、不绕过访问控制）。
- 许可：同属 AKShare 已确认的学术研究使用范围 `licenses/akshare/LICENSE.md`（仅本人非商业学术研究、本地缓存/归档、不公开不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/akshare/LICENSE.md`，与已有的 `akshare_dividend_cninfo`、`akshare_shareholder_cninfo`、`akshare_news_ths`、`akshare_sector_sina` 等备用频道同一处理。
- 实测（2026-12-17）：`stock_zh_a_disclosure_report_cninfo(symbol="600519", market="沪深京", start_date="20261001", end_date="20261217")` 返回 8 行、列 `['代码','简称','公告标题','公告时间','公告链接']`（含 `贵州茅台2026年中期权益分派实施公告` 2026-12-12 等）。

## 2. 行为与降级字段

- Provider：`AKShareAnnouncementCninfoProvider`（`src/akshare_provider.js`；id `akshare_announcement_cninfo`；capabilities `["announcement"]`）。
- 参数：`code`（默认 `sh600519`；支持 `600519`/`sh600519`/`sz…`）；`date`（窗口结束日，`YYYY-MM-DD`/`YYYYMMDD`，默认 `now` 的 UTC 日期）；`days`（回看天数 1–365，默认 30；窗口 = `[date-days, date]`）；`limit`（1–500，默认 50）；`category` 仅支持 `全部`/缺省（其他值返回 `INVALID_PARAM`，因巨潮接口不按主通道类别过滤）。
- 映射：`代码`→`code`（规范为 sh/sz/bj 前缀）、`简称`→`name`、`公告标题`→`title`、`公告时间`→`date`（校验 `YYYY-MM-DD`；非法为 null）、`公告链接`→`url`、`notice_type=null`（降级）；`degraded=true` + `degraded_note`；按 `date` 倒序 + `title` 排序；按 `code|date|title` 去重后截断到 `limit`。无效行（缺代码/标题、代码不可识别）跳过。
- 与主通道的差异（故**仅 failover、不做 cross-check**）：主通道按「某日全市场」返回并带 `notice_type`；备用通道按「单只股票 + 日期窗口」返回、无 `notice_type`；两者公告集合口径不同，不能逐键比较。
- bridge：`scripts/akshare_bridge.py` 新增常量 `ANNOUNCEMENT_CNINFO_ACTION="announcement_cninfo"`、加入 `ALLOWED_ACTIONS`（87→88 个 action）、`call_announcement_cninfo(ak, pd, params)`（校验 6 位数字 symbol、`market` 仅 `沪深京`、`YYYYMMDD` start/end 且 start≤end；调用 akshare；`公告时间` 规范为 `YYYY-MM-DD`；`json` 输出 rows/columns）与 dispatch 分支（`source="akshare.stock_zh_a_disclosure_report_cninfo"`，`symbol=require_symbol(params)`）。

## 3. 策略与容灾

- `config/data_sources.json` 新增条目 `akshare_announcement_cninfo`（enabled=true、authorization=open-licensed、authorization_ref=licenses/akshare/LICENSE.md、provider_module `src/akshare_provider.js`、provider_class `AKShareAnnouncementCninfoProvider`、capabilities `["announcement"]`、license_confirmed_at=2026-12-16）。
- `config/source_policy.json`：新增 `order.announcement = ["akshare", "akshare_announcement_cninfo"]`（failover-only；**不配置** `crosscheck.announcement` / `equivalents.announcement`）。主源失败时按顺序切换到备用频道；`INVALID_PARAM`（如非「全部」category）不切换。
- 拓扑影响：`resilience.summary` 由 `{total:15, crosscheck:9, failover_only:5, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}` → **`{total:16, crosscheck:9, failover_only:6, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**（failover_only 新增 `announcement[akshare,akshare_announcement_cninfo]`）；`single_source` 仍为 fundFlow；`order.macro` 仍不配置。

## 4. 测试与验证

- 新增 `test/akshare_announcement_cninfo.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 元数据/注册校验（inspectSources + validateProvider）与映射（去重/排序/limit/notice_type null/degraded_note/默认窗口 2026-11-16..2026-12-16 → `20261116`/`20261216`、显式 code/date/days）；默认 code `600519`、limit 9999 裁剪；
  2. 策略：`order.announcement=["akshare","akshare_announcement_cninfo"]`、`crosscheck.announcement`/`equivalents.announcement` 为 undefined；
  3. 错误：`CAPABILITY_NOT_SUPPORTED`、非「全部」category → `INVALID_PARAM`、非法 date → `INVALID_PARAM`、bridge 失败码透传、bridge 抛错 → `AKSHARE_BRIDGE_ERROR`。
- `python -m py_compile scripts/akshare_bridge.py` → exit 0；`node --check src/akshare_provider.js` → exit 0。
- 计数断言更新：`test/sources.test.js`（total 33→34、enabled 25→26、requested_external 32→33 ×2、已启用排除列表/ids 加 `akshare_announcement_cninfo`）、`test/admin.test.js`（requested_external 33、enabled 26）、`test/http_api.test.js`、`test/mcp.test.js`（enabled 26）。生成文档已重新生成（`docs/data-dictionary.*`、`docs/api/*`）。
- 真实取数（只读）：`fetch announcement --sources ghost,akshare_announcement_cninfo --params '{"code":"sh600519","limit":5}' --json` → **exit 0**（约 2 秒）：`ok=true, source=akshare_announcement_cninfo, rows=3, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `akshare_announcement_cninfo:ok`；样例：`sh600519|2026-12-12|贵州茅台2026年中期权益分派实施公告`、`2026-11-28|贵州茅台2026年中期利润分配方案公告`、`2026-11-28|贵州茅台第五届董事会2026年度第八次会议决议公告`（`notice_type=null`）。
- 受控聚合：`aggregate announcement --source akshare_announcement_cninfo --json` → **exit 0**（约 2 秒）、`record_count=3`、`archive={file:"announcement/2026-12-17.jsonl", written:3, total_records:103, batch_id:"batch-20261217T152644787Z-8d5b680b"}`。抽检：`key="sh600519|2026-12-12|贵州茅台2026年中期权益分派实施公告"`、`source="akshare_announcement_cninfo"`、`authorization="open-licensed"`、`authorization_ref="licenses/akshare/LICENSE.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={"limit":50}`、`value.notice_type=null`、`value.url` 为 cninfo 公告链接。
- `check --json`（聚合后）→ **exit 0**、ok=true：**8864 条 / 94 文件 / v2 8811 / legacy 53 / duplicate_snapshots 2655 / errors 0 / provider 契约 83/83**；open-licensed 8696 / synthetic 168；`akshare_announcement_cninfo=3`、`akshare=4930`、statcan=24、baostock=341。
- `npm test` → **261/261 通过**（258 + 新增 3）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（约 135 秒）→ exit 1：`summary={total:16, multi_source:9, consistent:7, inconsistent:1, no_overlap:1, failed:0, partial_failures:1, failover_only:6, single_source:1, no_source:0}`；`announcement` = `failover_only`（avail akshare、akshare_announcement_cninfo）；本次 macro 遇上游瞬态 `bis:BIS_NETWORK_ERROR`、`ecb:ECB_TIMEOUT` → 其余 6 源 overlap 0 → `no_overlap`（partial_failures=1）；其余多源结果与之前一致（quote/kline/finance/tradeCalendar/dividend/shareholderCount/indexMembership consistent；indexConstituent inconsistent 4 处名称差异）；快照 `reports/healthcheck-20261217T152912-499Z.json`。
- 8766 重启后（PID 15184，`/api/health` ok）：`providers=26`；`akshare_announcement_cninfo` Provider enabled/open-licensed/ref `licenses/akshare/LICENSE.md`/capabilities=["announcement"]；`source_registry.summary={total:34, enabled:26, pending_authorization:7, blocked:0, excluded:1, requested_external:33}`；`resilience.summary={total:16, crosscheck:9, failover_only:6, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.announcement={mode:"failover_only", order_available:["akshare","akshare_announcement_cninfo"], crosscheck_configured:false, crosscheck_available:[]}`；`latest_healthcheck=healthcheck-20261217T152912-499Z.json`（announcement failover_only；macro no_overlap/0/0/0、failed=[bis:BIS_NETWORK_ERROR, ecb:ECB_TIMEOUT]）；`source_breakdown.announcement` → akshare 100 / akshare_announcement_cninfo 3（均 open-licensed）；`recent_batches[0]` = 新批次（announcement、3 条、sources=[akshare_announcement_cninfo]、batch_id、archive_file announcement/2026-12-17.jsonl）；`/api/overview` `archive={total_records:8864, files:94, schema_v2_records:8811, legacy_records:53, duplicate_snapshots:2655, akshare_announcement_cninfo:3, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0。

## 5. 限制与说明

- 备用频道为**降级备份**：`notice_type` 为 null、不按公告类别过滤、按单只股票+窗口而非按日全市场；只用于主通道失败时对特定股票的公告检索（`order.announcement` failover-only，不做交叉校验/等价声明）。
- 受 AKShare 底层（巨潮资讯）限流约束：bridge 串行 + 最小间隔（东财 action 额外 1000ms 的冷却/限流保护照常作用于 bridge 进程）；不重试、不绕过；若上游限流/失败按 bridge 错误码上报。
- 未加入 `crosscheck.announcement`：两个通道的公告集合口径不同（单日全市场 vs 单股窗口、类别与 notice_type 缺失），如未来要交叉校验需先有共同范围（如同一股票同窗口主通道数据）并另行评审。

仅为学术研究数据整理，不构成投资建议。
