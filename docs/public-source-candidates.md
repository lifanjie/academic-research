# 免 Key 公开源候选与本地派生评估（自动生成）

> 本文件由 `tools/generate_candidate_docs.js` 从 `config/public-source-candidates.json` 生成，请勿手改；修改配置后运行 `npm run docs:candidates`。
> 仅候选/访问方式登记，不是许可结论。authorization 必须保持 null、enabled 必须保持 false；免 Key 只说明匿名可访问，不等于允许归档、派生或再分发。未完成条款核验、licenses/<id>/ 原文留存并经用户确认前，不得实现接入、不得抓取。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 候选外部源（全部未授权、未接入、未抓取）

| id | 名称 | 辖区 | 数据范围 | 需 Key | 访问方式 | license_status | authorization | enabled | status |
|---|---|---|---|---|---|---|---|---|---|
| `ashareapi_keyless` | ashareapi 免费数据端点（访问参考，不接入归档） | CN | 市场总览、涨跌分布、交易日历、K线、行情快照、热度榜；另 4 个免费项为模型/挑战/文档/健康元数据 | 否 | 匿名 HTTP GET；单次与每日限额由服务端控制 | terms_restricted | null | false | reference_only_no_archive |
| `sec_edgar_xbrl` | SEC EDGAR companyfacts / XBRL | US | 美股上市公司财务与披露文件 | 否 | 官方公开 JSON/HTML 端点（声明 User-Agent 的公开访问） | unverified | null | false | candidate_license_review |
| `cftc_cot` | CFTC Commitments of Traders | US | 期货/期权持仓周报（COT） | 否 | 官方公开报告（HTML/CSV/API） | unverified | null | false | candidate_license_review |
| `nasdaq_trader_short_interest` | Nasdaq Trader short interest / symbol lists | US | 美股结算空头持仓、交易所证券主数据 | 否 | 官方公开文件下载 | unverified | null | false | candidate_access_limited |

### 候选审查清单（逐项完成后才可申请接入）

- **ashareapi_keyless**（目标：字段契约核对；实时访问方式参考）
  - [ ] 已核对服务条款：所有档位（含免费接口）仅限个人自用/学习研究，禁止原样转售、大规模建库向第三方提供或再分发
  - [ ] 仅登记为免 Key 访问参考；不注册 Provider、不写 data/ 或 data-lake/，也不因无 Key 自动开启采集
- **sec_edgar_xbrl**（目标：usSpot；usKline；US fundamentals/filings）
  - 访问/条款核对（2026-12-25）：公开访问核对时官方 webmaster-faq 返回 HTTP 403（Request Rate Threshold Exceeded）；未绕过访问限制。许可缓存/再分发范围仍未确认，不接入。
  - [ ] 核对 SEC fair-access、robots、限速与 User-Agent 要求
  - [ ] 确认许可是否允许缓存、再分发与商业/研究用途边界
  - [ ] 留存 licenses/sec_edgar_xbrl/ 原文并经用户确认后方可实现 provider
- **cftc_cot**（目标：futures positioning / macro supplement）
  - 访问/条款核对（2026-12-25）：公开 OpenData 页面核对时被站点访问防护返回 HTTP 403；未绕过限制。发布延迟(时点)与再分发范围仍未确认，不接入。
  - [ ] 核对 CFTC 公开数据条款、发布延迟与免责声明
  - [ ] 确认报告发布时点与 revision 处理方式，不把周报当时点行情
  - [ ] 留存许可原文并经用户确认后方可接入
- **nasdaq_trader_short_interest**（目标：US short interest；US symbol master）
  - 访问/条款核对（2026-12-25）：官方 Short Interest 页面 (Trader.aspx?id=ShortInterest) 说明数据按滚动 12 个月、每月两次发布；批量文件需订阅后经 SFTP 获取，并标注版权/免责声明。不是当前可用的免 Key 批量源，许可与访问均未满足，不接入。
  - [ ] 核对 Nasdaq Trader 数据使用条款与再分发限制
  - [ ] 确认结算日/发布日口径（T+N 披露，不得当日对齐）
  - [ ] 留存许可原文并经用户确认后方可接入

## 2. 本地派生候选（没有新增外部源；未实现前不计入 mapped）

| capability | 状态 | 可能输入 | 说明 |
|---|---|---|---|
| `marketMood` | needs_definition | `limitUp`、`brokenBoard`、`sectorFundFlow` | 待定义情绪指标公式与回测边界；不得声称与 ashareapi 同口径 |
| `newHigh` | needs_definition | `quote`、`kline`、`etfKlineHistory` | 需至少 100 个交易日历史；当前归档仅含有限快照，不能全市场派生 |
| `limitReason` | needs_field_check | `limitUp` | 先核对 limitUp.reason 字段是否已覆盖；若无则候选源，不冒充已实现 |
| `bigOrderQueue` | blocked_no_licensed_source | — | 逐笔委托/封单队列需合规授权源；现有 AKShare 替代不等于 L2 队列 |
| `bigOrderSplit` | blocked_no_licensed_source | — | 按笔主动买卖拆分需逐笔成交源 |
| `tailChase` | blocked_no_licensed_source | — | 尾盘大额委托需实时/逐笔委托源 |
| `northboundSector` | blocked_no_licensed_source | — | 北向分板块持仓需交易所授权/披露数据，非免 Key 公开源可直接补齐 |

## 3. 已排除源（不再申请、不抓取、不重新启用）

`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse`、`tushare`

## 4. 门禁

- `npm run docs:candidates:check`：配置与生成文档一致；候选必须 `authorization=null`、`enabled=false`。
- 未完成条款核验、许可原文留存与用户确认前，不添加 provider、不发起上游请求、不进入 `data/` 或 `data-lake/`。
