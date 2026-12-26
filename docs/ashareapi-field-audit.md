# ashareapi 专业版字段核对结果（自动生成）
> 由 `tools/ashareapi_audit.js probe --execute` 的元数据结果生成；只含端点、字段路径/数量、行数、耗时与用量，不含 Key、响应值或样本行。
> 单次最小参数探针是结构证据，不等于所有参数分支；本次未出现/空结果不删除文档字段。新增字段只归为 candidate，不自动标记 mapped。
- 探测日期：2026-12-25；停止原因：计划内端点均已执行
- 已执行计划端点：57 / 57；成功 HTTP/信封 53；字段结构已观测 38；合法空结果 2；无字段返回 13；未取得结构 4
- 并入覆盖台账的新增候选字段：500（只增不改既有分类）
- 用量（仅元数据）：见报告 JSON 的 `usage.before/after`；未保存原始响应。
## 端点结果
| 端点 | 结果 | HTTP | 观测行数 | 观测字段路径数 | 备注 |
|---|---|---:|---:|---:|---|
| `/v1/abnormal` | 已观测字段 | 200 | 11 | 9 | 仅字段元数据 |
| `/v1/block-trade` | 已观测字段 | 200 | 2 | 7 | 仅字段元数据 |
| `/v1/bond` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/buyback` | 合法空结果 | 200 | 0 | 0 | 空结果信封，不新增字段 |
| `/v1/calendar` | 已观测字段 | 200 | 1 | 48 | 仅字段元数据 |
| `/v1/changedist` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/chip` | 已观测字段 | 200 | 1 | 8 | 仅字段元数据 |
| `/v1/consensus` | 已观测字段 | 200 | 1 | 19 | 仅字段元数据 |
| `/v1/dehydrated` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/disclosure` | 已观测字段 | 200 | 1 | 6 | 仅字段元数据 |
| `/v1/dividend` | 已观测字段 | 200 | 6 | 12 | 仅字段元数据 |
| `/v1/etf` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/events` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/evidence` | 已观测字段 | 200 | 1 | 25 | 仅字段元数据 |
| `/v1/factors` | 已观测字段 | 200 | 87 | 45 | 仅字段元数据 |
| `/v1/finance` | 已观测字段 | 200 | 3 | 168 | 仅字段元数据 |
| `/v1/flash` | 已观测字段 | 200 | 1 | 6 | 仅字段元数据 |
| `/v1/fund` | 已观测字段 | 200 | 1 | 27 | 仅字段元数据 |
| `/v1/fund-short` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/fund-south` | 已观测字段 | 200 | 1 | 8 | 仅字段元数据 |
| `/v1/hot` | 已观测字段 | 200 | 1 | 6 | 仅字段元数据 |
| `/v1/index-constituent` | 未取得结构 | — | 0 | 0 | NETWORK_ERROR |
| `/v1/index-list` | 已观测字段 | 200 | 1 | 2 | 仅字段元数据 |
| `/v1/industry-chain` | 未取得结构 | 200 | 0 | 0 | HTTP 200 |
| `/v1/ipo` | 已观测字段 | 200 | 4 | 7 | 仅字段元数据 |
| `/v1/kline` | 已观测字段 | 200 | 1 | 8 | 仅字段元数据 |
| `/v1/lhb` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/limit-up` | 已观测字段 | 200 | 24 | 17 | 仅字段元数据 |
| `/v1/macro` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/margin-trade` | 已观测字段 | 200 | 1 | 2 | 仅字段元数据 |
| `/v1/market-overview` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/minute` | 已观测字段 | 200 | 267 | 5 | 仅字段元数据 |
| `/v1/news` | 已观测字段 | 200 | 1 | 6 | 仅字段元数据 |
| `/v1/notice` | 已观测字段 | 200 | 1 | 14 | 仅字段元数据 |
| `/v1/orderbook` | 已观测字段 | 200 | 1 | 30 | 仅字段元数据 |
| `/v1/playbooks` | 已观测字段 | 200 | 25 | 24 | 仅字段元数据 |
| `/v1/profile` | 已观测字段 | 200 | 1 | 15 | 仅字段元数据 |
| `/v1/quote` | 已观测字段 | 200 | 30 | 8 | 仅字段元数据 |
| `/v1/quote-lite` | 已观测字段 | 200 | 1 | 7 | 仅字段元数据 |
| `/v1/rating` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/report` | 已观测字段 | 200 | 2 | 10 | 仅字段元数据 |
| `/v1/review` | 已观测字段 | 200 | 6 | 5 | 仅字段元数据 |
| `/v1/score` | 已观测字段 | 200 | 1 | 27 | 仅字段元数据 |
| `/v1/search` | 已观测字段 | 200 | 1 | 3 | 仅字段元数据 |
| `/v1/sector` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/sector-detail` | 未取得结构 | — | 0 | 0 | NETWORK_ERROR |
| `/v1/sector-list` | 已观测字段 | 200 | 244 | 3 | 仅字段元数据 |
| `/v1/sector-stocks` | 未取得结构 | — | 0 | 0 | NETWORK_ERROR |
| `/v1/sector-valuation` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |
| `/v1/shareholder` | 已观测字段 | 200 | 1 | 35 | 仅字段元数据 |
| `/v1/snapshot` | 已观测字段 | 200 | 1 | 35 | 仅字段元数据 |
| `/v1/stocks` | 已观测字段 | 200 | 5583 | 11 | 仅字段元数据 |
| `/v1/strategies` | 已观测字段 | 200 | 1 | 116 | 仅字段元数据 |
| `/v1/suspension` | 合法空结果 | 200 | 0 | 0 | 空结果信封，不新增字段 |
| `/v1/technical` | 已观测字段 | 200 | 1 | 55 | 仅字段元数据 |
| `/v1/theme` | 已观测字段 | 200 | 1 | 6 | 仅字段元数据 |
| `/v1/trade-calendar` | 本次无字段 | 200 | 0 | 0 | 响应成功但此夹具未返回可列字段 |

## 未实时探测的端点

- `/v1/auction`：high_cost_or_complex
- `/v1/backtest`：high_cost_or_complex
- `/v1/backtest-batch`：high_cost_or_complex
- `/v1/chip-batch`：high_cost_or_complex
- `/v1/etf-kline-history`：high_cost_or_complex
- `/v1/finance-batch`：high_cost_or_complex
- `/v1/fund-batch`：high_cost_or_complex
- `/v1/fund-flow`：high_cost_or_complex
- `/v1/kline-batch`：high_cost_or_complex
- `/v1/kline-full`：high_cost_or_complex
- `/v1/market-kline`：high_cost_or_complex
- `/v1/profile-batch`：high_cost_or_complex
- `/v1/quote-batch`：high_cost_or_complex
- `/v1/screen`：high_cost_or_complex
- `/v1/shareholder-batch`：high_cost_or_complex
- `/v1/snapshot-batch`：high_cost_or_complex
- `/v1/technical-batch`：high_cost_or_complex
- `/v1/theme-insight`：missing_fixture:id

> 仅为学术研究数据整理，不构成投资建议。
