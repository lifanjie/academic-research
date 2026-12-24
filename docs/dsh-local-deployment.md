# DSH 本机接入与字段验收

2026-12-23 在 Windows 本机部署。两个进程都只监听 127.0.0.1。数据服务使用统一 API Key，DSH 继续要求原登录。此配置未注册开机自启，也未发布公网服务。已接入的能力优先走本机服务。旧源仍可能被调用，现阶段不能按全量切换验收。

## 启动与复核

使用已有的 Node、Python、AKShare 1.20.81 和 BaoStock 0.9.3 环境。在两个 PowerShell 窗口分别运行。先检查端口占用，已运行时不启动第二份。

~~~powershell
Get-NetTCPConnection -State Listen -LocalPort 8787,8008 -ErrorAction SilentlyContinue
Set-Location D:\academic-research
node api/server.js --require-key --port 8787
~~~

在 DSH 根目录的本地 .env 配置 ACADEMIC_API_BASE=http://127.0.0.1:8787 和 ACADEMIC_API_KEY_FILE 指向持有只读权限的本机密钥文件。保持密钥及 .env 在版本库和部署包之外。更换密钥后重新启动 DSH 清理进程内缓存。

~~~ini
ASHARE_QUOTE_PRIMARY=0
ACADEMIC_QUOTE_PRIMARY=1
ACADEMIC_QUOTE_ENRICH=1
ACADEMIC_QUOTE_TIMEOUT_MS=120000
ACADEMIC_SNAPSHOT_PRIMARY=1
ACADEMIC_MINUTE_PRIMARY=1
ACADEMIC_PX_PRIMARY=1
ACADEMIC_KLINE_PRIMARY=1
ACADEMIC_BARS_PRIMARY=1
ACADEMIC_FLOW_PRIMARY=1
ACADEMIC_NEWS_PRIMARY=1
ACADEMIC_LHB_PRIMARY=1
ACADEMIC_BLOCK_PRIMARY=1
ACADEMIC_RELEASE_PRIMARY=1
ACADEMIC_FIN_PRIMARY=1
ACADEMIC_BOARD_PRIMARY=1
ACADEMIC_USKLINE_PRIMARY=1
ACADEMIC_US_INDEX_PRIMARY=1
ACADEMIC_FUTURES_PRIMARY=1
ACADEMIC_DOMESTIC_FUTURES=1
ACADEMIC_FUTURES_TIMEOUT_MS=90000
ACADEMIC_FX_PRIMARY=1
~~~

本次部署在 DSH 进程内关闭推送、禁用启动时补算。定时快照、新闻入库、正常盘后补算与自动归档仍会执行，可能更新本地业务数据。

~~~powershell
Set-Location D:\dsh
$env:ALERT_OFF="1"
$env:H1H2_OFF="1"
$env:NEWS_PUSH_DAY_OFF="1"
$env:DSH_SKIP_STARTUP_CHAIN="1"
node --expose-gc --max-old-space-size=4096 server.js 8008 --host=127.0.0.1
~~~

访问 http://127.0.0.1:8008/storage_dashboard.html 并通过正常登录进入。以下只读检查在 DSH 根目录运行。第一条通过 DSH 自身的转换代码核对快照字段、缺码状态和单只日线。缺项返回 2，取数失败返回 1。第二条只验收期货主源，不走旧源，也不写业务文件。

~~~powershell
node tools/academic_coverage.js
node -e "require('./src/shared/env_file').load('.env'); const f=require('./src/fetch/futures_bars_fetch'); f.run({dry:true,academicOnly:true}).then(r=>{if(r.meta?.codes!==f.loadCodes().length)process.exitCode=2})"
~~~

回退单个适配器时，将对应 PRIMARY 置 0 并重启 DSH。停用主行情时检查 SNAPSHOT、QUOTE、QUOTE_ENRICH，恢复部署前的 ASHARE_QUOTE_PRIMARY。该操作不会自动回滚此前定时任务生成的数据。多实例部署、来源限制与缓存隔离见 [多源部署](api/multi-source-deployment.md)。

## 字段与证据

| DSH 路径 | 本机能力和转换 | 现场验证及缺口 |
|---|---|---|
| 股票池、/api/ulist、快照 | aShareSpot，limit=6000、enrich=dsh。f5 股除以 100 转手，f6 元，f8 百分数，f9 滚动 PE，f20/f21 亿元乘 1 亿转元 | 2639 个代码匹配 2637，2635 个正价格。滚动 PE 与动态 PE 口径有差异。全球行情未迁移 |
| 主力资金 | f62 元，f184 百分数，f66 超大单净额。东财批量 `ulist.np`（600 代码/批，请求代码 ≤1800 才启用）可用时三字段同源取东财；受限或超过上限时只用腾讯主力净额及同源占比 | 2026-12-23 23:50 单只 `aShareSpot?code=sh600519&enrich=dsh` 返回 main_net=263015744、main_pct=5.64、super_large_net=-2191728、flow_source=eastmoney；1300 代码批量 2.4s 全部含 main/super。全市场 enrich（5583 代码/10 批）触发东财批量限流，见下节限制与临时保护 |
| 时间 | 用 600519 同源分钟线与价格、时刻校验批次交易日，结合各证券时分秒推算 f124 | 2630 条。属于推算时间，非逐只原始时间戳。批次交易日只投一次票 |
| 缺码 | companyProfile 加 prefer=baostock 查询 listing_status 和 delisted_date | 601059 信达证券 2026-10-19 退市，000627 *ST 天茂 2025-09-30 退市。保留历史和原股票池 |
| 日线、筹码、股性、指数 | kline，个股收盘后优先 akshare_sina，前复权。prefer 仅在已允许的来源内重排，故障降权仍生效 | 600519 取齐 640 根到 12 月 23 日。指数样本 1000 根。未全池重建，部分源最新日期滞后 |
| 价格与分时 | quote、minute | 个股分钟样本包含价格、时间、量、额。不能代替分钟净流入或竞价轨迹 |
| 美股 | usKline（历史日线）+ 新增 usSpot（sina_us 实时报价，ACADEMIC_US_SPOT_PRIMARY=1） | usKline 四指数与 AAPL 各 5 条到 12 月 22 日；usSpot 2026-12-23 23:42 实测 DSH 全清单 196/196（193 新浪 + 3 腾讯回退），267ms，无 suspect；详见下节 |
| 期货与汇率 | futuresKline、futuresSpot、fxSpot | 期货日线 45 个品种返回，按源交易日保留并排除北京时间未来日期。实时快照本次 40/45，详见下节 |
| 板块与快讯 | sector 分行业和概念，flash 或 news | 行业 90、概念 387。flash 受限时 news 可用。北向成交额、融资余额占比及三日买入额等仍需原链 |
| 限售解禁 | restrictedRelease，scope=market，start_date 和 end_date 跨度最多 180 天 | 2026-11-23 至 2027-04-22 经 DSH 鉴权取得 636 批。按日期升序保留同股同日多批次。股、元、百分数还原为万股、万元、原始比率。与 12 月 23 日 21:25 事件文件对照，池内 265 批逐项匹配。 |
| 大宗交易 | blockTrade，scope=market，每段最多 7 个自然日 | 2026-11-23 至 12-23 共 5 段，DSH 经鉴权取得 2,317 笔、700 只股票。金额为元，服务折溢率为百分数，DSH 转回原始比率。任一段达到 5,000 条、缺字段或过期，整窗回退。旧文件 741 条均能在完整结果找到对应字段值，未验证重复笔数一一对应。取每股最近三笔后为 747 条，122 只股票与旧文件存在差异，包括同日多笔顺序及旧文件记录缺失。 |
| 龙虎榜与事件 | lhb、lhbAgency、limitUp、brokenBoard、disclosureSchedule、earningsReport、institutionalResearchObjects | 2025 年报至 2026 三季报共 10,443 条，池内 2,630 条最近实际披露日期全部匹配。2026 年报请求返回 502，仅从首个未完整报告期开始兜底。调研对象已由新增的 institutionalResearchObjects 提供（见下）；席位代码、交易分组 ID 和业绩预告区间仍有缺口 |

东财限流时沿用统一冷却，不强制重试。未增加未授权来源。2026-12-23 用户确认新增东财分钟资金流桥接、东财批量资金流补齐（评估后）与新浪美股实时 `sina_us`；尚需补齐集合竞价、港股/全球指数实时、部分外盘期货及上表其余缺口。验收时检查服务端实际 source、meta.attempts、meta.stale 与字段覆盖，不能只看开关、HTTP 200 或晚补成功。

## 2026-12-23 字段补充：机构调研对象

- academic 服务新增第 101 个能力 `institutionalResearchObjects`（domain=机构动向）：基于已批准的 AKShare `stock_jgdy_detail_em`（东方财富机构调研明细）按 `code|research_date|announcement_date` 聚合，输出 `reception_object`（调研机构名称去重后用顿号连接）、`institution_count`、`institution_types`、`reception_mode`、`reception_place`、`research_date`、`announcement_date`；不新增数据源。已加入 `config/realtime_policy.json`（TTL 1h / stale 2h）与 synthetic 样例，重生成 API 与数据字典文档。
- 实测（2026-12-23 22:26–22:32 本地）：`date=20261215&limit=5` 返回 raw_count=1825、count=5（13.5s）；`date=20261123&limit=5000` 返回 raw_count=10778、count=1327 个调研事件，全部含 `reception_object`，机构名称最多 197 家/次（74.8s）。实网响应 source=akshare、meta.authorization=open-licensed。
- DSH 侧 `src/fetch/academic_data.js` 新增 `institutionalSurveys(from,to)`，把对象汇总转换为 `events_fetch` 原有行形状（`SECURITY_CODE/NOTICE_DATE/RECEIVE_START_DATE/RECEIVE_OBJECT/RECEIVE_PLACE`）；`academic_feeds.surveyRows` 由 `ACADEMIC_SURVEY_PRIMARY=1` 控制，`events_fetch` 优先走该适配器、失败或未启用时回退原查询。实测 30 天窗口（2026-11-23~12-23）通过 academic 8787 取回 1308 条事件、覆盖 963 只，1308 条均含 `RECEIVE_OBJECT`（74.96s）。DSH `test/test_academic_data.js` 14/14、相关回归 17/17、`scripts/lint.js` 通过。
- `.env` 已追加 `ACADEMIC_SURVEY_PRIMARY=1`。DSH 8008 已重启多次，最终于 2026-12-24 00:10 左右重启（新 PID 11092，保留 `ALERT_OFF/H1H2_OFF/NEWS_PUSH_DAY_OFF/DSH_SKIP_STARTUP_CHAIN` 启动环境），新代码和新开关已加载；8008 健康接口无凭据仍返回 401，登录态页面未验证。学术数据服务 8787 已重启（PID 20072）并加载新能力，`GET /api/v1/realtime/institutionalResearchObjects?date=20261215&limit=3` → 200 / source=akshare / count=3 / 13.3s。
- 限制：响应耗时随起始日期回溯长度增长（30 天约 75s，受 DSH `feed.request` 120s 超时约束，接近上限时应关注超时风险）；机构名称以东方财富明细披露为准，`reception_object` 是名称去重聚合而非原始单个 `RECEIVE_OBJECT` 文本；不含调研纪要与问答正文。

## 2026-12-23 字段补充（续）：分钟资金流、超大单净额、美股实时

- 用户确认（本会话 `ask_user_question`）：① 授权新增东财分钟资金流桥接；② 授权新增 `sina_us` 实时报价 Provider；③ 超大单净额允许评估其他公开来源。确认记录分别保存在 `licenses/eastmoney-minute/USER-AUTHORIZATION.md`、`licenses/sina_us/USER-AUTHORIZATION.md`、`licenses/eastmoney-fundflow/USER-AUTHORIZATION.md`（均为用户确认记录，不是第三方许可原文）。
- 能力与 Provider：截至 2026-12-24 00:10，catalog 从 101 增至 **104** 个能力（新增 `fundFlowMinute`、`fundFlowBatch`、`usSpot`）；新增 Provider `eastmoney_minute`（`fundFlowMinute`，`src/eastmoney_minute_provider.js`）、`eastmoney_fundflow`（`fundFlowBatch`，`src/eastmoney_fundflow_provider.js`）与 `sina_us`（`usSpot`，`src/sina_us_provider.js`）；`config/realtime_policy.json` 共 51 个能力（新增均不启用 SWR）。数据源注册 41 个（启用 33 个）。
- 东财桥梁：`scripts/akshare_bridge.py` 新增白名单 action `fund_flow_minute`（`push2 fflow/kline/get klt=1`）与 `fund_flow_batch`（`push2 ulist.np/get`，600 个 secids/批，返回 f62/f184/f66）；`src/akshare_bridge.js` 将两者加入 `EASTMONEY_ACTIONS` 冷却范围。`aShareSpot?enrich=dsh` 改为先批量取东财资金流（替代会触发限流的 `stock_fund_flow_individual_rank_em` 逐页全市场排名）；若批量失败则保持 `flow_source=tencent` 且 `super_large_net=null`，不混用分档口径。
- 分钟资金流实测：`GET /api/v1/realtime/fundFlowMinute?code=sh600519&limit=5` → 200 / source=eastmoney_minute / count=5 / 1.388s；Provider 直调返回 240 行（2026-12-23 09:31→15:00，时间升序，单位元）；DSH `academic_flow_minute.getMinuteFlow('sh600519')` 经 8787 返回 240 行 / 1.505s，首行 main_net=7110425、super_large_net=-14959139，末行 main_net=263015746、super_large_net=-2191730。DSH `/api/fflow?klt=1` 后端与桌面/移动端前端均改为本机 `/api/fflow` 优先、失败回退东财直连；壳缓存 `dsh-shell-v281`。`test/test_flow_order_academic.js` 11 项、`test/test_quote_source_academic.js`/`test/test_px_order_academic.js` 通过；DSH `scripts/lint.js` 通过。
- 超大单净额实测：`fund_flow_batch` 实网 1300 个股票代码（3 批）→ 2415ms，返回 1300 行，`withMain=1300`、`withSuper=1300`；单只 `GET /api/v1/realtime/aShareSpot?code=sh600519&enrich=dsh` → 200 / source=akshare / 22.45s，supplements `a_share_spot_tx.count=5584`、`fund_flow_batch={count:1,rows:1}`，行值 main_net=263015744、main_pct=5.64、super_large_net=-2191728、flow_source=eastmoney。与 23:42 直接探测的东财 f62/f66/f184 一致（f66 与分钟末值差 2 元为源舍入）。
- 全市场 enrich 限制：23:55 对 `aShareSpot?limit=6000&enrich=dsh` 的一次整请求返回 200 / rows=5583，但 5583 代码拆成 10 批×600 时 `fund_flow_batch` 触发东财 `Push2RateLimitError`（RemoteDisconnected，冷却至 00:00:33），该次 f66 有效值 0；00:00:35 后探测 1000 代码/批立即 RemoteDisconnected（URL/批量过大不可用），600 代码/批仍处于东财冷却期。**临时保护**：`_fetchAShareSpot` 仅当请求代码数 ≤1800（实测 3 批成功）才调用批量东财；超过时记 `supplements.fund_flow_batch.error="BATCH_SIZE_LIMIT"` 并保留腾讯主力口径（`flow_source=tencent`、`super_large_net=null`），不继续扇出。因此当前 DSH 全市场主表 f66 仍未补齐；需下一轮把资金流补齐从全市场快照中解耦/收敛到 DSH 实际代码集合，或降低批次数后再验。
- 美股实时实测：`GET /api/v1/realtime/usSpot?codes=usAAPL,usNVDA,usDJI` → 200 / source=sina_us / count=3 / 100ms（价格 341.66/135.58/49871.1094，时间与中文名由 GBK 解码）；DSH `academic_us.fetchQuotes` 用完整 `US_DEFAULT` 196 个代码实测 → 267ms，196/196 有报价（193 条 source=sina，3 条 OTC/缺失代码回退旧源 source=tencent），无 suspect、无 errors。`us_api.js` 只替换一行调用，新增 `src/server/academic_us.js`；`.env` 已追加 `ACADEMIC_US_SPOT_PRIMARY=1`。
- 当前运行态（2026-12-24 00:12 左右复核）：academic 8787 监听 127.0.0.1，PID **13796**；DSH 8008 已重启监听 127.0.0.1，PID **25112**（启动参数保留 `--expose-gc --max-old-space-size=4096`，并设置原 `ALERT_OFF=1/H1H2_OFF=1/NEWS_PUSH_DAY_OFF=1/DSH_SKIP_STARTUP_CHAIN=1`）；8787 `/api/v1/health` 200，8008 `/api/health` 无凭据 401。未用真实用户登录验证浏览器页面。
- 门禁：`npm test` **443/443**；`api:docs:check`、`data:docs:check`、`academic_data_ops check`（归档 ok=true，errors=0，provider checks=104，warnings 2722 为既有 append-only 重复快照提示）均 exit 0；DSH `lint` 6 条规则通过（源码模块数 255→258）。
- 限制与未决：① 全市场 `aShareSpot?limit=6000&enrich=dsh` 在 23:51 曾因上游新浪 `a_share_spot` 解析异常落入 easyquotation；23:55 返回 5583 行，但 10 批批量东财触发限流，当前以 ≤1800 代码保护；DSH 全市场主表 f66 仍需下一轮解耦/收敛代码集合后再补齐；② 30 天机构调研对象约 75s，接近 DSH 120s 超时；③ 集合竞价、港股/全球指数实时、hf_CHA50CFD/hf_YM/hf_ES/hf_NQ/hf_NK 等海外品种仍保留原链兜底，属于后续轮次。

### 2026-12-24 00:10 补充：按请求代码的资金流批量补齐（fundFlowBatch）

- 新增第 **104** 个能力 `fundFlowBatch` 与 Provider `eastmoney_fundflow`（`src/eastmoney_fundflow_provider.js`，capability `fundFlowBatch`，authRef `licenses/eastmoney-fundflow/USER-AUTHORIZATION.md`）：按代码列表经 `fund_flow_batch` 取 f62/f184/f66，单次最多 1800 个代码（600 代码/批）；synthetic 样例、`realtime_policy`（ttl 30s/stale 120s）与数据源注册均已加入。数据源注册 40（启用 32）、实时策略 51。
- DSH 新增 `src/server/academic_quote_flow.js`：`/api/ulist` 的 `serve` 在 `ACADEMIC_QUOTE_ENRICH=1` 时，只对本次请求的代码调用 8787 `/api/v1/realtime/fundFlowBatch`，把返回的 `main_net/main_pct/super_large_net` 写入 `f62/f184/f66` 并标 `flowSrc="eastmoney"`；来源/授权/结构不符或失败时保留原快照口径，不阻塞行情。全市场 `aShareSpot` 仍负责价格与腾讯/新浪字段，不再依赖全市场 10 批东财；DSH `/api/snapshot` 的 `fillSnapshot` 本轮暂未额外批量补 f66（继续保留腾讯主力口径）。
- 代码与单测：`academic_quote.js` 仅增一行调用；`test_academic_data.js` 新增 `ulist 请求按代码批量补齐 f62/f184/f66，失败保留原快照` 单测，另新增 `test/test_academic_quote_flow.js`（本地 mock HTTP 端到端，2 项通过：成功覆盖 f62/f184/f66 且 `flowSrc=eastmoney`；批量失败保留快照并仍返回 200）；`tools/pack_deploy.js` 登记新模块；`AGENTS.md` 模块数 257→258。DSH `test_academic_data.js` 16/16、`scripts/lint.js` 6 条规则通过；academic `npm test` **441/441**、docs/archive checks exit 0。
- 实网状态：2026-12-24 00:12 本地单次 `GET /api/v1/realtime/fundFlowBatch?codes=sh600519,sz000001,sh688981` → 502 `REALTIME_UPSTREAM_FAILED`（`eastmoney_fundflow: AKSHARE_RATE_LIMITED`；东财冷却至 00:17:00）；本轮未再重试。此前 23:50 单只 enrich 与 23:49 的 1300 代码/3 批批量已成功；冷却结束后需复验 `fundFlowBatch`、`aShareSpot?enrich=dsh` 与 DSH `/api/ulist` 的 f66 端到端值。
- 00:17:09 冷却结束后单次复验 `fundFlowBatch` 仍返回 502 `AKSHARE_RATE_LIMITED`（东财冷却至 00:22:09），未再重试。已用本地 mock（aShareSpot + fundFlowBatch 响应）跑通 DSH `academic_quote.serve` 端到端：请求 `1.600519,0.000001` 返回两行 `f62/f184/f66`（600519 = 263015744/5.64/-2191728，000001 = -33281264/-1.8/-57822768）、`flowSrc=eastmoney`、顶层 `src/flowSrc=academic-research`；真实东财端到端待更长时间冷却后复验。

- 2026-12-24 01:04 **腾讯资金流备援实测**：新增第二 Provider `tencent_fundflow`（`src/tencent_fundflow_provider.js`，用户允许评估其他公开来源后采用；仅 `fundFlowBatch`，单次≤60 代码、并发 4；记录 `licenses/tencent-fundflow/USER-AUTHORIZATION.md`）。`GET /api/v1/realtime/fundFlowBatch?codes=sh600519,sz000001,sh688981` 在东财冷却时返回 **200 / source=tencent_fundflow / count=3 / 1.446s**，三行均 `flow_source=tencent`（600519: main_net=261704000、main_pct=27、super_large_net=84834814；000001: -34011002/25/-52151095；688981: -185494361/21/-53615172）。腾讯 `superFlow` 与东财 f66 分档不同，DSH 已按既有 `flowSrc=tencent` 规则显式标注「腾 / 与东财不可比」，不静默混用。
- DSH `academic_quote.serve("1.600519,0.000001,0.688981",{force:true})` 实网直调（经 8787 aShareSpot + fundFlowBatch）→ **200 / 24.7s / 顶层 flowSrc=academic-research**，三行 f62/f184/f66 如上、`flowSrc=tencent`；`test/test_academic_quote_flow.js` 3 项（含 tencent 标签）通过；DSH `lint` 通过、`acceptance` 16/16、`pack_deploy --check` 通过。当前数据源 41（启用 33），academic `npm test` **443/443**；8787 PID **13796**、8008 PID **25112**。

## 部署验收记录

- 数据服务 443 项测试通过；API 与数据字典检查一致，归档与 104 个能力的合成字段契约检查通过；实时策略开放 51 个能力。
- DSH 打包闭包和约束检查通过。11 项新增适配、竞价和晚补测试通过。看板 605 项通过，5 项覆盖检查未通过。920113 的待日线预计日期缺失，2027 年 1 月交易日历在 AKShare 返回 OUT_OF_RANGE，在 BaoStock 返回 NO_DATA。补链任务已接入日历，只有完整日历才用于预测日期。未修改待日线名单或放宽覆盖要求。
- DSH 完整选股测试本次运行 747 项通过、5 项失败。失败项涉及打包脚本静态窗口、判读文本、位置指标方向、E3 超额、逐股末日。未改选股模型或调整判据。完整测试运行后另有前端、补链和去重改动。
- 竞价任务原来使用进程内的完成标记。本次日志出现同日 72 只终稿生成三次，实际计费不明。已增加同一进程并发去重与重启后同日完整同池复用。手动强制取数和盘中快照不适用。原付费来源未迁入数据服务。
- 回环访问 8787 的目录和 8008 的健康接口，无凭据时均返回 401。已验证 DSH 适配模块带密钥访问服务。未用真实用户登录验证浏览器页面，也未执行全股票池历史重建。

## 期货快照与定时任务

- 12 月 23 日 21 点后用 DSH 的 45 个代码实测，禁用实际兜底后得到 40 行。价格、昨结、开高低、交易日、时间和涨跌幅各 40 个有效值。国内 34 行含持仓和成交量。盘中覆盖率仍需复核。
- 32 个国内品种用 AKShare futures_zh_realtime_sina 逐品种串行查询，仅接受代码完全相符的连续合约。夜盘保留交易日，不能按墙钟日期截断。快照按代码排序后请求，便于共享缓存。
- nf_T0 与 nf_TL0 仅在北京时间工作日 15:30 后尝试，用 futures_zh_contract_realtime_sina 的 15:15 快照与当日 futures_hist_daily_cffex 同品种的开高低收、成交量和持仓量匹配。必须恰好有一个合约符合条件，才采用其 pre_settle。盘中、休市或核对失败时交给兜底。不能用昨收代替昨结。
- hf_CL、hf_GC、hf_HG、hf_NG、hf_SI、hf_ZSD 本次有数据。hf_CHA50CFD、hf_YM、hf_ES、hf_NQ、hf_NK 不在外盘实时接口订阅表内，保留旧源兜底。外盘成交量、持仓沿用 DSH 原契约空置。期货日线与快照覆盖不同。
- /api/futures 和后台告警使用同一个适配器。响应的 academic_codes 表示命中数，fallback_symbols 表示交给兜底的代码，missing 表示仍缺失的代码。收盘后 21:00–21:40 间重启时检查 chain_last_run.json，仅复用同日三个步骤均成功的晚补记录。

在 DSH 目录执行下列只读命令，替换掉实际兜底以单独验收本机源。

~~~powershell
node -e "require('./src/shared/env_file').load('.env'); const codes=require('./src/fetch/futures_bars_fetch').loadCodes().map(x=>x.c); require('./src/server/academic_futures').fetchQuotes(codes,{fallback:async()=>({ok:false,items:[]})}).then(r=>{console.log(r.academic_codes,r.missing);if(r.items.length!==codes.length)process.exitCode=2})"
~~~
