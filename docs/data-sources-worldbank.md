# 世界银行开放数据（World Bank WDI）接入说明

## 1. 许可与范围

- 官方许可页：[Data Access And Licensing](https://datacatalog.worldbank.org/public-licenses)
- World Bank 自行制作并以开放数据发布的数据集默认采用 **CC BY 4.0**：允许复制、修改、分发（包括商业用途），须适当署名并说明是否修改。
- 部分数据集采用其他许可（ODbL、Microdata Research License、第三方/自定义许可）；本轮**仅使用 World Bank 自产、通过 World Development Indicators API 读取的指标**，不扩展到微数据或其他许可数据集。
- 署名：`World Bank, World Development Indicators (CC BY 4.0)`。
- 项目使用范围：用户 2026-12-16 要求持续收集公开免费数据源并用于学术研究数据聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 许可记录：[licenses/worldbank/LICENSE.md](../licenses/worldbank/LICENSE.md)

## 2. 实现

- Provider：[src/worldbank_provider.js](../src/worldbank_provider.js)
- 名称：`worldbank`
- 授权：`open-licensed`，`authorizationRef=licenses/worldbank/LICENSE.md`
- 能力：`macro`
- 接口：World Bank Data API v2（HTTP GET）：
  `https://api.worldbank.org/v2/country/{country}/indicator/{indicator}?format=json&per_page=...`
- 不需要 API Key、Cookie 或登录；使用 Node `fetch` + 超时控制。
- 当前指标（可通过 `country`、`limit` 参数配置；`country` 可为单个代码或数组；默认五国 `CHN, USA, JPN, DEU, IND`、`limit=5`）：
  | indicator 标识 | World Bank 指标 | 单位 |
  |---|---|---|
  | `wb:CHN:gdp_growth` | GDP growth (annual %) | % |
  | `wb:CHN:gdp_current_usd` | GDP (current US$) | 美元 |
  | `wb:CHN:gdp_per_capita_current_usd` | GDP per capita (current US$) | 美元/人 |
  | `wb:CHN:gdp_per_capita_ppp_usd` | GDP per capita, PPP (current international $) | 国际元/人 |
  | `wb:CHN:cpi_inflation` | Inflation, consumer prices (annual %) | % |
  | `wb:CHN:population` | Population, total | 人 |
  | `wb:CHN:population_growth` | Population growth (annual %) | % |
  | `wb:CHN:life_expectancy` | Life expectancy at birth, total (years) | 年 |
  | `wb:CHN:fertility_rate` | Fertility rate, total (births per woman) | 每名妇女生育数 |
  | `wb:CHN:urban_population_pct` | Urban population (% of total population) | % |
  | `wb:CHN:exports_pct_gdp` | Exports of goods and services (% of GDP) | % |
  | `wb:CHN:gdp_per_capita_growth` | GDP per capita growth (annual %) | % |
  | `wb:CHN:industry_value_added_pct_gdp` | Industry (including construction), value added (% of GDP) | % |
  | `wb:CHN:services_value_added_pct_gdp` | Services, value added (% of GDP) | % |
  | `wb:CHN:unemployment_rate` | Unemployment, total (% of total labor force) (modeled ILO estimate) | % |
- 输出字段：项目标准 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；默认每指标取最近 5 年。
- `meta` 含 `data_status="open-licensed"`、`disclaimer`、`attribution`、`license_url`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `worldbank` 已 `enabled=true`、`authorization=open-licensed`；不改变其他源状态。

## 3. 验证

- 单元测试：[test/worldbank.test.js](../test/worldbank.test.js)
  - 指标到 `macro` 行映射、字段/单位/署名、`limit` 限制；
  - 不支持能力、非法 country、HTTP 错误拒绝。
- `npm test`：**92/92 通过**（含默认五国、显式 CHN 的 mock 测试）。
- 真实小流量验证（`country=USA`, `limit=1`）：返回 15 行，包含 GDP 增长、GDP 当前美元等 15 个指标；已核对年份、数值、单位与 CC BY 4.0 署名。
- 正式聚合（2026-12-16，`node tools/academic_data_ops.js aggregate macro`）：
  - 首次新增 75 条；随后 BIS 接入后新增 123 条；ECB 接入后新增 171 条；BIS 政策利率接入后再次聚合 macro 新增 231 条；
  - 后续 Eurostat 接入后再次聚合 macro 新增 291 条；World Bank 指标扩展后再次聚合 macro 新增 306 条；ECB 政策利率接入后再次聚合 macro 新增 342 条；Eurostat GDP 接入后使用 `--source eurostat` 新增 120 条；World Bank 指标再次扩展后使用 `--source worldbank` 新增 50 条；Eurostat HICP 接入后 `--source eurostat` 新增 180 条；BIS CPI 接入后 `--source bis` 新增 168 条；World Bank 指标再扩展后 `--source worldbank` 新增 65 条；World Bank 指标三扩展后 `--source worldbank` 新增 75 条；五国默认扩展后 `--source worldbank` 新增 375 条；正式归档当前总数 **3887** 条（9 文件；53 legacy + 3834 v2）；World Bank 累计 770 条；
  - `check` 通过；World Bank 记录带 `authorization=open-licensed`、`authorization_ref=licenses/worldbank/LICENSE.md`、`schema_version=2`。

## 4. 限制

- World Bank API 返回年度观测值；不同指标最新年份可能不同。
- 不是所有 World Bank 数据都在 CC BY 4.0 下；若扩大到其他指标/数据集，需逐个确认。
- World Bank 数据仅作为公开统计来源，不代表本项目背书；不构成投资建议。
