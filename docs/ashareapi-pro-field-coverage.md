# ashareapi 专业版字段核对与数据源覆盖矩阵（2026-12-19 重建版）

> **重建说明**：本文件在 2026-12-19 因过度宽泛的临时全局数字替换事故受损（旧版逐年数字不可靠）。经用户明确同意，已人工重建为干净的当前摘要；旧版受损的历史章节/数字不再作为证据。事故记录：[reports/round125-doc-corruption-incident-20261219.md](../reports/round125-doc-corruption-incident-20261219.md)。权威机器可读数据：`reports/ashareapi-pro-field-coverage-20261218.json`；干净摘要：`reports/round129-coverage-summary-20261219.md`；全端点台账：`reports/round131-clean-endpoint-ledger-20261219.md`。

> **2026-12-24 增补**：新增第 105 个能力 `institutionRatingSummary`（AKShare 新浪财经 `stock_institute_recommend`：股票综合评级 + 目标涨幅排名）；`rating` 端点补齐 10 个缺失字段映射并重映射 `targetPriceAvg`，该端点 **11/11 mapped → covered**。总映射 **851→861**、未映射 **516→506**。仅覆盖 A 股评级口径，非港股/美股；详见 §3.2f 与 [reports/ashareapi-rating-summary-20261224.md](../reports/ashareapi-rating-summary-20261224.md)。

> **2026-12-24 第 23 轮增补**：`calendar` 新增 `epsYoy→financeSheet.yoy`（project_metric=basic_eps，同比小数需×100；与 ashareapi BasicEPSYOY 最新期 0.00 一致；calendar 样例未实测），**16→17/21**（余 4）。总映射 **931→932**、未映射 **436→435**。

> **2026-12-24 第 22 轮增补**：`limit-up` 新增 `concepts→limitUp.industry`（概念/行业弱语义近似），**10→11/16**（余 5）。总映射 **930→931**、未映射 **437→436**。

> **2026-12-24 第 21 轮增补**：`hot` 新增 `index_value→hot.heat`（etf 类热度数值语义近似），**12→13/25**（余 12）。总映射 **929→930**、未映射 **438→437**。

> **2026-12-24 第 20 轮增补**：`hot` 新增 `symbol→hot.code`（多类别语义近似），**11→12/25**；`calendar` 新增 `date→restrictedRelease.date`（仅 lockup_release 表），**15→16/21**（余 5）。总映射 **927→929**、未映射 **440→438**。

> **2026-12-24 第 19 轮增补**：`hot` 新增 `title→hot.title` 映射（etf 类标题，语义近似），**10→11/25**（余 14）。总映射 **926→927**、未映射 **441→440**。

> **2026-12-24 第 18 轮增补**：`etfSize` 扩展至 **13 字段**，新增 `etf_size_yi`（亿元）；`etf` 新增 `totalMV→etfSize.etf_size_yi`，**58→59/119**（余 60）。总映射 **925→926**、未映射 **442→441**。

> **2026-12-24 第 17 轮增补**：新增第 110 个能力 `etfHoldingsSummary`（腾讯 ETF 持仓明细汇总：holdings_count/top10_ratio/top20_ratio/total_weight，5 字段）；`etf` 新增 `prlistTop20Ratio→etfHoldingsSummary.top20_ratio`，**57→58/119**（余 61）。总映射 **924→925**、未映射 **443→442**；`npm test` **454/454**。

> **2026-12-24 第 16 轮增补**：`etfSize` 扩展至 **12 字段**，新增 `turnover_rate`（盘中成交额/规模估算近似换手率）；`etf` 新增 `turnoverRate`、`etfTurnoverR` 2 条映射，**55→57/119**（余 62）。总映射 **922→924**、未映射 **445→443**。

> **2026-12-24 第 15 轮增补**：`etfSize` 扩展至 **11 字段**，新增 `shares_chg`、`shares_chg_ratio`；`etf` 新增 `sharesChg`、`sharesChgRatio` 2 条映射，**53→55/119**（余 64）。总映射 **920→922**、未映射 **447→445**。

> **2026-12-24 第 14 轮增补**：`etfSize` 扩展至 **9 字段**，新增 `price`、`discount_rate`（折溢价率近似）；`etf` 新增 `etfDisc`、`disc` 2 条映射，**51→53/119**（余 66）。总映射 **918→920**、未映射 **449→447**。

> **2026-12-24 第 13 轮增补**：新增第 109 个能力 `etfProfile`（AKShare 同花顺基金档案 `fund_info_ths`，16 字段）；`etf` 新增 `establishDate`、`manageInstitution`、`trusteeInstitution`、`managementFee`、`custodyFee`、`subscriptionFee` 6 条映射，**45→51/119**（余 68）。总映射 **912→918**、未映射 **455→449**；`npm test` **452/452**。

> **2026-12-24 第 12 轮增补**：新增第 108 个能力 `etfSize`（上交所 ETF 份额 × 同花顺单位净值估算规模）；`etf` 新增 `etfSize`、`size` 2 条映射，**43→45/119**（余 74）。总映射 **910→912**、未映射 **457→455**；`npm test` **450/450**。

> **2026-12-24 第 11 轮增补**：`dividend` 扩展至 **23 字段**，新增 `dividend_ttm`（近 12 个月现金分红总额，按除权除息日回看 365 天求和）；`finance`/`finance-batch` 新增 `DividendTTM` 映射，各 **163→164/167**（余 3：EnterpriseType、FCFE、FCFF）。总映射 **908→910**、未映射 **459→457**。

> **2026-12-24 第 10 轮增补**：`financeSheet` 扩展至 **11 字段**，新增行级 `statement`（profit/balance/cashflow）；`finance`/`finance-batch` 新增 `type` 映射（income↔profit 语义；balance/cashflow 同名），各 **162→163/167**（余 4）。总映射 **906→908**、未映射 **461→459**。

> **2026-12-24 第 9 轮增补**：`financeRatios` 扩展至 **27 字段**，新增 `net_oper_cycle`（≈ business_cycle − 应付账款周转天数；近似口径）；`finance`/`finance-batch` 新增 `NetOperCycle` 映射，各 **161→162/167**（余 5）。总映射 **904→906**、未映射 **463→461**。

> **2026-12-24 第 8 轮增补**：`financeRatios` 扩展至 **26 字段**，新增 `oper_cash_in_to_due_debt_q`（单季经营现金流净额/(短期借款+一年内到期非流动负债+应付票据)×100）；`finance`/`finance-batch` 新增 `OperCashInToDueDebt_Q` 映射，各 **160→161/167**（余 6）。总映射 **902→904**、未映射 **465→463**。

> **2026-12-24 第 7 轮增补**：`financeRatios` 扩展至 **25 字段**，新增 `debt_ratio_cut_ad_recp`（剔除预收/合同负债后的资产负债率）；`finance`/`finance-batch` 新增 `DebtARatioCutADRecp` 映射，各 **159→160/167**（余 7）。总映射 **900→902**、未映射 **467→465**。

> **2026-12-24 第 6 轮增补**：新增第 107 个能力 `sectorFundFlow`（AKShare 同花顺行业资金流排行，period=即时/3日排行/5日排行/10日排行/20日排行）；`sector` 新增 `mainInflow`、`mainOutflow`、`mainNetInflow5d`、`mainNetInflow20d` 4 条映射，**7→11/12**（余 turnoverRate）。总映射 **896→900**、未映射 **471→467**；`npm test` **448/448**。

> **2026-12-24 第 5 轮增补**：`financeRatios` 扩展至 **24 字段**，新增 `interest_bear_debt`（同花顺 balance 可用利息负债项之和）；`finance`/`finance-batch` 新增 `InterestBearDebt` 映射，各 **158→159/167**（余 8）。总映射 **894→896**、未映射 **473→471**。

> **2026-12-24 第 4 轮增补**：`dividend` 能力扩展至 **22 字段**（新增 `payment_date` 派息日、`shares_arrival_date` 股份到账日，`akshare_dividend_cninfo` 备援映射）；`calendar` 新增 3 条映射（`paymentDate→dividend.payment_date`、`dividendDistributionDate→dividend.shares_arrival_date`、`amount→restrictedRelease.release_shares` 万股×10000），`calendar` **12→15/21**（余 6）。总映射 **891→894**、未映射 **476→473**。

> **2026-12-24 第 3 轮增补**：`financeRatios` 扩展至 **23 字段**，再补 `EBIT`、`RoeYOY_Q`、`NPPCCGrowRate3Y`、`ORComGrowRate3Y` 四个字段；`finance` 与 `finance-batch` 均 **154→158/167**（余 9）。总映射 **883→891**、未映射 **484→476**。

> **2026-12-24 第 2 轮增补**：新增第 106 个能力 `financeRatios`（AKShare 同花顺三表按报告期合并派生 TTM/每股比率）；`finance` 与 `finance-batch` 各补齐 11 个缺失字段，均从 143/167 升至 **154/167**（余 13）。总映射 **861→883**、未映射 **506→484**；详见 §3.2g 与 [reports/ashareapi-finance-ratios-20261224.md](../reports/ashareapi-finance-ratios-20261224.md)。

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

- 端点 **91**；字段行 **1367**；显式映射 **932**；未映射 **435**（2026-12-24 第 23 轮；第 22 轮为 931/436）。
- 未映射分布：derived/platform 类 **199**（非外部数据源）；数据源型约 **236**（finance/finance-batch 各 3、etf 60 为最大；calendar 余 4、sector 余 1）。
- endpoints_by_status：`derived_candidate 2、partial 48、covered 12、partial_schema 3、gap_candidate 2、gap_unlicensed 0、derived 8、platform 10、platform_derived 6`。
- fields_by_status：`derived_candidate 8、partial 637、covered 72、partial_schema 455、gap_candidate 4、gap_unlicensed 0、derived 90、platform 51、platform_derived 50`。
- 项目能力数 **110**（catalog/provider；2026-12-24 第 17 轮）；新增能力的归档记录尚待受控聚合。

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

### 3.2f institutionRatingSummary（第 105 个能力，Sina 机构评级汇总）
- 来源：AKShare `stock_institute_recommend`（新浪财经 `stock.finance.sina.com.cn` 机构推荐池，非东方财富 push2）；bridge action `rating_summary` 合并 `股票综合评级`（买入/增持/中性/减持/卖出家数、综合评级、行业）与 `目标涨幅排名`（平均/最高/最低目标价、平均目标涨幅、评级机构数），按 6 位代码合并。
- 15 字段：`code/name/rating/industry/rating_buy_cnt/rating_inc_cnt/rating_hold_cnt/rating_dec_cnt/rating_sell_cnt/rating_cnt/forecast_institution_count/avg_target_price/max_target_price/min_target_price/avg_target_upside`；`rating_cnt` = 五类家数之和（派生）；可选 `code` 过滤、`limit` 默认 50；synthetic 样例与注册表（akshare/synthetic）已加入。
- 实测（2026-12-24 08:42 本地）：`institutionRatingSummary?limit=5` → 2.36s、5 行；sh600519：rating=买入、买入 11、增持 1、中性 0、减持 0、卖出 0、合计 12、评级机构数 2、平均目标价 1837.69、最高 2030、最低 1645.38、平均目标涨幅 19.65%。前 3 行含 sz002594 比亚迪（买入 14/增持 2、avg_target_price 104.8、max 111.96、min 97.25）、sh600887 伊利股份、sz002832 比音勒芬。
- 覆盖：`rating` 新增 `forecastInstitutions→forecast_institution_count`、`ratingBuyCnt→rating_buy_cnt`、`ratingCnt→rating_cnt`、`ratingDecCnt→rating_dec_cnt`、`ratingHoldCnt→rating_hold_cnt`、`ratingIncCnt→rating_inc_cnt`、`ratingSellCnt→rating_sell_cnt`、`targetPriceAvg→avg_target_price`（原 targetPriceAvg→institutionRatings.target_price 重映射）、`targetPriceMax→max_target_price`、`targetPriceMin→min_target_price`、`currentPrice→quote.close`（最新收盘价语义近似）；**11/11 mapped，status covered**。限制：仅 A 股，`ratingHoldCnt` 用新浪「中性家数」近似（非持有家数），`forecastInstitutions` 只含给出目标价的机构（实测 sh600519 为 2 家，而评级家数合计 12），不能直接等价港股/美股评级。
- 测试：新增 `test/institution_rating_summary.test.js`；全量 `npm test` **444/444**，api/data docs check、archive check exit 0；catalog **105** 能力（provider 105、akshare 101、synthetic 105；sources 仍 41/启用 33）。

### 3.2g financeRatios（第 106 个能力，三表派生的 TTM / 每股比率）
- 来源：同一 Provider 内调用 `_fetchFinanceSheet`（AKShare 同花顺利润表/资产负债表/现金流量表，`stock_profit_sheet_ths` / `stock_balance_sheet_ths` / `stock_cash_flow_sheet_ths`，按报告期）；新能力 `financeRatios` 读取三表同一 `report_date` 的原始 metric 合并计算；不依赖东财 push2，不写入归档。
- 19 字段：`code/report_date/paid_in_capital/parent_holder_equity/total_assets/parent_net_profit/parent_net_profit_ttm/deduct_net_profit/eps/eps_ttm/roe_ttm/roe_q/roe_cut/roe_cut_q/roa_ttm/main_income_ps/operating_revenue_ps_ttm/operating_cashflow_ps_ttm/cashflow_ps_ttm`；默认 `{code:"sh600519", limit:8}`，按报告期倒序。
- 公式：EPS=归母净利润/总股本（balance.equity）；EPSTTM=归母净利润TTM/总股本；ROETTM=归母净利润TTM/归母权益×100；ROE_Q=单季归母净利润/归母权益×100；ROECut=扣非归母净利润/归母权益×100；ROECut_Q=单季扣非归母净利润/归母权益×100；ROATTM=净利润TTM/总资产×100；MainIncomePS=营业收入/总股本；OperatingRevenuePSTTM=营业收入TTM/总股本；OperCashFlowPSTTM=经营现金流TTM/总股本；CashFlowPSTTM=现金及等价物净增加额TTM/总股本。
- 实测（2026-12-24 08:57 本地，sh600519 2026-09-30）：eps=51.570574（raw 51.5706）、eps_ttm=65.724307（raw 65.7243）、roe_ttm=30.294731（raw 30.2947）、roe_q=7.356267（raw 7.3563）、roe_cut=23.718179（raw 23.7182）、roe_cut_q=7.323108（raw 7.323108）、roa_ttm=26.744378（raw 26.7444）、main_income_ps=104.769755（raw 104.7698）、operating_revenue_ps_ttm=137.075162（raw 137.0752）、operating_cashflow_ps_ttm=85.901898（raw 85.9019）、cashflow_ps_ttm=29.189008（raw 29.189）；首次调用 4.8s（三次 bridge 顺序/并发排队）；旧报告期 2026-06-30 的 TTM 类为 null（THS TTM 仅最新期完整），单期比率可用。
- 覆盖：`finance` 与 `finance-batch` 各新增 11 条字段映射（EPS、EPSTTM、MainIncomePS、OperatingRevenuePSTTM、OperCashFlowPSTTM、CashFlowPSTTM、ROETTM、ROE_Q、ROECut、ROECut_Q、ROATTM），两表均 **143→154/167**、unmapped 24→13；mapped 总数 **861→883**、unmapped **506→484**。
- 测试：新增 `test/finance_ratios.test.js`（2 项：三表派生与 NO_DATA/错误码）；全量 `npm test` **446/446**；api/data docs check、archive check exit 0；catalog **110**（akshare 106 / synthetic 110；sources 41/启用 33 不变）。8787 已重启加载新能力（当前 PID 24456），live catalog 106 且 `financeRatios` 含 **23** 字段。
- **第 5 轮扩展（2026-12-24）**：`financeRatios` 新增 `interest_bear_debt`（short_term_loans+long_term_loan+bonds_payable+payable_short_term_bonds+lease_debt+year_non_current_debt+deposits_and_deposits+borrow_center_bank+borrowing_funds+trade_finance_debt 的非空项之和）；实测 sh600519 2026-09-30 = 17,534,425,628.66（吸收存款及同业存放 17,272,307,944.65 + 租赁负债 196,289,702.23 + 一年内到期非流动负债 65,827,981.78），与 ashareapi 参考 17,534,425,628.66 精确一致；另一期 2026-06-30=25,670,001,536.23。`finance`/`finance-batch` 各新增 1 条映射 → **159/167**（余 8：DebtARatioCutADRecp、DividendTTM、EnterpriseType、FCFE、FCFF、NetOperCycle、OperCashInToDueDebt_Q、type）；总 mapped **896**、unmapped **471**；当前 8787 PID **17836**，live catalog 106、`financeRatios` 24 字段。
- **第 7 轮扩展（2026-12-24）**：`financeRatios` 新增 `debt_ratio_cut_ad_recp`（=(total_debt-contract_debt)/(assets_total-contract_debt)×100；同花顺摘要无单独预收款项列，仅扣合同负债）；实测 sh600519 2026-09-30=11.320835%（四舍五入 11.3208，与 ashareapi 参考 11.3208 一致），2026-06-30=14.312096%。`finance`/`finance-batch` 各新增 `DebtARatioCutADRecp` 映射 → **160/167**（余 7：DividendTTM、EnterpriseType、FCFE、FCFF、NetOperCycle、OperCashInToDueDebt_Q、type）；总 mapped **902**、unmapped **465**；8787 重启后 PID **20796**，live catalog 107、`financeRatios` 25 字段。
- **第 8 轮扩展（2026-12-24）**：`financeRatios` 新增 `oper_cash_in_to_due_debt_q` = 单季经营现金流净额 / (短期借款 + 一年内到期的非流动负债 + 应付票据) × 100；实测 sh600519 2026-09-30 = **20,307.8225%**（13,368,229,713.23 / 65,827,981.78 × 100，与 ashareapi 参考 20,307.8225 精确一致），2026-06-30 = 77,003.9174%。`finance`/`finance-batch` 各新增 `OperCashInToDueDebt_Q` 映射 → **161/167**（余 6：DividendTTM、EnterpriseType、FCFE、FCFF、NetOperCycle、type）；总 mapped **904**、unmapped **463**；8787 重启后 PID **24024**，live catalog 107、`financeRatios` 26 字段。
- **第 9 轮扩展（2026-12-24）**：`financeRatios` 新增 `net_oper_cycle` ≈ `business_cycle`（同花顺 keyIndicator：存货+应收周转天数）− 应付账款周转天数；应付天数=季度天数×(期末 accounts_payable + 上年末 accounts_payable)/(2×operating_costs 累计)；实测 sh600519 2026-09-30 = **1145.9037 天** vs ashareapi 参考 **1145.8492 天**（差 0.0545 天，约 0.005%，来自应付天数口径/舍入）；2026-06-30=1094.4018 天。近似映射，非 ashareapi 官方公式。`finance`/`finance-batch` 各新增 `NetOperCycle` → **162/167**（余 5：DividendTTM、EnterpriseType、FCFE、FCFF、type）；总 mapped **906**、unmapped **461**；8787 重启后 PID **21416**，live catalog 107、`financeRatios` 27 字段。
- **第 10 轮扩展（2026-12-24）**：`financeSheet` 新增行级 `statement` 字段（profit/balance/cashflow）并计入 FINANCE_SHEET_FIELDS（10→11 字段）；`finance`/`finance-batch` 映射 ashareapi `type`→financeSheet.statement（income↔profit 语义，balance/cashflow 同名；实测 live financeSheet profit 行 statement=profit）；两表各 **163/167**（余 4：DividendTTM、EnterpriseType、FCFE、FCFF）；总 mapped **908**、unmapped **459**；8787 重启后 PID **17044**，live catalog 107、financeSheet 11 字段。
- **第 11 轮扩展（2026-12-24）**：`dividend` 扩展至 **23 字段**，新增 `dividend_ttm`（按当前日期回看 365 天，对 ex_dividend_date 落在区间内的 total_cash_dividend 求和；派生）；实测 sh600519（2026-12-24）包含 2026-09-30（除息日 2026-12-18）32,002,088,985.60 + 2025-12-31（除息日 2026-06-26）35,032,574,305.19 = **67,034,663,290.79**，与 ashareapi finance 参考 DividendTTM=67,034,663,290.79 精确一致；`finance`/`finance-batch` 各新增 `DividendTTM` → **164/167**（余 3：EnterpriseType、FCFE、FCFF）；总 mapped **910**、unmapped **457**；8787 重启后 PID **4300**，live catalog 107、`dividend` 23 字段。
- **第 3 轮扩展（2026-12-24）**：`financeRatios` 增加 4 字段——`ebit`（利润总额+财务利息费用-财务利息收入；实测 88,647,472,603.24 与 raw 88,647,472,603.24 精确一致）、`roe_yoy_q`（单季 ROE 同比变动%=(本期 roe_q-上年同期 roe_q)/上年同期 roe_q×100；实测 -1.6284 vs raw -1.6283，舍入差 0.0001）、`nppcc_grow_rate_3y`（归母净利润 3 年复合增速；6.83 exact）、`or_com_grow_rate_3y`（营业收入 3 年复合增速；8.2436 exact）。`finance`/`finance-batch` 各新增 4 条映射 → **158/167**（各余 9：DebtARatioCutADRecp、DividendTTM、EnterpriseType、FCFE、FCFF、InterestBearDebt、NetOperCycle、OperCashInToDueDebt_Q、type）；总 mapped **891**/unmapped **476**。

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

### 3.2h calendar 日期字段与 dividend / restrictedRelease 映射（第 4 轮）
- `dividend` 能力新增字段：`payment_date`（派息日/现金红利发放日）、`shares_arrival_date`（股份到账日/送转股份到账）；主源 `stock_fhps_detail_em` 无这两列（输出 null），`akshare_dividend_cninfo` 备援映射原列「派息日」「股份到账日」；DIVIDEND_FIELDS 20→22；synthetic 样例、测试同步。
- 实测（2026-12-24 09:15 本地）：`akshare_dividend_cninfo` sh601800 2026-09-30 报告期：record_date=2026-12-24、ex_dividend_date=2026-12-25、**payment_date=2026-12-25**，与 ashareapi calendar dividend 行 paymentDate=2026-12-25 00:00:00 的日期部分一致；shares_arrival_date=null（现金分红无送转）。sz000610 10转14.6股（2026-12-31 报告期）实测 shares_arrival_date 仍为 null → calendar.dividendDistributionDate 非空值未验证，仅语义近似映射。
- 实测：`restrictedRelease` sz000683 2026-12-24：release_shares=333,475,587 股，对应 ashareapi calendar lockup_release row amount=33347.56（万股；×10000=333,475,600，差 13 股为源四舍五入）；`amount→restrictedRelease.release_shares` 映射成立，仅覆盖 lockup_release 表，rights_issue.amount 不适用。
- 覆盖：`calendar` 12→**15/21**，余 6：date、epsYoy、type、meetingDate、meetingName、percent；mapped 总数 **891→894**、unmapped **476→473**。
- 检查：全量 `npm test` **446/446**；api/data docs check、archive check exit 0；8787 重启后 PID **12232**，live catalog 106 能力且 dividend 22 字段（含 payment_date / shares_arrival_date）。

### 3.2i sectorFundFlow（第 107 个能力，同花顺行业资金流排行）
- 来源：AKShare `stock_fund_flow_industry_ths(symbol=即时/3日排行/5日排行/10日排行/20日排行)`（同花顺 data.10jqka.com.cn，非东财 push2）；bridge action `sector_fund_flow`（白名单）；provider 将源「流入资金/流出资金/净额」亿元 ×1e8 转元。
- 11 字段：`period/name/industry_index/change_pct/inflow/outflow/net_inflow/company_count/leader/leader_pct/leader_price`；默认 `{period:"即时", limit:90}`；即时含领涨股/当前价，周期排行不含（null）。
- 实测（2026-12-24 09:35 本地）：即时 limit3 → 1.2s、3 行：通信设备 inflow=297,000,000 元、outflow=174,000,000、net_inflow=123,000,000、change_pct=0.83%、company_count=93、leader=*ST春兴；5日排行 → 医疗服务 inflow=4,161,000,000、outflow=4,033,000,000、net_inflow=128,000,000、change_pct=2.41%；20日排行 → 软件开发 net_inflow=-1,231,000,000、change_pct=15.47%。三周期各约 1.2s。
- 覆盖：`sector` 新增 `mainInflow→inflow`（即时）、`mainOutflow→outflow`（即时）、`mainNetInflow5d→net_inflow`（5日排行）、`mainNetInflow20d→net_inflow`（20日排行）；**7→11/12**，余 `turnoverRate`（同花顺行业资金流表无换手率字段，行业 summary 也无该列）。注意行业归类为同花顺行业、资金口径为同花顺流入/流出/净额，ashareapi 的行业名称/主力口径与窗口可能不同，未逐项对照，需按名称关联并复核。
- 检查：全量 `npm test` **448/448**（新增 `test/sector_fund_flow.test.js` 2 项；能力数 107 断言同步）；api/data docs check、archive check exit 0；8787 重启后 PID **22076**，live catalog 107 且 `sectorFundFlow` 11 字段；sources 41/启用 33。

### 3.2j etfSize（第 108 个能力，ETF 规模估算）
- 来源：AKShare `fund_etf_scale_sse`（经既有 `etf_shares` action，上交所 ETF 份额）与 `fund_etf_spot_ths`（同花顺 ETF 单位净值）；`etf_size = fund_shares × nav`。
- 7 字段：`code/name/trade_date/fund_shares/nav_basis/nav/etf_size`；默认 `{date:"20261222", limit:50}`；仅上交所 `sh` 开头 ETF；`nav_basis=latest`（份额日=同花顺最新交易日，用 latest_unit_nav）或 `prev`（份额日早于最新交易日，用 prev_unit_nav，日期近似匹配）。
- 实测（2026-12-24 10:00 本地）：`etfSize?date=20261222&limit=3` → 6.45s、3 行；sh510300：份额 67,333,987,700 × prev nav 4.0348 = **271,679,173,571.96** 元；与 ashareapi etf 概览参考 `etfSize=271679173571.96`、`size=271679173571.96` 精确一致；另 sh588000=146,821,899,878.28、sh510310=131,986,261,601.60。
- 覆盖：`etf` 新增 `etfSize→etfSize.etf_size`、`size→etfSize.etf_size`（同值同源）；**43→45/119**，unmapped 76→74；总 mapped **912**/unmapped **455**。限制：仅上交所 ETF；深交所/场外无份额；净值依据 prev/latest 与份额日期近似匹配，可能与交易所披露口径/日期有差异。
- 检查：`npm test` **450/450**（新增 `test/etf_size.test.js` 2 项；能力数 108 断言同步）；api/data docs check、archive check exit 0；8787 重启后 PID **24036**，live catalog 108 且 etfSize 7 字段；sources 41/启用 33。

### 3.2k etfProfile（第 109 个能力，同花顺基金档案）
- 来源：AKShare `fund_info_ths(symbol=6位基金代码)`（同花顺 fund.10jqka.com.cn 基金基本信息页，非东财 push2）；bridge action `fund_info_ths`（白名单）；Provider `_fetchEtfProfile` 将网页键值对（字段/值）解析为 16 字段。
- 16 字段：`code/name/full_name/fund_type/invest_type/manager/management_company/trustee_institution/establish_date/establish_size/management_fee/custody_fee/max_subscription_fee/max_purchase_fee/max_redemption_fee/benchmark`；默认 `{code:"sh510300"}`；费率去 `%` 转数值，成立日期取 YYYY-MM-DD。
- 实测（2026-12-24 10:25 本地）：`etfProfile?code=sh510300` → **1.4s、1 行、16 字段**；name=300ETF、full_name=华泰柏瑞沪深300ETF、fund_type=ETF、invest_type=指数型、manager=柳军、management_company=华泰柏瑞基金管理有限公司、trustee_institution=中国工商银行股份有限公司、establish_date=2012-05-04、establish_size=329.69亿份、management_fee=0.15、custody_fee=0.05、max_subscription_fee=1.00、max_purchase_fee=0.50、max_redemption_fee=0.50、benchmark=沪深300指数。
- 覆盖：`etf` 新增 `establishDate→etfProfile.establish_date`、`manageInstitution→management_company`、`trusteeInstitution→trustee_institution`、`managementFee→management_fee`、`custodyFee→custody_fee`、`subscriptionFee→max_subscription_fee`（最高认购费；若 ashareapi subscriptionFee 指申购费应改 `max_purchase_fee`，待口径核对）；**45→51/119**，unmapped 74→68；总 mapped **918**/unmapped **449**。
- 检查：`npm test` **452/452**（新增 `test/etf_profile.test.js` 2 项；能力数 109 断言同步）；api/data docs check、archive check exit 0；8787 重启后 PID **24356**，live catalog 109 且 etfProfile 16 字段；sources 41/启用 33。

- **第 14 轮扩展（2026-12-24）**：`etfSize` 新增 `price`（新浪 etfSpot.price，为 0 回退 prev_close）与 `discount_rate`=(price−同花顺 latest_unit_nav)/latest_unit_nav×100（近似）；映射 `etfDisc`、`disc` → etfSize.discount_rate；实测 sh510300 2026-12-24 盘中 price=3.997、latest_unit_nav=4.0072 → discount_rate=-0.2545%；ashareapi 早间样本 etfDisc=-0.09（快照时点/净值日期不同，仅语义近似，未精确对齐）。`etf` **51→53/119**（余 66）；总 mapped **920**、unmapped **447**；8787 重启后 PID **26408**，live catalog 109、etfSize 9 字段。

- **第 15 轮扩展（2026-12-24）**：`etfSize` 新增 `shares_chg`（当前 fund_shares − 上一交易日 fund_shares；向前最多尝试15个自然日找有数据交易日）、`shares_chg_ratio`（=shares_chg/当前 fund_shares×100）；映射 `sharesChg`、`sharesChgRatio` → etfSize 字段；实测 sh510300 2026-12-22 份额 67,333,987,700 − 2026-12-21 份额 64,286,587,700 = **3,047,400,000**，与 ashareapi etf 详情 sharesChg=3047400000 精确一致；ratio=**4.5258%** vs 参考 4.53%（舍入）；另 sh588000 shares_chg=768,000,000 / 0.709%、sh510310=-38,700,000 / -0.115%。`etf` **53→55/119**（余 64）；总 mapped **922**、unmapped **445**；8787 重启后 PID **3516**，live catalog 109、etfSize 11 字段。

- **第 16 轮扩展（2026-12-24）**：`etfSize` 新增 `turnover_rate`=etfSpot.amount/etf_size×100（盘中成交额快照/规模估算）；映射 `turnoverRate`、`etfTurnoverR` → etfSize.turnover_rate；实测 sh510300 2026-12-24 盘中 amount=707,923,522、etf_size=271,679,173,571.96 → **0.2606%**（后续时刻 0.2639%/0.2645%）；ashareapi 早间详情样本 turnoverRate=0.25、turnoverValue=661,779,772（时点不同，公式一致：661.78M/271.679B×100=0.2436≈0.25）；`etf` **55→57/119**（余 62）；总 mapped **924**、unmapped **443**；8787 重启后 PID **5288**，live catalog 109、etfSize 12 字段。

### 3.2l etfHoldingsSummary（第 110 个能力，腾讯 ETF 持仓集中度）
- 来源：AKShare `fund_etf_holdings_tx(symbol=6位基金代码)`（腾讯 ETF 持仓明细，300 行/10 列：证券代码、证券简称、市场代码、证券数量、币种、最新价、人民币汇率、市值、估值方式、市值占比）；bridge action `etf_holdings_tx`。
- 5 字段：`code/holdings_count/top10_ratio/top20_ratio/total_weight`；按 市值占比 倒序取前10/前20求和；默认 `{code:"sh510300"}`；单只基金返回一行。
- 实测（2026-12-24 10:55 本地）：`etfHoldingsSummary?code=sh510300` → **6.4s、5 字段**：holdings_count=300、top10_ratio=21.7238、top20_ratio=**32.5901**、total_weight=100；ashareapi etf 详情参考 `prlistTop20Ratio=32.15`（差 0.44pp，持仓披露时点/口径近似，非精确）。
- 覆盖：`etf` 新增 `prlistTop20Ratio→etfHoldingsSummary.top20_ratio`；**57→58/119**，unmapped 62→61；总 mapped **925**/unmapped **442**。
- 检查：`npm test` **454/454**（新增 `test/etf_holdings_summary.test.js` 2 项；能力数 110 断言同步）；api/data docs check、archive check exit 0；8787 重启后 PID **2640**，live catalog 110 且 etfHoldingsSummary 5 字段；sources 41/启用 33。

- **第 18 轮扩展（2026-12-24）**：`etfSize` 新增 `etf_size_yi`=etf_size/1e8（亿元），映射 `totalMV`→etfSize.etf_size_yi；实测 sh510300 etf_size=271,679,173,571.96 元 → **2716.79 亿元**；ashareapi 详情参考 totalMV=2681.43（快照时点/净值日期不同，差约1.3%，仅语义近似）；`etf` **58→59/119**（余 60）；总 mapped **926**、unmapped **441**；8787 重启后 PID **6292**，live catalog 110、etfSize 13 字段。

## 4. 其他映射摘要

- **fund-short**：EndDate→quote.date、ClosePrice→quote.close（2/8；quote 实测支持 hk00700）；余 6：code、name、SecuCode、ShortAmount、ShortRatio、ShortShares。gap_unlicensed→partial。
- **rating**：11/11（`institutionRatingSummary` 10 字段 + `quote.close` 映射 currentPrice）；status covered（仅 A 股语义，港股/美股评级仍无对应源；见 §3.2f）。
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
- 2026-12-24 第 1 轮（新目标）：`institutionRatingSummary` + `rating` 覆盖详见 `reports/ashareapi-rating-summary-20261224.md`。
- 2026-12-24 第 2 轮：`financeRatios` + finance/finance-batch 覆盖详见 `reports/ashareapi-finance-ratios-20261224.md`。
- 2026-12-24 第 6 轮：`sectorFundFlow` + sector 覆盖详见 `reports/ashareapi-sector-fund-flow-20261224.md`。
- 2026-12-24 第 12 轮：`etfSize` + etf 规模字段覆盖详见 `reports/ashareapi-etf-size-20261224.md`。
- 2026-12-24 第 13 轮：`etfProfile` + etf 档案字段覆盖详见 `reports/ashareapi-etf-profile-20261224.md`。
- 2026-12-24 第 17 轮：`etfHoldingsSummary` + etf 持仓集中度覆盖详见 `reports/ashareapi-etf-holdings-20261224.md`。
- 各轮实现/审计报告保留在 `reports/round*.md`（round108–135：industryPe、financeSheet 三表、finance 映射、easyquotation 快照字段、chip 派生、fund-short/quote、THS/ETF PCF 候选、source-coverage 同步、事故记录等）。
- 旧版逐年 Markdown 数字因事故已弃用；不再引用旧版中被误改的数字。事故报告：`reports/round125-doc-corruption-incident-20261219.md`。

仅为学术研究数据整理，不构成投资建议。ashareapi 仅作字段核对基准；本项目归档只接受 synthetic 或 open-licensed 数据。
