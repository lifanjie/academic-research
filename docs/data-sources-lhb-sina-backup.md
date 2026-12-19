# `lhb` 备用频道：`akshare_lhb_sina`（新浪财经龙虎榜每日明细，failover-only，2026-12-17 第 43 轮新增）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 3 轮：为 ashareapi 字段对应的 `lhb`（龙虎榜明细：`date`/`code`/`name`/`reason`/`net_buy`/`close`/`pct_change`/`lhb_buy`/`lhb_sell`/`lhb_amount`/`market_amount`/`net_buy_ratio`/`amount_ratio`/`turnover_rate`/`float_market_cap`/`interpret`/`after_1d`/`after_2d`/`after_5d`/`after_10d`，主键 `date|code`）增加第二个获取通道——AKShare 的新浪财经 `stock_lhb_detail_daily_sina(date)`（龙虎榜每日明细，按单日返回）。主通道（`akshare` → 东方财富 `stock_lhb_detail_em`，按日期区间、含龙虎榜买卖额/净买额/上榜后表现）保持不变。

## 1. 来源与许可

- 通道：AKShare `stock_lhb_detail_daily_sina(date="YYYYMMDD")`（新浪财经；返回列：`序号`、`股票代码`、`股票名称`、`收盘价`、`对应值`、`成交量`、`成交额`、`指标`）；经项目受控 bridge 新 action `lhb_detail_sina` 调用（白名单、串行、最小间隔、超时与输出限制沿用 `src/akshare_bridge.js`）。
- 许可：同属 AKShare 已确认的学术研究使用范围 `licenses/akshare/LICENSE.md`（仅本人非商业学术研究、本地缓存/归档、不公开不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/akshare/LICENSE.md`，与既有 `akshare_announcement_cninfo`、`akshare_topshareholders_sina` 等备用频道一致。
- 实测（2026-12-17）：`stock_lhb_detail_daily_sina(date="20261216")` 返回 73 行、8 列；样例：000158 常山北明 收盘价 20.39 指标「跌幅偏离值达7%的证券」；000521 长虹美菱 5.21。受控聚合默认日期 2026-12-17 实际写入 71 行（去重/无效行过滤后，见 §4）。

## 2. 行为与降级字段

- Provider：`AKShareLhbSinaProvider`（`src/akshare_provider.js`；id `akshare_lhb_sina`；capabilities `["lhb"]`）。
- 参数：`date`（`YYYYMMDD` 或 `YYYY-MM-DD`；`trade_date` 同义；缺省取 `now` 的 UTC 日期）；`limit`（1–500，默认 200，与主通道一致）。
- 映射：`股票代码`→`code`（规范 sh/sz/bj 前缀）、`股票名称`→`name`、`指标`→`reason`（原样，可能为 null）、`收盘价`→`close`；`date`=查询日；其余 `net_buy`/`pct_change`/`lhb_buy`/`lhb_sell`/`lhb_amount`/`market_amount`/`net_buy_ratio`/`amount_ratio`/`turnover_rate`/`float_market_cap`/`interpret`/`after_1d`/`after_2d`/`after_5d`/`after_10d` 为 `null`（降级）；`对应值`/`成交量`/`成交额` 因口径与单位不确定**不映射**（避免错误语义）；按 `date|code|reason` 去重（同股多条不同上榜指标保留多条，主键 `date|code` 的重复与主通道行为一致——`check` 计入 duplicate_snapshots 不等于损坏）；按 `code` 升序（稳定排序，同码保持源顺序）；截断 `limit`；跳过缺代码行；空数据 → `NO_DATA`；`degraded=true` + `degraded_note`；`date_range={start,end}` 为查询日紧凑格式。
- 与主通道差异（故**仅 failover、不做 cross-check**）：主通道按日期区间返回、含龙虎榜买卖额/净买额/各占比/换手率/流通市值/解读/上榜后表现；备用通道单日、仅 5 个字段有值；两者口径不同不能逐键比较。
- bridge：`scripts/akshare_bridge.py` 新增常量 `LHB_SINA_ACTION="lhb_detail_sina"`、加入 `ALLOWED_ACTIONS`（89→**90** 个 action）、`call_lhb_detail_sina(ak, pd, params)`（校验 `YYYYMMDD` date；`ak.stock_lhb_detail_daily_sina(date=date)`；返回 rows/columns）与 dispatch 分支（`source="akshare.stock_lhb_detail_daily_sina"`、`symbol=None`）。

## 3. 策略与容灾

- `config/data_sources.json` 新增条目 `akshare_lhb_sina`（enabled=true、authorization=open-licensed、authorization_ref=licenses/akshare/LICENSE.md、provider_module `src/akshare_provider.js`、provider_class `AKShareLhbSinaProvider`、capabilities `["lhb"]`、license_confirmed_at=2026-12-16、blockers=[]）。
- `config/source_policy.json`：新增 `order.lhb = ["akshare", "akshare_lhb_sina"]`（failover-only；**不配置** `crosscheck.lhb` / `equivalents.lhb`）。
- 拓扑影响：`resilience.summary` 由 `{total:17, crosscheck:9, failover_only:7, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}` → **`{total:18, crosscheck:9, failover_only:8, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**（failover_only 新增 `lhb[akshare,akshare_lhb_sina]`；failover_only 8 = sector、valuation、companyProfile、news、aShareSpot、announcement、topShareholders、lhb；`single_source` 仍为 fundFlow；`order.macro` 仍不配置）。

## 4. 测试与验证

- 新增 `test/akshare_lhb_sina.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 元数据/注册校验（inspectSources + validateProvider）与映射：默认日期 now UTC 2026-12-16 → 请求 `{date:"20261216"}`；仅 date/code/name/reason/close 有值；`对应值/成交量/成交额` 不映射；同 date/code/reason 去重、同股不同指标保留；按 code 升序；`limit=1`；`date`/`trade_date` 显式传入；
  2. 策略：`order.lhb=["akshare","akshare_lhb_sina"]`、`crosscheck.lhb`/`equivalents.lhb` 为 undefined；
  3. 错误：`CAPABILITY_NOT_SUPPORTED`、非法 date → `INVALID_PARAM`、空数据 → `NO_DATA`、bridge 失败码透传、bridge 抛错 → `AKSHARE_BRIDGE_ERROR`。
- `python -m py_compile scripts/akshare_bridge.py` → exit 0；`node --check src/akshare_provider.js` → exit 0。
- 计数断言更新：`test/sources.test.js`（total 35→36、enabled 27→28、requested_external 34→35 ×2、已启用排除列表/ids 加 `akshare_lhb_sina`）、`test/admin.test.js`（requested_external 35、enabled 28）、`test/http_api.test.js`、`test/mcp.test.js`（enabled 28）。生成文档已重新生成（`docs/data-dictionary.*`、`docs/api/*`）。
- 真实取数（只读）：`fetch lhb --sources ghost,akshare_lhb_sina --params '{"date":"20261216","limit":5}' --json` → **exit 0**（约 2 秒）：`ok=true, source=akshare_lhb_sina, rows=5, count=5, date_range=20261216, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `akshare_lhb_sina:ok`；样例：`2026-12-16|bj920023|*ST田野|reason=null|close=0.55|net_buy=null`、`2026-12-16|bj920092|汉鑫科技|换手率达20%的证券|close=39.7`、`2026-12-16|bj920113|邦泽创科|换手率达20%的证券|close=33.79`、`2026-12-16|bj920309|菊乐股份|换手率达20%的证券|close=38.09`、`2026-12-16|sh600103|青山纸业|涨幅偏离值达7%的证券|close=3.5`。
- 受控聚合：`aggregate lhb --source akshare_lhb_sina --json` → **exit 0**（约 2 秒）、`record_count=71`、`archive={file:"lhb/2026-12-17.jsonl", written:71, total_records:274, batch_id:"batch-20261217T154733442Z-31a5c129"}`，`params={}`（默认日期为 now 的 UTC 日期 2026-12-17）。抽检：`key="2026-12-17|bj920023"`、`source="akshare_lhb_sina"`、`authorization="open-licensed"`、`authorization_ref="licenses/akshare/LICENSE.md"`、`data_status="open-licensed"`、`schema_version=2`、`value={date:"2026-12-17",code:"bj920023",name:"*ST田野",reason:null,net_buy:null,close:0.53,...}`；`data/lhb/2026-12-17.jsonl` 共 71 行全部为该频道。
- `check --json`（聚合后）→ **exit 0**、ok=true：**8945 条 / 96 文件 / v2 8892 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8777 / synthetic 168；`akshare_lhb_sina=71`、`akshare=4930`、statcan=24、`akshare_announcement_cninfo=3`、`akshare_topshareholders_sina=10`、baostock=341。（duplicate_snapshots 2655→2666 增量 11 来自龙虎榜同股多条不同上榜指标共用主键 `date|code`，属于 check 的重复快照提示而非错误；主通道历史记录亦有同类重复。）
- `npm test` → **267/267 通过**（264 + 新增 3）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json`（约 213 秒）→ exit 1：`summary={total:18, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:8, single_source:1, no_source:0}`；failover_only 8 = sector、valuation、companyProfile、news、aShareSpot、announcement、topShareholders、**lhb[akshare,akshare_lhb_sina]**；本次上游瞬态：`ecb:ECB_TIMEOUT`（macro 用其余 7 源 overlap 56 / compared 224 / discrepancies 0 → consistent；partial_failures=1）；其余：quote/kline/finance/tradeCalendar/dividend/shareholderCount/indexMembership consistent，indexConstituent inconsistent（4 处名称格式差异）；快照 `reports/healthcheck-20261217T155120-170Z.json`。
- 8766 重启后（PID 16400，`/api/health` ok）：`providers=28`；`akshare_lhb_sina` Provider enabled/open-licensed/ref `licenses/akshare/LICENSE.md`/capabilities=["lhb"]；`source_registry.summary={total:36, enabled:28, pending_authorization:7, blocked:0, excluded:1, requested_external:35}`；`resilience.summary={total:18, crosscheck:9, failover_only:8, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.lhb={mode:"failover_only", order_available:["akshare","akshare_lhb_sina"], crosscheck_configured:false, crosscheck_available:[]}`；`resilience.topShareholders` 仍 failover_only；`latest_healthcheck=healthcheck-20261217T155120-170Z.json`（lhb failover_only；macro consistent 56/224/0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.lhb` → akshare 200 / akshare_lhb_sina 71 / synthetic 3（records；latest 分别为 174/60/1）；`recent_batches[0]`=新批次（lhb、71 条、sources=[akshare_lhb_sina]、batch_id、archive_file lhb/2026-12-17.jsonl）；`/api/overview` `archive={total_records:8945, files:96, schema_v2_records:8892, legacy_records:53, duplicate_snapshots:2666, akshare_lhb_sina:71, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0、dup 2666。

## 5. 限制与说明

- 备用频道为**降级备份**：按单日（非日期区间）、仅 `date`/`code`/`name`/`reason`/`close` 五个字段有值；`net_buy`/`lhb_buy`/`lhb_sell`/`lhb_amount`/`market_amount`/各比率/换手率/流通市值/解读/上榜后表现均为 null；`对应值`/`成交量`/`成交额` 不映射（口径与单位不确定，避免错误语义）；`reason` 为新浪「指标」原文（可能为 null，如北交所部分行）。
- 仅用于主通道失败时的龙虎榜检索（`order.lhb` failover-only，不做交叉校验/等价声明）；受 AKShare 底层（新浪财经）限流约束：bridge 串行 + 最小间隔；不重试、不绕过；非交易日/空数据返回 `NO_DATA`。
- 未加入 `crosscheck.lhb`：两通道范围和字段（单日 5 字段 vs 日期区间 20 字段）口径不同。

仅为学术研究数据整理，不构成投资建议。
