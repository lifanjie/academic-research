# 数据源覆盖总览（自动生成）

> 由 `node tools/generate_coverage_docs.js` 从 `config/data_sources.json`、`config/source_policy.json`、`config/realtime_policy.json` 与许可文件检查生成；**请勿手改**。
> 运行态（归档计数、provider 加载、限流/冷却、最新健康）以 `node tools/academic_data_ops.js sources --json`、`status --json` 与 `check --json` 为准；本页不写入易过期的归档数字。

- 来源配置版本：v1；配置更新：2026-12-24；覆盖台账更新：2026-12-25
- 合计 44：enabled **36** / pending_authorization 0 / blocked 0 / excluded 8（外部源 43 个）
- 合规规则：归档只接受 `synthetic` 或 `open-licensed`（非空 `authorization_ref` 指向 `licenses/` 文件）；未确认许可不启用，已排除源不申请、不抓取、不重新启用。

## 1. 已启用来源

| id | 名称 | kind | authorization | 许可文件 | 配置能力数 | 说明 |
|---|---|---|---|---|---:|---|
| `imf` | International Monetary Fund IMF DataMapper | external | open-licensed | `licenses/imf/LICENSE.md` | 1 |  |
| `bundesbank` | Deutsche Bundesbank SDMX REST | external | open-licensed | `licenses/bundesbank/LICENSE.md` | 1 |  |
| `bcb` | Banco Central do Brasil SGS | external | open-licensed | `licenses/bcb/LICENSE.md` | 1 |  |
| `synthetic` | 合成样例 | synthetic | synthetic | — | 116（配置列表；provider 实际以合成契约校验为准） | 合成样例，data_status=sample，不代表真实行情/财务/新闻 |
| `baostock` | 证券宝（BaoStock） | external | open-licensed | `licenses/baostock/TERMS.md` | 13 | BaoStock 官方说明：免费、开源、无需注册的证券数据平台（home.md）；官方 K 线示例演示本地 CSV 保存；访问限制（blacklist）：每日 API 请求总量上限 |
| `akshare` | AKShare | external | open-licensed | `licenses/akshare/LICENSE.md` | 116 | 通过本机 Python akshare 调用并遵守底层来源条款与限流 |
| `akshare_sina` | AKShare 新浪历史行情通道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 3 | AKShare 受控调用（stock_zh_a_hist_sina），遵守底层来源条款与限流 |
| `akshare_em` | AKShare 东方财富财务指标备用通道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_financial_analysis_indicator_em），遵守底层来源条款与限流 |
| `akshare_csindex` | AKShare 中证指数成分备用通道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（index_stock_cons_csindex），遵守底层来源条款与限流 |
| `akshare_news_ths` | AKShare 同花顺全球财经直播备用频道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_news_global_ths），遵守底层来源条款与限流 |
| `akshare_dividend_cninfo` | AKShare 巨潮资讯分红派息备用通道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_dividend_cninfo），遵守底层来源条款与限流 |
| `akshare_shareholder_cninfo` | AKShare 巨潮资讯股东户数备用通道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_hold_num_cninfo），遵守底层来源条款与限流 |
| `akshare_sector_sina` | AKShare 新浪行业板块备用频道 | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_sector_spot），遵守底层来源条款与限流 |
| `easyquotation` | easyquotation（腾讯实时行情） | external | open-licensed | `licenses/easyquotation/LICENSE.md` | 1 | 独立候选库 easyquotation（MIT）腾讯实时行情源：用户 2026-12-17 确认候选独立库允许接入；仅实现 aShareSpot（实时快照，volume 股、amo |
| `worldbank` | 世界银行开放数据 | external | open-licensed | `licenses/worldbank/LICENSE.md` | 1 | 仅使用 World Bank 自产 WDI 指标并遵守 CC BY 4.0 署名要求 |
| `bis` | 国际清算银行 BIS 统计 | external | open-licensed | `licenses/bis/LICENSE.md` | 1 | 使用 BIS 统计须注明 BIS 来源、不得暗示 BIS 认可；API 按 as-is 使用 |
| `ecb` | 欧洲央行 ECB 统计 | external | open-licensed | `licenses/ecb/LICENSE.md` | 1 | 复用 ESCB 统计须注明来源且不得修改统计内容 |
| `eurostat` | 欧盟统计局 Eurostat | external | open-licensed | `licenses/eurostat/LICENSE.md` | 1 | 复用 Eurostat 数据须注明来源，如修改须说明 |
| `oecd` | 经济合作与发展组织 OECD | external | open-licensed | `licenses/oecd/LICENSE.md` | 1 | OECD 数据须按引用格式署名，特定数据集/第三方可能另有附加限制 |
| `boe` | 英格兰银行统计数据 | external | open-licensed | `licenses/boe/LICENSE.md` | 1 | Bank of England Database 数据适用 UK Open Government Licence v3.0；SONIA 按官方要求署名；不使用被排除的汇率/第三方序 |
| `treasury` | 美国财政部 Fiscal Data | external | open-licensed | `licenses/treasury/LICENSE.md` | 1 | Treasury Fiscal Data 数据可自由复制/适配/再分发及用于非商业或商业用途，API 无需 token |
| `boc` | 加拿大央行 Bank of Canada | external | open-licensed | `licenses/boc/LICENSE.md` | 1 | Bank of Canada 内容须注明来源并说明是否修改；Valet API 无需注册或访问密钥 |
| `rba` | 澳洲联储 Reserve Bank of Australia | external | open-licensed | `licenses/rba/LICENSE.md` | 1 | 仅使用 RBA 自编 Cash Rate Target 月均序列；RBA 材料除 Excluded Material 外 CC BY 4.0；Cash Rate 另受 RBA Co |
| `snb` | 瑞士央行 Swiss National Bank | external | open-licensed | `licenses/snb/LICENSE.md` | 1 | SNB 数据用于非商业目的须注明来源；不得商业使用 |
| `boj` | 日本银行 Bank of Japan | external | open-licensed | `licenses/boj/LICENSE.md` | 1 | BOJ 网站信息除商业用途等例外外可复制/转载，须注明来源 Bank of Japan |
| `fed` | 美联储理事会 Federal Reserve Board | external | open-licensed | `licenses/fed/LICENSE.md` | 1 | Board 网站信息除另有说明外为 public domain，可复制/分发，须注明来源；不暗示 Board 认可 |
| `norges` | 挪威央行 Norges Bank | external | open-licensed | `licenses/norges/LICENSE.md` | 1 | Norges Bank 开放数据适用 NLOD 2.0，须注明来源 |
| `statcan` | 加拿大统计局 Statistics Canada | external | open-licensed | `licenses/statcan/LICENSE.md` | 1 | Statistics Canada Open Licence：允许使用/复制/发布/分发（须署名、不得暗示 Statistics Canada 认可） |
| `akshare_announcement_cninfo` | AKShare 巨潮资讯公告备用通道（公告） | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_zh_a_disclosure_report_cninfo），遵守底层来源条款与限流 |
| `akshare_topshareholders_sina` | AKShare 新浪十大股东备用通道（topShareholders） | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_main_stock_holder），遵守底层来源条款与限流 |
| `akshare_lhb_sina` | AKShare 新浪龙虎榜备用通道（lhb） | external | open-licensed | `licenses/akshare/LICENSE.md` | 1 | AKShare 受控调用（stock_lhb_detail_daily_sina），遵守底层来源条款与限流 |
| `sina_fx` | 新浪财经外汇实时（sina_fx，用户确认） | external | open-licensed | `licenses/sina_fx/USER-AUTHORIZATION.md` | 1 | 用户 2026-12-20 ask_user_question 确认：Sina hq FX 端点（fx_susdcnh/fx_susdcny）可用于 academic 服务；为用户 |
| `eastmoney_minute` | 东方财富分钟资金流（eastmoney_minute，用户确认） | external | open-licensed | `licenses/eastmoney-minute/USER-AUTHORIZATION.md` | 1 | 用户 2026-12-23 ask_user_question 确认：允许新增东财分钟资金流桥接（push2 fflow/kline/get klt=1）；沿用统一串行/最小间隔/ |
| `sina_us` | 新浪财经美股实时（sina_us，用户确认） | external | open-licensed | `licenses/sina_us/USER-AUTHORIZATION.md` | 1 | 用户 2026-12-23 ask_user_question 确认：允许新增 sina_us 实时报价 Provider，复用新浪 hq gb_* 美股/美股指数实时报价；为用户 |
| `eastmoney_fundflow` | 东方财富批量资金流（eastmoney_fundflow，用户确认） | external | open-licensed | `licenses/eastmoney-fundflow/USER-AUTHORIZATION.md` | 1 | 用户 2026-12-23 允许评估其他公开来源后，本机实测东财 push2 ulist.np 批量接口 600 代码/批可用（1300 代码/3 批成功）；用于 academic |
| `tencent_fundflow` | 腾讯个股资金流备援（tencent_fundflow，用户允许评估公开来源后采用） | external | open-licensed | `licenses/tencent-fundflow/USER-AUTHORIZATION.md` | 1 | 用户 2026-12-23 允许评估其他公开来源；评估后用于 fundFlowBatch 的备援（仅东财失败时），单次≤60 代码；腾讯 superFlow 与东财 f66 分档不 |

## 2. 已排除来源

| id | 名称 | 原因 |
|---|---|---|
| `eastmoney` | 东方财富 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `sina_finance` | 新浪财经 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `tencent_finance` | 腾讯财经 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `tushare` | Tushare | 用户 2026-12-16 决定排除 Tushare（收费贵），不再作为当前接入目标 |
| `nbs` | 国家统计局 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `pbc` | 中国人民银行 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `sse` | 上海证券交易所 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |
| `szse` | 深圳证券交易所 | 用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源，仅使用免费公开数据源；本来源保留历史记录、不接入、不抓取 |

## 4. 多源策略与实时策略

- source_policy v1（更新 2026-12-21）：容灾顺序 `order` 覆盖 32 个能力；交叉校验 `crosscheck` 覆盖 18 个能力；派生等价 `equivalents`：macro。
- 容灾能力：`quote`、`kline`、`technical`、`finance`、`tradeCalendar`、`fundFlow`、`bigOrderFlow`、`bigOrder`、`bigOrderRank`、`bigOrderHistory`、`lhbList`、`youziSeats`、`dabanDaily`、`dabanLadder`、`lhbDetail`、`bigOrderFlowFull`、`sector`、`indexConstituent`、`indexMembership`、`valuation`、`companyProfile`、`news`、`dividend`、`shareholderCount`、`aShareSpot`、`announcement`、`topShareholders`、`lhb`、`suspension`、`earningsForecast`、`earningsExpress`、`minute`
- 交叉校验能力：`quote`、`kline`、`finance`、`tradeCalendar`、`indexConstituent`、`dividend`、`shareholderCount`、`macro`、`indexMembership`、`companyProfile`、`valuation`、`earningsExpress`、`earningsForecast`、`lhb`、`topShareholders`、`aShareSpot`、`suspension`、`announcement`
- realtime_policy v1：开放 55 个实时能力（仅 open-licensed，只读、不写归档）；缓存/限流/GC 参数以配置文件为准。

## 5. 能力覆盖与缺口入口

- ashareapi 字段覆盖：`docs/ashareapi-pro-field-coverage.md`；未映射与数据源候选清单：`docs/coverage-gaps.md`；受控台账：`config/ashareapi-coverage.json`。
- 项目能力与字段契约：`docs/data-dictionary.md` / `docs/data-dictionary.json`（由 `npm run data:docs` 生成）；接口：`docs/api/*`。
- 新数据源接入流程与许可红线：`AGENTS.md`、`.dsh/skills/academic-data-focus/SKILL.md`、`docs/data-sources.md`、`docs/public-data-sources.md`、`licenses/`。

> 仅为学术研究数据整理，不构成投资建议。公开可访问或免 Key 不等于许可允许程序化归档；以各来源条款与用户确认记录为准。
