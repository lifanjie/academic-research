# ashareapi 公共端点契约核对（自动生成）

> 由 `node tools/ashareapi_audit.js snapshot` 生成。仅记录公开契约、访问分组和字段名，不含 Key、响应正文或样本值。
> “免 Key”只表示匿名可访问；官方条款仍禁止再分发或向第三方提供数据，不等于开放许可。归档 Provider 不因本审计启用。

- 抓取日期：2026-12-25
- 官方端点声明：116（免费 10 / 付费 106）；文档链接 116 个
- OpenAPI：117 个 v1 路径 / 120 个方法（含写方法，按方法计数）
- 合并后端点数：116；官方专业版权益页列出 91 个；其中非平台、可 GET 的数据端点 75 个
- 字段尚未核对（无字段清单）：27 个端点；不得把空字段清单当作“无字段”。
- 原台账有、契约中未找到：无

## 访问级别

| access_scope | 端点数 | 含义 |
|---|---:|---|
| `free` | 6 | 官方标签为免费（仍需守使用条款） |
| `standard_or_above` | 37 | 标准版已有，专业版继续可用 |
| `pro_unlocked` | 32 | 专业版解锁 |
| `institution_only` | 24 | 机构版专属；专业版 Key 不探测 |
| `platform` | 17 | 平台/协议/写入，不计作数据字段 |
| `unknown` | 0 | 公共分组未识别，待核对 |

## 端点清单

| path | access_scope | 方法 | 字段来源 | 已知字段数 | 摘要 |
|---|---|---|---|---:|---|
| `/v1/abnormal` | `standard_or_above` | GET | coverage_ledger | 8 | 异动 / 偏离值（监管异动体系） |
| `/v1/agent-ask` | `platform` | POST | coverage_ledger | 7 | 自然语言问答（带内联引用 · BYOK：用你自己的模型 key） |
| `/v1/agent-research` | `platform` | POST | coverage_ledger | 3 | 异步研究任务（提交 · 带引用报告 · BYOK） |
| `/v1/agent-search` | `platform` | GET | coverage_ledger | 21 | 自然语言受控检索（带证据链 · 供开发者编排） |
| `/v1/analyst` | `platform` | GET | coverage_ledger | 0 | 复盘分析师（读 scanner 快照 · 不选股 · 不预测） |
| `/v1/attention-history` | `institution_only` | GET | coverage_ledger | 0 | 个股关注度历史（日序列 · 量化回测用） |
| `/v1/attention-rank` | `institution_only` | GET | coverage_ledger | 0 | ashareapi 关注度榜（盘中 / 复盘 · 热度排名 / 排名飙升 / 热度飙升） |
| `/v1/auction` | `pro_unlocked` | GET | coverage_ledger | 4 | 集合竞价（当日分时 / 历史逐笔 / 竞价量额） |
| `/v1/backtest` | `pro_unlocked` | GET | coverage_ledger | 7 | 量化回测（策略回测 · 单标的实时 / 组合预计算） |
| `/v1/backtest-batch` | `pro_unlocked` | GET | coverage_ledger | 5 | 批量回测（多标的 × 多策略对比） |
| `/v1/bigorder` | `institution_only` | GET | coverage_ledger | 0 | L2 大单净额分时（分钟级 · 机构版专属） |
| `/v1/bigorder-flow` | `institution_only` | GET | coverage_ledger | 0 | L2 大单成交明细（含主动/被动拆分 · 机构版专属） |
| `/v1/bigorder-flow-full` | `institution_only` | GET | coverage_ledger | 0 | L2 大单成交·全天完整（含主动/被动拆分 · 机构版专属） |
| `/v1/bigorder-history` | `institution_only` | GET | coverage_ledger | 0 | L2 历史大单净额（逐日 · 最多 100 个交易日 · 机构版专属） |
| `/v1/bigorder-queue` | `institution_only` | GET | coverage_ledger | 0 | L2 大单委托流（挂单 + 撤单标记 · 机构版专属） |
| `/v1/bigorder-rank` | `institution_only` | GET | coverage_ledger | 0 | L2 全市场主力净额榜（5568 只 · 8 种排序 · 机构版专属） |
| `/v1/bigorder-split` | `institution_only` | GET | coverage_ledger | 0 | L2 主力四分解（分钟级 · 主动/被动 × 买/卖 · 机构版专属） |
| `/v1/block-trade` | `standard_or_above` | GET | coverage_ledger | 7 | 大宗交易 |
| `/v1/bond` | `standard_or_above` | GET | coverage_ledger | 2 | 可转债条款 |
| `/v1/broken-board` | `institution_only` | GET | coverage_ledger | 0 | 炸板历史（某日炸板股清单 + 概念） |
| `/v1/buyback` | `standard_or_above` | GET | coverage_ledger | 6 | 公司回购（A股 / 港股） |
| `/v1/calendar` | `standard_or_above` | GET | coverage_ledger | 21 | 投资日历（个股事件） |
| `/v1/challenge` | `platform` | GET | coverage_ledger | 4 | 获取 PoW 挑战（匿名提额用） |
| `/v1/changedist` | `free` | GET | coverage_ledger | 7 | 涨跌分布（市场广度） |
| `/v1/chat/completions` | `platform` | POST | coverage_ledger | 6 | OpenAI Chat Completions 协议（OpenAI SDK / 通用客户端 · BYOK） |
| `/v1/chip` | `standard_or_above` | GET | coverage_ledger | 8 | 筹码分布/成本 |
| `/v1/chip-batch` | `pro_unlocked` | GET | coverage_ledger | 7 | 批量筹码分布（多只一次取） |
| `/v1/consensus` | `pro_unlocked` | GET | coverage_ledger | 10 | 一致预期（目标价 + 未来盈利预测） |
| `/v1/daban-daily` | `institution_only` | GET | coverage_ledger | 0 | 打板历史日报（情绪 + 梯队统计 + 晋级率 · 2016 年起） |
| `/v1/daban-ladder` | `institution_only` | GET | coverage_ledger | 0 | 连板梯队完整版（个股 + 高度桶 + 晋级率 + 主线板块） |
| `/v1/dehydrated` | `pro_unlocked` | GET | coverage_ledger | 6 | 脱水研报 |
| `/v1/disclosure` | `standard_or_above` | GET | coverage_ledger | 6 | 财报披露日历（业绩预约披露日） |
| `/v1/dividend` | `standard_or_above` | GET | coverage_ledger | 12 | 分红送转 |
| `/v1/etf` | `standard_or_above` | GET | coverage_ledger | 119 | ETF 数据（概览/详情/持仓/净值/公司/持有人/财务） |
| `/v1/etf-kline-history` | `pro_unlocked` | GET | coverage_ledger | 7 | ETF 全历史日线（上市日起 · 原始价 · 含成交额） |
| `/v1/events` | `standard_or_above` | GET | coverage_ledger | 0 | 个股事件标签（42 类） |
| `/v1/evidence` | `pro_unlocked` | GET | coverage_ledger | 19 | 财经多源取证（公告 + 资讯 · 带证据指纹） |
| `/v1/factors` | `pro_unlocked` | GET | coverage_ledger | 13 | 量化因子库（87 因子 + 50 筛选入口 + 预设模板） |
| `/v1/finance` | `standard_or_above` | GET | coverage_ledger | 167 | 财务报表 |
| `/v1/finance-batch` | `pro_unlocked` | GET | coverage_ledger | 167 | 批量财务报表（多只一次取） |
| `/v1/flash` | `standard_or_above` | GET | coverage_ledger | 5 | 7×24 财经快讯（全市场电报） |
| `/v1/forex` | `institution_only` | GET | coverage_ledger | 0 | 外汇现货实时报价（买一卖一 / 涨跌幅 / 市场状态） |
| `/v1/fund` | `pro_unlocked` | GET | coverage_ledger | 12 | 个股资金+龙虎榜+大宗+两融（综合） |
| `/v1/fund-batch` | `pro_unlocked` | GET | coverage_ledger | 12 | 批量资金流（多股一次取） |
| `/v1/fund-flow` | `pro_unlocked` | GET | coverage_ledger | 15 | 个股资金流向（A股 / 港股；沪深支持历史区间） |
| `/v1/fund-short` | `pro_unlocked` | GET | coverage_ledger | 8 | 卖空数据（港股 / 美股） |
| `/v1/fund-south` | `pro_unlocked` | GET | coverage_ledger | 8 | 南下资金持仓（港股通 · 季度） |
| `/v1/futures` | `institution_only` | GET | coverage_ledger | 0 | 外盘期货实时快照（买卖价 / 结算价 / 持仓变化 / 到期日） |
| `/v1/health` | `platform` | GET | coverage_ledger | 3 | 服务健康检查 |
| `/v1/hot` | `free` | GET | coverage_ledger | 25 | 热度榜（5 类，字段各不相同） |
| `/v1/index-constituent` | `standard_or_above` | GET | coverage_ledger | 3 | 指数成分股（沪深300 等 · 全量清单） |
| `/v1/index-list` | `pro_unlocked` | GET | coverage_ledger | 2 | 指数清单（1223 个 · 含港股指数） |
| `/v1/industry-chain` | `standard_or_above` | GET | coverage_ledger | 2 | 产业链（主题/图谱/个股定位） |
| `/v1/ip-whitelist` | `platform` | GET/POST/DELETE | coverage_ledger | 0 | 查 IP 白名单（机构版） |
| `/v1/ipo` | `standard_or_above` | GET | coverage_ledger | 7 | 新股日历 |
| `/v1/kline` | `free` | GET | coverage_ledger | 8 | K线（分钟/日/周/月/季/年） |
| `/v1/kline-batch` | `pro_unlocked` | GET | coverage_ledger | 8 | 批量 K 线（多只一次取） |
| `/v1/kline-full` | `standard_or_above` | GET | coverage_ledger | 7 | 全历史 K 线（A股最长至上市日 / 美股全历史 / 港股原始价 · 可选复权） |
| `/v1/lhb` | `standard_or_above` | GET | coverage_ledger | 26 | 龙虎榜分榜（6 类 · 总榜/机构/席位/高胜率） |
| `/v1/lhb-agency` | `institution_only` | GET | coverage_ledger | 0 | 龙虎榜机构参与个股榜（全市场 · 机构买入/卖出 · 机构版专属） |
| `/v1/lhb-detail` | `institution_only` | GET | coverage_ledger | 0 | 龙虎榜个股详情（分榜单 · 买卖席位 · 昨日排名 · 机构版专属） |
| `/v1/lhb-list` | `institution_only` | GET | coverage_ledger | 0 | 龙虎榜个股清单（某交易日全市场 · 游资席位包） |
| `/v1/lhb-seats` | `institution_only` | GET | coverage_ledger | 0 | 龙虎榜席位明细（营业部 · 机构版专属） |
| `/v1/limit-reason` | `institution_only` | GET | coverage_ledger | 0 | 涨停原因（某只票的历史涨停记录 + 完整原因文案） |
| `/v1/limit-up` | `standard_or_above` | GET | coverage_ledger | 16 | 打板（涨停池明细 / 竞价涨停） |
| `/v1/macro` | `standard_or_above` | GET | coverage_ledger | 6 | 宏观数据 |
| `/v1/margin-trade` | `standard_or_above` | GET | coverage_ledger | 13 | 融资融券 |
| `/v1/market-kline` | `pro_unlocked` | GET | coverage_ledger | 8 | 全市场单日 K 线（一次拿全 A 股某日行情） |
| `/v1/market-mood` | `institution_only` | GET | coverage_ledger | 0 | 市场情绪（破板率 + 赚钱效应 9 日趋势） |
| `/v1/market-overview` | `free` | GET | coverage_ledger | 3 | 市场总览（大盘画像） |
| `/v1/messages` | `platform` | POST | coverage_ledger | 8 | Anthropic Messages 协议（Claude Code / Anthropic SDK · BYOK） |
| `/v1/minute` | `standard_or_above` | GET | coverage_ledger | 5 | 分时（当日 / 近 5 日盘中走势） |
| `/v1/models` | `platform` | GET | coverage_ledger | 4 | OpenAI / Anthropic 兼容模型清单（免费） |
| `/v1/new-high` | `institution_only` | GET | coverage_ledger | 0 | 百日新高（按题材汇总） |
| `/v1/news` | `standard_or_above` | GET | coverage_ledger | 6 | 个股资讯（列表 / 详情） |
| `/v1/northbound` | `institution_only` | GET | coverage_ledger | 0 | A 股北向资金分板块持仓（季度） |
| `/v1/notice` | `standard_or_above` | GET | coverage_ledger | 9 | 公告（列表 / 详情） |
| `/v1/orderbook` | `standard_or_above` | GET | coverage_ledger | 30 | 五档盘口（order book · 买五卖五） |
| `/v1/playbooks` | `pro_unlocked` | GET | coverage_ledger | 10 | 量化方法论库（怎么判断市场 · 怎么避坑） |
| `/v1/profile` | `standard_or_above` | GET | coverage_ledger | 15 | 公司简况 |
| `/v1/profile-batch` | `pro_unlocked` | GET | coverage_ledger | 14 | 批量公司简况（多只一次取） |
| `/v1/quote` | `free` | GET | coverage_ledger | 8 | 实时行情快照 |
| `/v1/quote-batch` | `pro_unlocked` | GET | coverage_ledger | 8 | 批量行情（多只一次取） |
| `/v1/quote-lite` | `standard_or_above` | GET | coverage_ledger | 7 | 轻量实时价（6 字段 · 单条 · 体验版起） |
| `/v1/rating` | `pro_unlocked` | GET | coverage_ledger | 11 | 机构评级（港股 / 美股 · 目标价 + 评级分布） |
| `/v1/report` | `pro_unlocked` | GET | coverage_ledger | 10 | 研报（列表 / 全文） |
| `/v1/responses` | `platform` | POST | coverage_ledger | 6 | OpenAI Responses API（Codex / openai SDK 2.x · BYOK） |
| `/v1/review` | `standard_or_above` | GET | coverage_ledger | 5 | 复盘（涨停结构：板块主线 / 连板梯队） |
| `/v1/scanner` | `platform` | GET | coverage_ledger | 7 | 选股员（scanner Agent · 条件选股 · 证据链 · 工具轨迹 · 专业版起） |
| `/v1/scanner/snapshots` | `platform` | GET | coverage_ledger | 13 | 选股员快照（按 Key 隔离 · 含前向收益汇总） |
| `/v1/score` | `pro_unlocked` | GET | coverage_ledger | 22 | 股票评分（五维 · 含周月季变动） |
| `/v1/screen` | `pro_unlocked` | GET | coverage_ledger | 8 | 选股（条件筛选 / 主题池 / 排行 / 策略 / 事件） |
| `/v1/search` | `standard_or_above` | GET | coverage_ledger | 3 | 股票搜索（模糊词消歧） |
| `/v1/sector` | `standard_or_above` | GET | coverage_ledger | 12 | 板块行情榜 |
| `/v1/sector-detail` | `pro_unlocked` | GET | coverage_ledger | 8 | 板块详情（顶部 8 指标 + 子板块 + 标签 + 爆发原因） |
| `/v1/sector-list` | `standard_or_above` | GET | coverage_ledger | 3 | 板块目录（精选板块 243 个 / 全量板块） |
| `/v1/sector-stocks` | `pro_unlocked` | GET | coverage_ledger | 8 | 板块成分股（完整股票池 · 分页 · 标签筛选） |
| `/v1/sector-valuation` | `standard_or_above` | GET | coverage_ledger | 33 | 板块估值（含历史百分位） |
| `/v1/shareholder` | `standard_or_above` | GET | coverage_ledger | 5 | 股东研究 |
| `/v1/shareholder-batch` | `pro_unlocked` | GET | coverage_ledger | 5 | 批量股东研究（多只一次取） |
| `/v1/snapshot` | `standard_or_above` | GET | coverage_ledger | 35 | 全字段行情画像（估值/市值/股本/涨停价） |
| `/v1/snapshot-batch` | `pro_unlocked` | GET | coverage_ledger | 34 | 批量全字段画像（多只一次取） |
| `/v1/stocks` | `standard_or_above` | GET | coverage_ledger | 7 | 全市场股票清单（代码 / 名称 / 上市日期 / 行业） |
| `/v1/strategies` | `pro_unlocked` | GET | coverage_ledger | 6 | 量化策略清单（单标的 20 + 组合 9 · 含实测表现） |
| `/v1/suspension` | `standard_or_above` | GET | coverage_ledger | 6 | 停复牌列表（沪深 / 港股 / 美股） |
| `/v1/tail-chase` | `institution_only` | GET | coverage_ledger | 0 | 尾盘抢筹（全市场 · 抢筹金额榜） |
| `/v1/technical` | `standard_or_above` | GET | coverage_ledger | 55 | 技术指标 |
| `/v1/technical-batch` | `pro_unlocked` | GET | coverage_ledger | 54 | 批量技术指标（多只一次取 · 55 项） |
| `/v1/theme` | `standard_or_above` | GET | coverage_ledger | 5 | 题材列表（今天哪些题材在发酵） |
| `/v1/theme-insight` | `pro_unlocked` | GET | coverage_ledger | 11 | 单题材洞察（正文 + 关联个股 + 当日涨停/封单/连板） |
| `/v1/trade-calendar` | `free` | GET | coverage_ledger | 6 | 交易日历（开市/休市 · 年末最后交易日） |
| `/v1/usage` | `platform` | GET | coverage_ledger | 8 | 查询用量与额度 |
| `/v1/watchlist` | `platform` | GET/POST | coverage_ledger | 5 | 自选股（列表 / 添加 / 删除） |
| `/v1/watchlist/quotes` | `platform` | GET | coverage_ledger | 2 | 自选股批量行情 |
| `/v1/wiki` | `platform` | GET | coverage_ledger | 4 | 文档检索（字段 / 口径 / 常见误用） |
| `/v1/youzi-seats` | `institution_only` | GET | coverage_ledger | 0 | 营业部龙虎榜查询（排行 / 历史 / 搜索 · 游资席位包） |

## 使用条款边界

- 服务条款允许个人自用研究，禁止原样转售、再分发或向第三方提供；免 Key 访问不等于开放许可。此契约只作字段核对，不接入数据归档。
- 专业版探测需另设 `ASHAREAPI_PRO_KEY` 或 `ASHAREAPI_PRO_KEY_FILE`。`probe --execute` 仅保存字段名/类型、文档差异、行数和用量，不保存响应值。
- 仅为学术研究数据整理，不构成投资建议。
