# 同花顺大单追踪 / 个股资金流：bigOrderFlow / bigOrder / bigOrderRank 真实源（2026-12-24）

## 结论

`bigOrderFlow`（逐笔大单成交明细）、`bigOrder`（分钟级大单净额，项目派生）、`bigOrderRank`（全市场净额排行，项目按净额重排）、`bigOrderHistory`（逐日大单净额，东财降级源）从 **synthetic-only 升级为真实源**，均经 `scripts/akshare_bridge.py` 白名单 action 调用 AKShare 1.20.81 的公开数据接口（无 API Key、无需申请）：

| 能力 | bridge action | AKShare 函数 | 源 |
|---|---|---|---|
| `bigOrderFlow` | `big_deal_ths` | `stock_fund_flow_big_deal_ths()` | 同花顺大单追踪 `https://data.10jqka.com.cn/funds/ddzz` |
| `bigOrder` | `big_deal_ths`（同上，按分钟聚合） | `stock_fund_flow_big_deal_ths()` | 同上（派生） |
| `bigOrderRank` | `fund_flow_individual_ths` | `stock_fund_flow_individual_ths(symbol="即时")` | 同花顺个股资金流 `https://data.10jqka.com.cn/funds/ggzjl/` |
| `bigOrderHistory` | `fund_flow_individual`（已有 action，与 `fundFlow` 共用） | `stock_fund_flow_individual_hist_em(symbol, market)` | 东方财富历史个股资金流（datacenter 接口，受东财作用域限流冷却约束） |

catalog 能力数仍为 **116**；AKShare 声明能力 **106 → 110**；剩余 2 个 L2 契约（`bigOrderQueue` / `bigOrderSplit`）仍只有 synthetic 样例。

**重要边界**：同花顺大单追踪是公开页面的大单分档快照（最新约 5000 笔全市场大单），个股资金流是约 5200 只沪深京个股的即时快照；二者**都不是交易所逐笔委托/逐笔成交，也不是 ashareapi 的 L2 官方数据**。本项目不宣称交易所或 L2 官方授权，数据仅用于本人非商业学术研究、本地缓存/归档、不公开不再分发（许可与数据声明见 `licenses/akshare/LICENSE.md`）。

## 来源与口径三：东财历史个股资金流（bigOrderHistory，降级实现）

- 复用已有 `fundFlow` 能力的 bridge action `fund_flow_individual`（`ak.stock_fund_flow_individual_hist_em(symbol, market)`，属东财作用域，沿用桥接的东财串行/冷却约束；冷却期内返回 `AKSHARE_RATE_LIMITED`，不重试、不绕过限流）。
- **只映射 `net`**：源列「大单净流入-净额」（元，正=净流入，负=净流出）→ `net`；`buy` / `sell` 源端不提供 → `null`（降级字段，与 BaoStock 降级备份的处理一致）。
- 字段（与 catalog 一致）：`code, date, net, buy, sell`；`date` 为 `YYYY-MM-DD`；按日期**倒序**（最新在前），`limit` 取最近 N 个交易日（1–100，默认 100）；按日期去重，无效日期或 `大单净流入-净额` 为空的行跳过。
- 口径警示：东财「大单净流入-净额」按东财单笔金额分档口径统计，与 ashareapi L2 历史大单净额（逐笔大单口径）可能不同，不可直接横比；meta.disclaimer 显式标注。

## 来源与口径一：同花顺大单追踪（bigOrderFlow / bigOrder）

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

## 来源与口径二：同花顺个股资金流（bigOrderRank）

`ak.stock_fund_flow_individual_ths(symbol="即时")` 实测（2026-12-24 午间）返回 **5213 行 × 10 列**（沪深京全市场）：

| 源列 | 含义 | 处理 |
|---|---|---|
| 股票代码 | 6 位代码 | 补零、前缀归一 `sh`/`sz`/`bj`，按 code 去重 |
| 股票简称 | 名称 | → `name` |
| 流入资金 | 同花顺口径流入资金（字符串，如 `10.59亿`、`3745.79万`） | 解析为元 → `buy` |
| 流出资金 | 同花顺口径流出资金 | 解析为元 → `sell` |
| 净额 | 同花顺口径净额（`流入−流出`，源自身可能因亿/万 2 位小数舍入有 ±百元级差） | 解析为元 → `net` |
| 最新价 / 涨跌幅 / 换手率 / 成交额 / 序号 | 行情与源排序 | 不进入契约字段 |

`bigOrderRank`（全市场净额排行，派生）：

- 字段（与 catalog 一致）：`date, rank, code, name, net, buy, sell`
- 参数：`limit`（1–6000，默认 100）、`sort`（`net_in` 净额降序默认 / `net_out` 净额升序）
- 源端按「涨跌幅」排序（序号为源序号），本项目**按 `net` 重排并重新生成 `rank`**（1 起）；`data.universe` 为有效去重后的全市场数量（实测 5213）。
- `date` 为**抓取时刻的北京时间日期**（源不返回交易日）；`net/buy/sell` 单位元，由源端「亿/万」字符串换算（2 位小数精度，`buy−sell` 与 `net` 可能有舍入差）。
- **口径警示**：同花顺个股资金流的「流入资金/流出资金/净额」是**同花顺自身口径**，不是东财 f62「主力净额」口径，也不等同于 ashareapi `/v1/bigorder-rank` 的 `main_buy/main_sell/main_net`，不可直接横比。

## 变更清单

- `scripts/akshare_bridge.py`：新增白名单 action `big_deal_ths`（`call_big_deal_ths` → `ak.stock_fund_flow_big_deal_ths()`）与 `fund_flow_individual_ths`（`call_fund_flow_individual_ths` → `ak.stock_fund_flow_individual_ths(symbol=...)`，仅允许 即时/3日排行/5日排行/10日排行/20日排行）；均不属于东财作用域，沿用统一串行队列与最小间隔（不绕过源端限流）。
- `src/akshare_provider.js`：`CAPABILITIES` 增加 `bigOrder`、`bigOrderFlow`、`bigOrderRank`、`bigOrderHistory`；新增 `parseThsBigDealRows`、`parseCnAmount`、`_bigDealSnapshot`、`_fetchBigOrderFlow`、`_fetchBigOrder`、`_fetchBigOrderRank`、`_fetchBigOrderHistory`。
- `config/data_sources.json`：`akshare.capabilities` 增加 `bigOrder`、`bigOrderFlow`、`bigOrderRank`、`bigOrderHistory`。
- `config/source_policy.json`：`order.bigOrderFlow=["akshare"]`、`order.bigOrder=["akshare"]`、`order.bigOrderRank=["akshare"]`、`order.bigOrderHistory=["akshare"]`（单源，不配置 crosscheck）。
- `config/realtime_policy.json`：`bigOrderFlow`（ttl 15s / stale 120s，params `{code:"sz300308", limit:200}`）、`bigOrder`（ttl 15s / stale 120s，params `{code:"sz300308"}`）、`bigOrderRank`（ttl 30s / stale 300s，params `{limit:100}`）、`bigOrderHistory`（ttl 60s / stale 600s，params `{code:"sh600519", limit:100}`）。
- `test/big_order_ths.test.js`：6 项（映射/单位/去重/limit；NO_DATA/INVALID_PARAM；派生分钟聚合；bigOrderRank 排序/单位解析/日期/sort 参数；bigOrderHistory 降级映射；策略与能力声明）。
- `docs/api/*`、`docs/data-dictionary.*`：已通过 `npm run api:docs`、`npm run data:docs` 重新生成。
- 顺带修复（上一轮提交）：`src/imf_provider.js` 的 `IMFProvider` 未继承 `DataProvider`，导致 `provider_loader` 加载全部已启用源时 `fetch`/`aggregate` CLI 报 `PROVIDER_LOAD_FAILED: imf: Provider 必须继承 DataProvider`；已改为 `extends DataProvider` 并在 `test/imf_provider.test.js` 增加加载器门禁回归测试（`loadConfiguredProviders().ok === true`）。

## 实测证据（2026-12-24 12:20–12:33，本机，午间休市快照）

- 只读 CLI：`node tools/academic_data_ops.js fetch bigOrderFlow --params '{"code":"sz300308","limit":5}' --json` → `ok=true` / `source=akshare` / 5 行 / `meta.data_status=open-licensed`（13.5s，含同花顺 100 页串行抓取）；样本行：
  `{"code":"sz300308","time":"2026-12-24 11:29:49","price":373.18,"volume":2300,"amount":858700,"side":"买盘"}`、`…11:29:58… volume 2500 amount 933000`。
- 只读 CLI：`node tools/academic_data_ops.js fetch bigOrder --params '{"code":"sh600519"}' --json` → `ok=true` / 3 分钟桶（10.2s）：
  `11:17 net=-1068300 buy=0 sell=1068300`；`11:18 net=-5652200 buy=1680300 sell=7332500`；`11:27 net=-3203500 buy=0 sell=3203500`。
- 只读 CLI：`node tools/academic_data_ops.js fetch bigOrderRank --params '{"limit":5}' --json` → `ok=true` / `source=akshare` / `date=2026-12-24` / `universe=5213` / 5 行（11.3s）；前 5：
  `#1 sz002050 三花智控 net=805000000 buy=2032000000 sell=1227000000`；`#2 sh688017 绿的谐波 net=695000000`；`#3 sh688836 宇树科技 net=650000000`；`#4 sh603360 ST百傲 net=544000000`；`#5 sh601360 三六零 net=507000000`。
- 归档（仅经 CLI）：`aggregate bigOrderFlow --source akshare --params '{"code":"sz300308","limit":5}'` → `bigOrderFlow/2026-12-24.jsonl` 5 条，batch `batch-20261224T042405199Z-939436d6`；`aggregate bigOrder --source akshare --params '{"code":"sh600519"}'` → `bigOrder/2026-12-24.jsonl` 3 条，batch `batch-20261224T042414993Z-0ca49edb`；`aggregate bigOrderRank --source akshare --params '{"limit":10}'` → `bigOrderRank/2026-12-24.jsonl` 10 条，batch `batch-20261224T043236573Z-57145d30`。
- `node tools/academic_data_ops.js check --json`：exit 0，`ok=true`，archive `capabilities=93, files=119, manifest_records=9845, parsed_records=9845, schema_v2=9792, legacy=53, duplicate_snapshots=2722, errors=0`；provider checks **116**。
- `npm test`：**471/471 通过**；`npm run api:docs:check`、`npm run data:docs:check` 均 exit 0。

### 第 3 轮补充：bigOrderHistory（东财降级源）

- 实网（2026-12-24 12:41:04，冷却到期后单次尝试）：`node tools/academic_data_ops.js fetch bigOrderHistory --params '{"code":"sh600519","limit":5}' --json` → `ok=false` / `ALL_SOURCES_FAILED akshare:AKSHARE_RATE_LIMITED`；错误明细 `Push2RateLimitError: 东方财富 push2 行情服务器断开了连接…当前 IP 被临时限流`，桥接已进入 eastmoney 冷却（约 300s，至 12:46:05），按源提示**停止重试**。因此本轮**未取得 bigOrderHistory 实网行、未写入其归档**；`stock_fund_flow_individual_hist_em` 的列名映射与已在线运行的 `fundFlow` 能力（`_fetchFundFlow`）共用同一 action 与同一列「大单净流入-净额」，并由 6 项 mock 单测锁定。
- `npm test`：**472/472 通过**（新增 bigOrderHistory 1 项）。
- 第 4 轮复验（2026-12-24 12:46:07，冷却到期后单次尝试）：仍 `ALL_SOURCES_FAILED akshare:AKSHARE_RATE_LIMITED`（`Push2RateLimitError`，桥接新冷却约 300s 至 12:51:08）；按源端提示“反复触发可能需 40 分钟以上”，停止继续重试，待更长时间窗口再复验。
- 第 5 轮复验（2026-12-24 12:57:33，距上次约 11 分钟）：仍 `AKSHARE_RATE_LIMITED`（`Push2RateLimitError`，新冷却至约 13:02:35）。按源端提示，暂停东财探测至少约 40 分钟（约 13:40 后再单次复验）；期间不再调用任何东财作用域 action。

## 未完成 / 限制

1. `bigOrderQueue`（挂单撤单队列）、`bigOrderSplit`（主动/被动四分解）仍只有 synthetic 样例；同花顺大单追踪/个股资金流与东财历史个股资金流均不提供委托队列或四方向拆分字段，需另找合规公开源。
1.1 `bigOrderHistory` 为降级实现：仅 `net=东财「大单净流入-净额」` 有值，`buy` / `sell` 为 `null`；口径与 ashareapi L2 历史大单净额可能不同；东财 datacenter 接口受 IP 限流影响，冷却期间（`AKSHARE_RATE_LIMITED`）不会返回数据，桥接不重试、不绕过限流。
2. 同花顺大单追踪只保留最新约 5000 笔全市场快照，**无法回溯**；`bigOrder` 只覆盖快照窗口内分钟桶、不是全天全量序列。
3. 口径差异：同花顺大单为「买盘/卖盘」分档（ashareapi 为「主动买/被动买/主动卖/被动卖」四方向）；同花顺个股资金流「净额」不等于东财「主力净额」。均不可直接逐字段等同。
4. `bigOrderRank` 的 `date` 为抓取时刻北京时间日期（源不返回交易日），非交易日/盘前运行时可能标成当天而非最近交易日；`net/buy/sell` 受源端亿/万 2 位小数字符串精度限制。
5. 本机 8787 数据 API 进程（PID 6292，`--require-key --port 8787`）仍运行旧代码，新加的 realtime 能力需重启该进程后才会通过 HTTP 暴露（未在本轮重启，避免中断正在使用的密钥门禁服务）。
6. 尚未接入 DSH 展示层（本轮只完成 academic-research 数据源/能力/归档/文档/测试）。

### 第 8 轮实网复验成功（2026-12-24 13:41:30）

- 12:57:33 触发限流后，按源端提示等待约 44 分钟（桥接冷却 12:51:08 已过，仍刻意等到 13:41:30）后单次执行 `fetch bigOrderHistory --params '{"code":"sh600519","limit":5}' --json` → `ok=true` / source=akshare / 5 行 / 1.51s：
  - 2026-12-23 net=265207472
  - 2026-12-22 net=208204736
  - 2026-12-21 net=130758384
  - 2026-12-18 net=-148344848
  - 2026-12-17 net=-167061728
  - `buy`/`sell` 均为 null（降级字段，符合设计）
- 归档：`aggregate bigOrderHistory --source akshare --params '{"code":"sh600519","limit":5}'` → ok=true / records=5 / conflicts=0 / file `bigOrderHistory/2026-12-24.jsonl` / batch `batch-20261224T054146663Z-6152a53b`。
- 此前“实网待复验/无归档记录”的表述以本节为准（已解决）；东财接口在等待足够长时间后恢复，验证了“不短间隔重试、不绕过限流”的策略有效。
