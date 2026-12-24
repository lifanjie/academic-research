# 停牌错位（长历史按日期对齐）影响面评估 · 第 70 轮（只读，尚未改代码）

> 用户 2026-12-20 选定「修停牌错位（长历史按日期对齐）」为下一阶段优先项。本文只做只读评估与设计建议，**尚未修改任何代码/数据**。

## 1. 现状（事实）

- **底座表示 = 位置对齐（每只自身最后 n 个交易日按位，不是日历对齐）**
  - `tools/academic_long_bars_build.js` 头注：与 `bars_fetch.pack()` 同口径「**位置对齐**：每只自身最后 n 行按位；不足 n 根前向补 null/0；`ld`=末行日期；位置对齐（停牌股的位置可能相对日历偏移，与现底座同样的约定）」。
  - `src/fetch/bars_fetch.js:208` `function pack(rows)` 是原生产者（每日 15:05 后写 `daily_bars_long.js` 与 `daily_bars.js`）；R68/R69 期间实测其输出：`[bars] 完成：成功 2607 只 …` → `daily_bars.js`（2649 只）、`daily_bars_long.js`（长历史 640 收盘 + 640 量）。
  - `DATES_LONG` = 最近 640 个真实交易日（升序），但**不是**每只股票的数组下标都对应 `DATES_LONG[i]`：停牌股缺行 → 其 640 行覆盖超过 640 个日历日。
- **消费方按「最后 real 行 = 连续 calendar 日（截至该股 ld）」换算日期**
  - `src/core/picks_load.js`：
    - `ctx.ymdOf(dayIdx)` = `cal[dayIdx]`（全局日历位置）；
    - `ctx.ymdOfCode(code, dayIdx)`（约 210–227 行）：`first`=首个非 null 下标、`real = b.c.length - first`、`end = calIndex[b.ld]`、`j = end - (real - 1) + k`（`k = dayIdx - first`）→ **假设该股最后 `real` 行是截至 ld 的连续交易日**。对停牌股该假设不成立 → 日期错位（PIT 财报窗口 `gradeAt`、`picks_factors`（第 242 行 `ctx.ymdOfCode(code, dayIdx)`）、`picks_run`/`news_measure` 的 `ymdOf(i)` 皆受影响）。
  - `src/core/backtest_core.js` 有「前瞻 null」逻辑；`src/core/picks_factors.js` 用 `ymdOfCode` 取 PIT `ymd`。
  - `src/fetch/cyq_fetch.js:356` `loadDailyCalendar()` 读 `daily_bars_long.js` 的 `DATES_LONG` 作为其自身（`cyq_bars_long.js`，与 DATES_LONG 按位对齐）的日历 —— cyq 数据是**另一套按日历对齐**的产物；`ymdOfCode` 的修正不能假设 cyq 也位置对齐。
  - 其它引用 `DATES_LONG` 的文件（grep）：`bars_fetch.js`(12)、`trading_days.js`(9)、`cyq_fetch.js`(9)、`picks_load.js`(6)、`intraday_repair.js`(4)、`picks_factors.js`(3)、`news_measure.js`(2)、`ai_api.js`(2)、`chain_steps.js`(2)、`gate_factor_candidates.js`(1)、`picks_build.js`(1)、`loop_observe.js`(1)、`picks_run.js`(1)。

## 2. 设计建议（方案 A：长历史数组按 DATES_LONG 日历对齐）

**新表示**：对每只股票，`c/v/o/h/l`（及 `y0/ld` 保持）长度 = `DATES_LONG.length`（640），下标 i ↔ `DATES_LONG[i]` 的交易日；停牌/无数据日 → `c/o/h/l = null`，`v = 0`（或 null，需与现有「前向补 null/0」约定统一：建议 c/o/h/l null、v 0，与现 pack 的新股前向补齐一致）；`ld` = 该股最后一个**有数据**的交易日；新股/不足 640 根 → 数组前面为 null（同现在的前向补齐）。

**必须同时改两个生产者为同一表示**（否则交易日 15:05–约 17:40 的中间态两种口径混用）：
1. `src/fetch/bars_fetch.js` 的 `pack(rows)`：rows 带日期 → 按日期映射到 `DATES_LONG` 下标（停牌日留空），而不是简单取最后 640 行按位。
2. `tools/academic_long_bars_build.js`：取其 rows（行内带 `date`；rows 缓存的 JSON 结构需确认含日期列）按 `DATES_LONG` 位置填充；`--dates-from rows` 的 DATES_LONG 本身不变（640 日）。
3. `src/fetch/cyq_fetch.js` 的 `DATES_LONG` 读取不变（它本来就按位对齐日历）；需确认 cyq 数据是否已有停牌日 null 对齐（其 `buildCalendar`/`cyq_bars_long` 是另一套，需读）。

**消费方改造（改为直接日历下标）**：
- `picks_load.js`：`ctx.ymdOfCode(code, dayIdx)` → `cal[dayIdx]`（等价于 `ymdOf`），删掉 `real/end/k/j` 的按行数换算；`ctx.ymdOf` 不变；
- `picks_factors.js:242` 仍调用 `ymdOfCode`（签名不变，行为修正）；
- `backtest_core.js` 前瞻 null：按日历对齐后 null 即停牌/无数据 → 需确保 lookahead 把 null 视为不可用（现有逻辑已处理 null？需读）；
- `picks_run.js`/`news_measure.js` 的 `ymdOf(i)` 不变；
- `ai_api.js` / `loop_observe.js` / `gate_factor_candidates.js` / `picks_build.js` 的 DATES_LONG 引用仅长度/元数据用途，需逐一读确认。

**兼容/回滚**：保持 `DAILY_BARS_LONG/BARS_META_LONG/DATES_LONG` 字段名与文件格式；`BARS_META_LONG` 可加 `align:"calendar"` 标记；新旧底座不混读（`ymdOfCode` 需能识别旧位置对齐数据？建议切换日双写/一次性重建，且 `picks_load` 检测 `meta.align` 决定用新/旧换算）。备份：切换前 `D:\dsh\backups\academic-switch-20261220-181817\daily_bars_long.orig.js` 及 R66 中间态。

**测试影响（需先基线）**：`test_cyq`、`test_backtest_panel`、`test_picks_frozen`、`test_picks_*`（`test_picks` 卡点已知）、`test_academic_long_bars_build`（28 项全等/位置断言需改）、`test_academic_long_bars_fetch`（31/33 项中含「eq640」等形状断言）、`test_loop_*`（日历/products 数）。预计多套断言要按新表示更新（合法口径变更），并重跑 18 套回归。

## 3. 风险
- 高：改动碰 picks/backtest 核心日期换算；`test_picks` 当前卡在 `packOnce`（R52–54：可复现卡死，未裁定）→ picks 回归不能全跑，需以 `test_backtest_panel`/`test_picks_frozen`/`test_cyq` 等替代，并说明。
- 需要重建一次全量底座（acadlong 约 2–2.4h）并同时让 bars_fetch 的当日输出按新表示（否则午间窗口混用）。
- 建议在非交易日或收盘后做；先改 builder + bars_fetch + 单元测试（不碰生产数据），再一次性重建+切换，最后改消费者（或先双读兼容）。

## 4. 下一步（建议顺序）
1. 读 `bars_fetch.pack()` 全文与 `academic_long_bars_build.js` 对齐行、`cyq_fetch.buildCalendar`、`backtest_core` 前瞻逻辑，定稿「新表示」细节（v=0 vs null 等）。
2. 改 `bars_fetch.pack` + builder + 各自测试（离线，临时目录）。
3. 改 `picks_load.ymdOfCode` 等消费方 + 测试基线（先记录当前 18 套数字，改后对照）。
4. 用 rows 缓存重建新底座（acadlong 全量）→ verify（对旧 = 差异仅停牌位置）→ 切换 → 观察周一自动链。

（本文只读评估；无代码/数据变更。仅为学术研究数据整理，不构成投资建议。）
