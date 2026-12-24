---
name: academic-data-focus
description: 在数据聚焦项目（D:\academic-research，学术研究数据存储与多源聚合）中执行取数、聚合、归档核验、后台维护与开放许可数据源接入时加载。适用于查看数据状态、排查归档不一致、跑合成样例聚合、检查合规门禁、新增 open-licensed provider、生成状态报告。
---

# 数据聚焦 · 操作手册（2026-12-19 重建版）

> **重建说明**：本文件在 2026-12-19 因过宽的临时全局数字替换事故受损（旧版数字文本不可靠）。经用户明确同意已人工重建为干净版本；历史轮次证据以 `reports/` 报告、`reports/ashareapi-pro-field-coverage-20261218.json` 与命令输出为准。事故记录：`reports/round125-doc-corruption-incident-20261219.md`。

## 0.1 阿里云生产环境发布（2026-12-24）

- **生产 ECS**：`root@47.116.72.228`（Alibaba Cloud Linux 3，Node v22.13.1 / npm 10.9.2）；项目目录 `/opt/academic-research`；systemd `academic-research-api.service`（`127.0.0.1:8787`，4 worker，`--require-key`，`--rate-limit-per-minute 60000`）；nginx `https://lifanjie.cn/academic-api/` → 回环 8787（去前缀）。同机已有 `dashboard.service`(8008) 与 `zhidaapi-site.service`(8765)，发布不得影响。
- **发布命令**：`git commit`（干净 HEAD）→ `node tools/release.js deploy`（自动：本地 `npm test`/docs 检查 → 构建 `releases/*.tar.gz` + sha256 manifest（含 `data/` 归档与 `logs/api_keys.json` 哈希库）→ scp + 远端 sha256 → 备份 → 解压 → `npm ci --omit=dev` → `academic_data_ops.js check` → 生产机 `read_model build` + `verify` → systemd（API 8787 + 管理后台 8766，admin.env 不存在时随机生成且不打印）/nginx（`/academic-api/` + `/academic-admin/`）→ `deploy/prod_smoke.js` 一次性 Key 冒烟 + `deploy/prod_admin_smoke.js` 后台登录/CSRF/登出冒烟）→ `node tools/release.js status` 复核；回滚 `node tools/release.js rollback`。详见 `docs/aliyun-production-release.md`。
- **数据推送**：首次发布（生产无 data/manifest.json）随包解压本地 `data/`（避免生产重复下载）；后续发布默认保留生产 `data/` 与 `logs/`，只有明确需要以本地覆盖生产时用 `--sync-data`（覆盖前自动备份 `/opt/academic-research-backup-<ts>`）。生产 `.cache/readmodel` 必须在生产机重建（指纹含本机 inode/mtime）。
- **全量历史下载**：`node tools/download_full_history.js --out .cache/history-full --latest false --json`（全部 append-only 快照；HTTP 导出 + `mirror_manifest.json` sha256 校验 + `verify_history_mirror` 逐能力核对；行数须等于归档 manifest 记录数）。独立核对：`node tools/verify_history_mirror.js --mirror .cache/history-full --data-dir data --json`（`npm run history:verify-full`）。远程 API 用 `--base` + `--api-key-file`/`ACADEMIC_API_KEY`（不打印 Key）。
- **数据推送/核对**：`node tools/release.js verify-data` 只读核对本地与生产归档（manifest + 127 文件 sha256，报告远端追加日志大小）；`node tools/release.js sync-data [--force]` 只推 `data/manifest.json` + 能力 JSONL：远端子集守卫 → `/opt/academic-research-data-backup-<ts>` 备份 → 停 8787/8766 → 仅覆盖归档文件（保留远端 `admin_audit.jsonl`/`aggregation_log.jsonl`）→ check → 读模型 build+verify → 重启两服务 → prod_smoke/prod_admin_smoke。`deploy --sync-data` 仍可用且解压后恢复远端追加日志。生产 DuckDB：`@duckdb/node-api@2.0.1-r.2` 已安装并可加载（`status` 显示 `duckdb=2.0.1-r.2 native-ok`）。
- **生产 Python 运行时**：`/opt/academic-research-venv`（项目目录外）已装 Python 3.13.3 + akshare 1.20.81 + baostock 0.9.3；systemd 单元设置 `AKSHARE_PYTHON`/`BAOSTOCK_PYTHON` 指向它；冒烟 `node deploy/prod_python_smoke.js`（各 1 次只读 bridge 调用，非阻塞信息项）。实时上游仍受限流/预算约束，不重试不绕过。
- **生产 8766 管理后台**：`academic-research-admin.service`（回环 8766，`--cookie-secure`）经 nginx `https://lifanjie.cn/academic-admin/` 访问；管理员密码仅在 `/etc/academic-research/admin.env`（root 600，首次发布随机生成、不打印、不入 git）；`deploy/prod_admin_smoke.js` 从该文件读入密码（仅内存）验证 health/未登录 401/登录 Cookie+CSRF/overview/keys/登出 401，输出不含密码或会话值；后台静态 `/api/` 链接由 `admin.js` 按脚本路径自动加前缀。
- **安全**：`data/`、`logs/`、`releases/` 不入 git；不打印/不写报告 API Key 明文；生产 API 必须 `--require-key` 且仅回环监听；SSH 只用已信任主机密钥，不绕过 known_hosts 警告；实时上游端点依赖上述 venv（不装则 502）。

## 0. 每次开工固定动作

1. 读工作区 `AGENTS.md`（项目约束、合规红线、汇报格式）与本源 skill。
2. 先只读体检：

```powershell
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check --json
node tools/academic_data_ops.js catalog --json
```

记下记录总数、结构（legacy/v2）、检查是否通过、告警/失败项；涉及字段/数据目录/后台时再看 catalog。运行状态以真实命令结果为准，不编造数字。

3. 明确最小可验收目标；读相关源码与测试后再动手。
4. 数据写入只走 `aggregate ...` 或 `Aggregator`/`LocalArchive`；试验优先 `--data-dir` 指向临时目录。
5. 改代码/provider 后必须跑：

```powershell
npm test
npm run api:docs:check
npm run data:docs:check
node tools/academic_data_ops.js check --json
```

任何测试失败都要修复；**不得删断言、跳测试或放宽校验来变绿**。改 catalog/config 后先 `npm run api:docs` 与 `npm run data:docs` 重新生成；改 `admin/` 后需重启正在运行的后台。

6. 汇报格式：结论 | 检查（命令 + 数字）| 变更 | 限制与下一步。

## 1. 合规与数据红线（违反即事故）

- 只接受 `synthetic` 或 `open-licensed`（许可条款明确允许学术/个人研究用途，且 `authorizationRef` 指向项目内许可文件）；不得抓取未授权源、绕过验证码/登录/限流/访问控制；不得宣称交易所/L2/行情源官方授权。
- 合成数据保持 `data_status="sample"` 与免责声明；不得把样例说成真实行情/财报/新闻。
- **不要手改** `data/` 下 JSONL、`manifest.json`、`aggregation_log.jsonl`、`admin_audit.jsonl`；只能经 CLI/Aggregator/LocalArchive 写入。发现损坏/缺失/计数不一致时保留证据并报告，不伪造数字、不静默删记录。
- `LocalArchive` 对损坏 manifest fail-closed；不要绕过重建或覆盖；`open-licensed` 记录必须有 `authorization_ref` 且由 `check`/后台质量页校验。
- 多源冲突显式报告（`conflicts`），不静默覆盖；同 `source+key` 重复追加是快照，不当损坏。
- 不提供投资建议、不荐股、不承诺收益；输出标注「仅为学术研究数据整理，不构成投资建议」。
- 后台保留密码强制、HttpOnly Cookie、CSRF、CSP，无会员管理；不写死/泄露密码、不改监听地址为非回环。
- 数据访问 API/MCP 只读且只绑回环（默认 `127.0.0.1:8787`）；Bearer token 不写入文件/报告/终端回显；不增加写入/聚合/删除工具；归档查询默认 `latest=true`。
- 不执行 `git push`、不重置/清理用户工作区、不删用户数据；未确认前不对外发布。
- 需要用户/许可方决策时用 `ask_user_question` 或明确阻塞项，写清「卡点 + 需要谁 + 需要什么决定」。Key/密码/token 绝不写入文件、报告、终端或回复。

## 2. 当前项目事实（2026-12-19；以命令与 JSON 为准）

> **2026-12-23 增补（优先于下方旧基线）**：catalog **110** 个能力，新增 `institutionalResearchObjects`（机构调研对象，AKShare stock_jgdy_detail_em 聚合）、`fundFlowMinute`（东财 push2 分钟资金流，Provider `eastmoney_minute`，用户确认）、`institutionRatingSummary`（新浪机构评级汇总；rating 端点 11/11 mapped）、`financeRatios`（同花顺三表派生 TTM/每股/EBIT/同比/3年复合/利息负债/扣预收资产负债率/现金到期债务比/净营业周期 27 字段；finance/finance-batch 164/167，financeSheet 新增 statement 映射 type）、`sectorFundFlow`（同花顺行业资金流排行；sector 11/12）、`etfSize`（上交所 ETF 份额×净值估算/折溢价率/份额变化/换手率近似；etf 59/119）、`etfProfile`（同花顺基金档案；etf 51/119）、`etfHoldingsSummary`（腾讯 ETF 持仓集中度；etf 58/119）、`dividend` 扩展 payment_date/shares_arrival_date/dividend_ttm（calendar 15/21；finance DividendTTM 映射）、`fundFlowBatch`（东财批量资金流 f62/f184/f66，Provider `eastmoney_fundflow`，单次≤1800 代码，用户确认；备援 Provider `tencent_fundflow` 单次≤60 代码，flow_source=tencent，口径不同需显式标注）与 `usSpot`（新浪美股实时，Provider `sina_us`，用户确认）；`aShareSpot?enrich=dsh` 在请求代码 ≤1800 时用东财批量 `fund_flow_batch`，超限回退腾讯主力；DSH `/api/ulist` 通过 `academic_quote_flow.js` 按本次请求代码独立调用 `fundFlowBatch` 补齐 f62/f184/f66（失败保留快照口径）。实时策略 51 个能力、数据源 41 个（启用 33），`npm test` **454/454**；确认记录在 `licenses/eastmoney-minute/USER-AUTHORIZATION.md`、`licenses/eastmoney-fundflow/USER-AUTHORIZATION.md`、`licenses/sina_us/USER-AUTHORIZATION.md`；实况与未决（全市场 f66 批量限流、30 天调研 75s、集合竞价等）见 `docs/dsh-local-deployment.md` 与 `reports/dsh-data-source-fields-*.md`。

- **能力**：`src/catalog.js` 为唯一契约；catalog/provider capabilities **96**（新增 `industryPe`（第 91）、`financeSheet`（第 92）、`etfPcf`（第 93）、`financeIndicator`（第 94）、`etfThsSpot`（第 95）、`financeKeyIndicator`（第 96））。
- **来源**：`synthetic`、`akshare`（全部 92 能力，AKShare 1.20.81，仅本人非商业学术研究）、`easyquotation`（aShareSpot 备用/补充通道，MIT 代码许可 + 用户确认范围，见 `licenses/easyquotation/LICENSE.md`）以及已启用的多个开放许可宏观/金融源；其他来源见 `docs/source-coverage.md`、`config/data_sources.json`。
- **archive 基线**（`check --json` 最近复核 exit 0、ok=true）：archive caps 90（有归档记录的能力；≠ catalog 能力数）、files 116、parsed 9827、schema_v2 9774、legacy 53、duplicate_snapshots 2722、errors 0、provider checks 92、open-licensed 9659、synthetic 168、akshare 5275。
- **测试基线**：`npm test` **326/326 通过**；api:docs:check、data:docs:check exit 0。
- **覆盖矩阵（权威）**：`reports/ashareapi-pro-field-coverage-20261218.json`；当前 endpoints 91、fields **1367**、mapped **851**、unmapped **516**（derived/platform 199 非外部数据源；数据源型约 317）。干净摘要：`reports/round129-coverage-summary-20261219.md`；全端点台账：`reports/round131-clean-endpoint-ledger-20261219.md`。`docs/ashareapi-pro-field-coverage.md` 已重建为摘要，不再保存逐年历史数字。

### 最近落地要点（round 108–135）

- `industryPe`：AKShare `stock_industry_pe_ratio_cninfo`，12 字段（静态 PE 加权/中位/算术、总市值-静态、净利润-静态、行业身份/数量等）；sector-valuation 映射 `name→industry_name`、`EndDate→change_date`（2/33；其余 31 未映射，静态 PE 不等价 PeTTM/PB/PS/PCF/Div/分位）。
- `financeSheet`：AKShare 同花顺三表长表 `stock_profit_sheet_ths` / `stock_balance_sheet_ths` / `stock_cash_flow_sheet_ths`（`statement=profit|balance|cashflow`，默认 profit），10 字段（report_date/report_name/report_period/quarter_name/metric_name/value/single/yoy/mom/single_yoy）；实测 profit 2550 行/51 metrics、balance 5950 行/119 metrics、cashflow 4500 行/90 metrics。
- `FINANCE_METRICS` 28→**42**（新增 13 指标 + operating_revenue_per_share）；finance/finance-batch 各映射 **143/167**、unmapped **24**（新增 financeIndicator 能力并映射 ROEWeighted→weighted_roe、DividendPaidRatio→dividend_payout_ratio；后者该源近期值为 null，待核对；其他 TTM/比例字段仍待核对）；映射依据含样例值精确匹配（raw 样例 vs THS value/single，容差 1e-6）与增长率匹配（THS yoy/single_yoy×100 vs raw %，容差 0.001）；均为字段级语义映射，口径/单位/报告期仍需核对，不是全期值等同证明。`MainIncomePS` 因样例 72.5579 与实测 operating_revenue_per_share 104.769755 不一致，已撤销映射保留 unmapped。
- `easyquotation` 腾讯快照字段：aShareSpot **41** 字段（新增 pe_dynamic、float_market_cap、limit_up、limit_down、volume_ratio、bid_ask_diff；新浪主通道对应字段为 null）；映射 snapshot 31/35、snapshot-batch 30/34（各余 status/speed/outer_vol/inner_vol）。orderbook 30/30（五档实时，指定 code，仍 partial）。
- `technical` 58 字段（含 4 个 chip 派生代理：chip_profit_rate、chip_avg_cost、chip_concentration_90、chip_concentration_70；chip 8/8、chip-batch 7/7；派生近似，非 vendor 原始筹码数据）。
- `fund-short` 2/8（EndDate→quote.date、ClosePrice→quote.close；余 6：code,name,SecuCode,ShortAmount,ShortRatio,ShortShares；HK quote 已回归测试）；`dehydrated` 2/6（title→researchReport.report_title、publish_time→researchReport.date；余 4）；`industry-chain` 1/2（主题名称→conceptSummary.concept_name；余 1 主题代码）。gap_unlicensed 端点/字段已归零（原 gap 字段转为 partial 等，不等于全部覆盖）。
- 候选源（未计入 mapped）：THS 三表已实现为 financeSheet；ETF PCF 候选 AKShare `fund_etf_pcf(510300)` 实测 300 行/16 列（交易日期、现金差额 36131、申赎单位净值等；可作 prlistDate/prlistCashBalance 候选；prlistMarketVal/prlistTop20Ratio 需计算核对；尚未实现 etfPcf 能力）。

## 3. 常用命令

```powershell
node tools/academic_data_ops.js status
node tools/academic_data_ops.js check --json
node tools/academic_data_ops.js catalog --json
node tools/academic_data_ops.js sources --json
node tools/academic_data_ops.js fetch quote --params '{"code":"sh600519","limit":5}' --json
node tools/academic_data_ops.js crosscheck aShareSpot --sources akshare,easyquotation --json
node tools/academic_data_ops.js aggregate quote --source akshare --params '{"code":"sh600519","limit":5}' --data-dir "$env:TEMP\academic-focus-trial"
npm test
npm run api:docs:check
npm run data:docs:check
```

- 写入前先确认参数/来源/路径；试验用 `--data-dir` 临时目录；归档写入是追加，不要用其清数据。
- 读取文件/搜索请用 read/grep/glob 工具，不用 cat/sed/grep shell；PowerShell 中 JSON 引号复杂时把临时脚本写 `%TEMP%` 再运行。
- **避免危险批量替换**：不要对文档/代码使用无边界全局数字/字符串 `replace`；修统计数字时必须按精确整行或使用脚本从 JSON 重新生成（round125 事故教训）。

## 4. 已知限制与阻塞（截至 2026-12-19）

- auction 0/4：历史无合规非 EM 源；前瞻采集需交易日 9:15–9:25 用 easyquotation/Tencent 验证（当前周六非交易时段无法验证、不可回溯）。
- sector-valuation 余 31（静态 PE 不等价 PeTTM/PB/PS/PCF/DivTTM/历史分位/前周月季年值）；fund-short 余 6（HKEX 每日卖空数据官方付费订阅 HK$750/月；XOOMAR/FINRA 聚合数据集不等价/条款需评估；未找到免费无需书面授权公开源）；dehydrated 余 4（type/id/img/preview，版权/未授权）；industry-chain 余 1（主题代码）。
- finance/finance-batch 各余 46（多为 TTM/比例/特殊项目；MainIncomePS 口径不一致）；etf 余 85（ETF PCF 仅候选）；其他 partial：hot 15、snapshot/snapshot-batch 各 4、lhb 8、fund-flow 7、fund/fund-batch 各 6、sector 5、calendar 9 等。
- 文档事故：README/SKILL/coverage Markdown 已按用户同意重建；旧版受损数字文本不再作为证据，事故记录 `reports/round125-doc-corruption-incident-20261219.md`。
- 当前目标（ashareapi 专业版字段核对/覆盖）尚未完全达成（mapped 798 / unmapped 569）；如需继续，优先按用户决定：ETF PCF 新能力、finance 剩余派生、交易日 auction 前瞻验证、其他来源/授权。

## 5. 汇报风格

简短、具体、可核验：结论；命令 exit code、记录数、测试通过数、文件路径、未验证项。没有实际运行或产出的内容不要写成已完成；不要把 `candidate`/语义近似映射写成已验证实现。仅作为学术研究数据整理，不构成投资建议。
