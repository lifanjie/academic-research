# 数据能力参考（自动生成）

由 `node tools/generate_api_docs.js` 从 `src/catalog.js` 生成；请勿手改。

归档记录结构版本：v2。已配置 synthetic（data_status=sample）、AKShare（data_status=open-licensed）、World Bank WDI（macro，CC BY 4.0）、BIS（macro，WS_XRU/WS_CBPOL）、ECB（macro，EXR/FM）、Eurostat（macro，une_rt_m）、OECD（macro，CLI）与 Bank of England（macro，Bank Rate）；样例数据不代表真实行情、财务或新闻，开放许可来源请以归档记录与许可文件为准。

## 能力总表

| capability | 中文名 | 域 | 字段数 | 主键 key | 默认参数 |
|---|---|---|---|---|---|
| `quote` | 行情快照 | 市场行情 | 8 | `code|date` | `{"code":"sh600519","limit":5}` |
| `kline` | K 线 | 市场行情 | 8 | `code|date` | `{"code":"sh600519","period":"day","count":5}` |
| `hot` | 热度榜 | 市场关注 | 8 | `category|rank` | `{"category":"stock"}` |
| `finance` | 财务指标 | 基本面 | 4 | `code|report_period|metric` | `{"code":"sh600519"}` |
| `sector` | 板块行情 | 市场行情 | 12 | `code|name` | `{}` |
| `sectorFundFlow` | 行业资金流排行（同花顺） | 资金面 | 11 | `period|name` | `{"period":"即时","limit":90}` |
| `fundFlow` | 资金流向 | 资金面 | 18 | `code|date` | `{"code":"sh600519"}` |
| `fundFlowMinute` | 分钟资金流 | 资金面 | 6 | `code|time` | `{"code":"sh600519","limit":500}` |
| `fundFlowBatch` | 资金流批量快照 | 资金面 | 6 | `code` | `{"codes":"sh600519,sz000001"}` |
| `lhb` | 龙虎榜 | 资金面 | 20 | `date|code` | `{}` |
| `news` | 资讯 | 资讯 | 5 | `time|title` | `{"limit":5}` |
| `macro` | 宏观指标 | 宏观 | 4 | `indicator|period` | `{}` |
| `tradeCalendar` | 交易日历 | 市场日历 | 6 | `date` | `{}` |
| `technical` | 技术指标 | 技术面 | 58 | `code|date` | `{"code":"sh600519","count":5}` |
| `shareholderCount` | 股东户数 | 股本股东 | 13 | `code|report_period` | `{"code":"sh600519","limit":8}` |
| `topShareholders` | 十大股东 | 股本股东 | 11 | `code|report_period|holder_scope|rank` | `{"code":"sh600519"}` |
| `dividend` | 分红送转 | 股本股东 | 23 | `code|report_period` | `{"code":"sh600519","limit":8}` |
| `suspension` | 停复牌 | 市场日历 | 9 | `date|code` | `{}` |
| `indexConstituent` | 指数成分股 | 市场参考 | 10 | `index_code|code` | `{"index":"sh000300","limit":300}` |
| `buyback` | 股份回购 | 股本股东 | 17 | `code|start_date` | `{"limit":10}` |
| `blockTrade` | 大宗交易 | 交易参考 | 12 | `code|date|trade_price|buyer|seller|volume` | `{"code":"sh600519","limit":20}` |
| `limitUp` | 涨停池 | 市场情绪 | 16 | `date|code` | `{"limit":500}` |
| `brokenBoard` | 炸板池 | 市场情绪 | 16 | `date|code` | `{"limit":500}` |
| `restrictedRelease` | 限售解禁 | 股本股东 | 13 | `code|date` | `{"code":"sh600000","limit":20}` |
| `ipoReview` | IPO审核 | 新股发行 | 12 | `company_name|review_date` | `{"limit":20}` |
| `lhbAgency` | 龙虎榜机构榜 | 交易参考 | 15 | `code|date|reason` | `{"limit":100}` |
| `lhbActiveSeats` | 龙虎榜活跃营业部 | 交易参考 | 9 | `seat_code|date` | `{"limit":100}` |
| `lhbSeats` | 龙虎榜个股席位 | 交易参考 | 11 | `code|date|side|rank` | `{"code":"sh603991","date":"2026-12-15","limit":10}` |
| `lhbSeatRank` | 龙虎榜营业部胜率排行 | 交易参考 | 17 | `period|seat_name` | `{"period":"近一月","limit":20}` |
| `researchReport` | 卖方研报 | 研报观点 | 18 | `stock_code|date|report_title|institution` | `{"code":"sh600519","limit":20}` |
| `chinaBondYield` | 中债收益率曲线 | 宏观 | 10 | `curve_name|date` | `{"limit":100}` |
| `chinaUsYield` | 中美国债收益率 | 宏观 | 13 | `date` | `{"limit":100}` |
| `lhbStockStats` | 龙虎榜个股机构统计 | 交易参考 | 16 | `period|code` | `{"period":"近一月","limit":20}` |
| `lhbTraderStats` | 龙虎榜营业部成交统计 | 交易参考 | 8 | `period|seat_name` | `{"period":"近一月","limit":20}` |
| `announcement` | 上市公司公告 | 公告 | 6 | `code|date|title` | `{"limit":50}` |
| `limitDown` | 跌停板池 | 市场情绪 | 15 | `code` | `{"limit":500}` |
| `strongPool` | 强势股池 | 市场情绪 | 15 | `code` | `{"limit":500}` |
| `previousLimitUp` | 昨日涨停池 | 市场情绪 | 15 | `code` | `{"limit":500}` |
| `companyProfile` | 公司简况 | 公司资料 | 28 | `code` | `{"code":"sh600519"}` |
| `businessComposition` | 主营构成 | 公司资料 | 11 | `code|report_date|category_type|composition` | `{"code":"sh600519","limit":50}` |
| `etfSpot` | ETF 实时行情 | ETF | 13 | `code` | `{"limit":50}` |
| `convertibleBond` | 可转债实时行情 | 可转债 | 14 | `code` | `{"limit":50}` |
| `convertibleBondTerms` | 可转债条款与估值 | 可转债 | 19 | `code` | `{"limit":50}` |
| `shareCapital` | 股本变动 | 公司资料 | 21 | `code|change_date|change_reason` | `{"code":"sh600519","limit":20}` |
| `valuation` | 估值历史 | 估值 | 5 | `code|indicator|date` | `{"code":"sh600519","indicator":"市盈率(TTM)","period":"近一年","limit":30}` |
| `controllerHoldings` | 实际控制人持股变动 | 股东股本 | 8 | `code|change_date|controller_name|control_type` | `{"limit":50}` |
| `aShareSpot` | A 股实时行情 | 行情 | 48 | `code` | `{"limit":50}` |
| `conceptSummary` | 概念题材动态 | 板块题材 | 5 | `date|concept_name` | `{"limit":50}` |
| `boardIndex` | 板块指数历史 | 板块题材 | 9 | `board_type|symbol|date` | `{"board_type":"industry","symbol":"半导体","limit":30}` |
| `earningsForecast` | 业绩预告 | 财务事件 | 11 | `report_date|code|indicator` | `{"report_date":"20260930","limit":50}` |
| `disclosureSchedule` | 业绩预约披露 | 财务事件 | 9 | `report_date|market|code` | `{"market":"沪深A股","report_date":"20260930","limit":50}` |
| `earningsExpress` | 业绩快报 | 财务事件 | 16 | `report_date|code` | `{"report_date":"20260930","limit":50}` |
| `earningsReport` | 业绩报表 | 财务事件 | 16 | `report_date|code` | `{"report_date":"20260930","limit":50}` |
| `equityPledge` | 股权质押 | 股东风险 | 8 | `trade_date` | `{"limit":30}` |
| `equityPledgeDetail` | 股权质押明细 | 股东风险 | 14 | `code|shareholder|pledge_start_date|pledge_shares|announcement_date` | `{"code":"sz002008","limit":30}` |
| `managementHoldings` | 董监高增减持（沪市） | 股东风险 | 13 | `code|person|change_date|change_shares|filing_date` | `{"code":"sh600000","limit":50}` |
| `managementHoldingsBse` | 董监高增减持（北交所） | 股东风险 | 10 | `code|person|change_date|change_shares|shares_after` | `{"code":"bj430489","limit":50}` |
| `managementHoldingsThs` | 董监高增减持（同花顺） | 股东风险 | 10 | `code|person|change_date|change_direction|change_shares|change_channel` | `{"code":"sz002008","limit":50}` |
| `institutionalResearch` | 机构调研统计 | 机构动向 | 10 | `code|reception_date|announcement_date|reception_mode` | `{"date":"20261201","limit":50}` |
| `institutionalResearchDetail` | 机构调研明细 | 机构动向 | 12 | `code|research_date|announcement_date|institution|reception_mode` | `{"date":"20261201","limit":50}` |
| `institutionalResearchObjects` | 机构调研对象 | 机构动向 | 9 | `code|research_date|announcement_date` | `{"date":"20261201","limit":50}` |
| `marginTrading` | 融资融券明细（沪深，market=sh/sz/all） | 资金动向 | 9 | `trade_date|code` | `{"date":"20261215","limit":50}` |
| `marginSummary` | 融资融券汇总（沪市） | 资金动向 | 7 | `trade_date` | `{"start_date":"20261201","end_date":"20261215","limit":50}` |
| `northboundFlow` | 北向资金 | 资金动向 | 14 | `trade_date` | `{"limit":50}` |
| `southboundFlow` | 南向资金 | 资金动向 | 14 | `trade_date` | `{"limit":50}` |
| `northboundHoldings` | 北向持股（个股） | 资金动向 | 9 | `trade_date` | `{"code":"sh600519","limit":50}` |
| `northboundHoldingsDetail` | 北向持股明细（个股机构） | 资金动向 | 10 | `trade_date|institution` | `{"code":"sh600519","start_date":"20240801","end_date":"20240816","limit":50}` |
| `etfShares` | ETF 份额（沪市） | ETF | 5 | `trade_date|code` | `{"date":"20261215","limit":50}` |
| `indexWeights` | 指数成分权重（中证） | 指数 | 10 | `trade_date|index_code|code` | `{"index":"000300","limit":50}` |
| `indexMembership` | 指数成分名单（中证） | 指数 | 9 | `trade_date|index_code|code` | `{"index":"000300","limit":300}` |
| `newIpo` | 新股发行 | 新股 | 13 | `code` | `{"limit":50}` |
| `southboundStockStats` | 南向持股统计（个股） | 资金动向 | 11 | `trade_date|code` | `{"date":"20261215","limit":50}` |
| `marketActivity` | 市场活跃度 | 市场情绪 | 13 | `trade_date` | `{}` |
| `highLowStats` | 新高新低统计 | 市场情绪 | 9 | `universe|trade_date` | `{"universe":"all","limit":50}` |
| `marketValuation` | 市场估值（市盈率） | 估值 | 14 | `trade_date` | `{"limit":50}` |
| `marketPb` | 市场估值（市净率） | 估值 | 8 | `trade_date` | `{"limit":50}` |
| `indexPe` | 指数市盈率 | 估值 | 9 | `index_name|trade_date` | `{"index":"沪深300","limit":50}` |
| `indexPb` | 指数市净率 | 估值 | 6 | `index_name|trade_date` | `{"index":"沪深300","limit":50}` |
| `marketDividendYield` | 市场股息率 | 估值 | 3 | `universe|trade_date` | `{"universe":"上证A股","limit":50}` |
| `institutionRatings` | 机构评级明细（个股） | 研报观点 | 8 | `code|rating_date|institution` | `{"code":"sh600519","limit":50}` |
| `institutionRatingSummary` | 机构评级汇总（个股） | 研报观点 | 15 | `code` | `{"limit":50}` |
| `profitForecast` | 盈利预测（每股收益） | 研报观点 | 7 | `code|year` | `{"code":"sh600519","limit":50}` |
| `profitForecastNet` | 盈利预测（净利润） | 研报观点 | 7 | `code|year` | `{"code":"sh600519","limit":50}` |
| `esgRating` | MSCI ESG 评级 | ESG | 7 | `code` | `{"market":"CN","limit":50}` |
| `fundHoldings` | 基金持股统计 | 机构持仓 | 9 | `code|report_date` | `{"date":"2026-09-30","limit":50}` |
| `fundHoldingsDetail` | 基金持仓明细（单只基金） | 机构持仓 | 8 | `fund_code|code|report_date` | `{"fund_code":"008286","date":"2026-09-30","limit":50}` |
| `buffettIndex` | 巴菲特指标（总市值/GDP） | 估值 | 4 | `trade_date` | `{"limit":50}` |
| `equityBondSpread` | 股债利差 | 估值 | 4 | `trade_date` | `{"limit":50}` |
| `indexList` | 指数清单 | 指数 | 2 | `code` | `{"limit":50}` |
| `etfKlineHistory` | ETF 历史日线（新浪） | ETF | 28 | `code|time` | `{"code":"sh510300","limit":50}` |
| `indexKline` | 指数历史日线（新浪） | 指数 | 6 | `code|time` | `{"code":"sh000300","limit":60}` |
| `minute` | 分时（新浪分钟线） | 市场行情 | 5 | `code|time` | `{"code":"sh600519","period":"5","limit":50}` |
| `sectorList` | 板块目录（同花顺行业/概念） | 板块 | 3 | `code` | `{"limit":50}` |
| `flash` | 7×24 财经快讯（东财全球资讯） | 资讯 | 5 | `id` | `{"limit":50}` |
| `search` | 证券搜索（A股/指数/ETF） | 参考数据 | 3 | `code` | `{"q":"沪深300","limit":20}` |
| `stockList` | A股股票清单（交易所列表） | 参考数据 | 6 | `code` | `{"limit":50}` |
| `industryPe` | 行业市盈率（巨潮行业分类） | 市场估值 | 12 | `change_date|industry_classification|industry_code` | `{"symbol":"证监会行业分类","date":"20261218","limit":500}` |
| `financeSheet` | 三表指标（同花顺长表） | 公司财务 | 11 | `code|report_date|metric_name` | `{"code":"sh600519","statement":"profit","indicator":"按报告期","limit":120}` |
| `financeRatios` | 财务派生比率（TTM / 每股） | 公司财务 | 27 | `code|report_date` | `{"code":"sh600519","limit":8}` |
| `etfSize` | ETF 规模估算（份额×净值） | 基金 | 13 | `code|trade_date` | `{"date":"20261222","limit":50}` |
| `etfProfile` | ETF 基金档案（同花顺） | 基金 | 16 | `code` | `{"code":"sh510300"}` |
| `etfHoldingsSummary` | ETF 持仓集中度（腾讯持仓汇总） | 基金 | 5 | `code` | `{"code":"sh510300"}` |
| `etfHoldingsDetail` | ETF 申赎篮子明细（腾讯估值） | 基金 | 11 | `code|market_code|security_code` | `{"code":"sh510300","limit":300}` |
| `etfNavHistory` | ETF 单位/累计净值历史（天天基金） | 基金 | 4 | `code|date` | `{"code":"sh510300","limit":60}` |
| `etfPcf` | ETF 申购赎回清单（PCF） | 基金 | 17 | `fund_code|trade_date|security_code|market_code` | `{"code":"sh510300","limit":300}` |
| `financeIndicator` | 财务分析指标（AKShare stock_financial_analysis_indicator） | 公司财务 | 23 | `code|report_date` | `{"code":"sh600519","start_year":"2024","limit":20}` |
| `etfThsSpot` | ETF 净值快照（同花顺） | 基金 | 16 | `fund_code|latest_trade_date` | `{"limit":500}` |
| `financeKeyIndicator` | 财务关键指标（同花顺长表） | 公司财务 | 10 | `code|report_date|metric_name` | `{"code":"sh600519","indicator":"按报告期","limit":300}` |
| `usKline` | 美股与指数日K | 美股行情 | 7 | `symbol|date` | `{"symbol":"AAPL","count":5}` |
| `futuresKline` | 境内外期货日线 | 期货行情 | 7 | `code|date` | `{"code":"hf_CL","count":500}` |
| `futuresSpot` | 境内外期货快照 | 期货行情 | 16 | `code|date|time` | `{"codes":"hf_CL,hf_GC"}` |
| `fxSpot` | 外汇即期报价（USD/CNH、USD/CNY） | 外汇行情 | 7 | `pair|time` | `{}` |
| `usSpot` | 美股实时报价（新浪） | 美股行情 | 12 | `code|time` | `{"codes":"usAAPL,usNVDA"}` |
| `bigOrder` | L2 大单净额分时 | L2 微观结构 | 5 | `code|time` | `{"code":"sh600519"}` |
| `bigOrderFlow` | L2 大单成交明细 | L2 微观结构 | 6 | `code|time|price|volume` | `{"code":"sh600519","limit":200}` |
| `bigOrderQueue` | L2 大单委托流 | L2 微观结构 | 6 | `code|time|side|price` | `{"code":"sh600519","limit":200}` |
| `bigOrderHistory` | L2 历史大单净额 | L2 微观结构 | 5 | `code|date` | `{"code":"sh600519","limit":100}` |
| `bigOrderSplit` | L2 主力资金四分解 | L2 微观结构 | 6 | `code|time` | `{"code":"sh600519"}` |
| `bigOrderRank` | L2 全市场主力净额榜 | L2 微观结构 | 7 | `date|rank` | `{"limit":100}` |
| `bigOrderFlowFull` | L2 大单成交·全天完整 | L2 微观结构 | 6 | `code|time|price|volume` | `{"code":"sh600519","limit":2000}` |
| `marketMood` | 市场情绪（破板率 + 赚钱效应） | 市场情绪 | 5 | `date` | `{"limit":9}` |
| `newHigh` | 百日新高（按题材汇总） | 板块题材 | 5 | `date|theme` | `{"date":"2026-12-23","limit":50}` |
| `limitReason` | 涨停原因（个股历史） | 市场情绪 | 7 | `date|code` | `{"code":"sh600519","limit":20}` |
| `tailChase` | 尾盘抢筹（全市场） | 资金动向 | 9 | `date|code` | `{"limit":300}` |
| `dabanDaily` | 打板历史日报 | 市场情绪 | 8 | `date` | `{"date":"2026-12-23"}` |
| `dabanLadder` | 连板梯队完整版 | 市场情绪 | 7 | `date|code` | `{"date":"2026-12-23","limit":100}` |
| `lhbDetail` | 龙虎榜个股详情（分榜单） | 龙虎榜 | 11 | `date|code|group_name|seat_name` | `{"code":"sh600519","date":"2026-12-23"}` |
| `lhbList` | 龙虎榜个股清单（每日全市场） | 龙虎榜 | 11 | `date|code` | `{"date":"2026-12-23","limit":100}` |
| `youziSeats` | 营业部龙虎榜（排行） | 资金动向 | 8 | `date|broker_id` | `{"date":"2026-12-23","limit":100}` |
| `northboundSector` | 北向资金分板块持仓（季度） | 资金动向 | 6 | `report_date|plate_code` | `{"report_date":"2026-09-30","limit":50}` |

## 已启用 Provider 覆盖

| capability | 已启用 Provider |
|---|---|
| `quote` | `synthetic`、`baostock`、`akshare`、`akshare_sina` |
| `kline` | `synthetic`、`baostock`、`akshare`、`akshare_sina` |
| `hot` | `synthetic`、`akshare` |
| `finance` | `synthetic`、`baostock`、`akshare`、`akshare_em` |
| `sector` | `synthetic`、`akshare`、`akshare_sector_sina` |
| `sectorFundFlow` | `synthetic`、`akshare` |
| `fundFlow` | `synthetic`、`akshare` |
| `fundFlowMinute` | `synthetic`、`eastmoney_minute` |
| `fundFlowBatch` | `synthetic`、`eastmoney_fundflow`、`tencent_fundflow` |
| `lhb` | `synthetic`、`akshare`、`akshare_lhb_sina` |
| `news` | `synthetic`、`akshare`、`akshare_news_ths` |
| `macro` | `imf`、`bundesbank`、`bcb`、`synthetic`、`akshare`、`worldbank`、`bis`、`ecb`、`eurostat`、`oecd`、`boe`、`treasury`、`boc`、`rba`、`snb`、`boj`、`fed`、`norges`、`statcan` |
| `tradeCalendar` | `synthetic`、`baostock`、`akshare` |
| `technical` | `synthetic`、`baostock`、`akshare`、`akshare_sina` |
| `shareholderCount` | `synthetic`、`akshare`、`akshare_shareholder_cninfo` |
| `topShareholders` | `synthetic`、`akshare`、`akshare_topshareholders_sina` |
| `dividend` | `synthetic`、`akshare`、`akshare_dividend_cninfo` |
| `suspension` | `synthetic`、`baostock`、`akshare` |
| `indexConstituent` | `synthetic`、`baostock`、`akshare`、`akshare_csindex` |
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
| `announcement` | `synthetic`、`akshare`、`akshare_announcement_cninfo` |
| `limitDown` | `synthetic`、`akshare` |
| `strongPool` | `synthetic`、`akshare` |
| `previousLimitUp` | `synthetic`、`akshare` |
| `companyProfile` | `synthetic`、`baostock`、`akshare` |
| `businessComposition` | `synthetic`、`akshare` |
| `etfSpot` | `synthetic`、`akshare` |
| `convertibleBond` | `synthetic`、`akshare` |
| `convertibleBondTerms` | `synthetic`、`akshare` |
| `shareCapital` | `synthetic`、`akshare` |
| `valuation` | `synthetic`、`baostock`、`akshare` |
| `controllerHoldings` | `synthetic`、`akshare` |
| `aShareSpot` | `synthetic`、`akshare`、`easyquotation` |
| `conceptSummary` | `synthetic`、`akshare` |
| `boardIndex` | `synthetic`、`akshare` |
| `earningsForecast` | `synthetic`、`baostock`、`akshare` |
| `disclosureSchedule` | `synthetic`、`akshare` |
| `earningsExpress` | `synthetic`、`baostock`、`akshare` |
| `earningsReport` | `synthetic`、`akshare` |
| `equityPledge` | `synthetic`、`akshare` |
| `equityPledgeDetail` | `synthetic`、`akshare` |
| `managementHoldings` | `synthetic`、`akshare` |
| `managementHoldingsBse` | `synthetic`、`akshare` |
| `managementHoldingsThs` | `synthetic`、`akshare` |
| `institutionalResearch` | `synthetic`、`akshare` |
| `institutionalResearchDetail` | `synthetic`、`akshare` |
| `institutionalResearchObjects` | `synthetic`、`akshare` |
| `marginTrading` | `synthetic`、`akshare` |
| `marginSummary` | `synthetic`、`akshare` |
| `northboundFlow` | `synthetic`、`akshare` |
| `southboundFlow` | `synthetic`、`akshare` |
| `northboundHoldings` | `synthetic`、`akshare` |
| `northboundHoldingsDetail` | `synthetic`、`akshare` |
| `etfShares` | `synthetic`、`akshare` |
| `indexWeights` | `synthetic`、`akshare` |
| `indexMembership` | `synthetic`、`baostock`、`akshare` |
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
| `institutionRatingSummary` | `synthetic`、`akshare` |
| `profitForecast` | `synthetic`、`akshare` |
| `profitForecastNet` | `synthetic`、`akshare` |
| `esgRating` | `synthetic`、`akshare` |
| `fundHoldings` | `synthetic`、`akshare` |
| `fundHoldingsDetail` | `synthetic`、`akshare` |
| `buffettIndex` | `synthetic`、`akshare` |
| `equityBondSpread` | `synthetic`、`akshare` |
| `indexList` | `synthetic`、`akshare` |
| `etfKlineHistory` | `synthetic`、`akshare` |
| `indexKline` | - |
| `minute` | `synthetic`、`baostock`、`akshare` |
| `sectorList` | `synthetic`、`akshare` |
| `flash` | `synthetic`、`akshare` |
| `search` | `synthetic`、`akshare` |
| `stockList` | `synthetic`、`akshare` |
| `industryPe` | `synthetic`、`akshare` |
| `financeSheet` | `synthetic`、`akshare` |
| `financeRatios` | `synthetic`、`akshare` |
| `etfSize` | `synthetic`、`akshare` |
| `etfProfile` | `synthetic`、`akshare` |
| `etfHoldingsSummary` | `synthetic`、`akshare` |
| `etfHoldingsDetail` | - |
| `etfNavHistory` | - |
| `etfPcf` | `synthetic`、`akshare` |
| `financeIndicator` | `synthetic`、`akshare` |
| `etfThsSpot` | `synthetic`、`akshare` |
| `financeKeyIndicator` | `synthetic`、`akshare` |
| `usKline` | `synthetic`、`akshare` |
| `futuresKline` | `synthetic`、`akshare` |
| `futuresSpot` | `synthetic`、`akshare` |
| `fxSpot` | `synthetic`、`sina_fx` |
| `usSpot` | `synthetic`、`sina_us` |
| `bigOrder` | `synthetic`、`akshare` |
| `bigOrderFlow` | `synthetic`、`akshare` |
| `bigOrderQueue` | `synthetic` |
| `bigOrderHistory` | `synthetic`、`akshare` |
| `bigOrderSplit` | `synthetic` |
| `bigOrderRank` | `synthetic`、`akshare` |
| `bigOrderFlowFull` | `akshare` |
| `marketMood` | - |
| `newHigh` | - |
| `limitReason` | - |
| `tailChase` | - |
| `dabanDaily` | `akshare` |
| `dabanLadder` | `akshare` |
| `lhbDetail` | `akshare` |
| `lhbList` | `akshare` |
| `youziSeats` | `akshare` |
| `northboundSector` | - |

## 归档记录字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema_version` | integer | 是 | 归档记录结构版本；新写入为 2，历史记录可能缺省 |
| `capability` | string | 是 | 数据能力标识（见能力目录） |
| `key` | string | 是 | 能力内业务主键，用于跨源冲突检测与快照对齐 |
| `source` | string | 是 | 数据来源 provider 名称 |
| `authorization` | string | 是 | 授权类型：synthetic 或 open-licensed |
| `authorization_ref` | string|null | 否 | 开放许可数据源的许可文件引用（项目内相对路径）；synthetic 为 null |
| `data_status` | string | 是 | 数据状态：sample（合成样例）或 open-licensed |
| `archived_at` | string | 是 | 归档时间（ISO 8601 UTC） |
| `batch_id` | string | 是 | 同一次聚合写入的批次标识（结构 v2 新写入必填） |
| `params` | object | 是 | 本次取数参数（结构 v2 新写入必填），用于追溯统计口径 |
| `value` | any | 是 | 归一化后的原始数据行 |

## quote · 行情快照

不复权日线行情快照：开高低收、成交量/成交额与换手率；实时接口最多 260 个交易日，按日期倒序。

- 域：市场行情
- 主键：`code|date`（code 为带市场前缀的股票代码（如 sh600519），date 为交易日）
- 默认参数：`{"code":"sh600519","limit":5}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日（YYYY-MM-DD） |
| `open` | number | 元 | 开盘价 |
| `high` | number | 元 | 最高价 |
| `low` | number | 元 | 最低价 |
| `close` | number | 元 | 收盘价 |
| `volume` | number | 手（100 股） | 成交量 |
| `amount` | number | 元 | 成交额 |
| `turnover` | number | % | 换手率 |

## kline · K 线

日/周/月 K 线（period=day/week/month）；契约固定前复权（合成样例仅演示字段），最多返回 1000 条（count 默认 5；日K可传 640 取更长历史）。

- 域：市场行情
- 主键：`code|date`（code 为带市场前缀的股票代码，date 为 K 线日期）
- 默认参数：`{"code":"sh600519","period":"day","count":5}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日（YYYY-MM-DD） |
| `open` | number | 元 | 开盘价 |
| `high` | number | 元 | 最高价 |
| `low` | number | 元 | 最低价 |
| `close` | number | 元 | 收盘价 |
| `volume` | number | 手（100 股） | 成交量 |
| `amount` | number | 元 | 成交额 |
| `turnover` | number | % | 换手率（日线为源值；周/月线为区间内日换手率之和；缺失为 null） |

## hot · 热度榜

关注度排名，按 category 区分股票（stock）、文章（article）、板块（sector），三类字段结构不同。

- 域：市场关注
- 主键：`category|rank`（category 为榜单类型，rank 为榜内排名）
- 默认参数：`{"category":"stock"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `rank` | number | - | 榜内排名 |
| `code` | string | - | 标的代码（股票/板块） |
| `name` | string | - | 标的名称（股票/板块） |
| `title` | string | - | 文章标题（category=article） |
| `source` | string | - | 文章来源（category=article） |
| `url` | string | - | 原文链接（category=article） |
| `heat` | number | - | 热度值 |
| `change_pct` | number | % | 涨跌幅 |

字段变体：
- `{"category":"stock"}`：`rank`, `code`, `name`, `heat`, `change_pct`
- `{"category":"article"}`：`rank`, `title`, `source`, `url`, `heat`
- `{"category":"sector"}`：`rank`, `code`, `name`, `heat`, `change_pct`

## finance · 财务指标

报告期主要财务指标（如 revenue / net_profit）；金额单位以行内 unit 字段为准。

- 域：基本面
- 主键：`code|report_period|metric`（code 为股票代码，report_period 为报告期，metric 为指标名）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_period` | string | - | 报告期（如 2026-09-30） |
| `metric` | string | - | 指标名 |
| `value` | number | 以 row.unit 为准 | 指标值 |
| `unit` | string | - | 该行指标单位 |

## sector · 板块行情

板块涨跌幅、主力资金净额与净占比、总成交额、上涨/下跌家数、均价、领涨股及涨跌幅；主通道来自 AKShare 同花顺行业板块摘要，备用通道来自新浪行业板块（部分字段为 null），字段口径略有差异。

- 域：市场行情
- 主键：`code|name`（code 优先，缺省时使用 name）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 板块代码 |
| `name` | string | - | 板块名称 |
| `change_pct` | number | % | 涨跌幅 |
| `main_flow` | number | 元 | 主力资金净额 |
| `main_flow_pct` | number | % | 主力资金净占比 |
| `total_amount` | number | 元 | 总成交额 |
| `up_count` | number | 家 | 上涨家数 |
| `down_count` | number | 家 | 下跌家数 |
| `avg_price` | number | 元 | 板块均价 |
| `leader` | string | - | 领涨股名称 |
| `leader_price` | number | 元 | 领涨股最新价 |
| `leader_pct` | number | % | 领涨股涨跌幅 |

## sectorFundFlow · 行业资金流排行（同花顺）

同花顺行业资金流排行（AKShare stock_fund_flow_industry_ths，非东财 push2）：period 支持 即时/3日排行/5日排行/10日排行/20日排行，默认 即时；输出行业、行业指数、涨跌幅、流入资金/流出资金/净额（源为亿元，换算为元）、公司家数、领涨股/涨跌幅/当前价（仅即时）；用于补齐 sector 的 mainInflow/mainOutflow/mainNetInflow5d/mainNetInflow20d 等字段（行业归类/资金口径与 ashareapi 可能不同，需按名称关联并核对）；默认 limit=90。

- 域：资金面
- 主键：`period|name`（周期 + 同花顺行业名称 唯一标识一条行业资金流记录）
- 默认参数：`{"period":"即时","limit":90}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `period` | string | - | 周期（即时/3日排行/5日排行/10日排行/20日排行） |
| `name` | string | - | 行业名称（同花顺行业） |
| `industry_index` | number | - | 行业指数 |
| `change_pct` | number | % | 涨跌幅（即时为当日，其他为阶段涨跌幅） |
| `inflow` | number | 元 | 流入资金（源亿→元） |
| `outflow` | number | 元 | 流出资金（源亿→元） |
| `net_inflow` | number | 元 | 净额（源亿→元） |
| `company_count` | number | 家 | 公司家数 |
| `leader` | string | - | 领涨股（仅即时） |
| `leader_pct` | number | % | 领涨股涨跌幅（仅即时） |
| `leader_price` | number | 元 | 领涨股当前价（仅即时） |

## fundFlow · 资金流向

默认近 3 个交易日（实时接口 limit 上限 110，实际长度取决于上游）的主力、小单、中单、大单、超大单净额，收盘价/涨跌幅、各单净占比，以及总净额/散户净额（=小单+中单，派生）；不同厂商资金流口径不可直接横比。

- 域：资金面
- 主键：`code|date`（code 为股票代码，date 为交易日）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `main_net` | number | 元 | 主力净额 |
| `small_net` | number | 元 | 小单净额 |
| `medium_net` | number | 元 | 中单净额 |
| `large_net` | number | 元 | 大单净额 |
| `super_large_net` | number | 元 | 超大单净额 |
| `close` | number | 元 | 收盘价 |
| `pct_change` | number | % | 涨跌幅 |
| `main_net_ratio` | number | % | 主力净流入净占比 |
| `super_large_net_ratio` | number | % | 超大单净流入净占比 |
| `large_net_ratio` | number | % | 大单净流入净占比 |
| `medium_net_ratio` | number | % | 中单净流入净占比 |
| `small_net_ratio` | number | % | 小单净流入净占比 |
| `total_net` | number | 元 | 总净额（小单+中单+大单+超大单净额，派生） |
| `retail_net` | number | 元 | 散户净额（小单+中单净额，派生） |
| `main_net_5d` | number | 元 | 近 5 个交易日主力净额合计（含当日，派生；数据不足 5 日为 null） |
| `main_net_10d` | number | 元 | 近 10 个交易日主力净额合计（含当日，派生；数据不足为 null） |
| `main_net_20d` | number | 元 | 近 20 个交易日主力净额合计（含当日，派生；数据不足为 null） |

## fundFlowMinute · 分钟资金流

A 股个股当日分钟级资金流（东方财富 push2 fflow/kline/get klt=1；经用户 2026-12-23 确认的受控桥接）。返回分钟时间与主力/小单/中单/大单/超大单净额（元），按时间升序；仅覆盖最近交易日盘中至收盘的分钟行，不同厂商资金流分档口径不可直接横比；不宣称交易所/L2/官方授权。

- 域：资金面
- 主键：`code|time`（code 为带市场前缀的 A 股代码，time 为分钟时间）
- 默认参数：`{"code":"sh600519","limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `time` | string | - | 分钟时间（YYYY-MM-DD HH:MM） |
| `main_net` | number | 元 | 主力净额 |
| `small_net` | number | 元 | 小单净额 |
| `medium_net` | number | 元 | 中单净额 |
| `large_net` | number | 元 | 大单净额 |
| `super_large_net` | number | 元 | 超大单净额 |

## fundFlowBatch · 资金流批量快照

A 股个股实时资金流批量快照（东方财富 push2 ulist.np 的 f62/f184/f66；经用户 2026-12-23 允许评估后采用的受控桥接）。按代码列表返回主力净额（元）、主力净占比（%）、超大单净额（元）与 flow_source；单次最多 1800 个代码（600 代码/批，避免限流）；失败保持 null，不与腾讯分档混用；不宣称交易所/官方授权。

- 域：资金面
- 主键：`code`（证券代码唯一标识一只股票的实时资金流快照）
- 默认参数：`{"codes":"sh600519,sz000001"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀，如 sh600519） |
| `name` | string | - | 证券简称 |
| `main_net` | number | 元 | 主力净额（f62） |
| `main_pct` | number | % | 主力净流入净占比（f184） |
| `super_large_net` | number | 元 | 超大单净额（f66） |
| `flow_source` | string | - | 资金流来源（当前固定 eastmoney） |

## lhb · 龙虎榜

上榜个股、上榜原因与净买入额，并含收盘价/涨跌幅、龙虎榜买入/卖出/成交额、市场总成交额、净买额占比、成交额占比、换手率、流通市值、解读与上榜后 1/2/5/10 日表现（AKShare lhb_detail 已返回的扩展字段，合成样例提供 5 个核心字段+扩展字段占位）。

- 域：资金面
- 主键：`date|code`（date 为上榜日期，code 为股票代码）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 上榜日期 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `reason` | string | - | 上榜原因 |
| `net_buy` | number | 元 | 净买入额 |
| `close` | number | 元 | 收盘价 |
| `pct_change` | number | % | 涨跌幅 |
| `lhb_buy` | number | 元 | 龙虎榜买入额 |
| `lhb_sell` | number | 元 | 龙虎榜卖出额 |
| `lhb_amount` | number | 元 | 龙虎榜成交额 |
| `market_amount` | number | 元 | 市场总成交额 |
| `net_buy_ratio` | number | % | 净买额占总成交比 |
| `amount_ratio` | number | % | 成交额占总成交比 |
| `turnover_rate` | number | % | 换手率 |
| `float_market_cap` | number | 元 | 流通市值 |
| `interpret` | string | - | 上榜解读 |
| `after_1d` | number | % | 上榜后1日涨跌幅（可为 null） |
| `after_2d` | number | % | 上榜后2日涨跌幅（可为 null） |
| `after_5d` | number | % | 上榜后5日涨跌幅（可为 null） |
| `after_10d` | number | % | 上榜后10日涨跌幅（可为 null） |

## news · 资讯

财经资讯样例，按时间倒序返回；标题与链接均为合成样例占位，不代表真实事件。

- 域：资讯
- 主键：`time|title`（time 为发布时间，title 为资讯标题）
- 默认参数：`{"limit":5}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `time` | string | - | 发布时间（ISO 8601，+08:00） |
| `title` | string | - | 资讯标题 |
| `summary` | string | - | 资讯摘要（来源只提供摘要时，供下游作为正文摘要展示） |
| `source` | string | - | 资讯来源标识 |
| `url` | string | - | 原文链接 |

## macro · 宏观指标

宏观指标名称、统计期与数值；单位以行内 unit 字段为准。

- 域：宏观
- 主键：`indicator|period`（indicator 为指标标识，period 为统计期）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `indicator` | string | - | 指标标识（如 sample_gdp_yoy） |
| `period` | string | - | 统计期（如 2026-Q3 / 2026-11） |
| `value` | number | 以 row.unit 为准 | 指标值 |
| `unit` | string | - | 指标单位 |

## tradeCalendar · 交易日历

A 股交易日历：按日期给出是否开市，以及本周/本月/本季/本年的最后交易日；非交易日由交易日列表推导补全。

- 域：市场日历
- 主键：`date`（date 为日期（YYYY-MM-DD））
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 日期（YYYY-MM-DD） |
| `is_open` | boolean | - | 是否交易日 |
| `is_last_of_week` | boolean | - | 本周最后交易日 |
| `is_last_of_month` | boolean | - | 本月最后交易日 |
| `is_last_of_quarter` | boolean | - | 本季最后交易日 |
| `is_last_of_year` | boolean | - | 本年最后交易日 |

## technical · 技术指标

基于 AKShare 腾讯前复权日线计算的日线技术指标（MA5/10/20/30/60/120/250、EMA12/26/50、MACD、KDJ、RSI2/6/12/24、BOLL、BIAS、WR）；为项目派生计算，非数据源直接提供，不保证与第三方终端逐位一致。其中 4 个筹码字段（chip_profit_rate / chip_avg_cost / chip_concentration_90 / chip_concentration_70）为项目自建的近似代理模型，非数据源或第三方终端的原始筹码分布：模型取历史日线典型价 (high+low+close)/3 为成本价、以 成交量 × 0.5^(age/60) 为权重（60 个交易日半衰期，自区间首个交易日起累计至当期），获利盘比例=成本价≤当期收盘价的权重占比，平均成本=加权均价，集中度=(P95−P5)/平均成本×100 与 (P85−P15)/平均成本×100；该模型忽略换手率、限售与大宗交易等真实筹码转移因素，不可与第三方终端筹码指标逐位比较。

- 域：技术面
- 主键：`code|date`（code 为带市场前缀的股票代码，date 为交易日）
- 默认参数：`{"code":"sh600519","count":5}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日（YYYY-MM-DD） |
| `close` | number | 元 | 收盘价 |
| `ma5` | number | 元 | 5 日简单移动平均 |
| `ma10` | number | 元 | 10 日简单移动平均 |
| `ma20` | number | 元 | 20 日简单移动平均 |
| `ma60` | number | 元 | 60 日简单移动平均 |
| `ema12` | number | 元 | 12 日指数移动平均（首日收盘价为初值） |
| `ema26` | number | 元 | 26 日指数移动平均（首日收盘价为初值） |
| `macd_dif` | number | 元 | MACD DIF（EMA12−EMA26） |
| `macd_dea` | number | 元 | MACD DEA（DIF 的 9 日 EMA） |
| `macd_hist` | number | 元 | MACD 柱（2×(DIF−DEA)） |
| `kdj_k` | number | 指数 | KDJ(9,3,3) K（初值 50） |
| `kdj_d` | number | 指数 | KDJ(9,3,3) D（初值 50） |
| `kdj_j` | number | 指数 | KDJ(9,3,3) J（3K−2D） |
| `rsi6` | number | % | 6 日 RSI（Wilder 平滑） |
| `rsi12` | number | % | 12 日 RSI（Wilder 平滑） |
| `rsi24` | number | % | 24 日 RSI（Wilder 平滑） |
| `boll_upper` | number | 元 | BOLL(20,2) 上轨 |
| `boll_mid` | number | 元 | BOLL(20,2) 中轨（MA20） |
| `boll_lower` | number | 元 | BOLL(20,2) 下轨 |
| `bias6` | number | % | 6 日乖离率（(close−MA6)/MA6×100） |
| `bias12` | number | % | 12 日乖离率（(close−MA12)/MA12×100） |
| `bias24` | number | % | 24 日乖离率（(close−MA24)/MA24×100） |
| `wr6` | number | % | 6 日威廉 %R（0–100） |
| `wr10` | number | % | 10 日威廉 %R（0–100） |
| `ma30` | number | 元 | 30 日简单移动平均 |
| `ma120` | number | 元 | 120 日简单移动平均 |
| `ma250` | number | 元 | 250 日简单移动平均（不足 250 个交易日为 null） |
| `ema50` | number | 元 | 50 日指数移动平均（首日收盘价为初值） |
| `rsi2` | number | % | 2 日 RSI（Wilder 平滑） |
| `bbi` | number | 元 | BBI 多空指标（(MA3+MA6+MA12+MA24)/4） |
| `psy` | number | % | PSY(12) 心理线（12 日上涨天数占比×100） |
| `psy_ma` | number | % | PSYMA(6)（PSY 的 6 日简单移动平均） |
| `cci_14` | number | 指数 | CCI(14) 顺势指标（TP=(H+L+C)/3；0.015×平均绝对偏差） |
| `obv` | number | 手 | OBV 能量潮（收盘上涨加成交量、下跌减成交量，首日 0） |
| `sar` | number | 元 | SAR 抛物线转向（项目实现，AF 初始 0.02、步长 0.02、上限 0.2） |
| `pdi` | number | % | DMI +DI(14)（Wilder 平滑） |
| `mdi` | number | % | DMI −DI(14)（Wilder 平滑） |
| `adx` | number | % | DMI ADX(14)（DX 的 Wilder 平滑） |
| `adxr` | number | % | DMI ADXR(14)（(ADX+14 日前 ADX)/2） |
| `ar` | number | % | AR(26) 人气指标（Σ(H−O)/Σ(O−L)×100） |
| `br` | number | % | BR(26) 买卖意愿指标（Σmax(0,H−prevC)/Σmax(0,prevC−L)×100） |
| `vr` | number | % | VR(26) 成交量比率（上涨日量+平盘日量/2）/（下跌日量+平盘日量/2）×100 |
| `vr_ma` | number | % | VRMA(6)（VR 的 6 日简单移动平均） |
| `trix` | number | % | TRIX(12)（三重 EMA12 的 1 日变动率×100） |
| `trix_ma` | number | % | TRIXMA(9)（TRIX 的 9 日简单移动平均） |
| `dpo` | number | 元 | DPO(20)（收盘−前移 11 日的 MA20） |
| `dpo_ma` | number | 元 | MADPO(6)（DPO 的 6 日简单移动平均） |
| `ene` | number | 元 | ENE(10) 轨道中轨（MA10，M=11） |
| `ene_upper` | number | 元 | ENE 上轨（MA10×(1+M/100)，M=11） |
| `ene_lower` | number | 元 | ENE 下轨（MA10×(1−M/100)，M=11） |
| `dma_ddd` | number | 元 | DMA 指标 DDD 线（MA(CLOSE,10)−MA(CLOSE,50)） |
| `dma_ama` | number | 元 | DMA 指标 AMA 线（DDD 的 10 日简单移动平均） |
| `code` | string | - | 证券代码（带市场前缀，查询参数回填到每行） |
| `chip_profit_rate` | number | % | 筹码获利盘比例（项目近似代理，非原始筹码：典型价 (high+low+close)/3 为成本价、成交量×0.5^(age/60) 为权重，统计成本价≤当期收盘价的权重占比） |
| `chip_avg_cost` | number | 元 | 筹码平均成本（项目近似代理，非原始筹码：典型价按成交量×0.5^(age/60) 加权的均价） |
| `chip_concentration_90` | number | % | 90% 筹码集中度（项目近似代理，非原始筹码：(P95−P5)/平均成本×100） |
| `chip_concentration_70` | number | % | 70% 筹码集中度（项目近似代理，非原始筹码：(P85−P15)/平均成本×100） |

## shareholderCount · 股东户数

个股股东户数统计（对应 ashareapi /v1/shareholder 的 holder_count 表）：股东户数、增减、户均持股、总市值/总股本等；来自 AKShare 东方财富数据中心，不含十大股东明细。

- 域：股本股东
- 主键：`code|report_period`（code 为带市场前缀的股票代码，report_period 为股东户数统计截止日）
- 默认参数：`{"code":"sh600519","limit":8}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_period` | string | - | 股东户数统计截止日（YYYY-MM-DD） |
| `notice_date` | string | - | 股东户数公告日期（YYYY-MM-DD） |
| `holder_count` | number | 户 | 股东户数-本次 |
| `prev_holder_count` | number | 户 | 股东户数-上次 |
| `holder_change` | number | 户 | 股东户数-增减 |
| `holder_change_pct` | number | % | 股东户数-增减比例 |
| `avg_hold_value` | number | 元 | 户均持股市值 |
| `avg_hold_shares` | number | 股 | 户均持股数量 |
| `total_market_cap` | number | 元 | 总市值 |
| `total_shares` | number | 股 | 总股本 |
| `shares_change` | number | 股 | 股本变动 |
| `shares_change_reason` | string | - | 股本变动原因 |
| `price_change_pct` | number | % | 区间涨跌幅 |

## topShareholders · 十大股东

十大股东与十大流通股东（对应 ashareapi /v1/shareholder 的 top10_holders / top10_float_holders 表）；来自 AKShare 东方财富数据中心；默认取最近已结束季度报告期，可选 date 参数。

- 域：股本股东
- 主键：`code|report_period|holder_scope|rank`（code 为带市场前缀的股票代码，report_period 为报告期，holder_scope 为股东名册类型，rank 为名次）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_period` | string | - | 报告期（YYYY-MM-DD，最近已结束季度末或指定 date） |
| `holder_scope` | string | - | 股东名册类型：top10_holders（十大股东）或 top10_float_holders（十大流通股东） |
| `rank` | number | - | 名次（1–10） |
| `shareholder_name` | string | - | 股东名称 |
| `holder_nature` | string | - | 股东性质（仅十大流通股东表；十大股东表为 null） |
| `share_class` | string | - | 股份类型 |
| `shares` | number | 股 | 持股数 |
| `holding_ratio` | number | % | 十大股东：占总股本持股比例；十大流通股东：占总流通股本持股比例 |
| `share_change` | number | 股 | 增减数量（源值“不变”记为 0） |
| `share_change_text` | string | - | 增减原值（如“不变”或数量字符串） |
| `change_ratio` | number | % | 变动比率 |

## dividend · 分红送转

个股分红送转历史（对应 ashareapi /v1/dividend）：送转比例、现金分红、股息率、每股指标、报告期、股权登记/除权除息日与方案进度；来自 AKShare 东方财富数据中心，按报告期倒序。

- 域：股本股东
- 主键：`code|report_period`（code 为带市场前缀的股票代码，report_period 为报告期）
- 默认参数：`{"code":"sh600519","limit":8}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_period` | string | - | 报告期（YYYY-MM-DD） |
| `earnings_disclosure_date` | string | - | 业绩披露日期（YYYY-MM-DD） |
| `bonus_total_ratio` | number | - | 送转股份-送转总比例（每 10 股） |
| `bonus_share_ratio` | number | - | 送转股份-送股比例（每 10 股） |
| `transfer_share_ratio` | number | - | 送转股份-转股比例（每 10 股） |
| `cash_dividend_ratio` | number | 元/10股 | 现金分红-现金分红比例（每 10 股，元） |
| `total_cash_dividend` | number | 元 | 现金分红总额（=cash_dividend_ratio/10×total_shares，元；派生） |
| `dividend_ttm` | number | 元 | 近12个月现金分红总额（按除权除息日 ex_dividend_date 回看365天，对区间内 total_cash_dividend 求和；派生） |
| `cash_dividend_desc` | string | - | 现金分红比例描述（含税/扣税说明） |
| `dividend_yield` | number | % | 现金分红-股息率（源比例为小数，已换算为百分比） |
| `eps` | number | 元 | 每股收益 |
| `bvps` | number | 元 | 每股净资产 |
| `capital_reserve_per_share` | number | 元 | 每股公积金 |
| `undistributed_profit_per_share` | number | 元 | 每股未分配利润 |
| `net_profit_yoy` | number | % | 净利润同比增长 |
| `total_shares` | number | 股 | 总股本 |
| `plan_notice_date` | string | - | 预案公告日（YYYY-MM-DD） |
| `record_date` | string | - | 股权登记日（YYYY-MM-DD） |
| `ex_dividend_date` | string | - | 除权除息日（YYYY-MM-DD） |
| `payment_date` | string | - | 派息日（现金红利发放日；主源 dividend_detail 为空，akshare_dividend_cninfo 备援映射派息日） |
| `shares_arrival_date` | string | - | 股份到账日（送转股份到账；主源为空，备援映射股份到账日） |
| `progress` | string | - | 方案进度 |
| `latest_notice_date` | string | - | 最新公告日期（YYYY-MM-DD） |

## suspension · 停复牌

按查询日期的停牌/复牌名单（对应 ashareapi /v1/suspension）：停牌时间、停牌截止、停牌期限与原因、所属市场、预计复牌时间；来自 AKShare 东方财富数据中心，非交易日数据可能为空。

- 域：市场日历
- 主键：`date|code`（date 为查询日期，code 为带市场前缀的证券代码）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 查询日期（YYYY-MM-DD，缺省为当前 UTC 日期） |
| `code` | string | - | 证券代码（带市场前缀，如 sh603183） |
| `name` | string | - | 证券名称 |
| `suspend_date` | string | - | 停牌时间（YYYY-MM-DD） |
| `suspend_until` | string | - | 停牌截止时间（YYYY-MM-DD，可为 null） |
| `suspend_period` | string | - | 停牌期限（如“停牌一天”“连续停牌”） |
| `suspend_reason` | string | - | 停牌原因 |
| `market` | string | - | 所属市场（如“上交所主板”） |
| `expected_resume_date` | string | - | 预计复牌时间（YYYY-MM-DD，可为 null） |

## indexConstituent · 指数成分股

指数成分股全量清单及快照（对应 ashareapi /v1/index-constituent）：指数代码、成分股代码/名称、最新价、涨跌幅、市盈率、市净率、市值、流通市值、换手率；来自 AKShare 新浪指数成分接口，不提供权重。

- 域：市场参考
- 主键：`index_code|code`（index_code 为指数代码，code 为成分股代码）
- 默认参数：`{"index":"sh000300","limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `index_code` | string | - | 指数代码（带市场前缀，如 sh000300） |
| `code` | string | - | 成分股代码（带市场前缀，如 sh600000） |
| `name` | string | - | 成分股名称 |
| `price` | number | 元 | 最新价 |
| `change_pct` | number | % | 涨跌幅 |
| `pe_ttm` | number | 倍 | 市盈率 |
| `pb` | number | 倍 | 市净率 |
| `market_cap` | number | 万元 | 总市值 |
| `float_market_cap` | number | 万元 | 流通市值 |
| `turnover_rate` | number | % | 换手率 |

## buyback · 股份回购

A 股股份回购事件（对应 ashareapi /v1/buyback）：计划回购价格/数量/金额区间、占总股本比例、实施进度、已回购价格/数量/金额及最新公告日期；来自 AKShare 东方财富数据中心全市场回购列表，可按 code 筛选，按最新公告日期倒序。

- 域：股本股东
- 主键：`code|start_date`（code 为带市场前缀的股票代码，start_date 为回购起始时间）
- 默认参数：`{"limit":10}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀，如 sh688328） |
| `name` | string | - | 股票简称 |
| `latest_price` | number | 元 | 最新价 |
| `planned_price_cap` | number | 元 | 计划回购价格区间（上限） |
| `planned_shares_min` | number | 股 | 计划回购数量区间-下限 |
| `planned_shares_max` | number | 股 | 计划回购数量区间-上限 |
| `planned_ratio_min` | number | % | 占公告前一日总股本比例-下限 |
| `planned_ratio_max` | number | % | 占公告前一日总股本比例-上限 |
| `planned_amount_min` | number | 元 | 计划回购金额区间-下限 |
| `planned_amount_max` | number | 元 | 计划回购金额区间-上限 |
| `start_date` | string | - | 回购起始时间（YYYY-MM-DD） |
| `progress` | string | - | 实施进度 |
| `repurchased_price_min` | number | 元 | 已回购股份价格区间-下限 |
| `repurchased_price_max` | number | 元 | 已回购股份价格区间-上限 |
| `repurchased_shares` | number | 股 | 已回购股份数量 |
| `repurchased_amount` | number | 元 | 已回购金额 |
| `latest_notice_date` | string | - | 最新公告日期（YYYY-MM-DD） |

## blockTrade · 大宗交易

个股大宗交易历史（对应 ashareapi /v1/block-trade）：交易日期、代码/名称、涨跌幅、收盘价、成交价、折溢率、成交量/额、成交额占流通市值比例、买卖营业部；来自 AKShare 东方财富数据中心，按交易日期倒序。

- 域：交易参考
- 主键：`code|date|trade_price|buyer|seller|volume`（code、交易日期、成交价、买卖营业部与成交量组合唯一标识一笔大宗交易）
- 默认参数：`{"code":"sh600519","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `change_pct` | number | % | 涨跌幅 |
| `close_price` | number | 元 | 收盘价 |
| `trade_price` | number | 元 | 成交价 |
| `premium_discount` | number | % | 折溢率（源比例已换算为百分比） |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `amount_float_ratio` | number | % | 成交额/流通市值比例 |
| `buyer` | string | - | 买方营业部 |
| `seller` | string | - | 卖方营业部 |

## limitUp · 涨停池

按交易日的涨停池明细（对应 ashareapi /v1/limit-up 涨停池方向）：涨跌幅、最新价、成交额、流通/总市值、换手率、封板资金、首次/最后封板时间、炸板次数、涨停统计、连板数、所属行业；来自 AKShare 东方财富涨停板池接口（push2ex），默认当前 UTC 日期，盘中为实时快照。

- 域：市场情绪
- 主键：`date|code`（date 为查询日期，code 为带市场前缀的证券代码）
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 查询日期（YYYY-MM-DD，缺省为当前 UTC 日期） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `change_pct` | number | % | 涨跌幅 |
| `price` | number | 元 | 最新价 |
| `amount` | number | 元 | 成交额 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `turnover_rate` | number | % | 换手率 |
| `seal_amount` | number | 元 | 封板资金 |
| `first_seal_time` | string | - | 首次封板时间（HH:MM:SS） |
| `last_seal_time` | string | - | 最后封板时间（HH:MM:SS） |
| `broken_count` | number | - | 炸板次数 |
| `limit_stat` | string | - | 涨停统计（源“涨停统计”，如 3/3） |
| `streak` | number | - | 连板数 |
| `industry` | string | - | 所属行业 |

## brokenBoard · 炸板池

按交易日的炸板股池（对应 ashareapi /v1/broken-board）：涨跌幅、最新价、涨停价、成交额、流通/总市值、换手率、涨速、首次封板时间、炸板次数、涨停统计、振幅、所属行业；来自 AKShare 东方财富涨停板池接口（push2ex），默认当前 UTC 日期，盘中为实时快照。

- 域：市场情绪
- 主键：`date|code`（date 为查询日期，code 为带市场前缀的证券代码）
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 查询日期（YYYY-MM-DD，缺省为当前 UTC 日期） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `change_pct` | number | % | 涨跌幅 |
| `price` | number | 元 | 最新价 |
| `limit_price` | number | 元 | 涨停价 |
| `amount` | number | 元 | 成交额 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `turnover_rate` | number | % | 换手率 |
| `speed_pct` | number | % | 涨速 |
| `first_seal_time` | string | - | 首次封板时间（HH:MM:SS） |
| `broken_count` | number | - | 炸板次数 |
| `limit_stat` | string | - | 涨停统计（如 2/1） |
| `amplitude` | number | % | 振幅 |
| `industry` | string | - | 所属行业 |

## restrictedRelease · 限售解禁

个股限售解禁批次（对应 ashareapi /v1/events 的解禁事件方向）：解禁时间、股东数、解禁/实际解禁/未解禁数量、实际解禁市值、占总市值/流通市值比例、解禁前收盘价、限售股类型、解禁前后 20 日涨跌幅；来自 AKShare 东方财富数据中心，按解禁时间倒序。

- 域：股本股东
- 主键：`code|date`（code 为带市场前缀的证券代码，date 为解禁时间）
- 默认参数：`{"code":"sh600000","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 解禁时间（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `shareholder_count` | number | - | 解禁股东数 |
| `release_shares` | number | 股 | 解禁数量 |
| `actual_release_shares` | number | 股 | 实际解禁数量 |
| `unreleased_shares` | number | 股 | 未解禁数量 |
| `actual_release_market_value` | number | 元 | 实际解禁数量市值 |
| `total_market_cap_ratio` | number | % | 占总市值比例（源比例已换算为百分比） |
| `float_market_cap_ratio` | number | % | 占流通市值比例（源比例已换算为百分比） |
| `pre_release_close` | number | 元 | 解禁前一交易日收盘价 |
| `share_type` | string | - | 限售股类型 |
| `change_20d_before` | number | % | 解禁前20日涨跌幅 |
| `change_20d_after` | number | % | 解禁后20日涨跌幅 |

## ipoReview · IPO审核

IPO 上会/审核 pipeline（对应 ashareapi /v1/ipo 新股审核方向）：企业名称、股票简称/代码、上市板块、上会日期、审核状态、发审委委员、主承销商、发行数量、拟融资额、公告日期、上市日期；来自 AKShare 东方财富数据中心，按上会日期倒序。

- 域：新股发行
- 主键：`company_name|review_date`（company_name 为企业名称，review_date 为上会日期）
- 默认参数：`{"limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `company_name` | string | - | 企业名称 |
| `stock_short_name` | string | - | 股票简称 |
| `stock_code` | string | - | 股票代码（源代码，可能为受理代码如 A26161） |
| `board` | string | - | 上市板块 |
| `review_date` | string | - | 上会日期（YYYY-MM-DD） |
| `review_status` | string | - | 审核状态 |
| `committee` | string | - | 发审委委员 |
| `lead_underwriter` | string | - | 主承销商 |
| `issue_shares` | number | 股 | 发行数量 |
| `planned_funding` | number | 元 | 拟融资额 |
| `announcement_date` | string | - | 公告日期（YYYY-MM-DD） |
| `listing_date` | string | - | 上市日期（YYYY-MM-DD，可为 null） |

## lhbAgency · 龙虎榜机构榜

龙虎榜机构参与个股榜（对应 ashareapi /v1/lhb-agency）：收盘价、涨跌幅、买卖方机构数、机构买入/卖出/净买额、市场总成交额、机构净买额占比、换手率、流通市值、上榜原因、上榜日期；来自 AKShare 东方财富数据中心，按上榜日期倒序；默认最近 7 天。

- 域：交易参考
- 主键：`code|date|reason`（code、上榜日期与上榜原因组合唯一标识一条龙虎榜机构记录）
- 默认参数：`{"limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 上榜日期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `close_price` | number | 元 | 收盘价 |
| `change_pct` | number | % | 涨跌幅 |
| `buyer_institution_count` | number | - | 买方机构数 |
| `seller_institution_count` | number | - | 卖方机构数 |
| `institution_buy_amount` | number | 元 | 机构买入总额 |
| `institution_sell_amount` | number | 元 | 机构卖出总额 |
| `institution_net_buy` | number | 元 | 机构买入净额 |
| `market_amount` | number | 元 | 市场总成交额 |
| `net_buy_ratio` | number | % | 机构净买额占总成交额比 |
| `turnover_rate` | number | % | 换手率 |
| `float_market_cap` | number | 亿元 | 流通市值 |
| `reason` | string | - | 上榜原因 |

## lhbActiveSeats · 龙虎榜活跃营业部

龙虎榜活跃营业部榜（对应 ashareapi /v1/lhb 活跃席位方向）：营业部名称/代码、上榜日、买入/卖出个股数、买入/卖出总金额、总买卖净额、买入股票；来自 AKShare 东方财富数据中心，按上榜日期倒序；默认最近 7 天。

- 域：交易参考
- 主键：`seat_code|date`（seat_code 为营业部代码，date 为上榜日期；代码缺失时用营业部名称）
- 默认参数：`{"limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 上榜日期（YYYY-MM-DD） |
| `seat_name` | string | - | 营业部名称 |
| `seat_code` | string | - | 营业部代码 |
| `buy_stock_count` | number | - | 买入个股数 |
| `sell_stock_count` | number | - | 卖出个股数 |
| `buy_amount` | number | 元 | 买入总金额 |
| `sell_amount` | number | 元 | 卖出总金额 |
| `net_amount` | number | 元 | 总买卖净额 |
| `stocks_bought` | string | - | 买入股票（空格分隔的简称列表） |

## lhbSeats · 龙虎榜个股席位

个股龙虎榜买卖前五营业部席位（对应 ashareapi /v1/lhb-seats 方向）：买卖方向、名次、营业部名称、买入/卖出金额及占比、净额、上榜原因；来自 AKShare 东方财富数据中心，按买入/卖出两侧与名次排列；不含游资标记与 log_id。

- 域：交易参考
- 主键：`code|date|side|rank`（code、上榜日期、买卖方向与名次组合唯一标识一个席位）
- 默认参数：`{"code":"sh603991","date":"2026-12-15","limit":10}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 上榜日期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `side` | string | - | 买卖方向（“买入”/“卖出”一侧的席位列表） |
| `rank` | number | - | 名次（1–5） |
| `seat_name` | string | - | 交易营业部名称 |
| `buy_amount` | number | 元 | 买入金额 |
| `buy_ratio` | number | % | 买入金额占总成交比例（源比例已换算为百分比） |
| `sell_amount` | number | 元 | 卖出金额 |
| `sell_ratio` | number | % | 卖出金额占总成交比例（源比例已换算为百分比） |
| `net_amount` | number | 元 | 净额 |
| `reason` | string | - | 上榜原因 |

## lhbSeatRank · 龙虎榜营业部胜率排行

龙虎榜营业部上榜后表现排行（对应 ashareapi /v1/lhb 高胜率席位方向）：统计周期（近一月/近三月/近六月/近一年）与上榜后 1/2/3/5/10 日的买入次数、平均涨幅、上涨概率；来自 AKShare 东方财富数据中心，按 1 日上涨概率倒序（概率相同按 1 日买入次数）。

- 域：交易参考
- 主键：`period|seat_name`（统计周期与营业部名称组合唯一标识一条胜率排行记录）
- 默认参数：`{"period":"近一月","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `period` | string | - | 统计周期（近一月/近三月/近六月/近一年） |
| `seat_name` | string | - | 营业部名称 |
| `buy_count_1d` | number | - | 上榜后1天-买入次数 |
| `avg_return_1d` | number | % | 上榜后1天-平均涨幅 |
| `win_probability_1d` | number | % | 上榜后1天-上涨概率 |
| `buy_count_2d` | number | - | 上榜后2天-买入次数 |
| `avg_return_2d` | number | % | 上榜后2天-平均涨幅 |
| `win_probability_2d` | number | % | 上榜后2天-上涨概率 |
| `buy_count_3d` | number | - | 上榜后3天-买入次数 |
| `avg_return_3d` | number | % | 上榜后3天-平均涨幅 |
| `win_probability_3d` | number | % | 上榜后3天-上涨概率 |
| `buy_count_5d` | number | - | 上榜后5天-买入次数 |
| `avg_return_5d` | number | % | 上榜后5天-平均涨幅 |
| `win_probability_5d` | number | % | 上榜后5天-上涨概率 |
| `buy_count_10d` | number | - | 上榜后10天-买入次数 |
| `avg_return_10d` | number | % | 上榜后10天-平均涨幅 |
| `win_probability_10d` | number | % | 上榜后10天-上涨概率 |

## researchReport · 卖方研报

个股卖方研报列表与盈利预测（对应 ashareapi /v1/reports 与 /v1/consensus 方向）：股票简称、报告标题、东财评级、机构、近一月研报数、未来三个预测年度 EPS/PE、行业、日期、PDF 链接；来自 AKShare 东方财富数据中心，按日期倒序。

- 域：研报观点
- 主键：`stock_code|date|report_title|institution`（股票代码、报告日期、报告名称与机构组合唯一标识一条研报）
- 默认参数：`{"code":"sh600519","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `stock_code` | string | - | 股票代码（带市场前缀） |
| `stock_name` | string | - | 股票简称 |
| `report_title` | string | - | 报告名称 |
| `rating` | string | - | 东财评级 |
| `institution` | string | - | 机构 |
| `report_count_1m` | number | 篇 | 近一月个股研报数 |
| `forecast_year_1` | string | - | 预测年度1（源当前预测年度排序第1个） |
| `forecast_eps_1` | number | 元 | 预测年度1-盈利预测EPS |
| `forecast_pe_1` | number | 倍 | 预测年度1-盈利预测PE |
| `forecast_year_2` | string | - | 预测年度2 |
| `forecast_eps_2` | number | 元 | 预测年度2-盈利预测EPS |
| `forecast_pe_2` | number | 倍 | 预测年度2-盈利预测PE |
| `forecast_year_3` | string | - | 预测年度3 |
| `forecast_eps_3` | number | 元 | 预测年度3-盈利预测EPS |
| `forecast_pe_3` | number | 倍 | 预测年度3-盈利预测PE |
| `industry` | string | - | 行业 |
| `date` | string | - | 报告日期（YYYY-MM-DD） |
| `pdf_url` | string | - | 报告PDF链接 |

## chinaBondYield · 中债收益率曲线

中债收益率曲线（国债/商业银行普通债/中短期票据等）各期限到期收益率（对应 ashareapi 宏观利率/国债收益率方向）：曲线名称、日期、3月/6月/1年/3年/5年/7年/10年/30年收益率；来自 AKShare 中央结算公司中债收益率曲线，默认最近 30 天。

- 域：宏观
- 主键：`curve_name|date`（曲线名称与日期组合唯一标识一条收益率记录）
- 默认参数：`{"limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `curve_name` | string | - | 曲线名称 |
| `date` | string | - | 日期（YYYY-MM-DD） |
| `yield_3m` | number | % | 3月期限收益率 |
| `yield_6m` | number | % | 6月期限收益率 |
| `yield_1y` | number | % | 1年期限收益率 |
| `yield_3y` | number | % | 3年期限收益率 |
| `yield_5y` | number | % | 5年期限收益率 |
| `yield_7y` | number | % | 7年期限收益率 |
| `yield_10y` | number | % | 10年期限收益率 |
| `yield_30y` | number | % | 30年期限收益率 |

## chinaUsYield · 中美国债收益率

中国/美国国债收益率曲线与利差、GDP 年增率（对应 ashareapi 宏观利率/中美利差方向）：2/5/10/30 年收益率、10年-2年利差、GDP 年增率；来自 AKShare 东方财富数据中心，默认最近 30 天。

- 域：宏观
- 主键：`date`（日期唯一标识一天的收益率曲线记录）
- 默认参数：`{"limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 日期（YYYY-MM-DD） |
| `cn_yield_2y` | number | % | 中国国债收益率2年 |
| `cn_yield_5y` | number | % | 中国国债收益率5年 |
| `cn_yield_10y` | number | % | 中国国债收益率10年 |
| `cn_yield_30y` | number | % | 中国国债收益率30年 |
| `cn_yield_spread_10y2y` | number | 百分点 | 中国国债收益率10年-2年 |
| `cn_gdp_yoy` | number | % | 中国GDP年增率 |
| `us_yield_2y` | number | % | 美国国债收益率2年 |
| `us_yield_5y` | number | % | 美国国债收益率5年 |
| `us_yield_10y` | number | % | 美国国债收益率10年 |
| `us_yield_30y` | number | % | 美国国债收益率30年 |
| `us_yield_spread_10y2y` | number | 百分点 | 美国国债收益率10年-2年 |
| `us_gdp_yoy` | number | % | 美国GDP年增率 |

## lhbStockStats · 龙虎榜个股机构统计

个股龙虎榜机构统计（对应 ashareapi /v1/lhb 机构榜历史统计方向）：统计周期、收盘价/涨跌幅、龙虎榜成交金额、上榜次数、机构买入/卖出金额与次数、机构净买额、近1/3/6/1年涨跌幅；来自 AKShare 东方财富数据中心，按机构净买额倒序。

- 域：交易参考
- 主键：`period|code`（统计周期与证券代码组合唯一标识一条机构统计记录）
- 默认参数：`{"period":"近一月","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `period` | string | - | 统计周期（近一月/近三月/近六月/近一年） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `close_price` | number | 元 | 收盘价 |
| `change_pct` | number | % | 涨跌幅 |
| `lhb_amount` | number | 元 | 龙虎榜成交金额 |
| `lhb_count` | number | - | 上榜次数 |
| `institution_buy_amount` | number | 元 | 机构买入额 |
| `institution_buy_count` | number | - | 机构买入次数 |
| `institution_sell_amount` | number | 元 | 机构卖出额 |
| `institution_sell_count` | number | - | 机构卖出次数 |
| `institution_net_buy` | number | 元 | 机构净买额 |
| `return_1m` | number | % | 近1个月涨跌幅 |
| `return_3m` | number | % | 近3个月涨跌幅 |
| `return_6m` | number | % | 近6个月涨跌幅 |
| `return_1y` | number | % | 近1年涨跌幅 |

## lhbTraderStats · 龙虎榜营业部成交统计

龙虎榜营业部成交统计（对应 ashareapi /v1/lhb 活跃席位历史统计方向）：统计周期、营业部名称、龙虎榜成交金额、上榜次数、买入额/买入次数、卖出额/卖出次数；来自 AKShare 东方财富数据中心，按龙虎榜成交金额倒序。

- 域：交易参考
- 主键：`period|seat_name`（统计周期与营业部名称组合唯一标识一条营业部成交统计记录）
- 默认参数：`{"period":"近一月","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `period` | string | - | 统计周期（近一月/近三月/近六月/近一年） |
| `seat_name` | string | - | 营业部名称 |
| `lhb_amount` | number | 元 | 龙虎榜成交金额 |
| `lhb_count` | number | - | 上榜次数 |
| `buy_amount` | number | 元 | 买入额 |
| `buy_count` | number | - | 买入次数 |
| `sell_amount` | number | 元 | 卖出额 |
| `sell_count` | number | - | 卖出次数 |

## announcement · 上市公司公告

沪深京 A 股公告列表（对应 ashareapi /v1/evidence 公告方向）：证券代码/名称、公告标题、公告类型、公告日期、公告链接；来自 AKShare 东方财富公告接口，仅归档元数据与链接，不抓取公告正文/PDF；默认最近一个完整 UTC 日。

- 域：公告
- 主键：`code|date|title`（证券代码、公告日期与公告标题组合唯一标识一条公告元数据）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `title` | string | - | 公告标题 |
| `notice_type` | string | - | 公告类型 |
| `date` | string | - | 公告日期（YYYY-MM-DD） |
| `url` | string | - | 公告链接 |

## limitDown · 跌停板池

跌停板池（对应 ashareapi 短线与情绪方向，补齐涨停/炸板之外的跌停池）：代码/名称、涨跌幅/最新价、成交额、流通与总市值、动态市盈率、换手率、封单资金、最后封板时间、板上成交额、连续跌停、开板次数、所属行业；来自 AKShare 东方财富 push2ex 跌停板池。

- 域：市场情绪
- 主键：`code`（证券代码唯一标识当日跌停板池中的个股（按日期归档））
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `change_pct` | number | % | 涨跌幅 |
| `price` | number | 元 | 最新价 |
| `amount` | number | 元 | 成交额 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `dynamic_pe` | number | - | 动态市盈率 |
| `turnover_rate` | number | % | 换手率 |
| `seal_amount` | number | 元 | 封单资金 |
| `last_seal_time` | string | - | 最后封板时间（HH:MM:SS） |
| `seal_amount_board` | number | 元 | 板上成交额 |
| `consecutive_limit_down` | number | - | 连续跌停 |
| `open_count` | number | - | 开板次数 |
| `industry` | string | - | 所属行业 |

## strongPool · 强势股池

强势股池（补齐 ashareapi 短线与情绪方向的强势股/新高池）：代码/名称、涨跌幅/最新价/涨停价、成交额、流通与总市值、换手率、涨速、是否新高、量比、涨停统计、入选理由、所属行业；来自 AKShare 东方财富 push2ex 强势股池。

- 域：市场情绪
- 主键：`code`（证券代码唯一标识当日强势股池中的个股（按日期归档））
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `change_pct` | number | % | 涨跌幅 |
| `price` | number | 元 | 最新价 |
| `limit_price` | number | 元 | 涨停价 |
| `amount` | number | 元 | 成交额 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `turnover_rate` | number | % | 换手率 |
| `speed_pct` | number | % | 涨速 |
| `is_new_high` | string | - | 是否新高 |
| `volume_ratio` | number | - | 量比 |
| `limit_up_stats` | string | - | 涨停统计 |
| `reason` | string | - | 入选理由 |
| `industry` | string | - | 所属行业 |

## previousLimitUp · 昨日涨停池

昨日涨停池（补齐 ashareapi 短线与情绪方向的昨日涨停/涨停次日表现池）：代码/名称、涨跌幅/最新价/涨停价、成交额、流通与总市值、换手率、涨速、振幅、昨日封板时间、昨日连板数、涨停统计、所属行业；来自 AKShare 东方财富 push2ex 昨日涨停池。

- 域：市场情绪
- 主键：`code`（证券代码唯一标识当日昨日涨停池中的个股（按日期归档））
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `change_pct` | number | % | 涨跌幅 |
| `price` | number | 元 | 最新价 |
| `limit_price` | number | 元 | 涨停价 |
| `amount` | number | 元 | 成交额 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `turnover_rate` | number | % | 换手率 |
| `speed_pct` | number | % | 涨速 |
| `amplitude` | number | % | 振幅 |
| `previous_seal_time` | string | - | 昨日封板时间（HH:MM:SS） |
| `previous_streak` | number | - | 昨日连板数 |
| `limit_up_stats` | string | - | 涨停统计 |
| `industry` | string | - | 所属行业 |

## companyProfile · 公司简况

A 股公司简况（对应 ashareapi /v1/profile 公司资料方向）：公司中英文名称/曾用名、A/B/H 股代码与简称、入选指数、所属市场与行业、法人代表、注册资金、成立/上市日期、官网/邮箱/电话/传真、注册与办公地址、邮编、主营业务、经营范围、机构简介；来自 AKShare 巨潮资讯（CNINFO）公司资料接口，仅基本资料，不含行情估值与公告正文。

- 域：公司资料
- 主键：`code`（A 股代码唯一标识一家公司的简况记录）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | A 股代码（带市场前缀） |
| `company_name` | string | - | 公司名称 |
| `english_name` | string | - | 英文名称 |
| `former_names` | string | - | 曾用简称 |
| `short_name` | string | - | A股简称 |
| `b_share_code` | string | - | B股代码 |
| `b_share_name` | string | - | B股简称 |
| `h_share_code` | string | - | H股代码 |
| `h_share_name` | string | - | H股简称 |
| `indices` | string | - | 入选指数 |
| `market` | string | - | 所属市场 |
| `industry` | string | - | 所属行业 |
| `legal_representative` | string | - | 法人代表 |
| `registered_capital_wan` | number | 万元 | 注册资金（万元） |
| `founded_date` | string | - | 成立日期 |
| `listed_date` | string | - | 上市日期 |
| `website` | string | - | 官方网站 |
| `email` | string | - | 电子邮箱 |
| `phone` | string | - | 联系电话 |
| `fax` | string | - | 传真 |
| `registered_address` | string | - | 注册地址 |
| `office_address` | string | - | 办公地址 |
| `postal_code` | string | - | 邮政编码 |
| `main_business` | string | - | 主营业务 |
| `business_scope` | string | - | 经营范围 |
| `company_intro` | string | - | 机构简介 |
| `listing_status` | string | - | 上市状态（BaoStock 的 1 为 listed，0 为 delisted，未知为空） |
| `delisted_date` | string | - | 退市日期（BaoStock outDate，缺失为空） |

## businessComposition · 主营构成

A 股主营构成（按产品/地区/行业分类的营收、成本、利润与占比）：证券代码、报告日期、分类类型、主营构成、主营收入/收入比例、主营成本/成本比例、主营利润/利润比例、毛利率；来自 AKShare 东方财富主营构成接口，默认取最新报告期，按主营收入倒序。

- 域：公司资料
- 主键：`code|report_date|category_type|composition`（证券代码、报告日期、分类类型与主营构成组合唯一标识一条主营构成记录）
- 默认参数：`{"code":"sh600519","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `report_date` | string | - | 报告日期（YYYY-MM-DD） |
| `category_type` | string | - | 分类类型（按产品/地区/行业） |
| `composition` | string | - | 主营构成 |
| `revenue` | number | 元 | 主营收入 |
| `revenue_ratio` | number | 比例 | 收入比例（0-1） |
| `cost` | number | 元 | 主营成本 |
| `cost_ratio` | number | 比例 | 成本比例（0-1） |
| `profit` | number | 元 | 主营利润 |
| `profit_ratio` | number | 比例 | 利润比例（0-1） |
| `gross_margin` | number | 比例 | 毛利率（0-1） |

## etfSpot · ETF 实时行情

ETF 行情列表（对应 ashareapi /v1/etf 的 ETF 行情方向）：代码/名称、最新价/涨跌额/涨跌幅、买一/卖一、昨收/今开/最高/最低、成交量/成交额；来自 AKShare 新浪 ETF 列表接口，默认按成交额倒序取前 50 只。

- 域：ETF
- 主键：`code`（基金代码唯一标识一只 ETF 的行情记录（按日期归档））
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 基金代码（带市场前缀） |
| `name` | string | - | 基金名称 |
| `price` | number | 元 | 最新价 |
| `change` | number | 元 | 涨跌额 |
| `change_pct` | number | % | 涨跌幅 |
| `bid` | number | 元 | 买入价（买一） |
| `ask` | number | 元 | 卖出价（卖一） |
| `prev_close` | number | 元 | 昨收价 |
| `open` | number | 元 | 今开价 |
| `high` | number | 元 | 最高价 |
| `low` | number | 元 | 最低价 |
| `volume` | number | 份 | 成交量 |
| `amount` | number | 元 | 成交额 |

## convertibleBond · 可转债实时行情

可转债行情列表（对应 ashareapi 可转债/债券方向）：代码/名称、最新价/涨跌额/涨跌幅、买一/卖一、昨收/今开/最高/最低、成交量/成交额、行情时间；来自 AKShare 新浪可转债实时行情接口，默认按成交额倒序取前 50 只。

- 域：可转债
- 主键：`code`（转债代码唯一标识一只可转债的行情记录（按日期归档））
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 转债代码（带市场前缀） |
| `name` | string | - | 转债名称 |
| `price` | number | 元 | 最新价 |
| `change` | number | 元 | 涨跌额 |
| `change_pct` | number | % | 涨跌幅 |
| `bid` | number | 元 | 买入价（买一） |
| `ask` | number | 元 | 卖出价（卖一） |
| `prev_close` | number | 元 | 昨收/结算价 |
| `open` | number | 元 | 今开价 |
| `high` | number | 元 | 最高价 |
| `low` | number | 元 | 最低价 |
| `volume` | number | 张 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `ticktime` | string | - | 行情时间（HH:MM:SS） |

## convertibleBondTerms · 可转债条款与估值

可转债条款与估值（对应 ashareapi 可转债基本面方向）：转债代码/简称、申购日期/代码/上限、正股代码/简称/正股价、转股价/转股价值/债现价/转股溢价率、原股东配售股权登记日与每股配售额、发行规模、中签号发布日/中签率、上市时间、信用评级；来自 AKShare 东方财富可转债列表，默认按源顺序取前 50 条。

- 域：可转债
- 主键：`code`（转债代码唯一标识一只可转债的条款与估值快照（按日期归档））
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 转债代码（带市场前缀） |
| `name` | string | - | 转债简称 |
| `subscription_date` | string | - | 申购日期 |
| `subscription_code` | string | - | 申购代码 |
| `subscription_limit` | number | 万元 | 申购上限 |
| `stock_code` | string | - | 正股代码（带市场前缀） |
| `stock_name` | string | - | 正股简称 |
| `stock_price` | number | 元 | 正股价 |
| `conversion_price` | number | 元 | 转股价 |
| `conversion_value` | number | 元 | 转股价值 |
| `bond_price` | number | 元 | 债现价 |
| `conversion_premium_rate` | number | % | 转股溢价率 |
| `record_date` | string | - | 原股东配售股权登记日 |
| `allotment_per_share` | number | 元 | 每股配售额 |
| `issue_size` | number | 亿元 | 发行规模 |
| `lottery_date` | string | - | 中签号发布日 |
| `lottery_rate` | number | 比例 | 中签率（0-1） |
| `listing_date` | string | - | 上市时间 |
| `credit_rating` | string | - | 信用评级 |

## shareCapital · 股本变动

A 股股本变动（对应 ashareapi snapshot 的股本方向）：证券代码/简称、变动/公告日期、变动原因、总股本、已流通股份、流通受限股份、人民币普通股、国家持股、国有法人持股、境内/境外法人持股、自然人持股、内部职工股、高管股、优先股、H/B 股、其他未流通股、控股股东与实际控制人；来自 AKShare 巨潮资讯（CNINFO）股本变动接口，单位万股，默认近 10 年、按变动日期倒序。

- 域：公司资料
- 主键：`code|change_date|change_reason`（证券代码、变动日期与变动原因组合唯一标识一条股本变动记录）
- 默认参数：`{"code":"sh600519","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `change_date` | string | - | 变动日期 |
| `announcement_date` | string | - | 公告日期 |
| `change_reason` | string | - | 变动原因 |
| `total_shares` | number | 万股 | 总股本 |
| `tradable_shares` | number | 万股 | 已流通股份 |
| `restricted_shares` | number | 万股 | 流通受限股份 |
| `rmb_ordinary_shares` | number | 万股 | 人民币普通股 |
| `state_shares` | number | 万股 | 国家持股 |
| `state_legal_person_shares` | number | 万股 | 国有法人持股 |
| `domestic_legal_person_shares` | number | 万股 | 境内法人持股 |
| `overseas_legal_person_shares` | number | 万股 | 境外法人持股 |
| `natural_person_shares` | number | 万股 | 自然人持股 |
| `employee_shares` | number | 万股 | 内部职工股 |
| `senior_management_shares` | number | 万股 | 高管股 |
| `preferred_shares` | number | 万股 | 优先股 |
| `h_shares` | number | 万股 | 境外上市外资股-H股 |
| `b_shares` | number | 万股 | 境内上市外资股-B股 |
| `other_untradable_shares` | number | 万股 | 其他未流通股 |
| `controlling_shareholder` | string | - | 控股股东、实际控制人 |

## valuation · 估值历史

A 股估值/市值历史序列（对应 ashareapi snapshot 的估值与市值方向）：证券代码、指标（总市值/市盈率(TTM)/市盈率(静)/市净率）、日期、数值、单位；来自 AKShare 百度股市通估值接口，默认市盈率(TTM)、近一年、按日期倒序取最近 30 条。

- 域：估值
- 主键：`code|indicator|date`（证券代码、估值指标与日期组合唯一标识一条估值历史记录）
- 默认参数：`{"code":"sh600519","indicator":"市盈率(TTM)","period":"近一年","limit":30}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `indicator` | string | - | 估值指标（总市值/市盈率(TTM)/市盈率(静)/市净率） |
| `date` | string | - | 日期（YYYY-MM-DD） |
| `value` | number | - | 指标数值 |
| `unit` | string | - | 单位（总市值为亿元，其余为倍） |

## controllerHoldings · 实际控制人持股变动

实际控制人/控股股东持股变动事件（对应 ashareapi 事件与股东研究方向）：证券代码/简称、变动日期、实际控制人名称、控股数量、控股比例、直接控制人名称、控制类型；来自 AKShare 巨潮资讯（CNINFO）实际控制人持股变动接口，按变动日期倒序，默认取前 50 条。

- 域：股东股本
- 主键：`code|change_date|controller_name|control_type`（证券代码、变动日期、实际控制人名称与控制类型组合唯一标识一条控制人持股变动记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `change_date` | string | - | 变动日期 |
| `controller_name` | string | - | 实际控制人名称 |
| `controlled_shares` | number | 万股 | 控股数量 |
| `controlled_ratio` | number | % | 控股比例 |
| `direct_controller_name` | string | - | 直接控制人名称 |
| `control_type` | string | - | 控制类型（单独控制/实际控制人/一致行动人/家族控制） |

## aShareSpot · A 股实时行情

A 股全市场实时行情快照（对应 ashareapi snapshot 的价格与盘口方向）：证券代码/名称、最新价、涨跌额、涨跌幅、买一/卖一、昨收/今开/最高/最低、成交量（股）、成交额（元）、行情时间，以及派生振幅/均价；来自 AKShare 新浪 A 股实时行情接口，默认按成交额倒序取前 50 条。

- 域：行情
- 主键：`code`（证券代码唯一标识一只 A 股的实时行情快照（按日期归档））
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券名称 |
| `price` | number | 元 | 最新价 |
| `change` | number | 元 | 涨跌额 |
| `change_pct` | number | % | 涨跌幅 |
| `bid` | number | 元 | 买一价 |
| `ask` | number | 元 | 卖一价 |
| `prev_close` | number | 元 | 昨收 |
| `open` | number | 元 | 今开 |
| `high` | number | 元 | 最高 |
| `low` | number | 元 | 最低 |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `ticktime` | string | - | 行情时间（HH:MM:SS） |
| `amplitude` | number | % | 振幅（(最高−最低)/昨收×100；昨收缺失或≤0 为 null） |
| `avg_price` | number | 元/股 | 均价（成交额/成交量，元/股；成交量缺失或≤0 为 null） |
| `currency` | string | - | 币种（A 股实时快照固定为 CNY） |
| `bid2` | number | 元 | 买二价（五档盘口；easyquotation 腾讯源提供，新浪 L1 源为 null） |
| `bid3` | number | 元 | 买三价 |
| `bid4` | number | 元 | 买四价 |
| `bid5` | number | 元 | 买五价 |
| `ask2` | number | 元 | 卖二价 |
| `ask3` | number | 元 | 卖三价 |
| `ask4` | number | 元 | 卖四价 |
| `ask5` | number | 元 | 卖五价 |
| `bid1_volume` | number | 手 | 买一挂单量（手；easyquotation 原始为股，/100 换算） |
| `bid2_volume` | number | 手 | 买二挂单量（手） |
| `bid3_volume` | number | 手 | 买三挂单量（手） |
| `bid4_volume` | number | 手 | 买四挂单量（手） |
| `bid5_volume` | number | 手 | 买五挂单量（手） |
| `ask1_volume` | number | 手 | 卖一挂单量（手） |
| `ask2_volume` | number | 手 | 卖二挂单量（手） |
| `ask3_volume` | number | 手 | 卖三挂单量（手） |
| `ask4_volume` | number | 手 | 卖四挂单量（手） |
| `ask5_volume` | number | 手 | 卖五挂单量（手） |
| `pe_dynamic` | number | 倍 | 动态市盈率（easyquotation 腾讯源：市盈(动)；新浪 L1 源为 null） |
| `float_market_cap` | number | 亿元 | 流通市值（腾讯） |
| `limit_up` | number | 元 | 涨停价（easyquotation 腾讯源） |
| `limit_down` | number | 元 | 跌停价（easyquotation 腾讯源） |
| `volume_ratio` | number | - | 量比（easyquotation 腾讯源） |
| `bid_ask_diff` | number | - | 委差（easyquotation 腾讯源；买卖盘挂单量差，单位/口径需核对） |
| `turnover_rate` | number | % | 换手率 |
| `pe_ttm` | number | 倍 | 滚动市盈率 |
| `total_market_cap` | number | 亿元 | 总市值 |
| `main_net` | number | 元 | 主力净流入 |
| `main_pct` | number | % | 主力净流入占成交额比例 |
| `super_large_net` | number | 元 | 超大单净流入 |
| `flow_source` | string | - | 资金流口径 eastmoney 或 tencent。不同口径不可混比 |

## conceptSummary · 概念题材动态

同花顺概念题材动态（对应 ashareapi 题材/板块方向）：日期、概念名称、驱动事件、龙头股、成分股数量；来自 AKShare 同花顺概念板块题材概念动态接口，默认按日期倒序取前 50 条。

- 域：板块题材
- 主键：`date|concept_name`（日期与概念名称组合唯一标识一条概念题材动态）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 日期（YYYY-MM-DD） |
| `concept_name` | string | - | 概念名称 |
| `driver_event` | string | - | 驱动事件 |
| `leader_stock` | string | - | 龙头股（源为 -- 时保持 null） |
| `constituent_count` | number | 只 | 成分股数量 |

## boardIndex · 板块指数历史

同花顺概念/行业板块指数历史（对应 ashareapi 板块与题材行情方向）：板块类型、板块名称、日期、开盘/最高/最低/收盘、成交量、成交额；来自 AKShare 同花顺板块指数接口，默认行业板块“半导体”、近 60 天、按日期倒序取最近 30 条。

- 域：板块题材
- 主键：`board_type|symbol|date`（板块类型、板块名称与日期组合唯一标识一条板块指数历史记录）
- 默认参数：`{"board_type":"industry","symbol":"半导体","limit":30}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `board_type` | string | - | 板块类型（industry/concept） |
| `symbol` | string | - | 板块名称 |
| `date` | string | - | 日期（YYYY-MM-DD） |
| `open` | number | - | 开盘 |
| `high` | number | - | 最高 |
| `low` | number | - | 最低 |
| `close` | number | - | 收盘 |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |

## earningsForecast · 业绩预告

A 股业绩预告（对应 ashareapi 事件/财务方向）：报告期、证券代码/简称、预测指标、业绩变动说明、预测数值、业绩变动幅度、变动原因、预告类型、上年同期值、公告日期；来自 AKShare 东方财富业绩预告接口，默认报告期 2026-09-30、按公告日期倒序取前 50 条。

- 域：财务事件
- 主键：`report_date|code|indicator`（报告期、证券代码与预测指标组合唯一标识一条业绩预告记录）
- 默认参数：`{"report_date":"20260930","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `indicator` | string | - | 预测指标 |
| `forecast_change` | string | - | 业绩变动说明 |
| `forecast_value` | number | 元 | 预测数值 |
| `forecast_change_pct` | number | % | 业绩变动幅度 |
| `forecast_reason` | string | - | 业绩变动原因 |
| `forecast_type` | string | - | 预告类型（预增/略增/预减等） |
| `prior_year_value` | number | 元 | 上年同期值 |
| `announcement_date` | string | - | 公告日期 |

## disclosureSchedule · 业绩预约披露

A 股定期报告预约披露时间（对应 ashareapi disclosure 方向）：报告期、市场板块、证券代码/简称、首次预约时间、一次/二次/三次变更日期、实际披露时间；来自 AKShare 东方财富预约披露时间接口，默认沪深 A 股、报告期 2026-09-30、按首次预约时间倒序取前 50 条。

- 域：财务事件
- 主键：`report_date|market|code`（报告期、市场板块与证券代码组合唯一标识一条预约披露记录）
- 默认参数：`{"market":"沪深A股","report_date":"20260930","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `market` | string | - | 市场板块（沪深A股/沪市A股/科创板/深市A股/创业板/京市A股/ST板） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `first_appointment` | string | - | 首次预约时间 |
| `first_change` | string | - | 一次变更日期 |
| `second_change` | string | - | 二次变更日期 |
| `third_change` | string | - | 三次变更日期 |
| `actual_disclosure` | string | - | 实际披露时间 |

## earningsExpress · 业绩快报

A 股业绩快报（对应 ashareapi 财务/事件方向）：报告期、证券代码/简称、每股收益、营业收入及去年同期/同比/环比、净利润及去年同期/同比/环比、每股净资产、净资产收益率、所处行业、公告日期；来自 AKShare 东方财富业绩快报接口，默认报告期 2026-09-30、按公告日期倒序、limit=50。

- 域：财务事件
- 主键：`report_date|code`（报告期与证券代码组合唯一标识一条业绩快报）
- 默认参数：`{"report_date":"20260930","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `eps` | number | 元/股 | 每股收益 |
| `revenue` | number | 元 | 营业收入 |
| `revenue_last_year` | number | 元 | 营业收入-去年同期 |
| `revenue_yoy` | number | % | 营业收入-同比增长 |
| `revenue_qoq` | number | % | 营业收入-季度环比增长 |
| `net_profit` | number | 元 | 净利润 |
| `net_profit_last_year` | number | 元 | 净利润-去年同期 |
| `net_profit_yoy` | number | % | 净利润-同比增长 |
| `net_profit_qoq` | number | % | 净利润-季度环比增长 |
| `bvps` | number | 元/股 | 每股净资产 |
| `roe` | number | % | 净资产收益率 |
| `industry` | string | - | 所处行业 |
| `announcement_date` | string | - | 公告日期 |

## earningsReport · 业绩报表

A 股业绩报表（对应 ashareapi 财务/事件方向）：报告期、证券代码/简称、每股收益、营业总收入及同比/环比、净利润及同比/环比、每股净资产、净资产收益率、每股经营现金流量、销售毛利率、所处行业、最新公告日期；来自 AKShare 东方财富业绩报表接口，默认报告期 2026-09-30、按公告日期倒序、limit=50。

- 域：财务事件
- 主键：`report_date|code`（报告期与证券代码组合唯一标识一条业绩报表）
- 默认参数：`{"report_date":"20260930","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `eps` | number | 元/股 | 每股收益 |
| `total_revenue` | number | 元 | 营业总收入 |
| `revenue_yoy` | number | % | 营业总收入-同比增长 |
| `revenue_qoq` | number | % | 营业总收入-季度环比增长 |
| `net_profit` | number | 元 | 净利润 |
| `net_profit_yoy` | number | % | 净利润-同比增长 |
| `net_profit_qoq` | number | % | 净利润-季度环比增长 |
| `bvps` | number | 元/股 | 每股净资产 |
| `roe` | number | % | 净资产收益率 |
| `operating_cash_flow_per_share` | number | 元/股 | 每股经营现金流量 |
| `gross_margin` | number | % | 销售毛利率 |
| `industry` | string | - | 所处行业 |
| `announcement_date` | string | - | 最新公告日期 |

## equityPledge · 股权质押

A 股股权质押市场概况（对应 ashareapi 股东风险/事件方向）：交易日期、A股质押总比例、质押公司数量、质押笔数、质押总股数、质押总市值、沪深300指数、涨跌幅；来自 AKShare 东方财富股权质押市场概况接口，默认按日期倒序取最近 30 条。

- 域：股东风险
- 主键：`trade_date`（交易日期唯一标识一条股权质押市场概况记录）
- 默认参数：`{"limit":30}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 交易日期（YYYY-MM-DD） |
| `pledge_ratio_pct` | number | % | A股质押总比例 |
| `pledge_company_count` | number | 家 | 质押公司数量 |
| `pledge_count` | number | 笔 | 质押笔数 |
| `pledge_shares` | number | 万股 | 质押总股数 |
| `pledge_market_value` | number | 万元 | 质押总市值 |
| `hs300_index` | number | - | 沪深300指数 |
| `hs300_change_pct` | number | % | 沪深300涨跌幅 |

## equityPledgeDetail · 股权质押明细

个股股权质押明细（对应 ashareapi 股东风险/事件方向）：证券代码/简称、股东名称、质押股份数量、占所持股份比例、占总股本比例、质押机构、最新价、质押日收盘价、预估平仓线、质押开始/结束日期、状态、公告日期；来自 AKShare 东方财富个股股权质押明细接口，默认 sz002008、按公告日期倒序取前 30 条。

- 域：股东风险
- 主键：`code|shareholder|pledge_start_date|pledge_shares|announcement_date`（证券代码、股东名称、质押开始日期、质押数量与公告日期组合唯一标识一条质押明细）
- 默认参数：`{"code":"sz002008","limit":30}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `shareholder` | string | - | 股东名称 |
| `pledge_shares` | number | 股 | 质押股份数量 |
| `pledge_holdings_ratio` | number | % | 占所持股份比例 |
| `pledge_total_ratio` | number | % | 占总股本比例 |
| `pledge_institution` | string | - | 质押机构 |
| `latest_price` | number | 元 | 最新价 |
| `pledge_close_price` | number | 元 | 质押日收盘价 |
| `estimated_liquidation_price` | number | 元 | 预估平仓线 |
| `pledge_start_date` | string | - | 质押开始日期 |
| `pledge_end_date` | string | - | 质押结束日期 |
| `status` | string | - | 状态（未解押/已解押） |
| `announcement_date` | string | - | 公告日期 |

## managementHoldings · 董监高增减持（沪市）

沪市 A 股董监高持股变动（对应 ashareapi 高管/事件方向）：公司代码/名称、姓名、职务、股票种类、货币种类、本次变动前持股数、变动数、变动平均价格、变动后持股数、变动原因、变动日期、填报日期；来自 AKShare 上交所董监高持股变动接口，默认 sh600000、按变动日期倒序、limit=50；深市/北交所暂未接入。

- 域：股东风险
- 主键：`code|person|change_date|change_shares|filing_date`（公司代码、姓名、变动日期、变动数与填报日期组合唯一标识一条董监高持股变动）
- 默认参数：`{"code":"sh600000","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 公司代码（带市场前缀，沪市 sh） |
| `name` | string | - | 公司名称 |
| `person` | string | - | 姓名 |
| `position` | string | - | 职务 |
| `share_type` | string | - | 股票种类 |
| `currency` | string | - | 货币种类 |
| `shares_before` | number | 股 | 本次变动前持股数 |
| `change_shares` | number | 股 | 变动数（正为增持、负为减持） |
| `average_price` | number | 元 | 本次变动平均价格 |
| `shares_after` | number | 股 | 变动后持股数 |
| `reason` | string | - | 变动原因 |
| `change_date` | string | - | 变动日期 |
| `filing_date` | string | - | 填报日期 |

## managementHoldingsBse · 董监高增减持（北交所）

北交所董监高持股变动（对应 ashareapi 高管/事件方向）：证券代码/简称、姓名、职务、变动日期、变动股数、变动前持股数、变动后持股数、变动均价、变动原因；来自 AKShare 北交所董监高持股变动接口，默认 bj430489、按变动日期倒序、limit=50；深市暂未接入（深交所接口当前连接失败）。

- 域：股东风险
- 主键：`code|person|change_date|change_shares|shares_after`（证券代码、姓名、变动日期、变动股数与变动后持股数组合唯一标识一条北交所董监高持股变动）
- 默认参数：`{"code":"bj430489","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀，北交所 bj） |
| `name` | string | - | 证券简称 |
| `person` | string | - | 姓名 |
| `position` | string | - | 职务 |
| `change_date` | string | - | 变动日期 |
| `change_shares` | number | 万股 | 变动股数（正为增持、负为减持） |
| `shares_before` | number | 万股 | 变动前持股数 |
| `shares_after` | number | 万股 | 变动后持股数 |
| `average_price` | number | 元 | 变动均价 |
| `reason` | string | - | 变动原因 |

## managementHoldingsThs · 董监高增减持（同花顺）

A 股董监高及相关人员持股变动（对应 ashareapi 高管/事件方向）：证券代码/简称、变动日期、变动人、与公司高管关系、增减方向、变动数量、变动均价、剩余股数、股份变动途径；来自 AKShare 同花顺接口（非 push2），默认 sz002008、按变动日期倒序、limit=50；覆盖深市，并补充关系与变动途径字段（数值由源文本换算为万股/元，未披露为 null）。

- 域：股东风险
- 主键：`code|person|change_date|change_direction|change_shares|change_channel`（证券代码、变动人、变动日期、方向、变动数量与途径组合唯一标识一条持股变动）
- 默认参数：`{"code":"sz002008","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `change_date` | string | - | 变动日期 |
| `person` | string | - | 变动人 |
| `relationship` | string | - | 与公司高管关系 |
| `change_direction` | string | - | 增减方向（增持/减持） |
| `change_shares` | number | 万股 | 变动数量 |
| `average_price` | number | 元 | 交易均价 |
| `remaining_shares` | number | 万股 | 剩余股数 |
| `change_channel` | string | - | 股份变动途径 |

## institutionalResearch · 机构调研统计

A 股机构调研统计（对应 ashareapi 机构调研/事件方向）：证券代码/简称、最新价、涨跌幅、接待机构数量、接待方式、接待人员、接待地点、接待日期、公告日期；来自 AKShare 东方财富机构调研统计接口，默认起始日期 2026-12-01、按接待日期倒序、limit=50；不含调研明细与会议纪要正文。

- 域：机构动向
- 主键：`code|reception_date|announcement_date|reception_mode`（证券代码、接待日期、公告日期与接待方式组合唯一标识一条机构调研统计）
- 默认参数：`{"date":"20261201","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `latest_price` | number | 元 | 最新价 |
| `change_pct` | number | % | 涨跌幅 |
| `institution_count` | number | 家 | 接待机构数量 |
| `reception_mode` | string | - | 接待方式 |
| `reception_personnel` | string | - | 接待人员 |
| `reception_place` | string | - | 接待地点 |
| `reception_date` | string | - | 接待日期 |
| `announcement_date` | string | - | 公告日期 |

## institutionalResearchDetail · 机构调研明细

A 股机构调研明细（对应 ashareapi 机构调研/事件方向）：证券代码/简称、最新价、涨跌幅、调研机构、机构类型、调研人员、接待方式、接待人员、接待地点、调研日期、公告日期；来自 AKShare 东方财富机构调研明细接口，默认起始日期 2026-12-01、按调研日期倒序、limit=50；不含会议纪要与问答正文。

- 域：机构动向
- 主键：`code|research_date|announcement_date|institution|reception_mode`（证券代码、调研日期、公告日期、调研机构与接待方式组合唯一标识一条机构调研明细）
- 默认参数：`{"date":"20261201","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `latest_price` | number | 元 | 最新价 |
| `change_pct` | number | % | 涨跌幅 |
| `institution` | string | - | 调研机构 |
| `institution_type` | string | - | 机构类型 |
| `researcher` | string | - | 调研人员 |
| `reception_mode` | string | - | 接待方式 |
| `reception_personnel` | string | - | 接待人员 |
| `reception_place` | string | - | 接待地点 |
| `research_date` | string | - | 调研日期 |
| `announcement_date` | string | - | 公告日期 |

## institutionalResearchObjects · 机构调研对象

A 股机构调研对象汇总（供 DSH events_data 的 dy.obj 替换使用）：来自 AKShare 东方财富机构调研明细接口 stock_jgdy_detail_em，按 证券代码+调研日期+公告日期 聚合调研机构，reception_object 为去重后的调研机构名称（顿号连接），并给出机构家数、机构类型、接待方式/地点；默认起始日期 2026-12-01、按公告日期与调研日期倒序、limit=50（为 0-20000 条事件上限）；不含调研纪要与问答正文，机构名称以源披露为准。

- 域：机构动向
- 主键：`code|research_date|announcement_date`（证券代码、调研日期与公告日期组合唯一标识一次机构调研的调研对象汇总）
- 默认参数：`{"date":"20261201","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `reception_object` | string | - | 接待对象（调研机构名称去重后用顿号连接；源未披露时为空） |
| `institution_count` | number | 家 | 调研机构数量（按 reception_object 去重后计数） |
| `institution_types` | string | - | 机构类型去重后顿号连接 |
| `reception_mode` | string | - | 接待方式去重后顿号连接 |
| `reception_place` | string | - | 接待地点（同次调研有多个地点时用分号连接） |
| `research_date` | string | - | 调研日期（YYYY-MM-DD） |
| `announcement_date` | string | - | 公告日期（YYYY-MM-DD） |

## marginTrading · 融资融券明细（沪深，market=sh/sz/all）

融资融券明细（对应 ashareapi 融资融券方向）：信用交易日期、标的证券代码/简称、融资余额、融资买入额、融资偿还额、融券余量、融券卖出量、融券偿还量；来自 AKShare 上交所 stock_margin_detail_sse 与深交所 stock_margin_detail_szse。market 缺省 sh，可传 sz 或 all（SH+SZ 合并）；按融资余额倒序、limit=50；深市源没有融资偿还额/融券偿还量两列，相应字段为 null，不伪造。

- 域：资金动向
- 主键：`trade_date|code`（信用交易日期与标的证券代码组合唯一标识一条融资融券明细）
- 默认参数：`{"date":"20261215","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 信用交易日期（YYYY-MM-DD） |
| `code` | string | - | 标的证券代码（带市场前缀） |
| `name` | string | - | 标的证券简称 |
| `financing_balance` | number | 元 | 融资余额 |
| `financing_buy` | number | 元 | 融资买入额 |
| `financing_repay` | number | 元 | 融资偿还额 |
| `securities_lending_balance` | number | 股 | 融券余量 |
| `securities_lending_sell` | number | 股 | 融券卖出量 |
| `securities_lending_repay` | number | 股 | 融券偿还量 |

## marginSummary · 融资融券汇总（沪市）

沪市融资融券市场汇总（对应 ashareapi 融资融券方向）：信用交易日期、融资余额、融资买入额、融券余量、融券余量金额、融券卖出量、融资融券余额；来自 AKShare 上交所融资融券汇总接口，默认区间 2026-12-01 至 2026-12-15、按交易日倒序、limit=50；仅上交所口径。

- 域：资金动向
- 主键：`trade_date`（信用交易日期唯一标识一条沪市融资融券汇总记录）
- 默认参数：`{"start_date":"20261201","end_date":"20261215","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 信用交易日期（YYYY-MM-DD） |
| `financing_balance` | number | 元 | 融资余额 |
| `financing_buy` | number | 元 | 融资买入额 |
| `securities_lending_balance` | number | 股 | 融券余量 |
| `securities_lending_value` | number | 元 | 融券余量金额 |
| `securities_lending_sell` | number | 股 | 融券卖出量 |
| `margin_total_balance` | number | 元 | 融资融券余额 |

## northboundFlow · 北向资金

北向资金历史流向（对应 ashareapi 北向资金方向）：交易日期、当日成交净买额、买入成交额、卖出成交额、成交额、历史累计净买额、当日资金流入、当日余额、持股市值、领涨股/涨跌幅/代码、沪深300及涨跌幅；来自 AKShare 东方财富沪深港通历史数据接口（symbol=北向资金），默认按交易日倒序、limit=50；2024-08 之后当日成交净买额不再披露时为 null，但保留买入/卖出成交额并可派生 deal_amount=买入成交额+卖出成交额；仅北向资金口径，deal_amount 不是净流入。

- 域：资金动向
- 主键：`trade_date`（交易日期唯一标识一条北向资金历史流向记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 交易日期（YYYY-MM-DD） |
| `net_buy` | number | 亿元 | 当日成交净买额（2024-08 后未披露时为 null） |
| `buy_amount` | number | 亿元 | 买入成交额 |
| `sell_amount` | number | 亿元 | 卖出成交额 |
| `deal_amount` | number | 亿元 | 成交额（买入成交额+卖出成交额，派生；不是净流入） |
| `cumulative_net_buy` | number | 万亿元 | 历史累计净买额（北向资金口径） |
| `inflow` | number | 亿元 | 当日资金流入 |
| `balance` | number | 亿元 | 当日余额 |
| `holding_market_value` | number | 元 | 持股市值 |
| `leading_stock` | string | - | 领涨股 |
| `leading_stock_change_pct` | number | % | 领涨股-涨跌幅 |
| `benchmark_index` | number | - | 沪深300 |
| `benchmark_change_pct` | number | % | 沪深300-涨跌幅 |
| `leading_stock_code` | string | - | 领涨股-代码 |

## southboundFlow · 南向资金

南向资金历史流向（对应 ashareapi 南向资金方向）：交易日期、当日成交净买额、买入成交额、卖出成交额、成交额、历史累计净买额、当日资金流入、当日余额、持股市值、领涨股/涨跌幅/代码、基准指数及涨跌幅；来自 AKShare 东方财富沪深港通历史数据接口（symbol=南向资金），默认按交易日倒序、limit=50；至少净买额或成交额之一非空才保留；源基准列名为“沪深300”但南向口径数值为恒生指数，源未标注持股市值币种，使用时须复核单位口径。

- 域：资金动向
- 主键：`trade_date`（交易日期唯一标识一条南向资金历史流向记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 交易日期（YYYY-MM-DD） |
| `net_buy` | number | 亿元 | 当日成交净买额 |
| `buy_amount` | number | 亿元 | 买入成交额 |
| `sell_amount` | number | 亿元 | 卖出成交额 |
| `deal_amount` | number | 亿元 | 成交额（买入成交额+卖出成交额，派生；不是净流入） |
| `cumulative_net_buy` | number | 万亿元 | 历史累计净买额（南向资金口径） |
| `inflow` | number | 亿元 | 当日资金流入 |
| `balance` | number | 亿元 | 当日余额 |
| `holding_market_value` | number | 元 | 持股市值（源未标注币种） |
| `leading_stock` | string | - | 领涨股 |
| `leading_stock_change_pct` | number | % | 领涨股-涨跌幅 |
| `benchmark_index` | number | - | 基准指数（南向口径为恒生指数，源列名“沪深300”） |
| `benchmark_change_pct` | number | % | 基准指数-涨跌幅（源列名“沪深300-涨跌幅”） |
| `leading_stock_code` | string | - | 领涨股-代码（港股代码） |

## northboundHoldings · 北向持股（个股）

个股北向持股历史（对应 ashareapi 北向持股方向）：持股日期、当日收盘价、当日涨跌幅、持股数量、持股市值、持股数量占A股百分比、今日增持股数、今日增持资金、今日持股市值变化；来自 AKShare 东方财富沪深港通个股持股接口，默认 sh600519、按持股日期倒序、limit=50；源日度数据止于 2024-08-16。

- 域：资金动向
- 主键：`trade_date`（持股日期唯一标识个股北向持股的一条日度记录）
- 默认参数：`{"code":"sh600519","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 持股日期（YYYY-MM-DD） |
| `close_price` | number | 元 | 当日收盘价 |
| `change_pct` | number | % | 当日涨跌幅 |
| `holding_shares` | number | 股 | 持股数量 |
| `holding_market_value` | number | 元 | 持股市值 |
| `holding_ratio` | number | % | 持股数量占A股百分比 |
| `holding_change_shares` | number | 股 | 今日增持股数 |
| `holding_change_value` | number | 元 | 今日增持资金 |
| `holding_market_value_change` | number | 元 | 今日持股市值变化 |

## northboundHoldingsDetail · 北向持股明细（个股机构）

个股北向持股机构明细（对应 ashareapi 北向持股方向）：持股日期、当日收盘价、当日涨跌幅、机构名称、持股数量、持股市值、持股数量占A股百分比、持股市值变化-1日/5日/10日；来自 AKShare 东方财富沪深港通个股持股详情接口，默认 sh600519、区间 2024-08-01 至 2024-08-16、按持股日期倒序、limit=50；仅机构明细口径。

- 域：资金动向
- 主键：`trade_date|institution`（持股日期与机构名称组合唯一标识一条个股北向持股机构明细）
- 默认参数：`{"code":"sh600519","start_date":"20240801","end_date":"20240816","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 持股日期（YYYY-MM-DD） |
| `close_price` | number | 元 | 当日收盘价 |
| `change_pct` | number | % | 当日涨跌幅 |
| `institution` | string | - | 机构名称 |
| `holding_shares` | number | 股 | 持股数量 |
| `holding_market_value` | number | 元 | 持股市值 |
| `holding_ratio` | number | % | 持股数量占A股百分比 |
| `market_value_change_1d` | number | 元 | 持股市值变化-1日 |
| `market_value_change_5d` | number | 元 | 持股市值变化-5日 |
| `market_value_change_10d` | number | 元 | 持股市值变化-10日 |

## etfShares · ETF 份额（沪市）

沪市 ETF 份额（对应 ashareapi ETF 规模方向）：统计日期、基金代码、基金简称、ETF类型、基金份额；来自 AKShare 上交所 ETF 份额接口，默认 2026-12-15、按基金份额倒序、limit=50；仅沪市，深交所接口当前连接失败；仅份额（份），不含资产净值/规模金额。

- 域：ETF
- 主键：`trade_date|code`（统计日期与基金代码组合唯一标识一只 ETF 的份额记录）
- 默认参数：`{"date":"20261215","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 统计日期（YYYY-MM-DD） |
| `code` | string | - | 基金代码（带市场前缀，沪市 sh） |
| `name` | string | - | 基金简称 |
| `etf_type` | string | - | ETF类型（如 单市/跨市） |
| `fund_shares` | number | 份 | 基金份额 |

## indexWeights · 指数成分权重（中证）

指数成分股权重（对应 ashareapi 指数成分/权重方向）：日期、指数代码、指数名称/英文名、成分券代码/名称/英文名、交易所/英文名、权重；来自 AKShare 中证指数网站样本权重接口，默认指数 000300（沪深300）、按权重倒序、limit=50；权重单位 %；仅中证指数公司指数，源日期为最新定期调整日。

- 域：指数
- 主键：`trade_date|index_code|code`（日期、指数代码与成分券代码组合唯一标识一条指数成分权重）
- 默认参数：`{"index":"000300","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `index_code` | string | - | 指数代码 |
| `index_name` | string | - | 指数名称 |
| `index_name_en` | string | - | 指数英文名称 |
| `code` | string | - | 成分券代码（带市场前缀） |
| `name` | string | - | 成分券名称 |
| `name_en` | string | - | 成分券英文名称 |
| `exchange` | string | - | 交易所 |
| `exchange_en` | string | - | 交易所英文名称 |
| `weight` | number | % | 权重 |

## indexMembership · 指数成分名单（中证）

指数成分名单（中证指数官网口径）：日期、指数代码/名称/英文名、成分券代码/名称/英文名、交易所/英文名；来自 AKShare index_stock_cons_csindex（中证指数官网），默认指数 000300（沪深300）、limit=300、按成分券代码升序。与 indexConstituent（新浪成分+盘中快照）不同：官方名单可能更新更及时且无行情快照字段；用于核对指数成分调整（2026-12-17 实测官方名单与新浪 indexConstituent 仅 216/300 重叠）。

- 域：指数
- 主键：`trade_date|index_code|code`（日期、指数代码与成分券代码组合唯一标识一条指数成分名单记录）
- 默认参数：`{"index":"000300","limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `index_code` | string | - | 指数代码 |
| `index_name` | string | - | 指数名称 |
| `index_name_en` | string | - | 指数英文名称 |
| `code` | string | - | 成分券代码（带市场前缀） |
| `name` | string | - | 成分券名称 |
| `name_en` | string | - | 成分券英文名称 |
| `exchange` | string | - | 交易所 |
| `exchange_en` | string | - | 交易所英文名称 |

## newIpo · 新股发行

新股发行与申购日历（对应 ashareapi 新股方向）：证券代码/简称、上市日期、申购日期、发行价、总发行数量、发行市盈率、上网发行中签率、摇号结果公告日、中签公告日、中签缴款日、网上申购上限、上网发行数量；来自 AKShare 巨潮资讯新股发行接口，默认按申购日期倒序、limit=50；发行价元、发行数量与申购上限万股、中签率%、市盈率倍。

- 域：新股
- 主键：`code`（证券代码唯一标识一只新股的发行记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 证券代码（带市场前缀） |
| `name` | string | - | 证券简称 |
| `listing_date` | string | - | 上市日期（YYYY-MM-DD，未上市为 null） |
| `subscription_date` | string | - | 申购日期（YYYY-MM-DD） |
| `issue_price` | number | 元 | 发行价 |
| `total_issue_shares` | number | 万股 | 总发行数量 |
| `issue_pe` | number | 倍 | 发行市盈率 |
| `online_win_rate` | number | % | 上网发行中签率 |
| `lottery_result_date` | string | - | 摇号结果公告日（YYYY-MM-DD） |
| `allotment_announcement_date` | string | - | 中签公告日（YYYY-MM-DD） |
| `payment_date` | string | - | 中签缴款日（YYYY-MM-DD） |
| `online_subscription_limit` | number | 万股 | 网上申购上限 |
| `online_issue_shares` | number | 万股 | 上网发行数量 |

## southboundStockStats · 南向持股统计（个股）

南向资金每日个股持股统计（对应 ashareapi 南向持股方向）：持股日期、股票代码/简称、当日收盘价/涨跌幅、持股数量、持股市值、持股数量占发行股百分比、持股市值变化-1日/5日/10日；来自 AKShare 东方财富沪深港通每日个股统计接口（南向持股），默认 2026-12-15、按持股市值倒序、limit=50；北向每日持股自 2024-08-19 起停止披露，仅南向可用；港股代码以 hk 前缀；源未标注币种，按港股口径记为港元。

- 域：资金动向
- 主键：`trade_date|code`（持股日期与股票代码组合唯一标识一只南向持股个股的每日统计）
- 默认参数：`{"date":"20261215","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 持股日期（YYYY-MM-DD） |
| `code` | string | - | 股票代码（港股，hk 前缀） |
| `name` | string | - | 股票简称 |
| `close_price` | number | 港元 | 当日收盘价 |
| `change_pct` | number | % | 当日涨跌幅 |
| `holding_shares` | number | 股 | 持股数量 |
| `holding_market_value` | number | 港元 | 持股市值 |
| `holding_ratio` | number | % | 持股数量占发行股百分比 |
| `market_value_change_1d` | number | 港元 | 持股市值变化-1日 |
| `market_value_change_5d` | number | 港元 | 持股市值变化-5日 |
| `market_value_change_10d` | number | 港元 | 持股市值变化-10日 |

## marketActivity · 市场活跃度

A股市场活跃度快照（对应 ashareapi 市场情绪方向）：统计日期、上涨/涨停/真实涨停/ST涨停、下跌/跌停/真实跌停/ST跌停、平盘、停牌家数、活跃度；来自 AKShare 乐咕乐股市场活跃度接口（源为 item/value 长表共 12 项），当前交易日 15:00 快照；不支持历史日期。

- 域：市场情绪
- 主键：`trade_date`（统计日期唯一标识一个市场活跃度快照）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 统计日期（YYYY-MM-DD，15:00 快照） |
| `up_count` | number | 家 | 上涨家数 |
| `limit_up_count` | number | 家 | 涨停家数 |
| `real_limit_up_count` | number | 家 | 真实涨停家数 |
| `st_limit_up_count` | number | 家 | ST/ST*涨停家数 |
| `down_count` | number | 家 | 下跌家数 |
| `limit_down_count` | number | 家 | 跌停家数 |
| `real_limit_down_count` | number | 家 | 真实跌停家数 |
| `st_limit_down_count` | number | 家 | ST/ST*跌停家数 |
| `flat_count` | number | 家 | 平盘家数 |
| `suspension_count` | number | 家 | 停牌家数 |
| `activity_pct` | number | % | 活跃度 |
| `up_ratio` | number | % | 上涨家数占比（上涨/(上涨+下跌+平盘)×100；不含停牌；项目派生） |

## highLowStats · 新高新低统计

A股新高/新低股票统计（对应 ashareapi 市场情绪方向）：样本范围、日期、指数收盘、20/60/120日新高家数、20/60/120日新低家数；来自 AKShare 乐咕乐股新高新低统计接口，默认全部A股（all）、按日期倒序、limit=50；可选样本 all/sz50/hs300/zz500；源历史自 2024-11-26 起。

- 域：市场情绪
- 主键：`universe|trade_date`（样本范围与日期组合唯一标识一条新高新低统计）
- 默认参数：`{"universe":"all","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `universe` | string | - | 样本范围（all/sz50/hs300/zz500） |
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `close` | number | 点 | 指数收盘（源口径） |
| `high20` | number | 家 | 20日新高家数 |
| `low20` | number | 家 | 20日新低家数 |
| `high60` | number | 家 | 60日新高家数 |
| `low60` | number | 家 | 60日新低家数 |
| `high120` | number | 家 | 120日新高家数 |
| `low120` | number | 家 | 120日新低家数 |

## marketValuation · 市场估值（市盈率）

A股全市场市盈率估值历史（对应 ashareapi 市场估值方向）：日期、市盈率TTM/LYR中位数与等权平均、指数收盘、全历史与近10年分位（TTM/LYR 中位数与平均）；来自 AKShare 乐咕乐股 A 股等权重/中位数市盈率接口，月度序列（2005-01-31 起、源 264 行），默认按日期倒序、limit=50；分位为 0-1 比例；仅市盈率，不含市净率。

- 域：估值
- 主键：`trade_date`（日期唯一标识一条市场市盈率估值记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD，月度） |
| `middle_pe_ttm` | number | 倍 | 市盈率TTM中位数 |
| `average_pe_ttm` | number | 倍 | 市盈率TTM等权平均 |
| `middle_pe_lyr` | number | 倍 | 市盈率LYR中位数 |
| `average_pe_lyr` | number | 倍 | 市盈率LYR等权平均 |
| `index_close` | number | 点 | 指数收盘（源口径） |
| `q_all_middle_pe_ttm` | number | 比例（0-1） | 全历史市盈率TTM中位数分位 |
| `q_10y_middle_pe_ttm` | number | 比例（0-1） | 近10年市盈率TTM中位数分位 |
| `q_all_average_pe_ttm` | number | 比例（0-1） | 全历史市盈率TTM平均分位 |
| `q_10y_average_pe_ttm` | number | 比例（0-1） | 近10年市盈率TTM平均分位 |
| `q_all_middle_pe_lyr` | number | 比例（0-1） | 全历史市盈率LYR中位数分位 |
| `q_10y_middle_pe_lyr` | number | 比例（0-1） | 近10年市盈率LYR中位数分位 |
| `q_all_average_pe_lyr` | number | 比例（0-1） | 全历史市盈率LYR平均分位 |
| `q_10y_average_pe_lyr` | number | 比例（0-1） | 近10年市盈率LYR平均分位 |

## marketPb · 市场估值（市净率）

A股全市场市净率估值历史（对应 ashareapi 市场估值方向）：日期、市净率中位数、等权平均市净率、指数收盘、全历史与近10年分位；来自 AKShare 乐咕乐股 A 股平均市净率接口，月度/最新交易日序列（2005-01-31 起、源 264 行），默认按日期倒序、limit=50；分位为 0-1 比例；仅市净率。

- 域：估值
- 主键：`trade_date`（日期唯一标识一条市场市净率估值记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `middle_pb` | number | 倍 | 市净率中位数 |
| `equal_weight_average_pb` | number | 倍 | 等权平均市净率 |
| `index_close` | number | 点 | 指数收盘（源口径） |
| `q_all_middle_pb` | number | 比例（0-1） | 全历史市净率中位数分位 |
| `q_10y_middle_pb` | number | 比例（0-1） | 近10年市净率中位数分位 |
| `q_all_equal_weight_average_pb` | number | 比例（0-1） | 全历史等权平均市净率分位 |
| `q_10y_equal_weight_average_pb` | number | 比例（0-1） | 近10年等权平均市净率分位 |

## indexPe · 指数市盈率

指数市盈率历史（对应 ashareapi 指数估值方向）：日期、指数名称、指数点位、等权静态市盈率、静态市盈率、静态市盈率中位数、等权滚动市盈率、滚动市盈率、滚动市盈率中位数；来自 AKShare 乐咕乐股指数市盈率接口，默认沪深300、按日期倒序、limit=50；支持乐咕乐股 12 个指数（上证50/沪深300/上证380/创业板50/中证500/上证180/深证红利/深证100/中证1000/上证红利/中证100/中证800）；市盈率倍、点位点。

- 域：估值
- 主键：`index_name|trade_date`（指数名称与日期组合唯一标识一条指数市盈率记录）
- 默认参数：`{"index":"沪深300","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `index_name` | string | - | 指数名称 |
| `index_level` | number | 点 | 指数点位 |
| `equal_weight_static_pe` | number | 倍 | 等权静态市盈率 |
| `static_pe` | number | 倍 | 静态市盈率 |
| `static_pe_median` | number | 倍 | 静态市盈率中位数 |
| `equal_weight_ttm_pe` | number | 倍 | 等权滚动市盈率 |
| `ttm_pe` | number | 倍 | 滚动市盈率 |
| `ttm_pe_median` | number | 倍 | 滚动市盈率中位数 |

## indexPb · 指数市净率

指数市净率历史（对应 ashareapi 指数估值方向）：日期、指数名称、指数点位、市净率、等权市净率、市净率中位数；来自 AKShare 乐咕乐股指数市净率接口，默认沪深300、按日期倒序、limit=50；支持乐咕乐股 12 个指数（上证50/沪深300/上证380/创业板50/中证500/上证180/深证红利/深证100/中证1000/上证红利/中证100/中证800）；市净率倍、点位点。

- 域：估值
- 主键：`index_name|trade_date`（指数名称与日期组合唯一标识一条指数市净率记录）
- 默认参数：`{"index":"沪深300","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `index_name` | string | - | 指数名称 |
| `index_level` | number | 点 | 指数点位 |
| `pb` | number | 倍 | 市净率 |
| `equal_weight_pb` | number | 倍 | 等权市净率 |
| `pb_median` | number | 倍 | 市净率中位数 |

## marketDividendYield · 市场股息率

A股市场股息率历史（对应 ashareapi 市场估值/股息方向）：日期、样本范围、股息率；来自 AKShare 乐咕乐股 A 股股息率接口，日度序列（2005-01-04 起、源 5332 行），默认上证A股、按日期倒序、limit=50；可选样本 上证A股/深证A股/创业板/科创板；股息率单位 %。

- 域：估值
- 主键：`universe|trade_date`（样本范围与日期组合唯一标识一条市场股息率记录）
- 默认参数：`{"universe":"上证A股","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `universe` | string | - | 样本范围（上证A股/深证A股/创业板/科创板） |
| `dividend_yield` | number | % | 股息率 |

## institutionRatings · 机构评级明细（个股）

个股机构评级明细（对应 ashareapi 机构评级/目标价方向）：股票代码/名称、目标价、最新评级、评级机构、分析师、行业、评级日期；来自 AKShare 新浪财经机构推荐明细接口（stock_institute_recommend_detail），默认 sh600519、按评级日期倒序、limit=50；目标价元；仅个股评级记录，不含盈利预测与一致预期。

- 域：研报观点
- 主键：`code|rating_date|institution`（股票代码、评级日期与评级机构组合唯一标识一条机构评级记录）
- 默认参数：`{"code":"sh600519","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `name` | string | - | 股票名称 |
| `target_price` | number | 元 | 目标价 |
| `rating` | string | - | 最新评级 |
| `institution` | string | - | 评级机构 |
| `analyst` | string | - | 分析师 |
| `industry` | string | - | 行业 |
| `rating_date` | string | - | 评级日期（YYYY-MM-DD） |

## institutionRatingSummary · 机构评级汇总（个股）

A 股机构评级汇总（对应 ashareapi rating 的评级分布与目标价字段）：来自 AKShare 新浪财经机构推荐池，合并『股票综合评级』（综合评级、买入/增持/中性/减持/卖出家数、行业）与『目标涨幅排名』（平均/最高/最低目标价、平均目标涨幅、评级机构数）；按代码唯一、可选 code 过滤、limit 默认 50；rating_hold_cnt 取新浪『中性家数』语义近似；仅覆盖 A 股，非港股/美股评级，口径与 ashareapi 需按字段核对。

- 域：研报观点
- 主键：`code`（股票代码唯一标识一只股票的机构评级汇总）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `name` | string | - | 股票名称 |
| `rating` | string | - | 综合评级（新浪：买入/增持/中性/减持/卖出等） |
| `industry` | string | - | 行业（源未披露为空） |
| `rating_buy_cnt` | number | 家 | 买入家数 |
| `rating_inc_cnt` | number | 家 | 增持家数 |
| `rating_hold_cnt` | number | 家 | 中性家数（语义近似 ratingHoldCnt） |
| `rating_dec_cnt` | number | 家 | 减持家数 |
| `rating_sell_cnt` | number | 家 | 卖出家数 |
| `rating_cnt` | number | 家 | 评级家数合计（买入+增持+中性+减持+卖出，派生） |
| `forecast_institution_count` | number | 家 | 评级机构数（目标涨幅排名表） |
| `avg_target_price` | number | 元 | 平均目标价 |
| `max_target_price` | number | 元 | 最高目标价 |
| `min_target_price` | number | 元 | 最低目标价 |
| `avg_target_upside` | number | % | 平均目标涨幅 |

## profitForecast · 盈利预测（每股收益）

个股盈利预测（对应 ashareapi 盈利预测/一致预期方向）：股票代码、预测年度、预测机构数、每股收益最小值/均值/最大值、行业平均数；来自 AKShare 同花顺盈利预测接口（预测年报每股收益），默认 sh600519、按年度倒序、limit=50；每股收益元；仅 EPS 口径，不含净利润/营收预测。

- 域：研报观点
- 主键：`code|year`（股票代码与预测年度组合唯一标识一条盈利预测记录）
- 默认参数：`{"code":"sh600519","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `year` | string | - | 预测年度 |
| `analyst_count` | number | 家 | 预测机构数 |
| `min_eps` | number | 元 | 每股收益最小值 |
| `avg_eps` | number | 元 | 每股收益均值 |
| `max_eps` | number | 元 | 每股收益最大值 |
| `industry_avg_eps` | number | 元 | 行业平均数 |

## profitForecastNet · 盈利预测（净利润）

个股净利润盈利预测（对应 ashareapi 盈利预测/一致预期方向）：股票代码、预测年度、预测机构数、净利润最小值/均值/最大值、行业平均数；来自 AKShare 同花顺盈利预测接口（预测年报净利润），默认 sh600519、按年度倒序、limit=50；净利润亿元；仅净利润口径，不含 EPS/营收预测。

- 域：研报观点
- 主键：`code|year`（股票代码与预测年度组合唯一标识一条净利润盈利预测记录）
- 默认参数：`{"code":"sh600519","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `year` | string | - | 预测年度 |
| `analyst_count` | number | 家 | 预测机构数 |
| `min_net_profit` | number | 亿元 | 净利润最小值 |
| `avg_net_profit` | number | 亿元 | 净利润均值 |
| `max_net_profit` | number | 亿元 | 净利润最大值 |
| `industry_avg_net_profit` | number | 亿元 | 行业平均数 |

## esgRating · MSCI ESG 评级

MSCI ESG 评级（对应 ashareapi ESG 方向）：股票代码、ESG评分、环境总评、社会责任总评、治理总评、评级日期、交易市场；来自 AKShare 新浪财经 MSCI ESG 评级接口，默认按评级日期倒序、limit=50；评分档位为 AAA 等字母、三项总评为 0-10 分值；源 5383 行（CN/HK/US），默认 market=CN、调用约 22 秒。

- 域：ESG
- 主键：`code`（股票代码唯一标识一条 MSCI ESG 评级记录）
- 默认参数：`{"market":"CN","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `esg_rating` | string | - | ESG评分（字母档位） |
| `environmental_score` | number | 分（源口径） | 环境总评 |
| `social_score` | number | 分（源口径） | 社会责任总评 |
| `governance_score` | number | 分（源口径） | 治理总评 |
| `rating_date` | string | - | 评级日期（YYYY-MM-DD） |
| `market` | string | - | 交易市场 |

## fundHoldings · 基金持股统计

公募基金持股统计（对应 ashareapi 基金持仓/机构持仓方向）：报告期、股票代码/简称、持有基金家数、持股总数、持股市值、持股变化、持股变动数值、持股变动比例；来自 AKShare 东方财富基金持仓接口（基金持仓），默认报告期 2026-09-30、按持股市值倒序、limit=50；股数股、市值元、比例%；源 3863 行。

- 域：机构持仓
- 主键：`code|report_date`（股票代码与报告期组合唯一标识一条基金持股统计记录）
- 默认参数：`{"date":"2026-09-30","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `code` | string | - | 股票代码（带市场前缀） |
| `name` | string | - | 股票简称 |
| `fund_count` | number | 家 | 持有基金家数 |
| `total_shares` | number | 股 | 持股总数 |
| `total_market_value` | number | 元 | 持股市值 |
| `holding_change` | string | - | 持股变化（增持/减持/不变） |
| `change_shares` | number | 股 | 持股变动数值 |
| `change_ratio` | number | % | 持股变动比例 |

## fundHoldingsDetail · 基金持仓明细（单只基金）

单只公募基金持仓明细（对应 ashareapi 基金持仓方向）：报告期、基金代码、股票代码/简称、持股数、持股市值、占总股本比例、占流通股本比例；来自 AKShare 东方财富基金持仓明细接口，默认基金 008286、报告期 2026-09-30、按持股市值倒序、limit=50；股数股、市值元、比例%。

- 域：机构持仓
- 主键：`fund_code|code|report_date`（基金代码、股票代码与报告期组合唯一标识一条基金持仓明细记录）
- 默认参数：`{"fund_code":"008286","date":"2026-09-30","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `fund_code` | string | - | 基金代码（6 位） |
| `code` | string | - | 股票代码（带市场前缀） |
| `name` | string | - | 股票简称 |
| `shares` | number | 股 | 持股数 |
| `market_value` | number | 元 | 持股市值 |
| `total_share_ratio` | number | % | 占总股本比例 |
| `float_share_ratio` | number | % | 占流通股本比例 |

## buffettIndex · 巴菲特指标（总市值/GDP）

A股总市值与GDP的巴菲特指标原始序列（对应 ashareapi 市值/GDP 估值方向）：日期、收盘价、总市值、GDP；来自 AKShare 乐咕乐股巴菲特指标接口（非东财、非 push2），日度 5269 行，默认按日期倒序、limit=50；收盘价点、总市值亿元、GDP亿元；不直接计算市值/GDP 比值。

- 域：估值
- 主键：`trade_date`（日期唯一标识一条巴菲特指标记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `close` | number | 点 | 收盘价（源口径） |
| `total_market_value` | number | 亿元 | 总市值 |
| `gdp` | number | 亿元 | GDP |

## equityBondSpread · 股债利差

A股股债利差与均线（对应 ashareapi 股债性价比方向）：日期、沪深300指数、股债利差、股债利差均线；来自 AKShare 乐咕乐股股债利差接口（非东财、非 push2），日度 5266 行，默认按日期倒序、limit=50；指数点，利差与均线为比例（0-1）。

- 域：估值
- 主键：`trade_date`（日期唯一标识一条股债利差记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `trade_date` | string | - | 日期（YYYY-MM-DD） |
| `hs300_index` | number | 点 | 沪深300指数 |
| `equity_bond_spread` | number | 比例（0-1） | 股债利差 |
| `equity_bond_spread_ma` | number | 比例（0-1） | 股债利差均线 |

## indexList · 指数清单

指数代码与名称清单（对应 ashareapi 专业版 /v1/index-list 的 code/name 字段）：来自 AKShare index_stock_info（中证/交易所指数基础信息，非东财非 push2），实测 732 行；字段 code（6位指数代码）、name（指数名称）；默认 limit=50、按 code 升序；不含实时行情。

- 域：指数
- 主键：`code`（指数代码唯一标识一条指数清单记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 指数代码（6位数字，如 000300） |
| `name` | string | - | 指数名称 |

## etfKlineHistory · ETF 历史日线（新浪）

ETF 历史日线（对应 ashareapi 专业版 /v1/etf-kline-history 的 time/open/high/low/close/volume/amount 字段）：来自 AKShare fund_etf_hist_sina（新浪财经，非东财非 push2），实测 sh510300 返回 3539 行；字段 time（YYYY-MM-DD）、open/high/low/close、volume（份）、amount（元）；默认 code=sh510300、limit=50，按 time 升序返回最近 limit 条；原始价/不复权。

- 域：ETF
- 主键：`code|time`（code 为带市场前缀的 ETF 代码（查询参数），time 为交易日期）
- 默认参数：`{"code":"sh510300","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `time` | string | - | 交易日期（YYYY-MM-DD） |
| `open` | number | 元 | 开盘价 |
| `high` | number | 元 | 最高价 |
| `low` | number | 元 | 最低价 |
| `close` | number | 元 | 收盘价 |
| `volume` | number | 份 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `chg_pct_5d` | number | % | 近 5 个交易日收盘涨跌幅（(close/close[5日前]-1)×100；不足为 null） |
| `chg_pct_20d` | number | % | 近 20 个交易日收盘涨跌幅 |
| `chg_pct_60d` | number | % | 近 60 个交易日收盘涨跌幅 |
| `chg_pct_52w` | number | % | 近 250 个交易日（约 52 周）收盘涨跌幅 |
| `chg_pct_ytd` | number | % | 年初至今收盘涨跌幅（相对上一年最后一个交易日收盘；无上年数据为 null） |
| `return_1m` | number | % | 近 1 个月（20 交易日）收盘收益率 |
| `return_3m` | number | % | 近 3 个月（60 交易日）收盘收益率 |
| `return_6m` | number | % | 近 6 个月（120 交易日）收盘收益率 |
| `return_1y` | number | % | 近 1 年（250 交易日）收盘收益率 |
| `return_3y` | number | % | 近 3 年（750 交易日）收盘收益率 |
| `ytd_return` | number | % | 年初至今收益率（相对上一年最后一个交易日收盘；无上年数据为 null） |
| `max_drawdown_1m` | number | % | 近 1 个月（20 交易日）最大回撤（峰值到谷值，≤0） |
| `max_drawdown_3m` | number | % | 近 3 个月（60 交易日）最大回撤 |
| `max_drawdown_6m` | number | % | 近 6 个月（120 交易日）最大回撤 |
| `max_drawdown_1y` | number | % | 近 1 年（250 交易日）最大回撤 |
| `max_drawdown_3y` | number | % | 近 3 年（750 交易日）最大回撤 |
| `max_drawdown_ytd` | number | % | 年初至今最大回撤（当年首个交易日起，≤0） |
| `amount_avg_w` | number | 元 | 近 1 周（5 交易日）日均成交额 |
| `amount_avg_m` | number | 元 | 近 1 个月（20 交易日）日均成交额 |
| `amount_avg_q` | number | 元 | 近 1 季（60 交易日）日均成交额 |
| `amount_avg_y` | number | 元 | 近 1 年（250 交易日）日均成交额 |

## indexKline · 指数历史日线（新浪）

指数历史日线（AKShare index_zh_daily_sina，新浪财经，非交易所官方授权数据）：支持带市场前缀的指数代码（如 sh000300、sz399001），返回 time/open/high/low/close/volume，按 time 升序返回最近 limit 条（默认 code=sh000300、limit=60，1..5000）；源未提供成交额，volume 保留源单位未换算/未核实；指数无复权口径。

- 域：指数
- 主键：`code|time`（code 为带市场前缀的指数代码（查询参数，如 sh000300），time 为交易日期）
- 默认参数：`{"code":"sh000300","limit":60}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `time` | string | - | 交易日期（YYYY-MM-DD） |
| `open` | number | 点 | 开盘点位 |
| `high` | number | 点 | 最高点位 |
| `low` | number | 点 | 最低点位 |
| `close` | number | 点 | 收盘点位 |
| `volume` | number | - | 成交量（源单位，未核实） |

## minute · 分时（新浪分钟线）

分时/分钟线（对应 ashareapi 专业版 /v1/minute 的 code/time/price/volume/amount 字段）：来自 AKShare stock_zh_a_hist_min_sina（新浪财经，非东财非 push2），实测 sh600519 period=5 返回 1970 行；字段 code（sh/sz+6位）、time（YYYY-MM-DD HH:MM:SS）、price（分钟收盘价，元）、volume（股）、amount（元）；默认 code=sh600519、period=5、limit=50，按 time 升序返回最近 limit 条。

- 域：市场行情
- 主键：`code|time`（code 为带市场前缀的证券代码，time 为分钟时间）
- 默认参数：`{"code":"sh600519","period":"5","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 带市场前缀的 6 位证券代码（如 sh600519） |
| `time` | string | - | 分钟时间（YYYY-MM-DD HH:MM:SS） |
| `price` | number | 元 | 分钟收盘价 |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |

## sectorList · 板块目录（同花顺行业/概念）

板块目录（对应 ashareapi 专业版 /v1/sector-list 的 code/name/categories 字段）：来自 AKShare stock_board_industry_name_ths（同花顺行业 90 个）+ stock_board_concept_name_ths（同花顺概念 375 个），非东财非 push2；字段 code（板块代码）、name（板块名称）、categories（类别：industry 或 concept）；默认 limit=50、按 code 升序；仅行业/概念两类，不含地域板块。

- 域：板块
- 主键：`code`（板块代码唯一标识一条板块目录记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 板块代码（如 881101 / 309134） |
| `name` | string | - | 板块名称 |
| `categories` | string | - | 板块类别（industry 或 concept） |

## flash · 7×24 财经快讯（东财全球资讯）

7×24 财经快讯（对应 ashareapi 专业版 /v1/flash 的 id/time/title/content/url 字段）：来自 AKShare stock_news_global_em（经现有 bridge action global_news），实测 200 行、列 标题/摘要/发布时间/链接；id 取链接中的数字文章 id，time 为 YYYY-MM-DD HH:MM:SS，title=标题，content=摘要，url=链接；默认 limit=50、按 time 倒序；不含 ashareapi 自有 id 命名空间（以来源文章 id 为准）。

- 域：资讯
- 主键：`id`（来源文章 id 唯一标识一条快讯）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `id` | string | - | 来源文章 id（从 url 中提取的数字 id） |
| `time` | string | - | 发布时间（YYYY-MM-DD HH:MM:SS） |
| `title` | string | - | 快讯标题 |
| `content` | string | - | 快讯内容/摘要 |
| `url` | string | - | 原文链接 |

## search · 证券搜索（A股/指数/ETF）

证券模糊搜索（对应 ashareapi 专业版 /v1/search 的 code/name/type 字段）：来自 AKShare stock_info_a_code_name（5583 只 A 股）、index_stock_info（指数清单，取 000/399 开头的 A 股指数）与 fund_etf_category_sina（ETF 基金 1754 只，symbol="ETF基金"）；type 取 GP-A（A股）、ZS（指数）、ETF（ETF基金）；按 q 对代码/名称不区分大小写子串匹配；默认 q=沪深300、limit=20；仅覆盖 A股/指数/ETF 三类，不含港股/美股/LOF/其他基金。

- 域：参考数据
- 主键：`code`（带市场前缀的证券代码唯一标识一条搜索结果）
- 默认参数：`{"q":"沪深300","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 带市场前缀的证券代码（如 sh600519 / sh000300 / sz399300 / sh510300） |
| `name` | string | - | 证券名称 |
| `type` | string | - | 证券类型：GP-A / ZS / ETF |

## stockList · A股股票清单（交易所列表）

A 股股票清单（部分对应 ashareapi 专业版 /v1/stocks 的 name/market/listedDate/industry/sector；不含 issuePrice/regCapital）：来自 AKShare stock_info_a_code_name（5583 代码简称）+ 上交所 stock_info_sh_name_code（主板A股/科创板）+ 深交所 stock_info_sz_name_code（A股列表）+ 北交所 stock_info_bj_name_code；字段 code（带市场前缀）、name、market（sh/sz/bj）、listedDate、industry（深/北交所列表所属行业；沪市列表无行业字段时为 null）、sector（主板/科创板/创业板/北交所，来自列表所属板块或函数类型）；默认 limit=50，按 code 升序。

- 域：参考数据
- 主键：`code`（带市场前缀的股票代码唯一标识一条股票清单记录）
- 默认参数：`{"limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 带市场前缀的 6 位股票代码（如 sh600519） |
| `name` | string | - | 证券简称 |
| `market` | string | - | 市场：sh/sz/bj |
| `listedDate` | string | - | 上市日期（YYYY-MM-DD，缺失时为 null） |
| `industry` | string | - | 所属行业（来自深/北交所列表；沪市列表无此列时为 null） |
| `sector` | string | - | 板块：主板/科创板/创业板/北交所 |

## industryPe · 行业市盈率（巨潮行业分类）

巨潮资讯-数据中心-行业分析-行业市盈率（对应 sector-valuation 的部分替代参考，非 ashareapi 官方/非等价）：来自 AKShare stock_industry_pe_ratio_cninfo（webapi.cninfo.com.cn），按证监会/国证行业分类与日期返回行业静态市盈率（加权/中位/算术平均）、总市值-静态、净利润-静态、公司数量/纳入计算数量；仅静态 PE，不含 PB/PS/PCF/股息率/历史分位/前周月季年值。

- 域：市场估值
- 主键：`change_date|industry_classification|industry_code`（变动日期 + 行业分类 + 行业编码 唯一标识一条行业市盈率记录）
- 默认参数：`{"symbol":"证监会行业分类","date":"20261218","limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `change_date` | string | - | 变动日期（YYYY-MM-DD） |
| `industry_classification` | string | - | 行业分类（证监会行业分类/国证行业分类等） |
| `industry_level` | number | - | 行业层级 |
| `industry_code` | string | - | 行业编码 |
| `industry_name` | string | - | 行业名称 |
| `company_count` | number | 家 | 公司数量 |
| `included_company_count` | number | 家 | 纳入计算公司数量 |
| `total_market_cap_static` | number | 亿元 | 总市值-静态 |
| `net_profit_static` | number | 亿元 | 净利润-静态 |
| `static_pe_weighted` | number | 倍 | 静态市盈率-加权平均 |
| `static_pe_median` | number | 倍 | 静态市盈率-中位数 |
| `static_pe_arithmetic` | number | 倍 | 静态市盈率-算术平均 |

## financeSheet · 三表指标（同花顺长表）

同花顺利润表/资产负债表/现金流量表-按报告期长表（对应 finance 的补充抽取，非 ashareapi 官方/非等价）：来自 AKShare stock_profit_sheet_ths / stock_balance_sheet_ths / stock_cash_flow_sheet_ths（basic.10jqka.com.cn，statement 参数 profit/balance/cashflow，默认 profit），字段 report_date/statement/report_name/report_period/quarter_name/metric_name/value/single/yoy/mom/single_yoy；statement=profit 对应 ashareapi type=income；实测 600519 profit 2550 行/51 metrics、balance 5950 行/119 metrics、cashflow 4500 行/90 metrics；单位为各 metric 原始口径（未统一），可作为 finance 三表 raw 字段的候选来源。

- 域：公司财务
- 主键：`code|report_date|metric_name`（code（查询参数）+ 报告期日期 + 指标名 唯一标识一条利润表指标）
- 默认参数：`{"code":"sh600519","statement":"profit","indicator":"按报告期","limit":120}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期日期（YYYY-MM-DD） |
| `statement` | string | - | 报表类型（profit 利润表 / balance 资产负债表 / cashflow 现金流量表；profit 对应 ashareapi income） |
| `report_name` | string | - | 报告名称 |
| `report_period` | string | - | 报告期（源格式） |
| `quarter_name` | string | - | 季度名称 |
| `metric_name` | string | - | 指标名（同花顺英文 metric，如 operating_profit、profit_total） |
| `value` | number | - | 指标值（累计口径，源值） |
| `single` | number | - | 单季/单期值 |
| `yoy` | number | - | 同比 |
| `mom` | number | - | 环比 |
| `single_yoy` | number | - | 单季同比 |

## financeRatios · 财务派生比率（TTM / 每股）

由同花顺三表（AKShare stock_profit_sheet_ths / stock_balance_sheet_ths / stock_cash_flow_sheet_ths）按同一报告期合并计算的财务派生指标（非 ashareapi 官方/非等价，仅填补 finance 剩余可验证字段）：EPS=归母净利润/总股本、EPSTTM=归母净利润TTM/总股本、ROETTM=归母净利润TTM/归母权益、ROECut=扣非归母净利润/归母权益、ROECut_Q=单季扣非归母净利润/归母权益、ROE_Q=单季归母净利润/归母权益、ROATTM=净利润TTM/总资产、MainIncomePS=营业收入/总股本、OperatingRevenuePSTTM=营业收入TTM/总股本、OperCashFlowPSTTM=经营现金流TTM/总股本、CashFlowPSTTM=现金及等价物净增加额TTM/总股本、EBIT=利润总额+利息费用-利息收入、RoeYOY_Q=单季ROE同比变动%、NPPCCGrowRate3Y=归母净利润3年复合增速、ORComGrowRate3Y=营业收入3年复合增速；InterestBearDebt=短期借款+长期借款+应付债券+应付短期债券+租赁负债+一年内到期的非流动负债+吸收存款及同业存放等有利息负债项目之和（同花顺三表摘要可用项）；DebtARatioCutADRecp=(负债合计-合同负债)/(资产总额-合同负债)×100（剔除预收/合同负债后的资产负债率；同花顺摘要无单独预收款项列，仅扣合同负债）；OperCashInToDueDebt_Q=单季经营现金流净额/(短期借款+一年内到期的非流动负债+应付票据)×100；NetOperCycle=同花顺 keyIndicator.business_cycle(存货+应收周转天数)-应付账款周转天数（应付天数=季度天数×(期末应付账款+上年末应付账款)/(2×营业成本累计)）；默认 sh600519、按报告期倒序、limit=8；单位：股/元/%、比率按字段说明；仅作学术研究，不构成投资建议。

- 域：公司财务
- 主键：`code|report_date`（股票代码 + 报告期 唯一标识一条财务派生比率记录）
- 默认参数：`{"code":"sh600519","limit":8}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码（带市场前缀） |
| `report_date` | string | - | 报告期（YYYY-MM-DD） |
| `paid_in_capital` | number | 股 | 总股本（同花顺 balance.equity，股） |
| `parent_holder_equity` | number | 元 | 归母权益（同花顺 balance.parent_holder_equity_total） |
| `total_assets` | number | 元 | 总资产（同花顺 balance.assets_total） |
| `parent_net_profit` | number | 元 | 归母净利润（累计） |
| `parent_net_profit_ttm` | number | 元 | 归母净利润 TTM |
| `deduct_net_profit` | number | 元 | 扣非归母净利润（累计） |
| `eps` | number | 元 | EPS（归母净利润/总股本） |
| `eps_ttm` | number | 元 | EPSTTM（归母净利润TTM/总股本） |
| `roe_ttm` | number | % | ROETTM（归母净利润TTM/归母权益×100） |
| `roe_q` | number | % | ROE_Q（单季归母净利润/归母权益×100） |
| `roe_cut` | number | % | ROECut（扣非归母净利润/归母权益×100） |
| `roe_cut_q` | number | % | ROECut_Q（单季扣非归母净利润/归母权益×100） |
| `roa_ttm` | number | % | ROATTM（净利润TTM/总资产×100） |
| `main_income_ps` | number | 元 | MainIncomePS（营业收入/总股本） |
| `operating_revenue_ps_ttm` | number | 元 | OperatingRevenuePSTTM（营业收入TTM/总股本） |
| `operating_cashflow_ps_ttm` | number | 元 | OperCashFlowPSTTM（经营现金流TTM/总股本） |
| `cashflow_ps_ttm` | number | 元 | CashFlowPSTTM（现金净增加额TTM/总股本） |
| `ebit` | number | 元 | EBIT（利润总额+财务利息费用-财务利息收入） |
| `roe_yoy_q` | number | % | RoeYOY_Q（单季ROE同比变动，%） |
| `nppcc_grow_rate_3y` | number | % | NPPCCGrowRate3Y（归母净利润3年复合增速，%） |
| `or_com_grow_rate_3y` | number | % | ORComGrowRate3Y（营业收入3年复合增速，%） |
| `interest_bear_debt` | number | 元 | InterestBearDebt（短期借款+长期借款+应付债券+应付短期债券+租赁负债+一年内到期非流动负债+吸收存款及同业存放+拆入/拆出等可用项之和） |
| `debt_ratio_cut_ad_recp` | number | % | DebtARatioCutADRecp（(负债合计-合同负债)/(资产总额-合同负债)×100；同花顺摘要无单独预收款项列） |
| `oper_cash_in_to_due_debt_q` | number | % | OperCashInToDueDebt_Q（单季经营现金流净额/(短期借款+一年内到期非流动负债+应付票据)×100） |
| `net_oper_cycle` | number | 天 | NetOperCycle（business_cycle−应付账款周转天数；应付天数=季度天数×(期末+上年末AP)/(2×营业成本累计)） |

## etfSize · ETF 规模估算（份额×净值）

按上交所 ETF 份额（AKShare fund_etf_scale_sse，经 etf_shares）与同花顺 ETF 单位净值（AKShare fund_etf_spot_ths，latest_unit_nav / prev_unit_nav）估算 ETF 规模：etf_size = fund_shares × nav；nav_basis=latest（份额日与同花顺最新交易日相同）或 prev（份额日早于最新交易日，使用 prev_unit_nav，日期匹配为近似）；另结合新浪 ETF 快照（etf_spot，price 为 0 时回退 prev_close）与同花顺 latest_unit_nav 估算折溢价率 discount_rate=(price-nav)/nav×100；shares_chg=当前份额−上一交易日份额（向前尝试至多15个自然日找到有数据的交易日）、shares_chg_ratio=shares_chg/当前份额×100；turnover_rate=etfSpot.amount/etf_size×100（盘中成交额快照近似换手率）；仅覆盖上交所 ETF（sh 开头），不支持深交所/场外；实测 sh510300（2026-12-22 份额 67,333,987,700 × prev nav 4.0348=271,679,173,571.96，与 ashareapi etfSize=271,679,173,571.96 一致；shares_chg=3,047,400,000、ratio≈4.526%）；用于 etf.etfSize/etf.size/etf.disc/etf.etfDisc/sharesChg/sharesChgRatio/turnoverRate/etfTurnoverR 字段候选（近似）。

- 域：基金
- 主键：`code|trade_date`（基金代码 + 份额统计日期 唯一标识一条 ETF 规模估算记录）
- 默认参数：`{"date":"20261222","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 基金代码（带市场前缀，如 sh510300） |
| `name` | string | - | 基金简称（上交所份额表） |
| `trade_date` | string | - | 份额统计日期（YYYY-MM-DD） |
| `fund_shares` | number | 份 | 基金份额（份） |
| `nav_basis` | string | - | 净值取值依据：latest（最新交易日）/ prev（上一交易日） |
| `nav` | number | 元 | 单位净值（同花顺 latest_unit_nav 或 prev_unit_nav） |
| `etf_size` | number | 元 | ETF 规模估算（fund_shares×nav） |
| `etf_size_yi` | number | 亿元 | ETF 规模估算（亿元；=etf_size/1e8，近似 totalMV 单位） |
| `price` | number | 元 | 参考价格（新浪 etfSpot.price；为 0 时回退 prev_close） |
| `discount_rate` | number | % | 折溢价率（=(price−同花顺 latest_unit_nav)/nav×100；近似） |
| `shares_chg` | number | 份 | 份额变化（当前 fund_shares − 上一交易日 fund_shares；上一交易日向前最多找15个自然日） |
| `shares_chg_ratio` | number | % | 份额变化率（=shares_chg/当前 fund_shares×100；近似） |
| `turnover_rate` | number | % | 换手率近似（=etfSpot.amount/etf_size×100；盘中快照时点） |

## etfProfile · ETF 基金档案（同花顺）

同花顺基金基本信息（AKShare fund_info_ths，symbol=6位基金代码，如 510300；非东财 push2）：返回基金代码/简称/全称/类型/投资类型/基金经理/成立日期/成立规模/管理费/托管费/管理人/托管人/最高认购费/最高申购费/最高赎回费/业绩比较基准等；用于补 etf 的 establishDate/manageInstitution/trusteeInstitution/managementFee/custodyFee/subscriptionFee 等档案字段；仅单只基金、按原网页键值对解析；实测 510300 返回 18 行（5 亿+基金）。

- 域：基金
- 主键：`code`（基金代码唯一标识一条 ETF 档案）
- 默认参数：`{"code":"sh510300"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 基金代码（带市场前缀，如 sh510300） |
| `name` | string | - | 基金简称 |
| `full_name` | string | - | 基金全称 |
| `fund_type` | string | - | 基金类型（如 ETF） |
| `invest_type` | string | - | 投资类型（如 指数型） |
| `manager` | string | - | 基金经理 |
| `management_company` | string | - | 基金管理人 |
| `trustee_institution` | string | - | 基金托管人 |
| `establish_date` | string | - | 成立日期（YYYY-MM-DD） |
| `establish_size` | string | - | 成立规模（源文本，如 329.69亿份） |
| `management_fee` | number | % | 管理费（源百分比，如 0.15） |
| `custody_fee` | number | % | 托管费（源百分比，如 0.05） |
| `max_subscription_fee` | number | % | 最高认购费（%） |
| `max_purchase_fee` | number | % | 最高申购费（%） |
| `max_redemption_fee` | number | % | 最高赎回费（%） |
| `benchmark` | string | - | 业绩比较基准 |

## etfHoldingsSummary · ETF 持仓集中度（腾讯持仓汇总）

基于腾讯 ETF 持仓明细（AKShare fund_etf_holdings_tx，symbol=6位基金代码）按 市值占比 排序汇总：holdings_count=披露持仓条数、top10_ratio=前10大持仓市值占比合计、top20_ratio=前20大持仓市值占比合计、total_weight=全部披露持仓市值占比合计；用于补 etf.prlistTop20Ratio（ashareapi 参考 sh510300=32.15，实网 2026-12-24 腾讯持仓 top20=32.5906，时点/口径近似）；仅支持 A 股 ETF 代码，返回一只基金一行；原接口非实时、约 5s。

- 域：基金
- 主键：`code`（ETF 代码唯一标识一条持仓汇总）
- 默认参数：`{"code":"sh510300"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | ETF 代码（带市场前缀，如 sh510300） |
| `holdings_count` | number | 条 | 披露持仓条数 |
| `top10_ratio` | number | % | 前10大持仓市值占比合计（%） |
| `top20_ratio` | number | % | 前20大持仓市值占比合计（%） |
| `total_weight` | number | % | 全部披露持仓市值占比合计（%） |

## etfHoldingsDetail · ETF 申赎篮子明细（腾讯估值）

基于腾讯 ETF 申赎篮子估值明细（AKShare fund_etf_holdings_tx，与 etfHoldingsSummary 同一底层，不额外重复调用）：返回 fund_etf_holdings_tx 的证券代码/简称/市场代码/数量/最新价/币种/汇率/市值/估值方式/市值占比。注意这是交易所 PCF 申赎篮子的按最新价与汇率估算市值，不是基金定期报告持仓；含现金替代行；默认 code=sh510300、limit=300（1..2000），按市值占比降序。

- 域：基金
- 主键：`code|market_code|security_code`（ETF 代码 + 市场代码 + 成分证券代码 唯一标识一条申赎篮子估值明细）
- 默认参数：`{"code":"sh510300","limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | ETF 代码（带市场前缀，如 sh510300） |
| `security_code` | string | - | 成分证券代码（源值） |
| `security_name` | string | - | 成分证券简称（源值） |
| `market_code` | string | - | 市场代码（源值，如 101/102） |
| `quantity` | number | - | 证券数量（源单位，通常为股/份） |
| `latest_price` | number | - | 最新价（源币种） |
| `currency` | string | - | 币种（源值，如 CNY/HKD/USD） |
| `fx_rate` | number | - | 人民币汇率（源折算值） |
| `market_value` | number | 元 | 估算市值（人民币元） |
| `valuation_method` | string | - | 估值方式（源值：行情/现金替代） |
| `weight_pct` | number | % | 市值占比（%） |

## etfNavHistory · ETF 单位/累计净值历史（天天基金）

ETF 单位净值与累计净值历史（AKShare fund_open_fund_info_em，天天基金 pingzhongdata，非实时）：code=基金代码（带市场前缀，如 sh510300），返回 date（净值日期）、unit_nav（单位净值，元）、accumulated_nav（累计净值，元）、daily_return_pct（日增长率，源值 %）；按 date 升序返回最近 limit 条（默认 60，1..5000）。净值披露时点以源为准，可能滞后于行情交易日。

- 域：基金
- 主键：`code|date`（基金代码（查询参数）+ 净值日期唯一标识一条净值记录）
- 默认参数：`{"code":"sh510300","limit":60}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 净值日期（YYYY-MM-DD） |
| `unit_nav` | number | 元 | 单位净值 |
| `accumulated_nav` | number | 元 | 累计净值 |
| `daily_return_pct` | number | % | 日增长率（源值） |

## etfPcf · ETF 申购赎回清单（PCF）

ETF 每日申购赎回清单（PCF，对应 etf 的 prlistDate/prlistCashBalance 等 prlist* 字段候选）：来自 AKShare fund_etf_pcf（函数说明列出上交所/深交所 ETF 申赎清单 sse.com.cn/szse.cn，非 EM push2）；实测 510300 返回 300 行/16 列（基金代码、交易日期、申赎单位、申赎单位净值、现金差额、预估现金差额、证券代码/简称、市场代码、数量、现金替代标志、申购/赎回溢价比例/替代金额、申赎现金）；为每只 ETF 的最新每日 PCF 明细，非历史逐日。

- 域：基金
- 主键：`fund_code|trade_date|security_code|market_code`（基金代码 + 交易日期 + 成分证券代码 + 市场代码 唯一标识一条 PCF 成分记录）
- 默认参数：`{"code":"sh510300","limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `fund_code` | string | - | 基金代码（6 位） |
| `trade_date` | string | - | 交易日期（YYYY-MM-DD） |
| `creation_unit` | number | 份 | 申赎单位 |
| `nav_per_unit` | number | 元 | 申赎单位净值 |
| `cash_difference` | number | 元 | 现金差额 |
| `estimated_cash_difference` | number | 元 | 预估现金差额 |
| `component_market_value` | number | 元 | 成分证券市值（派生：申赎单位净值 - 现金差额，元；需核对） |
| `security_code` | string | - | 成分证券代码 |
| `security_name` | string | - | 成分证券简称 |
| `market_code` | string | - | 市场代码（源值） |
| `quantity` | number | 股 | 证券数量 |
| `cash_substitute_flag` | string | - | 现金替代标志（源值） |
| `purchase_premium_rate` | number | - | 申购溢价比例（源值，需核对单位/口径） |
| `redemption_discount_rate` | number | - | 赎回折价比例（源值，需核对单位/口径） |
| `purchase_substitute_amount` | number | 元 | 申购替代金额 |
| `redemption_substitute_amount` | number | 元 | 赎回替代金额 |
| `creation_redemption_cash` | boolean | - | 申赎现金（源布尔值） |

## financeIndicator · 财务分析指标（AKShare stock_financial_analysis_indicator）

AKShare stock_financial_analysis_indicator(symbol, start_year) 的财务分析指标（对应 finance 剩余 TTM/比例/加权 ROE 等 raw 字段的补充候选，非 ashareapi 官方/非等价）：来源新浪/相关公开接口；字段含摊薄/加权每股收益、每股净资产、每股经营现金流、每股资本公积/未分配利润、毛利率/净利率、加权 ROE/ROE、股息发放率、主营利润比重、周转率、流动/速动比率、资产负债率、总资产等；实测 600519(2024 起) 11 行/86 列；指标单位随列不同（元/元每股/%/次/倍），未统一。

- 域：公司财务
- 主键：`code|report_date`（code（查询参数）+ report_date 唯一标识一条财务分析指标记录）
- 默认参数：`{"code":"sh600519","start_year":"2024","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期日期（YYYY-MM-DD） |
| `diluted_eps` | number | 元 | 摊薄每股收益 |
| `weighted_eps` | number | 元 | 加权每股收益 |
| `adjusted_eps` | number | 元 | 每股收益_调整后 |
| `deducted_eps` | number | 元 | 扣除非经常性损益后的每股收益 |
| `bvps_before_adjustment` | number | 元 | 每股净资产_调整前 |
| `bvps_after_adjustment` | number | 元 | 每股净资产_调整后 |
| `operating_cashflow_per_share` | number | 元 | 每股经营性现金流 |
| `capital_reserve_per_share` | number | 元 | 每股资本公积金 |
| `undistributed_profit_per_share` | number | 元 | 每股未分配利润 |
| `gross_margin` | number | - | 销售毛利率（源为百分数 %） |
| `net_margin` | number | - | 销售净利率（源为百分数 %） |
| `weighted_roe` | number | - | 加权净资产收益率（源为百分数 %） |
| `roe` | number | - | 净资产收益率（源为百分数 %） |
| `dividend_payout_ratio` | number | - | 股息发放率（源为百分数 %） |
| `main_profit_proportion` | number | - | 主营利润比重（源值） |
| `total_asset_turnover` | number | 次 | 总资产周转率 |
| `inventory_turnover` | number | 次 | 存货周转率 |
| `receivables_turnover` | number | 次 | 应收账款周转率 |
| `current_ratio` | number | - | 流动比率（倍） |
| `quick_ratio` | number | - | 速动比率（倍） |
| `debt_to_assets` | number | - | 资产负债率（源为百分数 %） |
| `total_assets` | number | 元 | 总资产 |

## etfThsSpot · ETF 净值快照（同花顺）

同花顺 ETF 实时/最新净值快照（对应 etf 的 nav/unitNav/navChange/navChangePct/purchaseStatus/redemptionStatus 等字段的公共候选，非 ashareapi 官方/非等价）：来自 AKShare fund_etf_spot_ths（同花顺，非 EM push2）；实测 1828 行/16 列（序号、基金代码、基金名称、当前/前一日单位净值与累计净值、增长值、增长率、赎回/申购状态、最新交易日、最新单位/累计净值、基金类型、查询日期）。

- 域：基金
- 主键：`fund_code|latest_trade_date`（基金代码 + 最新交易日 唯一标识一条 ETF 净值快照）
- 默认参数：`{"limit":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `seq` | number | - | 序号 |
| `fund_code` | string | - | 基金代码（6 位） |
| `fund_name` | string | - | 基金名称 |
| `current_unit_nav` | number | 元 | 当前-单位净值 |
| `current_cumulative_nav` | number | 元 | 当前-累计净值 |
| `prev_unit_nav` | number | 元 | 前一日-单位净值 |
| `prev_cumulative_nav` | number | 元 | 前一日-累计净值 |
| `growth_value` | number | - | 增长值 |
| `growth_rate` | number | - | 增长率（源值，需核对单位 %） |
| `redemption_status` | string | - | 赎回状态（源值） |
| `purchase_status` | string | - | 申购状态（源值） |
| `latest_trade_date` | string | - | 最新-交易日 |
| `latest_unit_nav` | number | 元 | 最新-单位净值 |
| `latest_cumulative_nav` | number | 元 | 最新-累计净值 |
| `fund_type` | string | - | 基金类型 |
| `query_date` | string | - | 查询日期 |

## financeKeyIndicator · 财务关键指标（同花顺长表）

同花顺财务关键指标长表（对应 finance 剩余比率/增长率/每股字段的补充公共源，非 ashareapi 官方/非等价）：来自 AKShare stock_financial_key_indicator_ths（同花顺，非 EM push2）；字段 report_date/report_name/report_period/quarter_name/metric_name/value/single/yoy/mom/single_yoy；实测 600519 按报告期 1200 行/24 metrics（assets_debt_ratio、basic_eps、business_cycle、calc_per_net_assets、conservative_quick_ratio、current_ratio、deduct_net_profit_yoy_growth_ratio、equity_ratio、index_deduct_holder_net_profit、index_full_diluted_roe、index_per_operating_cash_flow_net、index_weighted_avg_roe、inventory_turnover_days/ratio、operating_income_total、parent_holder_net_profit、per_capital_reserve、per_undistributed_profits、quick_ratio、receive_accounts_turnover_days、sale_gross_margin、sale_net_interest_ratio 等）；单位/比率口径随 metric 不同。

- 域：公司财务
- 主键：`code|report_date|metric_name`（code（查询参数）+ report_date + metric_name 唯一标识一条关键指标记录）
- 默认参数：`{"code":"sh600519","indicator":"按报告期","limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期日期（YYYY-MM-DD） |
| `report_name` | string | - | 报告名称 |
| `report_period` | string | - | 报告期（源格式） |
| `quarter_name` | string | - | 季度名称 |
| `metric_name` | string | - | 同花顺关键指标英文 metric_name |
| `value` | number | - | 指标值（累计口径，源值） |
| `single` | number | - | 单季/单期值 |
| `yoy` | number | - | 同比（比率小数） |
| `mom` | number | - | 环比（比率小数） |
| `single_yoy` | number | - | 单季同比（比率小数） |

## usKline · 美股与指数日K

AKShare stock_us_hist_sina 个股历史行情及 index_us_daily_sina 指数日线。指数仅支持 .DJI、.IXIC、.INX、.NDX，不复权。个股支持 daily、weekly、monthly。count 上限 9999。

- 域：美股行情
- 主键：`symbol|date`（symbol 为美股代码，date 为交易日）
- 默认参数：`{"symbol":"AAPL","count":5}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `symbol` | string | - | 美股或指数代码（如 AAPL、.DJI） |
| `date` | string | - | 交易日（YYYY-MM-DD） |
| `open` | number | 美元或指数点 | 开盘价 |
| `high` | number | 美元或指数点 | 最高价 |
| `low` | number | 美元或指数点 | 最低价 |
| `close` | number | 美元或指数点 | 收盘价 |
| `volume` | number | 股或指数源单位 | 成交量 |

## futuresKline · 境内外期货日线

按 nf_ 或 hf_ 合约代码返回升序日线，保留源交易日和品种计价单位，最多 2000 根。

- 域：期货行情
- 主键：`code|date`（期货代码和交易日唯一标识一根日线）
- 默认参数：`{"code":"hf_CL","count":500}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 期货代码 |
| `date` | string | - | 交易日（YYYY-MM-DD） |
| `open` | number | 源单位随品种 | 开盘价 |
| `high` | number | 源单位随品种 | 最高价 |
| `low` | number | 源单位随品种 | 最低价 |
| `close` | number | 源单位随品种 | 收盘价 |
| `volume` | number | 源单位随品种 | 成交量 |

## futuresSpot · 境内外期货快照

AKShare 外盘实时行情和国内连续合约快照。国内使用源交易日、昨结、持仓及成交量，夜盘交易日可为次日。missing 列出未返回的代码。

- 域：期货行情
- 主键：`code|date|time`（code（含市场前缀）+ date + time 唯一标识一条快照）
- 默认参数：`{"codes":"hf_CL,hf_GC"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 期货代码（如 hf_CL 或 nf_RB0） |
| `name` | string | - | 品种名称（源中文名，如 NYMEX原油） |
| `price` | number | 源单位随品种 | 最新价 |
| `prev_settle` | number | 源单位随品种 | 昨日结算价（新浪 hf_ [7]） |
| `open` | number | 源单位随品种 | 开盘价 |
| `high` | number | 源单位随品种 | 最高价 |
| `low` | number | 源单位随品种 | 最低价 |
| `bid` | number | - | 买价 |
| `ask` | number | - | 卖价 |
| `chg` | number | - | 涨跌额（最新价-昨日结算价） |
| `pct_chg` | number | % | 涨跌幅（%） |
| `hold` | number | - | 持仓量（源值） |
| `time` | string | - | 行情时间（HH:MM:SS） |
| `date` | string | - | 日期（YYYY-MM-DD） |
| `volume` | number | 手 | 国内连续合约成交量 |
| `exchange` | string | - | 国内交易所源代码 |

## fxSpot · 外汇即期报价（USD/CNH、USD/CNY）

新浪财经 hq.sinajs.cn 外汇实时报价（fx_susdcnh/fx_susdcny；用户 2026-12-20 确认接入）。每行一个货币对（pair=cnh|cny）：time 行情时间 HH:MM:SS、price 最新价、prev 昨收、chg 涨跌额、pct 涨跌幅（%）。

- 域：外汇行情
- 主键：`pair|time`（pair + time 唯一标识一条快照）
- 默认参数：`{}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `pair` | string | - | 货币对代码：cnh=USD/CNH（离岸）、cny=USD/CNY（在岸） |
| `name` | string | - | 货币对名称 |
| `time` | string | - | 行情时间（HH:MM:SS） |
| `price` | number | - | 最新价 |
| `prev` | number | - | 昨收（用于计算 pct） |
| `chg` | number | - | 涨跌额 |
| `pct` | number | % | 涨跌幅（%） |

## usSpot · 美股实时报价（新浪）

新浪财经 hq.sinajs.cn 美股与美股指数实时报价（gb_ 前缀；用户 2026-12-23 确认新增 sina_us Provider）。按 DSH 风格代码（usAAPL、usDJI 等）批量查询，返回价格/涨跌幅/涨跌额/开高低/昨收/成交量/总市值（亿美元）/行情时间；非官方授权或开放许可，不构成投资建议。

- 域：美股行情
- 主键：`code|time`（code（DSH 风格美股代码）+ time（行情时间）唯一标识一条美股实时报价）
- 默认参数：`{"codes":"usAAPL,usNVDA"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | DSH 风格美股/指数代码（如 usAAPL、usDJI） |
| `name` | string | - | 中文名称（新浪 GBK 解码） |
| `price` | number | 美元或指数点 | 最新价 |
| `change_pct` | number | % | 涨跌幅 |
| `change` | number | 美元或指数点 | 涨跌额 |
| `prev_close` | number | 美元或指数点 | 昨收 |
| `open` | number | 美元或指数点 | 开盘价 |
| `high` | number | 美元或指数点 | 最高价 |
| `low` | number | 美元或指数点 | 最低价 |
| `volume` | number | 股 | 成交量 |
| `market_cap` | number | 亿美元 | 总市值（新浪 f12 美元 / 1e8；指数无市值为 null） |
| `time` | string | - | 行情时间（YYYY-MM-DD HH:MM:SS） |

## bigOrder · L2 大单净额分时

分钟级大单净额数据契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`code|time`（代码 + 分钟时间）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `time` | string | - | 分钟时间 |
| `net` | number | 元 | 大单净额 |
| `buy` | number | 元 | 大单买入 |
| `sell` | number | 元 | 大单卖出 |

## bigOrderFlow · L2 大单成交明细

逐笔大单成交方向契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`code|time|price|volume`（代码 + 时间 + 价格 + 成交量）
- 默认参数：`{"code":"sh600519","limit":200}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `time` | string | - | 成交时间 |
| `price` | number | 元 | 成交价 |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `side` | string | - | 成交方向 |

## bigOrderQueue · L2 大单委托流

大单挂单与撤单标记契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`code|time|side|price`（代码 + 时间 + 方向 + 价格）
- 默认参数：`{"code":"sh600519","limit":200}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `time` | string | - | 委托时间 |
| `side` | string | - | 买卖方向 |
| `price` | number | 元 | 委托价 |
| `volume` | number | 股 | 委托量 |
| `cancelled` | boolean | - | 是否撤单 |

## bigOrderHistory · L2 历史大单净额

逐日大单净额契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`code|date`（代码 + 交易日）
- 默认参数：`{"code":"sh600519","limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `date` | string | - | 交易日 |
| `net` | number | 元 | 大单净额 |
| `buy` | number | 元 | 大单买入 |
| `sell` | number | 元 | 大单卖出 |

## bigOrderSplit · L2 主力资金四分解

主动/被动买卖四分解契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`code|time`（代码 + 分钟时间）
- 默认参数：`{"code":"sh600519"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `time` | string | - | 分钟时间 |
| `active_buy` | number | 元 | 主动买入 |
| `passive_buy` | number | 元 | 被动买入 |
| `active_sell` | number | 元 | 主动卖出 |
| `passive_sell` | number | 元 | 被动卖出 |

## bigOrderRank · L2 全市场主力净额榜

全市场主力净额排行契约。当前仅提供 synthetic 样例。

- 域：L2 微观结构
- 主键：`date|rank`（交易日 + 排名）
- 默认参数：`{"limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `rank` | number | - | 排名 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `net` | number | 元 | 主力净额 |
| `buy` | number | 元 | 主力买入 |
| `sell` | number | 元 | 主力卖出 |

## bigOrderFlowFull · L2 大单成交·全天完整

单股当日全部逐笔大单成交（无 200 笔截断）契约。当前仅提供 synthetic 样例；待接入合规公开源。

- 域：L2 微观结构
- 主键：`code|time|price|volume`（代码 + 时间 + 价格 + 成交量）
- 默认参数：`{"code":"sh600519","limit":2000}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `code` | string | - | 股票代码 |
| `time` | string | - | 成交时间 |
| `price` | number | 元 | 成交价 |
| `volume` | number | 股 | 成交量 |
| `amount` | number | 元 | 成交额 |
| `side` | string | - | 成交方向 |

## marketMood · 市场情绪（破板率 + 赚钱效应）

短线情绪日序列契约：破板家数/破板率、成功率、盈利概率。当前仅提供 synthetic 样例。

- 域：市场情绪
- 主键：`date`（交易日）
- 默认参数：`{"limit":9}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `break_count` | number | 家 | 破板家数 |
| `break_rate` | number | % | 破板率 |
| `success_rate` | number | % | 成功率 |
| `profit_rate` | number | % | 盈利概率 |

## newHigh · 百日新高（按题材汇总）

按题材汇总的百日新高家数契约。当前仅提供 synthetic 样例。

- 域：板块题材
- 主键：`date|theme`（交易日 + 题材）
- 默认参数：`{"date":"2026-12-23","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `rank` | number | - | 排名 |
| `theme` | string | - | 题材名称 |
| `plate_code` | string | - | 板块代码 |
| `count` | number | 家 | 百日新高家数 |

## limitReason · 涨停原因（个股历史）

单股历史涨停记录 + 完整涨停原因契约。当前仅提供 synthetic 样例。

- 域：市场情绪
- 主键：`date|code`（交易日 + 代码）
- 默认参数：`{"code":"sh600519","limit":20}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `dragon_rank` | string | - | 日内龙几 |
| `plates` | string | - | 板块代码（逗号分隔） |
| `reason` | string | - | 涨停原因 |
| `concept` | string | - | 概念说明 |

## tailChase · 尾盘抢筹（全市场）

尾盘抢筹金额榜契约（抢筹金额/撮合成交/抢筹幅度/题材）。当前仅提供 synthetic 样例。

- 域：资金动向
- 主键：`date|code`（交易日 + 代码）
- 默认参数：`{"limit":300}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `rank` | number | - | 排名 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `theme` | string | - | 所属题材 |
| `change_pct` | number | % | 涨幅 |
| `chase_amount` | number | 元 | 抢筹金额 |
| `match_amount` | number | 元 | 撮合成交 |
| `chase_pct` | number | % | 抢筹幅度 |

## dabanDaily · 打板历史日报

每日打板复盘统计契约（涨停/炸板/破板率/封板率/最高板/连板家数/晋级率）。当前仅提供 synthetic 样例。

- 域：市场情绪
- 主键：`date`（交易日）
- 默认参数：`{"date":"2026-12-23"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `limit_up_count` | number | 家 | 涨停家数 |
| `broken_count` | number | 家 | 炸板家数 |
| `break_rate` | number | % | 破板率 |
| `seal_rate` | number | % | 封板率 |
| `max_streak` | number | 板 | 最高连板 |
| `lianban_count` | number | 家 | 连板家数 |
| `promotion_rate` | number | % | 晋级率 |

## dabanLadder · 连板梯队完整版

连板梯队个股契约（连板高度/个股/题材/涨停天数/反包）。当前仅提供 synthetic 样例。

- 域：市场情绪
- 主键：`date|code`（交易日 + 代码）
- 默认参数：`{"date":"2026-12-23","limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `streak` | number | 板 | 连板高度 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `board_name` | string | - | 所属板块 |
| `limit_days` | number | 天 | 区间涨停天数 |
| `is_repack` | boolean | - | 是否反包 |

## lhbDetail · 龙虎榜个股详情（分榜单）

龙虎榜上榜个股按榜单分组的买卖席位明细契约。当前仅提供 synthetic 样例。

- 域：龙虎榜
- 主键：`date|code|group_name|seat_name`（交易日 + 代码 + 榜单组 + 营业部）
- 默认参数：`{"code":"sh600519","date":"2026-12-23"}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `group_name` | string | - | 榜单组 |
| `reason` | string | - | 上榜理由 |
| `buy_total` | number | 元 | 买入合计 |
| `sell_total` | number | 元 | 卖出合计 |
| `net_buy` | number | 元 | 净买入 |
| `seat_name` | string | - | 营业部名称 |
| `buy` | number | 元 | 买入金额 |
| `sell` | number | 元 | 卖出金额 |

## lhbList · 龙虎榜个股清单（每日全市场）

某交易日全市场龙虎榜个股清单契约。当前仅提供 synthetic 样例。

- 域：龙虎榜
- 主键：`date|code`（交易日 + 代码）
- 默认参数：`{"date":"2026-12-23","limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `code` | string | - | 股票代码 |
| `name` | string | - | 股票名称 |
| `price` | number | 元 | 现价 |
| `change_pct` | number | % | 涨跌幅 |
| `turnover_rate` | number | % | 换手率 |
| `net_buy` | number | 元 | 净买入 |
| `float_market_cap` | number | 元 | 流通市值 |
| `total_market_cap` | number | 元 | 总市值 |
| `associated_broker_count` | number | 家 | 关联营业部数 |
| `group_count` | number | 组 | 榜单组数 |

## youziSeats · 营业部龙虎榜（排行）

营业部维度龙虎榜排行契约。当前仅提供 synthetic 样例。

- 域：资金动向
- 主键：`date|broker_id`（交易日 + 营业部 ID）
- 默认参数：`{"date":"2026-12-23","limit":100}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `date` | string | - | 交易日 |
| `rank` | number | - | 排名 |
| `broker_id` | string | - | 营业部 ID |
| `broker_name` | string | - | 营业部名称 |
| `buy` | number | 元 | 买入金额 |
| `sell` | number | 元 | 卖出金额 |
| `net` | number | 元 | 净额 |
| `join_num` | number | 家 | 上榜家数 |

## northboundSector · 北向资金分板块持仓（季度）

北向资金分板块季度持仓契约。当前仅提供 synthetic 样例。

- 域：资金动向
- 主键：`report_date|plate_code`（报告期 + 板块代码）
- 默认参数：`{"report_date":"2026-09-30","limit":50}`
- 分区：所有 capability 记录追加写入 data/archive.duckdb 的 records 表，按 id 保留写入顺序

| 字段 | 类型 | 单位 | 说明 |
|---|---|---|---|
| `report_date` | string | - | 报告期（季度末） |
| `plate_code` | string | - | 板块代码 |
| `plate_name` | string | - | 板块名称 |
| `holding_value` | number | 元 | 持股市值 |
| `holding_ratio` | number | % | 持股占比 |
| `net_buy` | number | 元 | 区间净买入 |

能力数量：130。

> 仅为学术研究数据整理，不构成投资建议；已配置 synthetic（sample）、AKShare（open-licensed）、World Bank WDI（macro，CC BY 4.0）、BIS（macro，WS_XRU/WS_CBPOL）、ECB（macro，EXR/FM）、Eurostat（macro，une_rt_m）、OECD（macro，CLI）与 Bank of England（macro，Bank Rate）；归档可能包含多类来源，请以记录字段为准。
