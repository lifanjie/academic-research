# 机构版设计目标 · 达成情况总览（2026-12-24，第 12 轮收口）

## 一、目标与结论

对照 <https://ashareapi.com/pricing/>（机构版：116 端点、L2 微观结构 7 端点 + 龙虎榜席位穿透、600 次/分、50 IP、日 10 万次、批量 20–1000 只）核对本项目，12 轮工作完成了三个子目标的可落地部分：

1. **缺失能力**：catalog 116 → **127** 个能力契约，把机构版「本档解锁 25 个」中缺失的 11 个补进契约（含 `bigOrderFlowFull` 等）；其中 6 个已接真实源，5 个因无合规免费源仍为 synthetic-only（见下）。
2. **无需授权的数据源**：新增 **IMF DataMapper**、**Deutsche Bundesbank SDMX**、**Banco Central do Brasil SGS** 三个无需 API Key / 申请 / 付费的公开源（许可均为 open-licensed 并落盘 `licenses/<id>/LICENSE.md`）；数据源 42 → **44**（启用 34 → **36**，requested_external 41 → **43**）；Bundesbank 还接入了宏观多源交叉校验（与 ECB 月均 USD/EUR 实网一致）。
3. **L2 数据能力**：`bigOrder`、`bigOrderFlow`、`bigOrderRank`（同花顺大单追踪/个股资金流）、`bigOrderHistory`（东财历史个股资金流降级：仅 net）、`bigOrderFlowFull`（腾讯历史分时成交派生大单逐笔）共 **5 个 L2 契约有真实源**；`bigOrderQueue`、`bigOrderSplit` 无合规免费源，保留 synthetic-only 并披露。

**总状态**：`npm test` **493/493 通过**；`node tools/academic_data_ops.js check --json` exit 0 / ok=true（archive capabilities **100**、files **127**、parsed **9907**、schema_v2 **9854**、legacy 53、duplicate_snapshots 2722、errors 0；provider checks **127**）；`api:docs:check`、`data:docs:check` exit 0；工作区干净，全部提交已推送远端 `main`（最终提交见报告）。

## 二、能力（catalog 127）

- 既有 116 个能力契约不变；新增 11 个（第 6 轮）：`bigOrderFlowFull`、`marketMood`、`newHigh`、`limitReason`、`tailChase`、`dabanDaily`、`dabanLadder`、`lhbDetail`、`lhbList`、`youziSeats`、`northboundSector`。
- 机构版 25 个解锁端点映射：已有数据契约 11 + 本轮新增 11 + 平台自研不可复现 2（attention-rank / attention-history，基于 ashareapi 本站用户取数行为，不建契约）+ 平台功能 1（ip-whitelist → API Key `allowed_ips` 已实现）。
- 11 个新能力的真实源进展（**6/11**）：

| 能力 | 真实源 | 备注 |
|---|---|---|
| `lhbList` | akshare（东财 `lhb_detail`，action `lhb_detail`） | 降级：8/11 字段（总市值/关联营业部数/榜单组数 null） |
| `lhbDetail` | akshare（东财 `lhb_detail` + `lhb_stock_seats` 合成） | 降级：按营业部去重；单股多条上榜原因取首条；无昨日排名 |
| `youziSeats` | akshare（东财 `lhb_active_seats_list`） | 降级：rank 为项目重排；join_num null |
| `dabanDaily` | akshare（`limit_up_pool` + `broken_board_pool` 派生） | promotion_rate null；比率为项目公式 |
| `dabanLadder` | akshare（`limit_up_pool` 派生） | is_repack null；limit_days 取「涨停统计」首整数 |
| `bigOrderFlowFull` | akshare（腾讯 `stock_zh_a_tick_tx`，action `tick_tx`） | 按金额阈值派生；买盘/卖盘/中性盘口径；单次约 19s；盘中为部分日 |
| `marketMood`、`newHigh`、`limitReason`、`tailChase`、`northboundSector` | —（synthetic-only） | 未找到合规免费公开源；详见各轮报告与 `docs/institutional-capability-gaps-20261224.md` |

- 全部 127 个能力均有 synthetic 样例（`data_status="sample"`），合成数据不代表真实行情/统计/原因。

## 三、数据源（44 个，启用 36）

- 新增并启用：`imf`（IMF DataMapper，macro）、`bundesbank`（BBEX3 USD/EUR 日频参考汇率，macro；已并入 `crosscheck.macro` 与 `fx_eur_usd_monthly_avg` 等价投影，与 ECB 月均实网一致）、`bcb`（SGS 432 Selic 目标利率 / 433 IPCA 月率 / 1 USD/BRL 卖出价，ODbL 1.0）。
- 复用既有 AKShare 东财/同花顺/腾讯通道扩展能力：同花顺大单追踪→`bigOrder`/`bigOrderFlow`，同花顺个股资金流→`bigOrderRank`，东财历史个股资金流→`bigOrderHistory`，东财龙虎榜 action→`lhbList`/`lhbDetail`/`youziSeats`，东财涨停池/炸板池→`dabanDaily`/`dabanLadder`，腾讯分时成交→`bigOrderFlowFull`。AKShare 声明能力 106 → **116**。
- 合规：新源均为 open-licensed + 许可文件（`licenses/imf/LICENSE.md`、`licenses/bundesbank/LICENSE.md`、`licenses/bcb/LICENSE.md`）；仅本人非商业学术研究、本地缓存/归档、不公开不再分发；数据 API/MCP 只读、只绑回环。

## 四、L2 能力现状

| L2 契约 | 真实源 | 口径说明 |
|---|---|---|
| `bigOrder` | akshare 同花顺大单追踪（派生分钟聚合） | 窗口内分钟桶，非全天；买盘/卖盘口径 |
| `bigOrderFlow` | akshare 同花顺大单追踪（最新约 5000 笔快照） | 买盘/卖盘；非四方向；不可回溯 |
| `bigOrderRank` | akshare 同花顺个股资金流即时排行（按净额重排） | 同花顺口径，非东财主力净额 |
| `bigOrderHistory` | akshare 东财历史个股资金流（降级：仅 net） | buy/sell null；历史最多 100 日 |
| `bigOrderFlowFull` | akshare 腾讯历史分时成交（派生大单） | 买盘/卖盘/中性盘；无 date 参数；盘中部分日；约 19s |
| `bigOrderQueue` | —（synthetic-only） | 公开免费源无委托队列/撤单标记 |
| `bigOrderSplit` | —（synthetic-only） | 公开免费源无主动/被动四方向拆分 |

- 以上均为公开数据源派生/降级实现，**不是交易所逐笔委托或官方 L2 数据**，不宣称交易所/L2 官方授权；与 ashareapi 的四方向口径不可逐字段等同。
- 东财限流经验：12:57 触发 `Push2RateLimitError` 后按源端提示等待约 44 分钟（不短间隔重试），13:41 恢复后连续验证成功；此后均以单次/串行方式调用。

## 五、证据与文档索引

- 逐轮实网证据与批次号：`reports/round-l2-bigorder-20261224.md`（reports/ 为本地证据目录，不入 git）。
- 新增/更新文档：`docs/data-sources-bigorder-ths.md`、`docs/data-sources-bundesbank.md`、`docs/data-sources-bcb.md`、`docs/data-sources-lhb-list.md`、`docs/data-sources-lhb-detail.md`、`docs/data-sources-youzi-daban.md`、`docs/data-sources-big-order-flow-full.md`、`docs/institutional-capability-gaps-20261224.md`、本文件。
- 测试：新增 `test/big_order_ths.test.js`、`test/bundesbank_provider.test.js`、`test/bcb_provider.test.js`、`test/lhb_list_real.test.js`、`test/youzi_seats_real.test.js`、`test/daban_real.test.js`、`test/lhb_detail_real.test.js`、`test/big_order_flow_full_real.test.js` 与 `test/imf_provider.test.js` 加载器回归；共 493 项全绿。

## 六、未完成 / 后续可继续项（不阻塞本次收口）

1. 5 个 synthetic-only 新能力（`marketMood`、`newHigh`、`limitReason`、`tailChase`、`northboundSector`）与 2 个 L2 契约（`bigOrderQueue`、`bigOrderSplit`）尚无合规免费公开源；若未来出现可授权源或用户提供授权，可按既有 provider 接入流程实现并替换 synthetic-only。
2. 本机 8787 数据 API 进程（旧代码）未重启；新源/新能力经 CLI 与单测验证，HTTP 端到端暴露需重启后确认。
3. 真实源多为降级/派生口径（详见各文档限制章节），与 ashareapi 商业端点字段存在差异，不做逐字段等同承诺。
4. 宏观新源 `bcb` 未加入自动 crosscheck（指标无等价投影）；`bundesbank` 已接入。
