# 全备份频道快照归档：27 个已启用外部来源全部入档、18 个 crosscheck 能力均有 ≥2 个 open-licensed 归档来源（第 58 轮，新目标第 18 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 18 轮。前 17 轮完成了来源接入、备份通道、自动切换、18 项交叉校验升级与部分备份源聚合；本轮继续**数据聚合**：把此前只做只读校验/尚未归档的备份频道快照全部经受控 CLI `aggregate <capability> --source <id> --params '<json>'`（非 failover、结构 v2、记录 params 与 authorization_ref）写入正式归档，使归档本身覆盖全部已启用外部来源与全部交叉校验能力的多源数据。

## 1. 本轮聚合清单（全部 exit 0、ok=true、conflicts 0、errors []）

| 能力 | 来源 | params | 记录数 | 归档文件（file_total） | batch_id |
|---|---|---|---|---|---|
| quote | akshare_sina | `{"code":"sh600519","limit":5}` | 5 | `quote/2026-12-17.jsonl`（114） | `batch-20261217T180559633Z-f3ff0388` |
| kline | akshare_sina | `{"code":"sh600519","limit":5}` | 5 | `kline/2026-12-17.jsonl`（30） | `batch-20261217T180601786Z-063dfc1e` |
| valuation | baostock | `{"code":"sh600519"}` | 30 | `valuation/2026-12-17.jsonl`（60） | `batch-20261217T180605948Z-5c141ec7` |
| dividend | akshare_dividend_cninfo | `{"code":"sh600519"}` | 8 | `dividend/2026-12-17.jsonl`（16） | `batch-20261217T180607489Z-081b8e03` |
| shareholderCount | akshare_shareholder_cninfo | `{"code":"sh600519"}` | 1 | `shareholderCount/2026-12-17.jsonl`（9） | `batch-20261217T180609541Z-52332c06` |
| finance | akshare_em | `{"code":"sh600519"}` | 72 | `finance/2026-12-17.jsonl`（218） | `batch-20261217T180611098Z-3b4028c0` |
| finance | baostock | `{"code":"sh600519"}` | 14 | `finance/2026-12-17.jsonl`（232） | `batch-20261217T180618634Z-7d19fd55` |
| indexConstituent | akshare_csindex | `{"code":"sh000300"}` | 300 | `indexConstituent/2026-12-17.jsonl`（600） | `batch-20261217T180620131Z-2019aaf4` |
| sector | akshare_sector_sina | `{"limit":20}` | 20 | `sector/2026-12-17.jsonl`（46） | `batch-20261217T180653973Z-e0f77402` |
| news | akshare_news_ths | `{"limit":20}` | 20 | `news/2026-12-17.jsonl`（31） | `batch-20261217T180655458Z-85c129c4` |

- 合计 **+475 条**（435 + sector/news 40）、**+7 个文件**；聚合前（第 57 轮后）8955 条 / 101 文件 / v2 8902 / open-licensed 8787 / dup 2666；聚合后 `check --json` → **exit 0**、ok=true：**9430 条 / 108 文件 / v2 9377 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed **9262** / synthetic 168；data_statuses `{sample:168, open-licensed:9262}`。
- 说明：sector/news 虽为 failover-only，其备份频道快照（新浪行业、同花顺资讯）同样以 open-licensed 记录入档，字段降级为 null 按 Provider 既有规则；`finance` 两备份源使用各自 Provider 映射（akshare_em 72 行通用指标；baostock 14 行降级指标），`indexConstituent` csindex 300 行为中证官网成员快照（仅成员字段，行情字段为 null），`valuation` baostock 30 行为近 30 条估值（peTTM/pbMRQ 两指标）。

## 2. 归档后的多源覆盖（管理员 `/api/sources` source_breakdown 实测，按能力列出归档来源计数）

| 能力 | 策略模式 | 归档来源计数（open-licensed；synthetic 不计） |
|---|---|---|
| quote | crosscheck | akshare 5、akshare_sina 5、baostock 5 |
| kline | crosscheck | akshare 5、akshare_sina 5、baostock 5 |
| finance | crosscheck | akshare 140、akshare_em 72、baostock 14 |
| tradeCalendar | crosscheck | akshare 31、baostock 31 |
| indexConstituent | crosscheck | akshare 300、akshare_csindex 300 |
| indexMembership | crosscheck | akshare 300、baostock 300 |
| valuation | crosscheck | akshare 30、baostock 30 |
| companyProfile | crosscheck | akshare 1、baostock 1 |
| dividend | crosscheck | akshare 8、akshare_dividend_cninfo 8 |
| shareholderCount | crosscheck | akshare 8、akshare_shareholder_cninfo 1 |
| aShareSpot | crosscheck | akshare 50、easyquotation 1 |
| announcement | crosscheck | akshare 100、akshare_announcement_cninfo 6 |
| topShareholders | crosscheck | akshare 20、akshare_topshareholders_sina 10 |
| lhb | crosscheck | akshare 200、akshare_lhb_sina 71 |
| suspension | crosscheck | akshare 6、baostock 3 |
| earningsForecast | crosscheck | akshare 50、baostock 1 |
| earningsExpress | crosscheck | akshare 12、baostock 1 |
| macro | crosscheck | akshare 1236、bis 948、worldbank 770、eurostat 480、treasury 456、oecd 300、ecb 276、boc 36、boe 36、boj 24、norges 24、snb 24、statcan 24、fed 12、rba 12 |
| sector | failover_only | akshare 20、akshare_sector_sina 20 |
| news | failover_only | akshare 5、akshare_news_ths 20 |
| fundFlow | single_source | akshare 3（仅主源；无第二公开源） |

- **全部 27 个已启用外部来源均已有归档记录**（akshare、akshare_sina、akshare_em、akshare_csindex、akshare_news_ths、akshare_dividend_cninfo、akshare_shareholder_cninfo、akshare_sector_sina、akshare_announcement_cninfo、akshare_topshareholders_sina、akshare_lhb_sina、easyquotation、baostock、worldbank、bis、ecb、eurostat、oecd、boe、treasury、boc、rba、snb、boj、fed、norges、statcan）。
- **18 个 crosscheck 能力全部有 ≥2 个 open-licensed 来源的归档记录**（表格前 18 行；macro 15 源；quote/kline/finance/lhb 各 3 源，其余 crosscheck 各 2 源）。
- 全部归档按能力来源（`/api/overview` `archive.sources`）：akshare 4930、baostock 391、akshare_sina 10、akshare_em 72、akshare_sector_sina 20、akshare_news_ths 20、akshare_lhb_sina 71、akshare_shareholder_cninfo 1、akshare_topshareholders_sina 10、akshare_dividend_cninfo 8、akshare_csindex 300、akshare_announcement_cninfo 6、easyquotation 1、worldbank 770、bis 948、ecb 276、eurostat 480、oecd 300、boe 36、treasury 456、boc 36、rba 12、snb 24、boj 24、fed 12、norges 24、statcan 24、synthetic 126、synthetic_b 42；合计 9430。
- 管理员 8766（PID 24048，读取实时归档，无需重启）：`source_breakdown` 与上表一致；`archive_coverage={capabilities_total:83, capabilities_with_open_licensed:83, capabilities_only_synthetic:0, capabilities_without_records:0}`；`/api/quality` ok=true、errors 0、dup 2666；`recent_batches[0]` = 本轮最后的 news/akshare_news_ths 批次（batch-20261217T180655458Z-85c129c4）。

## 3. 未变更 / 边界

- 未改策略/代码/Provider/catalog/bridge；`resilience.summary` 仍 `{total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；最新 healthcheck 快照仍为第 56 轮 `reports/healthcheck-20261217T175727-018Z.json`（策略未变，本轮未重跑）。
- 所有写入仅经 CLI `aggregate --source ... --params` → Aggregator/LocalArchive（未手改 `data/` 下 JSONL/manifest/日志）；新增记录均为 open-licensed、`authorization_ref` 指向现有许可文件（akshare 系 `licenses/akshare/LICENSE.md`、baostock `licenses/baostock/TERMS.md`、easyquotation `licenses/easyquotation/LICENSE.md`），params 写入 v2 记录与聚合日志；未新增外部来源/许可。
- 聚合是快照追加语义：同 source+key 的重复记录会作为快照（`duplicate_snapshots`），本轮全部为新文件/新来源键，dup 仍 2666 不变；`check` warnings 为 append-only 快照提示，不是错误。
- 归档中有备份源记录 ≠ 所有备份源在所有日期/标的都有数据：如 aShareSpot easyquotation 仅 1 条（sh600519）、shareholderCount 巨潮 1 条、earningsForecast/earningsExpress 各 1 条、valuation baostock 30 条；它们是备份通道的实测快照样本，不代表全市场覆盖。`fundFlow` 仍为唯一 single_source，`sector`/`news` 仍 failover-only（口径评估见第 57 轮文档）。

仅为学术研究数据整理，不构成投资建议。
