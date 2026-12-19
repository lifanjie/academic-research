# 国家统计局（`nbs`）接入就绪评估（设计稿，未授权 → 未实现、未启用）

> **状态：待用户确认 / 待授权**。`config/data_sources.json` 中 `nbs` 保持 `enabled=false`、`authorization=null`；**尚未实现 Provider、尚未调用任何 NBS 数据接口、未写归档**。本文件是「7 个待授权源继续推进」第 2 轮的就绪评估：把用户确认后要做的事、边界与验收提前定清，**不构成法律意见，也不构成许可**。条款原文摘录与评估见 `licenses/nbs/TERMS.md`。

## 1. 为什么优先推进 `nbs`（vs 其余 6 源）

- 7 源中唯一有正面数据使用条款的源：《国家统计局网站服务条款》三.1「用户可以在本网站下载和使用国家统计局发布的统计数据」；同时要求：转载/引用注明「国家统计局网站（或中国统计信息网）」及网址 `www.stats.gov.cn`（一）、遵守二.2 排除项（特别授权/注册用户资格内容、图形/标志/页面风格/编排方式/程序等）、遵守四 安全要求（禁非法探测/扫描/破坏等）。
- 仍未明文允许：程序化批量取数、长期本地归档与再分发。因此**必须先由用户确认适用范围**（见 §6 决策请求），确认前不抓取。
- 其余 6 源（eastmoney / sina_finance / tencent_finance / pbc / sse / szse）条款要求事先书面许可或未授予自动化访问许可，见 `docs/data-sources.md` §7。

## 2. 官方公开渠道调研（2026-12-17 只读公开页面，仅首页/导航，不请求数据接口）

| 渠道 | 地址 | 观察 |
|---|---|---|
| 国家统计局官网首页 | <https://www.stats.gov.cn/> | 首页导航含「数据发布与解读」→ `https://www.stats.gov.cn/sj/`；「数据查询」外链至国家数据；「月度数据」「季度数据」「年度数据」分别指向 `https://data.stats.gov.cn/dg/website/page.html#/pc/national/monthData`、`.../quarterData`、`.../yearData` |
| 数据发布与解读 | <https://www.stats.gov.cn/sj/> | 官网发布统计数据的栏目（含发布稿/解读，如月度 CPI/PPI、季度 GDP 等）；为公开 HTML 页面 |
| 国家数据（数据查询） | <https://data.stats.gov.cn/> | 重定向到 `https://data.stats.gov.cn/dg/website/page.html`；首页 HTML 仅 3 KB 的 JavaScript 单页应用壳（「doesn't work properly without JavaScript enabled」），需要浏览器渲染；**未发现公开的开放数据 API 文档或批量下载许可说明** |
| 服务条款 | <https://www.stats.gov.cn/wzgl/202302/t20230217_1912857.html> | 见 `licenses/nbs/TERMS.md` 摘录 |

**结论/边界**：
- 不以未公开/逆向得到的 JSON 接口作为接入方式；不伪造 UA、Cookie 或绕过反爬/验证。若需浏览器渲染官方 SPA，须先经用户确认且评估对官网的影响；更保守的备选是只解析「数据发布与解读」等公开静态发布页面（HTML 表格/发布稿）。
- 不抓取被排除内容（图形、标志、页面风格、编排方式、程序、特别授权或注册用户才可见的内容、他人作品、已声明不得转载的内容等）。

## 3. 计划能力与候选指标（草案，确认后按官网实际发布口径核对）

- 能力：`macro`（`src/catalog.js` 契约：`indicator`、`period`、`value`、`unit`；主键 `indicator|period`）。定位：**官方宏观源的补充/降级候选**，不替换现有 akshare/官方宏观等价体系；是否加入 `config/source_policy.json` 的 `crosscheck.macro` / 等价组需在样本核对后单独评审。
- 候选指标（均以官网公开发布为准，**尚未取数验证**）：

| 候选 indicator（草案） | 内容 | 频度 | 单位（草案） | 与现有 akshare macro 名字关系 |
|---|---|---|---|---|
| `nbs:cpi_yoy` | 全国居民消费价格同比 | 月 | % | 对应 akshare `cpi_yoy`（若做等价校验需核对口径） |
| `nbs:ppi_yoy` | 工业生产者出厂价格同比 | 月 | % | 对应 akshare `ppi_yoy` |
| `nbs:gdp_yoy` | 国内生产总值同比增长（不变价） | 季 | % | 对应 akshare `gdp_yoy`（季度累计口径需核对） |
| `nbs:pmi_manufacturing` | 制造业采购经理指数 | 月 | 指数（50 为荣枯线） | 对应 akshare `pmi_manufacturing` |
| `nbs:industrial_value_added_yoy` | 规模以上工业增加值同比 | 月 | % | 可能对应 akshare 的工业增加值序列（名称待核对） |
| `nbs:retail_sales_yoy` | 社会消费品零售总额同比 | 月 | % | 可能对应 akshare 的社会消费品零售序列 |
| `nbs:fixed_asset_investment_yoy` | 固定资产投资（不含农户）同比 | 月 | % | 可能对应 akshare 的固定资产投资序列 |

- 命名建议：先使用 `nbs:` 前缀命名空间（避免与 akshare 指标名混淆）；如需参与 `macro` 等价交叉校验，再在 `config/source_policy.json` 的 `equivalents.macro` 以 `nbs:<name>` ↔ 现有规范指标加组并设周期/数值投影（如 `month_end`/`yoy` 口径核对），**不改写归档行**。

## 4. 行结构与合规字段（草案）

```json
{
  "indicator": "nbs:cpi_yoy",
  "period": "2026-11",
  "value": 0.7,
  "unit": "%"
}
```
- `period`：月度 `YYYY-MM`、季度 `YYYY-Qn`（与 catalog/现有 macro 行一致）；`value`：number（无法解析的行跳过，不补造）；`unit`：`%` 或 `指数`。
- `source: "nbs"`；`authorization: "open-licensed"`（仅在用户确认并保存许可决定后）；`authorizationRef: "licenses/nbs/LICENSE.md"`（用户确认文件，与条款摘录 `TERMS.md` 分开）；`data_status: "open-licensed"`；免责声明/署名文本固定包含：`数据来源：国家统计局网站（中国统计信息网）www.stats.gov.cn；仅用于本人非商业学术研究、本地缓存/归档、不再分发；不构成投资建议`。

## 5. 访问约束与实现计划（确认后才动手）

**若用户确认推进**，按以下顺序；任一步发现问题即停下报告，不绕过：

1. **记录用户决定**：由用户明确确认后，在 `licenses/nbs/LICENSE.md`（或经用户同意的 `DECISION.md`）记录确认范围（本人非商业学术研究、本地缓存/归档、不再分发、署名、排除项与访问限制），再改 `config/data_sources.json` 的 `authorization="open-licensed"`、`authorization_ref`（`enabled` 仍为 false，直到 Provider + 测试通过）。
2. **小流量只读探针**（一次性，记录请求数 ≤ 20 次、串行、最小间隔 ≥ 2000ms、不使用未公开接口）：只读取官方公开页面（优先「数据发布与解读」静态页；如需国家数据 SPA，仅用真实浏览器渲染并遵守 robots/访问限制），核对实际可得的指标/期间/单位/口径与样本；不落正式归档（样本仅存 `reports/` 或临时目录）。
3. **实现** `src/nbs_provider.js`（`NbsProvider extends DataProvider`，name `nbs`，authorization `open-licensed`，authorizationRef 指向确认文件）：`capabilities()` 仅返回经核对确认的 `["macro"]`；只实现确认范围内指标；严格串行、最小间隔、每日请求预算上限（保守值，例如 ≤ 200 次/日）、失败不重试/不换 IP/不绕过验证码或登录；遇到拒绝访问立即以明确错误码停止；缓存交由 `ProviderService`；输出字段顺序与 catalog 一致。
4. **离线测试**（`test/nbs.test.js`）：固定 HTML/样本 fixture 的映射（period/unit/数值、缺失值跳过、不补造）、字段契约、许可门禁（无 authorizationRef 拒绝）、串行/限速/预算、错误码；默认 `npm test` 不联网（`.env.test` 下 `ACADEMIC_OFFLINE=1`）。
5. **接入与验收**：`provider_loader` 校验、`npm test`、`npm run api:docs:check`、`npm run data:docs:check`、`node tools/academic_data_ops.js check`；`aggregate macro --source nbs --data-dir <临时目录>` 验证只写入临时归档；确认无冲突后再决定是否正式聚合；是否进入 `source_policy`（crosscheck/equivalents）另行评审（`order.macro` 仍不配置，不替换 akshare 主源）。
6. **上线后**：在 docs 记录来源/口径/署名/限制；把 `config/data_sources.json` 的 `blockers` 更新为已确认范围；保留随时停用能力（`enabled=false` + 黑名单式停止）。

**确认前不会做的事**：不写抓取代码、不调用 NBS 数据接口、不启用 `nbs`、不修改 `authorization`、不写正式归档。

## 6. 需要用户确认的决定（卡点）

1. 是否同意按《国家统计局网站服务条款》范围推进：**仅本人非商业学术研究**、仅使用国家统计局网站**公开发布**的统计数据（排除项除外）、本地缓存/归档且**不再分发**、转载/引用时注明「国家统计局网站（或中国统计信息网）」及 `www.stats.gov.cn`、遵守官网访问限制（不绕过验证码/登录/限流）。
2. 是否接受优先解析「数据发布与解读」等公开静态页面（更保守）；若需解析国家数据 SPA（data.stats.gov.cn，需要脚本/浏览器渲染），是否允许（会增加实现复杂度与对官网负载，需更严格限速）。
3. 是否只做 `macro` 补充源（`nbs:*` 指标命名空间），还是期望与现有 akshare macro 指标做等价交叉校验（后者需样本口径核对与 policy 等价组评审）。
4. 若你不确认/不推进，是否将 `nbs` 与其他 6 源一起标记为暂缓；或已取得书面授权/官方开放 API（把文件交我保存到 `licenses/<id>/` 并写明范围）。

## 7. 风险与限制

- 未公开 API/接口稳定性无保证；SPA 渲染或 HTML 结构变化会导致解析失败（应显式报错并停用，不静默降级为样例）。
- 口径风险：同比/环比/累计、不变价/现价、季调/未季调、行业分类修订等；必须样本核对后才能确定 indicator 命名与是否可做等价校验。
- 条款风险：三.1 允许下载和使用，但批量自动化与长期归档未明文；最终是否推进由用户决定并留痕。
- 性能/礼貌：需限速与预算；不得影响官网正常运行；不得绕过任何访问控制。

---
仅为学术研究数据整理，不构成投资建议；本文件不是许可文件，不构成法律意见。
