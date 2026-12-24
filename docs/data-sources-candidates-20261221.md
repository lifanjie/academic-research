# 公开数据源补充调研（2026-12-21）

> 目的：全网检索「无需授权/无需 Key」的 A 股及宏观数据源，用于降低本项目 **79 个单源无备份能力** 的结构性风险。
> 参考锚点：https://ashareapi.com/status （70 个数据源、互为备份的架构范式）。
> 方法：Web 检索 + PyPI JSON API（`https://pypi.org/pypi/<pkg>/json`）+ GitHub REST API（`https://api.github.com/repos/<owner>/<repo>`）核验版本/许可/活跃度；沿用 `docs/public-source-candidates.json` 的既有核验口径。
> **本轮仅调研与登记，未接入任何新 Provider，未抓取任何数据，未改动 `config/data_sources.json`。**

## 1. 项目当前脆弱点（本次调研的出发点）

对 `config/data_sources.json` 与 `src/catalog.js` 做能力覆盖统计（排除 `synthetic`）：

| 项 | 数值 |
|---|---:|
| 目录能力总数 | 99 |
| 已有真实源覆盖 | 99（无零覆盖） |
| **单源（无备份）能力** | **79** |
| 多源（≥2）能力 | 20 |

79 个单源能力中 **78 个的唯一真实源是 `akshare`**，仅 `fxSpot` 唯一源是 `sina_fx`。这意味着 AKShare 的任何上游改版/限流（如东财 push2 限流，已在 `docs/dsh-data-source-gap-register.md` 记录 `fundFlow` 多次 502）都会直接导致该能力整体不可用——因为没有第二个源可切换。

**这正是 ashareapi 的核心架构启示：不是"找一个更好的源"，而是"每个能力至少两个不同风控面的源"。**

## 2. 本轮新发现候选（8 个，均未在 `docs/public-source-candidates.json` 登记）

### 2.1 A 股类

| # | 候选 | 许可（代码） | 版本 / 活跃度 | 免授权 | 对本项目的价值 | 风险 |
|---|---|---|---|---|---|---|
| 1 | **simonlin1212/a-stock-data** | Apache-2.0 | 12630★，push 2026-12-18，V3.11.2 | 是（iwencai 除外） | **最高**。37 个数据源映射表 + 「备用源速查 & 降级策略」+「已死透别用」名单，可直接作为本项目备份源选型蓝图 | 它是 Skill 文件（Markdown+内嵌 Python）非独立库；**代码许可不覆盖底层数据条款** |
| 2 | **chstockdata**（joycoding2000） | Apache-2.0（PyPI 分类器 + LICENSE 全文） | 0.4.4，上传 2026-10-26 | 是（no API keys） | 高。直连腾讯/mootdx-TDX/东财/新浪/同花顺/财联社/上交所/深交所；核心路径不依赖 akshare | 0.4.4 明确标注部分能力为"bounded supplies"（受限供给），Mishi/H01-B 等未覆盖；`mootdx`/`mcp` extras 依赖冲突 |
| 3 | **zzshare**（zzquant/zzshare） | MIT（分类器） | 0.4.23，上传 2026-12-19；487★，push 2026-12-19 | 是（无需 Token） | 中高。tushare 兼容 API；40+ 接口含涨停复盘、龙虎榜、情绪指标、板块热度——正好覆盖本项目单源的 `limitUp`/`brokenBoard`/`strongPool`/`hot` | **PyPI `license` 字段为空**，仅分类器标 MIT，需核对仓库 LICENSE 原文；仓库创建仅 2026-01-31，历史短 |
| 4 | **stoke**（birdilsss-byte） | MIT | 9★，push 2026-06-20 | 是（零 Key/零注册） | 低。14 接口 6 层，基于通达信 TCP + 腾讯/东财/财联社/巨潮/同花顺 | **仅 9 star、半年未更新**，成熟度不足；不宜作为生产备份 |
| 5 | **mootdx**（已在册，本轮复核） | MIT | — | 是 | 需修正认知：**2026-09-20 起公开服务器 K 线/五档/逐笔命令全部失效（返回 0 行）**，仅财务快照与 F10「最新提示」可用 | 上一条是 2026-12 多个独立项目的共识结论，本项目不应把 mootdx 当作 kline 备份源 |

### 2.2 交易所官方 / 官方机构（免登录公开页面，许可待逐家核对）

| # | 候选 | 覆盖能力（对应本项目单源能力） | 备注 |
|---|---|---|---|
| 6 | **上交所 交易公开信息** `sse.com.cn/disclosure/diclosure/public/` | `lhb` / `lhbSeats` / `lhbAgency` / `lhbActiveSeats`（现仅 akshare） | 官方原始口径；配置中 `sse` 仍 `enabled=false`、`authorization=null` |
| 7 | **深交所 竞价交易公开信息** `szse.cn/disclosure/deal/public/index.html` | 同上 | 配置中 `szse` 仍 `enabled=false` |
| 8 | **五家期货交易所官方日行情**（上期所/上期能源/郑商所/中金所/广期所） | `futuresSpot`（现仅 akshare）；另可新增持仓排名 | **大商所官网有反爬，官方日行情未接入**（多个独立项目一致结论）；大商所品种历史日 K 需走新浪主力连续 |
| 9 | **巨潮 cninfo `hisAnnouncement/query`** | `announcement` 已有 `akshare_announcement_cninfo` 备用通道 | 本轮新知：**orgId 必须走 `topSearch` 接口获取，禁止自拼**（自拼必导致「查 0 条」假阴性）；北交所为 `gfbj` 前缀；B 股公告挂在对应 A 股代码下 |
| 10 | **国家统计局 / 人民银行** | `macro`（配置中 `nbs`、`pbc` 仍 disabled） | 官方数据库指标：PMI/CPI/PPI/工业/社零/M2/GDP/社融 |

### 2.3 境外宏观（免 Key）

| # | 候选 | 免 Key | 备注 |
|---|---|---|---|
| 11 | **IMF Data API / DataMapper** | 是（公开 SDMX 访问无需密钥） | 已在册的 macro 源已含 worldbank/bis/ecb/eurostat/oecd/boe/treasury/boc/rba/snb/boj/fed/norges/statcan，**IMF 尚未接入** |
| 12 | **DBnomics** | 是 | 94 家官方数据提供方、数百万序列；无跨国标准化，宜聚焦查询而非大规模下载 |
| 13 | **BLS Public Data API** | v1 免 Key（25 次/天） | 已在 `public-source-candidates.json` 的 `official_macro_backup_ideas` 中标 `to_evaluate`；美国联邦数据一般属公共领域 |
| 14 | **SEC EDGAR APIs** | 是 | 同上 `to_evaluate`；须遵守 fair access（真实 User-Agent）与频率要求 |

## 3. 关键结论：本项目应优先补的备份面

按「不同域名、不同风控面」原则，a-stock-data 的实践给出如下可直接复用的映射（本项目当前均只有 akshare 单源）：

| 能力（现单源） | 可用的第二源（不同风控面） |
|---|---|
| `fundFlow` | 新浪资金流、腾讯资金流（东财 push2 限流时降级） |
| `lhb` / `lhbSeats` / `lhbAgency` | 上交所官方、深交所官方、通达信数据中心 |
| `limitUp` / `brokenBoard` / `strongPool` | 财联社涨停池、同花顺热点 |
| `blockTrade` | 通达信数据中心大宗交易 |
| `marginTrading` / `marginSummary` | 沪深官方两融（按 SH/SZ 分开取，上交所一页上限 2000 条需翻页） |
| `researchReport` | 新浪研报列表（仅标题/类型/机构/研究员/日期，**无评级与目标价**） |
| `indexConstituent` / `indexWeights` | 中证指数官方、国证指数官方（国证返回月末快照） |
| `etfShares` | 沪深交易所官方 ETF 份额与申赎清单 |
| `sector` | 同花顺所属板块 |
| `kline` | 腾讯 K 线、同花顺行情站（带成交额，含北交所） |

## 4. 必须注意的坑（来自多个独立项目的 2026 实测）

1. **北交所老号段已作废**：`43x`/`83x`/`87x` 基本停用，2026-07-31 实测在市 342 只中 336 只已迁至 `920xxx`。老码**不报错**——东财研报静默返回 0 篇，腾讯行情返回定格在迁移日的僵尸报价（成交量 0，价格偏差 17%~100%+）。本项目 Provider 若遇北交所代码应显式校验/报错，不能把"代码失效"误读成"无数据"。
2. **mootdx 公开服务器 K 线/五档/逐笔 2026-09 起失效**（换版本无效），仅财务快照与 F10「最新提示」可用。
3. **大商所官网有反爬**，官方日行情未接入。
4. **巨潮 orgId 禁止自拼**，须走 `topSearch`。
5. **腾讯 K 线成交量单位不统一**：科创板（688/689）是**股**，其余是**手**。
6. **上交所两融一页最多 2000 条**，需翻页取齐，否则会静默拿到不完整数据。
7. **巨潮互动易只覆盖深市**，沪市公司实测返回 0 条（属正常，非故障）；沪市需走上证 e 互动。
8. **上交所交易公开信息 2026-07-06 起口径变更**：ST/*ST 涨跌幅累计偏离值已合并至「累计达 20%」栏目。

## 5. 合规边界（不可绕过）

- 本项目只接受 `synthetic` 或 `open-licensed`，且**必须有 `licenses/<source-id>/` 下的许可原文**（见 `licenses/README.md`）。
- **代码许可 ≠ 数据许可**：Apache-2.0 / MIT 覆盖的是库代码，不覆盖其抓取的底层数据。上表所有候选的 `data_terms_status` 均为**未核对**。
- 上述候选在取得可核对许可原文、并由用户确认覆盖本项目用途（仅本人非商业学术研究、本地缓存/归档、不再分发）之前，**一律保持 `enabled=false`、`authorization=null`，不得抓取或入库**。
- 不得抓取未授权站点、不得绕过访问控制或限流。

## 6. 建议的下一步（按投入产出比排序）

| 优先级 | 动作 | 理由 |
|---|---|---|
| P0 | 核对 `zzshare` / `chstockdata` 仓库 LICENSE 原文与数据条款，保存到 `licenses/` | 两者均免 Key、活跃度高，且覆盖本项目最多的单源能力 |
| P0 | 逐能力核对「交易所官方」类（sse/szse/五家期交所/中证/国证/统计局/央行）的公开使用条款 | 官方源风控面与东财/腾讯完全不同，是最稳的备份方向 |
| P1 | 参考 a-stock-data 的备用源速查表，为 79 个单源能力逐个指定第二源 | 目标是把单源能力数从 79 降到 0 |
| P1 | 补 `mootdx` 登记状态：标注 K 线能力已失效 | 避免后续误选为 kline 备份 |
| P2 | 评估 IMF / DBnomics / BLS / SEC EDGAR 接入 `macro` 与美股披露 | 扩展面，非当前风险 |
| — | **不建议**接入 `stoke`（9★、半年未更新） | 成熟度不足 |

---

本报告仅供研究参考，不构成个人投资建议。
