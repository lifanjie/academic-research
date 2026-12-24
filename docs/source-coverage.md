# 数据源覆盖总览（2026-12-16，2026-12-17 更新；2026-12-21 排除决定）

本页汇总当前配置、启用状态、归档计数与许可证入口，便于快速核对“有哪些源、哪些能力、哪些还没拿到授权”。运行状态以 `node tools/academic_data_ops.js sources --json` 与 `data/manifest.json` 为准；本页数据为 2026-12-17 更新的快照（已新增 `indexMembership` 官方指数成分名单能力并归档 300 条；归档条数以 `data/manifest.json` 为准）。

> **2026-12-21 用户决定：排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源。** 当前 `sources --json`：total **37** / enabled **29** / pending_authorization **0** / blocked **0** / excluded **8**（`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`、`tushare`）/ requested_external **36**。上述 7 个原待授权源现均为 `excluded=true`、`enabled=false`、`authorization=null`，不再申请、不实现 Provider、不抓取。以下除本注、总览和 §4 外为历史快照，未逐项重写。

## 1. 总览

- 配置来源：**37** 个（含 `synthetic`、外部来源 36 个）
- 已启用：**29** 个（`synthetic` + 28 个外部来源）
- 待授权：**0** 个
- 已排除：**8** 个（`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`、`tushare`）
- 归档：**9827** 条（116 个文件；53 legacy + 9774 v2；open-licensed 9659 / synthetic 168；dup 2722；第 60 轮 `aggregate finance --source baostock --params '{"code":"sh600519"}'` 追加 30 条（batch-20261217T182421341Z-b01712cd；8 指标新增 asset_turnover/equity_multiplier；baostock finance 归档 66 = 14+22+30，latest 30；+22 条旧键快照 → dup 2680→2702；baostock 总 443、finance/2026-12-17.jsonl total 284）；第 59 轮追加 22 条（batch-20261217T181448053Z-48c20be8；dupp 2666→2680）；第 58 轮经 `aggregate --source ... --params` 追加全部备份频道快照 +475 条：akshare_sina 10、baostock +44（valuation 30 + finance 14 → 391）、akshare_em 72、akshare_dividend_cninfo 8、akshare_shareholder_cninfo 1、akshare_csindex 300、akshare_sector_sina 20、akshare_news_ths 20；27 个已启用外部来源全部有归档记录；18 个 crosscheck 能力均有 ≥2 个 open-licensed 归档来源；statcan 24、akshare_announcement_cninfo 6、easyquotation 1、akshare_topshareholders_sina 10、akshare_lhb_sina 71、baostock 347（其中 suspension 3、earningsForecast 1、earningsExpress 1、companyProfile 1）；2026-12-17 第 57 轮经 `aggregate --source ... --params` 追加 easyquotation aShareSpot 1 条（sh600519，batch-20261217T180137857Z-d7673d16）与巨潮公告 3 条（sz000039 2026-12-16，batch-20261217T180140301Z-b724958a）→ 8955 条 / 101 文件 / v2 8902 / open-licensed 8787 / dup 2666 不变；2026-12-17 第 47 轮 baostock companyProfile 降级备份新增 industry（query_stock_industry，去证监会行业代码前缀；bridge 新 action stock_industry 9→10）并经 `aggregate companyProfile --source baostock` 追加 1 条（sh600519，industry=酒、饮料和精制茶制造业）；此前第 46 轮 earningsExpress 1 条、第 45 轮 earningsForecast 1 条、第 44 轮 suspension 3 条、第 43 轮龙虎榜备用 71 条、第 42 轮十大股东备用 10 条、第 41 轮公告备用 3 条、第 40 轮 Statistics Canada 24 条、第 34 轮 indexMembership 300 条）
- 数据能力：**96** 个（`quote`、`kline`、`hot`、`finance`、`sector`、`fundFlow`、`lhb`、`news`、`macro`、`tradeCalendar`、`technical`、`shareholderCount`、`topShareholders`、`dividend`、`suspension`、`indexConstituent`、`buyback`、`blockTrade`、`limitUp`、`brokenBoard`、`restrictedRelease`、`ipoReview`、`lhbAgency`、`lhbActiveSeats`、`lhbSeats`、`lhbSeatRank`、`researchReport`、`chinaBondYield`、`chinaUsYield`、`lhbStockStats`、`lhbTraderStats`、`announcement`、`limitDown`、`strongPool`、`previousLimitUp`、`companyProfile`、`businessComposition`、`etfSpot`、`convertibleBond`、`convertibleBondTerms`、`shareCapital`、`valuation`、`controllerHoldings`、`aShareSpot`、`conceptSummary`、`boardIndex`、`earningsForecast`、`disclosureSchedule`、`earningsExpress`、`earningsReport`、`equityPledge`、`equityPledgeDetail`、`managementHoldings`、`managementHoldingsBse`、`managementHoldingsThs`、`institutionalResearch`、`institutionalResearchDetail`、`marginTrading`、`marginSummary`、`northboundFlow`、`southboundFlow`、`northboundHoldings`、`northboundHoldingsDetail`、`etfShares`、`indexWeights`、`indexMembership`、`newIpo`、`southboundStockStats`、`marketActivity`、`highLowStats`、`marketValuation`、`marketPb`、`indexPe`、`indexPb`、`marketDividendYield`、`institutionRatings`、`profitForecast`、`profitForecastNet`、`esgRating`、`fundHoldings`、`fundHoldingsDetail`、`buffettIndex`、`equityBondSpread`）
- 测试基线：`npm test` **326/326 通过**（2026-12-19）

## 2. 已启用来源

| 来源 | 能力 | 归档条数 | 授权（许可文件） | 说明 |
|---|---|---:|---|---|
| `synthetic` / `synthetic_b` | 全部 96 个 | 168 | synthetic（样例，不是真实数据） | 合成样例；`data_status=sample` |
| `akshare` | 全部 92 个 | 5275 | AKShare 1.20.81（`licenses/akshare/LICENSE.md`） | 仅限本人非商业学术研究；不得公开/再分发；hot 20 条、fundFlow 3 条（2026-12-17 限流冷却恢复后补齐，90 个能力有真实记录；industryPe、financeSheet、etfPcf、financeIndicator、etfThsSpot、financeKeyIndicator 尚无归档记录）；macro 46 个指标；finance 42 个指标；tradeCalendar 31 条；technical 5 条（25 项派生指标）；shareholderCount 8 条；topShareholders 20 条；dividend 8 条；suspension 6 条；indexConstituent 300 条；buyback 10 条；blockTrade 20 条；limitUp 33 条；brokenBoard 18 条；restrictedRelease 4 条；ipoReview 20 条；lhbAgency 100 条；lhbActiveSeats 100 条；lhbSeats 10 条；lhbSeatRank 20 条；researchReport 20 条；chinaBondYield 66 条；chinaUsYield 22 条；lhbStockStats 20 条；lhbTraderStats 20 条；announcement 100 条（两批各 50，含排序修正前后）；limitDown 25 条；strongPool 97 条；previousLimitUp 40 条；companyProfile 1 条；businessComposition 4 条；etfSpot 50 条；convertibleBond 50 条；convertibleBondTerms 50 条；shareCapital 20 条；valuation 30 条；controllerHoldings 100 条（两批各 50，第二批修正控制类型空值）；aShareSpot 50 条；conceptSummary 50 条；boardIndex 30 条；earningsForecast 50 条；disclosureSchedule 50 条；earningsExpress 12 条；earningsReport 50 条；equityPledge 30 条；equityPledgeDetail 30 条；managementHoldings 33 条；managementHoldingsBse 8 条；managementHoldingsThs 50 条；institutionalResearch 50 条；institutionalResearchDetail 50 条；marginTrading 50 条；marginSummary 11 条；northboundFlow 50 条；southboundFlow 50 条；northboundHoldings 50 条；northboundHoldingsDetail 50 条；etfShares 50 条；indexWeights 50 条；newIpo 50 条；southboundStockStats 50 条；marketActivity 1 条；highLowStats 50 条；marketValuation 50 条；marketPb 50 条；indexPe 50 条；indexPb 50 条；marketDividendYield 50 条；institutionRatings 50 条；profitForecast 3 条；profitForecastNet 3 条；esgRating 50 条；fundHoldings 50 条；fundHoldingsDetail 7 条；buffettIndex 50 条；equityBondSpread 50 条 |
| `akshare_sina` | `quote`、`kline`（备用通道） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 新浪 `stock_zh_a_hist_sina`；与 `akshare` 腾讯通道自动切换/交叉校验；仅小流量按需调用 |
| `akshare_em` | `finance`（备用通道） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 东方财富 F10 `stock_financial_analysis_indicator_em`；与主通道口径一致的 18 个通用指标；用于 finance 自动切换/交叉校验；东财域受冷却约束 |
| `akshare_csindex` | `indexConstituent`（成员级备用通道） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 中证指数官网 `index_stock_cons_csindex`；仅 index_code/code/name（快照字段 null）；与主通道成员交叉校验：216/300 重叠、各 84 只单边、4 处名称格式差异 → 真实差异显式报告 |
| `akshare_news_ths` | `news`（备用频道，failover-only） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 同花顺 `stock_news_global_ths`；与东财快讯条目不同，仅 order 自动切换、不配置 crosscheck；healthcheck 报 failover_only |
| `akshare_dividend_cninfo` | `dividend`（备用/交叉校验通道，降级） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 巨潮资讯 `stock_dividend_cninfo`；仅实施方案字段有值、其余 null；与主通道按 fields.dividend 比较 7 字段（实测 6 键/42 字段一致）；`report_period` 由「报告时间」解析为期末日期 |
| `akshare_shareholder_cninfo` | `shareholderCount`（备用/交叉校验通道，降级） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 巨潮资讯 `stock_hold_num_cninfo`；按 date 取全市场后过滤个股，缺省最近季度末、每次 1 条；仅本期/上期股东人数、股东人数增幅、本期人均持股数量有值、其余 null；`fields.shareholderCount` 5 字段 + 舍入容差（实测 1 键/5 字段一致） |
| `akshare_sector_sina` | `sector`（备用频道，failover-only） | —（暂无归档） | AKShare 1.20.81 同一许可（`licenses/akshare/LICENSE.md`） | 新浪行业 `stock_sector_spot`（49 个板块）；code=新浪 label、分类与同花顺不同；无主力资金/涨跌家数（null）；仅 order 自动切换、不配置 crosscheck；healthcheck 报 failover_only |
| `baostock` | `quote`、`kline`、`tradeCalendar`、`indexConstituent`（成员级降级）、`indexMembership`（成员级降级备份，参与交叉校验，第 31/32 轮）、`companyProfile`（降级 failover-only 备份：仅证券简称/上市日期，第 36 轮新增）、`valuation`（降级 failover-only 备份：市盈率(TTM)/市净率，第 33 轮新增）、`finance`（降级） | 41 | BaoStock 官方公开说明摘录 + 项目使用边界（`licenses/baostock/TERMS.md`） | 证券宝（BaoStock）SDK 0.9.3；官方免费 API、每日上限 50,000 次、不支持并发；项目串行 + 最小间隔 1000ms + 每日预算默认 40,000 + 黑名单 fail-closed；quote 不复权日线（volume 股→手）、kline 前复权日线 + 周/月本地聚合、tradeCalendar 全年日历标记；已归档 41 条（quote 5 / kline 5 / tradeCalendar 31） |
| `easyquotation` | `aShareSpot`（仅指定 code 的 failover-only 备用） | —（暂无归档） | easyquotation 0.7.7 MIT（`licenses/easyquotation/LICENSE.md`）+ 用户非商业研究/本地缓存归档确认 | 腾讯实时快照源；volume 股、amount 元、ticktime HH:MM:SS；`order.aShareSpot=["akshare","easyquotation"]` 不配置 crosscheck；实测全市场模式对指数/个股同码有键冲突 → 仅支持指定 code 查询 |
| `worldbank` | macro | 770 | CC BY 4.0（`licenses/worldbank/LICENSE.md`） | 15 个 WDI 指标 × 默认五国（CHN/USA/JPN/DEU/IND）；须署名 |
| `bis` | macro | 948 | BIS（`licenses/bis/LICENSE.md`） | 汇率（E 与 A 双口径，含 NO）/政策利率（含 CA）/长期 CPI；须注明 BIS 来源 |
| `ecb` | macro | 276 | ECB（`licenses/ecb/LICENSE.md`） | EXR 汇率 + FM 政策利率；须署名 |
| `eurostat` | macro | 480 | Eurostat（`licenses/eurostat/LICENSE.md`） | 失业率/GDP/HICP；须注明 Eurostat 来源 |
| `oecd` | macro | 300 | OECD（`licenses/oecd/LICENSE.md`） | CLI 复合领先指标，17 个地区有数据；须署名 |
| `boe` | macro | 24 | UK OGL v3（`licenses/boe/LICENSE.md`） | Bank Rate `IUDBEDR` 与 SONIA `IUDSOIA`；不使用被排除的汇率序列 |
| `treasury` | macro | 456 | Treasury Fiscal Data（`licenses/treasury/LICENSE.md`） | avg_interest_rates/debt_to_penny/每日 3M·2Y·10Y 收益率/4W·13W·26W 国库券利率 |
| `boc` | macro | 36 | Bank of Canada（`licenses/boc/LICENSE.md`） | FXUSDCAD/V39079/V122514 |
| `rba` | macro | 12 | RBA（`licenses/rba/LICENSE.md`） | F1.1 Cash Rate Target；须署名且不得暗示 RBA 认可 |
| `snb` | macro | 24 | SNB（`licenses/snb/LICENSE.md`） | policy rate 与 USD/CHF；仅限非商业用途 |
| `boj` | macro | 24 | BOJ（`licenses/boj/LICENSE.md`） | USD/JPY 即期与无担保隔夜拆借利率；须注明来源 |
| `fed` | macro | 12 | Federal Reserve Board public domain（`licenses/fed/LICENSE.md`） | H.15 月度平均联邦基金有效利率 `RIFSPFF_N.M`；须注明来源 |
| `norges` | macro | 24 | NLOD 2.0（`licenses/norges/LICENSE.md`） | USD/NOK 与 EUR/NOK 即期；须注明来源 |

## 3. 能力覆盖

| capability | 已启用 Provider |
|---|---|
| `quote` | `synthetic`、`akshare`、`akshare_sina`、`baostock` |
| `kline` | `synthetic`、`akshare`、`akshare_sina`、`baostock` |
| `hot` | `synthetic`、`akshare` |
| `finance` | `synthetic`、`akshare`、`akshare_em` |
| `sector` | `synthetic`、`akshare`、`akshare_sector_sina` |
| `fundFlow` | `synthetic`、`akshare` |
| `lhb` | `synthetic`、`akshare` |
| `news` | `synthetic`、`akshare`、`akshare_news_ths` |
| `macro` | `synthetic`、`akshare`、`worldbank`、`bis`、`ecb`、`eurostat`、`oecd`、`boe`、`treasury`、`boc`、`rba`、`snb`、`boj`、`fed`、`norges` |
| `tradeCalendar` | `synthetic`、`akshare`、`baostock` |
| `technical` | `synthetic`、`akshare` |
| `shareholderCount` | `synthetic`、`akshare`、`akshare_shareholder_cninfo` |
| `topShareholders` | `synthetic`、`akshare` |
| `dividend` | `synthetic`、`akshare`、`akshare_dividend_cninfo` |
| `suspension` | `synthetic`、`akshare` |
| `indexConstituent` | `synthetic`、`akshare`、`akshare_csindex`、`baostock` |
| `buyback` | `synthetic`、`akshare` |
| `blockTrade` | `synthetic`、`akshare` |
| `limitUp` | `synthetic`、`akshare` |
| `brokenBoard` | `synthetic`、`akshare` |
| `restrictedRelease` | `synthetic`、`akshare` |
| `ipoReview` | `synthetic`、`akshare` |
| `lhbAgency` | `synthetic`、`akshare` |
| `lhbActiveSeats` | `synthetic`、`akshare` |
| `lhbSeats` | `synthetic`、`akshare` |
| `lhbSeatRank` | `synthetic`、`akshare` |
| `researchReport` | `synthetic`、`akshare` |
| `chinaBondYield` | `synthetic`、`akshare` |
| `chinaUsYield` | `synthetic`、`akshare` |
| `lhbStockStats` | `synthetic`、`akshare` |
| `lhbTraderStats` | `synthetic`、`akshare` |
| `announcement` | `synthetic`、`akshare` |
| `limitDown` | `synthetic`、`akshare` |
| `strongPool` | `synthetic`、`akshare` |
| `previousLimitUp` | `synthetic`、`akshare` |
| `companyProfile` | `synthetic`、`akshare` |
| `businessComposition` | `synthetic`、`akshare` |
| `etfSpot` | `synthetic`、`akshare` |
| `convertibleBond` | `synthetic`、`akshare` |
| `convertibleBondTerms` | `synthetic`、`akshare` |
| `shareCapital` | `synthetic`、`akshare` |
| `valuation` | `synthetic`、`akshare` |
| `controllerHoldings` | `synthetic`、`akshare` |
| `aShareSpot` | `synthetic`、`akshare`、`easyquotation`（仅指定 code 的 failover-only 备用） |
| `conceptSummary` | `synthetic`、`akshare` |
| `boardIndex` | `synthetic`、`akshare` |
| `earningsForecast` | `synthetic`、`akshare` |
| `disclosureSchedule` | `synthetic`、`akshare` |
| `earningsExpress` | `synthetic`、`akshare` |
| `earningsReport` | `synthetic`、`akshare` |
| `equityPledge` | `synthetic`、`akshare` |
| `equityPledgeDetail` | `synthetic`、`akshare` |
| `managementHoldings` | `synthetic`、`akshare` |
| `managementHoldingsBse` | `synthetic`、`akshare` |
| `managementHoldingsThs` | `synthetic`、`akshare` |
| `institutionalResearch` | `synthetic`、`akshare` |
| `institutionalResearchDetail` | `synthetic`、`akshare` |
| `marginTrading` | `synthetic`、`akshare` |
| `marginSummary` | `synthetic`、`akshare` |
| `northboundFlow` | `synthetic`、`akshare` |
| `southboundFlow` | `synthetic`、`akshare` |
| `northboundHoldings` | `synthetic`、`akshare` |
| `northboundHoldingsDetail` | `synthetic`、`akshare` |
| `etfShares` | `synthetic`、`akshare` |
| `indexWeights` | `synthetic`、`akshare` |
| `indexMembership` | `synthetic`、`akshare`（300 条，2026-12-16 官方名单已归档） |
| `newIpo` | `synthetic`、`akshare` |
| `southboundStockStats` | `synthetic`、`akshare` |
| `marketActivity` | `synthetic`、`akshare` |
| `highLowStats` | `synthetic`、`akshare` |
| `marketValuation` | `synthetic`、`akshare` |
| `marketPb` | `synthetic`、`akshare` |
| `indexPe` | `synthetic`、`akshare` |
| `indexPb` | `synthetic`、`akshare` |
| `marketDividendYield` | `synthetic`、`akshare` |
| `institutionRatings` | `synthetic`、`akshare` |
| `profitForecast` | `synthetic`、`akshare` |
| `profitForecastNet` | `synthetic`、`akshare` |
| `esgRating` | `synthetic`、`akshare` |
| `fundHoldings` | `synthetic`、`akshare` |
| `fundHoldingsDetail` | `synthetic`、`akshare` |
| `buffettIndex` | `synthetic`、`akshare` |
| `equityBondSpread` | `synthetic`、`akshare` |

> 注（2026-12-17 第 27 轮更新）：`hot`（20 条）与 `fundFlow`（3 条）的 AKShare 真实记录此前因东方财富 push2 限流未取到，归档中一度只有 synthetic 记录；等限流冷却到期（`logs/akshare_rate_limit.json` 中 `until` 已过期）后经受控 CLI `aggregate hot --source akshare` / `aggregate fundFlow --source akshare` 各一次成功写入，未绕过限流。至此 **90/90 个能力均有 open-licensed 真实记录**（仅 synthetic 的能力 0 个）。

## 4. 已排除（2026-12-21 更新）

| 来源 | 状态 | 说明 |
|---|---|---|
| `eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`（7 个） | `excluded=true`、`enabled=false`、`authorization=null` | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源；保留历史 `TERMS.md` 与 `blockers` 供审计，不实现 Provider、不申请、不抓取、不入库 |
| `tushare` | `excluded=true`、`enabled=false`、`authorization=open-licensed`（历史） | 用户 2026-12-16 明确排除（收费贵）；不再请求 token |

## 5. 未登记 / 暂不可接入候选

- **FRED**：条款限制通过 API 缓存/归档，不接入（见 `docs/public-data-sources.md`）。
- **IMF**：自动化/批量访问需书面确认，暂不接入。
- **BLS**：公开 API 探测返回 403，暂不接入。
- **RBNZ**：站点探测返回 403，暂不接入。
- 其他来源见 `docs/public-data-sources.md`。

## 6. 核验命令

```powershell
node tools/academic_data_ops.js sources --json
node tools/academic_data_ops.js check
node tools/academic_data_ops.js sources
npm test
```
