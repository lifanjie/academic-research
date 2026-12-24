# 派生型能力本地化 · 可行性核实（2026-12-21）

> **本文档纠正 `docs/single-source-backup-mapping-20261221.md` 第 1 节 P1-C 中的一处错误分类。**
> 核实方法：读 `src/catalog.js` 能力契约 + `src/akshare_provider.js` 各 `_fetch*` 实现的真实上游依赖。
> 结论：**9 个"派生型"候选中，只有 1 个已经是本地派生，2 个有条件可派生，6 个根本不可派生。**

## 0. 先纠正上一轮的错误

上一轮我在映射表 P1-C 里写了「`technical`、`buffettIndex`、`equityBondSpread`、`marketValuation`、`indexPe`、`indexPb`、`industryPe`、`highLowStats`、`marketActivity` 等属派生/计算型，可在本地由已归档的 `kline`/`quote`/`finance` 记录计算得到」。

**这个判断是错的。** 我当时只看了能力名称和 domain，没有核对实现。核实后的事实：

| 能力 | 真实上游 | 能否本地派生 |
|---|---|---|
| `technical` | `this._history(code, start, end, "qfq")` → **仅 kline** | ✅ **已经是本地派生**（见下） |
| `buffettIndex` | `_bridge({action:"buffett_index"})` → 乐咕乐股 | ❌ 需 GDP 序列，非本项目已归档 |
| `equityBondSpread` | `_bridge({action:"equity_bond_spread"})` → 乐咕乐股 | ⚠️ 部分可派生 |
| `marketValuation` | `_bridge({action:"market_valuation"})` → 乐咕乐股 | ❌ 需全市场个股 PE 中位数/等权 + 历史分位 |
| `indexPe` | `_bridge({...})` → 乐咕乐股 | ❌ 需指数成分股 PE 加权/中位数 |
| `indexPb` | `_bridge({...})` → 乐咕乐股 | ❌ 同上 |
| `industryPe` | 巨潮 `stock_industry_pe_ratio_cninfo` | ❌ 巨潮独家行业口径 |
| `highLowStats` | `_bridge({...})` → 乐咕乐股 | ⚠️ 可派生但需全市场逐日归档 |
| `marketActivity` | `_bridge({action:"market_activity"})` → 乐咕乐股 | ⚠️ 部分可派生 |

## 1. `technical` —— 已经是本地派生，无需改动

`src/akshare_provider.js:2441` `_fetchTechnical(p)`：

```js
const history = (await this._history(code, startDate, endDate, "qfq"))
  .sort((a, b) => a.date.localeCompare(b.date));
const allRows = computeTechnicalRows(history);
```

- 唯一外部依赖是 `_history()`，即 **kline（前复权 qfq）**——而 `kline` 已有 **3 个真实源**（多源能力）。
- 全部 58 个字段由 `computeTechnicalRows()` 纯本地计算（MA/EMA/MACD/KDJ/RSI/BOLL/BIAS/WR/BBI/PSY/CCI/OBV/SAR/DMI/ADX/AR/BR/VR/TRIX/DPO/ENE/DMA + 筹码代理）。
- `catalog.js` 的 description 已明确写着：「**为项目派生计算，非数据源直接提供，不保证与第三方终端逐位一致**」。

**结论：`technical` 不应被计入"单源无备份"风险，它实际是 kline 的下游派生。** 上一轮把它列为"待本地化"是我的错误。

> 附带发现：`technical` 的 58 个字段中含 `chip_profit_rate` / `chip_avg_cost` / `chip_concentration_90` / `chip_concentration_70` 四个筹码字段，由 `chipProxy` 用成交量加权 + 半衰期衰减**近似**得出（provider 内注释为代理算法），并非真实筹码分布。这一点契约里没有写明，建议后续在 description 中补充「筹码字段为近似代理」。

## 2. 真正值得做的：只有 2 个，且都有前置条件

### 2.1 `highLowStats`（新高新低统计）—— 可派生，但需全市场逐日归档

- 字段：`universe, trade_date, close, high20/60/120, low20/60/120`
- 派生方式：对指定 universe（all/sz50/hs300/zz500）的每只股票，取近 20/60/120 交易日收盘价，判断是否创区间新高/新低，统计家数。
- **前置条件**：需要全市场（约 5500 只）**逐日**日线归档，且要能回溯到 120 个交易日前。核查当前归档规模是否支撑——若归档只有零散抽样，派生结果的覆盖率会远低于乐咕乐股原源。
- 口径风险：原源历史自 2024-11-26 起；本地派生若归档起点更晚，则历史区间会变短，需在契约中写明。

### 2.2 `marketActivity`（市场活跃度）—— 部分可派生

- 字段：`up_count, limit_up_count, real_limit_up_count, st_limit_up_count, down_count, limit_down_count, real_limit_down_count, st_limit_down_count, flat_count, suspension_count, activity_pct, up_ratio`
- 可派生部分：涨/跌/平家数可由全市场快照（`aShareSpot`）计算。
- **不可直接派生部分**：`real_limit_up_count`（真实涨停，排除一字/新股等）、`st_limit_up_count`（ST 涨停）依赖涨停池口径，需 `limitUp`/`limitDown` 配合；而这两个能力**本身也是 akshare 单源**，且 `marketActivity` 原源「不支持历史日期」，只有当日 15:00 快照。
- 结论：派生后仍有子字段依赖其他单源能力，**消除单点的效果不彻底**。

### 2.3 `equityBondSpread`（股债利差）—— 口径不可等价，不建议动

- 字段：`trade_date, hs300_index, equity_bond_spread, equity_bond_spread_ma`
- 虽然本项目已有 `chinaBondYield`（国债收益率）与 `indexConstituent`，理论上可算「指数 PE 倒数 − 10 年国债收益率」，但：
  - 原源的 `equity_bond_spread` 与 `equity_bond_spread_ma` 是**乐咕乐股自有口径**，其均线窗口、所用指数 PE 口径均未公开；
  - 自建口径会与原源数值不一致，若用于 `source_policy.json` 的 crosscheck 会产生系统性 discrepancy。
- 结论：**不建议本地化**。它属于"源方独家口径"，本就该保留外部源。

## 3. 明确不可派生的 5 个（保留外部源）

| 能力 | 不可派生的根本原因 |
|---|---|
| `buffettIndex` | 需 GDP 序列（乐咕乐股口径，亿元），本项目 macro 源无此逐日 GDP 序列 |
| `marketValuation` | 需全市场个股 PE 的**中位数与等权平均** + 全历史/近 10 年分位；须逐日全市场快照长期归档 |
| `indexPe` | 需指数成分股 PE 的加权/中位数/等权三种口径，乐咕乐股 12 指数专属 |
| `indexPb` | 同上（PB 口径） |
| `industryPe` | 巨潮行业分类 + 行业净利润/总市值加权，巨潮独家口径 |

这 5 个的共同点：**它们不是"计算"，而是"源方的独家统计口径"。** 本地重算得不到等价数值，强行派生只会制造口径混乱。

## 4. 修正后的结论

| 项 | 上一轮说法 | 核实后 |
|---|---|---|
| 可本地化能力数 | 9 个 | **实际 0 个立即可做**（`technical` 已派生；`highLowStats`/`marketActivity` 有前置条件） |
| `technical` 状态 | 列为待本地化 | **已是本地派生**，无需改动 |
| 建议 | 优先本地化 | **本地化路径收益远低于预期**，应调整优先级 |

## 5. 调整后的建议优先级

既然"零许可成本消除单点"这条路实际走不通，风险缓解应回到真正有效的方向：

| 优先级 | 动作 | 依据 |
|---|---|---|
| **1** | 推进 **nbs 接入**（用户已确认接受条款范围） | 唯一经用户授权可推进的官方源；`nbs` 覆盖 PMI/CPI/PPI/工业/社零/M2/GDP 等，可为 `macro` 增加一个**风控面完全独立**的官方源 |
| 2 | 扩 `baostock` / `easyquotation` 已有 open-licensed 源的能力覆盖（`stockList`、`minute` 实时口径） | 已有许可文件，无需新授权 |
| 3 | 为 sse/szse 申请书面许可或由用户给出合规判断 | 已有 TERMS.md，结论待授权 |
| 4 | 修正 `technical` 契约 description，补充筹码字段为近似代理 | 契约准确性 |
| 5 | 评估 `highLowStats` 本地派生的归档前置条件 | 需先查归档覆盖率 |

## 6. 合规红线

- 本文档为**可行性核实**，未改动任何源码与配置，未抓取任何数据。
- 派生计算不引入新许可风险，但**口径变更必须记入契约**——若未来真做 `highLowStats`/`marketActivity` 本地化，须同步更新 `src/catalog.js` 的 description，明确「本地派生、口径与原源差异」，不得静默替换。

---

本报告仅供研究参考，不构成个人投资建议。
