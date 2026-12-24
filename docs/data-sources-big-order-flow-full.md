# bigOrderFlowFull：腾讯分时成交派生的大单逐笔真实源（2026-12-24 第 11 轮）

## 结论

机构版 L2 能力 `bigOrderFlowFull`（全天逐笔大单成交，catalog 127 能力之一，第 6 轮新增契约）从 synthetic-only 升级为 **akshare 真实源（项目派生）**：新增 bridge action `tick_tx` → AKShare 1.20.81 `stock_zh_a_tick_tx(symbol)`（腾讯财经历史分时成交，公开接口、无 Key、非东财作用域）；按成交金额阈值过滤为大单逐笔。AKShare 声明能力 115 → **116**；已实网 fetch 并写入归档。

## 来源与映射

`ak.stock_zh_a_tick_tx(symbol="sz000001")` 实测（2026-12-24 14:04，交易时段）返回 **3215 行 × 6 列**（开市至抓取时刻的当日逐笔，腾讯口径）：

| 源列 | 含义 | 映射/处理 |
|---|---|---|
| 成交时间 | `HH:MM:SS` | `time = 抓取时刻北京日期 + " " + 成交时间`（如 `2026-12-24 14:00:36`）；非 `HH:MM:SS` 行跳过 |
| 成交价格 | 成交价（元） | `price` |
| 价格变动 | 涨跌 | 不映射 |
| 成交量 | 手 | `volume = 手 × 100`（股，保留 2 位） |
| 成交金额 | 元（实测 5607 手 × 12.08 元 ×100 ≈ 6,773,256 元，一致） | `amount`（元） |
| 性质 | 买盘/卖盘/中性盘（源口径） | `side`（不改写为主动/被动四方向） |

派生规则（`AKShareProvider._fetchBigOrderFlowFull`）：

- 参数：`code`（默认 `sh600519`，`normalizeCode` 后作为 symbol 传给源）、`threshold`（大单阈值，元；默认 **1000000**；负数/非数值回退默认）、`limit`（1–5000，默认 2000）。
- 过滤：`amount >= threshold`；按契约主键 `code|time|price|volume` 去重（同秒同价同量只保留一条）；按 `time` 升序；若匹配行数 > limit，保留**最新** limit 条。
- 返回 `data`：`code, threshold, total_matched, truncated, count, fields[code,time,price,volume,amount,side], units{price:元, volume:股, amount:元}, rows`。
- 无匹配行 → `NO_DATA`（可能非交易时段/阈值过高/源端无数据）。
- 该 action 不属东财作用域；TS bridge 仍串行调用 Python、不重试不绕过限流。实测单次约 **19.2s**（腾讯逐页分时），偏重，不建议高频/实时调用（未加入 realtime_policy）。

## 配置

- `scripts/akshare_bridge.py`：新增常量 `TICK_TX_ACTION="tick_tx"`、`ALLOWED_ACTIONS.add(TICK_TX_ACTION)`、`call_tick_tx`（校验 symbol 为 `sh/sz/bj + 6 位`，`ak.stock_zh_a_tick_tx(symbol=symbol)`，JSON 序列化 rows/columns）、分发 `elif action == TICK_TX_ACTION`。
- `src/akshare_provider.js`：`CAPABILITIES` 追加 `bigOrderFlowFull`（115 → **116**）；新增 `_fetchBigOrderFlowFull` 与分发。
- `config/data_sources.json`：`akshare.capabilities` 追加 `bigOrderFlowFull`。
- `config/source_policy.json`：`order.bigOrderFlowFull=["akshare"]`（单源，无 crosscheck，不加入 realtime_policy）。
- 测试：新增 `test/big_order_flow_full_real.test.js` 2 项（映射/阈值过滤/手→股/时间前缀/limit/NO_DATA/INVALID_PARAM；策略声明）；`test/akshare.test.js`、`test/sources.test.js` 能力期望数组 +bigOrderFlowFull；`package.json` test 列表追加；`npm test` **493/493 通过**；docs 已重新生成。

## 实网证据（2026-12-24 14:04:01，交易时段）

- `fetch bigOrderFlowFull --params '{"code":"sz000001","threshold":1000000,"limit":5}' --json` → **ok=true** / source=akshare / `total_matched=180` / `truncated=true` / 返回最新 **5 行** / **19.208s**：
  - `2026-12-24 14:00:36 price=12.04 volume=143200 amount=1724128 side=买盘`
  - `14:02:12 price=12.05 volume=306000 amount=3684259 side=买盘`
  - `14:03:03 price=12.05 volume=135700 amount=1635185 side=买盘`
  - `14:03:51 price=12.05 volume=323200 amount=3892467 side=买盘`
  - `14:03:54 price=12.05 volume=104700 amount=1260911 side=买盘`
- 归档：`aggregate bigOrderFlowFull --source akshare --params '{"code":"sz000001","threshold":1000000,"limit":10}'` → ok=true / records=**10** / conflicts=0 / file `bigOrderFlowFull/2026-12-24.jsonl` / batch `batch-20261224T060437340Z-ef3c9b2e`。
- `node tools/academic_data_ops.js check --json`：exit 0 / ok=true；archive capabilities **100**（+bigOrderFlowFull）、files **127**、parsed **9907**、schema_v2 **9854**、legacy 53、duplicate_snapshots 2722、errors 0；provider checks **127**。

## 限制

1. **非官方 L2 / 非交易所逐笔**：腾讯分时成交的「性质」仅买盘/卖盘/中性盘，不是「主动买/被动买/主动卖/被动卖」四方向；也不是逐笔委托/挂单队列。
2. **盘中为部分日**：源返回当日开市至抓取时刻的逐笔（本次抓取时最新到 14:03:54，未收盘）；收盘后抓取才是全天。无 `date` 参数，不能回溯历史日期（要历史需另找源）。
3. `time` 的日期前缀取抓取时刻的**北京日期**（`this._now()+8h`），非交易日/跨日边界可能标错日期；`threshold` 过滤与 `code|time|price|volume` 去重会合并同秒同价同量成交（`data.total_matched` 为去重后匹配数）。
4. 性能：单次约 19–20 秒（Python 端逐页拉取腾讯分时，AKShare 标记该函数已废弃但仍可用）；失败不重试；AKShare 上游函数未来可能移除，届时需替换来源。
5. 机构版 11 个新能力现状：真实源 **6/11**（lhbList、lhbDetail、youziSeats、dabanDaily、dabanLadder、bigOrderFlowFull）；仍 synthetic-only **5 个**（marketMood、newHigh、limitReason、tailChase、northboundSector）。
6. L2 bigOrder 契约 7 个：真实源 5（`bigOrder`、`bigOrderFlow`、`bigOrderRank` 同花顺；`bigOrderHistory` 东财降级；`bigOrderFlowFull` 腾讯派生），2 个仍 synthetic-only（`bigOrderQueue`、`bigOrderSplit`）；其中 `bigOrderFlow`/`bigOrderFlowFull` 的 `side` 分别为同花顺买盘/卖盘与腾讯买盘/卖盘/中性盘口径，不是四方向。
