# D:\dsh（8008）数据源替换 · 剩余缺口登记（第 58 轮，2026-12-20）

> 目的：把「已替换 / 已有适配器（opt-in） / 未替换」一次讲清，作为后续轮次的工作清单。事实来源：D:\dsh 代码（只读）+ 本会话前序轮次的实测记录（括号内为轮次）。
> 口径提醒：D:\dsh 里的 `src/server/academic_*.js` 适配器均为 **opt-in 环境变量开关**（默认关）；本会话中 **8008 未运行**，因此「部署的 8008 进程当前是否启用了这些开关」未经本次验证——需在部署环境核对 env。
> 合规：仅用 open-licensed 数据源（AKShare 腾讯/新浪/东财等通道）；东财 push2 当前对当前 IP 限流；不绕过。

## 1. 总表

| # | 能力 / D:\dsh 入口 | 现状（代码） | 8787 候选 | 状态 |
|---|---|---|---|---|
| 1 | 640 根日K长历史底座 `data/daily_bars_long.js` | 原 bars_fetch（腾讯 newfqkline 直连） | `GET /api/v1/realtime/kline?period=day&count=640`（AKShare 腾讯前复权 qfq，8787 已把 count 上限 320→1000） | ✅ **已替换**：第 56 轮全量 verify（2628/2628 逐位全等）后用户确认切换；收盘链新增 `acadlong` 步骤（`src/fetch/academic_long_bars_fetch.js`，bars 之后/index·cyq 之前），每日 `--dates-from rows` 重写 |
| 2 | `/api/kline`（日K/区间K，server.js:1180） | `academic_kline.tryServe(...)` + 失败回退原 `serveKlines` | 8787 kline（TTL 60s / stale 600s / SWR） | ◐ 适配器已具备（开关 `ACADEMIC_KLINE_PRIMARY=1`；另有磁盘缓存 `ACADEMIC_KLINE_CACHE_DIR/TTL_MS/COUNT`；SWR `ACADEMIC_KLINE_SWR=1` 默认关，R40–R43 已实现并测试 41 项）；**部署 env 是否启用未验证** |
| 3 | `/api/px`（分时价格曲线，server.js:1171） | `academic_px.tryServe` → 回退 `servePx` | 8787 `minute`/`px` 类（`ACADEMIC_PX_PRIMARY=1`） | ◐ 适配器已具备（opt-in） |
| 4 | `/api/txmin`（腾讯分时，server.js:1145） | `academic_minute.tryServe` → 回退腾讯 `web.ifzq.gtimg.cn/…/minute/query` | 8787 `minute`（`ACADEMIC_MINUTE_PRIMARY=1`） | ◐ 适配器已具备（opt-in） |
| 5 | `/api/ulist`（批量报价，server.js:1129；P2 主源） | `academic_quote.tryServe`（非全球市场、未强制 fallback 时先试）→ 东财 push2 ulist → 腾讯/新浪降级 | 8787 `aShareSpot`/`quote`（`ACADEMIC_QUOTE_PRIMARY=1`） | ◐ 适配器已具备（opt-in）；全球 secid 不走 |
| 6 | `/api/fflow?klt=101`（日级资金流，server.js:1189）与 `/api/sflow`（server.js:1151） | `academic_flow.tryFflow/trySflow`（`ACADEMIC_FLOW_PRIMARY=1`）→ 东财 push2his fflow / 新浪 sflow | 8787 `fundFlow`（`limit=30`，TTL 30s / stale 600s / SWR） | ◐ 适配器已具备（opt-in）；**8787 fundFlow 上游（AKShare→东财 `stock_fund_flow_individual_hist_em`）目前仍被东财 push2 限流**：R42/R46/R57 在线复验 4 次均 502（最近 R57 10:47:20Z，单次后限流文件 until 10:52:32Z）→ fundFlow 的 SWR 仍只有离线策略测试覆盖 |
| 7 | `/api/fflow?klt=1`（**分钟级**资金流，server.js:1189 同入口） | 东财 push2 kline 主机直连（`klt==="101" ? his : push2`） | **无**（academic_flow.js 头注明：分钟级 klt=1 academic 暂无等价能力 ⇒ 交还原链路） | ✗ 未替换；需新增 8787 能力（数据口径/许可/上游另评估） |
| 8 | `/api/fx`（server.js:1157 `serveFx`） | 原链路（直连） | R46 探测 AKShare：`fx_spot_quote()` 25 行仅 USD/CNY 6.703/6.7063；`fx_pair_quote()` 16 行 USD 相关 nan；无 USD/CNH、无 time/chg/pct ⇒ **不能等价替代** | ✗ 未替换；需用户/源决策 |
| 9 | `/api/futures`（server.js:1161 `serveFutures`） | 原链路（直连） | R46 探测 AKShare：`futures_foreign_realtime_sina(["CL","GC"])` OK rows=2（NYMEX原油 81.103、COMEX黄金 3672.319，2026-12-19）；未实现 | ✗ 未替换；候选可用，需新 capability + 契约/测试 |
| 10 | `/api/uskline`（server.js:1165 `serveUSKlines`）与 `/api/us`（server.js:1028 `us_api.js`） | 原链路（直连） | R46 探测 AKShare：`stock_us_hist_sina("AAPL","daily","")` OK rows=10099 cols date/open/high/low/close/volume，last 2026-12-18 close 337.76（可映射 /api/uskline）；`stock_us_daily/stock_us_hist` 不存在（有 `stock_us_hist_em` 东财） | ✗ 未替换；候选可用 |
| 11 | 主表实时主力资金 `f62/f184/f66` | D:\dsh 原 push2 clist 字段（未接入 8787） | 8787 无对应实时能力 | ✗ 未替换 |
| 12 | 板块 / 龙虎榜 / 公告 / 新闻 | `/api/lhb`、`/api/lhb/seats`（lhb_api.js，server.js:1027）等原链路 | 8787 有归档能力（lhb、announcement、news、sector 等）与部分实时能力（sector/hot/limitUp 等）；未做替换 | ✗ 未替换（按能力另行评估） |

## 2. 本轮之后的关键路径

1. **先等 `acadlong` 真实端到端验证完成**（R56 18:41 启动 job `pwsh-c7b72e52f0be4864`，预计 ~2.4h；成功后重写 `daily_bars_long.js` 并写 `data/academic_long_bars/last_build.json`；失败不覆盖）。完成后 `verify-full` 与备份对比（期望 identical=2628 diff=0）。
2. 核对 8008 部署环境是否设置了 `ACADEMIC_KLINE_PRIMARY` / `ACADEMIC_QUOTE_PRIMARY` / `ACADEMIC_MINUTE_PRIMARY` / `ACADEMIC_PX_PRIMARY` / `ACADEMIC_FLOW_PRIMARY` / `ACADEMIC_KLINE_SWR` 等（本轮未验证）。
3. `fundFlow`（#6）：东财限流仍严（R57），暂不再尝试；可等更长冷却（过夜）单次复验在线 SWR；否则记为上游阻塞。
4. 可做的新能力（#9 futures、#10 uskline）已有 AKShare 函数探测通过；需新增 8787 realtime capability（契约、测试、文档）与 D:\dsh 适配 → 需要用户确认契约变更。
5. 待决策：`#8 /api/fx` 无可替代源 → 保留原链路或用户另找合规源；`#7 klt=1` 分钟级资金流需新源；#11/#12 大项另排。

## 3. 相关证据

- R56：`reports/dsh-data-source-replacement-round56-20261220.md`、`…-switch-executed.md`、`reports/evidence/dsh-round56-*.txt`
- R57：`reports/dsh-data-source-replacement-round57-20261220.md`、`reports/evidence/dsh-round57-online-checks.txt`
- 更早（R40–R48）见 `docs/api/concurrency-strategy.md` 各「第 N 阶段补充」。
- 仅为学术研究数据整理，不构成投资建议。
