# Eurostat 月度失业率接入说明

## 1. 许可与范围

- 官方版权与免费复用说明：https://ec.europa.eu/eurostat/web/main/help/copyright-notice
- 复用政策依据：European Commission Decision 2011/833/EU
- 数据服务：Eurostat SDMX 2.1 API — https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/
- 本次使用：`une_rt_m`（Unemployment by sex and age - monthly data）月度季调失业率，以及 `nama_10_gdp`（GDP and main components）年度现价 GDP。
- 条款要点（2026-12-16 核对）：
  - Eurostat 鼓励免费复用数据（包括非商业与商业用途）；
  - 必须注明 **Eurostat** 为来源；
  - 如修改数据或文本，须明确说明；
  - 微数据/保密数据及部分例外另有许可（本项目未使用）。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Eurostat`。
- 许可记录：[licenses/eurostat/LICENSE.md](../licenses/eurostat/LICENSE.md)

## 2. 实现

- Provider：[src/eurostat_provider.js](../src/eurostat_provider.js)
- 名称：`eurostat`；授权：`open-licensed`；`authorizationRef=licenses/eurostat/LICENSE.md`；能力：`macro`。
- 请求格式：
  `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/une_rt_m/M.SA.TOTAL.PC_ACT.T.{geo}?format=SDMX-CSV&startPeriod=YYYY-MM&endPeriod=YYYY-MM`
  以及 GDP 年度序列：
  `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/nama_10_gdp/A.CP_MEUR.B1GQ.{geo}?format=SDMX-CSV&startPeriod=YYYY&endPeriod=YYYY`
  以及 HICP 年度变化率：
  `https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/prc_hicp_manr/M.RCH_A.CP00.{geo}?format=SDMX-CSV&startPeriod=YYYY-MM&endPeriod=YYYY-MM`
- 当前 5 个地域，每个地域有失业率、GDP 与 HICP 三条序列（默认最近 24 个月/年、每序列最近 12 期；`limit` 1–60）：
  | indicator | geo | 说明 | 单位 |
  |---|---|---|---|
  | `eurostat:EU27_2020:unemployment_rate` | EU27_2020 | 欧盟 27 国合计 | % |
  | `eurostat:DE:unemployment_rate` | DE | 德国 | % |
  | `eurostat:FR:unemployment_rate` | FR | 法国 | % |
  | `eurostat:IT:unemployment_rate` | IT | 意大利 | % |
  | `eurostat:ES:unemployment_rate` | ES | 西班牙 | % |
  | `eurostat:EU27_2020:gdp_current_meur` | EU27_2020 | 欧盟 GDP（现价） | 百万欧元 |
  | `eurostat:DE:gdp_current_meur` | DE | 德国 GDP（现价） | 百万欧元 |
  | `eurostat:FR:gdp_current_meur` | FR | 法国 GDP（现价） | 百万欧元 |
  | `eurostat:IT:gdp_current_meur` | IT | 意大利 GDP（现价） | 百万欧元 |
  | `eurostat:ES:gdp_current_meur` | ES | 西班牙 GDP（现价） | 百万欧元 |
  | `eurostat:EU27_2020:hicp_annual_rate` | EU27_2020 | HICP 年度变化率 | % |
  | `eurostat:DE:hicp_annual_rate` | DE | HICP 年度变化率 | % |
  | `eurostat:FR:hicp_annual_rate` | FR | HICP 年度变化率 | % |
  | `eurostat:IT:hicp_annual_rate` | IT | HICP 年度变化率 | % |
  | `eurostat:ES:hicp_annual_rate` | ES | HICP 年度变化率 | % |
- 请求头使用 `Accept: */*`（Eurostat SDMX 接口对 `text/csv` 返回 406）。
- 输出字段：`indicator/period/value/unit`，附 `indicator_name`、`attribution`；失业率/HICP 周期 `YYYY-MM`，GDP 周期 `YYYY`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `eurostat` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/eurostat_provider.test.js](../test/eurostat_provider.test.js)（CSV 解析、5 地域失业率/GDP/HICP 映射、日期窗口、limit、署名、HTTP 错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实小流量验证（`limit=1`）：成功返回 15 行（5 地域 × 3 指标），字段、日期、数值、单位与 Eurostat 署名已核对。
- 正式聚合（2026-12-16，`node tools/academic_data_ops.js aggregate macro`）：
  - 新增 291 条：synthetic 2 + AKShare 48 + World Bank 25 + BIS 108 + ECB 48 + Eurostat 60；
- 后续 World Bank 指标扩展后再次聚合 macro 新增 306 条；ECB 政策利率接入后再次聚合 macro 新增 342 条；Eurostat GDP 接入后使用 `--source eurostat` 新增 120 条；World Bank 指标再次扩展后 `--source worldbank` 新增 50 条；Eurostat HICP 接入后使用 `--source eurostat` 新增 180 条；BIS CPI 接入后 `--source bis` 新增 168 条；World Bank 指标再扩展后 `--source worldbank` 新增 65 条；World Bank 指标三扩展后 `--source worldbank` 新增 75 条；正式归档当前总数 **3056** 条（9 文件；53 legacy + 3003 v2）；Eurostat 累计 480 条；
  - `check` 通过；Eurostat 记录带 `authorization=open-licensed`、`authorization_ref=licenses/eurostat/LICENSE.md`、`schema_version=2`。

## 4. 限制

- 已实现 `une_rt_m` 月度失业率、`nama_10_gdp` 年度现价 GDP 与 `prc_hicp_manr` HICP 年度变化率；Eurostat 其他数据集（贸易等）尚未实现。
- 同一指标可能因季调/年龄/性别等维度不同而不同；本轮固定为 SA/TOTAL/PC_ACT/T。
- 不构成投资建议；Eurostat 数据不代表 Eurostat 对本项目的认可。
