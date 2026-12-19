# Statistics Canada（`statcan`）数据源说明（2026-12-17 新增启用）

## 1. 许可与合规

- 许可：**Statistics Canada Open Licence**（<https://www.statcan.gc.ca/en/reference/licence>）；使用条款页 <https://www.statcan.gc.ca/en/terms-conditions> 写明该许可管辖 Statistics Canada 发布的大多数数据产品，允许使用而「without restrictions on sharing and redistribution, for commercial and non-commercial purposes」；部分第三方材料/官方标志另有版权限制（不使用）。
- 许可原文摘录与项目使用范围：`licenses/statcan/LICENSE.md`（授权类型 `open-licensed`，`authorization_ref: licenses/statcan/LICENSE.md`）。
- 许可条件（关键）：准确复制；不得暗示 Statistics Canada 认可；不得歪曲信息或来源；须包含署名 `Source: Statistics Canada, name of product, reference date. Reproduced and distributed on an "as is" basis with the permission of Statistics Canada.`（Value-added Product 用 `Adapted from Statistics Canada, ... This does not constitute an endorsement by Statistics Canada of this product.`）；不得使用 Statistics Canada 名称/徽标/官方符号作宣传。
- 项目使用范围：本人非商业学术研究、本地缓存/归档、不公开不再分发；每条记录带 `attribution: "Statistics Canada"`，Provider `disclaimer` 含上述 Source 署名、`Reproduced and distributed on an "as is" basis with the permission of Statistics Canada.` 与「不构成投资建议」。**不公开/不再分发数据**；许可允许再分发并不改变本项目的保守边界。

## 2. 接口与序列

- 接口：Statistics Canada Web Data Service（WDS）REST：`POST https://www150.statcan.gc.ca/t1/wds/rest/getDataFromVectorsAndLatestNPeriods`，请求体 `[{"vectorId":41690973,"latestN":<limit>},{"vectorId":2062815,"latestN":<limit>}]`，响应为每个 vector 的 `{status, object:{vectorId, vectorDataPoint:[{refPer, value, frequencyCode, ...}]}}`。无 API Key、无需登录。
- 仅 2 个月度序列（`frequencyCode=6`）：

| vectorId | 指标（indicator） | 内容 | 单位 | 表 |
|---|---|---|---|---|
| 41690973 | `statcan:ca_cpi_all_items` | Consumer Price Index (CPI), all-items, Canada, monthly, 2002=100, not seasonally adjusted（加拿大全部项目 CPI，未季调） | 指数（2002=100） | Statistics Canada Table 18-10-0004-01 |
| 2062815 | `statcan:ca_unemployment_rate` | Unemployment rate, 15 years and over, both sexes, Canada, monthly, seasonally adjusted（失业率，15 岁及以上，季调） | % | Statistics Canada Table 14-10-0287-01 |

- 能力：`macro`（`src/catalog.js` 契约字段 `indicator`/`period`/`value`/`unit`；行内另带 `indicator_name`、`attribution` 两个声明式扩展字段，config `planned_extra_fields.macro` 已列）。主键 `indicator|period`（`period` 为 `YYYY-MM`，来自 `refPer` 截取并校验；`frequencyCode` 非 6 的行跳过、`value` 为空/非数值的行跳过，不补造）。
- 访问约束：单次 POST（2 个 vector），超时 20 秒；失败即报错（`STATCAN_TIMEOUT`/`STATCAN_NETWORK_ERROR`/`STATCAN_HTTP_ERROR`/`STATCAN_INVALID_RESPONSE`/`STATCAN_VECTOR_ERROR`），**不重试**、不换 IP、不绕过任何访问控制；无缓存写入（缓存由 ProviderService 统一管理）。`limit` 1–24，默认 12；每个 indicator 内按期间倒序输出、去重并截断到 `limit`。
- 代码：`src/statcan_provider.js`（`StatcanProvider extends DataProvider`，name `statcan`，`authorization: open-licensed`，`authorizationRef: licenses/statcan/LICENSE.md`）；`config/data_sources.json` 登记（enabled=true、capabilities=["macro"]、blockers=[]）；`test/statcan.test.js` 离线测试（注入 fetch）；`package.json` 的 `npm test` 已加入该测试文件。**未加入 `config/source_policy.json`**（`nbs` 之外独立宏观补充源；与现有 8 源无等价指标组，`order.macro` 仍不配置，`resilience.summary` 不变 15/9/5/1/1/8）。

## 3. 实测验证（2026-12-17，只读抓取 + 受控聚合）

- 小流量 `fetch macro --sources statcan --params '{"limit":3}' --json` → **exit 0**（约 2 秒）：
  - `statcan:ca_cpi_all_items`：2026-11=169.3、2026-10=170.4、2026-09=170.0（单位 指数（2002=100））
  - `statcan:ca_unemployment_rate`：2026-11=6.4、2026-10=6.7、2026-09=6.5（单位 %）
  - rows 6，每条 `attribution="Statistics Canada"`，`disclaimer` 含 `Statistics Canada Open Licence` 与 `Source: Statistics Canada`。
- 受控聚合：`node tools/academic_data_ops.js aggregate macro --source statcan --json` → **exit 0**（约 1 秒）、`record_count=24`、`archive={file:"macro/2026-12-17.jsonl", written:24, total_records:4678, batch_id:"batch-20261217T150220568Z-15fc5eb9"}`。抽检记录：`key="statcan:ca_cpi_all_items|2026-11"`、`source="statcan"`、`authorization="open-licensed"`、`authorization_ref="licenses/statcan/LICENSE.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={}`、`value={indicator,period,value,unit,indicator_name,attribution}`。
- `check --json`（聚合后）→ **exit 0**、ok=true：**8861 条 / 93 文件** / schema v2 8808 / legacy 53 / duplicate_snapshots 2655 / errors 0 / provider 契约 83/83；authorization 分布：open-licensed 8693 / synthetic 168；来源计数 statcan=24、akshare=4930。
- `npm test` → **258/258 通过**（新增 `test/statcan.test.js` 3 项：元数据与映射/署名；limit 裁剪/去重/跳过非月频与非法行；错误码映射；并把该文件加入 `npm test` 脚本）。计数断言更新：sources total 32→33、enabled 24→25、requested_external 31→32；http_api/mcp/admin 的 enabled 24→25（admin requested_external 31→32）；`docs/data-dictionary.*`、`docs/api/*` 已重新生成。

## 4. 限制

- 仅 2 个加拿大宏观月度序列，不覆盖 GDP/CPI 同比（未在提供商侧做派生计算，避免自造口径；需要时另行设计并在 docs 说明）。
- WDS 接口为公开 REST，字段以官方返回为准；`frequencyCode` 非月频、期间格式异常、数值缺失的行一律跳过，若某 vector 返回 `status != "SUCCESS"` 或缺失则整体报错（不静默降级）。
- 许可的署名/不得暗示认可条件已写入 `licenses/statcan/LICENSE.md`、Provider disclaimer 与每条记录 `attribution`；不公开不再分发数据。
- 未加入 `config/source_policy.json`：不参与 macro 等价交叉校验（无等价组），也不参与自动切换；作为独立官方宏观补充源。

仅为学术研究数据整理，不构成投资建议。
