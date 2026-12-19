# OECD Composite Leading Indicators 接入说明

## 1. 许可与范围

- 官方条款：https://www.oecd.org/en/about/terms-conditions.html
- 数据服务：OECD SDMX API — https://sdmx.oecd.org/public/rest/
- 本次使用：`OECD.SDD.STES, DSD_STES@DF_CLI`（Composite leading indicators，复合领先指标，月度）。
- 条款要点（2026-12-16 核对）：
  - 除具体数据集另有附加限制外，可提取、下载、复制、适配、打印、分发、分享、嵌入 OECD Data，任何用途（含商业）；须按数据引用格式署名 OECD；
  - 部分数据可能受特定条款或第三方权利限制，用户应自行核实；
  - OECD 2024-07 新闻稿称数据/出版物/分析采用 CC BY 4.0；以 Terms & Conditions 与数据集页面为准。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`OECD`。
- 许可记录：[licenses/oecd/LICENSE.md](../licenses/oecd/LICENSE.md)

## 2. 实现

- Provider：[src/oecd_provider.js](../src/oecd_provider.js)
- 名称：`oecd`；授权：`open-licensed`；`authorizationRef=licenses/oecd/LICENSE.md`；能力：`macro`。
- 请求格式：
  `https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI/.M.LI...AA...H?startPeriod=2025-01&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`
- 当前 20 个地区代码中实际返回 17 个序列（默认从 2025-01 起、每序列最近 12 期；`limit` 1–60）：
  `G20`、`USA`、`CHN`、`JPN`、`DEU`、`FRA`、`GBR`、`AUS`、`BRA`、`CAN`、`IND`、`IDN`、`ITA`、`KOR`、`MEX`、`TUR`、`ZAF`；`ARG`、`RUS`、`SAU` 当前无返回数据。
- 输出字段：`indicator/period/value/unit`，附 `indicator_name`、`attribution`；`indicator` 形如 `oecd:G20:cli`，单位 `Index`；周期 `YYYY-MM`。
- 请求带说明性 `User-Agent`；2026-12-16 探测发现 `startPeriod` 非 `2025-01` 或带 `endPeriod` 时 OECD API 常返回 HTTP 500，当前固定 `startPeriod=2025-01` 且不传 `endPeriod`；失败时 fail-closed 并报 `OECD_HTTP_ERROR`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `oecd` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/oecd_provider.test.js](../test/oecd_provider.test.js)（CSV 映射、地区过滤、日期窗口、limit、署名、HTTP 错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证：`limit=1` 成功返回 17 行（2026-11），字段、数值、单位与 OECD 署名已核对。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source oecd`）新增 204 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），OECD 累计 300 条。

## 4. 限制

- 仅实现 CLI 月度数据；OECD 其他数据集尚未实现。
- OECD API 对 `startPeriod`/`endPeriod` 参数敏感；遇到 500 时不重复轰炸，记录后等待恢复。
- 数据可能另有数据集级限制，使用前应核查具体数据集页面。
- 不构成投资建议；OECD 数据不代表 OECD 对本项目的认可。
