# 本地派生能力核实 · 全量扫描与归档覆盖率实测（2026-12-21）

> **任务来源**：`docs/outside-list-source-evaluation-20261221.md` 建议路径 2——「用已归档 `kline`/`quote`/`finance` 本地计算，消除单点且零许可风险」。
> **上一轮结论**：`docs/derived-capability-localization-20261221.md` 核实 9 个「计算型」候选，结论 0 个立即可做，并遗留两项待评估：`highLowStats` 的归档前置条件、`marketActivity` 的派生彻底性。
> **本轮方法**：① 系统扫描全部 78 个单源能力的真实上游依赖（不只 9 个候选）；② 实测归档行数；③ 实测备用源复权口径与历史深度。**全部只读，未改源码/配置/归档。**

## 0. 结论先行

| 问题 | 核实结果 |
|---|---|
| 78 个单源能力里有多少能本地派生？ | **1 个**——只有 `technical` 是纯派生；其余 77 个均为外部源不可派生 |
| `highLowStats` 归档前置条件满足吗？ | ❌ 不满足：`kline` 仅 30 行（2 天），需约 660,000 行（5500 只 × 120 日） |
| `marketActivity` 派生彻底吗？ | ❌ 不彻底：`aShareSpot` 仅 51 行，且子字段依赖同为单源的涨停池 |
| 有没有新发现的可修单点？ | ✅ 有——`technical` 默认**取不到数**（无 order），且输入绕过 kline 三源容灾链 |

**总判定：路径 2 能消除的单点，实际只有 `technical` 的 1 个；其修复已完成（见 §6.2/6.3）——baostock 作备源、两源共用计算模块，故障注入实测自动切换成功。**

## 1. 全 78 单源能力系统扫描

方法：静态提取 `src/akshare_provider.js` 中每个能力的 `_fetch*` 实现，识别其真实上游（`action:` bridge 调用 / `_history()` / 纯本地计算）。

| 类别 | 数量 | 能力 | 能否本地派生 |
|---|---|---|---|
| **纯本地派生** | 1 | `technical` | ✅ 输入仅 kline，57 字段本地计算 |
| **部分本地（仍调外部源）** | 2 | `financeSheet`（调 THS 三大报表）、`equityBondSpread`（调乐咕） | ❌ 本地只做字段重排/去重，数据源仍是外部 |
| **纯外部源** | 75 | 其余全部（hot/fundFlow/limitUp/lhb*/northbound*/fund*/esg/... 等） | ❌ bridge action 返回独家数据，无本地计算 |

关键更正：`financeSheet` 和 `equityBondSpread` 在静态扫描里被标为 LOCAL，但读实现确认——`financeSheet` 调 `balance_sheet_ths`/`cash_flow_sheet_ths`，`equityBondSpread` 调 `equity_bond_spread`（乐咕自有口径），本地部分只是字段映射与去重，**不是从已归档数据派生**。

**结论：78 个单源能力里，真正能本地派生的只有 `technical` 一个。**

## 2. 归档覆盖率实测（回答上轮遗留问题）

实测 `data/` 归档行数（排除表头）：

| 能力 | 归档文件数 | 行数 | 派生所需规模 | 判定 |
|---|---|---|---|---|
| `kline` | 2 | **30** | 250 日均线需 ≥250 行/股 | ❌ 远不足 |
| `quote` | 3 | 114 | 全市场快照需 ~5500 行/日 | ❌ 远不足 |
| `aShareSpot` | 2 | **51** | 全市场快照需 ~5500 行/日 | ❌ 远不足 |
| `finance` | 3 | 284 | — | ❌ 非全市场 |

### 2.1 `highLowStats` 不可派生

- 需求：对 all/sz50/hs300/zz500 每个 universe 的每只股票，取近 20/60/120 交易日判断新高新低，再统计家数。
- 实测缺口：需约 5500 只 × 120 日 ≈ **660,000 行**日线归档，当前仅 30 行，覆盖率 **0.005%**。
- 结论：前置条件不成立。本地派生会产生错误结果（覆盖率极低），比保留单源更危险。

### 2.2 `marketActivity` 派生不彻底

- 可派生部分：涨/跌/平家数（需全市场 `aShareSpot` 快照，当前 51 行，不足）。
- 不可派生部分：`real_limit_up_count`（真实涨停，排除一字/新股）、`st_limit_up_count` 依赖涨停池口径，而 `limitUp`/`limitDown` 本身也是 akshare 单源。
- 结论：即使归档补齐，派生后仍有子字段依赖其他单源能力，消除单点不彻底。

## 3. 关键发现：`technical` 的结构性单点

这是本轮最有价值的发现——`technical` 虽是本地派生，但存在两个问题：

### 3.1 默认取不到数（NO_ROUTING_POLICY）

实测：

```
$ node tools/academic_data_ops.js fetch technical --params '{"code":"sh600519","limit":3}'
fetch technical：失败 NO_ROUTING_POLICY 未为 technical 配置候选源顺序...
$ node tools/academic_data_ops.js fetch technical --sources akshare --params '...'
fetch technical：成功，实际来源 akshare
```

`config/source_policy.json` 的 `order` 未配 `technical`，导致默认路由失败。这是一个**配置遗漏**，可零风险修复（加 `order.technical=["akshare"]`）。

### 3.2 输入绕过 kline 三源容灾链

`_fetchTechnical()` 直接调自身的 `_history()` → `hist_tx`（akshare 腾讯源），**不走** `kline` 已有的 `["akshare","akshare_sina","baostock"]` 三源链。因此即使 kline 有备份，akshare 挂掉时 technical 仍会挂。

这是「本地派生但输入单源」的结构性单点——正是零许可成本可修的那类。

### 3.3 但修复有硬约束（实测）

要把 technical 输入切到 kline 多源链，需满足：technical 需要约 430 天 qfq 历史（250 日均线 + 缓冲），实测各源：

| 源 | qfq 支持 | count=300 实测 | 能否作 technical 输入 |
|---|---|---|---|
| `akshare` | ✅ adjust=qfq | 300 行（2025-09-22 ~ 2026-12-18） | ✅ 满足 |
| `akshare_sina` | ✅ adjust=qfq | **上限 100 行**（接口 clamp 1-100） | ❌ 不足 250 日均线 |
| `baostock` | ✅ adjustflag=2 前复权 | provider 上限 100 行；bridge 底层实测 2 年 **718 行**（见 §6.2） | ⚠️ 深度足够但需正确 Python + 底层取数路径 |

**核实时的结论**（§6.2 已更新）：`akshare_sina` 行数上限不够；`baostock` 当时因默认 Python 缺模块未测通——**后续排查确认是环境变量问题，深度实测充足（718 行）**，障碍已解除。

## 4. 逐能力最终判定

| 能力 | 派生可行性 | 原因 |
|---|---|---|
| `technical` | ✅ 可（有前置条件） | 已本地派生，但无 order + 输入单源；修备用源需先解 akshare_sina 上限与 baostock 环境 |
| `highLowStats` | ❌ 归档不足 | 需 66 万行，实际 30 行 |
| `marketActivity` | ❌ 不彻底 + 归档不足 | 子字段依赖单源涨停池；快照仅 51 行 |
| `equityBondSpread` | ❌ 口径独家 | 乐咕自有口径，自建会与源方系统性不一致 |
| `buffettIndex` | ❌ 不可 | 需 GDP 序列，本项目 macro 无逐日 GDP |
| `marketValuation`/`indexPe`/`indexPb`/`marketPb`/`marketDividendYield` | ❌ 不可 | 需全市场个股 PE/PB 中位数/等权 + 分位，归档无此数据 |
| `industryPe` | ❌ 不可 | 巨潮独家行业分类与口径 |
| `financeSheet`/其余 75 个 | ❌ 不可 | 外部源独家数据，无本地计算基础 |

## 5. 建议（按优先级）

| 优先级 | 动作 | 风险 | 收益 |
|---|---|---|---|
| **1** ✅已完成 | 给 `technical` 配 `order.technical=["akshare"]`，修默认取不到数 | 零 | 恢复默认可用 |
| **2** ✅已完成 | baostock 备源接入（历史深度实测 718 行）+ 共享计算模块 + order 扩为 `[akshare,baostock]` | 低 | 真正消除 technical 单点 |
| 3 | 放弃 `highLowStats`/`marketActivity` 本地派生（归档前置条件不成立） | — | 避免引入错误数据 |
| 4 | 放弃其余 76 个的本地派生尝试（源方独家口径） | — | 避免口径混乱 |

## 6. 执行记录

### 6.1 第 1 步（已完成）：给 `technical` 补 order

- 改动：`config/source_policy.json` 的 `order` 在 `kline` 之后插入 `"technical": ["akshare"]`（21 → 22 能力）。
- 验证（修复前 → 修复后）：默认 `fetch technical`（不传 `--sources`）由 `NO_ROUTING_POLICY` 失败 → `ok=true, source=akshare, rows=5`，attempts 记录正常。
- 回归：相关测试 37 项全过；全量 415 项 408 通过 / 2 失败 / 5 取消，失败项经 `git stash` 回退配置对照**与基线完全一致**（admin 既有 2 项 + realtime 5 取消），本轮无新增失败。
- 未改源码/契约/归档，未新增数据源。

### 6.2 第 2 步前置排查（已完成）：baostock 环境与历史深度

**环境问题已定位并解决**：不是源不可用，是 Python 路径配置。默认 `python`（3.13.12）无 baostock；`/c/Python314/python`（3.14.2）装有 baostock 00.9.30。bridge 支持 `BAOSTOCK_PYTHON` 环境变量指定，实测指定后取数成功。

| 实测项 | 结果 |
|---|---|
| provider `fetch kline --sources baostock`（count=100） | ✅ ok，100 行，adj=qfq，2026-07-24 ~ 12-18 |
| bridge 底层 `kline_history` 430 天（2025-08-01 ~ 12-18） | ✅ **336 行** |
| bridge 底层 `kline_history` 2 年（2024-01-01 ~ 12-18） | ✅ **718 行**（2024-01-02 起），字段完整 |
| 718 行喂 `computeTechnicalRows` | ✅ 产出 718 行 × 57 字段，`ma250` 非空 |
| volume 单位口径 | ✅ provider 已 /100 对齐 akshare（33470.04 手 vs akshare 33470 手） |

**关键结论**：baostock 历史深度（718 行）**充足**，足以支撑 technical 的 250 日均线。§3.3 中"baostock 环境不可用"的障碍已解除。

**剩余约束**：
1. `baostock` provider 的 kline `count` 上限也是 100（`clampInt(p.count,1,100,5)`），与 `akshare_sina` 相同。切换 technical 输入时不能简单走 provider 的 kline 输出（会被截到 100 行），须走 bridge 底层 `kline_history` 或专门放宽 technical 用的历史深度。
2. `akshare_sina` 行数上限 100 的约束不变，仍不适合做 technical 输入。
3. 环境依赖：生产环境需确保 `BAOSTOCK_PYTHON` 指向装了 baostock 的 Python，否则切换后 technical 会用不了该源。

### 6.3 第 2 步（已完成）：technical 输入层多源化

**实现**（用户确认方案后执行）：

1. **抽取共享计算模块** `src/technical_calc.js`：`computeTechnicalRows` 及其依赖的纯函数（`num`/`round6`/`meanSlice`/`emaSeries`）+ 字段/单位/公式常量（`TECHNICAL_FIELDS`/`TECHNICAL_UNITS`/`TECHNICAL_FORMULA`）。akshare provider 删除本地副本改为 require，保持导出兼容。
   - 验证：同一份 320 行 K 线喂原函数与共享模块，**逐位差异 = 0**。
2. **baostock provider 新增 `technical` 能力**：`_fetchTechnical()` 用 `_dailyRows(code, start, end, "2")` 走 bridge 底层 `kline_history` 取约 430 天 qfq 日线（**不受 kline 能力 count=100 上限约束**），喂共享 `computeTechnicalRows`，输出字段/单位/公式与 akshare 逐项一致；disclaimer 注明 BaoStock 来源 + 本地派生。
3. **配置**：`config/data_sources.json` baostock capabilities 12 → 13；`config/source_policy.json` `order.technical` = `["akshare", "baostock"]`。
4. **测试**：新增 `test/technical_derived.test.js` 5 项（共享模块完整性、bridge 底层取数不受 count 限制、两源逐位一致、akshare 失败切 baostock、默认命中主源）；同步更新 4 处硬编码能力清单断言（sources/baostock/3 个 baostock 错误映射测试改探针为 `fundFlow`）；重新生成 API 文档与数据字典。

**端到端验证（真实取数）**：

| 场景 | 结果 |
|---|---|
| 默认 `fetch technical`（不传 sources） | ✅ `source=akshare`，5 行，`ma250=1322.87` |
| 故障注入 `--sources ghost_source,baostock` | ✅ 跳过幽灵源，自动切 `baostock`，5 行，`ma250=1323.50`，attempts 记录完整 |
| 两源同日对比（2026-12-14） | close 差 0.47 元（0.03%），ma5 差 0.24 元——前复权基准日差异，口径基本可比，适合作容灾 |

**回归**：新测试 5 项全过；全量 420 项 412 通过 / 3 失败（admin 既有）/ 5 取消（realtime）；`git stash` 回退本轮已跟踪改动对照，失败项与基线一致，本轮无新增失败。

## 7. 合规声明

- 核实阶段未改任何源码/配置/契约；第 1 步补一条路由配置；第 2 步新增共享计算模块 + baostock 派生实现 + 配置扩展，**未引入新数据源、未抓取未授权数据、未写归档**。
- 派生计算不引入新许可风险；两源共用同一计算模块保证口径一致，disclaimer 已注明「本地派生、非源方直接提供、不保证与第三方终端逐位一致」。
- 环境依赖：`BAOSTOCK_PYTHON` 须指向装了 baostock 的 Python（本机 `/c/Python314/python`）；未装时该备源自动失败、不影响主源。
- 实测中 `baostock` 取数失败是环境缺模块（非源不可用），未做任何绕过或降级处理。

---

本报告仅供研究参考，不构成个人投资建议。
