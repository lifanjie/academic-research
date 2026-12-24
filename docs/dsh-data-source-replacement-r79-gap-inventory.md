# D:\dsh（8008）数据源替换 · 缺口盘点（R79，只读扫描 2026-12-21）

> 扫描对象：`D:\dsh\server.js` + `src/**/*.js`（不含 data/backups/logs/deploy）；正则提取外部数据主机 URL 与 server.js 内部引用行。只读盘点，未改代码。

## 1. 已替换（opt-in，经 academic 8787；失败回退原链路）
| D:\dsh 入口 | academic 能力 | provider/来源 | 开关 | 状态 |
|---|---|---|---|---|
| `/api/uskline`（美股日K） | `usKline`（第 97 能力） | akshare `stock_us_hist_sina` | `ACADEMIC_USKLINE_PRIMARY=1` | R68 上线，live 验证（仅个股；指数符号 .DJI 等走原链路） |
| `/api/futures`（期货快照） | `futuresSpot`（第 98 能力） | akshare `futures_foreign_realtime_sina`（外盘 hf_） | `ACADEMIC_FUTURES_PRIMARY=1` | R69 上线；hf_ 走 academic，nf_ 原链路并在适配器合并 |
| `/api/fx`（USD/CNH、USD/CNY） | `fxSpot`（第 99 能力） | 新 provider `sina_fx`（用户确认；hq.sinajs fx_susdcnh/fx_susdcny） | `ACADEMIC_FX_PRIMARY=1` | R73 上线，live 验证 |

## 2. 仍直接访问外部的数据主机（R79 扫描，按主机）
- **push2his.eastmoney.com**：`server.js` `fetchKlineOnce@166`（日K，push2his 熔断后退腾讯）、`fetchPxOnce@243`（px 快照）、`src/fetch/cyq_fetch.js`（筹码历史 kline）。
- **push2.eastmoney.com / push2delay**：`server.js` `ulistPaid@330`（/api 的批量报价）、`proxyEastmoney`（约 1140 行）、`klt=1` 分钟线（约 1194 行注释：分钟级走 push2，日级 klt=101 走 push2his）、`src/fetch/chain_ind.js`、`src/fetch/us_quotes.js`、`src/fetch/character_fetch.js` 等。
- **push2ex.eastmoney.com / datacenter-web.eastmoney.com**：`src/fetch/lhb_live.js`（龙虎榜 RPT_DAILYBILLBOARD_DETAILSNEW、getTopic）、`lhb_seats.js`、`events_fetch.js`、`fetch_fin.js`（RPT_LICO_FN_CPD 财报）、`fetch_sectors.js`、`bars_append.js`（RPT_SHAREBONUS_DET）。
- **qt.gtimg.cn / proxy.finance.qq.com / gu.qq.com**：`src/fetch/bars_fetch.js`（qt.gtimg 实时量+腾讯 newfqkline）、`cyq_fetch.js`、`index_fetch.js`、`character_fetch.js`、`boards_fallback.js`、`src/server/snapshot_core.js`、`ulist_fallback.js`、`history_backfill.js`。
- **hq.sinajs.cn**：`src/fetch/futures_fetch.js`（futures nf_ 原链路 + hf_ 回退）、`src/fetch/us_fetch.js`、`server.js serveFx`（回退分支）。
- **finance.sina.com.cn / money.finance.sina.com.cn / stock.finance.sina.com.cn**：`bars_fetch.js`、`character_fetch.js`、`futures_bars_fetch.js`、`us_daily_backfill.js`、`us_fetch.js`、`server.js fetchUSK@496`。
- **data.10jqka.com.cn**：`src/fetch/zt_reason.js`（同花顺涨停池）。
- **kuaixun.eastmoney.com / newsapi.eastmoney.com**：`src/fetch/news_feed.js`（快讯）。
- **data.eastmoney.com / quote.eastmoney.com**：多为 Referer 常量（非数据端点）。

## 3. academic 8787 实时网关当前暴露的 21 个能力（config/realtime_policy.json）
`aShareSpot, quote, etfSpot, etfThsSpot, sector, hot, convertibleBond, boardIndex, limitUp, limitDown, brokenBoard, strongPool, marketActivity, minute, fundFlow, kline, flash, indexConstituent, usKline, futuresSpot, fxSpot`

## 4. 下一步可替换候选（按「实时高并发」优先级建议，尚未实施）
| 候选 D:\dsh 入口/调用 | 可对应的 academic 实时能力 | 备注 |
|---|---|---|
| `server.js` 分钟线 `klt=1`（push2，约 1194 行） | `minute`（及 `kline` 分钟？） | academic `minute` 在实时网关已暴露；需对齐 D:\dsh 返回形状（klt=1 的 bars）与缓存语义 |
| `fetchKlineOnce` 日K（push2his + 腾讯回退） | `kline`（实时网关已暴露） | 需确认参数（code、count/日期、复权）与返回字段与 dsh 一致 |
| `fetchPxOnce` / `ulistPaid` / `snapshot_core` 批量报价（push2/push2his/qt.gtimg） | `aShareSpot` / `quote` | academic `aShareSpot` 仅指定 code 报价（easyquotation）；批量 60/300 只需评估并发/限流 |
| 板块（fetch_sectors / boards_fallback / boardIndex） | `sector` / `boardIndex` | 字段口径（主力资金等 null 情况）需比对 |
| 龙虎榜（lhb_live/lhb_seats） | `lhb` 等（注意 academic 实时网关未列 lhb，仅有归档能力 lhb/lhbAgency/...） | 需扩展 realtime_policy 或走归档 API |
| 公告/新闻（news_feed） | `news`（realtime 未列）/ `flash`（已列）/ `announcement`（归档能力） | 同上 |
| 主表 f62/f184/f66（东财资金流字段） | `fundFlow`（已列，但东财 push2 限流历史问题） | 需先确认字段映射与源可用性 |
| 同花顺涨停池 zt_reason | `limitUp`/`strongPool`/`limitUp` 等（已列） | 字段口径比对 |

> 说明：academic 归档能力集合 99 个（akshare 98 + sina_fx 1 fxSpot + synthetic）；实时网关仅暴露 realtime_policy 中 21 个。上表仅盘点与建议，均**未改代码/未启用**。
