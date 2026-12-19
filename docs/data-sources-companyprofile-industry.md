# `companyProfile` 备用能力增强：BaoStock 补 `industry`（第 47 轮，2026-12-17/18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 7 轮：`companyProfile`（公司简况，26 字段，主键 `code`）已由 `akshare` 主通道 + `baostock` 降级 failover-only 备份覆盖；本轮不新增能力/来源，而是**增强 BaoStock 降级备份的数据完整度**：在 `query_stock_basic`（`short_name`/`listed_date`）之外，调用 BaoStock `query_stock_industry` 补充 `industry`（证监会行业分类，去掉分类代码前缀，与主通道 `industry` 名称一致），使备份可用字段由 3 个增至 4 个（`code`/`short_name`/`listed_date`/`industry`）。

## 1. 来源与许可

- BaoStock 官方免费 API（`licenses/baostock/TERMS.md`；仅本人非商业学术研究、本地缓存/归档、不再分发）；Provider `authorization=open-licensed`、`authorizationRef=licenses/baostock/TERMS.md`。不新增外部依赖/来源条目（baostock 已启用，enabled 仍 28）。
- 新 action：`scripts/baostock_bridge.py` 增加白名单 `stock_industry`（9→**10** 个 action）与 `_stock_industry(params)`：校验 `CODE_RE`（形如 `sh.600519`）→ `_quiet(bs.query_stock_industry, code=code)` → `_check(rs, "query_stock_industry")` → fields/rows 输出；dispatch 加分支 `elif action == "stock_industry": fields, rows = _stock_industry(params)`；docstring 更新。
- 实测（2026-12-17）：`bs.query_stock_industry(code="sh.600519")` → 字段 `['updateDate','code','code_name','industry','industryClassification']`；行 `['2026-12-14','sh.600519','贵州茅台','C15酒、饮料和精制茶制造业','证监会行业分类']`；`sz.000001` → `['2026-12-14','sz.000001','平安银行','J66货币金融服务','证监会行业分类']`。主通道 `fetch companyProfile --sources akshare --params '{"code":"sh600519"}'` → `industry=酒、饮料和精制茶制造业, market=上交所, short_name=贵州茅台, company_name=贵州茅台酒股份有限公司`；去掉 BaoStock 前缀 `C15` 后与主通道 industry 名称一致。

## 2. 行为

- `BaostockProvider._fetchCompanyProfile(p)`（`src/baostock_provider.js`）：先 `stock_basic` 取 `code_name`/`ipoDate`（逻辑不变）；随后 `try { const industryRows = await this._call("stock_industry", { code: toBsCode(code) }, "stock_industry"); ... } catch { industry = null; }`：遍历返回行，`normalizeCode(r.code) === code` 的行取 `r.industry`，`String(...).trim()`，`rawIndustry.replace(/^[A-Z]\d{2}/, "").trim() || rawIndustry`（去 `C15`/`J66` 等分类代码前缀；若替换后为空字符串则回退原文）；未命中或无 industry 字段则保持 null。
- **失败降级不阻塞**：`stock_industry` 查询失败（bridge 抛错或返回 `ok:false`，`_call` 抛 `ProviderError`）会被捕获，`industry` 保持 null；`short_name`/`listed_date` 仍正常返回（降级行为不变）。
- `rows` 中 `industry` 由 null 改为解析值；`company_name`/`english_name`/`former_names`/`b_share_code`/`b_share_name`/`h_share_code`/`h_share_name`/`indices`/`market`/`legal_representative`/`registered_capital_wan`/`founded_date`/`website`/`email`/`phone`/`fax`/`registered_address`/`office_address`/`postal_code`/`main_business`/`business_scope`/`company_intro` 等其余 21 个字段仍为 null；`degraded=true`，`degraded_note` 更新为说明 industry 来源（证监会行业分类去前缀）及失败时 null 不阻塞。
- 未改 `config/source_policy.json`、未改能力清单（baostock capabilities 仍 11：quote/kline/tradeCalendar/indexConstituent/indexMembership/companyProfile/valuation/finance/suspension/earningsForecast/earningsExpress）；`resilience.summary` 仍 `{total:21, crosscheck:9, failover_only:11, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；companyProfile 仍 failover-only（不做 crosscheck：主通道 26 字段全、备用仅 4 字段有值，且主通道 market/company_name 等口径不同）。

## 3. 测试与验证

- 新增 `test/baostock_company_profile_industry.test.js`（3 项，已加入 `package.json` 的 `npm test`）：
  1. 能力/注册校验（inspectSources + validateProvider）与映射：stub 对 `stock_basic` 返回 sh.600519 行、对 `stock_industry` 返回 `C15酒、饮料和精制茶制造业` → `row.industry="酒、饮料和精制茶制造业"`、`short_name=贵州茅台`、`listed_date=2001-08-27`、`company_name=null`、`registered_capital_wan=null`、`degraded=true`、`fields.length=26`；调用顺序 `["stock_basic","stock_industry"]`，`calls[1].params={code:"sh.600519"}`；`policy.order.companyProfile` 仍 `["akshare","baostock"]`；
  2. J66 前缀银行示例（`J66货币金融服务` → `货币金融服务`）；多行中只取匹配代码行（忽略 sh.600519 行）；
  3. `stock_industry` 返回 `{ok:false, error:{code:"BAOSTOCK_USAGE_LIMIT"}}` → `industry=null`，但 `short_name/listed_date` 仍返回、`degraded=true`。
- 既有测试更新：`test/baostock.test.js` 的 companyProfile 用例由期望 1 次调用更新为 2 次（`stock_basic` → `stock_industry`，同一 code 参数）；断言 `row.industry=null`（该 stub 行无 industry 字段）；标题更新为「short_name/listed_date and optional industry」。未删除其他断言。
- `python -m py_compile scripts/baostock_bridge.py`、`node --check src/baostock_provider.js` → exit 0。
- `npm test` → **280/280 通过**（277 + 新增 3）。
- 真实取数（只读）：`fetch companyProfile --sources ghost,baostock --params '{"code":"sh600519"}' --json` → **exit 0**（约 2 秒）：`ok=true, source=baostock, rows=1, fallback_used=true, degraded=true`；attempts `ghost:SOURCE_NOT_AVAILABLE` → `baostock:ok`；row：`code=sh600519|short_name=贵州茅台|listed_date=2001-08-27|industry=酒、饮料和精制茶制造业|market=null|company_name=null`；与主通道 `fetch companyProfile --sources akshare` 的 industry（酒、饮料和精制茶制造业）一致（主通道另有 market=上交所、company_name=贵州茅台酒股份有限公司 等）。
- 受控聚合：`aggregate companyProfile --source baostock --json`（默认 params `{code:"sh600519"}`）→ **exit 0**（约 7 秒）：`record_count=1`、`archive={file:"companyProfile/2026-12-17.jsonl", written:1, total_records:2, batch_id:"batch-20261217T162752093Z-fea298cf"}`。抽检记录：`key="sh600519"`、`source="baostock"`、`authorization="open-licensed"`、`authorization_ref="licenses/baostock/TERMS.md"`、`data_status="open-licensed"`、`schema_version=2`、`params={"code":"sh600519"}`、`value={code:"sh600519",short_name:"贵州茅台",listed_date:"2001-08-27",industry:"酒、饮料和精制茶制造业",company_name:null,...}`；`aggregation_log.jsonl` 末条同批次（time 2026-12-17T16:27:52.095Z，archive_file companyProfile/2026-12-17.jsonl）。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168；`baostock=347`（341+3 suspension+1 earningsForecast+1 earningsExpress+1 companyProfile）、`akshare=4930`、statcan=24、`akshare_announcement_cninfo=3`、`akshare_topshareholders_sina=10`、`akshare_lhb_sina=71`。
- `api:docs:check`、`data:docs:check` → exit 0（生成文档未受本轮能力清单影响，仍校验通过）。
- 8766 重启后（PID 25596，`/api/health` ok）：`providers=28`；`baostock` capabilities 仍 11 项（列表不变）；`source_registry.summary={total:36, enabled:28, pending_authorization:7, blocked:0, excluded:1, requested_external:35}`；`resilience.summary={total:21, crosscheck:9, failover_only:11, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`resilience.companyProfile={mode:"failover_only", order_available:["akshare","baostock"], crosscheck_configured:false, crosscheck_available:[]}`；`latest_healthcheck=healthcheck-20261217T162203-940Z.json`（本轮策略/拓扑未变，**未重跑全量 healthcheck**，最新快照仍为此前第 46 轮快照：total 21 / multi 9 / consistent 8 / inconsistent 1 / no_overlap 0 / failover_only 11 / single_source 1 / partial_failures 1（macro ecb:ECB_TIMEOUT））；`source_breakdown.companyProfile` → akshare 1 / baostock 1（均 open-licensed）；`recent_batches[0]`=新批次（companyProfile、1 条、sources=[baostock]、archive_file companyProfile/2026-12-17.jsonl、params={code:"sh600519"}）；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83；`/api/quality` ok=true、errors 0。

## 4. 限制与说明

- 仅新增 `industry` 一个字段（BaoStock 证监会行业分类去分类代码前缀后的行业名称，如 `酒、饮料和精制茶制造业`、`货币金融服务`）；其余 21 字段仍为 null（含 `company_name`/`market`/`registered_capital_wan`/`main_business` 等）。
- `industry` 为可选补充：`stock_industry` 失败时保持 null，不阻塞 `short_name`/`listed_date`；未重试、未绕过；经既有 BaoStock bridge 串行 + 每日预算 40000 + 黑名单保护。
- 仍为 failover-only 降级备份，不做交叉校验/等价声明；未改任何策略/来源/能力清单，`resilience.summary` 不变。

仅为学术研究数据整理，不构成投资建议。
