# `acadlong` 每日自动触发现状 · 只读核查（第 60 轮，2026-12-20）

> 目的：新步骤 `acadlong`（R56 加入 `close_chain` 步骤表，第 4 步，位于 bars 之后）要在每个交易日自动运行，靠的是「什么」来触发？本轮只读核查了 Windows 任务计划与 D:\dsh 的 `deploy\run_*.cmd`；**没有改动任何任务/服务/环境**。

## 1. 任务计划（`schtasks /query`，本机，2026-12-20 18:59 本地）

| 任务 | 计划 | 下次运行 | 上次运行 / 结果 | 动作 |
|---|---|---|---|---|
| `\dsh-picks` | 每周一–五 15:20 | 2026-12-21 15:20 | 2026-12-18 15:20 / **0** | `wscript.exe //nologo //B D:\dsh\deploy\run_hidden.vbs picks` |
| `\dsh-loop` | 每周一–五 17:30 | 2026-12-21 17:30 | 2026-12-18 17:30 / **1** | `wscript.exe //nologo //B D:\dsh\deploy\run_hidden.vbs loop` |
| `\dsh-dashboard` | One Time Only + Minute（每 5 分钟）· **Disabled** | N/A | 2026-12-17 00:05 / 267014 | `wscript.exe //nologo //B D:\dsh\deploy\run_hidden.vbs dashboard` |

`run_hidden.vbs <role>` → `cmd /c deploy\run_<role>.cmd`（wait，隐藏窗口，退出码透传）。

## 2. 各 wrapper 实际运行什么（只读）

- **`deploy\run_picks.cmd`**（`\dsh-picks` 15:20）：
  - `node deploy\picks_guard.js`（仅真正交易日 15:05–23:30 放行，否则 exit 0 SKIP）
  - `PICKS_PANEL_CACHE=0 / PICKS_MEMPEAK=1 / PICKS_GC_AT=0.45`
  - `node --expose-gc --max-old-space-size=5120 src/server/close_chain.js --only=picks,leftside --refetch`
  - → **只跑 picks、leftside**，不跑 bars / acadlong。
- **`deploy\run_loop.cmd`**（`\dsh-loop` 17:30）：`node scripts\loop.js --once --auto-commit --health-session=auto`（Loop Engineering agent；`--auto-commit` 存在；未传 `--allow-baseline-update/--allow-push/--allow-restart`）。它有自己的「健康驱动数据动作（重跑 sectors / bars / index / picks / leftside）」逻辑；**是否/如何涵盖新步骤 `acadlong`：未核实（本轮只读范围外）**。上次结果=1（有轮次失败或台账未写）。
- **`deploy\run_dashboard.cmd`**（`\dsh-dashboard`，**已禁用**）：设 `BARS_APPEND=1`、`BARS_CONC=8`、`CYQ_CONC=8`、**`CHAIN_SKIP=picks,leftside`** → `node --expose-gc --max-old-space-size=4096 server.js 8008 --host=127.0.0.1`。服务进程内的「快照成功后收盘链」（`close_chain.run`，`CHAIN_SKIP=picks,leftside`）会按步骤表顺序跑 **bars → acadlong → index → events → sectors → cyq → poolguard → history → …**；但该任务 Disabled ⇒ 本会话里 **8008 未运行** ⇒ 这条触发链当前不会自动发生。

## 3. 结论（事实 + 含义）

1. **当前处于启用状态的定时任务里，没有一条会自动跑 `acadlong`**：`\dsh-picks` 只跑 picks,leftside；`\dsh-loop` 是环路 agent（未核实是否覆盖 acadlong）；`\dsh-dashboard` 被禁用（8008 未运行）。
2. 因此，R56 的 `acadlong` 每日自动刷新要生效，需要你（任选其一，**均需你授权后再做，本轮未做**）：
   - **(i) 启用 `\dsh-dashboard` 任务/让 8008 服务跑起来**：其进程内收盘链（`CHAIN_SKIP=picks,leftside`）会包含 `acadlong`（按表在 bars 之后）；或
   - **(ii) 新增/调整定时任务**（例如每日 15:10 起 `close_chain --only=bars,acadlong,cyq,…` 或把 acadlong 并入现有 picks 前置步骤；注意 acadlong 全量约 2–2.4h、需要 8787 可用；`--refetch` 只按掉窗口守卫）。
3. **相关既有现象（非本轮改动引起）**：`\dsh-picks` 15:20 的 picks 只读现有 `daily_bars_long.js`；若当天没有 bars 刷新（8008 未跑），picks 会用上一交易日的长历史（今天底座覆盖到 2026-12-18）。`\dsh-loop` 上次结果=1。
4. 手动补跑办法（已验证路径）：`node src/server/close_chain.js --only=acadlong`（或直接调用 `src/fetch/academic_long_bars_fetch.js` 的 `refresh(DATA)`），≥15:05 才工作；当天已成功则 skipped。
5. 本会话中 8787 正在被真实 `acadlong` 验证运行占用（约 2h），期间不要并发手动触发第二条 acadlong（`close_chain.run` 有进程内 RUNNING 锁，但手动 `refresh()` 不受该锁约束——两个并发 builder 会各自回源、浪费上游配额）。

### 3.1 补充（第 61 轮只读）：loop 的 `data.chain-step` 动作对 `acadlong` 的超时风险

- `src/core/loop_observe.js`：`products.stale / lagging / missing` 是**步骤 key** 列表（`x.key`）；`acadlong` 已进 `STEPS` 且 `products:["daily_bars_long.js"]`、`window:"close"` → 当 `daily_bars_long.js` 落后/缺失时，`obs.products.*` 可能同时含 `bars` 与 `acadlong`。
- `src/core/loop_diag_rules.js:180/193/204/225`：对 stale/missing/lagging 的每个 key 发 `{ action:"data.chain-step", args:{ step:k } }` → **可能发出 `step:"acadlong"` 的动作**。
- `src/core/loop_act.js`（~112–116 行）的 `data.chain-step` runner：`const heavy = /^(picks|leftside)$/.test(step)`，`node --expose-gc --max-old-space-size=(heavy?8192:4096) src/server/close_chain.js --only=<step>`（+ `--refetch` if args.force），**timeout = args.timeoutMs || (heavy ? 120 : 30) 分钟**。
- 结论：`acadlong` 不在 heavy 名单 → 若 loop 执行该动作，**30 分钟**超时；而全量实测 **~145 分钟**（2628 只、每只约 3.3s、网关并发 4）→ 子进程会在 30 分钟被杀死、记作失败；若带 `force` 还可能在白天把上游撞上。**建议（需用户授权后才改）**：把 `acadlong` 放进 long-running 名单并把超时给到 ≥180 分钟，或让 loop 不自动对 `acadlong` 发动作（只允许手动/由 8008 进程内链触发）。本轮**未改** loop 代码。
- 另：`loop` 的 `data.chain-step` 复用 `close_chain.run` 的串行锁（进程内），但手动直接调 `refresh()` 不受该锁约束（§3 第 5 条）。
- **第 62 轮已修（超时那一半）**：`src/core/loop_act.js` 的 `data.chain-step` 超时表达式改为 `(a.args && a.args.timeoutMs) || (heavy ? 120 : step === "acadlong" ? 200 : 30) * 60 * 1000` —— `acadlong` 单独给 **200 分钟**（全量实测 ~145 分钟）；`args.timeoutMs` 仍可覆盖；堆仍 4096MB（acadlong 是取数+打包，不是 picks 那种内存峰）。`test/test_academic_long_bars_fetch.js` §10 静态钉住（32 项通过）；lint ✓；`test_loop.js` 59、`test_loop_calendar.js` 88、`test_loop_regressions.js` 97、`test_loop_manual_cli.js` 72 通过；acceptance 16/16、pack_deploy --check ✓、ws_size 19633/570 不变。
- **尚未做（仍需用户决策）**：是否让 loop 自动执行 acadlong（现在超时够了，但一轮可能跑 3 小时+）；是否启用 `\dsh-dashboard`（8008 进程内链）/ 新增定时任务。本轮只修了超时不匹配，未改任何任务/服务/环境。

### 3.2 第 63 轮：用户决策与执行进度（2026-12-20 19:10–19:45）

**用户决策**（ask_user_question 回答）：① 每日自动刷新 = **启用 `\dsh-dashboard`（跑 8008 服务，恢复进程内收盘链）**；② **从 loop 自动动作中排除 `acadlong`**。

**已做（本轮）**：
1. **loop 自动动作排除 `acadlong`**（D:\dsh 代码）：`src/core/loop_diag_rules.js` 四个 actions 过滤器都加了 `k !== "acadlong"` / `x.key !== "acadlong"`（missing、stale、ancient/staleErrDays、lagging 四类；evidence 文本照旧列出事实，只是不再生成 `data.chain-step[acadlong]` 动作）。`test/test_academic_long_bars_fetch.js` 增 §11 静态钉（`!== "acadlong"` 恰 4 处）→ **33 项通过**。
2. **测试期望按排除更新**（`test/test_loop_report.js`）：`NCHAIN150` 后增 `NOAUTO150`（STEPS 里 key==="acadlong" 的个数）；N150/N153/N156 的「--skip 砍掉 N 条」期望改为 `NCHAIN150 - SUPP150 - NOAUTO150` → `test_loop_report.js` **111 项通过**。
3. **意外发现并修复**（`test_loop_cli.js` N248 全量真 spawn：每个 CLI 入口未知标志须退 2）：`tools/academic_long_bars_build.js` 与 `tools/academic_kline_sync.js` 的未知参数此前退 1 → 改为带 `e.exitCode = 2` 并在 catch 里 `process.exitCode = (e && e.exitCode) || 1`（`--help` 仍 0；其它错误仍 1）。→ `test_loop_cli.js` **77 项通过**。
4. **8008 服务用 academic 8787 的凭据**（供进程内链的 acadlong 步骤使用）：
   - 密钥值只写入用户目录凭据文件 `C:\Users\lifanjie\.dsh-academic\api-key.txt`（`icacls` 限制为当前用户 + SYSTEM；**不进仓库、不进报告、不打印**），并验证可读（长度 36、前缀 `afk_`）。
   - `D:\dsh\.env`（已 `.gitignore` 的凭据文件）追加两行：`ACADEMIC_API_BASE=http://127.0.0.1:8787`、`ACADEMIC_API_KEY_FILE=C:\Users\lifanjie\.dsh-academic\api-key.txt`（不含密钥本身）。`env_file.js` 验证：keys=6、`load → {loaded:true, keys:6, added:6}`。`server.js` 启动时即 `env_file.load(.env)` → 其 spawn 的 builder 继承 `ACADEMIC_API_KEY_FILE`/`ACADEMIC_API_BASE`（builder `readKey`：`env.ACADEMIC_API_KEY` 优先，否则读 `env.ACADEMIC_API_KEY_FILE`）。
   - 未启用任何 `ACADEMIC_*_PRIMARY` 适配器开关（那些是另一项决策，保持原样）。
5. **`\dsh-dashboard` 任务的启用：刻意推迟到本轮真实运行（job `pwsh-3dfb931810264036`，ETA ≈20:50）结束后再做**。原因（已读代码）：`src/server/boot_timers.js` 在服务启动 8 秒后无条件 `runChain("启动补算")`；若现在启动 8008：① 周日 `existingFresh(daily_bars.js)`（gen 日期 12-18 ≠ 今天）为 false ⇒ `bars_fetch` 会全量重取并重写 `daily_bars_long.js`；② 随后链里的 acadlong 步骤会与正在跑的手动 refresh **并发写同一个 `%TEMP%\dsh-academic-long-bars\rows\20261220` 目录并各自回源**（8787 网关并发 4，之前实测并发会 REALTIME_BUSY 503），且两边都写同一个 candidate 文件——有互相拖慢/失败的风险。故顺序：**先让手动运行收尾（marker 写成功）→ 再启用 `\dsh-dashboard` 任务**（届时启动补算链会跑 bars→acadlong（rows 全缓存，重建很快）→…→cyq）。

**其余本轮测试/门禁**：lint ✓ 6 规则；`test_loop.js` 59、`test_loop_calendar.js` 88、`test_loop_regressions.js` 97、`test_loop_manual_cli.js` 72、`test_loop_round.js` 81、`test_loop_safety.js` 80、`test_loop_cleanup.js` 50、`test_academic_long_bars_build.js` 28 通过。

**真实运行进度**：19:40:53 本地 `[acadlong] progress got=1150 failed=0/2628 wall=2534s`（续跑后 872 只/2534s ≈ 0.34 只/s → ETA ≈20:50），rows=1189；底座仍 48,340,503 bytes。

### 3.3 第 64 轮（只读核查 + 门禁复跑，无代码变更）：`bars_fetch.existingFresh` 与新旧底座的头部印记兼容性

- `src/fetch/bars_fetch.js:448-458` 的 `existingFresh(outName)` 只读文件**前 400 字符**，用 `/gen:"(…)T(…):(…)/` 或 `/于 (YYYY-MM-DD)T(HH):(MM)/` 取生成时间；`m[1] !== today` 或（现在 ≥15:05 且生成 <15:05）→ false。`bars_fetch.js:470`：`existingFresh(OUT_NAME) && existingFresh(LONG_NAME)` 才 `skipped:"当天文件已是最新"`。
- **实测（node 读头部）**：当前生产底座（R56 原型候选）头是 `/* daily_bars_long.js (CANDIDATE SAMPLE — built by academic_long_bars prototype …` → 正则 **不匹配** → `existingFresh(LONG_NAME)=false`；备份（旧 bars_fetch 产物）头是 `…由 bars_fetch.js 于 2026-12-18T17:31:43+08:00 生成` → 匹配 `于 2026-12-18T17:31`。
- **正式 builder（本轮真实运行正在用的 `tools/academic_long_bars_build.js:74`）**头一行：`/* daily_bars_long.js — 日线缓存候选（由 academic_long_bars_build.js 于 " + meta.gen + " 生成；…`，`meta.gen = isoLocal()`（本地时间带 +08:00，如 `2026-12-20T19:50:12+08:00`）。计算：前缀 63 字符，时间戳结束在偏移 88（<400）→ 匹配 `于 2026-12-20T19:50`。⇒ 真实运行把底座换成 builder 产物后，`existingFresh(LONG_NAME)` 在「当天 ≥15:05 生成」时返回 true → 下一个 5 分钟链触发时 bars 步会 `skipped:当天文件已是最新`，**不会**每 5 分钟重复 bars→acadlong 重写循环（这正是启用 dashboard 前必须确认的点）。
- **启用 dashboard 的前置条件（本轮结论）**：等真实运行成功并确认 `daily_bars_long.js` 头部出现 `于 2026-12-20T…`（builder 产物）**之后**再启用 `\dsh-dashboard`。当前底座仍是 R56 原型候选（无「于」印记）——若此刻启用：启动补算链的 bars 步会因 `existingFresh(LONG)=false` 重抓并重写底座，然后 acadlong 与手动运行并发（同 §3.2 第 5 条），必须避免。
- **本轮门禁（R62/R63 改动后全绿）**：lint ✓ 6 规则、acceptance 16/16、check_requires 622/1165 ✓、pack_deploy --check ✓、ws_size 19633/570/97/16.76（`reports/evidence/dsh-round64-freshness-guard-check.txt`）。
- **真实运行进度**：19:46:42 本地 `got=1300 failed=0/2628 wall=2972s`（续跑后 1022 只/2972s ≈ 0.344 只/s → ETA ≈20:50）；rows 1320+；底座仍 48,340,503 bytes（mtime 17:01:24）；`last_build.json` 尚未写出。

### 3.4 第 65 轮（等待真实运行收尾期间的就绪核查，无代码变更）

- **8008 探活/日志事实（只读）**：`server.js` 在 `GET /api/health` 返回健康 JSON（`server.js:805/813`，非 GET → 405）；`DATA = D:\dsh\data`（`data_root.js`）；`run_dashboard.cmd` 的日志 = `D:\dsh\data\logs\dashboard-<YYYYMMDD>.log`（本地日期；`*>` 重定向为 UTF-16LE 带 BOM —— 读取时需按 utf16le 解码，否则出现字间空格）；enabling 后第一步可先 `node -e` TCP 探 127.0.0.1:8008 或 HTTP GET `/api/health`。
- **新增只读核查脚本 `reports/evidence/dsh-round65-post-run-check.cjs`**：打印运行日志末尾（`progress/RESULT/EXIT`，已处理 UTF-16LE）、`last_build.json`、底座 `size/mtime/sha256/头部前 110 字符/existingFresh 正则匹配`、marker 与底座一致性、temp rows 计数。当前输出（19:49:52 本地）：日志末尾 `progress got=1350 failed=0/2628 wall=3101s`；无 `RESULT/EXIT`；marker 不存在；底座 `48,340,503 bytes / mtime 2026-12-20T09:01:24.111Z / sha256 5A14C700…E8B985`；头部 `CANDIDATE SAMPLE — built by academic_long_bars prototype` → `existingFresh regex: NO MATCH`；temp rows 1387 files。
- **真实运行**（job `pwsh-3dfb931810264036`）：19:48:59 `got=1350 failed=0/2628 wall=3101s`（续跑后 1072 只/3101s ≈ 0.346 只/s → ETA ≈20:50），rows 1366→1387；未到收尾，未启用 dashboard。

### 3.5 第 66 轮（2026-12-20 20:47–20:58）：真实运行成功 + `\dsh-dashboard` 启用 + 进程内链实测通过 ✅

**1) 手动真实运行（job `pwsh-3dfb931810264036`）完成，exit 0**（20:47:24 本地）：
- 日志：`[acadlong] progress got=2628 failed=0/2628 wall=6644s` → `候选写入：…\candidate\daily_bars_long.candidate.js codes=2628 bytes=48340694 | got=2628 cached=278 failed=0 len={"eq640":2541,"lt640":87,"gt640":0} wall=6644s` → `RESULT {"saved":true,"reason":"academic 长历史已重写 daily_bars_long.js：codes=2628 got=2628 日历 2024-05-06→2026-12-18（640，6646s）","codes":2628,"wallSec":6646,"prunedRowsDirs":0}`；job 状态 `completed, exit code 0`。
- marker：`{"day":"20261220","at":"2026-12-20T18:56:39+08:00","ok":true,"codes":2628,"got":2628,...,"targetBytes":48340694,"targetMtimeMs":1797770844688,"candBytes":48340694,"wallSec":6646}`；底座 48,340,694 bytes、mtime 20:47:24、sha256 `08D4EE6D92171782DAB7E5E03ADE9693C08BE7F7F2774A50AE8D697D053FF9A6`、头部 `…（由 academic_long_bars_build.js 于 2026-12-20T20:47:24+08:00 生成；…` → `existingFresh regex: 于 2026-12-20T20:47` ✓；marker 与底座一致 ✓；temp rows=2628。
- `verify-full`（candidate=R56 备份副本 `.orig.js` 2628 码；base=新底座）→ exit 0：`identical(all c/v/o/h/l/ld/y0)=2628 diff=0 fieldDiff={"c":0,"v":0,"o":0,"h":0,"l":0,"ld":0,"y0":0}`、`datesEq=true lensBad=0 missing=0 extra=0`。证据 `reports/evidence/dsh-round66-verify-real-run-vs-backup.txt`。
- 门禁（底座替换后，20:47）：lint ✓ 6 规则（ws_size files=19634 含新增 `last_build.json`，在 ±12 容差内、mb=570）、acceptance 16/16、pack_deploy --check ✓。

**2) `\dsh-dashboard` 已启用（用户决定；20:48:30 `schtasks /change /tn "\dsh-dashboard" /enable` → Next Run 20:50:00）**：
- 20:50:02 `node server.js 8008` 启动（PID 1320，wscript→run_hidden.vbs→run_dashboard.cmd，env 由 `.env` 提供 `ACADEMIC_API_BASE`/`ACADEMIC_API_KEY_FILE`）；20:50:26 端口 8008 open；`GET /api/health` → **401**（需认证，说明服务在响应）；任务 Status=Running（wrapper 等待 server 进程）。
- **进程内「启动补算」15/15 成功（399.2s）**（`CHAIN_SKIP=picks,leftside` → 15 步）：
  - `[bars]` 周日 append 0/2586 → 回退全量（腾讯 2607 成功 / 失败 3 / 保留旧缓存 42）62.2s → `daily_bars.js`（2649 只）+ `daily_bars_long.js`（约 47561KB）。
  - **`[启动补算] [4/15] acadlong OK 63.4s academic 长历史已重写 daily_bars_long.js：codes=2649 got=2649 日历 2024-05-06→2026-12-18（640，63s）`** —— `[acadlong] progress got=2649 failed=0/2649 wall=61s`、`候选写入 … codes=2649 bytes=48703172 | got=2649 cached=2628 failed=0 len={"eq640":2561,"lt640":88,"gt640":0} wall=61s`（2628 旧缓存 + 21 只新码回源；用 server 的 `.env` 凭据成功！）。
  - 之后：index OK 1.3s；events OK 34.5s、sectors OK 11.4s、cyq OK 146.1s（2595 成功/15 失败）；poolguard OK 96.6s；history 0.4s；backtest 1.8s；sentiment 0.0s；futuresBars 8.2s；night 2.2s；alerts 0.3s；`[chain] 启动补算 结束：成功 15 / 跳过 0 / 失败 0（399.2s）`。
- 重新核对：marker `at 20:51:17, codes 2649, targetBytes 48703172, targetMtimeMs 1797771141127` 与底座一致 ✓；底座 48,703,172 bytes、mtime 20:52:21、sha256 `912584BACBD3596DDF68E04D43CD76912A95798FAB6241BC5AFC19C373F3015A`、头部 `…于 2026-12-20T20:52:20+08:00…` ✓；temp rows=2649。
- `verify-full`（备份 2628 vs 现底座 2649）→ exit 0：`missingFromCandidate=21 extraInCandidate=0 datesEq=true lensBad=0`、`identical=2628 diff=0 fieldDiff 全 0`；缺的 21 只是 bars 步新增码（300044,300078,300081,300427,300730,600606,600868,603668,603825,920268,920876,000078,000796,000881,000926,000955,002256,002258,002320,002369,002617）。证据 `reports/evidence/dsh-round66-verify-after-chain-vs-backup.txt`。
- 服务器保持运行（PID 1320，端口 8008）；未执行 git commit/push；未改动任务计划以外的系统设置。

### 3.6 第 67 轮（2026-12-20 20:59–21:32）：启用后稳态核查 + 用户选定下一阶段四项优先

- **稳态核查（只读）**：`data/chain_last_run.json`（20:56:49 写）：`at 2026-12-20T12:56:49.608Z, label "[启动补算] ", counts {ok:15, skipped:0, error:0}, ms 399215`；15 步全 ok，`acadlong` 条目 `{"status":"ok","ms":63433,"detail":"academic 长历史已重写 daily_bars_long.js：codes=2649 got=2649 日历 2024-05-06→2026-12-18（640，63s）","changed":["daily_bars_long.js"]}`。端口 8008 仍 open（PID 1320）；日志无新增链触发（周日无快照）。
- **幂等守卫实测**：直接调 `refresh(DATA,{log:noop})`（不联网，读 marker）→ `{"saved":false,"skipped":true,"reason":"当天已生成（academic 长历史 2026-12-20T20:51:17+08:00；codes=2649）"}` ✓（日 + target bytes/mtime 命中即跳过）。
- 证据 `reports/evidence/dsh-round67-post-enable-state.txt`。
- **用户选定下一阶段优先（ask_user_question 多选）**：① 新能力 **`/api/uskline`（美股日K）**；② 新能力 **`/api/futures`（外盘期货快照）**；③ **`/api/fx` 决策**；④ **修停牌错位（长历史按日期对齐）**。→ 后续轮次按此顺序推进；①② 属契约变更（academic 新 realtime capability + provider + bridge action + realtime_policy + 测试 + 文档生成；D:\dsh 加 opt-in 适配器）。
- 初步只读摸底：`D:\dsh\server.js:458-545`：`/api/uskline` 响应 `{list:[{symbol, closes:[{d,c}]}]}`（取近 5 日收盘；symbol 形如 `usAAPL`? 由调用方传），`serveFutures` 走 `FuturesFetch.fetchQuotes(codes,{fresh})` → `{ok, items:[…], …}`（codes 白名单 `^(hf|nf)_[A-Za-z0-9]{1,14}$`，≤60）；academic 侧 realtime_policy 现有 18 个能力（`… kline, flash, indexConstituent`），catalog 是 `CAPABILITY_CATALOG` 数组（83 项，`CAPABILITY_IDS` 派生）。

## 4. 证据

- `schtasks /query /tn \dsh-picks|\dsh-loop|\dsh-dashboard /fo list /v`（2026-12-20 18:59 本地）。
- `D:\dsh\deploy\run_hidden.vbs`、`run_picks.cmd`、`run_loop.cmd`、`run_dashboard.cmd`（只读）。
- 未改任何任务/服务/环境；仅为学术研究数据整理，不构成投资建议。
