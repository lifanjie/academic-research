# Bank of England Bank Rate / SONIA 接入说明

## 1. 许可与范围

- 官方法律/复用说明：https://www.bankofengland.co.uk/legal
- 数据服务：Bank of England Interactive Statistical Database（IADB）— https://www.bankofengland.co.uk/boeapps/database/
- 本次使用：Bank Rate，序列代码 `IUDBEDR`（日度，百分比）；SONIA，序列代码 `IUDSOIA`（日度，百分比）。
- 条款要点（2026-12-16 核对）：
  - Bank of England Database 数据适用 **UK Open Government Licence v3.0**；
  - 部分汇率数据和序列由第三方许可复制，**不适用 OGL**，需向 Bank 申请许可；本项目未使用这些序列；
  - SONIA 数据使用 OGL v3，并按官方要求署名；
  - 数据按 as-is 提供，Bank 可因过度使用限制访问。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Bank of England`。
- 许可记录：[licenses/boe/LICENSE.md](../licenses/boe/LICENSE.md)

## 2. 实现

- Provider：[src/boe_provider.js](../src/boe_provider.js)
- 名称：`boe`；授权：`open-licensed`；`authorizationRef=licenses/boe/LICENSE.md`；能力：`macro`。
- 请求格式：
  `https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=DD/Mon/YYYY&Dateto=DD/Mon/YYYY&SeriesCodes=IUDBEDR,IUDSOIA&UsingCodes=Y&CSVF=TN`
- 输出指标序列：`boe:bank_rate`（Bank Rate）与 `boe:sonia`（SONIA），单位 `%`，周期 `YYYY-MM-DD`，附 `indicator_name`、`attribution="Bank of England"`。
- 默认最近 24 个月、每序列最近 12 条有效观测；`limit` 1–120；跳过空值。
- 响应必须包含 `DATE,IUDBEDR` 表头，否则报 `BOE_INVALID_RESPONSE`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `boe` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/boe_provider.test.js](../test/boe_provider.test.js)（CSV 映射、日期格式、空值跳过、limit、署名、HTTP/响应错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：成功返回 4 行；2026-12-14 Bank Rate 4.0%；2026-12-11 SONIA 3.9863%；字段、日期与署名已核对。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source boe`）新增 24 条（Bank Rate 12 + SONIA 12）；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），Bank of England 累计 24 条。

## 4. 限制

- 仅实现 Bank Rate `IUDBEDR` 与 SONIA `IUDSOIA` 日度序列；Bank of England 其他数据序列尚未实现。
- 不使用被 OGL 排除的汇率/第三方序列。
- 数据由 Bank 按 as-is 提供；不保证持续可用。
- 不构成投资建议；Bank of England 数据不代表 Bank 对本项目的认可。
