# 备份源实测数据聚合 + 残余 failover-only 不可交叉校验评估（第 57 轮，新目标第 17 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 17 轮。前 16 轮完成了来源接入、备份通道、自动切换与 18 项交叉校验升级；本轮做两件收尾性、可核验的工作：
1. **数据聚合**：把已通过 crosscheck 的备用源实测样本经受控 CLI 写入正式归档（`aggregate <capability> --source <id> --params '<json>'`，非 failover、结构 v2、记录 params 与 authorization_ref），使 easyquotation 与巨潮公告备用频道在归档中实际有数据（此前 backup 源只做只读校验、未归档样本）；
2. **残余 failover-only 项评估**：对仅剩的 `sector`、`news` 做跨源字段/重叠实测，给出“保持 failover-only、不做 crosscheck”的量化依据（不为了增加 crosscheck 数量而做无意义的键相等校验）。

## 1. 本轮数据聚合（受控 CLI，写入正式归档）

| 命令 | 结果 |
|---|---|
| `node tools/academic_data_ops.js aggregate aShareSpot --source easyquotation --params '{"code":"sh600519"}' --json` | exit 0；ok=true；`result.record_count=1`；archive file `aShareSpot/2026-12-17.jsonl`、written 1、total_records 51；batch_id **`batch-20261217T180137857Z-d7673d16`**；conflicts 0；sources `[easyquotation ok count 1 data_status open-licensed authorization open-licensed authorization_ref licenses/easyquotation/LICENSE.md]` |
| `node tools/academic_data_ops.js aggregate announcement --source akshare_announcement_cninfo --params '{"date":"2026-12-16","code":"sz000039","days":1,"limit":20}' --json` | exit 0；ok=true；`result.record_count=3`；archive file `announcement/2026-12-17.jsonl`、written 3、total_records 106；batch_id **`batch-20261217T180140301Z-b724958a`**；conflicts 0；sources `[akshare_announcement_cninfo ok count 3 data_status open-licensed authorization open-licensed authorization_ref licenses/akshare/LICENSE.md]` |

- 聚合后 `check --json` → **exit 0**、ok=true：**8955 条 / 101 文件 / v2 8902 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8787 / synthetic 168（聚合前 8951 / 100 / v2 8898 / open-licensed 8783；+4 条、+1 文件，dup 不变）。
- 归档按来源（管理员 `/api/overview` `archive.sources`）：akshare 4930、baostock 347、akshare_lhb_sina 71、akshare_topshareholders_sina 10、akshare_announcement_cninfo **6**（3 + 本轮 3）、**easyquotation 1**（本轮新增来源归档）、statcan 24、macro 各源（worldbank 770、bis 948、ecb 276、eurostat 480、oecd 300、boe 36、treasury 456、boc 36、rba 12、snb 24、boj 24、fed 12、norges 24）等；synthetic 168（含 legacy `synthetic_b` 42）。
- `source_breakdown`（管理员 `/api/sources`）：`aShareSpot` → akshare 50（latest 50）/ **easyquotation 1（latest 1）**；`announcement` → akshare 100（latest 100）/ **akshare_announcement_cninfo 6（latest 6）**；`resilience.summary` 不变（total 21 / crosscheck 18 / failover_only 2 / single_source 1 / equivalents 8 组）。管理员 8766（PID 24048）读取实时归档，无需重启即反映新计数；`/api/quality` 仍 ok=true、errors 0、dup 2666。
- 备注：`aggregate` 写正式 `data/` 仅经 CLI/Aggregator/LocalArchive（未手改 JSONL/manifest）；新增记录均为 open-licensed、authorization_ref 指向现有许可文件、params 记录在 v2 记录与聚合日志中；未新增外部来源/许可。

## 2. 残余 failover-only 项评估（实测，结论：保持 failover-only）

### 2.1 `sector`（东财行业板块 ↔ 新浪行业）

- 实测 `fetch sector --sources akshare --params '{"limit":500}'` → 90 个东财板块（code 881xxx，如 `881124:消费电子`、`881129:通信设备`、`881144:医疗器械`、`881265:塑料制品`、`881153:房地产`）；`fetch sector --sources akshare_sector_sina --params '{"limit":500}'` → 49 个新浪行业（code new_xxx，如 `new_ylqx:医疗器械`、`new_slzp:塑料制品`、`new_fdc:房地产`）。
- 按 `name` 求交集仅 **3 / 90 vs 49** 个（医疗器械、塑料制品、房地产），其余分类体系不同；且代码体系不同（主通道 key `code|name` 默认无重叠）。
- 即便按 name 对齐，3 个同名板块的核心数值均显著不同（口径/成分不同）：

| 板块 | 源 | code | change_pct | total_amount | avg_price | leader / leader_price / leader_pct |
|---|---|---|---|---|---|---|
| 医疗器械 | 东财 | 881144 | 0.72 | 14,521,000,000 | 26.49 | 超研股份 / 14.57 / 20.02 |
| 医疗器械 | 新浪 | new_ylqx | 1.0519181239 | 7,353,231,124 | 13.8048148148 | 九安医疗 / 60.5 / 6.308 |
| 塑料制品 | 东财 | 881265 | 0.66 | 12,734,000,000 | 21.55 | 富恒新材 / 4.05 / 5.74 |
| 塑料制品 | 新浪 | new_slzp | 0.3716619253 | 2,998,113,557 | 7.5431034483 | 国机通用 / 13.79 / 9.968 |
| 房地产 | 东财 | 881153 | -0.43 | 10,034,000,000 | 3.2 | 首开股份 / 3.49 / 10.1 |
| 房地产 | 新浪 | new_fdc | -0.1476832195 | 13,856,747,584 | 5.4636363636 | 首开股份 / 3.49 / 10.095 |

- 另：新浪 `main_flow`/`main_flow_pct`/`up_count`/`down_count` 为 null。结论：两源是**不同编制口径的行业分类数据**，不能互为等值校验；保持 `order.sector` failover-only（主源失败切换到新浪行业快照，字段降级为 null）。若未来需要交叉校验，应引入与东财行业分类口径一致或官方申万/中证行业分类的开放源并单独评估字段映射。

### 2.2 `news`（东财资讯 ↔ 同花顺资讯）

- 实测 `fetch news --sources akshare --params '{"limit":80}'` → 80 行（source=eastmoney，时间范围 2026-12-17T22:22:19+08:00 .. 2026-12-18T01:43:42+08:00）；`fetch news --sources akshare_news_ths --params '{"limit":80}'` → 20 行（source=ths，时间范围 2026-12-17T22:38:04+08:00 .. 2026-12-18T02:01:55+08:00；THS 全局快讯固定约 20 条）。
- 标题精确交集仅 **6 / 80 vs 20**（如「费城半导体指数日内涨幅扩大至7%」），且同一标题两源发布时间不同（如东财 00:47:57 vs 同花顺 00:48:26；「英国首相公布“英国希望”十年发展计划」东财 00:13:20 vs 同花顺 01:59:39）、`source` 不同（eastmoney vs ths）、`url` 域名不同（finance.eastmoney.com vs news.10jqka.com.cn）→ 目录默认键 `time|title` 不重叠；除标题外没有可独立比较的字段（若用 `key_fields=["title"]` 且仅比较 title，则等同键自比、无校验价值）。
- 结论：两源是**独立编辑的资讯流**（仅少量转载标题重合），不适合做逐字段交叉校验；保持 `order.news=["akshare","akshare_news_ths"]` failover-only（主源失败时切换到同花顺快照，字段降级为 null）。

### 2.3 `fundFlow`（仍 single_source）

- `fundFlow` 字段：date、main_net、small_net、medium_net、large_net、super_large_net（主键 code|date；主通道东财个股资金流历史按日）。仓库内已启用源中无许可明确的第二公开发布方提供同口径逐日主力/小单/中单/大单/超大单净额历史；本轮未新增来源/许可；仍为 `single_source`，healthcheck 不校验。后续可调研官方公开口径资金流（如交易所披露的成交/资金数据是否有对应分单口径）并先保存许可、确认边界后再实现。

## 3. 归档/策略/测试状态

- 策略与代码不变：`config/source_policy.json` 仍是 `crosscheck` 19 键、`fields` 13 键、`params` 7 项、`normalize` 1 能力；`resilience.summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`。
- `npm test` 仍 **310/310 通过**；`check --json` 8955/101/v2 8902/legacy 53/dup 2666/errors 0；`sources --json` 配置 36 / 启用 28 / 待授权 7 / 排除 1 / requested_external 35。
- 最新 healthcheck 快照仍为第 56 轮的 `reports/healthcheck-20261217T175727-018Z.json`（total 21 / multi_source 18 / consistent 17 / inconsistent 1（indexConstituent 4）/ partial_failures 1（macro ecb:ECB_TIMEOUT）/ failover_only 2（sector、news）/ single_source 1；announcement consistent(3/12/0)）。本轮只做了数据聚合与只读评估，未重跑 healthcheck（策略未变，无需新增快照）。

仅为学术研究数据整理，不构成投资建议。
