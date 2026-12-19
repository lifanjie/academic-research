# Swiss National Bank (SNB) 数据门户接入说明

## 1. 许可与范围

- 版权/使用条款：https://www.snb.ch/en/srv/disclaimer_copyright
- 数据门户：https://data.snb.ch/en
- API 文档：https://data.snb.ch/en/help_api
- 本次使用：
  - `snboffzisa`：Switzerland - SNB policy rate（月频，%）
  - `devkum`：USD/CHF 月均汇率（America - United States – USD 1，CHF per USD）
- 条款要点（2026-12-16 核对）：
  - SNB 数据可用于非商业目的，须注明来源；可存储、翻译、传输或以符合目的的方式使用；
  - 明显来自外部来源的数据须遵守外部版权并自行取得使用权；
  - 数据按 as-is 提供；SNB 可限制查询量，过度使用可能封锁 IP；商业用途需另行确认/许可。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发；不进行商业使用。
- 署名：`Swiss National Bank`。
- 许可记录：[licenses/snb/LICENSE.md](../licenses/snb/LICENSE.md)

## 2. 实现

- Provider：[src/snb_provider.js](../src/snb_provider.js)
- 名称：`snb`；授权：`open-licensed`；`authorizationRef=licenses/snb/LICENSE.md`；能力：`macro`。
- 请求：
  - `https://data.snb.ch/api/cube/snboffzisa/data/json/en`
  - `https://data.snb.ch/api/cube/devkum/data/json/en`
- 输出：
  - `snb:policy_rate`（SNB policy rate，%）
  - `snb:exchange_rate:usd_chf`（USD/CHF 月均，CHF/美元）
- 每条记录输出 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；周期来自 `date`（`YYYY-MM`）。
- 默认每序列最近 12 条；`limit` 1–60；序列按 metadata.key 中的 `{LZ}` / `{M0,USD1}` 定位。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `snb` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/snb_provider.test.js](../test/snb_provider.test.js)（两个 cube、序列定位、日期/数值、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：返回 4 行；2026-10 SNB policy rate 0.0%；2026-11 USD/CHF 0.83117 CHF/美元；2026-10 0.82854。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source snb`）新增 24 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），SNB 累计 24 条。

## 4. 限制

- 仅实现 policy rate 与 USD/CHF 月均两个序列；SNB 数据门户其他 cube/序列尚未实现。
- 仅限非商业用途；不公开、不再分发。
- 数据按 as-is 提供；不构成投资建议。
