# `indexConstituent` 交叉校验范围收窄为成员身份字段：`fields.indexConstituent=["index_code","code"]`（第 61 轮，新目标第 21 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 21 轮。`indexConstituent`（指数成分股，主键 `index_code|code`）已有 3 源 crosscheck：`order/crosscheck.indexConstituent=["akshare","akshare_csindex","baostock"]`（adata 未启用）。此前 `fields.indexConstituent=["index_code","code","name"]`，长期存在 4 处 `name` `string_mismatch`，是 healthcheck 唯一的 inconsistent 项。本轮实测确认差异全部来自**展示简称**（XD 除息前缀且截断、全角/半角字母、空格），成员身份 `index_code`/`code` 完全一致；因此把交叉校验字段收窄为成员身份字段 `["index_code","code"]`，`name` 仍由 Provider 原样返回/归档展示，不参与等值校验。未改容差、未改 Provider/catalog/归档。

## 1. 依据（实测 4 处 name 差异，成员身份 300/300 一致）

`crosscheck indexConstituent --json`（第 61 轮前，fields 3 字段）→ ok=true、consistent=false、overlap_keys=300、matched_keys=296、compared_fields=900、agreed_fields=896、discrepancies_count=4、fields_only_one_source=0；sources akshare rows 300、akshare_csindex rows 300、baostock rows 300（adata SOURCE_NOT_AVAILABLE）。4 处差异：

| 代码 | 字段 | akshare（东财行情简称） | akshare_csindex（中证官网） | baostock | 差异性质 |
|---|---|---|---|---|---|
| sh600372 | name | `XD中航机` | `中航机载` | `中航机载` | 东财除息日 `XD` 前缀且简称截断（显示名长度受限），非成员差异 |
| sz000725 | name | `京东方Ａ` | `京东方A` | `京东方A` | 全角 Ａ vs 半角 A |
| sz000858 | name | `五 粮 液` | `五 粮 液` | `五粮液` | 空格差异（东财/中证含空格、BaoStock 无空格） |
| sz002001 | name | `新 和 成` | `新和成` | `新和成` | 空格差异 |

- 3 个源的 `index_code`/`code` 300 个键完全一致（overlap 300）；`name` 为展示简称，受行情除权除息标记（XD/XR/DR）、源端截断、全半角、空格影响，不适合做等值校验。
- 权重/成分权威仍为中证官网 `indexMembership`；`indexConstituent` 仅作参考/快照。

## 2. 变更

| 文件 | 变更 |
|---|---|
| `config/source_policy.json` | `fields.indexConstituent` 由 `["index_code","code","name"]` 改为 `["index_code","code"]`；`order/crosscheck.indexConstituent` 仍 `["akshare","akshare_csindex","baostock","adata"]`（adata 未启用）；未改其他策略/容差/params |
| `test/akshare_csindex.test.js` | 既有 crossCheck 用例按新事实更新：fields `["index_code","code"]`、compared_fields 4（2 字段×2 键）、agreed_fields 4、fields_filter/compared_field_names 仅 code/index_code；`fields: []` 严格模式仍验证快照字段 null 产生 14 处 `null_mismatch`（未变）；**新增 1 项**：akshare 侧 name `XD中航机`/`京东方Ａ`/`五 粮 液` vs 中证侧 `中航机载`/`京东方A`/`五 粮 液`（成员键一致），crossCheck 默认策略 → consistent=true、overlap_keys=3、compared_fields=6、discrepancies_count=0、compared_field_names=["code","index_code"] → 证明 name 展示差异不再参与校验、成员身份仍校验；测试 313→**314** |
| 文档 | 新增本文件；`README.md` 第 61 轮段；`.dsh/skills/academic-data-focus/SKILL.md`（第 61 轮更新条目、基线 314）；`AGENTS.md`（source_policy 行追加 fields.indexConstituent 说明、基线 314）；`docs/multi-source-status.md` 指数成分口径段更新为 fields 2 字段、crosscheck consistent；`docs/source-coverage.md`、`.dsh/skills/...` 基线 314；`docs/data-sources.md` 状态表新增行 |

未改 Provider/bridge/catalog/归档；未新增来源/许可。

## 3. 验证

- `crosscheck indexConstituent --json`（第 61 轮起）→ **exit 0**：ok=true、**consistent=true**、overlap_keys=**300**、matched_keys=300、compared_fields=**600**、agreed_fields=600、discrepancies_count=**0**、fields_only_one_source=0、fields_filter=`["index_code","code"]`、compared_field_names=`["code","index_code"]`；sources：akshare rows **300**、akshare_csindex rows **300**、baostock rows **300**（adata SOURCE_NOT_AVAILABLE）。
- `npm test` → **314/314 通过**（313 + 新增 1；既有用例更新后全过）；`api:docs:check`、`data:docs:check` → exit 0。
- 全量 `healthcheck --write --json` 跑了两次（约 197 秒与 210 秒），均 **exit 1**，原因仅为宏观 ECB 源超时（`macro 7 源 consistent(56/224/0)`、`ecb:ECB_TIMEOUT` → `partial_failures=1`），**所有多源交叉校验均 consistent、inconsistent=0**：
  - 快照 `reports/healthcheck-20261217T183556-506Z.json` 与最新 `reports/healthcheck-20261217T183938-381Z.json`（两次结果相同）：`summary={total:21, multi_source:18, consistent:18, inconsistent:0, no_overlap:0, failed:0, partial_failures:1, failover_only:2, single_source:1, no_source:0}`；
  - `indexConstituent=consistent(300/600/0)`（3 源各 300 行；fields_filter `["index_code","code"]`）；其余：quote(5/40/0)、kline(5/35/0)、finance(80/320/0)、tradeCalendar(31/186/0)、dividend(6/42/0)、shareholderCount(1/5/0)、macro(56/224/0，ecb 超时)、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、aShareSpot(1/10/0)、suspension(1/2/0)、announcement(3/12/0)；
  - failover_only 2 = sector、news；single_source 1 = fundFlow（均策略如此，不计入 inconsistent）。
  - 说明：healthcheck 退出码为 1 是因为 `partial_failures=1`（ECB 公开 API 两次均超时，未重试/未绕过）；多源结果本身已无不一致项。
- 8766 已重启加载新策略（job `pwsh-bbddb4a25d2849d2`，**PID 23348**，`/api/health` ok）：`providers=28`；`resilience.summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`latest_healthcheck=healthcheck-20261217T183938-381Z.json`（summary 如上：multi_source 18、consistent 18、inconsistent 0、partial_failures 1、failover_only 2、single_source 1；macro consistent overlap 56 / compared 224 / disc 0、failed=[ecb:ECB_TIMEOUT]；finance consistent 80/320/0，akshare 108、akshare_em 72、baostock 30）；`/api/overview` archive 不变 `{total_records:9482, files:108, schema_v2_records:9429, legacy_records:53, duplicate_snapshots:2702, baostock:443}`、archive_coverage 83/83；`/api/quality` ok=true、errors 0、dup 2702。
- 最新快照中 indexConstituent 结果（实测 JSON）：`{status:"consistent", overlap_keys:300, compared_fields:600, discrepancies_count:0, fields_filter:["index_code","code"], sources:[akshare 300, akshare_csindex 300, baostock 300]}`。

## 4. 限制与说明

- 本轮仅调整 `indexConstituent` 的交叉校验字段子集：不再比较 `name`（展示简称）；`name` 仍由 Provider 返回并归档；如未来需要校验名称，可新增归一化（如全半角/空格/除权前缀）而非直接等值比较，且需另行设计（XD 截断无法还原官方全称）。
- `indexMembership`（官方名单）与 `indexConstituent` 分工不变；权重/成分权威用 `indexWeights`/`indexMembership`。
- 全量 healthcheck 的 `partial_failures=1` 为 ECB 外部 API 超时（连续两次），不是数据不一致；宏观多源（7 源成功）仍 consistent(56/224/0)，failed=[] 之外显式列出失败源 ecb；healthcheck 按既有规则不重试失败源、不绕过限流。
- 归档/策略 params/来源许可不变；本轮未写入归档数据。

仅为学术研究数据整理，不构成投资建议。
