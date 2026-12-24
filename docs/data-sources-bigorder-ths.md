# 同花顺大单追踪：bigOrderFlow / bigOrder 真实源（2026-12-24）

## 结论

`bigOrderFlow`（逐笔大单成交明细）与 `bigOrder`（分钟级大单净额，项目派生）从 **synthetic-only 升级为 AKShare 真实源**：经 `scripts/akshare_bridge.py` 白名单 action `big_deal_ths` 调用 AKShare 1.20.81 的 `stock_fund_flow_big_deal_ths()`（同花顺「大单追踪」，`https://data.10jqka.com.cn/funds/ddzz`，公开页面、无 API Key、无需申请）。catalog 能力数仍为 **116**；AKShare 声明能力 **106 → 108**；其余 4 个 L2 契约（`bigOrderQueue` / `bigOrderHistory` / `bigOrderSplit` / `bigOrderRank`）仍只有 synthetic 样例。

**重要边界**：同花顺大单追踪是公开页面的大单分档快照（最新约 5000 笔全市场大单），**不是交易所逐笔委托/逐笔成交，也不是 ashareapi 的 L2 官方数据**；本项目不宣称交易所或 L2 官方授权，数据仅用于本人非商业学术研究、本地缓存/归档、不公开不再分发（许可与数据声明见 `licenses/akshare/LICENSE.md`）。

## 来源与口径

`ak.stock_fund_flow_big_deal_ths()` 实测（2026-12-24 午间）返回 **5000 行 × 9 列**，覆盖约 `11:14:51 → 11:29:59` 的全市场大单（页面限制最多 100 页，无法回溯更早历史）：

| 源列 | 含义 | 单位/处理 |
|---|---|---|
| 成交时间 | 大单成交时刻 | `YYYY-MM-DD HH:MM:SS`（Asia/Shanghai） |
| 股票代码 | 6 位代码（源为 int，前导零丢失） | 补零到 6 位后按 `sh`/`sz`/`bj` 前缀归一（`sz002567`） |
| 股票简称 | 名称 | 不进入契约字段 |
| 成交价格 | 成交价 | 元 |
| 成交量 | 成交量 | 股（实测 21800 × 84.29 元 ≈ 183.77 万元，与成交额一致） |
| 成交额 | 成交金额 | **万元 → 元**（×10000，四舍五入到分） |
| 大单性质 | 买卖方向 | `买盘` / `卖盘`（实测仅这两类；源端口径，不改写为「主动买/被动买」） |
| 涨跌幅 / 涨跌额 | 行情列 | 不进入契约字段 |

映射规则（`src/akshare_provider.js` 的 `parseThsBigDealRows`）：

- 按契约主键 `code|time|price|volume` 去重（同一秒同价同量的多笔源端大单会合并为一条）；
- 按时间升序排序，`limit` 取**最新** N 条；
- 时间格式不合法、代码/价格/成交量/成交额缺失或非数值的行跳过；
- 未传 `code` 时不限代码（`data.code="all"`，多代码行各带自己的 `code`）。

## 能力

### bigOrderFlow（逐笔大单成交明细）

- 字段（与 catalog 一致）：`code, time, price, volume, amount, side`
- 参数：`code`（可选，如 `sz300308`，裸 6 位自动补前缀）、`limit`（1–5000，默认 200）
- 单位：`price=元, volume=股, amount=元`
- 语义：同花顺大单追踪最新快照中该代码的大单逐笔，按时间升序；若该代码不在最新 5000 笔快照内 → `NO_DATA`（不是故障，也不代表当天没有大单）。

### bigOrder（分钟级大单净额，派生）

- 字段（与 catalog 一致）：`code, time, net, buy, sell`
- 参数：`code`（默认 `sh600519`）、`limit`（窗口内分钟数上限，1–240）
- 派生公式（**项目派生值，不是源直接提供**）：
  - 按分钟聚合该代码的大单成交额：`buy = Σ 大单性质=买盘 的成交额（元）`，`sell = Σ 大单性质=卖盘 的成交额（元）`；
  - `net = buy − sell`（元，四舍五入到分）；
  - `time` 为 `YYYY-MM-DD HH:MM`（Asia/Shanghai）。
- **限制**：只覆盖同花顺大单追踪快照（最新约 5000 笔全市场大单）内的时间窗口（午间实测约 10–15 分钟、3 个分钟桶），**不是全天全量分钟序列**；meta.disclaimer 显式标注。需要全天分钟级主力/超大单净额时，优先使用已有的 `fundFlowMinute`（东财 push2，用户 2026-12-23 已确认）。

## 变更清单

- `scripts/akshare_bridge.py`：新增白名单 action `big_deal_ths`（`call_big_deal_ths` → `ak.stock_fund_flow_big_deal_ths()`）；不属于东财作用域，沿用统一串行队列与最小间隔（不绕过源端限流）。
- `src/akshare_provider.js`：`CAPABILITIES` 增加 `bigOrder`、`bigOrderFlow`；新增 `parseThsBigDealRows`、`_bigDealSnapshot`、`_fetchBigOrderFlow`、`_fetchBigOrder`。
- `config/data_sources.json`：`akshare.capabilities` 增加 `bigOrder`、`bigOrderFlow`。
- `config/source_policy.json`：`order.bigOrderFlow=["akshare"]`、`order.bigOrder=["akshare"]`（单源，不配置 crosscheck）。
- `config/realtime_policy.json`：`bigOrderFlow`（ttl 15s / stale 120s，params `{code:"sz300308", limit:200}`）与 `bigOrder`（ttl 15s / stale 120s，params `{code:"sz300308"}`）。
- `test/big_order_ths.test.js`：4 项（映射/单位/去重/limit；NO_DATA/INVALID_PARAM；派生分钟聚合；策略与能力声明）。
- `docs/api/*`、`docs/data-dictionary.*`：已通过 `npm run api:docs`、`npm run data:docs` 重新生成。
- 顺带修复：`src/imf_provider.js` 的 `IMFProvider` 未继承 `DataProvider`，导致 `provider_loader` 加载全部已启用源时 `fetch`/`aggregate` CLI 报 `PROVIDER_LOAD_FAILED: imf: Provider 必须继承 DataProvider`；已改为 `extends DataProvider` 并在 `test/imf_provider.test.js` 增加加载器门禁回归测试（`loadConfiguredProviders().ok === true`）。

## 实测证据（2026-12-24 12:20–12:24，本机，午间休市快照）

- 只读 CLI：`node tools/academic_data_ops.js fetch bigOrderFlow --params '{"code":"sz300308","limit":5}' --json` → `ok=true` / `source=akshare` / 5 行 / `meta.data_status=open-licensed`（13.5s，含同花顺 100 页串行抓取）；样本行：
  `{"code":"sz300308","time":"2026-12-24 11:29:49","price":373.18,"volume":2300,"amount":858700,"side":"买盘"}`、`…11:29:58… volume 2500 amount 933000`。
- 只读 CLI：`node tools/academic_data_ops.js fetch bigOrder --params '{"code":"sh600519"}' --json` → `ok=true` / 3 分钟桶（10.2s）：
  `11:17 net=-1068300 buy=0 sell=1068300`；`11:18 net=-5652200 buy=1680300 sell=7332500`；`11:27 net=-3203500 buy=0 sell=3203500`。
- 归档（仅经 CLI）：`aggregate bigOrderFlow --source akshare --params '{"code":"sz300308","limit":5}'` → `bigOrderFlow/2026-12-24.jsonl` 5 条，batch `batch-20261224T042405199Z-939436d6`；`aggregate bigOrder --source akshare --params '{"code":"sh600519"}'` → `bigOrder/2026-12-24.jsonl` 3 条，batch `batch-20261224T042414993Z-0ca49edb`。
- `node tools/academic_data_ops.js check --json`：exit 0，`ok=true`，archive `capabilities=92, files=118, parsed=9835, schema_v2=9782, legacy=53, duplicate_snapshots=2722, errors=0`；provider checks **116**（`bigOrder` / `bigOrderFlow` ok=true, fields_match=true）。
- `npm test`：**470/470 通过**；`npm run api:docs:check`、`npm run data:docs:check` 均 exit 0。

## 未完成 / 限制

1. `bigOrderQueue`（挂单撤单队列）、`bigOrderHistory`（100 日历史大单）、`bigOrderSplit`（主动/被动四分解）、`bigOrderRank`（全市场主力净额榜）仍只有 synthetic 样例；同花顺大单追踪不提供这些字段（无委托队列、无四方向拆分、无逐日历史），需另找合规公开源。
2. 同花顺大单追踪只保留最新约 5000 笔全市场快照，**无法回溯**；`bigOrder` 只覆盖快照窗口内分钟桶、不是全天全量序列。
3. 口径差异：同花顺为「买盘/卖盘」大单分档，ashareapi `big-order-flow` 为「主动买/被动买/主动卖/被动卖」四方向；不可直接逐字段等同。
4. 本机 8787 数据 API 进程（PID 6292，`--require-key --port 8787`）仍运行旧代码，新加的 realtime 能力需重启该进程后才会通过 HTTP 暴露（未在本轮重启，避免中断正在使用的密钥门禁服务）。
5. 尚未接入 DSH 展示层（本轮只完成 academic-research 数据源/能力/归档/文档/测试）。
