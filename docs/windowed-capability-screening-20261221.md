# 窗口型能力筛查与本地累积缓存（2026-12-21）

> 目的：识别「上游只返回滚动窗口、历史会随时间丢失」的能力，为其实现本地累积缓存，
> 使历史越跑越丰富，降低单源/窗口截断导致的历史不可回溯风险。
> 方法：直接调用上游 AKShare 接口逐能力实测历史深度（非依据文档描述推测），
> 再据 catalog 主键判定能否按主键安全累积。
> 本轮所有验证均为只读取数；累积写入 `.cache/accumulation/`，**未写 data/ 归档**。

## 0. 用户决策与约束

- 用户决策：「引入本地累积缓存，但仅用于窗口型能力」。
- Task 约束：①逐能力实测，不可拍脑袋；②与 LocalArchive 职责分离，不写 data/；
  ③合并去重按 catalog 主键；④不改变现有取数语义与契约字段。

## 1. 实测方法

用 `C:\Python314\python`（唯一装有 akshare 1.20.81 的解释器）直连上游，
对候选能力按多个历史日期取数，记录返回行数。取数日期序列：
`2026-12-18`（近）、`2026-12-01`、`2026-11-18`、`2026-09-18`、`2025-12-18`（一年前）。

## 2. 实测结果（逐能力）

### 2.1 东财涨停池系列 —— 窗口型（确认）

| 能力 | 上游函数 | 12-18 | 12-01 | 11-18 | 09-18 | 一年前 |
|---|---|---:|---:|---:|---:|---:|
| limitUp | stock_zt_pool_em | 50 | 65 | 0 | 0 | 0 |
| brokenBoard | stock_zt_pool_zbgc_em | 17 | 38 | 0* | 0* | 0* |
| limitDown | stock_zt_pool_dtgc_em | 12 | 16 | 0* | 0* | 0* |
| strongPool | stock_zt_pool_strong_em | 91 | 235 | 0 | 0 | 0 |
| previousLimitUp | stock_zt_pool_previous_em | 48 | 224 | 0 | 0 | 0 |

\* brokenBoard/limitDown 在更早日期抛 `ValueError`（上游无数据），等价于 0 行。

**窗口左边界探测**（limitUp，逐交易日）：
`2026-11-19` 至 `2026-11-30` 全部 0 行；`2026-12-01` 起有 65 行。
即窗口约为 **2026-12-01 起的 14 个交易日**，更早历史被上游截断、无法回溯。

### 2.2 乐咕市场活跃度 —— 快照型（确认）

`marketActivity` 上游 `stock_market_activity_legu()` 无日期参数，
永远只返回当前快照（12 项指标 + 统计日期 `2026-12-21 11:30:00`），
历史完全不存在，只能靠本地每天累积。

### 2.3 对照组 —— 非窗口型（无需累积）

| 能力 | 上游 | 实测 | 判定 |
|---|---|---|---|
| lhb | stock_lhb_detail_em | 2026-12-18 与 2025-12-18 均 83 行 | 历史完整，可回溯一年 |
| northboundFlow | stock_hsgt_hist_em | 2814 行（2014-11-17 起） | 历史完整 |
| highLowStats | stock_a_high_low_statistics | 500 行历史序列 | 历史完整 |

结论：这三类历史已完整，累积缓存无增量价值，不纳入。

## 3. 能否累积：按 catalog 主键判定（含 2026-12-21 二次扩展）

实测窗口型 ≠ 都能累积。去重键必须含「日期」，否则跨日互相覆盖。
**本轮按用户决策扩展**：对主键仅 code 的三个池类能力，采用「取数参数 date | catalog 主键」复合键，
不改契约字段即可安全累积（累积视图为这类行注入 date 字段以区分日期）：

| 能力 | catalog 主键 | 返回行是否带 date | 去重键模式 | 结论 |
|---|---|---|---|---|
| limitUp | `date\|code` | 是（`date: queryDate`） | row-key（按 catalog 主键） | ✅ 可，白名单 |
| brokenBoard | `date\|code` | 是 | row-key | ✅ 可，白名单 |
| marketActivity | `trade_date` | 是（`trade_date` 来自统计日期） | row-key | ✅ 可，白名单 |
| limitDown | `code` | 否 | **param-date**（`参数date\|code`） | ✅ 可，白名单（二次扩展） |
| strongPool | `code` | 否 | **param-date** | ✅ 可，白名单（二次扩展） |
| previousLimitUp | `code` | 否 | **param-date** | ✅ 可，白名单（二次扩展） |

三种主键仅 code 的能力，其取数均带 `date` 参数（见 `_fetchLimitDown` 等用 `p.date`），
故复合键 `参数date|code` 能区分不同交易日；同一交易日同一 code 仍按快照覆盖。
累积视图（`fetchAccumulated` / CLI `accumulated`）为这类行注入 `date` 字段，
默认 `fetch` 的契约字段完全不变——满足约束④。

**最终白名单（6 个）**：`limitUp` / `brokenBoard` / `marketActivity` / `limitDown` / `strongPool` / `previousLimitUp`。

## 4. 实现：旁路累积缓存

### 4.1 模块与存储

- 新增 `src/accumulation.js`：`AccumulationStore` 类。
- 存储路径：`.cache/accumulation/<capability>.jsonl`（JSONL，原子覆写）。
  与 `data/<capability>/*.jsonl` 归档完全分离；删 `.cache/` 不影响归档。
- 每条记录：`{key, row, date, source, authorization, accumulated_at}`；
  row-key 按 `keyFor(capability, params, row)` 去重，param-date 按 `参数date|keyFor(...)` 去重；
  同键新行覆盖旧行（快照更新）。
- 白名单门禁：非白名单能力 `merge` 直接返回 `NOT_ACCUMULABLE`。
- 两种去重模式（见 `ACCUMULABLE_CAPABILITIES[cap].mode`）：
  - `row-key`：行内自带日期，直接用 catalog 主键（limitUp/brokenBoard/marketActivity）；
  - `param-date`：主键仅 code、行内无日期，用取数参数 `date`（支持 YYYYMMDD / YYYY-MM-DD，
    经 `normalizeDate` 规范化）与 catalog 主键拼复合键（limitDown/strongPool/previousLimitUp）。

### 4.2 取数语义不变（约束④）

- 默认 `fetchWithFailover` / `fetch` 的返回信封与从前**完全一致**；
  成功时仅在 `meta.accumulation` 附加旁路统计（added/updated/total），不改 data。
- 新增显式 `SourceRouter.fetchAccumulated()` / CLI `accumulated <capability>`：
  先正常容灾取数（成功即旁路 merge），再把按主键去重的全部累积历史作为 `data.rows` 返回，
  使超出上游窗口的日期仍可回溯。`data.fields/units` 骨架保留自本次取数。
- 未配置累积 / 非白名单 / 取数失败时，`fetchAccumulated` 退化为普通取数并标注 `accumulation_reason`。

### 4.3 自动裁剪策略（四维互补）

累积缓存默认启用裁剪，避免长期膨胀（此前只能靠用户手动删 `.cache/`）：

- `maxRows`：单个能力最多保留行数，默认 5000；
  `maxDays`：数据日期跨度上限（自然日），默认 365；
  `maxAgeDays`：合并时间 TTL（自然日），默认 365；
  `maxDataAgeDays`：数据日期 TTL（自然日），默认 365。
- 四个维度互补，锚点/判据不同：
  - **maxDays** 以**当前累积中最新「数据日期」**为锚点（非系统时钟），保留最近 `maxDays` 天；
    无日期的记录始终保留，不参与跨度裁剪。
  - **maxAgeDays** 以**系统时钟**为锚点，按 `accumulated_at`（合并时间）判过期：
    `accumulated_at < now - maxAgeDays 天` 即过期。解决 maxDays 盲区——某能力长期不取数时，
    其历史日期不再更新，不会因系统时间推进而自动过期。
  - **maxDataAgeDays** 同样以**系统时钟**为锚点，但按 `rec.date`（**数据日期**）判过期：
    `date < now - maxDataAgeDays 天` 即过期。解决 maxAgeDays 盲区——同键反复取数会刷新
    `accumulated_at` 延长存活期，但数据日期本身不会变新；本维度确保「陈旧数据被反复刷新」仍会过期。
  - 行数裁剪按日期降序保留最新 `maxRows` 行。
- 触发时机：每次 `merge` 成功后自动执行；`prune(capability)` 可对已有文件手动触发。
- **读取侧也执行两种 TTL**：`read()`/`historyEnvelope()`/`stats()` 默认过滤「合并时间过期」或
  「数据日期过期」的行，即使尚未触发物理清理，累积视图也不会返回过期数据；
  `merge`/`prune` 读全量（`includeExpired:true`）以便统一裁剪并统计。
  无有效 `accumulated_at` / 无有效数据日期的历史遗留行保守保留，不误删。
- `merge`/`prune` 返回 `pruned`（总裁剪数）、`expired`（其中合并时间 TTL 过期数）、
  `expired_by_data`（其中数据日期 TTL 过期数），经 `fetchAccumulated` 的
  `meta.accumulation.{pruned,expired,expired_by_data}` 透传，CLI `accumulated` 打印
  「本次裁剪：N 行（其中 合并时间TTL M 行、数据日期TTL K 行）」。
- 顺带修正：`maxDays` 锚点改取「前两步 TTL 过滤后」的有效数据（`out`），
  避免已被 TTL 清理的更晚日期拉偏跨度。
- 关闭某维度：`ACADEMIC_ACCUMULATION_MAX_ROWS=0` / `MAX_DAYS=0` / `MAX_AGE_DAYS=0` / `MAX_DATA_AGE_DAYS=0`。

### 4.4 开关

- `ACADEMIC_ACCUMULATION_DIR=off` 可关闭累积（需要「零累积」语义的核验场景）。
- `ACADEMIC_ACCUMULATION_MAX_ROWS` / `MAX_DAYS` / `MAX_AGE_DAYS` / `MAX_DATA_AGE_DAYS` 覆盖四个裁剪阈值。
- ops CLI 的 `createConfiguredRouter()` 默认注入累积目录与裁剪策略。

## 5. 验证

### 5.1 单元测试（test/accumulation.test.js，29 项全通过）

- normalizeDate/shiftDate 规范化与跨月计算；
- 白名单门禁（6 个可累积 / 历史完整能力拒绝）；
- row-key 按主键去重（同键覆盖、异键累计）；param-date 跨日不覆盖 + 同日覆盖 + 累积视图注入 date；
- 裁剪：maxRows 行数上限、maxDays 以最新日期为锚、手动 prune、merge 返回 pruned 统计；
- **合并时间 TTL（maxAgeDays，7 项）**：默认值 365 可关闭；系统时钟推进后 read 过滤/includeExpired 读全/
  stats 标注 expired_in_file；prune 物理清理并返回 expired；merge 清理旧行保留新行；
  maxAgeDays=0 关闭；与 maxDays 互补（数据日期新但合并时间旧仍被 TTL 清理）；router 透传 expired；
- **数据日期 TTL（maxDataAgeDays，6 项）**：默认值 365 可关闭；按 rec.date 判过期（read/includeExpired/
  stats.expired_by_data_in_file）；关键场景「同键反复取数刷新合并时间、数据日期陈旧仍被清理」（maxAgeDays 盲区）；
  两维度独立统计不同行；maxDataAgeDays=0 关闭；router 透传 expired_by_data；
- 授权隔离；坏行跳过；默认 fetch 不读累积、返回语义不变；fetchAccumulated 返回全部去重历史
  （含 param-date 注入）、pruned 透传；无累积配置 / 非白名单时正确退化。

### 5.2 真实端到端（AKShare，AKSHARE_PYTHON=C:\Python314\python）

1. 清空 `.cache/accumulation/` 后取 `limitUp date=2026-12-18` → 50 行，旁路写入 50 行。
2. 再取 `limitUp date=2026-12-01` → 65 行，`added=65, updated=0, total=115`；
   累积文件 115 行（按 date|code 去重）。
3. `accumulated limitUp` → 一次返回 115 行（含两个日期），
   `upstream_rows=50 / accumulated_rows=115`。
4. 关键价值：上游 2026-11-18 已返回 0 行，但只要当天累积过，之后仍可从本地回溯。

**二次扩展端到端（本次新增）**：

5. 清空后取 `limitDown date=2026-12-18`（12 行）+ `date=2026-12-01`（16 行）→
   累积 28 行，`updated=0`（证明复合键未跨日覆盖）；`accumulated limitDown` 返回
   `date_injected=true`，按日期分布 `{"2026-12-18":12,"2026-12-01":16}`。
6. 裁剪复验：真实运行 `ACADEMIC_ACCUMULATION_MAX_ROWS=10` → 累积 28 行被裁到 10 行，
   CLI 显示「本次裁剪：9 行」（另一 9 行经 maxRows=3 复验显示一致）。

**三次扩展端到端（严格 TTL，本次新增）**：

7. 临时目录写 2 条 `limitUp` 行并把 `accumulated_at` 篡改为 10 天前；
   设 `ACADEMIC_ACCUMULATION_MAX_AGE_DAYS=5` 后取真实数据（50 行）→
   CLI 显示「本次裁剪：2 行（其中 合并时间TTL 2 行）」，文件最终 50 行（旧行被清理、新行保留）。
   证明该 TTL 以系统时钟为准。

**四次扩展端到端（数据日期 TTL，本次新增）**：

8. 临时目录写 2 条数据日期为 `2026-01-01`（很旧）、合并时间为当前（很新）的 `limitUp` 行；
   设 `ACADEMIC_ACCUMULATION_MAX_AGE_DAYS=0`（关闭合并时间 TTL）+ `MAX_DATA_AGE_DAYS=5`
   后取真实数据（50 行）→ CLI 显示「本次裁剪：2 行（其中 数据日期TTL 2 行）」，文件最终 50 行。
   证明数据日期 TTL 能抓到「合并时间新、数据日期旧」的行——maxAgeDays 的盲区。

### 5.3 全量回归

411 项测试：404 通过；2 失败（admin UI 计数）、5 取消（realtime 异步取消）。
另 admin aggregate failover 1 项在全量下偶发失败（单独跑/基线回退时为通过），
属既有测试顺序/共享状态波动，与本轮改动无关。已用 `git stash` 回退本轮改动对照，
**基线失败项集合一致**，确认与本轮改动无关。

## 6. 改动文件清单

- 新增 `src/accumulation.js`、`test/accumulation.test.js`、本文档。
- 修改 `src/source_router.js`（构造注入 accumulation/pruning、成功旁路 merge、新增 fetchAccumulated、
  pruned/expired/expired_by_data 透传与 date_injected 标注）、
  `tools/academic_data_ops.js`（累积目录与四维裁剪策略常量、runAccumulated、CLI 命令、帮助文本、裁剪输出）。
- 两种严格 TTL 只改动上述累积缓存旁路，未改 `config/`、未改任何契约字段、未改 catalog、未写 data/ 归档。

## 7. 后续建议（未执行）

- 两种 TTL 均按「系统时钟 - N 天」判过期，粒度为自然日（24h）；若需按交易日或自定义日历判断，
  属另一种语义，当前未引入。
- TTL 过期行在 `read()` 读取时即被逻辑过滤，物理清理发生在下次 `merge`/`prune`；
  若需后台定时清理（无取数也定期扫描），可后续加定时任务调用 `prune()`，当前未引入以避免额外调度复杂度。
- 累积文件无总容量上限（仅单能力行数/跨度上限）。如需限制 `.cache/accumulation/` 总磁盘占用，
  可后续加目录级配额。
