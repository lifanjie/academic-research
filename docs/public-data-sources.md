# 公开数据源调研（2026-12-16）

本文用于收集更多公开数据源信息，供后续筛选、许可确认和 Provider 规划使用。**本文不是法律意见**；许可与使用条件以各官方页面原文为准。2026-12-16 已将其中**世界银行 WDI**、**BIS**、**ECB**、**Eurostat**、**OECD**、**Bank of England** 与 **U.S. Treasury Fiscal Data** 接入并启用（见 [data-sources-worldbank.md](data-sources-worldbank.md)、[data-sources-bis.md](data-sources-bis.md)、[data-sources-ecb.md](data-sources-ecb.md)、[data-sources-eurostat.md](data-sources-eurostat.md)、[data-sources-oecd.md](data-sources-oecd.md)、[data-sources-boe.md](data-sources-boe.md)、[data-sources-treasury.md](data-sources-treasury.md)）；其他候选尚未写入 `config/data_sources.json`，也未启用。

## 1. 现有状态回顾

- 已启用：`synthetic`、`akshare`（AKShare 全部 83 个能力）、`akshare_sina`（AKShare 新浪历史行情备用通道，`quote`/`kline`，同一许可）、`akshare_em`（AKShare 东方财富财务指标备用通道，`finance`，同一许可）、`akshare_csindex`（AKShare 中证指数成分备用通道，`indexConstituent`，仅成员字段，同一许可）、`akshare_news_ths`（AKShare 同花顺新闻备用频道，`news`，仅自动切换不做交叉校验，同一许可）、`akshare_dividend_cninfo`（AKShare 巨潮资讯分红派息备用/交叉校验通道，`dividend`，仅实施方案字段，同一许可）、`akshare_shareholder_cninfo`（AKShare 巨潮资讯股东户数备用通道，`shareholderCount`，单季度 1 条、仅 5 个共同字段有值，同一许可）、`akshare_sector_sina`（AKShare 新浪行业板块备用频道，`sector`，仅自动切换不做交叉校验，同一许可）、`baostock`（BaoStock 证券宝，官方免费 SDK，`quote`/`kline`/`tradeCalendar`/`indexConstituent`（成员级降级）/`finance`（降级），条款记录 `licenses/baostock/TERMS.md`）、`worldbank`（macro）、`bis`（macro）、`ecb`（macro）、`eurostat`（macro）、`oecd`（macro）、`boe`（macro）、`treasury`（macro）、`boc`（macro）、`rba`（macro）、`snb`（macro）、`boj`（macro）、`fed`（macro）、`norges`（macro）。
- 已排除：`tushare`（收费贵，用户 2026-12-16 决定）。
- 待授权（7 个）：东方财富、新浪财经、腾讯财经、国家统计局、中国人民银行、上交所、深交所；2026-12-17 已逐源复核公开条款并将摘录/评估保存到 `licenses/<id>/TERMS.md`（非许可文件），均无允许程序化访问+缓存+归档的开放许可，保持 `authorization=null`、`enabled=false`；`baostock` 已于 2026-12-17 启用（8 个能力）。详见 [data-sources.md](data-sources.md) §7。
- 当前正式归档 7849 条（85 文件；53 legacy + 7796 v2），包含 synthetic、AKShare、World Bank、BIS、ECB、Eurostat、OECD、Bank of England、U.S. Treasury、Bank of Canada、RBA、SNB、BOJ、Federal Reserve Board 与 Norges Bank 真实记录。

## 2. 新增公开数据源候选

### 2.1 国际公开数据源（优先评估）

| 候选源 | 可获取内容/项目能力 | 访问方式 | 许可/使用条件要点（2026-12-16 核对） | 结论 |
|---|---|---|---|---|
| **世界银行开放数据**（World Bank Group） | 宏观/发展指标、跨国对比；可映射 `macro`，或新增跨国家指标能力 | 数据目录、API（World Bank Data API） | 世界银行自身制作的开放数据集默认 **CC BY 4.0**（可复制/修改/分发，须署名）；部分数据集为 ODbL、微数据研究许可或自定义/第三方许可，需逐个数据集确认 | **已接入（2026-12-16，WDI macro）**；见 data-sources-worldbank.md；微数据另有限制 |
| **IMF Data** | 国际金融统计、BOP、WEO、商品价格、汇率等；可映射 `macro` | IMF Data 门户、API | “Data”特别条款允许下载、提取、复制、衍生、发布、分发和使用，须准确署名 IMF；一般条款禁止未经许可的自动化批量下载，另限制 LLM 训练；商业再利用需申请许可 | **需书面确认自动化访问范围**；不宜直接做大规模采集 |
| **OECD Data** | 跨国宏观、贸易、金融等；可映射 `macro` | OECD 数据门户/SDMX API | OECD Terms & Conditions 允许提取、下载、复制、适配、分发、分享、嵌入 OECD Data，须按引用格式署名；部分数据集/第三方可能另有附加限制；本机条款页 403，已核对公开条款与 2024 新闻稿 | **已接入（2026-12-16，CLI macro）**；见 data-sources-oecd.md；API 参数敏感，当前固定 startPeriod=2025-01 |
| **Bank of England Database** | 英国 Bank Rate、金融统计等；可映射 `macro` | Bank of England IADB CSV | Database 数据适用 UK Open Government Licence v3.0；部分汇率数据/序列、SONIA 及第三方材料有例外；本项目仅使用 Bank Rate `IUDBEDR` | **已接入（2026-12-16，Bank Rate macro）**；见 data-sources-boe.md |
| **U.S. Treasury Fiscal Data** | 美国国债平均利率、财政数据等；可映射 `macro` | Treasury Fiscal Data API | 数据可复制、适配、再分发及用于非商业或商业用途；API 无需账号/token；按 as-is 提供 | **已接入（2026-12-16，avg_interest_rates macro）**；见 data-sources-treasury.md |
| **Bank of Canada Valet** | 加拿大汇率、政策利率、隔夜利率等；可映射 `macro` | Bank of Canada Valet API | Terms of Use 允许自由使用/复制/分发，须注明来源并说明是否修改；Valet API 无需注册或访问密钥 | **已接入（2026-12-16，FXUSDCAD/V39079/V122514 macro）**；见 data-sources-boc.md |
| **Reserve Bank of Australia** | 澳洲现金利率等；可映射 `macro` | RBA 统计表 CSV | 多数材料 CC BY 4.0；Cash Rate 另有特别条款（可个人/商业使用，须署名且不得暗示 RBA 认可）；不采用第三方来源列 | **已接入（2026-12-16，Cash Rate Target macro）**；见 data-sources-rba.md |
| **Swiss National Bank** | 瑞士政策利率、汇率等；可映射 `macro` | SNB data portal REST/JSON | SNB 数据可用于非商业目的并须注明来源；商业用途需另行确认；无 API Key | **已接入（2026-12-16，policy rate/USD-CHF macro）**；见 data-sources-snb.md |
| **Bank of Japan** | 日本汇率、利率等；可映射 `macro` | BOJ Time-Series Data Search API | 除商业用途等例外外可复制/转载，须注明来源；商业用途需事先许可；无 API Key | **已接入（2026-12-16，USD/JPY 与 call rate macro）**；见 data-sources-boj.md |
| **Federal Reserve Board** | 美国联邦基金有效利率等；可映射 `macro` | Federal Reserve Board H.15 DDP CSV | Board 网站信息除另有说明外为 public domain，可复制/分发，须注明来源；不得暗示认可 | **已接入（2026-12-16，RIFSPFF_N.M macro）**；见 data-sources-fed.md |
| **Norges Bank** | 挪威汇率等；可映射 `macro` | Norges Bank open data API | NLOD 2.0，须注明来源；API 无需认证 | **已接入（2026-12-16，USD/EUR-NOK macro）**；见 data-sources-norges.md |
| **BIS Statistics** | 国际金融、银行、信贷、利率等统计；可映射 `macro` | BIS Data Portal、SDMX API、批量下载 | 统计使用“unrestricted”，条件是注明 BIS 来源、翻译声明、不得误导或暗示 BIS 背书、商业出版物不额外收费等；API 有单独使用条款 | **已接入（2026-12-16，WS_XRU 汇率 macro）**；见 data-sources-bis.md |
| **ECB Data Portal** | 欧元区汇率、利率、货币、收益率曲线等；可映射 `macro` | ECB Data Portal、SDMX API | ESCB 统计免费复用，须注明来源且不得修改（metadata 也不得修改）；第三方数据需另行许可；不保证连续性 | **已接入（2026-12-16，EXR 汇率 macro）**；见 data-sources-ecb.md |
| **Eurostat** | 欧盟失业率、GDP、HICP、贸易等；可映射 `macro` | Eurostat SDMX 2.1 API | 鼓励免费复用（含商业用途），须注明 Eurostat 来源；修改须说明；微数据/例外另有限制 | **已接入（2026-12-16，une_rt_m 失业率 macro）**；见 data-sources-eurostat.md |
| **FRED（圣路易斯联储）** | 美国及国际宏观序列；可映射 `macro` | 需注册 API Key；FRED API | FRED Services Terms of Use 禁止对 FRED 内容进行存储、缓存或归档（含通过 API），也禁止在数据库/归档中纳入 FRED 内容；第三方序列另有版权限制 | **不适用于本项目本地归档**；不接入（`docs` 保留调研记录） |

### 2.2 中国官方机构与市场基础设施（多为许可待确认）

| 候选源 | 可获取内容/项目能力 | 访问方式 | 许可/使用条件要点（2026-12-16 核对） | 结论 |
|---|---|---|---|---|
| **国家外汇管理局（SAFE）** | 外汇储备、国际收支、跨境资金、汇率等；可映射 `macro`，或新增外汇能力 | 官网数据/统计栏目 | 法律声明：未经特别注明资料版权归 SAFE；媒体、网站、商业机构不得商业性转载，经许可的非商业转载须注明来源；未明确允许程序化批量获取/本地归档 | 候选；**需许可确认** |
| **中国证监会（CSRC）** | 监管统计、市场统计、政策/公告；可映射 `macro`/`news`，或新增监管能力 | 官网“统计信息”等栏目 | 法律声明：网站信息版权属 CSRC；未经许可不得更改、销售或租赁信息；未明确允许自动化采集与缓存 | 候选；**需许可确认** |
| **中国证券登记结算（CSDC）** | 登记结算统计、市场数据；可新增市场统计/结算数据能力 | 官网市场数据栏目 | 法律声明允许非商业目的浏览、下载；未经书面许可不得以出售牟利为目的使用（含电子抓取）；批量/缓存边界未明确 | 候选；**需向 CSDC 确认** |
| **全国中小企业股份转让系统（NEEQ）** | 新三板行情、挂牌公司信息、市场统计；可映射 `quote/kline/finance/lhb` 等，需新增 Provider | 官网 | 法律声明：允许非商业目的浏览、下载；未经书面许可不得以出售牟利为目的使用（含电子抓取）；不保证准确性/完整性 | 候选；**需向 NEEQ 确认** |
| **巨潮资讯网（CNINFO）** | 上市公司公告/披露信息；可新增 `announcement` 能力或映射 `news` | 深交所指定信息披露平台 | 页面免责声明强调信息不担保；未找到明确允许批量抓取、缓存和归档的开放许可；运营方为深交所全资子公司深圳证券信息有限公司 | 候选（直接抓取/公告全文需确认）；2026-12-16 起通过已授权 AKShare 的 `stock_profile_cninfo` 获取公司简况基本资料（非直接抓取，本地非商业使用、不再分发） |
| **中国货币网 / 中国外汇交易中心（CFETS）** | 外汇、货币市场、债券收益率曲线、基准/估值；可映射 `macro`，或新增利率/外汇能力 | 官网信息服务；含“学术机构数据服务”栏目 | 市场数据归交易中心所有；未经书面许可不得复制、传输、存储、使用、发布、加工或产生演绎作品；需按申请/许可流程取得 | 候选；**需申请，可能涉及费用/协议** |
| **中国债券信息网 / 中央结算公司（ChinaBond/CCDC）** | 债券指数、收益率曲线、估值等；可新增债券/利率能力 | 官网/中债指数页面 | 中债指数页面法律说明：使用中债指数数据作为业绩比较基准、开发被动投资产品/ETF/衍生品需向中债估值中心书面申请；更多明细通过授权渠道提供 | 候选；**需书面申请/授权** |
| **上海清算所（SHCH）** | 债券清算、估值、指数等；可新增债券/清算数据能力 | 官网/业务数据栏目 | 法律声明：可基于非商业目的浏览、下载；未经书面许可不得以牟利或其他非法目的使用（含电子抓取、存储、传播等）；不得盗取非公开信息 | 候选；**需许可确认** |
| **上海期货交易所（SHFE）** | 期货行情、市场统计；需新增期货能力 | 官网/行情栏目 | 版权声明：非商业目的可浏览、下载；未经书面许可不得以出售牟利为目的使用（含电子抓取、存储等） | 候选；**需许可确认** |
| **其他期货交易所（DCE/CZCE/CFFEX/INE）** | 期货行情/统计；需新增期货能力 | 各交易所官网 | 同类版权/法律声明需逐家核对；本轮仅对上期所做了原文核对，其他所以“待核对”处理 | 候选池；**不直接启用** |
| **国家公共数据资源登记平台（国家数据局）** | 公共数据资源目录/登记信息，用于发现更多公开数据资源 | 在线平台 | 目前核对到的是登记平台/政策信息，未确认可下载数据的统一开放许可；不能视为已授权数据源 | **发现入口**，暂不作为 Provider |

## 3. 建议的后续优先级

1. **先评估国际开放数据**：世界银行、BIS、ECB 与 Eurostat 已接入；FRED 因条款禁止缓存/归档不接入；IMF 需确认自动化访问，OECD 条款页需人工打开核对。
2. **中国官方/基础设施源逐个取得许可**：SAFE、CSRC、CSDC、NEEQ、CNINFO、CFETS、ChinaBond、SHCH、期货交易所。多数条款允许非商业浏览/下载，但对电子抓取、批量缓存、归档、再分发有额外限制；在 `authorizationRef` 和授权范围明确前不登记为 `open-licensed`。
3. **先做“发现”而非抓取**：用国家公共数据资源登记平台、各机构官网统计/数据栏目建立候选清单，再逐一确认 API/许可/限流。
4. 世界银行、BIS、ECB、Eurostat、OECD 与 Bank of England 已接入；如需更多国际宏观源，可继续评估其他开放源（仍需保存许可并确认）；若坚持中国市场数据，则先向相应机构申请数据服务或书面许可。

## 4. 需要用户确认的事项

- 以上候选中，哪些是你已有权限或可取得许可的源？
- 是否接受“国际宏观源先接入、国内官方源等待授权”的顺序？
- 若需要直接抓取/批量缓存，必须取得相应书面许可或可核验的开放许可条款；否则只能保留在候选清单。

> 仅为学术研究数据整理，不构成投资建议。数据获取与使用须遵守各来源条款；AKShare 数据仅限本人非商业学术研究，不得公开或再分发。

## 5. 第二批调研：AKShare / BaoStock 同类公开源（2026-12-17）

核对方式：PyPI JSON API（版本、license 字段、项目 URL）、GitHub REST API（仓库 license/archived/pushed_at/stars）、仓库 README / LICENSE 原文；机器可读登记见 [`public-source-candidates.json`](public-source-candidates.json)。**下表全部为候选调研结果，未安装、未实调、未登记启用；"可映射能力"为按 README/公开文档的初步判断，需实现时逐字段核对。**

| 候选源（最新版） | 代码许可与活跃度（2026-12-17 核对） | 可映射到本项目的能力（候选） | 访问方式 / 上游来源 | 结论（备份/交叉校验） |
|---|---|---|---|---|
| **BaoStock 证券宝**（PyPI `baostock` 0.9.4） | PyPI 元数据 `BSD License`（含 `License :: OSI Approved :: BSD License` 分类器）；未找到官方 GitHub 仓库；主页 www.baostock.com | `quote`（日线/历史）、`kline`（日/周/月/5/15/30/60 分钟）、`finance`（财务报表）、`tradeCalendar`、`sector`（行业分类）、`indexConstituent`（指数成分） | Python SDK，`bs.login()` 会话；据公开文档免费、无需注册/Token、自营数据服务器；盘后入库（日线约 17:30、分钟线约 20:00） | **最高优先候选**：最贴合 A 股日线/财务备份，且非东财/新浪/腾讯抓取。2026-12-17 浏览器渲染官方免责声明（https://www.baostock.com/disclaimer ）第 5 节：「网站内容（包括文字、图片、代码、设计等）版权归我们所有，未经书面许可不得复制、传播或用于商业用途。」未明确允许程序化批量访问、本地缓存/归档或再分发；代码 BSD 不覆盖数据 → **需向 baostock@163.com 取得书面许可/明确授权后方可接入，当前保持 enabled=false** |
| **efinance**（0.5.9） | MIT（GitHub `Micro-sheep/efinance`，pushed 2026-07-17，4.2k stars）；README 声明「仅供学习交流使用，不得用于商业用途」 | `quote`、`kline`、`finance`、`fundFlow`、`etfSpot`、`convertibleBond`、`indexConstituent`（股票/基金/债券/期货） | Python 库；底层为东方财富等公开接口 | 功能广、较活跃；底层是商业门户数据，代码 MIT 不覆盖数据 → **许可待确认**；东财 push2 有限流风险 |
| **adata**（2.9.5） | Apache-2.0（GitHub `1nchaos/adata`，pushed 2026-10-31，5.5k stars） | `quote`（新浪+腾讯双源）、`kline`、`fundFlow`、`lhb`、`sector`、`indexConstituent`、`dividend`、`shareholderCount` 等 | Python 库；README 称「采用多数据源融合切换」；来源含新浪、腾讯、东方财富、同花顺、百度、深交所等；README 提供代理设置（本项目**不**使用代理绕过限流） | **"自动切换"参考实现**；底层来源多元 → 许可待确认 |
| **qstock**（1.3.8） | MIT（GitHub `tkfy920/qstock`，pushed 2025-03-16，2.0k stars） | `quote`、`kline`、`finance`、`fundFlow`、`sector`、`hot` | Python 库；数据来源于东方财富网、同花顺、新浪财经等 | 活跃度下降（最后 push 2025-03）；许可待确认 |
| **mootdx**（0.11.7） | MIT（GitHub `mootdx/mootdx`，pushed 2024-07-16，2.5k stars）；README 声明只作学习交流、不得用于任何商业目的 | `kline`（日线/分钟线）、`quote`、`finance`（财务文件） | 通达信行情/财务文件读取（非官方协议） | 可评估为 K 线备用通道，但维护停滞（2024-07）、依赖第三方服务器、数据条款不明 → 低优先/需确认 |
| **easyquotation**（0.7.7） | MIT（仓库 LICENSE 原文 MIT；PyPI `license` 字段写 BSD，与仓库不一致，以 LICENSE 原文为准）；GitHub pushed 2026-02-28，5.5k stars | `quote`（新浪/腾讯/集思录实时行情） | Python 库；实时行情 | 可作 `quote` 的轻量第二通道；数据许可（新浪/腾讯）待确认 |
| **CNEquity**（`cnequity` 0.29.0） | Apache-2.0（GitHub `rootSunc/CNEquity`，pushed 2026-12-14，1.2k stars） | 宣称 86 个日更数据集：行情/复权/财报/公告/资金面/龙虎榜/北向/指数行业/宏观等 | 本地 A 股数据湖，`cne sync` 自采集公开数据源（含 Baostock 等适配器）；自托管、免 Token | 新兴项目（2026-12 活跃），理念与本地归档相近；数据依赖上游、条款待确认 → 观察/评估，暂不引入依赖 |
| **pytdx**（1.72） | PyPI license 为空；GitHub `rainx/pytdx` archived=true、license=null、pushed 2020-04-15 | `quote`、`kline` | 通达信协议 | 已归档、无明确许可 → **不推荐** |
| **Ashare**（GitHub 无 PyPI 同名包） | GitHub `mpquant/Ashare` license=null、pushed 2025-12-24 | `quote`、`kline` | 采集腾讯/新浪等公开行情 | 无明确代码许可 → **不推荐** |
| **yfinance**（1.8.0） | Apache-2.0（GitHub 26.2k stars，pushed 2026-12-14） | 美股/港股为主，A 股有限 | Yahoo Finance 接口 | Yahoo 条款未确认允许本地归档/再分发 → **不作为 A 股备份候选** |
| **OpenBB**（5.0.0） | V5 文档称 Apache-2.0（V4 曾 AGPL）；GitHub 迁移至 `openbq-org/OpenBB`，API 识别 NOASSERTION，pushed 2026-11-29 | 平台/聚合框架，不是数据源本身 | 各 provider 插件取数，多需各自 Key/条款 | 仅作框架参考，不构成数据许可 |
| **pandas-datareader**（0.11.1） | PyPI 表达式 BSD-3-Clause；GitHub 识别 NOASSERTION | 多源包装器 | 依赖远端数据源 | 仅包装器；不构成数据许可 |
| **microsoft/qlib** | MIT（GitHub 51k stars，pushed 2026-12-09） | 量化平台框架（数据需自备） | — | 非数据源，不适用 |

- 国际商业 API 免费层（Alpha Vantage、Twelve Data、Finnhub、Polygon.io、EODHD、Tiingo、Marketstack、Nasdaq Data Link）：均需 API Key、免费额度低、条款通常限制缓存/再分发；**本轮未逐家核对条款原文**，不纳入本地归档候选。
- 还可评估的美国官方宏观/监管备份源（未登记、未核对条款原文，需后续保存证据）：U.S. BLS Public Data API、BEA API（需 Key）、Census API、EIA API（需 Key）、CFTC Commitments of Traders、SEC EDGAR APIs（fair access）。

## 6. 官方/机构直连源补充（作为权威校验锚点）

- 已在 `config/data_sources.json` 登记但待授权（7 个）：`eastmoney`（东方财富）、`sina_finance`（新浪财经）、`tencent_finance`（腾讯财经）、`nbs`（国家统计局）、`pbc`（中国人民银行）、`sse`（上交所）、`szse`（深交所）。2026-12-17 条款复核摘录见 `licenses/<id>/TERMS.md` 与 `docs/data-sources.md` §7；`baostock` 已启用（8 个能力），不再属于待授权。
- 建议补充登记评估的官方源（同样在许可确认前不得抓取/启用）：**北京证券交易所（BSE）**（公告/统计/行情）、**中证指数有限公司（CSIndex）**（指数样本/权重/估值）、**中国证券投资基金业协会（AMAC）**（基金公示信息）。交易所/中证指数/巨潮等官方数据适合作为**权威校验锚点**（人工抽查或取得许可后的自动校验），不要未经许可批量抓取。
- 说明：这些官方源与 AKShare 的底层来源有重叠（AKShare 已封装了部分官方接口）；直接接入仍属新的数据使用行为，需要保存许可证据并由用户确认范围后才可启用。

## 7. 落地"互为备份、自动切换 + 交叉校验"的建议

1. **先补齐同能力第二真实源，再谈切换**：当前 `quote`/`kline` 已有 AKShare 腾讯通道（`akshare`）与新浪备用通道（`akshare_sina`）两个真实通道；`finance` 也已有主通道（新浪 `stock_financial_abstract`）与备用通道（东方财富 F10 `akshare_em`，18/28 个通用指标，降级备用）；均属同一 AKShare 许可，2026-12-17 实测交叉校验一致；其余行情/财务类能力仍只有 AKShare 一个真实源（合成样例不算备份）；`macro` 虽有 14 个真实源但指标命名空间/口径不同，不能直接互备。推荐优先顺序（均需许可确认后启用）：
   - **A 级（自营/独立数据服务器）**：BaoStock → `quote`（历史日线）、`kline`、`finance`、`tradeCalendar`、`indexConstituent`、`sector`（行业分类），最适合与 AKShare 做交叉校验；
   - **B 级（门户公开接口抓取，与 AKShare 底层重叠）**：adata（多源融合切换参考）、efinance、easyquotation（实时 `quote`）、qstock；
   - **C 级（谨慎）**：mootdx（通达信协议、维护停滞）、CNEquity（新项目、依赖其上游）；
   - **不推荐**：pytdx（归档）、Ashare（无许可）、yfinance（Yahoo 条款）、商业 API 免费层（未授权、限额度）。
2. **"同源不同通道"先做交叉校验**：AKShare 内已有多个上游通道（腾讯 `stock_zh_a_hist_tx`、新浪 `stock_zh_a_hist_sina` / `stock_zh_a_spot_sina`、东方财富 `stock_zh_a_hist_em` 等）。在已确认的 AKShare 授权范围内，可以把不同上游接口做成同一许可下的备选通道——2026-12-17 已把 `stock_zh_a_hist_sina` 实现为 `akshare_sina`（`quote`/`kline`），排在 `akshare`（腾讯）之后用于自动切换与交叉校验，实测 quote/kline 一致；注意东财 push2 已出现临时限流，不得重试刷请求。
3. **口径治理先于比较**：复权（qfq/hfq/不复权）、单位（手/股、元/万元、%）、报告期口径（累计 vs 单季）、指数/指标命名空间（macro）必须映射/换算后再比较；差异显式报告（conflicts / discrepancies），不静默覆盖。`config/source_policy.json` 目前只为 `quote`、`kline`、`finance`、`tradeCalendar`、`fundFlow`、`sector`、`indexConstituent` 配置候选顺序，`macro` 未配置（待指标等价映射）。
4. **机制已落地（只读）**：`src/source_router.js` 提供 `fetchWithFailover`（按顺序尝试、失败自动切换、记录 attempts、`INVALID_PARAM` 不切换）与 `crossCheck`（≥2 源按主键对齐、逐字段容差比较、输出差异）；策略在 `config/source_policy.json`；CLI 只读命令 `node tools/academic_data_ops.js fetch <capability>`、`crosscheck <capability>`；详见 [`source-resilience.md`](source-resilience.md)。2026-12-17 已启用 `akshare_sina` 备用通道并对 `quote`/`kline` 配置 `order`/`crosscheck`，真实小流量交叉校验一致（`quote` 24 字段、`kline` 35 字段均 0 差异）；同日启用 `akshare_em` 财务指标备用通道并对 `finance` 配置 `order`/`crosscheck`，实测 36 键 144 字段 0 差异（`akshare_em` 为 18/28 指标降级备用）；2026-12-17 另提供 opt-in 的 `aggregate <capability> --failover`：按 `source_policy.order` 自动切换并只归档实际成功源记录（全失败不写、attempts 入日志）；默认 `aggregate` 行为不变。
5. **下一步（需用户/许可确认）**：确认哪些候选源的数据许可可用（尤其 BaoStock、adata、efinance、easyquotation）；确认后按"保存许可原文 → 登记 config → 实现 Provider/通道 → 离线测试 → 小流量 crosscheck 验证口径 → 纳入 order/crosscheck → 才能聚合"的流程逐个接入。

## 8. 第三批：AKShare 生态 / 量化框架 / 券商 SDK 等补充候选（2026-12-17 核对）

核对方式：PyPI JSON API、GitHub REST API（license/archived/pushed_at/stars）。机器可读登记见 [`public-source-candidates.json`](public-source-candidates.json) 的 `batch3_supplementary_tools`。

| 候选（最新版） | 代码许可与活跃度 | 定位 / 能否作为数据备份 | 结论 |
|---|---|---|---|
| **pywencai**（0.13.1） | MIT（GitHub `zsrl/pywencai`，pushed 2025-05-07，905 stars） | 同花顺问财自然语言选股，依赖问财页面/登录态；非标准历史行情接口 | 不作 quote/kline 历史备份；仅题材/选股类补充参考，数据条款待确认 |
| **Hikyuu**（3.0.3） | GitHub `fasiondog/hikyuu` 识别 Apache-2.0（PyPI `license` 字段标 MIT，以仓库 LICENSE 为准），pushed 2026-12-16，3832 stars | 量化回测/交易框架，数据需自行导入/下载 | 框架，非独立数据源 |
| **qteasy**（2.6.5） | BSD-3-Clause（`shepherdpp/qteasy`，pushed 2026-11-15，159 stars） | 量化工具包，数据经由 tushare/akshare 等适配器 | 框架/适配器；上游条款各自适用 |
| **天勤 TqSdk**（3.10.6） | Apache-2.0（`shinnytech/tqsdk-python`，pushed 2026-11-25，5194 stars） | 期货/期权实时行情、历史数据与交易；需天勤账户 | 以期货为主，不覆盖 A 股现货；不纳入 A 股备份 |
| **富途 OpenAPI**（`futu-api` 10.13.7308） | Apache-2.0（`FutunnOpen/py-futu-api`，pushed 2026-04-01，1336 stars） | 券商 OpenAPI，需富途账户/OpenD 网关与行情权限 | 非公开开放许可；不纳入 |
| **LongPort OpenAPI**（`longport` 5.0.0） | Apache-2.0（`longportapp/openapi`，pushed 2026-11-26） | 券商 OpenAPI，需 LongPort 账户与行情权限 | 不纳入 |
| **investpy**（1.0.8） | MIT（`alvarobartt/investpy`，pushed 2026-04-13，1873 stars） | Investing.com 数据抓取，国际市场为主 | A 股覆盖有限、条款不清 → 不推荐 |
| **AKTools**（0.1.14） | MIT（`akfamily/aktools`，pushed 2026-12-16，1604 stars） | 把 AKShare 接口封装为 HTTP API / MCP server | 同 AKShare 数据/许可；只是访问层，不是独立数据源（不增加备份独立性） |
| **AKQuant**（0.4.28） | MIT（`akfamily/akquant`，pushed 2026-12-16，2712 stars） | AKShare 生态推荐的高性能量化研究/回测框架（Rust+Python） | 框架，非数据源 |

说明：Wind、Choice、iFinD、JoinQuant（JQData）、RiceQuant（RQData）、Tushare Pro（已排除）、CSMAR、CNRDS、WRDS、Bloomberg、Refinitiv/LSEG、FactSet 等为商业或机构订阅源，**非免费公开源**；除已排除的 Tushare 外未纳入本项目备份候选（如需使用须单独立项与授权）。

## 9. BaoStock 官方免责声明核对与公开源决策地图（2026-12-17）

### 9.1 BaoStock 官方免责声明（浏览器渲染 <https://www.baostock.com/disclaimer> 核对原文）

- 第 1 节 网站内容责任：「本网站提供的信息仅供参考，不构成任何形式的投资、法律或专业建议，亦不作出任何承诺。」「网站内容可能包含错误、遗漏或过时信息……」
- 第 3 节 服务可用性：「我们尽力确保网站正常运行，但不保证服务绝对无中断、无错误或完全符合用户需求。」
- 第 5 节 知识产权：「网站内容（包括文字、图片、代码、设计等）版权归我们所有，未经书面许可不得复制、传播或用于商业用途。」「第三方知识产权内容由其各自所有者负责……」
- 第 8 节 联系方式：邮箱 `baostock@163.com`。
- **更正（2026-12-17）**：[官方平台介绍](https://www.baostock.com/mainContent?file=home.md) 明确免费、无需注册，提供 Python API；[A 股 K 线示例](https://www.baostock.com/mainContent?file=stockKData.md) 演示将结果保存到本地 CSV。第 5 节不能直接推导出普通 SDK 查询须事先取得书面许可。项目待核实的是长期自动归档的许可范围，非免费查询资格。
- [访问限制](https://www.baostock.com/blacklist)：每日 API 请求总量上限 50,000 次，不支持并发；触发限制后 IP 自动列入黑名单。登录错误 `10001011` 时停止调用，通过官方 QQ 群联系管理员，按要求提供公网 IP。项目接入时应跨进程串行、共享配额、遇限制停用并切换其他来源；这些为设计要求，尚未实现。

### 9.2 公开源决策地图（简表）

| 状态 | 来源 | 说明 |
|---|---|---|
| 已启用（真实，可互为备份） | `akshare`（腾讯通道，83 个能力）、`akshare_sina`（新浪历史行情通道，`quote`/`kline`）、`akshare_em`（东方财富财务指标通道，`finance`，18/28 通用指标）、`akshare_csindex`（中证指数成分通道，`indexConstituent`，仅成员字段）、`akshare_news_ths`（同花顺新闻备用频道，`news`，仅自动切换）、`akshare_dividend_cninfo`（巨潮资讯分红派息通道，`dividend`，仅实施方案字段的降级备用/交叉校验）、`akshare_shareholder_cninfo`（巨潮资讯股东户数通道，`shareholderCount`，单季度 1 条、仅 5 个共同字段有值的降级备用）、`akshare_sector_sina`（新浪行业板块备用频道，`sector`，仅自动切换、无主力资金） | 同一 AKShare 许可；`quote`/`kline` 已完成自动切换 + 交叉校验（2026-12-17 实测一致）；`finance` 已完成交叉校验（36 键 144 字段 0 差异，akshare 54 行 vs akshare_em 36 行）；`indexConstituent` 成员交叉校验发现真实差异（216/300 重叠、各 84 只单边、4 处名称格式差异 → `consistent=false`，已显式报告）；`aggregate --failover` 为 opt-in 容灾聚合 |
| 已启用（独立第三方） | `baostock`（BaoStock 证券宝，官方免费 SDK） | `quote`/`kline`/`tradeCalendar`/`indexConstituent`（成员级降级，仅 index_code/code/name）/`finance`（降级，4 指标）；三源/双源交叉校验一致；finance 三源一致（76 键/304 字段）；指数名单与中证官网 300/300 一致（仅 1 处名称空格差异）；串行 + 默认每日预算 40,000（官方上限 50,000）+ 黑名单停用保护；条款/限制记录 `licenses/baostock/TERMS.md`；2026-12-17 启用 |
| 已启用（官方宏观） | worldbank、bis、ecb、eurostat、oecd、boe、treasury、boc、rba、snb、boj、fed、norges | 均单 `macro` 能力；指标命名空间/口径不同，尚未做跨源等价映射 |
| 已登记待授权 | eastmoney、sina_finance、tencent_finance、nbs、pbc、sse、szse | `authorization=null`、`enabled=false`；需许可证据 + 用户确认 |
| 同类库候选（待许可/待确认） | efinance、adata、qstock、mootdx、easyquotation、CNEquity、pywencai | 代码许可 MIT/Apache/BSD 不覆盖底层商业门户/第三方服务器/券商数据；不满足 open-licensed 证据前不接入 |
| 不推荐/不适用 | pytdx（归档无许可）、Ashare（无许可）、yfinance（Yahoo 条款）、OpenBB/pandas-datareader/qlib/Hikyuu/qteasy/akquant（框架/包装器，无数据许可）、TqSdk（期货）、futu-api/longport（券商账户）、investpy（条款不清） | 见第 5、8 节 |
| 商业/机构订阅（不纳入） | Wind、Choice、iFinD、JQData、RQData、Tushare Pro（已排除）、CSMAR、CNRDS、WRDS、Bloomberg、LSEG/Refinitiv、FactSet 等 | 非免费公开源；需单独订阅与授权 |

## 9. 2026-12-17 待授权源条款复核更新

对 7 个待授权源（`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`）逐源读取公开条款并保存摘录/评估到 `licenses/<id>/TERMS.md`（非许可文件）。结论：均未发现允许「程序化访问 + 本地缓存 + 归档」的开放许可；`nbs`（国家统计局）有「用户可以在本网站下载和使用国家统计局发布的统计数据」的正面条款并要求署名/遵守排除项，是**优先待用户确认**的候选；其余 6 个需书面授权或官方开放 API。详细逐源条款要点、解锁条件见 [data-sources.md](data-sources.md) §7；`config/data_sources.json` 的 `blockers`/`notes` 已同步，`tencent_finance.terms_url` 已补为腾讯规则页地址。7 源保持 `authorization=null`、`enabled=false`，未调用任何数据接口、未写归档。

> 仅为学术研究数据整理，不构成投资建议。候选清单不等于授权；不得绕过验证码/限流/访问控制。
