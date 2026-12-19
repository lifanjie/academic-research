# Federal Reserve Board H.15 接入说明

## 1. 许可与范围

- 官方免责声明：https://www.federalreserve.gov/disclaimer.htm
- H.15 发布页：https://www.federalreserve.gov/releases/h15/
- Data Download Program：https://www.federalreserve.gov/datadownload/
- 本次使用：H.15 Selected Interest Rates 月度平均值，Series ID `RIFSPFF_N.M`（Federal funds effective rate）。
- 条款要点（2026-12-16 核对）：
  - 除非另有说明，Board 网站信息属于 **public domain**，可复制、分发而无需许可；请注明来源；
  - 非 Board 的图片/图形/材料可能受版权或商标保护；本项目不使用；
  - 数据按 as-is 提供；Board 不保证准确性/完整性；不得暗示 Board 认可。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Board of Governors of the Federal Reserve System`。
- 许可记录：[licenses/fed/LICENSE.md](../licenses/fed/LICENSE.md)

## 2. 实现

- Provider：[src/fed_provider.js](../src/fed_provider.js)
- 名称：`fed`；授权：`open-licensed`；`authorizationRef=licenses/fed/LICENSE.md`；能力：`macro`。
- 请求：
  `https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=d7e27b7b09a3a7feae95b9c61781fcd8&lastobs=60&filetype=csv&label=include&layout=seriescolumn&type=package`
- 解析：定位 `Time Period` 表头行，取 `RIFSPFF_N.M` 列；仅取该序列，忽略 package 中的其他序列。
- 输出：`fed:federal_funds_effective_rate`，周期 `YYYY-MM`，单位 `%`，附 `indicator_name="Federal funds effective rate (monthly average)"`、`attribution`。
- 默认最近 12 条；`limit` 1–60。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `fed` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/fed_provider.test.js](../test/fed_provider.test.js)（CSV 表头定位、序列选择、空值跳过、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：返回 2026-11（3.88%）、2026-10（3.88%）的联邦基金有效利率。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source fed`）新增 12 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），Fed 累计 12 条。

## 4. 限制

- 仅实现 H.15 月度平均值 `RIFSPFF_N.M`；H.15 其他序列和其他 frequency 尚未实现。
- 数据按 as-is 提供；不构成投资建议。
