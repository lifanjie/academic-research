# 龙虎榜个股清单 lhbList：东财龙虎榜详情降级源（2026-12-24 第 8 轮）

## 结论

机构版补齐能力 `lhbList`（每日全市场龙虎榜个股清单，catalog 127 个能力之一）从 synthetic-only 升级为 **真实源降级实现**：`AKShareProvider._fetchLhbList` 复用既有 bridge action `lhb_detail`（AKShare `stock_lhb_detail_em`，与 `lhb` 能力同源、同一个东财 datacenter 接口）；当前 `lhbList` 从 synthetic 样例变为 akshare 真实源（**降级字段** + 合成样例仍保留于 synthetic provider）。

## 字段映射与降级

| lhbList 字段 | 来源/映射 | 说明 |
|---|---|---|
| date | 源「上榜日」→ `YYYY-MM-DD` | 无效日期行跳过 |
| code | 源「代码」→ `normalizeCode`（`sh`/`sz`/`bj` 前缀） | 无效代码行跳过 |
| name | 源「名称」 | — |
| price | 源「收盘价」 | 元 |
| change_pct | 源「涨跌幅」 | % |
| turnover_rate | 源「换手率」 | % |
| net_buy | 源「龙虎榜净买额」 | 元 |
| float_market_cap | 源「流通市值」 | 元 |
| total_market_cap | **null** | 源端不提供（虽有「总市值」列于部分页面，但本 action 映射未输出） |
| associated_broker_count | **null** | 源端不提供 |
| group_count | **null** | 源端不提供 |

- 去重：按 `date|code`（同一股票同一天多条上榜原因只保留首条，按源返回顺序）。排序：date 倒序、code 升序。`limit` 1–500（默认 100；若传 start_date/end_date 窗口则上限 6000）。
- 参数：`date`（`YYYY-MM-DD` 或 `YYYYMMDD`）、或 `start_date`+`end_date`（窗口 ≤60 天，不可与 date 混用）、或都不传 → 默认近 7 天窗口（`end=now`，`start=now-7d`，UTC 日期）。
- 错误：无效日期 `INVALID_PARAM`；源无有效行 `NO_DATA`；东财限流冷却期返回 `AKSHARE_RATE_LIMITED`（沿用统一东财冷却：不重试、不绕过限流）。

## 配置

- `src/akshare_provider.js`：`CAPABILITIES` 增加 `lhbList`（110 → **111**）；`_fetchLhbList`；`LHB_LIST_FIELDS`。
- `config/data_sources.json`：`akshare.capabilities` 增加 `lhbList`。
- `config/source_policy.json`：`order.lhbList = ["akshare"]`（单源，不配置 crosscheck；未加入 realtime_policy，与 lhb 一致）。
- 测试：新增 `test/lhb_list_real.test.js` 3 项（映射/去重/窗口/降级 null/NO_DATA/策略声明）；`test/akshare.test.js`、`test/sources.test.js` 能力期望数组 +lhbList；`package.json` test 列表追加；`npm test` **481/481 通过**。

## 限制

1. ~~实网验证未完成~~ → **2026-12-24 13:42:04 已实网验证成功**：`fetch lhbList --params '{"date":"2026-12-23","limit":5}' --json` → ok=true / source=akshare / 5 行 / 1.874s：`2026-12-23 bj920097 泓毅股份 price=14.42 chg=2.4148 turnover=23.2121 net_buy=-7847846.74 float_cap=660022146`（`total_cap`/`brokers`/`groups` 为 null，与设计一致）；其余 4 行 bj920309 菊乐股份、bj920575 *ST康乐、sh600187 *ST国中、sh600376 首开股份。归档：`aggregate lhbList --source akshare --params '{"date":"2026-12-23","limit":5}'` → `lhbList/2026-12-24.jsonl` 5 条，batch `batch-20261224T054220260Z-391b2e3a`。该次调用在 12:57:33 触发限流后按源端提示等待约 44 分钟（冷却状态 12:51:08 已过、直到 13:41:30 才复测），未做短间隔重试。
2. 仅 8/11 字段有值（`total_market_cap`、`associated_broker_count`、`group_count` 为 null）；与 ashareapi `/v1/lhb-list` 的完整字段（含总市值、关联营业部数、榜单组数）不等价，属降级。
3. 与既有 `lhb` 能力共享同一 action，未新增来源；同一交易日会与 lhb 结果重复（口径一致，均为东财「龙虎榜详情」）。
