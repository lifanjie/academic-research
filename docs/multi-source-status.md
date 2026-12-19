# 多源容灾与交叉校验现状总览（2026-12-17）

本页把「哪些能力真的有多源、怎么切换、校验结果如何、还缺什么」集中到一处；细节与历史实测见 [source-resilience.md](source-resilience.md)、[data-sources-akshare.md](data-sources-akshare.md) 与 `reports/`。运行状态以命令实跑结果为准。

## 1. 当前状态（全量 `healthcheck` 实跑，2026-12-17）

命令：`node tools/academic_data_ops.js healthcheck --json` → **exit 1**（2026-12-17 第 36 轮最新实跑，**15 个策略能力**，约 2–3 分钟（本次约 131 秒）；exit 1 因 `indexConstituent` 已知不一致 + 本次 macro 部分源失败（`partial_failures=1`：ecb:ECB_TIMEOUT、snb:SNB_NETWORK_ERROR）→ macro 用其余 6 源比较 overlap 33 / compared 132 / disc 0；无瞬态失败时 macro 为 8 源 overlap 82 / compared 328 / disc 0），`summary`：

```
total=15  multi_source=9  consistent=8  inconsistent=1  no_overlap=0  failed=0  partial_failures=1（本次 ecb:ECB_TIMEOUT、snb:SNB_NETWORK_ERROR）  failover_only=5  single_source=1  no_source=0
```

- **自动切换 + 交叉校验（9 个能力）**：`quote`、`kline`（三源：akshare / akshare_sina / baostock）、`finance`、`tradeCalendar`（双源：akshare / baostock）、`dividend`、`shareholderCount`、`macro`（7 个官方源 + akshare 共 8 源、按 8 组规范指标等价校验：无瞬态失败时 overlap 82 / compared 328 / 差异 0）、`indexMembership`（`akshare` 中证官网 ↔ `baostock` 成员级降级备份；因两源快照日期不同，用 `key_fields.indexMembership=["index_code","code"]` 按成员键对齐、`fields.indexMembership=["index_code","code"]` 只比较成员集合：overlap 300 / matched 300 / compared 600 / 差异 0）一致；`indexConstituent` 显式不一致（真实名单差异）。
- **仅自动切换 failover-only（5 个能力）**：`news`（不同媒体快讯）、`sector`（新浪/同花顺行业分类不同）、`aShareSpot`（easyquotation 腾讯实时快照，仅指定 `code` 的查询）、`valuation`（`akshare` 百度估值 → `baostock` 降级备份：仅 `市盈率(TTM)`→peTTM、`市净率`→pbMRQ，覆盖 2/4 指标；总市值、市盈率(静) 仅主源）、`companyProfile`（`akshare` → `baostock` 降级备份：`query_stock_basic` 仅映射证券简称/上市日期，公司全称等其余字段为 null；不配置 crosscheck）。
- **仅单源（1 个能力）**：`fundFlow`（仅 `akshare` 已启用）。
- 来源配置（第 24 轮 registry 实跑）：total **32** / enabled **24**（含 synthetic，即 23 个真实来源）/ pending **7** / excluded **1**（Tushare）/ requested_external **31**。

## 2. 多通道能力矩阵

| 能力 | 真实通道（provider ← 上游接口） | 模式 | 交叉校验字段 / 容差 | 最新实测（2026-12-17） | 备注 |
|---|---|---|---|---|---|
| `quote` | `akshare` ← 腾讯 `stock_zh_a_hist_tx`；`akshare_sina` ← 新浪 `stock_zh_a_hist_sina`；`baostock` ← BaoStock `query_history_k_data_plus`（adjustflag=3 不复权日线，volume 股→手/100） | 自动切换 + 交叉校验（三源） | 全字段；`volume`/`amount` rel_tol 1e-4、`turnover` abs_tol 0.01 | consistent：overlap 5 / compared 40 / discrepancies 0（akshare/akshare_sina/baostock 各 5 行，only_in_source 0） | 2026-12-17 三源一致 |
| `kline` | `akshare` ← 腾讯；`akshare_sina` ← 新浪；`baostock` ← BaoStock `query_history_k_data_plus`（adjustflag=2 前复权日线；周/月本地聚合） | 自动切换 + 交叉校验（三源） | 7 字段；同上容差 | consistent：overlap 5 / compared 35 / discrepancies 0（三源各 5 行） | 日线/周月复权口径已对齐 |
| `finance` | `akshare` ← 新浪 `stock_financial_abstract`（28 指标）；`akshare_em` ← 东财 `stock_financial_analysis_indicator_em`（18 通用指标）；`baostock` ← BaoStock `query_profit_data`（仅 4 指标：gross_margin/net_margin/total_revenue/net_profit_total，按季度循环取最近 limit 个报告期，降级） | 自动切换 + 交叉校验（三源；备用降级） | 默认 1e-6；比较同 `code|report_period|metric` 的 value/unit | consistent：overlap 76 / matched 76 / compared 304 / agreed 304 / discrepancies 0；only_in_source：akshare 32、akshare_em 0、baostock 0；行数 akshare 108、akshare_em 72、baostock 14 | 不映射 roeAvg（平均 ROE 口径不同：25 vs 24.47 等）与 YOYNI（净利润同比 vs 归母净利润增长率：-0.2715 vs -0.246524 等），已从映射中剔除；2026-12-17 三源一致 |
| `dividend` | `akshare` ← 东财 `stock_fhps_detail_em`；`akshare_dividend_cninfo` ← 巨潮 `stock_dividend_cninfo`（实施方案） | 自动切换 + 交叉校验（降级备用） | `fields.dividend` 7 字段：report_period/bonus_share_ratio/transfer_share_ratio/cash_dividend_ratio/record_date/ex_dividend_date/latest_notice_date；默认 1e-6 | consistent：overlap 6 / compared 42 / discrepancies 0；only_in_source akshare 2、备用 2 | 备用仅实施方案字段有值（预案/预披露、每股指标、股息率、总股本、进度等为 null，`degraded=true`）；strict 模式（`fields=[]`）出现 20 条 null_mismatch |
| `shareholderCount` | `akshare` ← 东财 `stock_zh_a_gdhs_detail_em`；`akshare_shareholder_cninfo` ← 巨潮 `stock_hold_num_cninfo` | 自动切换 + 交叉校验（降级备用） | `fields.shareholderCount` 5 字段；舍入容差 `avg_hold_shares` rel_tol 1e-4 / abs_tol 0.5、`holder_change_pct` abs_tol 0.01 | consistent：overlap 1 / compared 5 / discrepancies 0；only_in_source akshare 7、备用 0 | 备用按季度日期每次只返回 1 条；原始值 avg_hold_shares 4490.816344786 vs 4491、holder_change_pct -6.0862876344 vs -6.09（strict `fieldTolerances:{}` 显式 2 处 number_mismatch）；其余 8 字段 null |
| `indexConstituent` | `akshare` ← 新浪 `index_stock_cons_sina`（成分+行情快照 10 字段）；`akshare_csindex` ← 中证官网 `index_stock_cons_csindex`（仅成员 3 字段）；`baostock` ← BaoStock `query_hs300_stocks`/`query_zz500_stocks`/`query_sz50_stocks`（仅成员 3 字段） | 自动切换 + 交叉校验（成员级降级，三源） | `fields.indexConstituent` = index_code/code/name | **inconsistent**：三源 overlap **300** / matched 296 / compared 900 / agreed 896 / discrepancies **4**（均为 name 格式差异：XD中航机 vs 中航机载、京东方Ａ vs 京东方A、五 粮 液 vs 五粮液、新 和 成 vs 新和成）；only_in_source：akshare **84**、akshare_csindex 0、baostock 0 | 中证官网与 BaoStock 两源名单 300/300 一致（仅 1 处名称空格差异 五 粮 液 vs 五粮液）；新浪名单有 84 只不在两源官方/独立名单中、4 处名称格式差异；**用户 2026-12-17 决定：研究用成分统一以官方 `indexMembership` 为准；`indexConstituent`（新浪）仅作参考/快照用途**；healthcheck 仍如实报告 inconsistent |
| `news` | `akshare` ← 东财 `stock_news_global_em`；`akshare_news_ths` ← 同花顺 `stock_news_global_ths` | 自动切换（failover-only） | 不配置 crosscheck（键 `time|title` 属不同媒体条目，通常不对齐） | fetch 演示：exit 0、fallback_used=true、rows=3；healthcheck：failover_only | 两源均输出 time/title/source/url/summary；备用 source=ths |
| `sector` | `akshare` ← 同花顺 `stock_board_industry_summary_ths`+名称代码；`akshare_sector_sina` ← 新浪 `stock_sector_spot(indicator=新浪行业)`（49 板块） | 自动切换（failover-only） | 不配置 crosscheck（行业分类/代码口径不同） | fetch 演示：exit 0、fallback_used=true、rows=3、degraded=true；healthcheck：failover_only | 备用 main_flow/main_flow_pct/up_count/down_count 为 null；code 为新浪 label（如 new_mtc） |
| `indexMembership`（第 83 个能力） | `akshare` ← 中证官网 `index_stock_cons_csindex`（主源，9 字段）；`baostock` ← `query_hs300/zz500/sz50_stocks`（第 31 轮新增成员级降级备份，仅 trade_date/index_code/code/name，000300/000905/000016） | 自动切换 + 交叉校验（`order`/`crosscheck` 均 `["akshare","baostock"]`；第 32 轮新增 `key_fields.indexMembership=["index_code","code"]` 按成员键对齐不同快照日期，`fields.indexMembership=["index_code","code"]` 只比较成员集合） | `fields.indexMembership`：index_code、code（`key_fields` 同）；不比较 trade_date（2026-12-16 vs 2026-12-14）与 BaoStock 为 null 的字段 | consistent：overlap 300 / matched 300 / compared 600 / agreed 600 / discrepancies 0；两源各 300 行、only_in_source 均 0（`crosscheck indexMembership`；首次运行曾遇 csindex ReadTimeout 仅 baostock 成功 → INSUFFICIENT_SOURCES，重试成功）；`healthcheck --capabilities indexMembership` → consistent（300/300/600/0）；`fetch --sources ghost,baostock --params '{"index":"000300","limit":5}'` → exit 0、source=baostock、rows=5、fallback_used=true、degraded=true | 主源仍为官方口径（2026-12-16 已归档 300 条 2026-12-16 名单）；备份仅用于主源失败时名单降级；无权重/行情快照（权重用 `indexWeights`、新浪快照用 `indexConstituent`）；csindex 通道偶发 ReadTimeout |
| `valuation` | `akshare` ← 百度估值（`valuation_baidu`，4 个指标：总市值/市盈率(TTM)/市盈率(静)/市净率）；`baostock` ← BaoStock `query_history_k_data_plus` 估值字段（第 33 轮新增降级 failover-only 备份：仅 `市盈率(TTM)`→peTTM、`市净率`→pbMRQ，单位倍，覆盖 2/4 指标；start/end 由 period 推导，limit 1–1000 默认 30） | 自动切换（failover-only：`order=["akshare","baostock"]`，不配置 crosscheck） | — | `fetch valuation --sources ghost,baostock --params '{"code":"sh600519","indicator":"市盈率(TTM)","limit":5}'` → exit 0、source=baostock、rows=5、fallback_used=true、degraded=true（首行 sh600519\|市盈率(TTM)\|2026-12-17=23.005188 倍）；`healthcheck --capabilities valuation` → failover_only、avail=akshare,baostock | 指标口径不同源，不宣称一致；总市值/市盈率(静) 仅主源支持（BaoStock 返回 INVALID_PARAM） |
| `companyProfile` | `akshare` ← 东方财富/巨潮公司概况（26 字段）；`baostock` ← `query_stock_basic`（第 36 轮新增降级 failover-only 备份：仅 `code`/`short_name`(证券简称)/`listed_date`(ipoDate)；`company_name` 全称等其余 23 字段为 null；无匹配记录返回空列表） | 自动切换（failover-only：`order=["akshare","baostock"]`，不配置 crosscheck——BaoStock 仅有简称/上市日期） | — | `fetch companyProfile --sources ghost,baostock --params '{"code":"sh600519"}'` → exit 0、source=baostock、rows=1、fallback_used=true、degraded=true（short_name=贵州茅台、listed_date=2001-08-27、company_name=null；fields 26）；`healthcheck --capabilities companyProfile`（在最近全量中）→ failover_only、avail=akshare,baostock | 主源字段完整；备份仅用于主源失败时的基本标识（简称+上市日期）；不做交叉校验 |
| `tradeCalendar` | `akshare` ← 新浪 `calendar_trade_date_hist_sina`；`baostock` ← BaoStock `query_trade_dates`（全年日历计算周/月/季/年末标记） | 自动切换 + 交叉校验（双源） | 6 字段；默认 1e-6 | consistent：overlap 31 / compared 186 / discrepancies 0（2026-12，两源各 31 行） | 2026-12-17 双源一致 |
| `fundFlow` 等 | `akshare` 单源 | 单源 | 策略候选含 efinance/adata 等（未启用） | healthcheck：single_source | 暂无同许可/独立可用备用源 |
| `macro`（14 个真实源） | World Bank、BIS、ECB、Eurostat、OECD、Bank of England、U.S. Treasury、Bank of Canada、RBA、SNB、BOJ、Fed、Norges Bank、akshare | **逐指标等价交叉校验**（bis、boe、ecb、boc、norges、boj、snb、akshare 8 源；不配置 order，不做自动切换） | 8 组 equivalents：`fx_usd_nok_monthly_avg`、`fx_usd_jpy_monthly_avg`、`fx_eur_usd_monthly_avg`、`policy_gb_bank_rate_month_end`、`policy_ea_deposit_facility_rate_month_end`、`policy_ca_target_overnight_rate_month_end`、`policy_ch_snb_policy_rate_month_end`、`policy_cn_lpr_1y_month_end`；组级 rel_tol 1e-5 ~ 5e-4（见 source-resilience.md §11、§15、§16） | consistent：overlap 82 / matched 82 / compared 328 / agreed 328 / discrepancies 0；only_in_source bis 110、snb 37、akshare 26 | 其他 6 个源（World Bank/Eurostat/OECD/Treasury/RBA/Fed）指标无等价对照，不参与；akshare 以 `lpr_1y`（月末值）参与 CN LPR 组；`_avg` 口径由 BIS Provider 独立 indicator 提供；BIS/ECB 为逐序列串行请求（避免并发超时/断连） |

所有 `*_cninfo` / `*_sina` / `*_csindex` / `*_news_ths` 备用频道与 `akshare` 共用 `licenses/akshare/LICENSE.md` 与同一用户确认范围（仅本人非商业学术研究、本地缓存/归档、不公开不再分发），**均不新增外部数据许可**。

## 3. 公开源调研与启用清单

- **已启用（23 个，含 synthetic）**：`synthetic`；`baostock`（BaoStock 证券宝，官方免费 SDK：quote/kline/tradeCalendar/indexConstituent（成员级降级）/finance（降级）；条款记录 `licenses/baostock/TERMS.md`）；`akshare`（83 个能力）；`akshare_sina`（quote/kline）；`akshare_em`（finance）；`akshare_csindex`（indexConstituent）；`akshare_news_ths`（news）；`akshare_dividend_cninfo`（dividend）；`akshare_shareholder_cninfo`（shareholderCount）；`akshare_sector_sina`（sector）；13 个官方宏观源（worldbank、bis、ecb、eurostat、oecd、boe、treasury、boc、rba、snb、boj、fed、norges）。
- **待授权（7 个，`enabled=false`、`authorization=null`）**：`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`。
- **已排除（1 个）**：`tushare`（用户 2026-12-16 决策：收费贵；`excluded=true`、`enabled=false`，不再请求 token）。
- **候选调研（未登记/未启用）**：`docs/public-source-candidates.json`（库类候选 13 个 + 第三批补充 9 个：pywencai、Hikyuu、qteasy、TqSdk、futu-api、longport、investpy、AKTools、AKQuant 等；含代码许可、活跃度、候选能力、数据条款状态与风险备注）；`docs/public-data-sources.md` 第 5–9 节（含 BaoStock 官网免责声明核对结论）。
- **BaoStock（已启用 2026-12-17）**：官方免费 API、无需注册；每日上限 50,000 次、不支持并发、超限 IP 拉黑（`10001011`）。项目 `src/baostock_bridge.js` 严格串行（默认间隔 1000ms）+ 每日预算默认 40,000 + 黑名单 fail-closed；实现 `quote`/`kline`/`tradeCalendar`，三源/双源交叉校验一致（见上表与 `docs/data-sources-baostock.md`）；条款与限制记录 `licenses/baostock/TERMS.md`。
- **adalib/efinance/easyquotation/qstock 等**：需你/许可方确认数据许可、缓存/归档与再分发边界；确认前不启用、不抓取。

## 4. 运维命令速查

```powershell
# 只读：状态 / 体检 / 数据源清单（不联网）
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check
node tools/academic_data_ops.js sources --json

# 只读多源容灾（联网，小流量）：自动切换取数 / 交叉校验
node tools/academic_data_ops.js fetch quote --params '{\"code\":\"sh600519\",\"limit\":5}' --json
node tools/academic_data_ops.js crosscheck quote --sources akshare,akshare_sina --params '{\"code\":\"sh600519\",\"limit\":5}' --json
node tools/academic_data_ops.js healthcheck --json              # 全量（约 22 秒）；或 --capabilities quote,kline

# 写入：容灾聚合（opt-in；试验请加 --data-dir 临时目录）
node tools/academic_data_ops.js aggregate indexMembership --source akshare --json
node tools/academic_data_ops.js aggregate quote --failover --data-dir "$env:TEMP\academic-focus-trial"
```

- `fetch`/`crosscheck` 缺省读 `config/source_policy.json` 的 `order`/`crosscheck`；`crosscheck` 退出码 0 仅当 `consistent===true`（差异/不一致退出 1，属预期语义）。
- `healthcheck` 的状态：`consistent` / `inconsistent` / `no_overlap` / `failed` / `single_source` / `no_source` / `failover_only`；`ok = multi_source>0 且 consistent===multi_source`；`failover_only`/`single_source`/`no_source` 不发起网络、也不计入一致。
- `aggregate --failover` 只归档实际成功源的记录（写 `attempts`/`fallback_used` 到聚合日志）；全失败不写、exit 1。

## 5. 验证基线

- `npm test`：**314/314 通过**（`.env.test` 下 `ACADEMIC_OFFLINE=1`，测试不访问外部网络；第 29 轮更新）。
- `npm run api:docs:check`、`npm run data:docs:check`：exit 0。
- `node tools/academic_data_ops.js check`（第 34 轮）：`ok=true`；errors 0；warnings 2655（append-only 重复快照）；`schema_v2_records=8784`、`legacy_records=53`；正式归档 **83 个能力 / 8837 条记录 / 93 文件**（含 baostock 341 条 = 原 41 + 第 34 轮 indexMembership 降级快照 300 条、BIS 累计 948 条、`hot` 20 条、`fundFlow` 3 条；**83/83 个能力均有 open-licensed 真实记录**，仅 synthetic 的能力 0 个）；provider 契约 83/83 通过；open-licensed 8669 / synthetic 168。
- 本轮报告：`reports/multi-source-status-20261217.md`；各通道新增报告见 `reports/akshare-*-20261217.md`、`reports/source-healthcheck-20261217.md`。

## 6. 用户决策（2026-12-17）与后续动作
> 详细记录见 [decisions-20261217.md](decisions-20261217.md)。
1. **BaoStock**：已按官方免费 API 说明与用户确认启用（`open-licensed`，`licenses/baostock/TERMS.md`），当前实现 `quote`/`kline`/`tradeCalendar`；其余候选能力（finance/sector/indexMembership 等）待后续实现与验证。咨询草稿保留，不再以取得书面许可作为普通查询/本地留存的前提。
2. **候选独立库**：用户允许接入（本地缓存/归档、仅限非商业研究）。项目仍要求逐个保存许可原文、登记 `authorization_ref`、完成小流量真实核对与测试后才启用。2026-12-17 环境内探测：`efinance`（MIT，已安装）访问 `push2his.eastmoney.com` 被远端断开（ConnectionError）；`adata`（Apache，已安装）`get_market` 返回空/None（其行情源同为东财 push2his 类端点）；`mootdx`（MIT）通达信服务器不可达（已卸载并恢复 httpx 0.29.0）→ 这几个候选**当前环境无法完成实时核对，暂不启用**；待网络可用或换环境后继续复核（优先 efinance/adata 或 easyquotation 的新浪/腾讯源）。
3. **指数成分口径**：研究用成分统一以官方 `indexMembership`（中证官网 `index_stock_cons_csindex`，已归档 300 条 2026-12-16 名单）为准；`indexConstituent`（新浪，含行情快照）仅作参考/快照用途、不再作为成员权威；第 61 轮起 `fields.indexConstituent=["index_code","code"]`（只比较成员身份字段，3 源 akshare/akshare_csindex/baostock 各 300 行，overlap 300、compared 600、discrepancies 0、consistent）；name 仅展示且受 XD/XR/DR 前缀与截断（akshare `XD中航机` vs 官方 `中航机载`）、全半角（`京东方Ａ` vs `京东方A`）、空格（`新 和 成` vs `新和成`）影响，不参与交叉校验；需要权重/成分用 `indexWeights`/`indexMembership`，需要快照用 `indexConstituent`。
4. **可选工程项（未变）**：`macro` 官方源指标等价映射；定时巡检（第 24 轮已把 `healthcheck`/`--failover` 接入后台 8766 并提供健康巡检快照，尚未做定时任务）。

## 7. 已评估但未采用的同许可候选（2026-12-17 探针）

以下均为 AKShare 1.20.81 内的同许可候选，经小流量字段核对后**不采用**（或仅作 failover-only 采用），避免把语义不一致的数据硬映射成"一致"：

| 目标能力 | 候选接口 | 探针结果（2026-12-17） | 结论 |
|---|---|---|---|
| `fundFlow` | 同花顺 `stock_fund_flow_individual_ths(symbol="即时")`（旧名 `stock_fund_flow_individual` 在 1.20.81 提示已更名） | 5217 行；列：序号/股票代码/股票简称/最新价/涨跌幅/换手率/流入资金/流出资金/净额/成交额；**无交易日字段、无小单/中单/大单/超大单分解**，金额为「万/亿」字符串（仅净额可解析） | 不采用：无法满足 `fundFlow` 契约 `date + main_net/small_net/medium_net/large_net/super_large_net`（缺 4 个分解字段与日期） |
| `lhb` | 新浪 `stock_lhb_detail_daily_sina(date="20261216")` | 73 行；列：序号/股票代码/股票名称/收盘价/对应值/成交量/成交额/指标；**「对应值」随指标类型语义不同**（涨跌幅偏离值/振幅/换手率等），无龙虎榜买入/卖出/净买额/上榜后 1/2/5/10 日 | 不采用：字段语义不统一、核心资金字段缺失，硬映射会误导；不改用其它绕过方式 |
| `hot` | 雪球 `stock_hot_follow_xq` / `stock_hot_tweet_xq` / `stock_hot_deal_xq`（symbol="最热门"） | 均抛 `NetworkError: Failed to request Xueqiu hot rank endpoint: Expecting value: line 1 column 1`（接口未返回 JSON，可能需登录/反爬） | 不采用：不绕过访问控制/反爬；同许可内未找到字段对齐的 hot 备用频道 |
| `dividend` | 同花顺 `stock_fhps_detail_ths` | 前轮评估不可用（接口未返回可用数据） | 已由巨潮 `akshare_dividend_cninfo` 替代并已启用 |
| `sector` | 新浪 `stock_sector_spot(indicator="新浪行业")` | 49 个新浪行业板块；有 label/板块/平均价格/涨跌幅/总成交额/股票名称/个股-涨跌幅/个股-当前价/个股-涨跌额；无主力资金、无涨跌家数 | **已采用为 failover-only**（`akshare_sector_sina`，不配置 crosscheck；见第 2 节） |
| `aShareSpot` / `etfSpot` | 东方财富 `stock_zh_a_spot_em` / `fund_etf_spot_em`（push2 域，全市场大响应） | 未调用（东方财富 push2 域易限流；项目已有东财冷却机制，小流量下仍属高风险） | 暂不采用；`quote`/`kline` 已有腾讯/新浪双通道 |
| `tradeCalendar` | 同许可内仅新浪 `calendar_trade_date_hist_sina`（主通道已用） | 无第二来源 | 保持单源；需独立源（如交易所官方日历/许可确认后的库） |
| `topShareholders` / `institutionRatings` / `researchReport` 等 | 未发现字段/口径可对齐的同许可第二接口 | — | 保持单源 |

说明：以上结论只针对「AKShare 同许可内的备用频道」；独立公开源（BaoStock、adata、efinance、easyquotation、qstock 等）仍待许可确认，若获授权可提供真正独立的备份（不同上游/不同许可），是下一步提升可靠性的关键。

仅为学术研究数据整理，不构成投资建议。

## 9. 第 22–23 轮更新：easyquotation 备用 + 全量 healthcheck（2026-12-17）

- 新增独立候选库 **easyquotation（MIT 0.7.7）**：`src/easyquotation_provider.js` + `src/easyquotation_bridge.js` + `scripts/easyquotation_bridge.py`，仅 `aShareSpot`（腾讯实时快照）；`licenses/easyquotation/LICENSE.md` 保存 MIT 原文与边界；仅支持**指定 `code`** 的查询，`order.aShareSpot=["akshare","easyquotation"]`、不配置 crosscheck（failover-only）；无 code 的全市场查询返回 `INVALID_PARAM`（q.all/全代码列表实测存在指数/个股同码冲突：000001 被上证指数占用、平安银行缺失）。
- 实测（只读）：`fetch aShareSpot --sources ghost,easyquotation --params '{"code":"sh600519","limit":1}'` → exit 0、source=easyquotation、rows=1、fallback_used=true（贵州茅台 price 1509.69、prev_close 1514.02、volume 1486300 股、amount 2251630000 元、ticktime 13:41:28）。
- 全量 `healthcheck --json`（2026-12-17 最新，11 个策略能力，约 39.3 秒）→ **exit 1**（因 indexConstituent 真实不一致）、`total=11 multi_source=7 consistent=6 inconsistent=1 no_overlap=0 failed=0 failover_only=3 single_source=1 no_source=0`：
  - 一致：`quote`（5 键/40 字段/0 差异；三源）、`kline`（5/35/0；三源）、`finance`（76/304/0；三源）、`tradeCalendar`（31/186/0；双源）、`dividend`（6/42/0）、`shareholderCount`（1/5/0）；
  - 不一致：`indexConstituent`（300 键/900 字段/`discrepancies=4`，三源成员级）；
  - failover_only：`sector`、`news`、`aShareSpot`；single_source：`fundFlow`（仅 akshare）。
- 来源统计：total **32** / enabled **24**（含 synthetic，即 23 个真实来源）/ pending 7 / excluded 1 / requested_external **31**；`npm test` **238/238 通过**；归档仍 8262 条 / 83 能力（本轮/上轮均未写归档；schema v2 8209、legacy 53、duplicate_snapshots 2655、文件 89）。

## 10. 第 24 轮更新：后台 8766 接入容灾拓扑、健康巡检与自动切换聚合（2026-12-17）

- 后台 `admin/server.js`（仅回环、强制密码、HttpOnly Cookie、CSRF、CSP；模块仍固定 7 个）：
  - `GET /api/sources` 新增 `resilience`（按 `config/source_policy.json` 与已加载 provider 对齐的逐能力容灾拓扑与 summary；synthetic 不计入备份）与 `latest_healthcheck`（最新 `reports/healthcheck-*.json` 快照）；
  - `GET /api/healthcheck` 读取最新快照；`POST /api/healthcheck`（CSRF）执行只读多源健康巡检并落盘结构化快照 + 管理审计日志 `action=healthcheck`（同一时刻仅一个，重复 409；不写归档）；
  - `POST /api/aggregate` 支持 `failover:true`（`SourceRouter.fetchWithFailover` 按 `order` 自动切换、只归档实际成功源；日志 `mode="failover"`、`attempts`、`fallback_used`、`actor="academic_admin"`；无 order 的能力沿用全源聚合）；
  - 「数据源与聚合」页新增容灾拓扑表、最近健康巡检表、「运行多源健康巡检（只读）」按钮、聚合区「多源自动切换」复选框。
- CLI：`healthcheck --write [--reports-dir <dir>] [--json]` 额外写结构化快照（`--json` 输出含 `snapshot_file`，stdout 仍为纯 JSON）；`runFailoverAggregate` 可传 `actor`（默认 `academic_data_ops`）并导出。
- 实测（后台 8766，24 个 provider 已加载）：`resilience.summary = {total:11, crosscheck:7, failover_only:3, single_source:1, no_source:0}`；无 CSRF 的 `POST /api/healthcheck` → 403；带 CSRF → 200、约 59 秒、`result.ok=false`、`result.summary = {total:11, multi_source:7, single_source:1, no_source:0, failover_only:3, consistent:6, inconsistent:1, no_overlap:0, failed:0}`，快照 `reports/healthcheck-20261217T103320-819Z.json`。
- 归档未因巡检变化：`check` → exit 0、`ok=true`、83 能力 / 8262 条 / 89 文件 / schema v2 8209 / legacy 53 / duplicate_snapshots 2655 / 0 error；provider 契约 83/83。
- `npm test`：**242/242 通过**（新增 admin 容灾拓扑 + 健康巡检快照（CSRF/只读/409 路径覆盖到生命周期）、admin failover 聚合切换 + 来源溯源、CLI `healthcheck --write` 三组测试）；`npm run api:docs:check`、`npm run data:docs:check` 通过。
- 文档同步：`docs/source-resilience.md` 第 10 节、`docs/information-architecture.md` 4.6/5 节、`AGENTS.md`、`.dsh/skills/academic-data-focus/SKILL.md`、`README.md`；报告 `reports/round24-admin-resilience-20261217.md`。

## 11. 第 25 轮更新：macro 跨官方源指标等价校验（2026-12-17）

- 策略：`config/source_policy.json` 新增 `params.macro={"limit":60}`、`equivalents.macro`（6 组规范指标）与 `crosscheck.macro=["bis","boe","ecb","boc","norges","boj"]`；`order.macro` 仍不配置。
- 机制：`SourceRouter.crossCheck` 在某能力配置了 `equivalents` 时，先把各来源原始行投影为规范行（`indicator=组 id`；`period_transform`: `as_is` / `monthly_average`（观测数 < `min_observations` 的月份剔除）/ `month_end`（取月内最后观测，最新一个月保守剔除）；`value_transform`: `reciprocal`）再按主键逐字段比较；组级容差只作用于该组 `value`；非等价原生行不计入 `only_in_source`；结果带 `equivalents_applied`。`runCrossCheck`（未显式传 `--params`）与 `runHealthCheck` 使用 `policy.params` 作为默认取数参数。
- BIS Provider：`WS_XRU` 新增 NO/NOK，`WS_CBPOL` 新增 CA；`COLLECTION=A`（average）输出独立 indicator `bis:<area>:usd_exchange_rate_avg`，`E` 口径不变；两口径分别按 `limit` 截断。
- 实测：`crosscheck macro --json` → **exit 0**、consistent=true、overlap 36 / matched 36 / compared 144 / agreed 144 / discrepancies 0、only_in_source bis 108、等价组 6 个；`healthcheck --write --json` → exit 1（仅 indexConstituent）、`total=12 multi_source=8 consistent=7 inconsistent=1 failover_only=3 single_source=1 no_source=0`；快照 `reports/healthcheck-20261217T104927-399Z.json`。
- 8766 后台重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0}`，macro `mode=crosscheck`；`POST /api/healthcheck`（约 78.7 秒）与 CLI 一致，macro `status=consistent / overlap=36 / matched=36 / compared=144 / discrepancies=0`，快照 `reports/healthcheck-20261217T105146-863Z.json`。
- 归档未变（83 能力 / 8262 条 / 89 文件 / 0 error）；`npm test` **245/245 通过**；报告 `reports/round25-macro-equivalence-20261217.md`。

## 12. 第 26 轮更新：BIS 新指标入归档 + 8766 等价指标组展示（2026-12-17）

- 正式归档（受控 CLI 写入）：`node tools/academic_data_ops.js aggregate macro --source bis --json` → exit 0、`record_count=252`、`conflicts=0`、`errors=[]`、`archive_file=macro/2026-12-17.jsonl`、`batch_id=batch-20261217T105528024Z-5b62e72f`、源 bis 252 写 252、manifest 该能力 total 4654。252 条 = 21 个 indicator × 12 期（E 口径 5×12、`_avg` 5×12、政策利率 6×12、CPI 5×12），含 `bis:NO:usd_exchange_rate_avg|2026-11`=9.575607、`bis:CA:policy_rate|2026-11`=2.5；记录 `authorization=open-licensed`、`authorization_ref=licenses/bis/LICENSE.md`、`schema_version=2`。
- `check` 复验：exit 0、ok=true、**8514 条 / 90 文件 / v2 8461 / legacy 53 / dup 2655 / errors 0** / provider 契约 83/83。
- 8766 后台（重启后）：`resilience` 每能力新增 `equivalents`（id/unit/rel_tol/abs_tol/members[{source,indicator,period_transform,value_transform,min_observations}]），`summary` 新增 `equivalents`/`equivalent_groups`，`policy` 新增 `params`；容灾表新增「等价指标组（equivalents）」列；巡检状态列显示 `equivalents_applied` 的组数。实测 `resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:6}`、macro 6 组等价指标、`policy.params={macro:{limit:60}}`；`source_breakdown` macro×bis = records 948 / latest_records 252；`POST /api/healthcheck`（约 77.4 秒）与 CLI 一致，新快照 `reports/healthcheck-20261217T105852-304Z.json`。
- `npm test`：**246/246 通过**（新增 admin 用例：真实 policy 下 `buildSourceResilience` 暴露 macro 6 组等价指标与 `policy.params`、仅已加载源计入可用性；既有容灾测试补充 `equivalents` 断言）；`api:docs:check` / `data:docs:check` 通过；报告 `reports/round26-bis-archive-admin-equivalents-20261217.md`。

## 13. 第 27 轮更新：补齐 `hot` 与 `fundFlow` 真实归档（83/83 能力）(2026-12-17)

- 背景：`hot` 与 `fundFlow` 是唯二只有 synthetic 记录的能力（AKShare 东财 push2 此前限流，`logs/akshare_rate_limit.json` 记录 `push2` 冷却 `until=2026-12-16T15:53:54.273Z`）。本轮开工核对：冷却 `until` 已过期（当前时间 2026-12-17T11:02Z），按「不绕过限流、单次尝试」原则执行受控 CLI 聚合。
- `node tools/academic_data_ops.js aggregate hot --source akshare --json` → **exit 0**：`record_count=20`、`conflicts=0`、`errors=[]`、`archive_file=hot/2026-12-17.jsonl`、`archive.total_records=24`、`batch_id=batch-20261217T110230225Z-79886dae`；样例 `stock|1` = `sz002467 二六三`（rank 1、change_pct 10.04、price 7.45；`heat=null` 源未提供）、`stock|2` = `sz000158 常山北明`、`stock|3` = `sz002268 电科网安`；`authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`data_status=open-licensed`、`schema_version=2`。
- `node tools/academic_data_ops.js aggregate fundFlow --source akshare --json` → **exit 0**：`record_count=3`、`conflicts=0`、`errors=[]`、`archive_file=fundFlow/2026-12-17.jsonl`、`archive.total_records=12`、`batch_id=batch-20261217T110242422Z-75d6d654`；样例 `sh600519|2026-12-17` = main_net -168509424、small_net -146999、medium_net 168656416、large_net -167061728、super_large_net -1447696、close 1512、pct_change -0.13、main_net_ratio -4.66；另含 2026-12-16、2026-12-15；同样带 `authorization=open-licensed`、`authorization_ref=licenses/akshare/LICENSE.md`、`schema_version=2`。
- `check` 复验：**exit 0**、ok=true、**8537 条 / 92 文件 / v2 8484 / legacy 53 / duplicate_snapshots 2655 / errors 0** / provider 契约 83/83；授权分布 open-licensed 8369、synthetic 168。
- 归档覆盖：`sourceBreakdown` 统计 **83/83 个能力均有 open-licensed 真实记录**（此前 81/83，仅 `hot`、`fundFlow` 为仅 synthetic；现均为 0）。注意：归档覆盖 ≠ 多源备份覆盖——`fundFlow` 在 `source_policy` 中仍是 `single_source`（仅 `akshare`），`hot` 未进入策略（仅 `akshare` 单源），多源容灾状态不变（healthcheck 仍 `total=12 multi_source=8 consistent=7 inconsistent=1 failover_only=3 single_source=1`）。
- 测试：本轮未改代码/契约，`npm test` 仍为 **246/246 通过**；`api:docs:check` / `data:docs:check` 通过；文档同步 `docs/source-coverage.md`、`docs/data-sources-akshare.md`、`docs/ashareapi-coverage.md`；报告 `reports/round27-hot-fundflow-archive-backfill-20261217.md`。

## 14. 第 28 轮更新：8766 数据总览/数据源页新增归档真实覆盖与容灾摘要（2026-12-17）

- `admin/server.js`：新增并导出 `buildArchiveCoverage(dataDir)`；`GET /api/overview` 新增 `archive_coverage`、`archive_coverage_error`、`resilience_summary`；`GET /api/sources` 新增 `archive_coverage`。
- 前端：数据总览统计卡新增「含开放许可记录的能力」「仅合成样例记录的能力」「多源交叉校验能力」「等价指标组」；数据源页聚合数据来源上方新增归档真实覆盖文案。
- 实测（8766 重启后）：`/api/overview` → `archive_coverage={capabilities_total:83, capabilities_with_open_licensed:83, capabilities_only_synthetic:0, capabilities_without_records:0, without_open_licensed:[]}`、`resilience_summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:6}`、`archive.total_records=8537, files=92, v2=8484, legacy=53`；`/api/sources` 的 `archive_coverage` 与 `resilience.summary` 同上。
- `npm test`：**246/246 通过**（既有 admin 用例补充覆盖字段断言）；`api:docs:check`、`data:docs:check` 通过；归档未变（8537 条）；文档同步 `docs/information-architecture.md`、`docs/source-resilience.md` §13、`README.md`、`AGENTS.md`、`.dsh/skills/academic-data-focus/SKILL.md`；报告 `reports/round28-admin-archive-coverage-20261217.md`。

## 15. 第 29 轮更新：SNB 政策利率等价组（第 7 组）、部分源失败显式化、策略一致性修正、BIS/ECB 串行请求（2026-12-17）

- **macro 第 7 组等价指标**：`policy_ch_snb_policy_rate_month_end`（`snb:policy_rate` ↔ `bis:CH:policy_rate`，月末值；探针 60 个月重叠 0 差异，覆盖 2022–2025 加息/降息周期）；`crosscheck.macro` 增加 `snb`（7 源：bis、boe、ecb、boc、norges、boj、snb）；BIS `WS_CBPOL` 增加 `CH`（政策利率序列共 7 个）。
- **策略一致性修正**：`order.quote` / `crosscheck.quote` 移除 `easyquotation`（只声明 `aShareSpot`，此前每次 quote 校验都会记 `CAPABILITY_NOT_SUPPORTED` 失败源）；新增离线测试「已启用 provider 只有声明了该能力才允许出现在 order/crosscheck 中」（读取 `config/data_sources.json`）；`order.aShareSpot` 仍保留 easyquotation。
- **healthcheck 部分源失败显式化**：结果条目新增 `sources_failed[{source,error_code,error_message}]`，`summary` 新增 `partial_failures`；`ok = multi_source>0 && consistent===multi_source && partial_failures===0`；CLI 文本、后台巡检表状态列（「失败源：ecb（ECB_TIMEOUT）」）与 summary 文案（「部分源失败 N」）同步展示。
- **BIS / ECB Provider 串行请求**：`_fetchMacro` 由 `Promise.all` 并发改为逐序列串行 `await`（仍只尝试一次，不重试不绕过）。实测并发时频繁 `BIS_NETWORK_ERROR: fetch failed` / `ECB_TIMEOUT`；串行后同一环境全量 healthcheck 中 macro 7 源全部成功。
- 实测（只读）：
  - `crosscheck macro --json` → exit 0、consistent=true、overlap 59 / matched 59 / compared 236 / agreed 236 / discrepancies 0、only_in_source bis 109 / snb 37；7 群成功源行数 bis=528、boe=120、ecb=276、boc=143、norges=120、boj=120、snb=120。
  - 全量 `healthcheck --write --json`（串行后）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:12, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:3, single_source:1, no_source:0}`；macro `consistent（59/59/236/0）`；quote 可用源 `akshare,akshare_sina,baostock`（5/40/0）；快照 `reports/healthcheck-20261217T113419-541Z.json`。
  - 8766 重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:7}`、macro 7 组等价指标（含 `policy_ch_snb_policy_rate_month_end`）；后台 `POST /api/healthcheck`（约 274 秒）→ 200，macro `consistent / 59 / 59 / 236 / disc 0 / 7 组 / sources_failed=[]`，本次运行 `akshare_csindex` 上游 ReadTimeout → `indexConstituent` 记 `partial_failures=1`（overlap 216 / compared 648 / disc 4，仍 inconsistent）→ 部分源失败显式化生效；快照 `reports/healthcheck-20261217T113931-688Z.json`。
- `npm test`：**248/248 通过**（新增：部分源失败 healthcheck 语义、策略—provider 能力一致性、SNB 等价组/计数断言）；`api:docs:check`、`data:docs:check` 通过；归档未变（8537 条）；报告 `reports/round29-snb-equivalence-partial-failures-20261217.md`。

## 16. 第 30 轮更新：macro 第 8 组等价指标（akshare LPR 1Y ↔ BIS CN 政策利率）（2026-12-17）

- 第 8 组：`policy_cn_lpr_1y_month_end`（1Y LPR，月末值）—— akshare 宏观 `lpr_1y`（row period 为每月 20 日公告日期，`period_transform=month_end`：取月内最后观测、最新月保守剔除）↔ bis `bis:CN:policy_rate`（WS_CBPOL 中国，Monthly - End of period；BIS 说明该序列自 2019-08-20 起为 1 年期 LPR）。探针：2024-12 至 2026-11 共 24 个重叠月 **0 差异**。
- `crosscheck.macro` 增加 `akshare` → 8 源：`["bis","boe","ecb","boc","norges","boj","snb","akshare"]`；`equivalents.macro` 8 组；`params.macro={"limit":60}` 不变（akshare 宏观 `limit` 上限 50，实际返回 50 期 `lpr_1y`）。
- 实测：`crosscheck macro --json`（约 129 秒）→ **exit 0**、consistent=true、overlap 82 / matched 82 / compared 328 / agreed 328 / discrepancies 0、only_in_source `{bis:110, snb:37, akshare:26}`、equivalents_applied 8 组；成功源行数 bis=528、boe=120、ecb=276、boc=143、norges=120、boj=120、snb=120、akshare=2300（akshare 整体返回 2300 行，投影仅取 `lpr_1y` 的月末值参与比较）。
- 全量 `healthcheck --write --json`（约 270 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:12, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:0, failover_only:3, single_source:1, no_source:0}`；macro `consistent`（overlap 82 / matched 82 / compared 328 / disc 0 / 8 源全部 ok / equivalents 8 组）；快照 `reports/healthcheck-20261217T115453-777Z.json`。
- 8766 重启后：`resilience.summary={total:12, crosscheck:8, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.macro.crosscheck_available=["bis","boe","ecb","boc","norges","boj","snb","akshare"]`、`equivalents.length=8`（含 `policy_cn_lpr_1y_month_end{akshare:lpr_1y[month_end] ↔ bis:bis:CN:policy_rate}`）；`latest_healthcheck` 读取新 CLI 快照（macro overlap 82 / compared 328 / disc 0 / 8 组）；`/api/overview` `archive_coverage` 仍 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**248/248 通过**（更新等价组/源计数与断言：equivalents.macro 8、crosscheck.macro 8、akshare 成员 `lpr_1y[month_end]`、admin equivalent_groups=8）；`api:docs:check`、`data:docs:check` 通过；归档未变（8537 条）；报告 `reports/round30-akshare-lpr-equivalence-20261217.md`。

## 17. 第 31 轮更新：`indexMembership`（官方口径成分）增加 BaoStock 降级 failover 备份（2026-12-17）

- 背景：`indexMembership`（中证官网 `index_stock_cons_csindex`）是用户决定的「研究用成分权威口径」，此前仅 `akshare` 单源；且中证官网（`akshare_csindex` 通道）曾在巡检中出现 ReadTimeout，权威名单缺少自动切换备份。
- 新增：`src/baostock_provider.js` 实现 `indexMembership`（降级 failover-only 备份）：复用现有 `index_stocks` bridge action（`query_hs300/zz500/sz50_stocks`，BaoStock 官方免费 API，预算/串行保护不变），把 `updateDate/code/code_name` 映射为 `trade_date/index_code/code/name`（index_code 规范为 `000300/000905/000016`；`index_name/index_name_en/name_en/exchange/exchange_en` 为 null）；默认 `index=000300`，支持 `sh000300/sh000905/sh000016` 及带点写法，其余 `INVALID_PARAM`；`degraded=true` 并带 `degraded_note`。`capabilities()` 增至 6 个：quote/kline/tradeCalendar/indexConstituent/indexMembership/finance；`config/data_sources.json` 的 baostock capabilities 同步增加 `indexMembership`。
- 策略：`config/source_policy.json` 新增 `order.indexMembership=["akshare","baostock"]`；**不配置 crosscheck**（BaoStock `updateDate` 为 2026-12-14，中证官网快照 `trade_date` 为 2026-12-16，主键 `trade_date|index_code|code` 的日期口径不同，不能逐条对齐；不做虚假一致声明）。`healthcheck` 将其报告为 `failover_only`（可用源 akshare、baostock）。
- 生成文档：`npm run data:docs` 与 `npm run api:docs` 重新生成（数据字典/API capabilities 中 baostock 与 indexMembership 覆盖更新）。
- 实测（2026-12-17，只读）：
  - `fetch indexMembership --sources ghost,baostock --params '{"index":"000300","limit":5}' --json` → **exit 0**、source=baostock、rows=5、`fallback_used=true`、`degraded=true`；attempts：`ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；样例 `2026-12-14|000300|sh600000 浦发银行`、`sh600009 上海机场`、`sh600010 包钢股份`（与中证官网 2026-12-16 快照的成员同源、日期差 2 天）。
  - `healthcheck --capabilities indexMembership --json` → exit 1、`summary={total:1, failover_only:1}`、`available_sources=["akshare","baostock"]`、`status=failover_only`（不发起网络）。
  - 全量 `healthcheck --write --json`（约 212 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:13, multi_source:8, consistent:7, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:4, single_source:1, no_source:0}`；failover_only 4：sector、news、aShareSpot、**indexMembership[akshare,baostock]**；本次运行 macro 遇 `ecb:ECB_TIMEOUT`（partial_failures=1 显式计入），macro 用其余 7 源比较 `overlap=56 matched=56 compared=224 disc=0`（无瞬态失败时第 30 轮为 8 源 overlap 82 / compared 328 / disc 0）；快照 `reports/healthcheck-20261217T120641-442Z.json`。
  - 8766 重启后：`resilience.summary={total:13, crosscheck:8, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.indexMembership={mode:"failover_only", order:[{akshare,loaded:true},{baostock,loaded:true}], order_available:["akshare","baostock"], crosscheck_configured:false}`；`providers` 中 baostock capabilities 含 `indexMembership`；`latest_healthcheck` 指向新快照（macro status consistent / 56 / 224 / 0 / sources_failed=[ecb]；indexMembership failover_only）；`/api/overview` `archive_coverage` 仍 83/83、`archive.total_records=8537, files=92`。
  - `npm test`：**249/249 通过**（新增 baostock indexMembership 映射/键/限制测试；更新 baostock/sources 能力列表与生成文档）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档；报告 `reports/round31-indexmembership-baostock-backup-20261217.md`。

## 18. 第 32 轮更新：`key_fields` 对齐键覆盖 —— `indexMembership` 开启跨快照日期交叉校验（2026-12-17）

- `src/source_router.js` 新增策略 `key_fields`（能力 → 字段名数组）：`loadSourcePolicy` 解析并校验（非空字符串数组、对象本身须为对象，否则抛错）；`crossCheck` 在配置了 `key_fields` 时用指定字段子集构造对齐键（字段值字符串用 `|` 连接），替代 catalog 的 `keyFor`；结果新增 `key_fields`。`fields` 过滤不变（`fields.indexMembership=["index_code","code"]`，不比较 trade_date/name 等）。
- 策略：`crosscheck.indexMembership=["akshare","baostock"]`（与 order 相同两源）；`fields.indexMembership=["index_code","code"]`；`key_fields.indexMembership=["index_code","code"]`。`indexMembership` 由 failover-only 升级为多源交叉校验（multi_source）。
- 实测（只读）：
  - `crosscheck indexMembership --json` 首次运行：`akshare`（csindex）ReadTimeout（60s）→ 仅 baostock 300 行 → `INSUFFICIENT_SOURCES`（ok=false）；重试：两源各 300 行，**exit 0**、`consistent=true`、`overlap=300 / matched=300 / compared=600 / agreed=600 / discrepancies=0`、`only_in_source={akshare:0, baostock:0}`、`key_fields=["index_code","code"]`、`fields_filter=["index_code","code"]`。
  - `healthcheck --capabilities indexMembership --json` → exit 0、`summary={total:1, multi_source:1, consistent:1, ...}`、`status=consistent`（overlap 300 / compared 600 / disc 0；sources akshare/baostock 各 300 行）。
  - 全量 `healthcheck --write --json`（约 208 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:13, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:3, single_source:1, no_source:0}`；indexMembership `consistent（300/300/600/0）`；macro `consistent` 但本次 `ecb:ECB_TIMEOUT`（partial_failures=1，7 源 overlap 56 / compared 224 / disc 0）；快照 `reports/healthcheck-20261217T121919-901Z.json`。
  - 8766 重启后：`resilience.summary={total:13, crosscheck:9, failover_only:3, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.indexMembership={mode:"crosscheck", order_available:["akshare","baostock"], crosscheck_available:["akshare","baostock"], crosscheck_configured:true, fields_filter:["index_code","code"]}`；`latest_healthcheck` 指向新快照（indexMembership consistent 300/300/600/0 / sources_failed=[]；macro consistent 56/224/0 / sources_failed=[ecb:ECB_TIMEOUT]）；`/api/overview` `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**251/251 通过**（新增：key_fields 解析与非法形状拒绝；crossCheck key_fields 对齐——不同 trade_date 默认 no_overlap、key_fields 后按 index_code|code 对齐且只比较 fields_filter 中的字段、部分重叠 only_in_source 计数）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档；报告 `reports/round32-keyfields-indexmembership-crosscheck-20261217.md`。

## 19. 第 33 轮更新：`valuation` 增加 BaoStock 降级 failover 备份（2026-12-17）

- 新增：`scripts/baostock_bridge.py` 白名单 action 增至 6 个（新增 `valuation_history`：`query_history_k_data_plus(code, "date,code,peTTM,pbMRQ,psTTM,pcfNcfTTM", frequency=d, adjustflag=3)`，code 形如 sh.600519、start/end YYYY-MM-DD，复用串行/预算/黑名单保护）；`src/baostock_provider.js` 能力增至 7 个（+`valuation`），`_fetchValuation(p)`：仅支持 `indicator=市盈率(TTM)`（peTTM）、`市净率`（pbMRQ），单位倍；`period` 近一年/近三年/近五年/近十年/全部 → start/end 窗口；`limit` 1–1000 默认 30；日期倒序、按 `code|indicator|date` 去重；`degraded=true`+`degraded_note`；其他指标（总市值、市盈率(静)）或非法 period → `INVALID_PARAM`（不冒充备份）。`config/data_sources.json` baostock capabilities 增加 `valuation`。
- 策略：`order.valuation=["akshare","baostock"]`（failover-only，不配置 crosscheck——百度估值与 BaoStock 估值口径不同源，不宣称一致）。
- 生成文档：`npm run data:docs`、`npm run api:docs` 重新生成（baostock 7 能力、valuation 覆盖更新）。
- 实测（只读）：
  - `fetch valuation --sources ghost,baostock --params '{"code":"sh600519","indicator":"市盈率(TTM)","limit":5}' --json` → **exit 0**（约 8 秒）、source=baostock、rows=5、`fallback_used=true`、`degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；样例 `sh600519|市盈率(TTM)|2026-12-17=23.005188 倍`、`2026-12-16=23.035922`、`2026-12-15=23.202983`、`2026-12-14=23.428167`、`2026-12-11=23.46164`。
  - `healthcheck --capabilities valuation --json` → exit 1、`summary={total:1, failover_only:1}`、avail=akshare,baostock（不发起网络）。
  - 全量 `healthcheck --write --json`（约 188 秒）→ exit 1（仅 indexConstituent 已知不一致）、`summary={total:14, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:4, single_source:1, no_source:0}`；failover_only 4：sector、valuation[akshare,baostock]、news、aShareSpot；本次 macro 遇 `ecb:ECB_TIMEOUT`（partial_failures=1，7 源 overlap 56 / compared 224 / disc 0）；indexMembership consistent（300/300/600/0）；快照 `reports/healthcheck-20261217T122959-335Z.json`。
  - 8766 重启后：`resilience.summary={total:14, crosscheck:9, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.valuation={mode:"failover_only", order:[{akshare,loaded:true},{baostock,loaded:true}], order_available:["akshare","baostock"], crosscheck_configured:false}`；baostock provider capabilities 含 `valuation`（7 个）；`latest_healthcheck` 指向新快照（valuation failover_only；indexMembership consistent 300/600/0；macro consistent 56/224/0、sources_failed=[ecb:ECB_TIMEOUT]）；`/api/overview` `archive_coverage` 83/83、`archive.total_records=8537, files=92`。
- `npm test`：**252/252 通过**（新增 baostock valuation 映射/period 窗口/排序/去重/limit/不支持指标与周期 INVALID_PARAM 用例；更新 baostock/sources 能力列表与生成文档）；`api:docs:check`、`data:docs:check` 通过；本轮未写归档；报告 `reports/round33-baostock-valuation-backup-20261217.md`。

## 20. 第 34 轮更新：BaoStock `indexMembership` 降级快照入归档 + 8766「最近聚合批次」显示模式/尝试（2026-12-17）

- 受控聚合（写入，经 `aggregate indexMembership --source baostock --json`，约 9 秒）→ **exit 0**、`ok=true`、`record_count=300`、`source=baostock`、`archive={file:"indexMembership/2026-12-17.jsonl", written:300, total_records:600, batch_id:"batch-20261217T123713832Z-202ef238"}`、`conflicts=0`。该批次为 BaoStock（主源 akshare 中证官网的降级备份）快照：trade_date 2026-12-14、index_code 000300、300 条。
- 抽检新记录：`key="2026-12-14|000300|sh600000"`, `source=baostock`, `authorization=open-licensed`, `authorization_ref=licenses/baostock/TERMS.md`, `data_status=open-licensed`, `schema_version=2`, `batch_id=batch-20261217T123713832Z-202ef238`, `params={index:"000300",limit:300}`, `value={trade_date:"2026-12-14",index_code:"000300",index_name:null,index_name_en:null,code:"sh600000",name:"浦发银行",name_en:null,exchange:null,exchange_en:null}`；文件 `data/indexMembership/2026-12-17.jsonl` 共 300 行、全部 source=baostock。
- `check --json`（复验）→ **exit 0**、`ok=true`；**8837 条 / 93 文件 / schema v2 8784 / legacy 53 / duplicate_snapshots 2655 / errors 0 / provider 契约 83/83**；open-licensed 8669 / synthetic 168（baostock 341）。
- 8766（重启后 PID 23340）：`/api/sources` → `recent_batches[0]` 为新批次（capability indexMembership、record_count 300、sources=[baostock]、source_details=[baostock]、batch_id、archive_file indexMembership/2026-12-17.jsonl；普通聚合日志未记录 `mode`/`attempts`，界面显示「默认聚合（未记录模式）」）；`source_breakdown.indexMembership` → akshare 300 / baostock 300（均 open-licensed、v2）；`resilience.summary` 不变 `{total:14, crosscheck:9, failover_only:4, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`latest_healthcheck` 仍 `healthcheck-20261217T122959-335Z.json`；`/api/overview` `archive={total_records:8837, files:93, schema_v2_records:8784, legacy_records:53, duplicate_snapshots:2655, baostock:341}`、`archive_coverage` 83/83、`resilience_summary` 同上。
- 8766「最近聚合批次」表格（`admin/static/index.html` + `admin/static/admin.js`）：新增「模式」列（8 列）；「来源明细 / 尝试」列对失败来源显示 `(失败:error_code)`，对有 `attempts` 的 failover 批次追加 `尝试: source→ok/失败(CODE) → …（已自动切换）`。前端为静态资源（每次请求从磁盘读取），改后重新校验标记 `<th>模式</th>`、`来源明细 / 尝试`、`多源自动切换`、`尝试: `、`fillTable(..., batchRows, 8)` 均出现在 `/` 与 `/admin.js` 响应中；`test/admin.test.js` failover 用例补充断言：`/api/sources` 的 `recent_batches` 暴露 `mode="failover"`、`fallback_used=true`、`attempts=[akshare→false HTTP_429, akshare_sina→true]`、`source_details=[akshare_sina]`。
- `npm test`：**252/252 通过**（断言补充，无新增测试项）；`api:docs:check`、`data:docs:check` 通过；报告 `reports/round34-admin-batches-and-baostock-indexmembership-archive-20261217.md`。

## 21. 第 36 轮更新：8766 界面中文化、定时健康巡检与 `companyProfile` 的 BaoStock 降级备份（2026-12-17）

- **界面中文化（仅展示层）**：`admin/static/index.html` 与 `admin/static/admin.js` 把表头 `data_status`（4 处）→「数据状态」、`capability`→「能力标识」、`provider`→「提供方」、`key`→「主键」；枚举 `open-licensed`/`licensed`→「开放许可」、`synthetic`/`sample`→「合成样例」、`legacy`→「历史结构」、`period_transform`/`value_transform`→「月均值/月末值/取倒数」、`synthetic-implemented`→「合成样例已实现」；日志详情键名→「记录/冲突/来源/文件/批次/错误码/状态」，动作→「聚合/登录/登出/健康巡检」，类型→中文；首页横幅/数据流/公告/聚合提示等英文表述改为中文。**API 字段名与枚举值（`data_status`、`open-licensed` 等）保持契约不变**；`test/admin.test.js` 新增静态中文化断言。验证：重启后 `GET /` 含 `<th>数据状态</th>`×4、无 `<th>data_status</th>`、含 `<th>主键</th>/<th>提供方</th>/<th>能力标识</th>`；`GET /admin.js` 含映射函数与中文标签（详细见 `docs/source-resilience.md` §21.1）。
- **定时健康巡检**：DSH 计划任务 `schedule-02233d56-2bfd-4ea1-823f-8287ee364aef`（标题「每日多源健康巡检（数据聚焦）」，status active）：`DTSTART;TZID=Asia/Shanghai:20261218T083000` + `RRULE:FREQ=DAILY`（`scheduledAt=2026-12-18T00:30:00.000Z`，`scheduledAtLocal=2026-12-18T08:30:00+08:00`），target=new（cwd=D:\academic-research，preset=data-focus）；每次运行 `node tools/academic_data_ops.js healthcheck --write --json`（只读+写快照，不写归档、不重试失败源）并按固定格式汇报。首次执行尚未发生。
- **`companyProfile` 降级备份**：`scripts/baostock_bridge.py` 白名单 action 增至 7 个（新增 `stock_basic`：`bs.query_stock_basic(code=...)`）；`src/baostock_provider.js` 能力增至 8 个（+`companyProfile`），`_fetchCompanyProfile(p)` 仅映射 `code`、`short_name`（证券简称）、`listed_date`（ipoDate）；其余 23 字段为 null；无匹配返回空列表；`degraded=true`。`config/data_sources.json` baostock capabilities 增加 `companyProfile`；`config/source_policy.json` 新增 `order.companyProfile=["akshare","baostock"]`（failover-only，不配置 crosscheck）。`npm run data:docs`、`npm run api:docs` 重新生成。
- 实测（只读）：`fetch companyProfile --sources ghost,baostock --params '{"code":"sh600519"}' --json` → **exit 0**（约 14 秒）、source=baostock、rows=1、fallback_used=true、degraded=true；`ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；row `code=sh600519, short_name=贵州茅台, listed_date=2001-08-27, company_name=null, english_name=null, market=null`；fields 26。
- 全量 `healthcheck --write --json`（约 131 秒）→ exit 1：`summary={total:15, multi_source:9, consistent:8, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:5, single_source:1, no_source:0}`；failover_only 5 = sector、valuation、companyProfile[akshare,baostock]、news、aShareSpot；本次 macro 遇 `ecb:ECB_TIMEOUT`、`snb:SNB_NETWORK_ERROR`（partial_failures=1）→ macro 用其余 6 源 overlap 33 / compared 132 / disc 0（无瞬态失败时 8 源 82/328/0）；indexMembership consistent（300/300/600/0）；快照 `reports/healthcheck-20261217T141323-749Z.json`。
- 8766 重启后（PID 172）：`resilience.summary={total:15, crosscheck:9, failover_only:5, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.companyProfile={mode:"failover_only", order_available:["akshare","baostock"], crosscheck_configured:false}`；baostock capabilities 8 个；`latest_healthcheck` 指向新快照（macro consistent 33/132/0、sources_failed=[ecb:ECB_TIMEOUT, snb:SNB_NETWORK_ERROR]；companyProfile failover_only；indexMembership consistent 300/600/0）；`/api/overview` `archive_coverage` 83/83、archive 8837 条 / 93 文件 / v2 8784 / legacy 53 / baostock 341（本轮未写归档）。
- `npm test`：**254/254 通过**（新增 companyProfile 映射测试 + 界面中文化静态断言测试；更新 baostock/sources 能力列表与生成文档）；`api:docs:check`、`data:docs:check` 通过；报告 `reports/round36-schedule-i18n-companyprofile-20261217.md`。
