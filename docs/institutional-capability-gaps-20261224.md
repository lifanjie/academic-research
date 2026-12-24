# 机构版缺失能力补齐：11 个新契约（2026-12-24）

## 结论

对照 <https://ashareapi.com/pricing/unlimited>（机构版“本档解锁 25 个”清单）逐项核对本项目 catalog（116 个能力），发现 **11 个机构版数据端点在本项目没有对应契约**。本轮将这 11 个能力加入 `src/catalog.js`（catalog 116 → **127**），并在 `src/synthetic_provider.js` 提供合成样例、在 `test/provider.test.js` / `test/catalog.test.js` 等锁定契约；**当前 11 个新能力全部为 synthetic 样例（data_status="sample"），尚未接入真实源**。`npm test` 478/478、`check` provider checks 127（全部 ok）、docs checks exit 0。

## 机构版 25 个解锁端点的覆盖对照

| 机构版端点 | 本项目能力 | 状态 |
|---|---|---|
| `/v1/lhb-seats` | `lhbSeats` | 已有（真实源） |
| `/v1/lhb-agency` | `lhbAgency` | 已有（真实源） |
| `/v1/northbound`（北向分板块季度持仓） | **`northboundSector`** | **本轮新增契约**（synthetic） |
| `/v1/new-high` | **`newHigh`** | **本轮新增契约**（synthetic） |
| `/v1/market-mood` | **`marketMood`** | **本轮新增契约**（synthetic） |
| `/v1/limit-reason` | **`limitReason`** | **本轮新增契约**（synthetic） |
| `/v1/broken-board` | `brokenBoard` | 已有（真实源） |
| `/v1/tail-chase` | **`tailChase`** | **本轮新增契约**（synthetic） |
| `/v1/bigorder` | `bigOrder` | 已有（akshare/同花顺大单追踪派生） |
| `/v1/bigorder-flow` | `bigOrderFlow` | 已有（akshare/同花顺大单追踪） |
| `/v1/bigorder-queue` | `bigOrderQueue` | 契约已有（synthetic-only） |
| `/v1/bigorder-history` | `bigOrderHistory` | 已有实现（东财降级源，实网待复验） |
| `/v1/bigorder-split` | `bigOrderSplit` | 契约已有（synthetic-only） |
| `/v1/bigorder-rank` | `bigOrderRank` | 已有（akshare/同花顺个股资金流） |
| `/v1/attention-rank` | —（平台自研 A-FOCUS，基于 ashareapi 本站用户取数行为） | 不可复现，不建契约 |
| `/v1/attention-history` | —（同上） | 不可复现，不建契约 |
| `/v1/ip-whitelist` | 平台功能：API Key `allowed_ips` 白名单（admin/API） | 已实现（非数据能力） |
| `/v1/futures` | `futuresSpot` | 已有（真实源） |
| `/v1/forex` | `fxSpot` | 已有（真实源） |
| `/v1/daban-daily` | **`dabanDaily`** | **本轮新增契约**（synthetic） |
| `/v1/daban-ladder` | **`dabanLadder`** | **本轮新增契约**（synthetic） |
| `/v1/bigorder-flow-full` | **`bigOrderFlowFull`** | **本轮新增契约**（synthetic-only） |
| `/v1/lhb-detail` | **`lhbDetail`** | **本轮新增契约**（synthetic） |
| `/v1/lhb-list` | **`lhbList`** | **本轮新增契约**（synthetic） |
| `/v1/youzi-seats` | **`youziSeats`** | **本轮新增契约**（synthetic） |

合计：25 = 已有数据契约 11（lhbSeats、lhbAgency、brokenBoard、bigOrder、bigOrderFlow、bigOrderHistory、bigOrderRank、futuresSpot、fxSpot、bigOrderQueue、bigOrderSplit）+ 本轮新增契约 11 + 平台自研不可复现 2（attention-rank/history）+ 平台功能 1（ip-whitelist）。

## 本轮新增的 11 个能力契约

| id | 名称 | 字段（catalog 顺序） | key | defaultParams |
|---|---|---|---|---|
| `bigOrderFlowFull` | L2 大单成交·全天完整 | code, time, price, volume, amount, side | `code\|time\|price\|volume` | `{code:"sh600519", limit:2000}` |
| `marketMood` | 市场情绪（破板率 + 赚钱效应） | date, break_count, break_rate, success_rate, profit_rate | `date` | `{limit:9}` |
| `newHigh` | 百日新高（按题材汇总） | date, rank, theme, plate_code, count | `date\|theme` | `{date:"2026-12-23", limit:50}` |
| `limitReason` | 涨停原因（个股历史） | date, code, name, dragon_rank, plates, reason, concept | `date\|code` | `{code:"sh600519", limit:20}` |
| `tailChase` | 尾盘抢筹（全市场） | date, rank, code, name, theme, change_pct, chase_amount, match_amount, chase_pct | `date\|code` | `{limit:300}` |
| `dabanDaily` | 打板历史日报 | date, limit_up_count, broken_count, break_rate, seal_rate, max_streak, lianban_count, promotion_rate | `date` | `{date:"2026-12-23"}` |
| `dabanLadder` | 连板梯队完整版 | date, streak, code, name, board_name, limit_days, is_repack | `date\|code` | `{date:"2026-12-23", limit:100}` |
| `lhbDetail` | 龙虎榜个股详情（分榜单） | date, code, name, group_name, reason, buy_total, sell_total, net_buy, seat_name, buy, sell | `date\|code\|group_name\|seat_name` | `{code:"sh600519", date:"2026-12-23"}` |
| `lhbList` | 龙虎榜个股清单（每日全市场） | date, code, name, price, change_pct, turnover_rate, net_buy, float_market_cap, total_market_cap, associated_broker_count, group_count | `date\|code` | `{date:"2026-12-23", limit:100}` |
| `youziSeats` | 营业部龙虎榜（排行） | date, rank, broker_id, broker_name, buy, sell, net, join_num | `date\|broker_id` | `{date:"2026-12-23", limit:100}` |
| `northboundSector` | 北向资金分板块持仓（季度） | report_date, plate_code, plate_name, holding_value, holding_ratio, net_buy | `report_date\|plate_code` | `{report_date:"2026-09-30", limit:50}` |

> 字段定义依据 ashareapi 公开定价/端点说明（机构版页面 + MCP 工具描述）整理；**为项目自拟的契约字段命名，尚未用 ashareapi 实际响应逐字段核对**；真实源接入时可能需要按源字段做调整或补充降级/派生说明。

## 变更清单

- `src/catalog.js`：追加上述 11 个能力条目（domain 使用既有分类：`L2 微观结构` / `市场情绪` / `板块题材` / `资金动向`；lhb 前缀两个沿用 `龙虎榜`，由 `topicOf` 的 `lhb` 规则归类）。
- `src/synthetic_provider.js`：`capabilities()` 追加 11 个 id；新增合成样例分支（每能力 1 行示例行，显式标注“合成样例/非真实”；`fields` 与 catalog 顺序一致）。
- `test/provider.test.js`：标题 116→127；`cases` 追加 11 项（含 params）；断言 synthetic 样例覆盖全部 127 个能力。
- 计数断言同步（仅替换 `, 116)` → `, 127)`；admin 额外 2 处 `capabilities_without_records` 115→126）：`test/admin.test.js`、`test/admin_api_keys.test.js`、`test/catalog.test.js`、`test/http_api.test.js`、`test/mcp.test.js`、`test/ops.test.js`、`test/unified_keys.test.js`。
- `docs/api/*`、`docs/data-dictionary.*`：已重新生成（127 个能力）。
- 新增本文件 `docs/institutional-capability-gaps-20261224.md`。

## 校验结果（2026-12-24 13:10–13:25）

- `node tools/academic_data_ops.js catalog --json`：capabilities **127**。
- `npm test`：**478/478 通过**（两次运行中第一次出现 http_api/unified_keys 的瞬时 `fetch failed`（测试并发端口抖动），原样重跑全量通过；未修改断言）。
- `node tools/academic_data_ops.js check --json`：exit 0，ok=true；archive capabilities 93 / files 120 / parsed 9870（v2 9817、legacy 53）/ errors 0；**provider checks 127，失败 0**（新增 11 项合成契约全部 fields_match）。
- `npm run api:docs:check`、`npm run data:docs:check`：exit 0。

## 限制与下一步

1. **11 个新能力均为 synthetic-only**，未接入真实源、未写入归档（archive capabilities 仍 93）；`data_status="sample"` 与免责声明保持，不得当作真实行情/统计/原因。
2. 可优先接真实源的候选：
   - `bigOrderFlowFull`：同花顺大单追踪仅最新约 5000 笔全市场快照（无法全天完整）；东财 `stock_intraday_em`（push2 details/sse）在第一帧后即 break（约 2000 笔、非全天）；新浪 `stock_intraday_sina(symbol,date)` 可全量分页取历史逐笔但页数多、需逐页限速；且东财当前 IP 限流冷却中。本轮未接入。
   - `marketMood`/`dabanDaily`/`dabanLadder`：可由 `limitUp`/`brokenBoard`/`strongPool` 等池数据按日聚合派生（需明确口径与去重，避免把派生值当交易所/官方统计）。
   - `lhbDetail`/`lhbList`/`youziSeats`：`src/akshare_provider.js` 已有 lhbAgency/lhbActiveSeats/lhbSeats/lhbSeatRank 的东财/新浪 action 可复用/扩展；东财作用域当前限流，需等冷却窗口恢复后实网验证。
   - `newHigh`：AKShare 有 `stock_rank_cxg_ths` 等创新高类函数，但“按题材汇总”需额外映射；`tailChase`：“尾盘抢筹”依赖尾盘集合竞价/抢筹金额口径，未找到合规免费公开源；`northboundSector`：北向资金自 2024-08 起停止实时披露，季度分板块持仓需核实公开来源。
3. 11 个新能力未加入 `source_policy`/`realtime_policy`（无真实源/无实时数据）；待真实源接入时再配置。
4. 与 ashareapi 实际字段尚未逐一核对（本轮按公开描述整理契约）；后续接入真实源时可在 `docs/ashareapi-*` 报告中补字段对照表。
