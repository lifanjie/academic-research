# 多源容灾稳定性评估与增强（2026-12-21）

> 触发：`https://ashareapi.com/status` 展示「70 数据源 · 互为备份 · 一个不可用就换下一个」，
> 用户要求检查该页并为本项目更新更多互备源、源挂自动换、稳定运行。

## 0. 结论先行

| 项 | 结论 |
|---|---|
| ashareapi 能否直接接入 | ❌ 不能。它是**付费 API 服务**（按返回行数计费、机构版每日额度），需 API Key；与项目 `config/data_sources.json` 顶层 policy「仅使用免费公开数据源」冲突 |
| 能否照搬它的 70 源 | ❌ 不能。其 70 源是单一服务商聚合，项目不能绕过其访问控制去逐个抓取；且多数底层源（东财/同花顺/交易所）许可待确认或已排除 |
| 本项目真实可互备源 | 29 个已启用源，其中 21 个能力配了 order 备份链；**78 个能力真实只有 akshare 一源**（synthetic 是合成样例，不算真实备份） |
| 本轮实际改进 | ① 清除 order/crosscheck 里 4 个从未启用的幽灵源（假备份）② 空结果自动切换（防上游静默故障）③ 实测连续取数 + 故障注入均正常 |

## 1. ashareapi 状态页对照（2026-12-21 抓取）

页面自述机制，与本项目对照：

| ashareapi 机制 | 项目现状 | 本轮动作 |
|---|---|---|
| 自动挑最快（每次从近期表现最好的源取） | 项目按 order 固定顺序，不做延迟排序 | 保持（固定顺序可预测、可追溯；延迟排序会引入写放大与偶发抖动） |
| 连续失败跳过 5 分钟 | 项目已有：连续失败 2 次降权、冷却 60s→指数退避封顶 30min，成功即清零 | 已具备，无需改 |
| 空结果不算故障 | 项目原样：空结果 `res.ok=true` 但不切换 | ✅ 本轮增强为空结果**自动切换到下一源**，全空才回第一个空结果；空结果仍不降权 |
| 70 源互备 | 项目 29 启用源，按能力分散 | 受许可门禁约束，不用未授权源凑数 |

页面分类统计（其自有服务，非本项目）：龙虎榜 3、财务 4、资金流 9（部分不可用）、公告/新闻/研报 5、热榜/情绪 2、板块 14、行情 21、其他 12，共 70。
可用性记录：2026-08-07 资金流多源故障自动切换未中断、2026-08-12 备用源恢复，近 30 天无中断。

## 2. 项目容灾覆盖度实测

用 `loadConfiguredProviders()` 实际加载 29 个 provider 并调用 `capabilities()` 统计：

- 99 个能力中，**78 个真实只有 akshare 一源**（synthetic 为合成样例不计）。
- 21 个能力配了 order 备份链，其中 7 个曾引用未启用的幽灵源。
- `macro` 有 16 个 open-licensed 宏观源（worldbank/bis/ecb/…），但**故意不配 order**：
  各源指标命名空间不同（GDP/CPI/利率口径各异），切换会返回错误口径数据。
  既有测试 `source_router.test.js` 明确断言 `policy.order.macro === undefined`，本轮尊重该决策。

## 3. 本轮改动

### 3.1 清除幽灵源（假备份）

`config/source_policy.json` 的 order/crosscheck 中移除 `efinance`/`adata`/`qstock`/`mootdx`：
- 这些源从未在 `data_sources.json` 启用（`authorization=null`）；
- 许可状态：`efinance` MIT 代码许可但底层东财数据许可待确认；`adata` Apache-2.0 但多源融合许可成本高；`qstock` 数据来源于商业门户公开接口；`mootdx` K 线端点已失效（见 `docs/public-source-candidates.json`）；
- 保留在 order 里只会让每次 failover 白跑一次 `SOURCE_NOT_AVAILABLE`，并制造"有备份"的错觉。

清理结果：
- order 21 个能力：`quote/kline/finance/tradeCalendar/fundFlow/sector/indexConstituent` 移除幽灵源。
- crosscheck 18 个能力：同步移除；`fundFlow` 清理后仅剩 1 源，删除其 crosscheck 配置（单源无交叉校验意义）。
- 幽灵源引用数实测归零。

### 3.2 空结果自动切换（防静默故障）

`src/source_router.js`：
- 新增 `emptyFallback`（默认 `true`，`ACADEMIC_EMPTY_FALLBACK=off` 可关闭）；
- 主源返回 0 行时，标记 `attempt.empty_result=true` 并继续尝试下一源；
- 后续源有数据 → 采用，meta 标注 `empty_fallback_used=true` + `empty_sources=[...]`；
- 全部源均空 → 返回**第一个源的空结果**（保持原语义，"市场真没数据"不是错误）；
- 空结果**不记入健康度失败**（对齐 ashareapi「空结果不算故障」）。

`tools/academic_data_ops.js`：
- CLI fetch 输出标注「空结果→切换」；环境变量 `ACADEMIC_EMPTY_FALLBACK=off`；
- 帮助文本同步。

### 3.3 测试

`test/source_router.test.js` 新增 4 项：主源空→切备源、全空返回第一个空结果、空结果不降权、关闭开关恢复原语义。
`test/akshare_sector_sina.test.js` / `test/source_router.test.js` 更新幽灵源清理后的断言。

## 4. 稳定性验证

| 验证项 | 方法 | 结果 |
|---|---|---|
| 连续取数稳定 | `fetch quote --sources akshare,akshare_sina,baostock` 连续 3 次 | 3/3 成功，source=akshare，rows=2 |
| 故障注入自动切换 | `--sources ghost_source,akshare` | ghost 跳过（SOURCE_NOT_AVAILABLE），切到 akshare 成功 |
| 空结果切换 | 单元测试 4 项（注入时钟/多源） | 全过 |
| 源状态 | `sources --json` | total 37 / enabled 29 / excluded 8 / pending 0 / blocked 0 |
| 幽灵源引用 | 脚本扫描 order+crosscheck | 0 |
| API 文档一致 | `npm run api:docs:check` | exit 0 |
| 全量回归 | `node --test test/*.test.js` | 415 项：408 通过、2 失败（admin 既有）、5 取消（realtime 既有）；stash 对照基线失败集合一致 |

## 5. 已知单点（未解决，需新授权源）

以下 78 个能力真实只有 akshare 一源，挂掉则无真实备份（synthetic 仅合成样例）：
hot / technical / buyback / blockTrade / limitUp / brokenBoard / restrictedRelease / ipoReview / lhbAgency /
lhbActiveSeats / lhbSeats / lhbSeatRank / researchReport / chinaBondYield / chinaUsYield / lhbStockStats /
lhbTraderStats / limitDown / strongPool / previousLimitUp / businessComposition / etfSpot / convertibleBond /
convertibleBondTerms / shareCapital / controllerHoldings / conceptSummary / boardIndex / disclosureSchedule /
earningsReport / equityPledge / equityPledgeDetail / managementHoldings* / institutionalResearch* /
marginTrading / marginSummary / northboundFlow / southboundFlow / northboundHoldings* / etfShares /
indexWeights / newIpo / southboundStockStats / marketActivity / highLowStats / marketValuation / marketPb /
indexPe / indexPb / marketDividendYield / institutionRatings / profitForecast* / esgRating / fundHoldings* /
buffettIndex / equityBondSpread / indexList / etfKlineHistory / sectorList / flash / search / stockList /
industryPe / financeSheet / etfPcf / financeIndicator / etfThsSpot / financeKeyIndicator / usKline / fxSpot 等。

不为凑数降低合规标准。若后续出现许可明确的免费独立源（不同于东财风控面），按 `docs/single-source-backup-mapping-20261221.md` 的映射表逐个接入。

## 6. 改动文件

- `config/source_policy.json`（清除幽灵源、删单源 crosscheck）
- `src/source_router.js`（emptyFallback 配置与切换逻辑、空结果观测字段）
- `tools/academic_data_ops.js`（环境变量、帮助文本、CLI 输出）
- `test/source_router.test.js`（4 项新测试 + 幽灵源断言更新）
- `test/akshare_sector_sina.test.js`（order 断言更新）
- 本文档

未改 `data/` 归档、未改 catalog 契约、未启用任何未授权源。
