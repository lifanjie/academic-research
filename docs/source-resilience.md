# 多源容灾与交叉校验（SourceRouter，2026-12-17）

目标：当同一能力有多个合规数据源时，做到**互为备份、主源失败自动切换、关键字段交叉校验且差异显式暴露**。本文记录已落地的只读机制、真实双通道验证与当前覆盖边界。仅为学术研究数据整理，不构成投资建议。

## 1. 当前数据源现状与边界

- 已启用真实源（24 个，含 `synthetic` 则 25 个 provider）：
  - `akshare`（全部 83 个能力，腾讯/东方财富/新浪/同花顺等上游，许可 `licenses/akshare/LICENSE.md`）；
  - `akshare_sina`（**备用通道**，仅 `quote`/`kline`；AKShare `stock_zh_a_hist_sina`（新浪财经历史行情）；同一许可 `licenses/akshare/LICENSE.md`）；
  - `akshare_em`（**备用通道**，仅 `finance`；AKShare `stock_financial_analysis_indicator_em`（东方财富 F10 财务分析-主要指标）；与主通道新浪 `stock_financial_abstract` 口径一致的 18 个通用指标；同一许可）；
  - `akshare_csindex`（**备用通道**，仅 `indexConstituent`；AKShare `index_stock_cons_csindex`（中证指数官网指数成分）；仅成员字段 `index_code`/`code`/`name`，快照字段为 null，降级备用；同一许可）；
  - `akshare_news_ths`（**备用频道**，仅 `news`；AKShare `stock_news_global_ths`（同花顺-财经直播-全球财经直播）；映射 `time/title/source(ths)/url/summary`；仅配置 `order` 做失败自动切换、不配置 `crosscheck`；同一许可）；
  - `akshare_dividend_cninfo`（**备用/交叉校验通道**，仅 `dividend`；AKShare `stock_dividend_cninfo`（巨潮资讯-分红派息-实施方案）；`report_period` 由「报告时间」（如 2025年报/2025三季报）解析为期末日期；仅实施方案字段有值、其余为 null（降级）；同一许可）；
  - `akshare_shareholder_cninfo`（**备用/交叉校验通道**，仅 `shareholderCount`；AKShare `stock_hold_num_cninfo(date=YYYYMMDD)`（巨潮资讯-股东户数，按变动日期取全市场后过滤个股；缺省最近已结束季度末；每次只返回指定变动日期该股 1 条）；仅本期/上期股东人数、股东人数增幅、本期人均持股数量有值，其余为 null（降级）；同一许可）；
  - `akshare_sector_sina`（**备用频道**，仅 `sector`；AKShare `stock_sector_spot(indicator="新浪行业")`（新浪行业板块实时快照，49 个板块）；映射 code=新浪 label、name=板块、change_pct=涨跌幅、total_amount/avg_price/leader/leader_price/leader_pct 来自新浪快照；main_flow/main_flow_pct/up_count/down_count 为 null；行业分类口径/代码与主通道同花顺不同，仅配置 `order` 做失败自动切换、不配置 `crosscheck`；同一许可）；
  - `baostock`（**独立公开源**，`quote`/`kline`/`tradeCalendar`；BaoStock 证券宝官方免费 SDK 0.9.3、无需注册；官方访问限制：每日 ≤50,000 次、不支持并发、超限 IP 拉黑（错误码 10001011）；项目 `src/baostock_bridge.js` 严格串行（默认间隔 ≥1000ms）、每日预算默认 40,000 次（`BAOSTOCK_DAILY_CAP`）、黑名单/超预算 fail-closed；`quote` 用不复权日线（adjustflag=3，volume 股→手 /100、turn %），`kline` 用前复权日线（adjustflag=2）+ 周/月本地聚合，`tradeCalendar` 用 `query_trade_dates` 并计算周/月/季/年末标记；条款与限制记录 `licenses/baostock/TERMS.md`）；
  - `easyquotation`（独立候选库，MIT 0.7.7，`aShareSpot` 备用频道；腾讯实时快照；仅支持指定 `code` 的查询，failover-only、不配置 crosscheck；`licenses/easyquotation/LICENSE.md`）；
  - 13 个官方宏观源（`worldbank`、`bis`、`ecb`、`eurostat`、`oecd`、`boe`、`treasury`、`boc`、`rba`、`snb`、`boj`、`fed`、`norges`，均只覆盖 `macro`）。
- 待授权候选（`enabled=false`、`authorization=null`）：`eastmoney`、`sina_finance`、`tencent_finance`、`baostock`、`nbs`、`pbc`、`sse`、`szse`；其他候选调研见 `docs/public-data-sources.md` 与 `docs/public-source-candidates.json`。
- **真实多通道覆盖**：`quote`、`kline` 有 `akshare`（腾讯 `stock_zh_a_hist_tx` 主通道）与 `akshare_sina`（新浪 `stock_zh_a_hist_sina` 备用通道）两个真实通道；`finance` 有 `akshare`（新浪 `stock_financial_abstract`，28 个指标）与 `akshare_em`（东方财富 F10 `stock_financial_analysis_indicator_em`，18 个通用指标，备用/降级通道）两个真实通道。同一能力/参数可自动切换与交叉校验（2026-12-17 实测一致，见第 6 节）。`indexConstituent` 有 `akshare`（新浪成分快照，10 字段）与 `akshare_csindex`（中证官网成分名单，仅成员 3 字段，降级备用）、`baostock`（BaoStock `query_hs300_stocks`/`query_zz500_stocks`/`query_sz50_stocks`，仅成员 3 字段，降级）三个真实通道（成员级）；`news` 有 `akshare`（东财全球快讯）与 `akshare_news_ths`（同花顺全球财经直播）两个频道，属于 **failover-only**（不同媒体条目通常不同，键 `time|title` 不对齐，不做逐条一致性比对；healthcheck 报 `failover_only`）。`dividend` 有 `akshare`（东财 `stock_fhps_detail_em`，19 字段）与 `akshare_dividend_cninfo`（巨潮资讯实施方案，降级：仅实施方案字段有值、其余 null）两个真实通道，policy 配置 `order`/`crosscheck` 与 `fields.dividend`（7 个共同字段），2026-12-17 实测 6 键/42 字段一致。`shareholderCount` 有 `akshare`（东财 `stock_zh_a_gdhs_detail_em`，13 字段）与 `akshare_shareholder_cninfo`（巨潮资讯 `stock_hold_num_cninfo`，单季度 1 条、仅 5 个共同字段有值、其余 null 的降级通道）两个真实通道；policy 配置 `order`/`crosscheck` 与 `fields.shareholderCount`；2026-12-17 实测 1 键/5 字段一致（源端舍入：`avg_hold_shares` rel_tol 1e-4/abs_tol 0.5、`holder_change_pct` abs_tol 0.01；严格模式显式报 2 处 number_mismatch）。`sector` 有 `akshare`（同花顺行业，12 字段）与 `akshare_sector_sina`（新浪行业 49 个板块，仅自动切换、无主力资金与涨跌家数、代码为新浪 label）两个频道，属于 **failover-only**（行业分类与代码口径不同，不配置 crosscheck）。`quote`、`kline` 现为三源：`akshare`（腾讯）、`akshare_sina`（新浪）、`baostock`（证券宝）；`tradeCalendar` 为双源：`akshare`（新浪）、`baostock`；2026-12-17 实测三源/双源交叉校验一致（quote 5 键/40 字段、kline 5 键/35 字段、tradeCalendar 31 键/186 字段，均 0 差异）。其余行情/财务类能力（fundFlow、lhb、macro 等）仍只有 `akshare` 一个真实源（`synthetic` 为合成样例，不参与真实数据备份）。
- `macro` 虽已有 14 个真实源，但指标命名空间不同（例如 AKShare `gdp_yoy`、World Bank `wb:CHN:gdp_growth`、Eurostat `eurostat:...:gdp_current_meur`），不能直接同键比较或互相切换；需先做指标等价映射。

## 2. 组成

| 组件 | 作用 |
|---|---|
| `src/source_router.js` | `SourceRouter`：`fetchWithFailover`（自动切换）与 `crossCheck`（交叉校验）；导出 `loadSourcePolicy`、`compareValues`、`DEFAULT_TOLERANCE` |
| `config/source_policy.json` | 每能力候选顺序 `order`、交叉校验候选 `crosscheck`、默认容差 `defaults`（`abs_tol`/`rel_tol`/`max_discrepancies`）与字段级容差 `field_tolerances`（volume/amount/turnover；shareholderCount 舍入：avg_hold_shares rel_tol 1e-4/abs_tol 0.5、holder_change_pct abs_tol 0.01）、字段筛选 `fields`（`indexConstituent`: index_code/code/name、`dividend`: 7 字段、`shareholderCount`: 5 字段） |
| `src/akshare_provider.js` | `AKShareProvider`（`akshare`，83 个能力，`hist_tx` 腾讯）+ `AKShareSinaProvider`（`akshare_sina`，`quote`/`kline`，`hist_sina` 新浪；同一 `authorizationRef`）+ `AKShareEmProvider`（`akshare_em`，`finance`，`financial_analysis_em` 东方财富 F10；同一 `authorizationRef`）+ `AKShareCsindexProvider`（`akshare_csindex`，`indexConstituent`，`index_constituents_csindex` 中证官网，仅成员字段；同一 `authorizationRef`）+ `AKShareNewsProvider`（`akshare_news_ths`，`news`，`global_news_ths` 同花顺；同一 `authorizationRef`）+ `AKShareDividendCninfoProvider`（`akshare_dividend_cninfo`，`dividend`，`dividend_cninfo` 巨潮资讯；仅实施方案字段、其余为 null；同一 `authorizationRef`）+ `AKShareShareholderCninfoProvider`（`akshare_shareholder_cninfo`，`shareholderCount`，`shareholder_count_cninfo` 巨潮资讯；单季度 1 条、仅 5 个共同字段有值、其余为 null；同一 `authorizationRef`）+ `AKShareSectorSinaProvider`（`akshare_sector_sina`，`sector`，`sector_spot_sina` 新浪行业；无主力资金/涨跌家数；同一 `authorizationRef`） |
| `scripts/akshare_bridge.py` | 白名单 action 增加 `hist_sina`（`ak.stock_zh_a_hist_sina`，period=daily/weekly/monthly，adjust=qfq/hfq/空）与 `financial_analysis_em`（`ak.stock_financial_analysis_indicator_em`，按报告期，18 个通用指标）；共 87 个 action（另含 `index_constituents_csindex`、`global_news_ths`、`dividend_cninfo`、`shareholder_count_cninfo`、`sector_spot_sina`） |
| `src/baostock_provider.js` / `src/baostock_bridge.js` / `scripts/baostock_bridge.py` | `BaostockProvider`（`baostock`，`quote`/`kline`/`tradeCalendar`；白名单 action：`kline_history`、`trade_dates`）；Node bridge 串行队列 + 最小间隔 + 每日预算（默认 40,000）+ 黑名单 fail-closed（`logs/baostock_block.json`）；预算计数 `logs/baostock_usage.json`；不重试不换 IP |
| `ProviderService` | 构造 `SourceRouter` 时对每个 provider 执行合规门禁（`synthetic` 或 `open-licensed` 且 `authorizationRef` 非空） |
| `tools/academic_data_ops.js` | 只读命令 `fetch <capability>`、`crosscheck <capability>`（均不写归档）；`aggregate <capability> --failover`（opt-in 容灾聚合写归档：按 `order` 自动切换，只归档实际成功源并记录 attempts）；`healthcheck`（只读多源健康巡检：对策略列出的能力汇总 consistent/inconsistent/no_overlap/failed/single_source/no_source） |
| `index.js` | 导出 `SourceRouter`、`loadSourcePolicy` |

## 3. 自动切换（fetchWithFailover）

1. 候选顺序：`--sources a,b`（或调用参数 `sources`）优先；否则读 `config/source_policy.json` 的 `order[capability]`；两者都没有 → 返回 `NO_ROUTING_POLICY`，**不会盲目跨源切换**（避免把口径不同的源当备份）。当前 `quote` 顺序为 `akshare → akshare_sina → baostock → efinance → adata → qstock`（第 29 轮移除了只声明 `aShareSpot` 的 easyquotation，避免每次 quote 校验都记一条 CAPABILITY_NOT_SUPPORTED 失败源），`kline` 为 `akshare → akshare_sina → baostock → mootdx → efinance → adata → qstock`（后 5 个为待授权候选，未启用会被记为 `SOURCE_NOT_AVAILABLE` 并跳过）。
2. 名单里的 provider 未启用/未加载 → 记 `SOURCE_NOT_AVAILABLE` 并跳过；provider 未声明该能力 → 记 `CAPABILITY_NOT_SUPPORTED` 并跳过。
3. 取数失败（限流、网络、上游错误等）→ 自动尝试下一个源；每次尝试记录 `source / stage / ok / duration_ms / cached / authorization / error_code / error_message / rows`。
4. `INVALID_PARAM` 视为请求本身错误，**不切换、不在其他源上重复请求**。
5. 成功返回 `{ok:true, capability, source, data, meta:{fallback_used, attempts}}`；全部失败返回 `{ok:false, error:{code:"ALL_SOURCES_FAILED", attempts}}`。
6. 不重试同一源、不绕过限流/验证码；沿用 `ProviderService` 的缓存/TTL。

示例：

```powershell
node tools/academic_data_ops.js fetch quote --params '{\"code\":\"sh600519\",\"limit\":5}' --json
node tools/academic_data_ops.js fetch kline --sources akshare,akshare_sina --params '{\"code\":\"sh600519\",\"period\":\"day\",\"count\":30}' --json
```

（Windows PowerShell 5.1 向原生程序传递带双引号的 JSON 时需写成 `'{\"code\":\"sh600519\"}'`；bash 中可直接用 `'{"code":"sh600519"}'`。）

## 4. 交叉校验（crossCheck）

- 候选源：`--sources` 优先；否则 `crosscheck[capability]`；都没有则取已启用的、声明的非合成 provider。
- 至少需要 2 个成功源，否则 `ok:false`、`consistent:null`、`error.code="INSUFFICIENT_SOURCES"`（并列出每个源状态）。
- 对齐：使用与归档一致的主键 `keyFor(capability, params, row)`；同一源内同键重复取第一条。
- 字段比较：只比较**在 ≥2 个源中都出现的同名字段**。
  - 数值：`abs(a-b) <= max(abs_tol, rel_tol * max(|a|,|b|))`，默认 `abs_tol=1e-6`、`rel_tol=1e-6`；
  - **字段级容差**：`field_tolerances` 可按字段覆盖 `abs_tol`/`rel_tol`。当前策略：`volume`/`amount` `rel_tol=1e-4`、`turnover` `abs_tol=0.01`（用于容忍腾讯/新浪不同上游在手数、金额、换手率上的舍入差异；价格 `open/high/low/close` 仍用 1e-6 严格比较）。可用 `options.fieldTolerances` 覆盖（传 `{}` 可做严格比较）。
  - **字段筛选（可选）**：`options.fields` 或 `config/source_policy.json` 的 `fields[capability]` 可限定只比较部分字段；当前策略 `fields.indexConstituent = ["index_code","code","name"]`（因 `akshare_csindex` 仅成员字段）与 `fields.dividend = ["report_period","bonus_share_ratio","transfer_share_ratio","cash_dividend_ratio","record_date","ex_dividend_date","latest_notice_date"]`（因巨潮实施方案仅这些字段可比）与 `fields.shareholderCount = ["report_period","holder_count","prev_holder_count","holder_change_pct","avg_hold_shares"]`（因巨潮按季度只返回 1 条且仅有这 5 个共同字段有值）。输出增加 `fields_filter` 与 `compared_field_names`；传 `options.fields=[]` 可临时取消筛选（比较全部字段）。
  - 字符串：trim 后精确比较；布尔/对象：精确比较；null 与值：`null_mismatch`；类型不同：`type_mismatch`。
- 输出：`overlap_keys`、`matched_keys`、`compared_fields`、`agreed_fields`、`fields_only_one_source`、`only_in_source`、`discrepancies`（含 key/field/各源 values/reason，默认最多 200 条，超出 `discrepancies_truncated=true`）、`discrepancies_count`、`consistent`、`warning`、`tolerance`（含 `field_tolerances`）。
- `consistent=true`：全部可比字段在容差内一致；`false`：存在差异；`null`：没有可对齐主键（`warning="NO_OVERLAPPING_KEYS"`，例如 macro 指标命名空间不同）。
- **不写入归档、不覆盖任何数据**；差异只做报告。CLI 退出码 0 仅当 `ok && consistent===true`。

```powershell
node tools/academic_data_ops.js crosscheck quote --sources akshare,akshare_sina --params '{\"code\":\"sh600519\",\"limit\":5}' --json
```

### 4.1 多源健康巡检（CLI `healthcheck`，只读）

- `node tools/academic_data_ops.js healthcheck [--capabilities a,b] [--json]`：读取 `source_policy.json` 的 `crosscheck`/`order` 能力清单，对每个能力统计当前已加载候选源：≥2 → 若配置了 `crosscheck` 策略则实跑 `crossCheck`（缺省参数）并归类 `consistent` / `inconsistent` / `no_overlap` / `failed`；若只有 `order` 无 `crosscheck` → `failover_only`（不调用网络、不计入 multi_source/ok）；1 → `single_source`（不调用网络）；0 → `no_source`（不调用网络）。汇总含 `multi_source/single_source/no_source/failover_only/consistent/inconsistent/no_overlap/failed`。
- `ok = multi_source > 0 且 consistent === multi_source`；CLI 退出码 0 当且仅当 `ok`；全部单源/无源/failover_only 时 `ok=false`（不能宣称"多源健康一致"）。
- 实跑（2026-12-17，网络小流量，加 news 前）：exit 1，约 16.8 秒，`multi_source=4 consistent=3 inconsistent=1 failed=0 single_source=3`；加入 `news`（failover-only）后 `healthcheck --capabilities news` 返回 `failover_only=1`、`ok=false`、exit 1（不发起网络）；`quote`（overlap 5 / compared 40）、`kline`（5 / 35）、`finance`（72 / 288）一致，`indexConstituent` inconsistent（overlap 216 / compared 648 / discrepancies 4 / fields=index_code,codes,name），`tradeCalendar`、`fundFlow`、`sector` 仅 `akshare` 单源（候选 baostock/adata/efinance/qstock 未启用）。
- 全量实跑（2026-12-17，policy 列出的 10 个能力，约 22.5 秒）：exit 1、`multi_source=6 consistent=5 inconsistent=1 no_overlap=0 failed=0 failover_only=2 single_source=2 no_source=0`；6 个多源交叉校验能力中 `quote`、`kline`、`finance`、`dividend`、`shareholderCount` 一致，`indexConstituent` 不一致；`news`、`sector` 为 failover_only；`tradeCalendar`、`fundFlow` 为 single_source。能力矩阵与说明见 `docs/multi-source-status.md`。

## 5. 口径与治理注意

- `config/source_policy.json` 只为字段契约与口径可对齐的能力配置候选：`quote`、`kline`、`finance`、`tradeCalendar`、`fundFlow`、`sector`、`indexConstituent`（只有 `akshare` 当前启用的能力，其余候选源会被跳过）。`macro` 未配置跨源切换/交叉（先做指标等价映射与单位换算后再另行配置）。
- `akshare_sina` 与 `akshare` 共用同一许可文件与同一 AKShare 授权范围（`licenses/akshare/LICENSE.md`），属于同一数据获取方式下的不同上游通道，没有新增外部数据源许可；新浪历史接口文档提示「大量抓取容易封 IP」，只做小流量按需调用，不重试不绕过限流。
- `akshare_em` 与 `akshare` 同属 AKShare 学术许可（同一 `licenses/akshare/LICENSE.md`）；其 `finance` 输出仅覆盖 18/28 个通用指标（按报告期累计口径），作为**降级备用**：主源失败时自动切换可得到 18 个指标，缺少 `net_profit_total`、`total_equity`、`operating_cash_flow`、`operating_cost`、`roa`、`period_expense_ratio`、`operating_margin`、`equity_multiplier`、`debt_to_equity`、`goodwill`。该 action 属东方财富域，受 bridge 限流冷却约束，仅小流量按需调用。
- `akshare_news_ths` 与 `akshare` 同属 AKShare 学术许可（同一 `licenses/akshare/LICENSE.md`）；`news` 只配置 `order`、不配置 `crosscheck`（不同媒体快讯条目通常不同，键 `time|title` 几乎不重叠）；healthcheck 报 `failover_only`，不宣称逐条一致。
- `akshare_dividend_cninfo` 与 `akshare` 同属 AKShare 学术许可（同一 `licenses/akshare/LICENSE.md`）；`dividend` 配置 `order`/`crosscheck`（两者顺序 akshare → akshare_dividend_cninfo）并用 `fields.dividend` 仅比较 7 个实施方案共同字段；其余字段（预案/预披露、每股指标、股息率、总股本、方案进度等）在该通道为 null 并标 `degraded=true`。
- `akshare_shareholder_cninfo` 与 `akshare` 同属 AKShare 学术许可（同一 `licenses/akshare/LICENSE.md`）；`shareholderCount` 配置 `order`/`crosscheck`（akshare → akshare_shareholder_cninfo）并用 `fields.shareholderCount` 仅比较 5 个共同字段；`avg_hold_shares` 与 `holder_change_pct` 增加源端舍入容差（巨潮展示为整数股/两位小数），严格模式（`fieldTolerances:{}` 或 `fields:[]`）会把这两项报为 `number_mismatch`；其余字段（公告日期、股东户数绝对增减、户均持股市值、总市值、总股本、股本变动及原因、区间涨跌幅）为 null 并标 `degraded=true`。
- `akshare_sector_sina` 与 `akshare` 同属 AKShare 学术许可（同一 `licenses/akshare/LICENSE.md`）；`sector` 只配置 `order`、不配置 `crosscheck`（新浪行业分类与主通道同花顺行业不同、code 为新浪 label，键 `code|name` 无法逐条对齐；主力资金/涨跌家数为 null，仅可作失败自动切换的降级频道）；healthcheck 报 `failover_only`。
- 交叉校验前必须统一口径：成交量手 vs 股、成交额元 vs 万元、换手率百分比 vs 比例、K 线复权口径（qfq/hfq/不复权）、财务累计 vs 单季、日期/时区、指标命名空间。同名字段直接比较只适用于口径一致的源。
- 其他候选源能否启用取决于许可确认：**免费 ≠ 开放许可；代码 MIT/Apache/BSD 不等于底层数据授权**（详见 `docs/public-data-sources.md` 第二批调研与 `docs/public-source-candidates.json`）。未确认前在 `config/data_sources.json` 保持 `enabled=false`、`authorization=null`。
- 新源启用后：把其 provider id 写入 `config/source_policy.json` 的 `order`/`crosscheck`，先跑 `crosscheck` 抽样确认口径一致，再纳入 `fetch`/`aggregate`；差异显式留证，不静默覆盖。
- **自动切换写归档已提供 opt-in 入口**：`aggregate <capability> --failover`（2026-12-17 第 3 轮新增）。对 `config/source_policy.json` 配置了 `order` 的能力，按顺序尝试候选源并采用第一个成功源，**只归档该源记录**（结构 v2、来源/许可/`authorization_ref`、批次），`attempts`/`fallback_used`/`mode="failover"` 写入 `aggregation_log.jsonl`；所选源只请求一次（不重复取数）；全部失败时不写任何记录、exit 1，并在日志记录 attempts；无 `order` 的能力沿用原全源聚合（日志 `mode="failover-no-policy-all-sources"`）。不加 `--failover` 的 `aggregate`（CLI 默认、后台管理）保持原全源聚合 + conflicts 语义不变。`--source` 与 `--failover` 同时使用时只在被限定的 provider 中按 order 顺序尝试。自动切换写归档尚未接入后台 API/定时任务。

## 6. 验证（2026-12-17）

- 单元/集成测试：`test/akshare_sina.test.js` 5 项（provider 元数据与许可校验、quote 单位换算/排序/字段、kline 周月聚合与 qfq、非法参数/不支持能力不调 bridge、bridge 失败映射、`akshare`→`akshare_sina` 自动切换与交叉校验含字段容差）+ `test/source_router.test.js` 12 项 + `test/ops_failover.test.js` 5 项（failover 聚合切换并只归档备用源；主源健康不调用备用；全失败不写记录并记录 attempts；无 order 能力沿用全源聚合；离线 CLI `aggregate --failover` 全部不可用时 exit 1 且不写记录）。
- `test/akshare_em.test.js` 3 项（元数据与 18 指标映射/周期截断、非法参数/不支持能力/bridge 失败映射、`akshare`↔`akshare_em` 交叉校验与自动切换）。
- `test/akshare_csindex.test.js` 4 项（成员映射/快照 null/排序去重截断；非法指数/不支持能力/bridge 失败；带 `fields` 过滤的成员交叉校验 vs 不带过滤时快照 null_mismatch；主源失败回退到 `akshare_csindex` 降级输出）。
- `test/source_health.test.js` 4 项（多源一致 + 单源/无源不调用；不一致与失败标记；未知能力与零多源 ok=false；离线 CLI 无外部调用 exit 1）。
- `test/akshare_news_ths.test.js` 3 项（news 字段映射/时间格式/跳过空标题坏时间；不支持能力与 bridge 失败映射；`news` failover-only 策略 + `akshare`→`akshare_news_ths` 自动切换）；`test/source_health.test.js` 增至 5 项（新增 `failover_only` 不调用网络用例）。
- `test/akshare_dividend_cninfo.test.js` 4 项（元数据与映射/报告期解析/去重/排序/limit；不支持能力与 bridge 失败；policy fields 过滤交叉校验 vs strict 的 null_mismatch；`akshare`→`akshare_dividend_cninfo` 自动切换）；`test/source_health.test.js` 5 项。
- `test/akshare_shareholder_cninfo.test.js` 5 项（元数据与映射/缺省季度末/按代码过滤/null；非法日期/能力与 bridge 失败；policy fields 过滤交叉校验 vs strict 的 null_mismatch；主源失败切换降级通道；源端舍入容差：policy 下一致 vs `fieldTolerances:{}` 显式 2 处 number_mismatch）。
- `test/akshare_sector_sina.test.js` 3 项（元数据与映射/排序/limit/缺主力字段；不支持能力与 bridge 失败映射；`sector` failover-only 策略 + `akshare`→`akshare_sector_sina` 切换）。
- `test/baostock.test.js` 10 项（含 indexConstituent 成员级降级映射与 finance 季度映射）（元数据与启用登记/许可记录；quote 映射 volume 股→手、turn %、adjustflag=3；kline qfq 日线与周/月本地聚合；tradeCalendar 全年日历算周月季末标记+trading_only/limit/offset；不支持能力/bridge 错误映射；akshare→baostock 切换；bridge 串行+最小间隔+每日预算 fail-closed；黑名单 10001011 写 block 文件并停止后续请求）。
- `npm test`：**238/238 通过**；`npm run api:docs:check`、`npm run data:docs:check` 通过；`node tools/academic_data_ops.js check` 通过（归档 8262 条（manifest 83 个已归档能力，含 indexMembership 300 条与 baostock 41 条）；errors 0；warnings 2655 为 append-only 重复快照；synthetic provider 83/83 字段契约通过）。
- 真实小流量交叉校验（2026-12-17，Asia/Shanghai）：
  - `quote`（`sh600519`，limit=3；`akshare` vs `akshare_sina`）：`consistent=true`，`overlap_keys=3`、`matched_keys=3`、`compared_fields=24`、`agreed_fields=24`、`discrepancies_count=0`；两源各 3 行。
  - `kline`（`sh600519`，period=day，count=5，qfq；CLI `crosscheck kline --sources akshare,akshare_sina`）：exit 0，`consistent=true`，`overlap_keys=5`、`matched_keys=5`、`compared_fields=35`、`discrepancies_count=0`，耗时约 4.3 秒。
  - `finance`（`sh600519`，limit=2；`akshare` vs `akshare_em`）：`ok=true`、`consistent=true`、`overlap_keys=36`、`matched_keys=36`、`compared_fields=144`、`agreed_fields=144`、`discrepancies_count=0`、`only_in_source={akshare:18, akshare_em:0}`；`sources`：akshare 54 行（2 期×27 指标）、akshare_em 36 行（2 期×18 指标），耗时约 4.3 秒。
  - 自动切换演示（CLI `fetch quote --sources ghost,akshare_sina`）：exit 0，`source=akshare_sina`，`fallback_used=true`，attempts：`ghost` `SOURCE_NOT_AVAILABLE`（未加载，跳过）→ `akshare_sina` 成功 2 行。
  - 两源差异（实测原始值）：腾讯成交量 2,820,900 股 vs 新浪 2,820,869 股（差 31 股）；成交额 4,272,482,900 vs 4,272,482,854 元（差 46 元）；换手率 0.23% vs 0.22565%；价格一致。默认 1e-6 容差会把 volume/turnover 标为差异；字段级容差下视为舍入误差（测试 `strict` 情形验证 2 项差异可复现）。
  - `indexConstituent`（`sh000300`，limit=300；`akshare` vs `akshare_csindex`，按 `fields` 仅比较 `index_code`/`code`/`name`）：`ok=true`、`consistent=false`、`overlap_keys=216`、`matched_keys=212`、`compared_fields=648`、`agreed_fields=644`、`discrepancies_count=4`（均为 `name` 字符串差异：新浪返回含除息标记/全角字母/空格，如 `XD伊利股` vs `伊利股份`、`XD光大证` vs `光大证券`、`京东方Ａ` vs `京东方A`、`新 和 成` vs `新和成`）；`only_in_source={akshare:84, akshare_csindex:84}`（两源成分名单本身不一致，可能新浪名单未随最新调样更新，以中证官网为准）。
  - 不筛选（`fields=[]`）时比较全部 10 字段：`compared_fields=2160`、`discrepancies_count=1516` = 7 个快照字段 × 216 个重叠键（`null_mismatch`，1512 条）+ 4 处名称差异；说明成员级校验必须用 `fields` 过滤，且 `akshare_csindex` 只能做成员字段的降级备用。

- 容灾聚合真实演练（2026-12-17，临时目录，不写正式 `data/`）：`aggregate quote --failover --data-dir <temp>` → exit 0、`mode="failover"`、`source="akshare"`、`fallback_used=false`、records=5、attempts=[["akshare",true]]；日志 `mode="failover"`、`source_details[0]={source:"akshare",authorization:"open-licensed",authorization_ref:"licenses/akshare/LICENSE.md"}`；临时归档 `check` 通过（5 条记录，0 errors）；临时目录随后清理。

- 补充成分名单对照（2026-12-17，同一 AKShare 内 `indexWeights`（中证权重，日期 2026-11-30）与 `indexConstituent` 交叉）：新浪 `indexConstituent` 集合 S、中证权重集合 W、中证最新成分集合 C 各 300 只；S∩W=238、S∩C=216、W∩C=270。新浪名单与中证两个口径均明显不一致（尤其低于 W∩C），进一步支持"新浪成分名单滞后/口径不同、以中证官网为准"的判断。

- `news` 备用频道实测（2026-12-17）：`fetch news --sources ghost,akshare_news_ths --params '{"limit":3}'` → exit 0、`source=akshare_news_ths`、`fallback_used=true`、3 行；首行 `time=2026-12-17T00:52:55+08:00`、`title=OpenAI高管讨论春季IPO计划`、`source=ths`、含 `url` 与 `summary`；`healthcheck --capabilities news` → `failover_only=1`、`ok=false`、exit 1。

- `dividend` 双通道实测（2026-12-17，sh600519，limit=8，policy：order/crosscheck=akshare→akshare_dividend_cninfo，fields.dividend 7 字段）：CLI `crosscheck dividend` → **exit 0**、`consistent=true`、`overlap_keys=6`、`matched_keys=6`、`compared_fields=42`、`agreed_fields=42`、`discrepancies_count=0`、`only_in_source={akshare:2, akshare_dividend_cninfo:2}`；两源各 8 行；主通道多出 2 条预案/预披露（2026-09-30 实施分配、2026-06-30 预披露），巨潮多出 2 条更早年的实施方案。
- `dividend` 自动切换实测：`fetch dividend --sources ghost,akshare_dividend_cninfo --params '{"code":"sh600519","limit":3}'` → exit 0、`source=akshare_dividend_cninfo`、`fallback_used=true`、rows=3、`degraded=true`；首行 report_period=2025-12-31、cash_dividend_ratio=280.2423、record_date=2026-06-25、ex_dividend_date=2026-06-26、latest_notice_date=2026-06-22。

- `healthcheck --capabilities dividend --json`（2026-12-17，约 3.2 秒）→ **exit 0**、`ok=true`、`multi_source=1 consistent=1`；`dividend: consistent（akshare,akshare_dividend_cninfo；overlap=6 compared=42 discrepancies=0；fields=report_period/bonus_share_ratio/transfer_share_ratio/cash_dividend_ratio/record_date/ex_dividend_date/latest_notice_date）`。

- `shareholderCount` 双通道实测（2026-12-17，sh600519，limit=8，policy：akshare→akshare_shareholder_cninfo，fields.shareholderCount 5 字段）：初始（默认 1e-6 容差）`consistent=false`、`overlap_keys=1`、`matched_keys=0`、`compared_fields=5`、`agreed_fields=3`、`discrepancies_count=2`：`avg_hold_shares` 4490.816344786 vs 4491、`holder_change_pct` -6.0862876344 vs -6.09（均为巨潮源端舍入）；加入字段级容差（avg_hold_shares rel_tol 1e-4/abs_tol 0.5、holder_change_pct abs_tol 0.01）后 CLI `crosscheck shareholderCount` → **exit 0**、`consistent=true`、`overlap_keys=1`、`matched_keys=1`、`compared_fields=5`、`agreed_fields=5`、`discrepancies_count=0`、`only_in_source={akshare:7, akshare_shareholder_cninfo:0}`（主通道 8 行、巨潮 1 行）；严格模式仍可复现 2 处 number_mismatch（测试覆盖）。
- `shareholderCount` 自动切换实测：`fetch shareholderCount --sources ghost,akshare_shareholder_cninfo --params '{"code":"sh600519","limit":2}'` → exit 0、`source=akshare_shareholder_cninfo`、`fallback_used=true`、rows=1、`degraded=true`；首行 report_period=2026-09-30、holder_count=278364、prev_holder_count=296404、holder_change_pct=-6.09、avg_hold_shares=4491。
- `healthcheck --capabilities shareholderCount --json` → exit 0、`ok=true`、`multi_source=1 consistent=1`（overlap=1、compared=5、discrepancies=0）。

- `sector` 备用频道实测（2026-12-17）：`fetch sector --sources ghost,akshare_sector_sina --params '{"limit":3}'` → **exit 0**、`source=akshare_sector_sina`、`fallback_used=true`、rows=3、`degraded=true`；attempts：`ghost` `SOURCE_NOT_AVAILABLE` → `akshare_sector_sina` ok；前三行（按涨跌幅倒序）：摩托车(new_mtc, +1.6464601108%, main_flow=null, total_amount=1554066053, leader=千里科技, leader_pct=10.065, up_count=null)、机械行业(new_jxhy, +1.1905504187%, total_amount=67690409061)、次新股(new_stock, +1.0899926127%)。
- `healthcheck --capabilities sector --json` → **exit 1**、`ok=false`、`failover_only=1`、`available_sources=["akshare","akshare_sector_sina"]`（无 crosscheck，不调用网络、不宣称多源一致）。

- 用户决策（2026-12-17）：研究用指数成分统一以官方 `indexMembership`（中证官网 `index_stock_cons_csindex`，已归档 300 条 2026-12-16 名单）为准；`indexConstituent`（新浪，含行情快照）仅作参考/快照用途、不再作为成员权威；`healthcheck` 仍如实报告其 `inconsistent`（已知差异，不隐藏）。相关许可申请与候选库决策见 `docs/decisions-20261217.md`。

- `baostock` 接入实测（2026-12-17，小流量）：`crosscheck quote`（policy：akshare,akshare_sina,baostock）→ exit 0、consistent=true、overlap 5 / matched 5 / compared 40 / agreed 40 / discrepancies 0；`crosscheck kline`（三源，默认 day/count=5/qfq）→ exit 0、consistent=true、overlap 5 / compared 35 / discrepancies 0；`crosscheck tradeCalendar`（akshare,baostock，默认当前月）→ exit 0、consistent=true、overlap 31 / compared 186 / discrepancies 0。三源/双源均有 `only_in_source` 全 0（quote/kline）或 0（calendar）；未启用候选（easyquotation/mootdx/adata）记 SOURCE_NOT_AVAILABLE。
- 全量 `healthcheck`（2026-12-17，约 28.4 秒）：exit 1（因 indexConstituent 真实不一致）、`total=10 multi_source=7 consistent=6 inconsistent=1 failover_only=2 single_source=1 no_source=0 failed=0`；多源一致：quote、kline、finance、tradeCalendar、dividend、shareholderCount；inconsistent：indexConstituent（overlap 216 / compared 648 / discrepancies 3，当前值）；failover_only：news、sector；single_source：fundFlow。
- 自动切换实测：`fetch tradeCalendar --sources ghost,baostock --params '{"date":"2026-12-17"}'` → exit 0、source=baostock、rows=1（is_open=true）、fallback_used=true；attempts：ghost SOURCE_NOT_AVAILABLE → baostock ok。
- 访问保护实测/说明：`logs/baostock_usage.json` 按北京时间日期计数（测试三次查询后 count=3）；默认每日预算 40,000（官方上限 50,000），超预算拒绝且不启动 Python；最小间隔 1000ms、进程内串行；遇 `10001011`/BAOSTOCK_BLACKLISTED 写 `logs/baostock_block.json` 并停用直至人工处理（单元测试用临时目录验证）。

- `baostock` 正式归档实测（2026-12-17，受控 CLI `aggregate <cap> --source baostock --json`）：`quote` exit 0 / 5 条、`kline` exit 0 / 5 条、`tradeCalendar` exit 0 / 31 条，共 **41 条**真实记录写入正式归档；样例记录 `source=baostock`、`authorization=open-licensed`、`authorization_ref=licenses/baostock/TERMS.md`、`schema_version=2`、`batch_id=batch-20261217T053058918Z-18907baa`；聚合后 `check` ok=true（83 能力 / 8262 条 / 89 文件 / schema v2 8209 / legacy 53 / duplicate_snapshots 2655），provider 契约 83/83。

- `indexConstituent` 三源实测（2026-12-17，加入 `baostock` 后；policy：akshare、akshare_csindex、baostock，fields.indexConstituent=index_code/code/name）：CLI `crosscheck indexConstituent` → **exit 1**、`ok=true`、`consistent=false`、`overlap_keys=300`、`matched_keys=296`、`compared_fields=900`、`agreed_fields=896`、`discrepancies_count=4`、`only_in_source={akshare:84, akshare_csindex:0, baostock:0}`；三源各 300 行。4 处差异均为 name：sh600372（akshare `XD中航机` vs 其余 `中航机载`）、sz000725（`京东方Ａ` vs `京东方A`）、sz000858（akshare/csindex `五 粮 液` vs baostock `五粮液`）、sz002001（`新 和 成` vs `新和成`）。
- 两源对照（`crosscheck indexConstituent --sources akshare_csindex,baostock`）：`overlap_keys=300`、`matched_keys=299`、`compared_fields=900`、`agreed_fields=899`、`discrepancies_count=1`（仅 sz000858 名称空格 `五 粮 液` vs `五粮液`）、`only_in_source` 均 0 → 中证官网与 BaoStock 两源成分名单 300/300 一致（独立来源印证官方名单；新浪名单 84 只不在其中，符合用户「以官方 `indexMembership` 为准」的决定）。
- `healthcheck --capabilities indexConstituent --json`（2026-12-17，加入 baostock 后）→ exit 1、`inconsistent`、available=akshare/akshare_csindex/baostock、overlap=300、matched=296、compared=900、discrepancies=4。

- `finance` 三源实测（2026-12-17，加入 `baostock` 后；policy：akshare、akshare_em、baostock）：CLI `crosscheck finance`（默认 `{code:"sh600519"}`、limit 4）→ **exit 0**、`ok=true`、`consistent=true`、`overlap_keys=76`、`matched_keys=76`、`compared_fields=304`、`agreed_fields=304`、`discrepancies_count=0`、`only_in_source={akshare:32, akshare_em:0, baostock:0}`；行数：akshare 108、akshare_em 72、baostock 14。此前映射 roeAvg→roe、YOYNI→net_profit_growth 时实测 7 处 `number_mismatch`（roe 25 vs 24.47、17.95 vs 16.75、34.46 vs 32.53；net_profit_growth -0.2715 vs -0.246524 等），因口径不同已剔除这两个指标（不冒充一致），仅保留 gross_margin、net_margin、total_revenue、net_profit_total 4 个与主通道口径一致的指标。

- 全量 `healthcheck` 最新实测（2026-12-17，11 个策略能力，约 39.3 秒）：**exit 1**（indexConstituent 真实不一致）、`total=11 multi_source=7 consistent=6 inconsistent=1 no_overlap=0 failed=0 failover_only=3 single_source=1 no_source=0`；一致：quote（5/40/0，三源）、kline（5/35/0，三源）、finance（76/304/0，三源）、tradeCalendar（31/186/0，双源）、dividend（6/42/0）、shareholderCount（1/5/0）；不一致：indexConstituent（300/900/4，三源成员级）；failover_only：sector、news、aShareSpot；single_source：fundFlow。
- `easyquotation` 备用实测（2026-12-17）：`fetch aShareSpot --sources ghost,easyquotation --params '{"code":"sh600519","limit":1}'` → exit 0、source=easyquotation、rows=1、fallback_used=true（贵州茅台 price 1509.69、prev_close 1514.02、volume 1486300 股、amount 2251630000 元、ticktime 13:41:28）；仅支持指定 code 查询（全市场 q.all/全代码列表存在指数/个股同码冲突，000001 被上证指数占用、平安银行缺失 → 无 code 查询返回 `INVALID_PARAM`，不采用全市场模式）；`npm test` 238/238。

## 10. 后台 8766 接入（2026-12-17，第 24 轮）

多源容灾能力已进入后台管理服务（默认 `127.0.0.1:8766`，仍仅回环、强制密码、HttpOnly Cookie、CSRF、CSP、无会员管理）：

- `GET /api/sources` 新增只读字段：
  - `resilience`：把 `config/source_policy.json` 的 `order`/`crosscheck`/`fields`/`field_tolerances` 与当前已加载 provider 对齐，逐能力输出 `mode`（`crosscheck` 可交叉校验+自动切换 / `failover_only` 仅自动切换 / `single_source` 单源 / `no_source` 无已加载源）、`order[]`、`crosscheck[]`（每项 `{source, loaded}`）、`order_available`、`crosscheck_available`、`crosscheck_configured`、`fields_filter` 与 `summary`。synthetic 不在策略名单内、不计入备份。
  - `latest_healthcheck`：读取 `reports/healthcheck-*.json` 中最新的一份结构化巡检快照（`exists`/`file`/`saved_at`/`result`），没有快照时 `exists=false`。
- `GET /api/healthcheck`：返回最新巡检快照（只读，需登录）。
- `POST /api/healthcheck`（需会话 Cookie + `X-CSRF-Token`）：按策略实跑只读 `runHealthCheck`（可选 body `{ "capabilities": ["quote","kline"] }` 限定范围，未知能力 400 `INVALID_PARAM`；同一时刻只允许一个巡检，重复请求 409 `HEALTHCHECK_IN_PROGRESS`），结果写入 `reports/healthcheck-<UTC时间>.json` 并写管理审计日志 `action=healthcheck`。巡检不写 `data/` 归档；响应 `ok:true` 表示**接口执行成功**，一致性结论看 `result.ok` 与 `result.summary`。
- `POST /api/aggregate` 新增可选 `"failover": true`：按 `order` 顺序自动切换（`SourceRouter.fetchWithFailover`），只归档实际成功源的记录（schema v2 + `authorization_ref`），`attempts`/`fallback_used`/`mode="failover"`/`actor="academic_admin"` 写入 `aggregation_log.jsonl`；未配置 `order` 的能力沿用全源聚合并记 `mode="failover-no-policy-all-sources"`。不传 `failover` 时原有行为不变。响应新增 `mode`/`failover`，`results[]` 带 `attempts`/`fallback_used`/`source`。
- CLI 对应：`node tools/academic_data_ops.js healthcheck --write [--reports-dir <dir>] [--json]` 除打印外把同一结果写入 `reports/healthcheck-<UTC时间>.json`（`--json` 输出增加 `snapshot_file` 字段，stdout 仍为纯 JSON）；`aggregate <cap> --failover` 不变。
- 后台「数据源与聚合」页新增「多源容灾与交叉校验」表（候选源是否已加载、容灾状态）、「最近多源健康巡检」表与「运行多源健康巡检（只读）」按钮、聚合区「多源自动切换」复选框；模块数仍为固定 7 个。
- 实测（2026-12-17，后台进程 `127.0.0.1:8766`，24 个 provider 已加载）：`resilience.summary = {total:11, crosscheck:7, failover_only:3, single_source:1, no_source:0}`；`POST /api/healthcheck`（无 CSRF → 403；带 CSRF → 200，约 59 秒）返回 `result.summary = {total:11, multi_source:7, single_source:1, no_source:0, failover_only:3, consistent:6, inconsistent:1, no_overlap:0, failed:0}`，写出 `reports/healthcheck-20261217T103320-819Z.json`；`check` 仍为 8262 条 / 83 能力 / 0 error（巡检未改动归档）；`npm test` **242/242 通过**。

## 11. macro 跨官方源指标等价校验（2026-12-17，第 25 轮）

此前 `macro` 有 14 个真实源但指标命名空间互不相同，未配置跨源切换或校验。本轮新增「规范指标投影」机制（`SourceRouter.crossCheck` + `config/source_policy.json` 的 `params` / `equivalents`），在**不改写归档行**的前提下按定义对齐可比序列：

- `params`：`{"macro": {"limit": 60}}` —— `runCrossCheck`（未显式传 `--params` 时）与 `runHealthCheck` 取用策略中的默认参数；macro 需要 60 个单位观测才能覆盖完整月份。
- `equivalents.macro`：6 组规范指标（每组 ≥2 个成员；成员含 `source` / `indicator`，可选 `period_transform`：`as_is` | `monthly_average`（日度→月均值，观测数不足 `min_observations` 的月份视为不完整剔除）| `month_end`（日度→月内最后一个观测，最新一个月保守剔除，避免把月中值当期末值）；可选 `value_transform`：`reciprocal`（取倒数））：
  1. `fx_usd_nok_monthly_avg`：norges 的 `norges:usd_nok`（monthly_average，min 15）↔ bis 的 `bis:NO:usd_exchange_rate_avg`；`rel_tol=1e-5`（实测相对差 ~2e-7）。
  2. `fx_usd_jpy_monthly_avg`：boj 的 `boj:usd_jpy`（monthly_average，min 15）↔ bis 的 `bis:JP:usd_exchange_rate_avg`；`rel_tol=5e-4`（实测 2026-10 / 2026-11 相对差 3.09e-4 / 2.90e-4，源于 BOJ 17:00 JST 定盘日均与 BIS 月均观测口径差异）。
  3. `fx_eur_usd_monthly_avg`：ecb 的 `ecb:EUR:USD`（reciprocal）↔ bis 的 `bis:XM:usd_exchange_rate_avg`；`rel_tol=5e-4`（24 个月实测最大相对差 3.58e-4，2025-04）。
  4. `policy_gb_bank_rate_month_end`：boe 的 `boe:bank_rate`（month_end）↔ bis 的 `bis:GB:policy_rate`。
  5. `policy_ea_deposit_facility_rate_month_end`：ecb 的 `ecb:deposit_facility_rate`（month_end）↔ bis 的 `bis:XM:policy_rate`。
  6. `policy_ca_target_overnight_rate_month_end`：boc 的 `boc:V39079`（month_end）↔ bis 的 `bis:CA:policy_rate`。
- `crosscheck.macro = ["bis","boe","ecb","boc","norges","boj"]`；`order.macro` 保持不配置（各官方源提供不同指标，不能互相替代，不做自动切换/归档替换）。
- 比较语义：当某能力配置了 `equivalents` 时，`crossCheck` 先把各来源原始行投影为规范行（`indicator=组 id, period=规范期, value=变换后的值, unit=组单位`），再按 `keyFor` 对齐逐字段比较；非等价原生行不参与比较（不计入 `only_in_source`）。组级 `rel_tol`/`abs_tol` 只作用于该组的 `value` 字段。结果新增 `equivalents_applied` 列表；`healthcheck` 结果条目同样带出该列表。
- 非法策略 fail-closed：`equivalents` 形状错误、组 id 含 `|` / 重复、成员少于 2 个、未知 `period_transform` / `value_transform`、负容差或 `min_observations < 1` 时 `loadSourcePolicy` 抛错（测试覆盖）。
- BIS Provider 配套调整：`WS_XRU` 新增 `NO/NOK` 序列、`WS_CBPOL` 新增 `CA` 序列、`COLLECTION=A` 输出独立 `bis:<area>:usd_exchange_rate_avg`（`E` 口径与既有 indicator 不变，两口径分别按 `limit` 截断）。
- 实测（2026-12-17，网络小流量，只读）：
  - `node tools/academic_data_ops.js crosscheck macro --json`（自动取 `policy.params` 的 `limit=60`）→ **exit 0**、`ok=true`、`consistent=true`、`overlap_keys=36`、`matched_keys=36`、`compared_fields=144`、`agreed_fields=144`、`discrepancies_count=0`、`only_in_source={bis:108, boe:0, ecb:0, boc:0, norges:0, boj:0}`、`equivalents_applied` 6 组；成功源行数 bis=504、boe=120、ecb=276、boc=143、norges=120、boj=120。
  - 全量 `node tools/academic_data_ops.js healthcheck --write --json` → **exit 1**（仅因 `indexConstituent` 已知不一致）、`summary={total:12, multi_source:8, single_source:1, no_source:0, failover_only:3, consistent:7, inconsistent:1, no_overlap:0, failed:0}`；macro 项 `consistent`（36 键 / 144 字段 / 0 差异，可用源 bis,boe,ecb,boc,norges,boj）。快照 `reports/healthcheck-20261217T104927-399Z.json`。
  - 8766 后台重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0}`、`resilience.macro.mode=crosscheck`；经后台 `POST /api/healthcheck`（约 78.7 秒）结果与 CLI 一致，macro `status=consistent / overlap=36 / matched=36 / compared=144 / discrepancies=0 / equivalents_applied=[6 组]`，快照 `reports/healthcheck-20261217T105146-863Z.json`。
  - 归档未变：`check` → exit 0、83 能力 / 8262 条 / 89 文件 / v2 8209 / legacy 53 / dup 2655 / 0 error；本轮未写正式归档。
  - `npm test`：**245/245 通过**（新增：policy `params`/`equivalents` 解析与非法变换拒绝、等价投影 + 组级容差 + 差异报告、`monthly_average` 与 `month_end` 变换、BIS E/A 双口径与 NO/CA 请求）。

## 12. BIS 新指标归档 + 8766 等价组展示（2026-12-17，第 26 轮）

- 正式归档（受控 CLI，写入）：`node tools/academic_data_ops.js aggregate macro --source bis --json` → exit 0、ok=true、`record_count=252`、`conflicts=0`、`errors=[]`、文件 `data/macro/2026-12-17.jsonl`、批次 `batch-20261217T105528024Z-5b62e72f`、源 bis 252 写 252、manifest 该能力 total 4654。252 条 = 21 个 indicator × 12 期：`bis:<area>:usd_exchange_rate`（CN/JP/GB/XM/NO 5×12）、`..._avg`（5×12）、`bis:<area>:policy_rate`（CN/US/JP/GB/XM/CA 6×12）、`bis:<area>:cpi_index`（5×12）。样例 `bis:NO:usd_exchange_rate_avg|2026-11`=9.575607、`bis:CA:policy_rate|2026-11`=2.5；记录均 `authorization=open-licensed`、`authorization_ref=licenses/bis/LICENSE.md`、`schema_version=2`、`data_status=open-licensed`。
- `check` 复验：exit 0、ok=true、**8514 条 / 90 文件 / schema v2 8461 / legacy 53 / duplicate_snapshots 2655 / errors 0** / provider 契约 83/83。（第 25 轮为 8262 条 / 89 文件，+252 条 / +1 文件）
- 后台 `GET /api/sources` 的 `resilience` 新增：每能力 `equivalents`（数组：`id/unit/rel_tol/abs_tol/members[{source,indicator,period_transform,value_transform,min_observations}]`）；`summary` 新增 `equivalents`（带等价组的能力数）与 `equivalent_groups`（组总数）；`policy` 新增 `params`。后台容灾表新增「等价指标组（equivalents）」列并显示成员变换；健康巡检表状态列在 `equivalents_applied` 非空时显示「等价组 N 个」。
- 8766 实测（重启后，仅回环、原管理密码经环境变量传入未回显）：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:6}`；`resilience.macro.equivalents` 6 组（fx_usd_nok/jpy/eur_usd、policy_gb/ea/ca；`fx_eur_usd_monthly_avg` 成员 `ecb:ecb:EUR:USD[reciprocal] ↔ bis:bis:XM:usd_exchange_rate_avg`）；`policy.params={macro:{limit:60}}`；`source_breakdown` 中 macro×bis = records 948 / latest_records 252。经后台 `POST /api/healthcheck`（约 77.4 秒）→ 200，summary 与 CLI 一致（total=12、multi_source=8、consistent=7、inconsistent=1、failover_only=3、single_source=1），macro `consistent / overlap=36 / matched=36 / compared=144 / discrepancies=0 / equivalents_applied=[6 组]`，新快照 `reports/healthcheck-20261217T105852-304Z.json`。
- `npm test`：**246/246 通过**（新增 admin 用例：真实 policy 下 `buildSourceResilience` 暴露 macro 6 组等价指标与 `policy.params`、仅已加载源计入可用性；既有 admin 容灾测试补充 `equivalents` 字段断言）。

## 13. 后台 8766：归档真实覆盖与容灾摘要（2026-12-17，第 28 轮）

- `admin/server.js` 新增并导出 `buildArchiveCoverage(dataDir)`：按 `sourceBreakdown(dataDir)` 统计 `capabilities_total`、`capabilities_with_open_licensed`、`capabilities_only_synthetic`、`capabilities_without_records`、`without_open_licensed`（未含真实记录的能力 id 列表；某来源 `authorizations` 含 `open-licensed` 视为真实记录）。
- `GET /api/overview` 新增 `archive_coverage`（+ `archive_coverage_error`）与 `resilience_summary`（策略容灾摘要；策略读取失败时为 null）；`GET /api/sources` 新增 `archive_coverage`。
- 前端：「数据总览」新增统计卡（含开放许可记录的能力、仅合成样例记录的能力、多源交叉校验能力、等价指标组）；「数据源与聚合」的聚合数据来源上方新增 `archive-coverage-summary` 文案（无真实记录时列出能力 id）。
- 口径：**归档覆盖**看某能力是否有任一 open-licensed 记录；**多源备份覆盖**看 `resilience`（策略内 ≥2 个已加载候选源）。二者不能互相替代（例如 `fundFlow` 有真实记录但仍是 `single_source`）。
- 实测（8766 重启后，仅回环、原管理密码经环境变量传入未回显）：`/api/overview` → `archive.total_records=8537, files=92, v2=8484, legacy=53`；`archive_coverage={capabilities_total:83, capabilities_with_open_licensed:83, capabilities_only_synthetic:0, capabilities_without_records:0, without_open_licensed:[]}`；`archive_coverage_error=null`；`resilience_summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:6}`。`/api/sources` 的 `archive_coverage` 与 `resilience.summary` 同上；`/` 含 `archive-coverage-summary`，`/admin.js` 含覆盖与容灾统计卡渲染标记；登出 200。
- `npm test`：**246/246 通过**（既有 admin 用例补充 `archive_coverage` / `resilience_summary` 断言：无记录 83；仅 synthetic 1 + 无记录 82；failover 用例 open-licensed 1 + 无记录 82 及 `resilience_summary` 全量对象）；`api:docs:check` / `data:docs:check` 通过。
- 说明：本轮仅后台代码/前端/测试/文档变更，未写归档（仍 8537 条）；未做真实浏览器点击。

## 15. SNB 政策利率等价组、部分源失败显式化、BIS/ECB 串行请求（2026-12-17，第 29 轮）

- **macro 第 7 组等价指标**：`policy_ch_snb_policy_rate_month_end` —— `snb:policy_rate`（瑞士央行政策利率，月频，月末值）↔ `bis:CH:policy_rate`（BIS WS_CBPOL 瑞士，Monthly - End of period）。探针：重叠 60 个月（2021-11 至 2026-10，覆盖 2022–2025 加息/降息周期）**0 差异**。`crosscheck.macro` 增加 `snb` → `["bis","boe","ecb","boc","norges","boj","snb"]`；BIS Provider `WS_CBPOL` 增加 `CH` 序列（7 个政策利率序列）。
- **策略一致性修正**：`order.quote` / `crosscheck.quote` 移除 `easyquotation`（该 Provider 只声明 `aShareSpot`，此前每次 quote 交叉校验都会记一条 `CAPABILITY_NOT_SUPPORTED` 的失败源；`order.aShareSpot` 仍保留它）。新增测试：已启用 provider 只有声明了该能力才允许出现在 `order`/`crosscheck` 中（读取 `config/data_sources.json`，离线、无网络）。
- **healthcheck 显式报告部分源失败**：多源交叉校验中 ≥2 个源成功但仍有候选源失败时，`crossCheck` 本身仍返回 ok（按成功源比较），但 `runHealthCheck` 结果新增 `sources_failed[{source,error_code,error_message}]`，`summary` 新增 `partial_failures`（存在失败源的多源能力数）；`ok` 追加条件 `partial_failures === 0`。CLI 文本输出、后台「最近多源健康巡检」状态列（显示「失败源：ecb（ECB_TIMEOUT）」）同步展示；后台 summary 文案增加「部分源失败 N」。
- **BIS / ECB Provider 串行请求**：`_fetchMacro` 由 `Promise.all` 并发改为逐序列 `await` 串行（仍只尝试一次，不重试不绕过）。原因：实测并发 17 个 BIS 序列请求 / 7 个 ECB 序列请求时频繁出现 `BIS_NETWORK_ERROR: fetch failed`、`ECB_TIMEOUT`；串行后同一环境全量 healthcheck 中 macro 7 源全部成功（partial_failures=0）。
- 实测（2026-12-17，只读）：
  - `node tools/academic_data_ops.js crosscheck macro --json`：一次成功 → **exit 0**、`consistent=true`、`overlap_keys=59`、`matched_keys=59`、`compared_fields=236`、`agreed_fields=236`、`discrepancies_count=0`、`only_in_source={bis:109, snb:37, 其余 0}`、`equivalents_applied` 7 组；成功源行数 bis=528、boe=120、ecb=276、boc=143、norges=120、boj=120、snb=120。期间曾出现瞬时失败（ECB_TIMEOUT / BIS_NETWORK_ERROR）→ 改用串行请求后恢复（见上）。
  - 全量 `healthcheck --write --json`（串行后）→ **exit 1**（仅 `indexConstituent` 已知不一致）、`summary={total:12, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:3, single_source:1, no_source:0}`；macro `consistent`（overlap 59 / matched 59 / compared 236 / disc 0，可用源 7 个）；quote 可用源变为 `akshare,akshare_sina,baostock`（overlap 5 / compared 40 / disc 0，不再有 easyquotation 失败源）。快照 `reports/healthcheck-20261217T113419-541Z.json`。
  - 8766 重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:7}`；`resilience.macro.crosscheck_available=["bis","boe","ecb","boc","norges","boj","snb"]`、`equivalents` 7 组（含 `policy_ch_snb_policy_rate_month_end{snb:policy_rate ↔ bis:CH:policy_rate}`）。经后台 `POST /api/healthcheck`（**约 274 秒**）→ 200，macro `consistent / overlap=59 / matched=59 / compared=236 / disc=0 / equivalents_applied 7 组 / sources_failed=[]`；本次运行中 `akshare_csindex` 上游 ReadTimeout → `indexConstituent` 记 `partial_failures=1`（overlap 216 / compared 648 / disc 4，仍 inconsistent），验证了部分源失败显式化。快照 `reports/healthcheck-20261217T113931-688Z.json`。
- `npm test`：**248/248 通过**（新增：部分源失败 healthcheck 语义；策略与已启用 provider 能力一致性校验；更新 SNB 等价组/计数断言）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档（仍 8537 条）。

## 16. macro 第 8 组等价指标：akshare LPR 1Y ↔ BIS CN 政策利率（2026-12-17，第 30 轮）

- 第 8 组：`policy_cn_lpr_1y_month_end`（1 年期 LPR，月末值，单位 %）
  - akshare 宏观 `lpr_1y`：row period 为每月 20 日公告日期（`YYYY-MM-DD`），`period_transform=month_end`（取月内最后观测、最新月保守剔除；akshare 宏观 `limit` 上限 50，`params.macro.limit=60` 实际返回 50 期，覆盖 2022-10 至 2026-11）
  - bis `bis:CN:policy_rate`：WS_CBPOL 中国，Monthly - End of period（BIS 说明该序列自 2019-08-20 起为 1 年期 LPR）
  - 探针：2024-12 至 2026-11 共 24 个重叠月 **0 差异**（akshare `lpr_1y` 月内最后观测 2026-11-20=3.0 等）
- `crosscheck.macro` 增加 `akshare` → 8 源 `["bis","boe","ecb","boc","norges","boj","snb","akshare"]`；`equivalents.macro` 8 组；新增测试断言 akshare 成员 `lpr_1y[month_end]` ↔ `bis:CN:policy_rate`。
- 实测（只读）：
  - `crosscheck macro --json`（约 129 秒）→ **exit 0**、consistent=true、overlap 82 / matched 82 / compared 328 / agreed 328 / discrepancies 0、only_in_source `{bis:110, snb:37, akshare:26}`、equivalents_applied 8 组；成功源行数 bis=528、boe=120、ecb=276、boc=143、norges=120、boj=120、snb=120、akshare=2300（akshare 整体返回 2300 行，投影仅取 `lpr_1y` 月末值参与比较）。
  - 全量 `healthcheck --write --json`（约 270 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:12, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:3, single_source:1, no_source:0}`；macro `consistent`（82 / 82 / 328 / 0，8 源全部 ok，equivalents 8 组）。快照 `reports/healthcheck-20261217T115453-777Z.json`。
  - 8766 重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.macro.crosscheck_available=["bis","boe","ecb","boc","norges","boj","snb","akshare"]`、`equivalents.length=8`；`latest_healthcheck` 读取新 CLI 快照（macro overlap 82 / compared 328 / disc 0 / 8 组）；`/api/overview` 的 `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**248/248 通过**（计数断言更新为 8；admin `equivalent_groups=8`）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档（仍 8537 条）。

## 17. `indexMembership` 的 BaoStock 降级 failover 备份（2026-12-17，第 31 轮）

- 目的：`indexMembership`（中证官网 `index_stock_cons_csindex`，用户决定的权威成分口径）此前只有 `akshare` 单源；中证官网曾出现 ReadTimeout。新增 `baostock` 作为成员级降级 failover 备份，不改变主源权威口径。
- 实现：`src/baostock_provider.js` 新增 `indexMembership`（复用 `index_stocks` action：`query_hs300/zz500/sz50_stocks`）。映射：`updateDate → trade_date`、指数规范为 `index_code=000300/000905/000016`、`code`（sh/sz 前缀规范）、`code_name → name`；`index_name/index_name_en/name_en/exchange/exchange_en` 为 null；默认 `index=000300`，`limit` 1–500 默认 300；`degraded=true` + `degraded_note`。`capabilities()` = quote/kline/tradeCalendar/indexConstituent/indexMembership/finance；`config/data_sources.json` baostock capabilities 同步。
- 策略：`order.indexMembership=["akshare","baostock"]`；**不配置 crosscheck**（主源 `trade_date`=2026-12-16，BaoStock `updateDate`=2026-12-14；键 `trade_date|index_code|code` 日期口径不同，不宣称逐条一致）。`healthcheck` 归为 `failover_only`。
- 实测（只读）：
  - `fetch indexMembership --sources ghost,baostock --params '{"index":"000300","limit":5}' --json` → exit 0、source=baostock、rows=5、`fallback_used=true`、`degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；样例 `2026-12-14|000300|sh600000 浦发银行`、`sh600009 上海机场`、`sh600010 包钢股份`。
  - `healthcheck --capabilities indexMembership --json` → exit 1、`summary={total:1, failover_only:1, ...}`、`available_sources=["akshare","baostock"]`。
  - 全量 `healthcheck --write --json`（约 212 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:13, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:4, single_source:1, no_source:0}`；failover_only 4：sector、news、aShareSpot、indexMembership[akshare,baostock]；本次 macro 遇 `ecb:ECB_TIMEOUT` → partial_failures=1、macro 用其余 7 源 `overlap=56 matched=56 compared=224 disc=0`（无瞬态失败时第 30 轮为 8 源 82/328/0）；快照 `reports/healthcheck-20261217T120641-442Z.json`。
  - 8766 重启后：`resilience.summary={total:13, crosscheck:8, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.indexMembership.mode=failover_only`、`order_available=["akshare","baostock"]`、`crosscheck_configured=false`；baostock provider capabilities 含 `indexMembership`；`latest_healthcheck` 读取新快照（macro consistent 56/224/0、sources_failed=[ecb]；indexMembership failover_only）；`/api/overview` `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**249/249 通过**（新增 baostock indexMembership 测试；更新 sources 能力列表断言与生成文档）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档（仍 8537 条）。

## 18. `key_fields` 对齐键覆盖：`indexMembership` 跨快照日期交叉校验（2026-12-17，第 32 轮）

- 机制：`source_policy.json` 新增可选 `key_fields`（能力 → 字段名数组）。`loadSourcePolicy` 解析并 fail-closed 校验（必须为对象；每项非空字符串数组）。`crossCheck` 在配置了 `key_fields` 时以 `row[field]` 字符串用 `|` 连接作为对齐键，替代 catalog 的 `keyFor`；结果带 `key_fields`。`fields` 过滤保持不变（未列入的字段不参与比较）。
- 策略：`crosscheck.indexMembership=["akshare","baostock"]`、`fields.indexMembership=["index_code","code"]`、`key_fields.indexMembership=["index_code","code"]`。这样两源快照日期不同（中证官网 `trade_date`=2026-12-16、BaoStock `updateDate`=2026-12-14）仍可按成员集合逐键对齐；不比较 `trade_date`、`name`、`index_name`、`exchange` 等（BaoStock 为 null/口径不同）。
- 实测（只读）：
  - `crosscheck indexMembership --json`：首次运行 `akshare`（csindex）ReadTimeout（60s）→ 仅 baostock 300 行 → INSUFFICIENT_SOURCES；重试两源各 300 行 → **exit 0**、`consistent=true`、`overlap=300 / matched=300 / compared=600 / agreed=600 / discrepancies=0`、`only_in_source={akshare:0, baostock:0}`、`key_fields=["index_code","code"]`、`fields_filter=["index_code","code"]`。
  - `healthcheck --capabilities indexMembership --json` → exit 0、`summary={total:1, multi_source:1, single_source:0, no_source:0, failover_only:0, consistent:1, inconsistent:0, no_overlap:0, failed:0, partial_failures:0}`、status=consistent（overlap 300 / matched 300 / compared 600 / disc 0）。
  - 全量 `healthcheck --write --json`（约 208 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:13, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:3, single_source:1, no_source:0}`；indexMembership consistent（300/300/600/0）；macro 本次 `ecb:ECB_TIMEOUT`（partial_failures=1，7 源 overlap 56 / compared 224 / disc 0）；快照 `reports/healthcheck-20261217T121919-901Z.json`。
  - 8766 重启后：`resilience.summary={total:13, crosscheck:9, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.indexMembership={mode:"crosscheck", order_available:["akshare","baostock"], crosscheck_available:["akshare","baostock"], crosscheck_configured:true, fields_filter:["index_code","code"]}`；`latest_healthcheck` 指向新快照（indexMembership consistent 300/300/600/0、sources_failed=[]；macro consistent 56/224/0、sources_failed=[ecb:ECB_TIMEOUT]）；`/api/overview` `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**251/251 通过**（新增 key_fields 解析/非法形状拒绝与 crossCheck 对齐测试）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档（仍 8537 条）。

## 19. `valuation` 的 BaoStock 降级 failover 备份（2026-12-17，第 33 轮）

- 新增：`scripts/baostock_bridge.py` 白名单 action 增至 6 个（`valuation_history`：`query_history_k_data_plus(code, "date,code,peTTM,pbMRQ,psTTM,pcfNcfTTM", frequency=d, adjustflag=3)`；code 形如 sh.600519、start/end YYYY-MM-DD；复用 bridge 的串行、最小间隔、每日预算、黑名单保护）；`src/baostock_provider.js` 能力增至 7 个（quote/kline/tradeCalendar/indexConstituent/indexMembership/valuation/finance），`_fetchValuation(p)`：
  - `indicator` 仅支持 `市盈率(TTM)`→`peTTM`、`市净率`→`pbMRQ`（单位 倍）；`总市值`、`市盈率(静)` 无对应/口径不同 → `INVALID_PARAM`（不冒充备份）
  - `period` ∈ 近一年/近三年/近五年/近十年/全部（否则 INVALID_PARAM）→ 由 `now` 推导 start/end；`limit` 1–1000 默认 30；日期倒序、按 `code|indicator|date` 去重；数据键与 akshare valuation 相同的 `code|indicator|date`
  - 输出 `degraded=true` + `degraded_note`；`config/data_sources.json` baostock capabilities 增加 `valuation`
- 策略：`order.valuation=["akshare","baostock"]`（failover-only，不配置 crosscheck；百度估值与 BaoStock 估值字段口径不同源，不宣称一致）。
- 实测（只读）：
  - `fetch valuation --sources ghost,baostock --params '{"code":"sh600519","indicator":"市盈率(TTM)","limit":5}' --json` → **exit 0**（约 8 秒）、source=baostock、rows=5、`fallback_used=true`、`degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；样例 `sh600519|市盈率(TTM)|2026-12-17=23.005188 倍`、`2026-12-16=23.035922`、`2026-12-15=23.202983`、`2026-12-14=23.428167`、`2026-12-11=23.46164`。
  - `healthcheck --capabilities valuation --json` → exit 1、`summary={total:1, failover_only:1}`、avail=akshare,baostock。
  - 全量 `healthcheck --write --json`（约 188 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:14, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:4, single_source:1, no_source:0}`；failover_only 4：sector、valuation[akshare,baostock]、news、aShareSpot；本次 macro 遇 `ecb:ECB_TIMEOUT`（partial_failures=1，7 源 overlap 56 / compared 224 / disc 0）；indexMembership consistent（300/300/600/0）；快照 `reports/healthcheck-20261217T122959-335Z.json`。
  - 8766 重启后：`resilience.summary={total:14, crosscheck:9, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.valuation={mode:"failover_only", order_available:["akshare","baostock"], crosscheck_configured:false}`；baostock capabilities 7 个含 `valuation`；`latest_healthcheck` 读取新快照；`/api/overview` `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**252/252 通过**（新增 baostock valuation 测试并更新能力列表/生成文档）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档（仍 8537 条）。

## 20. BaoStock `indexMembership` 降级快照入归档 + 8766「最近聚合批次」显示模式/尝试（2026-12-17，第 34 轮）

- 受控聚合（写入，未手改 `data/`）：`node tools/academic_data_ops.js aggregate indexMembership --source baostock --json` → **exit 0**（约 9 秒）、`record_count=300`、`source=baostock`、`archive={file:"indexMembership/2026-12-17.jsonl", written:300, total_records:600, batch_id:"batch-20261217T123713832Z-202ef238"}`、`conflicts=0`；该文件 300 行全部 source=baostock（trade_date 2026-12-14、index_code 000300），schema v2、authorization_ref=licenses/baostock/TERMS.md。这是主源（中证官网）之外的降级备份快照，`check` 与后台 `source_breakdown` 均能区分来源（akshare 300 / baostock 300）。
- `check --json` → **exit 0**、ok=true：**8837 条 / 93 文件 / v2 8784 / legacy 53 / duplicate_snapshots 2655 / errors 0 / provider 契约 83/83**；open-licensed 8669 / synthetic 168（baostock 341）。
- 8766（重启后 PID 23340）：`/api/overview` `archive.total_records=8837, files=93, schema_v2_records=8784, legacy_records=53, duplicate_snapshots=2655, baostock=341`、`archive_coverage` 83/83、`resilience_summary` 不变（total 14 / crosscheck 9 / failover_only 4 / single_source 1 / equivalents 1 / equivalent_groups 8）；`/api/sources` `recent_batches[0]` 为新批次（indexMembership、record_count 300、sources=[baostock]、batch_id、archive_file）；`source_breakdown.indexMembership` akshare 300 / baostock 300。
- 8766「最近聚合批次」表格（`admin/static/index.html`、`admin/static/admin.js`）：列由 7 列增至 8 列（新增「模式」、「来源明细」改为「来源明细 / 尝试」）；模式列：`failover` → 「多源自动切换」、`failover-no-policy-all-sources` → 「全源聚合（该能力无 order）」、无 `mode` → 「默认聚合（未记录模式）」；来源明细对失败来源显示 `(失败:error_code)`，failover 批次附加 `尝试: a→失败(CODE) → b→ok（已自动切换）`。已通过 `GET /` 与 `GET /admin.js` 响应标记校验（`<th>模式</th>`、`来源明细 / 尝试`、`多源自动切换`、`尝试: `、`fillTable(..., batchRows, 8)`）。
- 测试：`test/admin.test.js` failover 用例补充 `/api/sources.recent_batches[0]` 断言（`mode="failover"`、`fallback_used=true`、`attempts=[[akshare,false,HTTP_429],[akshare_sina,true,null]]`、`source_details=[akshare_sina]`）；`npm test` **252/252 通过**；`api:docs:check`、`data:docs:check` 通过。

## 21. 界面中文化与定时健康巡检（2026-12-17，第 36 轮）

### 21.1 8766 界面中文化（仅展示层）

- `admin/static/index.html`：表头 `data_status`（4 处）→「数据状态」、`capability`→「能力标识」、`provider`→「提供方」、`key`→「主键」；「值」→「值（原始 JSON）」；「等价指标组（equivalents）」→「等价指标组」；首页横幅/数据流说明/公告/聚合提示中的 `synthetic`、`open-licensed`、`Aggregator`、`conflicts`、`LocalArchive` 等英文表述改为中文说明；「Provider 能力契约」→「数据源能力契约」；接口文档说明更新为「AKShare 全部 83 个能力 + BaoStock、World Bank、BIS、ECB、Eurostat 等」；巡检说明补充可手动执行或由定时计划任务每日执行。
- `admin/static/admin.js`：新增展示层映射 `AUTHORIZATION_LABELS`（open-licensed→开放许可、synthetic→合成样例）、`DATA_STATUS_LABELS`（open-licensed/licensed→开放许可、sample/synthetic→合成样例）、`TRANSFORM_LABELS`（as_is→原样、monthly_average→月均值、month_end→月末值、reciprocal→取倒数、none→原样）、`ACTION_LABELS`（aggregate→聚合、login→登录、logout→登出、healthcheck→健康巡检）、`KIND_LABELS`、`COUNT_KEY_LABELS`（synthetic→合成样例、synthetic_b→合成样例B、v2→结构 v2、legacy→历史结构 等）与 `authLabel/statusLabel/countKeyLabel`。应用点：目录卡徽章、归档表（授权/数据状态；结构显示「结构 v2」或「历史结构（无版本号）」；状态下拉中文 label、值仍为原枚举）、质量页（告警级别 错误/告警/提示、数据源 data_status、formatCounts）、数据源表（授权/数据状态/registry 授权/能力状态 synthetic-implemented→合成样例已实现）、容灾表等价组成员变换中文、健康巡检状态徽章（去掉下方原始英文 status 子行，保留失败源 error_code）、来源明细（授权/数据状态/结构版本中文）、聚合批次模式/尝试、日志页（记录=/冲突=/来源=/文件=/批次=、传输=/状态=/毫秒/错误码=、动作与类型中文）；覆盖文案「含开放许可记录 / 仅合成样例记录」。
- 契约不变：HTTP API 字段名、查询参数与枚举值仍为英文原值（`data_status`、`open-licensed`、`sample`…）；`docs/api/*` 与既有 API 断言未改。`test/admin.test.js` 新增「admin static UI is localized in Chinese…」静态断言（4 处「数据状态」表头、无英文表头、枚举映射、日志键名中文化、`params.set("data_status"` 仍在）。
- 验证：重启 8766 后 `GET /` 含 `<th>数据状态</th>`×4、无 `<th>data_status</th>`、含 `<th>主键</th>/<th>提供方</th>/<th>能力标识</th>`；`GET /admin.js` 含映射函数与中文标签；`node --check admin/static/admin.js` exit 0。

### 21.2 定时健康巡检（DSH 计划任务）

- 用户 2026-12-17 明确要求设置。已通过 DSH `schedule_create` 创建计划任务：id `schedule-02233d56-2bfd-4ea1-823f-8287ee364aef`，标题「每日多源健康巡检（数据聚焦）」，状态 active；rrule `DTSTART;TZID=Asia/Shanghai:20261218T083000` + `RRULE:FREQ=DAILY`（`scheduledAt=2026-12-18T00:30:00.000Z`、`scheduledAtLocal=2026-12-18T08:30:00+08:00`）；target `new`（cwd `D:\academic-research`，preset `data-focus`）。
- 每次投递的提示词要求：在 D:\academic-research 执行 `node tools/academic_data_ops.js healthcheck --write --json`（只读 + 写 `reports/healthcheck-*.json` 快照，不写归档，超时 900s），不修改代码/配置/归档、不重试失败源、不绕过限流；按固定格式汇报 exit code、summary 各计数、快照路径、inconsistent/no_overlap 能力、sources_failed 的 source+error_code；说明 indexConstituent 已知不一致属预期，exit 1 若仅既有不一致或瞬态失败如实汇报。
- 首次执行尚未发生（scheduledAt 在未来）；`schedule_list` 已确认任务 active。

## 22. companyProfile 的 BaoStock 降级 failover 备份（2026-12-17，第 36 轮）

- 新增：`scripts/baostock_bridge.py` 白名单 action 增至 7 个（新增 `stock_basic`：`bs.query_stock_basic(code=code)`，code 形如 sh.600519；返回 code/code_name/ipoDate/outDate/type/status）；`src/baostock_provider.js` 能力增至 8 个（quote/kline/tradeCalendar/indexConstituent/indexMembership/companyProfile/valuation/finance），`_fetchCompanyProfile(p)` 仅映射 `code`、`short_name`（code_name 证券简称）、`listed_date`（ipoDate，YYYY-MM-DD）；`company_name`（公司全称）、`english_name`、`market`、`industry`、`registered_capital_wan` 等其余 23 个字段为 null；无匹配记录返回空列表（不伪造）；`degraded=true`+`degraded_note`。`config/data_sources.json` baostock capabilities 增加 `companyProfile`。
- 策略：`order.companyProfile=["akshare","baostock"]`（failover-only，不配置 crosscheck——BaoStock 只有简称/上市日期，口径不同不比较）。
- 生成文档：`npm run data:docs`、`npm run api:docs` 重新生成（baostock 8 能力、companyProfile 覆盖）。
- 实测（只读）：
  - `fetch companyProfile --sources ghost,baostock --params '{"code":"sh600519"}' --json` → **exit 0**（约 14 秒）、source=baostock、rows=1、`fallback_used=true`、`degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；row：`code=sh600519, short_name=贵州茅台, listed_date=2001-08-27, company_name=null, english_name=null, market=null`；fields 26。
  - 全量 `healthcheck --write --json`（约 131 秒）→ exit 1：`summary={total:15, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:5, single_source:1, no_source:0}`；failover_only 5 = sector、valuation、companyProfile[akshare,baostock]、news、aShareSpot；本次 macro 遇 `ecb:ECB_TIMEOUT` 与 `snb:SNB_NETWORK_ERROR`（partial_failures=1）→ macro 用其余 6 源 overlap 33 / compared 132 / disc 0（无瞬态失败时 8 源 82/328/0）；indexMembership consistent（300/300/600/0）；快照 `reports/healthcheck-20261217T141323-749Z.json`。
  - 8766 重启后（`Get-NetTCPConnection` 输出 PID 172）：`resilience.summary={total:15, crosscheck:9, failover_only:5, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.companyProfile={mode:"failover_only", order:[akshare loaded, baostock loaded], crosscheck_configured:false}`；baostock capabilities 8 个；`latest_healthcheck` 指向新快照（companyProfile failover_only；macro consistent 33/132/0、sources_failed=[ecb:ECB_TIMEOUT, snb:SNB_NETWORK_ERROR]；indexMembership consistent 300/600/0）；`/api/overview` `archive_coverage` 83/83、archive 8837 条 / 93 文件（本轮未写归档）。
- `npm test`：**254/254 通过**（新增 companyProfile 映射测试 + 界面中文化静态断言测试；更新 baostock/sources 能力列表与生成文档）；`api:docs:check`、`data:docs:check` 通过；报告 `reports/round36-schedule-i18n-companyprofile-20261217.md`。
