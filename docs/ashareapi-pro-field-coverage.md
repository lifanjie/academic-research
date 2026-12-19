# ashareapi 专业版字段核对与数据源覆盖矩阵（2026-12-19 重建版）

> **重建说明**：本文件在 2026-12-19 因过度宽泛的临时全局数字替换事故受损（旧版逐年数字不可靠）。经用户明确同意，已人工重建为干净的当前摘要；旧版受损的历史章节/数字不再作为证据。事故记录：[reports/round125-doc-corruption-incident-20261219.md](../reports/round125-doc-corruption-incident-20261219.md)。权威机器可读数据：`reports/ashareapi-pro-field-coverage-20261218.json`；干净摘要：`reports/round129-coverage-summary-20261219.md`；全端点台账：`reports/round131-clean-endpoint-ledger-20261219.md`。

## 1. 目标与口径

- 目标：以用户提供的 ashareapi 专业版字段为基准，对照本项目 `D:\academic-research` 的开放许可数据能力，逐字段登记可找到的对应数据源/能力。
- 归档准入只接受 `synthetic` 或 `open-licensed`；ashareapi 仅作字段核对基准，不将其付费数据写入项目归档，不在文档/报告/终端/归档中保存 Key；Key 扫描为 0。
- 覆盖矩阵的状态含义：
  - `covered`：端点字段均有明确映射；
  - `partial`：部分字段映射，其余未映射（静态 PE 替代、指定 code 实时/派生近似都仍记 partial）；
  - `partial_schema`：仅部分 raw 字段映射（如 finance 三表/摘要指标）；
  - `derived` / `platform` / `platform_derived` / `derived_candidate`：服务端派生或平台性字段，非外部数据源（仍列未映射）；
  - `gap_candidate`：有候选方案待验证（当前 auction）；
  - `gap_unlicensed`：无合规来源（当前端点/字段均已归零；原字段转为 partial 等，不代表全部覆盖）。

## 2. 当前总览（2026-12-19；来自 coverage JSON）

- 端点 **91**；字段行 **1367**；显式映射 **851**；未映射 **516**。
- 未映射分布：derived/platform 类 **199**（非外部数据源）；数据源型约 **317**（finance/finance-batch 各 24、etf 76 为最大）。
- endpoints_by_status：`derived_candidate 2、partial 48、covered 11、partial_schema 4、gap_candidate 2、gap_unlicensed 0、derived 8、platform 10、platform_derived 6`。
- fields_by_status：`derived_candidate 8、partial 648、covered 61、partial_schema 455、gap_candidate 4、gap_unlicensed 0、derived 90、platform 51、platform_derived 50`。
- 项目能力数 **96**（catalog/provider）；archive 中有记录的能力 90（新增能力尚无归档记录）。

## 3. 已落地的新增能力 / 实际实现

### 3.1 `industryPe`（第 91 个能力，巨潮行业静态市盈率）
- 来源：AKShare `stock_industry_pe_ratio_cninfo(symbol, date)`（webapi.cninfo.com.cn；1.20.81）；用户同意作为 sector-valuation 部分替代。
- 12 字段：change_date、industry_classification、industry_level、industry_code、industry_name、company_count、included_company_count、total_market_cap_static、net_profit_static、static_pe_weighted、static_pe_median、static_pe_arithmetic；默认 `symbol=证监会行业分类、date=20261218、limit=500`。
- 实测（20261218，limit 2）：fields 12、count 2；首行 A / 农、林、牧、渔业；static_pe_weighted 20.47、static_pe_median 51.36、static_pe_arithmetic 101.42；open-licensed。
- 覆盖：sector-valuation 新增 `name→industry_name`、`EndDate→change_date` 两条身份/日期语义映射（2/33，余 31 未映射）；**静态 PE 不等价 PeTTM/PB/PS/PCF/DivTTM/历史分位/前周月季年值**，行业分类体系（同花顺/ashareapi vs 巨潮）不同。

### 3.2 `financeSheet`（第 92 个能力，同花顺三表长表）
- 来源：AKShare `stock_profit_sheet_ths` / `stock_balance_sheet_ths` / `stock_cash_flow_sheet_ths`（同花顺 basic.10jqka.com.cn，非 EM push2）；`statement=profit|balance|cashflow`（默认 profit）。
- 10 字段：report_date、report_name、report_period、quarter_name、metric_name、value、single、yoy、mom、single_yoy；默认 `code=sh600519、statement=profit、indicator=按报告期、limit=120`。
- 实测：profit 2550 行/51 metrics；balance 5950 行/119 metrics；cashflow 4500 行/90 metrics；sh600519 三表均 open-licensed。balance limit2 → accounts_payable value 3027434194.1、accounts_receivable value 364538360.24；cashflow limit2 → act_cash_flow_net value 84058979832.29、single 13368229713.23。
- 为 finance/finance-batch 映射提供 raw 候选（value=累计/期末值，single=单期值，yoy/single_yoy/mom=源端比率小数；单位随 metric_name 不同、未统一；`units` 为空）。
- 派生 metric：balance 报表按 report_date 计算 `derived_working_capital = total_current_assets - current_total_debt`；实测 600519 2026-09-30 为 232126353877.86，与 raw WorkingCapital 样例精确匹配。profit 报表另派生 `gross_profit_ttm=operating_income_ttm-operating_costs_ttm`、`gross_margin_ttm=gross_profit_ttm/operating_income_ttm*100`、`gross_margin_q=(operating_income.single-operating_costs.single)/operating_income.single*100`、`net_profit_ratio_ttm=parent_holder_net_profit_ttm/operating_income_ttm*100`、`main_profit_proportion=operating_profit/profit_total*100`；已映射 GrossProfitTTM/GrossIncomeRatioTTM/GrossIncomeRatio_Q/NetProfitRatioTTM/MainProfitProportion；另 DividendPS（元/股）→dividend.cash_dividend_ratio（元/10股，需×10；实测 25.60×10=256 与 600519 2026-09-30 cash_dividend_ratio=256 匹配）；profit/cashflow 报表按最近 4 个报告期的 single 之和派生 `${metric}_ttm`（无 single 则跳过）；已映射 10 个 raw TTM 字段（OperatingProfitTTM、OperatingRevenueTTM、TotalOperatingRevenueTTM、OperatingCostTTM、TotalOperatingCostTTM、NPParentCompanyOwnersTTM、NetOperateCashFlowTTM、NetInvestCashFlowTTM、NetFinanceCashFlowTTM、NetCashFlowTTM）。

### 3.2b etfPcf（第 93 个能力，ETF 申购赎回清单）
- 来源：AKShare `fund_etf_pcf(symbol)`（sse.com.cn/szse.cn ETF 每日申赎清单；非 EM push2）；17 字段（fund_code、trade_date、creation_unit、nav_per_unit、cash_difference、estimated_cash_difference、component_market_value、security_code、security_name、market_code、quantity、cash_substitute_flag、purchase_premium_rate、redemption_discount_rate、purchase_substitute_amount、redemption_substitute_amount、creation_redemption_cash）。
- 实测 510300：300 行/16 列；行 510300/2026-12-18、creation_unit 900000、nav_per_unit 3661622、cash_difference 36131、estimated_cash_difference 37377、000001 平安银行 1500 股、premium/discount 0.1、purchase/redemption substitute 17670、creation_redemption_cash false；open-licensed。
- 覆盖：etf 新增 `prlistDate→etfPcf.trade_date`、`prlistCashBalance→etfPcf.cash_difference`、`prlistMarketVal→etfPcf.component_market_value`（派生=nav_per_unit-cash_difference；510300 3661622-36131=3625491 与 raw 样例匹配）（3 条；etf 34→**37/119**、unmapped 85→**82**）；`prlistMarketVal/prlistTop20Ratio` 需按成分数量×价格/权重计算核对，仍未映射。

### 3.2c financeIndicator（第 94 个能力，AKShare 财务分析指标）
- 来源：AKShare `stock_financial_analysis_indicator(symbol, start_year)`；23 字段（摊薄/加权每股收益、每股净资产/经营现金流/资本公积/未分配利润、毛利率/净利率、加权 ROE/ROE、股息发放率、主营利润比重、总资产/存货/应收账款周转率、流动/速动比率、资产负债率、总资产等）；实测 600519(2025 起) 2 行、fields 23、weighted_roe 2026-06-30 为 16.75、roe 17.72、main_profit_proportion 108.3155；open-licensed。
- 覆盖：finance/finance-batch 新增 `ROEWeighted→financeIndicator.weighted_roe`（raw 样例 16.75 与 2026-06-30 值精确匹配）与 `DividendPaidRatio→financeIndicator.dividend_payout_ratio`（字段语义对应；实测 2026 年该源值为 null，待核对）；各 121→**123/167**、unmapped 46→**44**；summary mapped **800→805**、unmapped **567→562**。

### 3.2d etfThsSpot（第 95 个能力，同花顺 ETF 净值快照）
- 来源 AKShare `fund_etf_spot_ths()`（同花顺，非 EM push2）；16 字段（序号、基金代码/名称、当前/前一日单位/累计净值、增长值、增长率、赎回/申购状态、最新交易日、最新单位/累计净值、基金类型、查询日期）；实测 510300：fields 16、current_unit_nav 4.0694、latest_unit_nav 4.0694、growth_value 0.0004、growth_rate 0.02、purchase_status 开放、redemption_status 开放、latest_trade_date 2026-12-18；open-licensed。
- 覆盖：etf 新增 nav→current_unit_nav、unitNav→latest_unit_nav、navChange→growth_value、navChangePct→growth_rate、purchaseStatus→purchase_status、redemptionStatus→redemption_status（6 条语义/口径近似）；etf 37→**43/119**、unmapped 82→**76**；summary mapped **835→841**、unmapped **532→526**。

### 3.2e financeKeyIndicator（第 96 个能力，同花顺财务关键指标长表）
- 来源 AKShare `stock_financial_key_indicator_ths(symbol, indicator)`（同花顺，非 EM push2）；10 字段（report_date/report_name/report_period/quarter_name/metric_name/value/single/yoy/mom/single_yoy）；实测 600519 按报告期 1200 行/24 metrics（index_full_diluted_roe、deduct_net_profit_yoy_growth_ratio、index_per_operating_cash_flow_net、business_cycle、index_weighted_avg_roe 等）；open-licensed。
- 覆盖：finance/finance-batch 新增 NPParentCompanyCutYOY_Q→single（deduct_net_profit_yoy_growth_ratio；raw -7.09 vs 2026-06-30 -7.0988 接近）、RoeYOY→yoy（index_full_diluted_roe；raw -6.8713 vs -0.06871413×100=-6.871413）、OperCashFlowPS_Q→single（index_per_operating_cash_flow_net；raw 10.6939 vs 2026-09-30 10.6939 精确匹配）；各 140→**143/167**、unmapped 27→**24**；summary mapped **845→851**、unmapped **522→516**。

### 3.3 finance / finance-batch 映射
- FINANCE_METRICS：28→**42**（新增 13 指标 + operating_revenue_per_share）。
- 两 endpoint 各 **143/167** 已映射、**24** 未映射。
- 映射依据（字段级语义，不是全期值等同验证）：
  - 既有：财务摘要指标 23 项 + 身份/日期 4 项（code、SecuCode、EndDate、InfoPublDate）；
  - financeSheet 三表按样例值匹配/增长率匹配（value/single/yoy/single_yoy）+ 指标语义补充；
  - raw 样例值 vs THS value/single：相对容差 1e-6；raw 增长率（%）vs THS yoy/single_yoy（小数）×100：绝对容差 0.001；匹配所用为 600519 样例，历史样例期可能不同，单位/累计/单期/符号/报告期仍需逐项核对。
- `MainIncomePS` 因样例 72.5579 与实测 operating_revenue_per_share（每股营业收入 2026-09-30）104.769755 不一致，**已撤销映射**、保留未映射；`UndividedProfit→finance.value（undistributed_profit_per_share）`为字段名/量级语义映射（样例 159.7361），口径需核对。

### 3.4 easyquotation 腾讯快照字段（用户确认继续使用同一源）
- aShareSpot 35→**41** 字段：pe_dynamic、float_market_cap、limit_up、limit_down、volume_ratio、bid_ask_diff（新浪主通道对应字段为 null）；另含五档深度（bid2..5/ask2..5/各档 volume；35→含 18 depth 字段）。
- 实测 sh600519：fields 41、price 1516.44、pe_dynamic 22.05、float_market_cap 18956.74、limit_up 1635.04、limit_down 1337.76、volume_ratio 1.01、bid_ask_diff -37、open-licensed。
- 覆盖：snapshot **31/35**、snapshot-batch **30/34**，各余 4：status、speed、outer_vol、inner_vol（easyquotation 解析器未提供/未映射）；流通市值单位（亿元）、委差口径/量比需与 ashareapi 核对。
- orderbook **30/30**（五档实时；仍仅指定 code 实时快照，非历史/全市场；仍 partial）；许可记录见 `licenses/easyquotation/LICENSE.md`（MIT 仅代码，非底层腾讯数据条款授权、非官方）。

### 3.5 technical chip 派生代理（用户同意；非 vendor 原始筹码）
- technical 字段 58（含 chip_profit_rate、chip_avg_cost、chip_concentration_90、chip_concentration_70）；模型：历史日线典型价 (high+low+close)/3、成交量 × 0.5^(age/60) 权重（60 交易日半衰期）；获利盘=成本≤收盘价权重占比，平均成本=加权均价，集中度按 P95/P5、P85/P15 相对均值计算。
- 实测 sh600519：close 1516.44、chip_profit_rate 100、chip_avg_cost 1343.607712、chip_concentration_90 23.769587、chip_concentration_70 15.840189、open-licensed。
- 覆盖 chip **8/8**、chip-batch **7/7**（仍 partial：派生近似，非 vendor 原始数据）。

## 4. 其他映射摘要

- **fund-short**：EndDate→quote.date、ClosePrice→quote.close（2/8；quote 实测支持 hk00700）；余 6：code、name、SecuCode、ShortAmount、ShortRatio、ShortShares。gap_unlicensed→partial。
- **dehydrated**：title→researchReport.report_title、publish_time→researchReport.date（2/6，语义近似）；余 4：type、id、img、preview（预览/图片/版权未授权）。
- **industry-chain**：主题名称→conceptSummary.concept_name（1/2，语义近似）；余 1：主题代码。
- **sector-valuation**：2/33（见 §3.1）；余 31。
- **gap_unlicensed**：端点/字段均 0（原字段转为 partial 等；不代表全部覆盖）。
- 其他 partial 端点（未映射数）：hot 15、snapshot/snapshot-batch 各余 4、lhb 8、fund-flow 7、fund/fund-batch 各 6、sector 5、calendar 9、consensus 6、rating 10、report 5、theme、theme-insight 等；详见 `reports/round131-clean-endpoint-ledger-20261219.md`。

## 5. 候选源（未计入 mapped）

- **ETF PCF**：AKShare `fund_etf_pcf(symbol="510300")` 实测 300 行/16 列（基金代码、交易日期、申赎单位、申赎单位净值、现金差额、预估现金差额、证券代码/简称、市场代码、数量、现金替代标志、申购/赎回溢价比例/替代金额、申赎现金）；来源上交所/深交所 ETF 每日申赎清单（sse.com.cn/szse.cn）。首行 510300、2026-12-18、现金差额 36131、000001 平安银行 1500。可作 etf prlistDate/prlistCashBalance 直接候选，prlistMarketVal/prlistTop20Ratio 需按成分数量×价格/权重计算核对；尚未实现 etfPcf 能力。
- **THS 利润表**：已实现为 financeSheet，见 §3.2；不再列候选。
- **HK 卖空数据**：HKEX Daily Short Selling Data 官方为付费订阅（产品页标价 HK$750/月）；XOOMAR 第三方 API 宣称部分 free 但需 key/不等价/条款未确认；IEEE DataPort FINRA 聚合数据集（CC BY-NC 4.0）为第三方非 HKEX 日度数据，不可直接启用。未找到满足免费/无需书面授权+程序化+本地归档的 HK 每日卖空公开源。

## 6. 仍未覆盖/阻塞（截至 2026-12-19）

- auction 0/4：历史无合规非 EM 源；前瞻采集需交易日 9:15–9:25 用 easyquotation/Tencent 验证是否含竞价位/量/阶段（当前 2026-12-19 周六非交易时段无法验证、不可回溯）。
- finance/finance-batch 各余 46（多为 TTM/比例/特殊项目；MainIncomePS 等口径不一致；EBIT/FCFE/FCFF/ROE/TTM 等无直接匹配指标）。
- etf 余 85（估值/规模/净值/费率/分红/持有人/换手率等）；其他 partial 见 §4。
- sector-valuation 余 31；fund-short 余 6；dehydrated 余 4；industry-chain 余 1。
- 归档未变：files 116 / parsed 9827 / schema_v2 9774 / legacy 53 / dup 2722 / errors 0 / archive caps 90 / provider checks 92；最近 npm test 326/326、check exit 0；Key 扫描为 0。

## 7. 证据与历史

- 最近干净摘要：`reports/round129-coverage-summary-20261219.md`；全端点台账：`reports/round131-clean-endpoint-ledger-20261219.md`。
- 各轮实现/审计报告保留在 `reports/round*.md`（round108–135：industryPe、financeSheet 三表、finance 映射、easyquotation 快照字段、chip 派生、fund-short/quote、THS/ETF PCF 候选、source-coverage 同步、事故记录等）。
- 旧版逐年 Markdown 数字因事故已弃用；不再引用旧版中被误改的数字。事故报告：`reports/round125-doc-corruption-incident-20261219.md`。

仅为学术研究数据整理，不构成投资建议。ashareapi 仅作字段核对基准；本项目归档只接受 synthetic 或 open-licensed 数据。
