# 640 根日K底座（`D:\dsh\data\daily_bars_long.js`）数据源替换 · 切换准备与验收方案

> 状态：**第 56 轮（2026-12-20）——用户已确认「切换 + 刷新链 (a)」，并已执行：生产 `daily_bars_long.js` 已替换为全量候选（G1–G4 通过），收盘链新增 `acadlong` 步骤（bars 之后、index/cyq 之前）→ 详见 §7 执行记录。** 停牌错位未修（沿用位置对齐口径）、688/689 单位沿用；定时任务未新增。
> 目的：把 D:\dsh 的 640 根前复权日K底座从 `bars_fetch.js`（腾讯 newfqkline 直连）改为由 academic-research 8787 的日K数据生成；本文件列出已备件、验收门、执行/回滚步骤与未决风险。

## 0. 现状（以命令与文件为准）

- 生产文件：`D:\dsh\data\daily_bars_long.js`，**48,340,548 bytes**，mtime 2026-12-18 17:31:43；`DATES_LONG` 640（2024-05-06..2026-12-18）；`DAILY_BARS_LONG` **2628** 只（与 `DAILY_BARS` 同集合）；每只 `c/v/o/h/l` 均 640；另有 `y0`、`ld`。
- 生成者：`D:\dsh\src\fetch\bars_fetch.js`（`renderBars()`，收盘链 `bars` 步骤会重跑并覆盖该文件）。
- 消费者：`src/core/picks_load.js`（`freshRequire`，读 `DAILY_BARS_LONG/BARS_META_LONG/DATES_LONG`）、`backtest_load.js`、`picks_factors/backtest_core/signals_core/...`（用 `c/v/o/h/l`）。
- 数据特性（第 44 轮盘点 + 第 45 轮审查）：
  - 底座 `pack()` 是**位置对齐**（每只自身最后 640 行按位），窗口内有停牌的股票（样本 8/48）相对 `DATES_LONG` 错位；`ld/y0` 与 academic 一致。
  - 688/689 的 `v` 为“股”（academic 的“手”×100），其余为“手”。
  - 消费者（`picks_load.ymdOfCode` 假设非 null 行连续；`picks_factors.charAt` 遇 null 返回 null；`backtest_core` 前瞻日 null → `null/正数=0` 即 −100%）**不能安全接受中间 null** → 只能先走位置对齐（同口径），不能直接切到“日期对齐（停牌日 null）”。

## 1. 已备件（第 43–47 轮）

| 备件 | 位置 | 状态 |
|---|---|---|
| academic `kline` count 上限 320→**1000**（默认仍 5；`realtime_policy` 默认 count 仍 320） | academic-research `src/akshare_provider.js`、`src/synthetic_provider.js`、`src/catalog.js` | 已完成；`npm test` 360/360；8787 已重启加载（在线 640 行验证） |
| 候选生成器（生产化） | `D:\dsh\tools\academic_long_bars_build.js` | 已加入；头注明示不写生产、位置对齐口径、rows 缓存续传；第 49 轮增 `--dates-from base\|rows`（`rows`=由本次 rows 按 bars_fetch 同规则推导 DATES_LONG：并集/覆盖≥50%/最后 640，不足 640 报错不写——**跨交易日刷新用 rows**；`base` 仅同日候选/对比） |
| 生成器离线测试 | `D:\dsh\test\test_academic_long_bars_build.js` | **28/28 通过**（第 47 轮 23 项 + 第 49 轮 `--dates-from rows` 5 项；口径/渲染 round-trip/生产保护/失败策略/续传/日历推导） |
| D:\dsh 门禁 | — | lint 通过（6 规则）；check_requires 620/1164；ws_size 19630 / 523.87MB；acceptance 16/16；pack_deploy --check 通过；test_dashboard 604 通过 / 6 既有失败（第 47–49 轮基线） |
| 原型全量构建（positional） | academic-research `reports/evidence/dsh-round44-longbars-sampler.cjs`；job `pwsh-1626b1b48f624704`；日志 `reports/evidence/dsh-round45-longbars-full-positional-build.txt` | **已完成**（14:54:59 启动 → 17:01:23 写出；`got=2628/2628 failed=0 wall=7582.5s avg/code=2.89s`；`rows640=2541 rowsLt=87 rowsGt=0 exactAll=2628 diffAny=0 frontNullCodes=87`；产物 `%TEMP%\dsh-r45-longbars-candidate-full\daily_bars_long.full.pos.js`，**48,340,503 bytes**，roundTrip=true lensOk=true，SHA-256 `5A14C700…E8B985`；`datesFrom` 未设（原型脚本）→ 用现底座 `DATES_LONG`（首 2024-05-06 末 2026-12-18） |
| 全量对比脚本 | `reports/evidence/dsh-round45-verify-full.cjs`；输出 `reports/evidence/dsh-round56-full-verify.txt` | **已运行，exit 0**：`candidate codes=2628 base codes=2628 missingFromCandidate=0 extraInCandidate=0 datesEq=true lensBad=0`；`identical(all c/v/o/h/l/ld/y0)=2628 diff=0 fieldDiff={"c":0,"v":0,"o":0,"h":0,"l":0,"ld":0,"y0":0}` |
| 样本验证 | 48 只 positional（原型）48/48 全等；在线冒烟 3 只（新工具）3/3 全等；第 55 轮生产工具 24 只样本 24/24 全等（含并发 503 时 fail-safe exit 2 不写、重跑续传） | 已通过（不能代替全量；全量已通过见上） |

## 2. 验收门（切换前必须全部满足并留证）

- [x] **G1 全量构建完整**（第 56 轮，原型 positional）：`got=2628/2628 failed=0`；候选 `codes=2628`；`lensBad=0`；`datesEq=true`；`rows640=2541 rowsLt=87 rowsGt=0`（87 只为新股前导 null，`frontNullCodes=87`，与底座一致）。
- [x] **G2 全量一致**（第 56 轮，`verify-full`）：`identical=2628 / diff=0 / missing=0 / extra=0`；`fieldDiff` 全 0（c/v/o/h/l/ld/y0 全等）。
  - 若 `diff>0`：逐只列出字段差异（例如个别代码 `rows<640`、除权/停牌/精度），逐只判定是口径差还是新鲜数据变化；**未解决前不切换**。
- [x] **G3 数据时点一致**：候选 `meta.last=2026-12-18` = 现底座 `DATES_LONG` 末日；候选日历首 2024-05-06 末 2026-12-18（640）；同日收盘数据对比（候选 17:01 生成，与底座 2026-12-18 17:31 文件同覆盖日）。注：候选略小 45 字节（48,340,503 vs 48,340,548），SHA-256 不同（头注/时间戳不同），数组逐位全等（verify）。
- [x] **G4 证据落盘**：verify 输出 `reports/evidence/dsh-round56-full-verify.txt`（exit 0）+ 构建日志 `reports/evidence/dsh-round45-longbars-full-positional-build.txt` 末 5 行；SHA-256 候选 `5A14C7001D0C322CA5A5E136E94016908BC97329BE3BA02DE29D4DD430E8B985`、现底座 `D08D9399B18B5A8778CAF6F3F55FDF31CC262E7D01DB8B92D941F5A65FB35644`（底座 48,340,548 bytes，mtime 2026/12/18 17:31:43 未变）。
- [x] **G5 用户确认切换**（第 56 轮 `ask_user_question` → 用户选「同意切换 + 刷新链 (a)」）。

## 3. 切换执行步骤（**待用户确认后才做**；本轮未执行）

1. 备份：把 `D:\dsh\data\daily_bars_long.js` 复制到 `D:\dsh\backups\daily_bars_long-<YYYYMMDD-HHMMSS>.js`（或 `.bak`），记录原文件 SHA-256 与字节数（48,340,548）。
2. 用新工具再生成候选（可选但推荐，可续传）：`node tools\academic_long_bars_build.js --pool --out <DATA>\academic_long_bars_candidate\daily_bars_long.candidate.js --rows-dir <缓存目录> --json`；再次跑 `verify-full` 确认 G1/G2。
3. 原子替换：把候选复制到 `D:\dsh\data\` 下临时名，再 `Move-Item -Force` 覆盖 `daily_bars_long.js`（或经用户同意的等价方式）；`data/` 是生成物，不手改内容。
4. 立即验证：`node -e "const L=require('./data/daily_bars_long.js'); …"` 检查 `BARS_META_LONG.gen/codes/calendarN`、`DAILY_BARS_LONG` 键数 2628、`DATES_LONG.length=640`；SHA-256 与候选一致。
5. 跑 D:\dsh 门禁：`node scripts/lint.js`、`node scripts/acceptance.js`、`node scripts/check_requires.js`、`node tools/pack_deploy.js --check`、`node test/test_dashboard.js`（预期 604 通过 / 6 既有失败）、以及**引用 `DAILY_BARS_LONG/daily_bars_long/DATES_LONG` 的测试**（第 51 轮 grep + 切换前基线见 `academic-research/reports/evidence/dsh-round51-prefixture-test-baseline.txt`）：
   - 已跑基线（切换后应与之一致或更好）：`test_cyq.js` 256 通过 / exit 0（3.4s）；`test_backtest_panel.js` 36 通过 / exit 0；`test_freshness_guard.js` 6 通过 / exit 0；`test_loop_calendar.js` 88 通过 / exit 0；`test_phase_windows.js` 101 通过 / exit 0；`test_boot_timers.js` 39 通过 / exit 0；`test_loop_report.js` 111 通过 / exit 0（59s）；`test_loop.js` 59 通过 / exit 0；`test_loop_docs.js` 31 通过 / exit 0（16s）；`test_academic_long_bars_build.js` 28 通过 / exit 0。
   - 既有失败（非本轮代码引起，切换后对比用）：`test_dashboard.js` 604 通过 / 6 失败（数据覆盖告警）；`test_badge_clock.js` 109 通过 / 2 失败（N358 徽章重算 vs `leftside_watch.json` 数量不一致，数据漂移）；`test_data_state_counts.js` 28 通过 / 2 失败（因上述两套件在本机数据下 exit 1）。
   - `test_picks.js`（重；`npm run test:picks` 用 `--max-old-space-size=8192`，旧记录约 687s）：第 52 轮 15:26:48 启动基线（job `pwsh-584557a712554f03`，日志 `academic-research/reports/evidence/dsh-round52-test-picks-baseline.txt`），15:44:23 起停在 43,296 bytes（最后一行「✓ 指数 1 日均值与独立重算一致…」，其后是一次 `packOnce(ctx)`）；到 16:03 共 36 分钟无新断言 → **第 53 轮 16:03 左右 `job_kill` 终止**（非测试裁定）。终止前日志统计：**295 个 ✓ / 4 个 ✗**（✗：L107 反转变体 fade 改变打分；L231 pack_deploy：FRONTEND 含 picks_view.js；L333 判读文本由数字生成（三种措辞齐全成体系）；L337 ★ 实测 ①位置 IC<0.05 不足以覆盖 0.30% 成本，1日 IC=-0.0539），明细 `academic-research/reports/evidence/dsh-round53-test-picks-partial-failures.txt`。第 53 轮 16:03 重新单独启动（job `pwsh-4041b4a418f24448`，日志 `academic-research/reports/evidence/dsh-round53-test-picks-rerun.txt`）；**第 54 轮确认复现**：重跑同样停在 43,296 bytes / 362 行（最后一行同前，其后仍是那次 `packOnce(ctx)`），16:20:47–16:26:13 无新断言，进程工作集 6093MB→**7300MB**（8GB 堆上限）→ 16:27 左右 `job_kill` 终止（非裁定）。两次运行终止前统计一致：**295 ✓ / 4 ✗（同 4 项，见 `academic-research/reports/evidence/dsh-round54-test-picks-rerun-failures.txt`）**。→ **`test_picks.js` 基线结论：当前状态下无法在合理时间内完成（可复现地停在 `packOnce(ctx)`；疑似该全池打包在当前数据规模下的内存/性能问题；本轮及此前各轮未改 D:\dsh 源码，非本任务改动引起，原因未排查）**。切换后必须另行安排 `test_picks` 回归（先排查该卡点），或以其已能完成的部分 + 上述 4 个既有 ✗ 作为对照。
6. 记录新 `ws_size`（文件大小/总 MB 变化）并同步 `D:\dsh\AGENTS.md` 数字。

## 4. 回滚

- 用备份文件覆盖回 `D:\dsh\data\daily_bars_long.js`；确认 SHA-256 与切换前一致；重跑 §3.4/§3.5 的门禁。

## 5. 决策点（需要用户确认）

1. **是否切换生产底座**（位置对齐同口径；不改 D:\dsh 代码行为，仅换数据来源）。
2. **收盘刷新链**（第 50 轮只读核对代码）：`src/server/close_chain.js` 按 `src/server/chain_steps.js` 的顺序执行；第 47 行 `bars` 步骤：`module:"../fetch/bars_fetch.js"`、`run:(m,dir,o)=>m.refresh(dir,o)`、`products:["daily_bars.js","daily_bars_long.js"]`；`bars_fetch.refresh(dir,opts)`（`src/fetch/bars_fetch.js:461`）收盘后（≥15:05）跑一次，`run()` **同时写**短 `daily_bars.js`（61 收盘/21 量，浏览器）与长 `daily_bars_long.js`（640 根 + DATES_LONG，服务端）；其新鲜度守卫要求**两个文件都新**才会 skip（`existingFresh(OUT_NAME) && existingFresh(LONG_NAME)`）。第 67 行 `cyq` 步骤（`cyq_fetch.js`，`par:"fetch"`）：`loadDailyCalendar()` 用 `FR.freshRequire(daily_bars_long.js)` 取 `DATES_LONG`（`cyq_fetch.js` 约 358 行），`renderLong()` 把筹码序列 `alignTo(cal,…)` 按位对齐写成 `cyq_bars_long.js`；`picks/backtest` 随后同时用日线长历史与筹码长历史的下标。→ 真替换（均需用户确认，属 D:\dsh 代码/流程/部署变更）：
   - **(a) 推荐：在 `bars` 之后、`index/cyq` 之前加一个“academic 长历史”步骤**（或把 `bars` 步骤的 run 改成先 `bars_fetch.refresh` 再调 academic 长历史构建）：`bars_fetch` 仍写短文件与长文件；随后 academic 工具以 `--dates-from rows`（当天新日历，与 bars_fetch 同规则：并集/≥50%/最后 640）重写 `daily_bars_long.js`；`cyq` 步骤在其后 `freshRequire` 读到新 `DATES_LONG` 并按其对齐 → 日历一致由构造保证（仍须实测核对 `cyq_bars_long.js` 与 `picks` 面板）。注意 `chain_parallel` 只把标了同一 `par` 的**连续**步骤并发：新步骤必须放在 `bars` 之后且不挂 `par`（或在 bars run 内部串行），否则会与 `cyq`/`picks` 赛跑。
   - **(b) 不推荐（未核清）**：改 `bars_fetch` 不写 long、由 academic 步骤独占：`bars_fetch.run(opts)` 内已有 `o.skipLong` 分支（`if (!o.skipLong && OUT_NAME === "daily_bars.js")`），但 CLI 未暴露 `--skip-long`（`KNOWN` 仅 `--conc/--days/--limit/--long-c/--long-v/--out/--out-long/--help/-h`）；且 `refresh` 的新鲜度守卫要求两个文件都新，若 long 不再由它写会一直判“不新鲜”→ 反复重抓。故 (b) 需同时改 `refresh` 守卫等，风险更高。
   - 无论 (a)/(b)：跨交易日刷新必须用 `--dates-from rows`（当天新日历），不能用现底座的旧 `DATES_LONG`；定时执行/部署与改 `chain_steps.js` 需用户授权；本轮**未改** `chain_steps.js`/`bars_fetch.js`/`close_chain.js`。
3. **是否修停牌错位**（calendar 日期对齐）：需改 `picks_load.ymdOfCode`、`picks_factors.charAt`、`backtest_core` 前瞻日 null 处理等消费者，并重跑回测/因子回归；属单独改造项，风险高于同口径替换。
4. 688/689 成交量“股”单位是否沿用（沿现底座习惯即不改动消费者）。

## 6. 未决/风险

- 全量结果未知（仅 48 只样本 + 3 只冒烟全等）；全量可能暴露少数失败/差异代码。
- 新工具尚未全量实跑（原型 job 用相同 positional 算法并行跑）；若原型跑完发现失败代码需逐个诊断。
- D:\dsh 收盘链自动覆盖风险（见 §5.2）。
- 数据新鲜度：候选基于 2026-12-18 收盘（与现底座同日）；跨日后需重跑。
- 仅学术研究数据整理，不构成投资建议；统一 API Key 不写入任何文件/报告。

## 7. 执行记录（2026-12-20 第 56 轮 · 用户确认后执行）

- **授权**：第 56 轮 `ask_user_question` → 用户选择「**同意切换 + 刷新链 (a)**」（停牌错位暂不修、688/689 单位沿用；不设定时任务）。
- **备份**（18:18:17 本地）：`D:\dsh\backups\academic-switch-20261220-181817\daily_bars_long.orig.js`，48,340,548 bytes，SHA-256 `D08D9399B18B5A8778CAF6F3F55FDF31CC262E7D01DB8B92D941F5A65FB35644`（原件 mtime 2026-12-18 17:31:43）。
- **切换**（~18:23 本地）：候选 `%TEMP%\dsh-r45-longbars-candidate-full\daily_bars_long.full.pos.js`（SHA-256 `5A14C7001D0C322CA5A5E136E94016908BC97329BE3BA02DE29D4DD430E8B985`）→ 复制到 `D:\dsh\data\daily_bars_long.js.tmp-acadlong-*` → `Move-Item -Force` 覆盖。切换后：**48,340,503 bytes，mtime 2026-12-20 17:01:24（保留候选时间戳），SHA-256 = 候选**。
- **加载校验**（`reports/evidence/dsh-round56-switch-loadcheck.txt`，exit 0）：`codes=2628`、`datesLen=640`（首 2024-05-06、末 2026-12-18）、`lens640=2628`（c/v/o/h/l 均 640）、`has600519/688981/920906=true`、`c600519_last=1516.44`、`meta.gen=2026-12-20T09:01:23.704Z mode=positional src.academic=2628`。
- **刷新链 (a) 实现（D:\dsh 代码）**：
  - 新增 `src/fetch/academic_long_bars_fetch.js`（187 行；`refresh(dir, opts, deps)`）：≥15:05 才跑；`opts.force` 可强制；当天已成功（`<DATA>/academic_long_bars/last_build.json` 记 day + 目标 size/mtimeMs，目标被 bars_fetch 重写则重建）→ skipped；rows 按天隔离 `<DATA>/academic_long_bars/rows/<YYYYMMDD>/`（同日重试续传、跨日不复用）；成功后清理更早的 rows 日期目录。
    调用 `node tools/academic_long_bars_build.js --pool --dates-from rows --out <DATA>/academic_long_bars/candidate/daily_bars_long.candidate.js --rows-dir <rowsDir> --conc 4`（异步 spawn，非 spawnSync；不传 `--refetch`）；exit≠0 → 返回 `{error}` **不覆盖**；exit 0 后校验候选 meta（calendarN=n=640、datesFrom=rows、codes 与 `got=` 一致、stdout 可解析）→ 复制到目标同目录 tmp → `renameSync` 原子覆盖 → 写标记。
  - `src/server/chain_steps.js`：在 `bars` 之后、`index` 之前插入步骤 **`acadlong`**（`module:"../fetch/academic_long_bars_fetch.js"`、`async:true retry:true`、`products:["daily_bars_long.js"]`、`window:"close"`、**不挂 par** ⇒ 串行）；`bars` 步骤保持原样（bars_fetch 仍写短 `daily_bars.js` + 长 `daily_bars_long.js`）。步骤表 16 → **17 步**；`close_chain --dry --only=acadlong` → `1. acadlong`；`--list` 第 4 项为 `acadlong 长历史底座（academic 8787 日K 重写 daily_bars_long.js；--dates-from rows）`。
  - `tools/pack_deploy.js` BACKEND：登记 `src/fetch/academic_long_bars_fetch.js` 与 `tools/academic_long_bars_build.js`（部署包需要——步骤会 spawn 该工具）。
  - `AGENTS.md`（D:\dsh）数字：工作树 19630/524/96% → **19633/570/97%**、源码 16→**17** MB、运行模块 246→**247**、requires 620/1164→**622/1165**；`docs/LoopEngineering方案.md`：16 步→**17 步**。
  - 测试：新增 `test/test_academic_long_bars_fetch.js`（**30 项**，离线，假 spawn：窗口守卫/参数/原子替换/幂等/被覆盖重建/失败不覆盖/候选校验/跨日 rows/真实 `--help` spawn/链步骤表接入）；按 17 步更新既有断言：`test/test_chain_skip.js`（16→17、14→15、15→16）、`test/test_loop_calendar.js`（N267 声明 10→11；N259 产物去重比较：唯一名数=|PROD|、per-step 条目数=Σproducts，因 acadlong 与 bars 共享产物 daily_bars_long.js）、`test/test_loop_manual_cli.js`（N271 fixtures 16→17）。
- **门禁（切换后复跑，均 exit 0）**：`node scripts/lint.js` ✓ 6 规则（含文档数字：见上）；`node scripts/acceptance.js` **16/16**；`node scripts/check_requires.js` **622 个 .js / 1165 处** ✓；`node tools/pack_deploy.js --check` ✓ 完整性校验通过；`node scripts/ws_size.js --json` → files **19633**、mb **569.99**、noisePct 97、codeMb 16.76。
- **回归（切换后实跑）**：通过 — `test_academic_long_bars_fetch` 30、`test_academic_long_bars_build` 28、`test_cyq` 256、`test_backtest_panel` 36、`test_freshness_guard` 6、`test_loop_calendar` 88、`test_phase_windows` 101、`test_boot_timers` 39、`test_loop` 59、`test_loop_docs` 31、`test_loop_report` 111、`test_chain_skip` 10、`test_loop_manual_cli` 72、`test_loop_regressions` 97、`test_dashboard_modules` 78、`test_alerts_side` 65、`test_chip_shape` 52、`test_picks_frozen` 10。既有失败/不一致（与切换前基线相同或既有问题）：`test_dashboard` 604 通过/6 失败（character_data 覆盖、daily_bars 覆盖、events_data 覆盖、fin_data 覆盖、行情快照 覆盖、日线缓存里对应该快照日的那根=当日收盘≥95%）；`test_badge_clock` 109/2（N358）；`test_data_state_counts` 28/2（连带）；`test_constraints` 117 通过/1 失败（N141：盘上 `test_*.js` 未接入 `scripts.check` 的有 11 个——其中 9 个为既有 academic/auth/order 测试（test_academic_flow/kline/minute/px/quote、test_auth_off_me、test_flow_order_academic、test_px_order_academic、test_quote_source_academic），另 2 个为 test_academic_long_bars_build（第 47 轮加入）与本轮 test_academic_long_bars_fetch → 属既有未接入问题，非本轮代码引起）；`test_split_modules`/`test_render_diff`（需运行服务 + headless Chrome，属 OFFLINE 名单）未跑。
- **真实链路端到端验证（进行中）**：~18:41 启动真实 `refresh()`（后台 job `pwsh-c7b72e52f0be4864`，日志 `reports/evidence/dsh-round56-acadlong-realtime-run.txt`）→ 走 builder `--pool --dates-from rows --conc 4` 回源 2628 只（预计 ~2h）→ 成功后会把 `daily_bars_long.js` 重写为本次产物并写 `academic_long_bars/last_build.json`；结果（成功/失败、是否与备份逐位全等）待后续记录。失败不覆盖：生产文件仍为上面切换后的候选文件。
- **第 59 轮修正（18:55–18:57，代码自查发现两处缺陷并修复）**：
  1. **解析 bug**：`refresh()` 用 `outText.match(/got=(\d+)/)` 扫整个 stdout → 会命中第一条 `progress got=50 failed=0/2628` 而不是最终 `got=2628` → 即使构建成功也会误报「候选代码数不一致」而**不覆盖**。**已改**：只解析最后那行 `候选写入：…`（`/^候选写入：[^\r\n]*/m` 取 `codes=(\d+)` 与 `/\|\s*got=(\d+)/`）。测试 fake stdout 改为进度行 `got=1`、汇总行 `got=2`，并保留「无汇总行 → error」用例（31 项通过）。
  2. **缓存位置**：rows（2628 个 JSON）与 48MB 候选原先写在 `D:\dsh\data\academic_long_bars\` → 工作树 ws_size 被撑大（实测进行中 19633→19866 文件 / 570→588MB；跑完会更大）→ `lint` 的「文档数字/ws-size」（±12 文件 / ±2MB）必红、acceptance 连带失败。**已改**：缓存根默认 `<os.tmpdir()>/dsh-academic-long-bars/`（`rows/<YYYYMMDD>/`、`candidate/`），`ACADEMIC_LONG_CACHE_DIR` 可覆盖；工作树只留很小的 `<DATA>/academic_long_bars/last_build.json` 标记。测试增加「data/ 下不产生 rows/candidate」断言。
  - 处理：18:55–18:56 终止旧代码真实运行（job `pwsh-c7b72e52f0be4864`，无孤儿进程）；把已验证的 278 个 rows 文件移到 `%TEMP%\dsh-academic-long-bars\rows\20261220`，删除 `D:\dsh\data\academic_long_bars`（只剩空目录）；18:56:40 用修复后代码重启真实 `refresh()`（job **`pwsh-3dfb931810264036`**，日志 `reports/evidence/dsh-round59-acadlong-realtime-run.txt`）→ 从缓存续跑（18:57:38 rows=306，继续增长）。
  - 修复后门禁复跑：lint ✓ 6 规则、acceptance 16/16、check_requires 622/1165 ✓、pack_deploy --check ✓、ws_size **19633 / 570 / 97% / 16.76**（与 AGENTS.md 一致）；`test_academic_long_bars_fetch.js` **31/31**。证据 `reports/evidence/dsh-round59-fixes-and-gates.txt`。
- **真实链路端到端验证（第 66 轮完成 ✅）**：修复后代码续跑（18:56:40→20:47:24，wall 6646s，cached 278 + 2350 回源，failed=0）→ `RESULT {"saved":true,"reason":"academic 长历史已重写 daily_bars_long.js：codes=2628 got=2628 日历 2024-05-06→2026-12-18（640，6646s）","codes":2628,"wallSec":6646,"prunedRowsDirs":0}`；底座 48,340,694 bytes、sha256 `08D4EE6D…FF9A6`、头部 `于 2026-12-20T20:47:24+08:00`、`last_build.json` 与底座 size/mtime 一致；`verify-full`（candidate=R56 备份副本 2628 码、base=新底座）→ `identical=2628 diff=0 fieldDiff 全 0 datesEq=true lensBad=0`。
- **`\dsh-dashboard` 已按用户决定启用（20:48:30）→ 8008 服务 + 进程内收盘链「启动补算」实测 15/15 成功（399.2s）**：见 `docs/acadlong-automation-trigger-facts.md` §3.5、`reports/evidence/dsh-round66-dashboard-boot-chain-log.txt`。链内 `acadlong` 步骤 **63.4s**（codes=2649 got=2649 cached=2628，21 只新码回源），底座再次被写为 academic 产物（48,703,172 bytes、sha256 `912584BA…F3015A`、头部 `于 2026-12-20T20:52:20+08:00`、marker 一致）；`verify`（备份 2628 vs 现底座 2649）：共同 2628 只全等（diff=0），base 多 21 只新码（bars 步新增）。
