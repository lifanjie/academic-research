# U.S. Treasury Fiscal Data 接入说明

## 1. 许可与范围

- 官方 API 文档：https://fiscaldata.treasury.gov/api-documentation/
- 关于/许可：https://fiscaldata.treasury.gov/about-us/
- 数据端点：`https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates`
- 本次使用：Average Interest Rates on U.S. Treasury Securities（月度、按 `security_desc` 分类）。
- 许可要点（2026-12-16 核对）：
  - U.S. Department of the Treasury, Bureau of the Fiscal Service 提供开放数据；
  - 数据可复制、适配、再分发及用于非商业或商业用途；API 无需账号/token；
  - 数据按 as-is 提供；使用时应标注来源。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`U.S. Department of the Treasury, Bureau of the Fiscal Service (Fiscal Data)`。
- 许可记录：[licenses/treasury/LICENSE.md](../licenses/treasury/LICENSE.md)

## 2. 实现

- Provider：[src/treasury_provider.js](../src/treasury_provider.js)
- 名称：`treasury`；授权：`open-licensed`；`authorizationRef=licenses/treasury/LICENSE.md`；能力：`macro`。
- 请求：
  `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=500`
  与 `debt_to_penny`：
  `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=500`
  与每日收益率曲线（按当前 UTC 年份取全年）：
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{YYYY}/all?type=daily_treasury_yield_curve&field_tdr_date_value={YYYY}&page&_format=csv`
  与每日国库券利率：
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{YYYY}/all?type=daily_treasury_bill_rates&field_tdr_date_value={YYYY}&page&_format=csv`
- 证券类型（当前 5 个）：
  - `treasury:avg_interest_rate:treasury_bills`（Treasury Bills）
  - `treasury:avg_interest_rate:treasury_notes`（Treasury Notes）
  - `treasury:avg_interest_rate:treasury_bonds`（Treasury Bonds）
  - `treasury:avg_interest_rate:tips`（Treasury Inflation-Protected Securities (TIPS)）
  - `treasury:avg_interest_rate:frn`（Treasury Floating Rate Notes (FRN)）
- 债务序列（3 个）：
  - `treasury:debt_to_penny:total_public_debt`（Total public debt outstanding，美元）
  - `treasury:debt_to_penny:debt_held_public`（Debt held by the public，美元）
  - `treasury:debt_to_penny:intragovernmental_holdings`（Intragovernmental holdings，美元）
- 收益率曲线序列（3 个期限）：
  - `treasury:yield_curve:3m`（3 Mo）
  - `treasury:yield_curve:2y`（2 Yr）
  - `treasury:yield_curve:10y`（10 Yr）
- 国库券利率序列（3 个期限，Coupon Equivalent）：
  - `treasury:bill_rate:4w`（4 WEEKS COUPON EQUIVALENT）
  - `treasury:bill_rate:13w`（13 WEEKS COUPON EQUIVALENT）
  - `treasury:bill_rate:26w`（26 WEEKS COUPON EQUIVALENT）
- 每条记录输出 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；周期为 `YYYY-MM-DD`；利率与收益率单位 `%`，债务单位 `美元`。
- 默认每序列最近 12 条有效记录；`limit` 1–60；只保留目标证券类型，忽略其他类型。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `treasury` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/treasury_provider.test.js](../test/treasury_provider.test.js)（JSON 映射、证券类型过滤、日期/数值、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=1`）：成功返回 14 行（5 个利率 + 3 个债务序列 + 3 个收益率期限 + 3 个国库券期限）；2026-12-15 4W/13W/26W 国库券利率分别为 4.18%/4.39%/4.59%。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source treasury`）新增 168 条（利率 60 + 债务 36 + 收益率曲线 36 + 国库券 36）；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），Treasury 累计 456 条。

## 4. 限制

- 仅实现 `avg_interest_rates`、`debt_to_penny`、`daily_treasury_yield_curve` 与 `daily_treasury_bill_rates`；Treasury Fiscal Data 其他数据集尚未实现。
- 仅使用 5 个 marketable 证券类型；不包含 Federal Financing Bank、储蓄债券等。
- 数据按 as-is 提供，可能修订；不构成投资建议。
