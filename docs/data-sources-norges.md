# Norges Bank 开放数据接入说明

## 1. 许可与范围

- 开放数据页：https://www.norges-bank.no/en/topics/statistics/open-data/
- 数据仓库：https://query.norges-bank.no/en/
- API 基础：https://data.norges-bank.no/api/data
- 许可：Norwegian Licence for Open Government Data (NLOD) 2.0；须注明来源。
- 本次使用：EXR 汇率序列 `B.USD.NOK.SP`（USD/NOK 即期）、`B.EUR.NOK.SP`（EUR/NOK 即期）。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Norges Bank`。
- 许可记录：[licenses/norges/LICENSE.md](../licenses/norges/LICENSE.md)

## 2. 实现

- Provider：[src/norges_provider.js](../src/norges_provider.js)
- 名称：`norges`；授权：`open-licensed`；`authorizationRef=licenses/norges/LICENSE.md`；能力：`macro`。
- 请求：
  `https://data.norges-bank.no/api/data/EXR/{series}?format=sdmx-json&startPeriod=YYYY-MM-DD&endPeriod=YYYY-MM-DD`
- 输出：
  - `norges:usd_nok`（NOK/美元）
  - `norges:eur_nok`（NOK/欧元）
- 每条记录输出 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；周期来自 SDMX TIME_PERIOD（`YYYY-MM-DD`）。
- 默认最近 24 个月、每序列最近 12 条有效观测；`limit` 1–60。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `norges` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/norges_provider.test.js](../test/norges_provider.test.js)（SDMX JSON 解析、日期窗口、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：返回 4 行；2026-12-15 USD/NOK 10.1044、EUR/NOK 10.8450；2026-12-14 USD/NOK 10.0144、EUR/NOK 10.7695。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source norges`）新增 24 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），Norges 累计 24 条。

## 4. 限制

- 仅实现 2 个 EXR 汇率序列；Norges Bank 其他数据流（利率、政府债券等）尚未实现。
- 数据按 as-is 提供；不构成投资建议。
