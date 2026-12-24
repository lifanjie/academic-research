# youziSeats / dabanDaily / dabanLadder：东财龙虎榜活跃营业部与涨停池派生真实源（2026-12-24 第 9 轮）

## 结论

上一轮（第 6 轮）新增的 11 个机构版能力契约中，本轮把 **`youziSeats`、`dabanDaily`、`dabanLadder`** 三个从 synthetic-only 升级为 **akshare 真实源（降级/派生实现）**，复用既有东财 bridge action（不新增来源）：`youziSeats` ← `lhb_active_seats_list`（与 `lhbActiveSeats` 同源）；`dabanLadder` ← `limit_up_pool`（与 `limitUp` 同源）；`dabanDaily` ← `limit_up_pool` + `broken_board_pool`（与 `limitUp`/`brokenBoard` 同源）。AKShare 声明能力 111 → **114**；已实网 fetch 并写入归档。

## 字段与口径

### youziSeats（营业部龙虎榜排行，降级）

- bridge：`lhb_active_seats_list`（AKShare `stock_lhb_hyyyb_em`，东财活跃营业部）→ 与 `lhbActiveSeats` 同源。
- 参数：`date`（单日）或 `start_date`+`end_date`（区间）或都不传 → 默认近 6 天窗口（now-6d..now，UTC）；`sort`：`buy`（默认，买入总金额降序）/`sell`（卖出总金额降序）/`net`（总买卖净额降序）；`limit` 1–500 默认 100。
- 字段：`date, rank, broker_id, broker_name, buy, sell, net, join_num`
  - `rank`：项目在**同一交易日内**按所选维度降序重新排名（1 起；并列按 broker_id/名称升序）；
  - `broker_id`=营业部代码、`broker_name`=营业部名称、`buy`=买入总金额、`sell`=卖出总金额、`net`=总买卖净额（元）；
  - `join_num`（上榜家数）源端不提供 → **null**（降级）。
- 去重：`date|broker_id`；排序：date 倒序、同日 rank 升序。东财冷却约束：冷却期 `AKSHARE_RATE_LIMITED`，不重试不绕过。

### dabanLadder（连板梯队，项目派生）

- bridge：`limit_up_pool`（AKShare `stock_zt_pool_em`，东财涨停池；与 `limitUp` 同源）。
- 参数：`date`（YYYY-MM-DD 或 YYYYMMDD；缺省为当日 UTC）、`limit` 1–500 默认 100。
- 字段：`date, streak, code, name, board_name, limit_days, is_repack`
  - `streak`=源「连板数」；`board_name`=源「所属行业」；`limit_days`=源「涨停统计」首个整数（如 `12/5` → 12，表示区间涨停统计天数/板数口径按源）；`is_repack`（是否反包）源端不提供 → **null**。
- 去重 code；排序 streak 降序、code 升序。

### dabanDaily（打板历史日报，项目派生）

- bridge（串行两次）：`limit_up_pool` + `broken_board_pool`（AKShare `stock_zt_pool_em` + `stock_zt_pool_zbgc_em`；与 `limitUp`/`brokenBoard` 同源）。
- 参数：`date`（缺省当日 UTC）。
- 字段（单行）：`date, limit_up_count, broken_count, break_rate, seal_rate, max_streak, lianban_count, promotion_rate`
  - `limit_up_count` = 涨停池去重代码数；`broken_count` = 炸板池去重代码数；
  - `break_rate = broken / (limit_up + broken) * 100`；`seal_rate = limit_up / (limit_up + broken) * 100`（四舍五入 2 位）；
  - `max_streak` = 涨停池最大连板数；`lianban_count` = 连板数 ≥ 2 的涨停股家数（按去重 code）；
  - `promotion_rate`（晋级率）需昨日涨停对照/官方口径，源端未提供 → **null**。
- 两池均无有效行 → `NO_DATA`。

## 配置

- `src/akshare_provider.js`：`CAPABILITIES` 追加 `youziSeats`、`dabanDaily`、`dabanLadder`（111 → **114**）；新增 `_fetchYouziSeats`、`_fetchDabanLadder`、`_fetchDabanDaily` 与分发。
- `config/data_sources.json`：`akshare.capabilities` 追加三者。
- `config/source_policy.json`：`order.youziSeats=["akshare"]`、`order.dabanDaily=["akshare"]`、`order.dabanLadder=["akshare"]`（单源，无 crosscheck；均不加入 realtime_policy）。
- 测试：新增 `test/youzi_seats_real.test.js` 3 项、`test/daban_real.test.js` 4 项；`test/akshare.test.js`、`test/sources.test.js` 能力期望数组追加三者；`package.json` test 列表追加；`npm test` **488/488 通过**；docs 已重新生成。

## 实网证据（2026-12-24 13:48–13:52）

- `fetch youziSeats --params '{"date":"2026-12-23","limit":5}' --json` → ok=true / source=akshare / 5 行 / 1.853s（sort=buy）：
  1. `#1 10634757 深股通专用 buy=1708961342.28 sell=1188647442.31 net=520313899.97`
  2. `#2 10201214 国泰海通证券股份有限公司上海分公司 buy=472272239.09 sell=140843384.28 net=331428854.81`
  3. `#3 10000213448 国信证券股份有限公司浙江互联网分公司 buy=439170184.12 sell=550968564.7 net=-111798380.58`
  4. `#4 10434470 沪股通专用 buy=423734938.67 sell=571831315.48 net=-148096376.81`
  5. `#5 10709087 国泰海通证券股份有限公司北京安贞门证券营业部 buy=413558616.05 sell=48024228 net=365534388.05`；join_num 均为 null。
  归档：`youziSeats/2026-12-24.jsonl` 5 条，batch `batch-20261224T054848752Z-9f4e3782`。
- `fetch dabanLadder --params '{"date":"2026-12-23","limit":5}' --json` → ok=true / 5 行 / 1.411s：`streak=5 sz000573 粤宏远Ａ board=房地产开 limit_days=12`；`streak=2 sh603696 安记食品 board=调味发酵 limit_days=2`；`streak=2 sz000795 英洛华 board=金属新材 limit_days=2`；`streak=2 sz002101 广东鸿图 board=汽车零部 limit_days=2`；`streak=2 sz002918 蒙娜丽莎 家居用品 limit_days=2`；is_repack 均为 null。归档 `dabanLadder/2026-12-24.jsonl` 5 条，batch `batch-20261224T055132257Z-ce73a582`。
- `fetch dabanDaily --params '{"date":"2026-12-23"}' --json` → ok=true / 1 行 / 2.966s：`date=2026-12-23 limit_up_count=32 broken_count=18 break_rate=36 seal_rate=64 max_streak=5 lianban_count=5 promotion_rate=null`。归档 `dabanDaily/2026-12-24.jsonl` 1 条，batch `batch-20261224T055132454Z-3fa4e79e`。
- `node tools/academic_data_ops.js check --json`：exit 0 / ok=true；archive capabilities **98**（+youziSeats、+dabanDaily、+dabanLadder）、files **125**、parsed **9891**、schema_v2 **9838**、legacy 53、duplicate_snapshots 2722、errors 0；provider checks **127**（全部 ok）。

## 限制

1. **降级/派生口径**：`youziSeats.join_num=null`；`dabanLadder.is_repack=null`、`limit_days` 取「涨停统计」首个整数；`dabanDaily.promotion_rate=null`，且 `break_rate/seal_rate` 为本项目公式（分母=涨停+炸板去重家数），与 ashareapi 打板日报的官方统计口径可能不同。
2. 三个能力均为东财作用域，受 AKShare 桥接冷却约束；本轮实测在 13:48–13:51 冷却恢复后成功；若再触发限流需等待（不短间隔重试）。
3. 仍为 synthetic-only 的机构版新能力：`bigOrderFlowFull`、`marketMood`、`newHigh`、`limitReason`、`tailChase`、`lhbDetail`、`northboundSector`（7 个）。
4. 未加入 realtime_policy（与 lhb/limitUp 等一致，按需经 API realtime 策略另行配置）。
