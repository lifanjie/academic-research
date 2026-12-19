# 欧洲央行（ECB / ESCB）统计接入说明

## 1. 许可与范围

- 官方复用政策：[Policy regarding the reuse of ESCB statistics](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html)
- 数据服务：ECB Data Portal SDMX API — https://data-api.ecb.europa.eu/
- 本轮使用：ECB `EXR` 月度参考汇率（`M.{currency}.EUR.SP00.A`）与 `FM` 每日政策利率（`D.U2.EUR.4F.KR.{code}.LEV`）。
- 条款核对（2026-12-16）：
  - ESCB 统计可免费复用（commercial or non-commercial），条件是**引用来源**且**不得修改统计数据（含 metadata）**；
  - 免费复用不适用于第三方数据；
  - 不保证统计连续性；极端情况下可能限制访问。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`European Central Bank (ECB), EXR`。
- 许可记录：[licenses/ecb/LICENSE.md](../licenses/ecb/LICENSE.md)

## 2. 实现

- Provider：[src/ecb_provider.js](../src/ecb_provider.js)
- 名称：`ecb`；授权：`open-licensed`；`authorizationRef=licenses/ecb/LICENSE.md`；能力：`macro`。
- 请求格式：
  `https://data-api.ecb.europa.eu/service/data/EXR/M.{currency}.EUR.SP00.A?format=csvdata&startPeriod=YYYY-MM&endPeriod=YYYY-MM`
- 当前 4 个月度序列（默认取最近 24 个月、每序列最近 12 期；`limit` 1–60）：
  | indicator | 序列 | 单位 |
  |---|---|---|
  | `ecb:EUR:USD` | 美元/欧元 | USD/欧元 |
  | `ecb:EUR:GBP` | 英镑/欧元 | GBP/欧元 |
  | `ecb:EUR:JPY` | 日元/欧元 | JPY/欧元 |
  | `ecb:EUR:CNY` | 人民币/欧元 | CNY/欧元 |
  | `ecb:main_refinancing_rate` | 主要再融资操作利率（MRR_FR） | % |
  | `ecb:deposit_facility_rate` | 存款便利利率（DFR） | % |
  | `ecb:marginal_lending_rate` | 边际贷款便利利率（MLFR） | % |
- 输出字段：`indicator/period/value/unit`，附 `indicator_name`、`attribution`；EXR 为 `YYYY-MM`，FM 为 `YYYY-MM-DD`。
- 政策利率只保留 `COLLECTION=E`（date of changes / end of period），署名为 `European Central Bank (ECB), FM`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `ecb` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/ecb_provider.test.js](../test/ecb_provider.test.js)（CSV 映射、日期窗口、limit、署名、HTTP 错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实小流量验证（`limit=1`）：成功返回 7 行（4 个 EXR 月度序列 + 3 个 FM 政策利率序列），字段、日期、数值、单位和 ECB 署名已核对。
- 正式聚合（2026-12-16，`node tools/academic_data_ops.js aggregate macro`）：
  - ECB 接入时新增 171 条：synthetic 2 + AKShare 48 + World Bank 25 + BIS 48 + ECB 48；后续 BIS 政策利率接入后再次聚合 macro 新增 231 条；
- 后续 Eurostat 接入后再次聚合 macro 新增 291 条；World Bank 指标扩展后再次聚合 macro 新增 306 条；ECB 政策利率接入后再次聚合 macro 新增 342 条（其中 ECB 84 条）；Eurostat GDP 接入后 `--source eurostat` 新增 120 条；World Bank 指标再次扩展后 `--source worldbank` 新增 50 条；Eurostat HICP 接入后 `--source eurostat` 新增 180 条；BIS CPI 接入后 `--source bis` 新增 168 条；World Bank 指标再扩展后 `--source worldbank` 新增 65 条；World Bank 指标三扩展后 `--source worldbank` 新增 75 条；正式归档当前总数 **3056** 条（9 文件；53 legacy + 3003 v2）；ECB 累计 276 条；
  - `check` 通过；ECB 记录带 `authorization=open-licensed`、`authorization_ref=licenses/ecb/LICENSE.md`、`schema_version=2`。

## 4. 限制

- 已实现 ECB `EXR` 汇率与 `FM` 三个政策利率序列；其他 ECB 数据流（货币供应、收益率曲线等）尚未实现。
- 使用 ECB 数据须注明来源且不得修改统计值；本项目不打乱/不改写数值，仅做窗口与排序。
- 不构成投资建议；ECB 数据不代表 ECB 对本项目的认可。
