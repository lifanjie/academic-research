# 清单外新独立源评估（2026-12-21）

> 目的：按 `docs/single-source-backup-mapping-20261221.md` 扩大范围，评估**清单外**（未在 `config/data_sources.json` 启用、未在 `docs/public-source-candidates.json` 登记的）**许可明确的免费独立源**，作为 78 个单源能力的潜在第二源。
> 方法：全网检索 + 逐家抓取条款原文一手核验 + 与本项目 78 个单源能力做映射。
> **本轮仅评估与登记，未接入任何 Provider、未抓取任何数据、未改动 `config/data_sources.json`、未改任何契约字段。**

## 0. 结论先行

**找到 11 个"许可明确"S 级源，但与本项目 78 个 A 股单源能力几乎零交集——本轮没有可立即接入的清单外新源。**

原因不是"找不到免费源"，而是一个结构性矛盾：

| 源的类型 | 许可是否明确 | 能否补 A 股单源能力 |
|---|---|---|
| 境外政府/央行开放数据（SEC/Treasury/BIS/ECB/Fed 等） | ✅ 明确（公共领域/允许脚本化/可再分发） | ❌ 几乎不覆盖——本项目 78 个单源能力是 A 股/中国市场专属，境外源没有对应口径 |
| A 股第三方数据源（腾讯/新浪/同花顺/财联社/中债/交易所官方等） | ❌ 全部为"站点接口个人研究"或"待授权" | ✅ 能覆盖，但许可不满足门禁 |

换句话说：**"许可明确"与"能补 A 股单源"这两个条件，在当前清单外候选里没有交集。** 强行接任何一个，要么违反 `licenses/README.md` 门禁（许可不明），要么给 A 股能力接一个口径对不上的境外源（数据错误）。因此本轮结论是**不接入**，并把证据固化供后续决策。

## 1. 评估口径（三个硬条件）

一个源要被判定为"可接入的清单外新源"，需同时满足：

1. **清单外**：不在 29 个已启用源里，也不在 `public-source-candidates.json` 已登记的 28 个候选里；
2. **数据许可原文明确**：不是只有代码许可（MIT/Apache），而是数据条款明确允许"程序化访问 + 本地缓存/归档 + 本人非商业研究"；
3. **独立风控面**：独立进程 + 独立域名/机构，不是 akshare 家族（共用 bridge 与限流状态）。

## 2. 清单外"许可明确"源（S 级）——但覆盖不了 A 股能力

以下依据来自 `global-stock-data`（Apache-2.0，姊妹项目）逐家实读条款原文的分级表，本轮对 SEC 做了一手核验。它们**许可明确、免 Key、可商用可再分发（部分须注明来源）**，但覆盖的是美股/全球宏观/台股/能源，与本项目能力无对应口径：

| 源 | 许可依据（原文摘录） | 覆盖能力 | 本项目是否有对应能力 |
|---|---|---|---|
| **SEC EDGAR** | "for free" / "allow scripted access"；Fair Access ≤10 req/s，须声明 UA（**本轮一手核验 https://www.sec.gov/developer 确认**） | 美股 Filing / XBRL / Form 4 / 13F | ❌ 无（本项目只有 `usKline`，无美股财报/申报能力） |
| **US Treasury** | 联邦政府公共领域；FiscalData | 美债收益率曲线、国债拍卖、联邦债务 | ❌ 无对应（有 `chinaBondYield`/`chinaUsYield`，是中债口径，不可混用） |
| **CFTC** | 公共领域 | COT 持仓报告 | ❌ 无 |
| **美联储理事会** | "public domain" | H.10 汇率 / H.6 M1·M2 | ⚠️ 仅为 `macro` 的一个序列，macro 已 14 源，无补备份价值 |
| **纽约联储** | "personal or business purposes" / "through an automated process" | SOFR / EFFR / OBFR | ❌ 无 |
| **BIS / ECB** | BIS "unrestricted"；ECB "reused free of charge" | 全球央行政策利率 / 欧元区利率汇率 | ✅ 已在册（`bis`/`ecb` 已启用，参与 macro crosscheck） |
| **EIA（库存）** | EIA 自有数据 "public domain" | 原油/天然气周库存 | ❌ 无（有 `futuresSpot` 但为国内期货，口径不同） |
| **台湾证交所 / 柜买中心** | 政府资料开放授权「不限目的、時間及地域、非專屬、不可撤回、免授權金」 | 台股最新行情 / 本益比 / 月营收 | ❌ 无台股能力 |
| **US BLS / BEA / Census** | 联邦数据公共领域（v1 免 Key 25 次/天；BEA/Census Key 可选） | 美国 CPI / 失业率 / GDP / 人口 | ⚠️ 仅为 macro 序列，macro 已满 |
| **IMF Data / DBnomics** | 免 Key 公开 SDMX | 跨国宏观 | ⚠️ 同上；已在 `public-source-candidates.json` 的 `official_macro_backup_ideas` 登记 |

**判定**：这些源许可质量最高，但**给 A 股能力接境外口径数据会造成数据错误**，且 macro 已有 14 源，不构成"补备份"。全部不接入。

## 3. 能补 A 股单源能力的源——许可全部不满足门禁

以下源出现在 `a-stock-data`（37 源）备用源速查表里，能覆盖本项目单源能力，但**许可原文均不满足"明确允许归档"**：

| 候选源 | 可补的单源能力 | 许可核验结果 | 判定 |
|---|---|---|---|
| **腾讯财经** | `hot`、`boardIndex`、`fundFlow`、板块类 | global-stock-data 定 **C 级**：站点前端接口，仅个人研究；代码 Apache 不覆盖数据 | ❌ 待授权（与 `tencent_finance` 同源，用户已排除） |
| **新浪财经** | `fundFlow`、`researchReport`、`flash`、`finance` 补 | C 级：站点接口，仅个人研究 | ❌ 待授权（与 `sina_finance` 同源，用户已排除） |
| **同花顺热点/行情站** | `limitUp`/`strongPool`、`conceptSummary`、`kline` 带成交额 | C 级；行业板块接口 2026 初加反爬 401 | ❌ 待授权 |
| **财联社** | `limitUp` 涨停池、`flash` 快讯 | 站点接口，条款未核实；旧接口 2026-05 已死 | ❌ 待授权 |
| **上交所/深交所官方** | `lhb` 系列、`marginTrading`/`marginSummary`、`etfShares`/`etfPcf`、`kline` 日线备胎 | 官方公开页面，但 `licenses/sse/TERMS.md`、`szse/TERMS.md` 结论为**待授权** | ❌ 用户 2026-12-21 已决定排除 sse/szse |
| **中债（中国债券信息网）** | `chinaBondYield` | **本轮一手核验**：官网页脚"中央国债登记结算有限责任公司 版权所有 未经允许 请勿转载" | ❌ 明确禁止转载，不能归档 |
| **中国货币网** | `chinaUsYield`、Shibor/FR/FDR/中间价 | 外汇交易中心官方，条款未核实 | ❌ 待授权 |
| **申万研究** | `sectorList`/行业分类变迁 | **本轮一手核验**：申万宏源为商业研究机构，站点无数据许可原文 | ❌ 待授权 |
| **通达信数据中心/官网盘后包** | `blockTrade`、`lhb` 席位备胎、`kline` 全市场日线 | 非官方协议/盘后包，条款未核实 | ❌ 待授权 |
| **天天基金** | `fundHoldings`/`fundHoldingsDetail` | 站点接口，条款未核实 | ❌ 待授权 |
| **国证指数** | `indexWeights`/`indexList`/成分 | 官方公开页面，条款未核实 | ❌ 待授权 |
| **北交所官方** | `quote` 北交所行情 | 官方公开页面，条款未核实 | ❌ 待授权 |

## 4. 明确排除的高风险源（附带证据）

| 源 | 排除依据（原文摘录） |
|---|---|
| **CBOE** | 期权链与波动率指数要求 "approval in advance" + "license agreement" |
| **FINRA** | 条款禁止 "data mining, scraping or harvesting tools"，且声明 "non-commercial use" |
| **Yahoo Finance** | "using any automated means… for any purpose without our express, prior permission" |
| **Nasdaq** | "any process, whether automated or manual, to capture data… for any reason" |
| **HKEX (CCASS)** | 条款明文禁止 robot/bot/spider/scraper，且适用于"不论是否营利" |
| **券商 API**（富途/LongPort/TqSdk） | 需券商账户与行情权限，非公开开放许可源 |
| **investpy / Ashare / pytdx** | 无明确许可证或仓库归档，见 `public-source-candidates.json` |

## 5. 一手核验记录

| 源 | URL | 核验日期 | 关键原文 |
|---|---|---|---|
| SEC EDGAR | https://www.sec.gov/developer | 2026-12-21 | "allows comprehensive access to … EDAR filings"；"Current guidelines limit each user to a total of no more than 10 requests per second, regardless of the number of machines used to submit requests"；"The SEC does not allow 'unclassified' bots or automated tools to crawl the site" |
| 中债 | https://www.chinabond.com.cn/ | 2026-12-21 | "中央国债登记结算有限责任公司 版权所有 未经允许 请勿转载" |
| 申万研究 | https://www.swsresearch.com/ | 2026-12-21 | 站点仅公司简介，无数据许可条款原文 |
| BLS | https://www.bls.gov/developers/api_terms.htm | 2026-12-21 | 页面已迁移（404）；据姊妹项目实读：v1 免 Key 25 次/天，联邦数据公共领域 |
| IMF | https://data.imf.org/terms-of-use | 2026-12-21 | 页面已迁移（404）；据检索：公开 SDMX 免 Key |

## 6. 决策建议

1. **本轮不接入任何清单外新源**——许可明确者不覆盖 A 股能力，覆盖 A 股能力者许可不明/待授权/明确禁止。
2. **不要为凑数给 A 股能力接境外源**——口径不对会造成数据错误，比单点更危险。
3. 若确需降低 78 个 A 股单源风险，只有两条合规路径：
   - **申请书面授权**：交易所官方（sse/szse/北交所/国证）、中债、中国货币网等官方源，须先取得覆盖"程序化访问 + 本地归档"的书面许可并由用户确认（当前用户已决定排除 sse/szse，需重新决策）；
   - **本地派生**：对 `technical`/`buffettIndex`/`equityBondSpread`/`marketValuation`/`indexPe`/`indexPb`/`industryPe`/`highLowStats`/`marketActivity` 等计算型能力，由已归档 `kline`/`quote`/`finance` 本地计算，消除单点且无许可风险（见 `docs/derived-capability-localization-20261221.md` 对可派生范围的核实结论）。
4. 对宏观类（`macro` 已 14 源）无需再加境外源。

## 7. 合规声明

- 本轮所有候选一律保持 `enabled=false`、`authorization=null`，未抓取、未入库。
- 代码许可（Apache/MIT）≠ 数据许可；"公开页面可访问"≠"允许本地归档再分发"。
- 未绕过任何访问控制、限流或授权机制。

---

本报告仅供研究参考，不构成个人投资建议。
