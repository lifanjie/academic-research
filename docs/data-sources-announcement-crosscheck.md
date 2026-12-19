# `announcement`（公告）交叉校验：`akshare` ↔ `akshare_announcement_cninfo`（4 字段 + 通用 `normalize` 归一层；第 56 轮，2026-12-18）

目标（goal-45fb…「以ashareapi的字段为标准，搜索更多数据源然后进行数据聚合，满足公开源互为备份、自动切换 + 交叉校验的要求」）第 16 轮：`announcement`（公告，主键 `code|date|title`，6 字段）已有 `order.announcement=["akshare","akshare_announcement_cninfo"]`（failover-only；`akshare_announcement_cninfo` 为第 41 轮新增的巨潮资讯备用频道）。本轮把 **`announcement` 从 failover-only 升级为 crosscheck**：在 `params.announcement={"date":"2026-12-16","code":"sz000039","days":1,"limit":20}` 固定取样下，只比较 `code`/`name`/`date`/`title` 4 个对齐字段（`notice_type` 主通道有值、巨潮 null；`url` 为东财 vs 巨潮两套域名 → 不参与比较）。两个源的标题/名称格式存在系统性差异，因此本轮在 `src/source_router.js` 新增 **通用交叉校验归一化层 `normalize`**（仅用于比较与对齐键构造，不改写 Provider 原始行/归档），对 `name` 与 `title` 归一后比较。

## 1. 依据（格式差异与归一）

- 东财主通道（`akshare`，`stock_notice_report`）：标题带 `简称:` 前缀、括号为 ASCII 半角；例：
  - `sz000039` 2026-12-16：`中集集团:中国国际海运集装箱(集团)股份有限公司关于第十一届董事会二〇二六年度第二十一次会议决议的公告`、`中集集团:中国国际海运集装箱(集团)股份有限公司关于与招商蛇口、招商海通续签日常关联交易框架协议的公告`
  - `sz000029` 2026-12-16：`深深房Ａ:第九届董事会第五次会议决议公告`（标题前缀全角 Ａ；主通道列表 name 为半角 `深深房A`）
  - `sh600519` 2026-12-12：`贵州茅台:贵州茅台2026年中期权益分派实施公告`
  - `sz000014` 2026-12-16：`沙河股份:关于召开2026年第五次临时股东会的提示性公告`
- 巨潮备用（`akshare_announcement_cninfo`，`stock_zh_a_disclosure_report_cninfo`）：原始披露标题，无 `简称:` 前缀，全角括号；例：
  - `sz000039` 2026-12-16：`中国国际海运集装箱（集团）股份有限公司关于第十一届董事会二〇二六年度第二十一次会议决议的公告`（另 2 条同日公告）
  - `sz000029`：`第九届董事会第五次会议决议公告`（name `深深房Ａ`）
  - `sh600519`：`贵州茅台2026年中期权益分派实施公告`
- 归一规则（仅比较时生效）：
  1. `fullwidth_to_halfwidth`：全角 ASCII 等价字符（U+FF01–U+FF5E）→ 半角（含全角括号 `（）`→`()`、全角 Ａ→A），全角空格 U+3000→ 空格；
  2. `strip_name_colon_prefix`：若字符串以同行 `name` 字段（原始或半角归一后）+ `:`/`：` 开头，去掉该前缀（只去自身简称前缀，不匹配其他公司前缀则保持原样）。
- `normalize.announcement = { name: ["fullwidth_to_halfwidth"], title: ["fullwidth_to_halfwidth", "strip_name_colon_prefix"] }`：东财标题 `中集集团:中国国际海运集装箱（集团）股份有限公司…` 归一为 `中国国际海运集装箱(集团)股份有限公司…`，与巨潮标题归一后相等；东财 `深深房Ａ:第九届…` 归一为 `第九届…`，与巨潮 `第九届…` 相等；name `深深房A`/`深深房Ａ` 归一后均为 `深深房A`。归一只用于比较与对齐键构造（`rowForKey` 对键字段同样归一），**原始行/归档/其他能力输出不变**；discrepancy 保留原始 `values` 并附 `normalized_values`。

## 2. 变更

| 文件 | 变更 |
|---|---|
| `src/source_router.js` | 新增 `SUPPORTED_FIELD_NORMALIZERS = ["fullwidth_to_halfwidth","strip_name_colon_prefix"]`、`toHalfwidth`、`applyFieldNormalizers`；`loadSourcePolicy` 解析/校验 `normalize`（能力→字段→规则数组；未知规则或非对象 fail-closed；单字符串统一为数组；`empty` 含 `normalize:{}`）；`compareRows(…, fieldNormalizers)` 对参与比较的字段值先归一（非字符串/null 原样），discrepancy 以原始 `values` 记录并附 `normalized_values`；`crossCheck` 新增 `rowForKey` 对键字段（默认 `keyFor` 的 title 或 key_fields）同样归一后构造对齐键，返回新增 `normalized_fields`；导出 `applyFieldNormalizers`、`toHalfwidth`、`SUPPORTED_FIELD_NORMALIZERS`；未改 `compareValues` 容差、未改 Provider/catalog/归档 |
| `config/source_policy.json` | 新增 `crosscheck.announcement=["akshare","akshare_announcement_cninfo"]`、`fields.announcement=["code","name","date","title"]`、`params.announcement={"date":"2026-12-16","code":"sz000039","days":1,"limit":20}`、顶层 `normalize.announcement={name:["fullwidth_to_halfwidth"],title:["fullwidth_to_halfwidth","strip_name_colon_prefix"]}`；`order.announcement` 保留。`crosscheck` 现 19 键、`fields` 现 13 键、`params` 现 macro/earningsExpress/earningsForecast/lhb/aShareSpot/suspension/announcement 七项 |
| `test/announcement_crosscheck.test.js`（新增，5 项）＋ `package.json` | ① policy 断言（crosscheck、fields 4、params、normalize、key_fields undefined、order 保留、equivalents undefined）；② 归一函数单元测试（全角括号/全角Ａ/全角空格；去自身 `简称:` 前缀含全角 Ａ 前缀与半角 name 组合；巨潮无前缀标题不变；其他公司前缀不去；非字符串/ null 不变）；③ FakeProvider：akshare 3 行（sz000039 两条 + sz000029 一条，标题半角括号带 `简称:` 前缀；深深房 title 前缀全角 Ａ）+ 巨潮 3 行（原始标题全角括号；name `深深房Ａ`）→ crossCheck("announcement", policy.params.announcement) → ok=true、consistent=true、overlap_keys=3、matched_keys=3、compared_fields=12、agreed_fields=12、discrepancies_count=0、normalized_fields=["name","title"]（notice_type/url 不参与比较）；④ 巨潮 sz000039 一条 name 改「中集集团A」→ consistent=false、1 discrepancy、field=`name`、reason=`string_mismatch`，`values` 为原始值、`normalized_values` 为归一值；⑤ 未知 normalize 规则（`no_such_rule`）抛错（message 含 normalize.announcement.title）、坏 JSON 抛错；已加入 `npm test` 脚本 |
| `test/akshare_announcement_cninfo.test.js` | 既有 policy 用例（failover-only / no crosscheck）按新事实更新：crosscheck.announcement、fields 4、params、normalize（name 数组 + title 数组）、key_fields undefined、order 保留、equivalents undefined；未删其他断言 |
| 文档 | 新增本文件；`docs/data-sources.md` 状态表加行；`README.md` 第 56 轮段；`AGENTS.md`（source_router 行 normalize 说明、data_sources 行巨潮公告、source_policy 行 announcement crosscheck+fields+normalize+params 与 params 七项、§3 启用列表巨潮公告、docs 表新增本文件、基线 310）；`.dsh/skills/academic-data-focus/SKILL.md`（第 56 轮更新条目、基线 310）；`docs/source-coverage.md`、`docs/multi-source-status.md`（基线 310） |

未新增来源/能力（providers 28、配置来源 36 / 启用 28、akshare_announcement_cninfo 仍仅 announcement 能力）；未改 catalog 字段契约；本轮未追加归档数据。

## 3. 验证

- 真实取数对照（策略固定 `date=2026-12-16, code=sz000039, days=1, limit=20`）：`crosscheck announcement --json` 输出 sources akshare rows 3、akshare_announcement_cninfo rows 3（sz000039 当日 3 条公告，含 H 股公告；归一后 3 键全部对齐一致）；此前探测 `sz000029`（深深房A/深深房Ａ 名称全半角差异、标题全角 Ａ 前缀）与 `sh600519`（`贵州茅台:` 前缀）用于确定归一规则。
- CLI `crosscheck announcement --json`（无显式 params → 使用 policy.params.announcement）→ **exit 0**：`ok=true, consistent=true, overlap_keys=3, matched_keys=3, compared_fields=12, agreed_fields=12, discrepancies_count=0, fields_only_one_source=0`，`normalized_fields=["name","title"]`；sources：akshare ok rows **3**、akshare_announcement_cninfo ok rows **3**。
- `npm test` → **310/310 通过**（305 + 新增 5；更新既有 policy 断言 1 处后全部通过）；`api:docs:check`、`data:docs:check` → exit 0；`node --check src/source_router.js` → exit 0。
- 全量 `healthcheck --write --json`（约 199 秒）→ **exit 1**：`summary={total:21, multi_source:18, consistent:17, inconsistent:1, no_overlap:0, failed:0, partial_failures:1, failover_only:2, single_source:1, no_source:0}`；多源结果：quote(5/40/0)、kline(5/35/0)、finance(76/304/0)、tradeCalendar(31/186/0)、indexConstituent **inconsistent(300/900/4)**（唯一不一致项，已知名称格式差异）、dividend(6/42/0)、shareholderCount(1/5/0)、macro **consistent(56/224/0)**（本轮 7 源成功，`ecb:ECB_TIMEOUT` → partial_failures=1）、indexMembership(300/600/0)、companyProfile(1/4/0)、valuation(22/110/0)、earningsExpress(1/6/0)、earningsForecast(1/7/0)、lhb(60/240/0)、topShareholders(10/50/0)、aShareSpot(1/10/0)、suspension(1/2/0)、**announcement consistent(3/12/0)**（akshare ok rows 3、akshare_announcement_cninfo ok rows 3）；failover_only 2 项 = sector、news；快照 `reports/healthcheck-20261217T175727-018Z.json`（注：healthcheck 快照 result 仅保留标准字段，未含 `normalized_fields`；该字段见 CLI `crosscheck` 输出）。
- `check --json` → **exit 0**、ok=true：**8951 条 / 100 文件 / v2 8898 / legacy 53 / duplicate_snapshots 2666 / errors 0 / provider 契约 83/83**；open-licensed 8783 / synthetic 168（本轮未追加归档数据）。
- `sources --json` → total 36 / enabled 28 / pending_authorization 7 / excluded 1 / requested_external 35（不变）。
- 8766 重启后（PID 24048，`/api/health` ok）：`providers=28`；`source_registry.summary` 同上；**`resilience.summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`**；`resilience.policy.params` 含 7 项（macro、earningsExpress、earningsForecast、lhb、aShareSpot、suspension、announcement）；`resilience.announcement={mode:"crosscheck", order_available:["akshare","akshare_announcement_cninfo"], crosscheck_configured:true, crosscheck_available:["akshare","akshare_announcement_cninfo"]}`；`latest_healthcheck=healthcheck-20261217T175727-018Z.json`（total 21 / multi_source 18 / consistent 17 / inconsistent 1 / no_overlap 0 / failed 0 / partial_failures 1 / failover_only 2 / single_source 1；announcement consistent overlap_keys 3 / compared_fields 12 / discrepancies_count 0，sources akshare ok rows 3、akshare_announcement_cninfo ok rows 3；macro consistent overlap 56 / compared 224 / disc 0、failed=[ecb:ECB_TIMEOUT]）；`source_breakdown.announcement` → akshare 100（latest 100）/ akshare_announcement_cninfo 3（latest 3）；`recent_batches[0]` 仍为第 47 轮 companyProfile baostock 批次；`/api/overview` `archive={total_records:8951, files:100, schema_v2_records:8898, legacy_records:53, duplicate_snapshots:2666, baostock:347, akshare:4930}`、`archive_coverage` 83/83、`resilience_summary={total:21, crosscheck:18, failover_only:2, single_source:1, no_source:0, equivalents:1, equivalent_groups:8}`；`/api/quality` ok=true、errors 0、dup 2666。

## 4. 限制与说明

- 交叉校验只比较 `code`/`name`/`date`/`title` 4 字段；`notice_type`（主通道有值、巨潮 null）与 `url`（东财 vs 巨潮域名）不参与比较（不比较不代表一致）。
- 归一规则是**比较时投影**：不改写 Provider 原始行/归档/API 输出；只支持 `fullwidth_to_halfwidth` 与 `strip_name_colon_prefix` 两个通用规则（未知规则 fail-closed）；`strip_name_colon_prefix` 只去与同行 `name` 完全一致（含半角归一）的 `:`/`：` 前缀，其他前缀保持原样（若某源标题前缀与 name 不一致会出现 title discrepancy，而非静默通过）。
- 固定取样 `params.announcement={"date":"2026-12-16","code":"sz000039","days":1,"limit":20}`：主通道 `date` 为单日、`code` 过滤、忽略 `days`；巨潮 `days=1` 使窗口为 date-1..date（截至 date），`limit=20`；换日期/股票用 `--params '{"date":"2026-12-16","code":"sz000039","days":1,"limit":20}'` 显式指定；历史/非交易日可能无数据 → 无重叠键（`consistent=null`、healthcheck `no_overlap`）。
- 若同一日同一公司有多条公告，默认键 `code|date|title`（title 归一后）可区分各条；已实测 sz000039 当日 3 条（多标题）两源全部对齐一致。
- `order.announcement=["akshare","akshare_announcement_cninfo"]` 仍保留；`resilience` 将带 crosscheck 的能力归类为 `crosscheck` → failover_only 3→2、crosscheck 17→18，总能力数 21 不变；`single_source` 仍仅 `fundFlow`；`equivalents` 1 能力/8 组不变。healthcheck 快照未含 `normalized_fields`（仅 CLI crosscheck 返回该字段，供人工核验）。

仅为学术研究数据整理，不构成投资建议。
