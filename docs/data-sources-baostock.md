# BaoStock（证券宝）数据源接入说明（2026-12-17 启用）

## 1. 官方说明与项目使用边界

- 官方平台介绍（https://www.baostock.com/mainContent?file=home.md ）：「证券宝`www.baostock.com`是一个**免费、开源**的**证券数据平台**（无需注册）」，提供证券历史行情、上市公司财务数据等，通过 Python API 获取。
- 官方 A 股 K 线示例（https://www.baostock.com/mainContent?file=stockKData.md ）演示 `query_history_k_data_plus(...)` 后 `result.to_csv("D:\\history_A_stock_k_data.csv", index=False)`。
- 访问限制（https://www.baostock.com/blacklist ）：「每日 API 请求总量上限为 5 万次，且不支持并发访问，触发限制后 IP 将被自动列入黑名单。」黑名单错误码 `10001011`；解封需通过官方 QQ 群（1128507078）联系管理员并提供公网 IP。官方技术邮箱 `baostock@163.com`。
- 免责声明（https://www.baostock.com/disclaimer ）第 5 节：网站内容（文字/图片/代码/设计等）版权归其所有，未经书面许可不得复制、传播或用于商业用途；第 1/3 节：信息仅供参考、不保证服务不中断。
- 项目解读：官方提供免费 API + 官方本地 CSV 保存示例，普通查询与本人本地研究归档可用；对长期自动归档等未明确事项采取保守自我约束。**出处、原文摘录、边界承诺与用户确认记录见 [licenses/baostock/TERMS.md](../licenses/baostock/TERMS.md)**（配置 `authorization_ref` 指向该文件；并非 BaoStock 出具的许可协议）。

## 2. 实现

| 文件 | 作用 |
|---|---|
| `scripts/baostock_bridge.py` | 白名单 Python bridge（3 个 action）：`kline_history` → `bs.query_history_k_data_plus(...)`；`trade_dates` → `bs.query_trade_dates(...)`；`index_stocks` → `bs.query_hs300_stocks` / `query_zz500_stocks` / `query_sz50_stocks`。每次 `bs.login()` → 查询 → `bs.logout()`（finally）；baostock 打印重定向到 stderr，仅 stdout 输出 JSON。登录/查询 `error_code=10001011` → `BAOSTOCK_BLACKLISTED`。 |
| `src/baostock_bridge.js` | 受控 Node bridge：进程内**串行队列**（不并发）；相邻调用默认间隔 **1000ms**（`BAOSTOCK_MIN_INTERVAL_MS`）；**每日预算默认 40,000 次**（`BAOSTOCK_DAILY_CAP`，官方上限 50,000，预留 10,000 余量），按北京时间日期写入 `logs/baostock_usage.json`，超预算直接拒绝 `BAOSTOCK_DAILY_LIMIT` 且不启动 Python；遇 `10001011`/`BAOSTOCK_BLACKLISTED` 写入 `logs/baostock_block.json`（`blocked:true`），此后所有调用 fail-closed（`BAOSTOCK_BLACKLISTED`）直到人工处理；不重试、不换 IP；超时 90s、输出上限 20MB。 |
| `src/baostock_provider.js` | `BaostockProvider`（name `baostock`，`authorization: open-licensed`，`authorizationRef: licenses/baostock/TERMS.md`，**当前实现 `quote`、`kline`、`tradeCalendar`、`indexConstituent`（成员级降级）**）；`normalizeCode` 接受 `sh600519` / `600519` / `sh.600519` 并转 `sh.600519` 传给 SDK。 |
| `config/data_sources.json` | `baostock` 改为 `enabled:true`、`authorization:open-licensed`、`authorization_ref:licenses/baostock/TERMS.md`、`provider_module:src/baostock_provider.js`、`provider_class:BaostockProvider`、`capabilities:["quote","kline","tradeCalendar"]`、`access_rules` 记录 50000 上限/禁止并发/黑名单错误码、`blockers:[]`。来源统计：total **31**、enabled **23**（含 synthetic，即 22 个真实来源）/ pending **7** / excluded **1** / requested_external **30**。 |
| `config/source_policy.json` | `quote`/`kline` 三源（akshare、akshare_sina、baostock）；`tradeCalendar` 双源（akshare、baostock）；`indexConstituent` 三源（akshare、akshare_csindex、baostock，成员级降级）；`finance` 暂不含 baostock（未实现）。 |

字段映射：

- `quote`（`limit` 1–30 默认 5；取近端窗口日线，不复权 `adjustflag=3`；`volume` BaoStock 单位**股** → 项目单位**手**（÷100）；`turn` 已是百分比（%）；`amount` 元）；返回 `adj:"none"`、`adj_note`。
- `kline`（`period` day/week/month，`count` 1–100 默认 5；统一取日线 **`adjustflag=2` 前复权**，周/月由日线本地聚合：open 首日、high/low 极值、close 末日、volume/amount 求和、date 末日；`adj:"qfq"`）。
- `tradeCalendar`（`date` / `year` / `start`+`end` / 缺省当前月；`trading_only`、`limit` 1–1000 默认 400、`offset`）：调用 `query_trade_dates(start_date=范围起, end_date=范围结束年份的 12-31)`（BaoStock 对已排定未来交易日也返回 is_trading_day=1），据此计算 `is_last_of_week/month/quarter/year`；每天输出一行（含周末/节假日 is_open=false）。
- `indexConstituent`（成员级降级，`index` 支持 `sh000300`（沪深300）/`sh000905`（中证500）/`sh000016`（上证50），`limit` 1–500 默认 300）：调用 `query_hs300_stocks`/`query_zz500_stocks`/`query_sz50_stocks`，仅映射 `index_code`、`code`（`sh.600000`→`sh600000`）、`name`（`code_name`）；`price/change_pct/pe_ttm/pb/market_cap/float_market_cap/turnover_rate` 为 null，`data.degraded=true`，`data.update_date` 记录 BaoStock `updateDate`（本次 2026-12-14）。

## 3. 真实小流量验证（2026-12-17，只读，未写正式归档）

- `node tools/academic_data_ops.js crosscheck quote --json`（policy 三源）→ **exit 0**、`ok=true`、`consistent=true`、`overlap_keys=5`、`matched_keys=5`、`compared_fields=40`、`agreed_fields=40`、`discrepancies_count=0`、`only_in_source={akshare:0, akshare_sina:0, baostock:0}`；三源各 5 行；`easyquotation` 记 `SOURCE_NOT_AVAILABLE`。
- `crosscheck kline --json`（三源，默认 day/count=5/qfq）→ **exit 0**、`consistent=true`、`overlap_keys=5`、`compared_fields=35`、`agreed_fields=35`、`discrepancies_count=0`、`only_in_source` 全 0；三源各 5 行；`mootdx` 记 `SOURCE_NOT_AVAILABLE`。
- `crosscheck tradeCalendar --json`（akshare、baostock；默认当前月 2026-12）→ **exit 0**、`consistent=true`、`overlap_keys=31`、`compared_fields=186`、`agreed_fields=186`、`discrepancies_count=0`、`only_in_source={akshare:0, baostock:0}`；两源各 31 行；`adata` 记 `SOURCE_NOT_AVAILABLE`。
- `fetch tradeCalendar --sources ghost,baostock --params '{"date":"2026-12-17"}' --json` → **exit 0**、`source=baostock`、`fallback_used=true`、rows=1（`{"date":"2026-12-17","is_open":true,"is_last_of_week":false,"is_last_of_month":false,"is_last_of_quarter":false,"is_last_of_year":false}`）；attempts：ghost `SOURCE_NOT_AVAILABLE` → baostock ok。
- `healthcheck --json` 全量（约 28.4 秒）→ **exit 1**（因 `indexConstituent` 真实不一致）、`total=10 multi_source=7 consistent=6 inconsistent=1 failover_only=2 single_source=1 failed=0 no_source=0`；多源一致：`quote`、`kline`、`finance`、`tradeCalendar`、`dividend`、`shareholderCount`；`indexConstituent` 仍 inconsistent（当前 overlap 216 / compared 648 / discrepancies 3）；failover_only：`news`、`sector`；single_source：`fundFlow`。
- 访问限制实测：`logs/baostock_usage.json` 按北京时间日期计数（查询示例后 count=3，`daily_cap:40000`）；`bs.login()` 成功、`query_history_k_data_plus`/`query_trade_dates` 均 error_code=0。官方上限 50,000 次/日与禁止并发已写入 bridge 保护逻辑（默认预算 40,000、串行 + 最小间隔 1000ms）。
- 候选库对比：`efinance`/`adata` 因 `push2his.eastmoney.com` 被远端断开无法实时验证、`mootdx` 因通达信服务器不可达且 httpx 依赖冲突已卸载（httpx 恢复 0.29.0）；BaoStock 官方 SDK 可正常访问，故优先启用 BaoStock。

## 4. 测试与限制

- 新增 `test/baostock.test.js` 9 项（元数据/登记；quote 映射；kline qfq 日线与周/月聚合；tradeCalendar 全年日历算标记 + trading_only/limit/offset；indexConstituent 成员级降级映射（index_code/code/name、快照字段 null、排序去重 limit、三个指数映射、非法 index）；不支持能力/bridge 错误映射；akshare→baostock 切换；bridge 串行 + 最小间隔 + 每日预算 fail-closed；黑名单 10001011 写 block 文件并停止后续请求）。`npm test` **233/233 通过**。
- 2026-12-17 追加 `indexConstituent` 后实测（只读，未写归档）：
  - `crosscheck indexConstituent --json`（policy：akshare、akshare_csindex、baostock；fields.indexConstituent=index_code/code/name）→ exit 1、`ok=true`、`consistent=false`、`overlap_keys=300`、`matched_keys=296`、`compared_fields=900`、`agreed_fields=896`、`discrepancies_count=4`、`only_in_source={akshare:84, akshare_csindex:0, baostock:0}`；三源各 300 行。4 处差异均为 name：sh600372（akshare `XD中航机` vs 其余 `中航机载`）、sz000725（`京东方Ａ` vs `京东方A`）、sz000858（akshare/csindex `五 粮 液` vs baostock `五粮液`）、sz002001（`新 和 成` vs `新和成`）。
  - `crosscheck indexConstituent --sources akshare_csindex,baostock --json` → exit 1、`consistent=false`、`overlap_keys=300`、`matched_keys=299`、`compared_fields=900`、`agreed_fields=899`、`discrepancies_count=1`（仅 sz000858 名称空格 `五 粮 液` vs `五粮液`）、`only_in_source` 均 0 → 中证官网与 BaoStock 两源成分名单 300/300 一致（独立来源印证官方名单），新浪名单有 84 只不在两源名单中（与用户「研究用成分以官方 `indexMembership` 为准」的决定一致）。
  - `healthcheck --capabilities indexConstituent --json` → exit 1、`inconsistent`、available=akshare/akshare_csindex/baostock、overlap=300、matched=296、compared=900、discrepancies=4。
- 限制：
  - 实现 `quote`/`kline`/`tradeCalendar`/`indexConstituent`（成员级降级）；BaoStock 的财务/行业分类/复权因子等尚未映射，`finance` 暂不含 baostock 候选；`indexConstituent` 的 `code` 为带市场前缀代码、其余行情快照字段为 null（`degraded=true`）。
  - `kline` 的周/月线是前复权日线本地聚合（BaoStock 原生周/月复权口径不同）；`quote` 为不复权日线；`volume` 已由股换算为手；`turn` 已是 %。
  - `tradeCalendar` 依赖 BaoStock 返回的全年交易日安排（含已排定未来交易日）；数据更新以 BaoStock 为准。
  - 每日预算/串行/黑名单保护为进程内状态文件（`logs/baostock_usage.json`、`logs/baostock_block.json`）；多进程并发不在保护范围，本机脚本应保持单进程调用。
  - 若遇 `BAOSTOCK_BLACKLISTED`：按官方访问规则通过 QQ 群联系管理员解封并提供公网 IP；人工确认后删除/重置 `logs/baostock_block.json` 才会恢复调用。
  - 本次未写正式归档（`aggregate` 未对本源执行）；未实现后台/定时巡检接入。

## 5. 2026-12-17 追加 `finance`（降级，4 个指标）

- bridge 新增 action `profit_data`（`bs.query_profit_data(code, year, quarter)`），白名单 action 共 5 个（`kline_history`、`trade_dates`、`index_stocks`、`profit_data`、`growth_data`；当前 Provider 使用前 4 个，`growth_data` 暂未使用）。
- `BaostockProvider.capabilities()` 增加 `finance`：`_fetchFinance(p)` 从当前季度向前按季度循环（最多 limit+4 次尝试），调用 `query_profit_data` 取 `statDate` 报告期；仅映射 **4 个与主通道口径一致的指标**：`gross_margin`（`gpMargin`×100，%）、`net_margin`（`npMargin`×100，%）、`total_revenue`（`MBRevenue`，元）、`net_profit_total`（`netProfit`，元）；`degraded=true`，`degraded_note` 说明范围。
- **不映射** `roeAvg`（BaoStock 平均 ROE 与主通道 ROE 口径不同：实测 2026-09-30 25 vs 24.47、2026-06-30 17.95 vs 16.75、2025-12-31 34.46 vs 32.53，首轮映射时出现 3 处 number_mismatch）与 `YOYNI`（净利润同比与主通道归母净利润增长率不同：-0.2715 vs -0.246524、-2.029 vs -1.951594、1.3653 vs 1.471418、-4.5049 vs -4.532254，4 处 number_mismatch），剔除后三源交叉校验一致。
- `config/source_policy.json`：`finance` 的 `order`/`crosscheck` 重新加入 `baostock`（akshare → akshare_em → baostock → adata → efinance）。
- 实测（2026-12-17，只读）：`crosscheck finance`（akshare、akshare_em、baostock；默认 `{code:"sh600519"}` limit 4）→ **exit 0**、`ok=true`、`consistent=true`、`overlap_keys=76`、`matched_keys=76`、`compared_fields=304`、`agreed_fields=304`、`discrepancies_count=0`、`only_in_source={akshare:32, akshare_em:0, baostock:0}`；行数 akshare 108、akshare_em 72、baostock 14（4 个指标 × 报告期，部分指标缺失期）。
- 测试：`test/baostock.test.js` 增至 10 项（新增 finance 季度 profit 映射：4 指标、单位/取整、周期循环、不调用 growth_data）；`npm test` 234/234 通过。`test/sources.test.js` 的 baostock 能力断言更新为 5 个（quote/kline/tradeCalendar/indexConstituent/finance）。

## 6. 2026-12-17 第 31 轮追加 `indexMembership`（成员级降级，failover-only 备份）

- 目的：`indexMembership`（中证官网 `index_stock_cons_csindex`，用户决定的权威成分口径）此前仅 `akshare` 单源，且中证官网曾出现 ReadTimeout；新增 BaoStock 作为主源失败时的名单降级备份，不改变主源权威口径。
- 实现：`BaostockProvider.capabilities()` 增至 6 个（quote/kline/tradeCalendar/indexConstituent/indexMembership/finance；第 33 轮再加 `valuation` → 共 7 个）；`_fetchIndexMembership(p)` 复用 `index_stocks` action（`query_hs300_stocks`/`query_zz500_stocks`/`query_sz50_stocks`）：`updateDate → trade_date`、指数规范为 `index_code=000300/000905/000016`、`code`（sh/sz 前缀规范）、`code_name → name`；`index_name/index_name_en/name_en/exchange/exchange_en` 为 null；默认 `index=000300`，支持 `sh000300/000905/000016` 与带点写法，其余 `INVALID_PARAM`；`limit` 1–500 默认 300；输出 `degraded=true` + `degraded_note`。
- 策略：`config/source_policy.json` 的 `order.indexMembership` 与 `crosscheck.indexMembership` 均为 `["akshare","baostock"]`；因主源快照 trade_date=2026-12-16、BaoStock updateDate=2026-12-14，默认主键 `trade_date|index_code|code` 的日期口径不同，第 32 轮新增 `key_fields.indexMembership=["index_code","code"]`（按成员键对齐）与 `fields.indexMembership=["index_code","code"]`（只比较成员集合，不比较 trade_date/name 等）。实跑 `crosscheck indexMembership`（参数 `{index:"000300",limit:300}`）：overlap 300 / matched 300 / compared 600 / agreed 600 / discrepancies 0（首次运行遇 csindex ReadTimeout 仅 baostock 成功 → INSUFFICIENT_SOURCES；重试两源 300 行成功）。
- 实测（只读）：`fetch indexMembership --sources ghost,baostock --params '{"index":"000300","limit":5}' --json` → exit 0、source=baostock、rows=5、fallback_used=true、degraded=true（attempts：ghost SOURCE_NOT_AVAILABLE → baostock ok；样例 `2026-12-14|000300|sh600000 浦发银行`、`sh600009 上海机场`、`sh600010 包钢股份`）；`healthcheck --capabilities indexMembership --json`（第 32 轮启用 crosscheck 后）→ exit 0、`multi_source=1 consistent=1`、overlap 300 / matched 300 / compared 600 / disc 0、sources akshare/baostock 各 300 行；全量 `healthcheck --write --json` → `total=13 multi_source=9 consistent=8 inconsistent=1 failover_only=3 single_source=1 partial_failures=1`（本次 macro 遇瞬态 `ecb:ECB_TIMEOUT`，用其余 7 源比较 overlap 56 / compared 224 / disc 0；indexMembership consistent 300/300/600/0）。
- 测试：`test/baostock.test.js` 新增 `indexMembership` 映射/键（`2026-12-14|000300|sh600000`）/默认 000300/limit/去重排序/不支持指数 `INVALID_PARAM` 用例；`test/sources.test.js` 的 baostock 能力断言更新为 6 个；`npm run data:docs` 与 `npm run api:docs` 重新生成。`npm test` **249/249 通过**。
- 限制：BaoStock 仅提供 HS300/ZZ500/SZ50 三类指数成分（其余中证指数仍仅主源）；不含权重、英文名、交易所与行情快照（相应字段 null）。

## 7. 2026-12-17 第 33 轮追加 `valuation`（降级，failover-only 备份）

- 目的：`valuation`（akshare 百度估值，4 个指标：总市值/市盈率(TTM)/市盈率(静)/市净率）此前仅 `akshare` 单源；新增 BaoStock 日线估值字段作为主源失败时的降级备份（仅 2/4 指标）。
- 实现：`scripts/baostock_bridge.py` 白名单 action 增至 6 个，新增 `valuation_history`（`query_history_k_data_plus(code, "date,code,peTTM,pbMRQ,psTTM,pcfNcfTTM", frequency="d", adjustflag="3")`；code 形如 `sh.600519`、start/end `YYYY-MM-DD`；复用既有串行/最小间隔/每日预算/黑名单保护）。`src/baostock_provider.js` 的 `BaostockProvider.capabilities()` 增至 7 个（+`valuation`）；`_fetchValuation(p)`：
  - `indicator` 仅支持 `市盈率(TTM)`→`peTTM`、`市净率`→`pbMRQ`（单位 倍）；`总市值`、`市盈率(静)` → `INVALID_PARAM`（不冒充备份）
  - `period` ∈ 近一年/近三年/近五年/近十年/全部（否则 `INVALID_PARAM`）→ 由 `now` 推导 start/end；`limit` 1–1000 默认 30；日期倒序、按 `code|indicator|date` 去重；行键与 akshare valuation 相同
  - 输出 `degraded=true` + `degraded_note`；`config/data_sources.json` baostock capabilities 增加 `valuation`
- 策略：`order.valuation=["akshare","baostock"]`（failover-only，不配置 crosscheck；百度估值与 BaoStock 估值字段口径不同源，不宣称一致）。
- 实测（只读）：`fetch valuation --sources ghost,baostock --params '{"code":"sh600519","indicator":"市盈率(TTM)","limit":5}' --json` → **exit 0**（约 8 秒）、source=baostock、rows=5、fallback_used=true、degraded=true；attempts：ghost SOURCE_NOT_AVAILABLE → baostock ok；样例 `sh600519|市盈率(TTM)|2026-12-17=23.005188 倍`、`2026-12-16=23.035922`、`2026-12-15=23.202983`、`2026-12-14=23.428167`、`2026-12-11=23.46164`；`healthcheck --capabilities valuation --json` → exit 1、`failover_only=1`、avail=akshare,baostock；全量 `healthcheck --write --json` → `total=14 multi_source=9 consistent=8 inconsistent=1 failover_only=4 single_source=1 partial_failures=1`（本次 macro 瞬态 `ecb:ECB_TIMEOUT`，7 源 overlap 56 / compared 224 / disc 0；indexMembership consistent 300/300/600/0）。
- 测试：`test/baostock.test.js` 新增 valuation 用例（映射、单位、period 窗口、排序/去重、limit、不支持指标/周期 `INVALID_PARAM` 且不发请求）；`test/sources.test.js` baostock 能力断言更新为 7 个；`npm run data:docs`、`npm run api:docs` 重新生成；`npm test` **252/252 通过**。
- 限制：仅覆盖 2/4 指标（市盈率(TTM)、市净率）；不含总市值/市盈率(静)；值为 BaoStock 不复权口径。未做跨源 pairwise 校验（不同源估值口径不同）。

## 8. 2026-12-17 第 36 轮追加 `companyProfile`（降级，failover-only 备份）

- 目的：`companyProfile`（akshare 东方财富/巨潮公司概况，26 字段）此前仅 `akshare` 单源；新增 BaoStock `query_stock_basic` 作为主源失败时的基本标识降级备份（仅证券简称/上市日期）。
- 实现：`scripts/baostock_bridge.py` 白名单 action 增至 7 个，新增 `stock_basic`（`bs.query_stock_basic(code=code)`，code 形如 `sh.600519`，返回 code/code_name/ipoDate/outDate/type/status；复用串行/最小间隔/每日预算/黑名单保护）。`src/baostock_provider.js` 的 `BaostockProvider.capabilities()` 增至 8 个（`quote`/`kline`/`tradeCalendar`/`indexConstituent`/`indexMembership`/`companyProfile`/`valuation`/`finance`）；`_fetchCompanyProfile(p)`：
  - 仅映射 `code`、`short_name`（code_name 证券简称）、`listed_date`（ipoDate，YYYY-MM-DD）；`company_name`（公司全称）、`english_name`、`market`、`industry`、`registered_capital_wan` 等其余 23 个字段为 null（不把简称当公司全称）
  - 仅保留与请求 code 匹配的记录（最多 1 条）；无匹配记录返回空列表（不伪造）；输出 `degraded=true` + `degraded_note`，fields 26 个与契约一致
  - `config/data_sources.json` baostock capabilities 增加 `companyProfile`（顺序在 `indexMembership` 之后、`valuation` 之前，与 provider 声明一致）
- 策略：`order.companyProfile=["akshare","baostock"]`（failover-only，不配置 crosscheck——BaoStock 仅有简称/上市日期，口径不同不比较）。
- 实测（只读）：`fetch companyProfile --sources ghost,baostock --params '{"code":"sh600519"}' --json` → **exit 0**（约 14 秒）、source=baostock、rows=1、fallback_used=true、degraded=true；attempts：ghost SOURCE_NOT_AVAILABLE → baostock ok；row：`code=sh600519, short_name=贵州茅台, listed_date=2001-08-27, company_name=null, english_name=null, market=null`；fields 26；`healthcheck` 全量（第 36 轮，约 131 秒）→ failover_only 5 个含 companyProfile[akshare,baostock]，快照 `reports/healthcheck-20261217T141323-749Z.json`。
- 测试：`test/baostock.test.js` 新增 companyProfile 用例（26 字段顺序与 catalog 一致、short_name/listed_date 映射、company_name 等 null、keyFor、空行返回空列表）；`test/sources.test.js` baostock 能力断言更新为 8 个；生成文档重新生成；`npm test` **254/254 通过**。
- 限制：仅覆盖基本标识（3/26 字段）；无公司全称/英文名/注册地址/经营范围等；未做跨源 pairwise 校验。

