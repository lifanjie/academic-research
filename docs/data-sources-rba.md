# Reserve Bank of Australia Cash Rate 接入说明

## 1. 许可与范围

- RBA Copyright and Disclaimer Notice：https://www.rba.gov.au/copyright/
- 统计数据表：https://www.rba.gov.au/statistics/tables/
- 本次使用：F1.1 Interest Rates and Yields – Money Market 的 `Cash Rate Target`（月均）列，Series ID `FIRMMCRT`。
- 条款要点（2026-12-16 核对）：
  - RBA 材料除 Excluded Material 外适用 **CC BY 4.0**；第三方材料（含 ABS 等）不在该许可下；
  - **Cash Rate / Cash Rate Materials** 另有特殊条款（Notice 第 4 节）：允许个人或商业使用/复制/发布/引用，但须按第 3 节署名，且不得明示或暗示 RBA 认可相关使用/产品/服务；不得用于非法目的或不当商业利用；
  - 数据按 as-is 提供。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅使用 RBA 自编 `Cash Rate Target` 月均序列；用于本人非商业学术研究、本地缓存/归档，不公开、不再分发；不宣称 RBA 认可。
- 署名：`Reserve Bank of Australia`。
- 许可记录：[licenses/rba/LICENSE.md](../licenses/rba/LICENSE.md)

## 2. 实现

- Provider：[src/rba_provider.js](../src/rba_provider.js)
- 名称：`rba`；授权：`open-licensed`；`authorizationRef=licenses/rba/LICENSE.md`；能力：`macro`。
- 请求：`https://www.rba.gov.au/statistics/tables/csv/f1.1-data.csv`
- 解析：定位 `Title,` 表头行，取 `Cash Rate Target` 列；仅使用 RBA 来源的该列，不使用 ASX/FENICS 等其他来源列。
- 输出：`rba:cash_rate_target`，周期 `YYYY-MM-DD`，单位 `%`，附 `indicator_name="Cash Rate Target (monthly average)"`、`attribution="Reserve Bank of Australia"`。
- 默认最近 12 条有效记录；`limit` 1–60。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `rba` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/rba_provider.test.js](../test/rba_provider.test.js)（CSV 表头定位、日期转换、空值跳过、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=3`）：成功返回 2026-11-30（4.83%）、2026-10-31（4.60%）、2026-09-30（4.36%）的 Cash Rate Target。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source rba`）新增 12 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），RBA 累计 12 条。

## 4. 限制

- 仅实现 Cash Rate Target 月均序列；RBA 其他统计表与序列尚未实现。
- 不使用 RBA 表中 ASX/FENICS 等其他来源列；不宣称 RBA 认可。
- 数据按 as-is 提供；不构成投资建议。
