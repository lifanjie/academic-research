# 国际清算银行（BIS）统计接入说明

## 1. 许可与范围

- 官方条款：[Terms of permitted use of BIS statistics](https://data.bis.org/help/legal)
- API 文档：https://stats.bis.org/api-doc/v2/
- 本轮使用：BIS SDMX API v2 的 `WS_XRU`（Exchange rates against USD）、`WS_CBPOL`（Central bank policy rates）月度序列与 `WS_LONG_CPI` 年度 CPI 指数。
- 条款核对（2026-12-16）：BIS 统计使用是 unrestricted，但须注明 BIS 来源、翻译须声明非官方翻译、不得误导或暗示 BIS 认可、商业使用另有条件、不保证数据准确性；API 按 as-is 提供，BIS 可限制访问。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：统计数据须注明 BIS 来源；本项目汇率行署名为 `Bank for International Settlements (BIS), WS_XRU`，政策利率行署名为 `Bank for International Settlements (BIS), WS_CBPOL`，CPI 行署名为 `Bank for International Settlements (BIS), WS_LONG_CPI`。
- 许可记录：[licenses/bis/LICENSE.md](../licenses/bis/LICENSE.md)

## 2. 实现

- Provider：[src/bis_provider.js](../src/bis_provider.js)
- 名称：`bis`；授权：`open-licensed`；`authorizationRef=licenses/bis/LICENSE.md`；能力：`macro`。
- 请求格式：
  `https://stats.bis.org/api/v2/data/dataflow/BIS/WS_XRU/1.0/M.{refArea}.{currency}?startPeriod=YYYY-MM&endPeriod=YYYY-MM&format=csv`
- 当前 5 个月度汇率序列（默认取最近 24 个月，`limit` 1–60 默认 12，按口径分别截断）：
  | indicator | refArea/currency | 说明 | 单位 |
  |---|---|---|---|
  | `bis:CN:usd_exchange_rate` | CN / CNY | 人民币/美元，期末 | 本币/美元 |
  | `bis:JP:usd_exchange_rate` | JP / JPY | 日元/美元，期末 | 本币/美元 |
  | `bis:GB:usd_exchange_rate` | GB / GBP | 英镑/美元，期末 | 本币/美元 |
  | `bis:XM:usd_exchange_rate` | XM / EUR | 欧元/美元，期末 | 本币/美元 |
  | `bis:NO:usd_exchange_rate` | NO / NOK | 挪威克朗/美元，期末（平均口径为 `bis:NO:usd_exchange_rate_avg`） | 本币/美元 |
- **`COLLECTION` 双口径（2026-12-17 调整）**：BIS 原始 CSV 对同月可能同时返回 `E`（end of period）与 `A`（average of observations through period）。`E` 行保持原 indicator `bis:<area>:usd_exchange_rate`；`A` 行使用独立 indicator `bis:<area>:usd_exchange_rate_avg`（`indicator_name` 取源 TITLE，含 "Average of observations"）；两种口径各自按 `limit` 截断、互不挤占。`_avg` 口径用于 macro 跨源等价校验（见 [source-resilience.md](source-resilience.md) §11）：USD/NOK（Norges 日均值 ↔ BIS NO 月均）、USD/JPY（BOJ 日均值 ↔ BIS JP 月均）、EUR/USD（ECB 月均取倒数 ↔ BIS XM 月均）。
- 另接入 **WS_CBPOL**（Central bank policy rates）月度序列：`bis:CN:policy_rate`、`bis:US:policy_rate`、`bis:JP:policy_rate`、`bis:GB:policy_rate`、`bis:XM:policy_rate`、`bis:CA:policy_rate`（用于与 BoC 隔夜目标利率月末值对照）、`bis:CH:policy_rate`（用于与 SNB 政策利率对照；2026-12-17 第 29 轮新增），单位 `%`，使用 `M.{refArea}` 查询。其中 `bis:CN:policy_rate`（自 2019-08-20 起为 1 年期 LPR）与 akshare 宏观 `lpr_1y` 的月末值（`month_end`）构成 macro 第 8 组等价校验（第 30 轮；24 个重叠月 0 差异）。
- 另接入 **WS_LONG_CPI**（长期消费者价格指数）年度序列：`bis:CN:cpi_index`、`bis:US:cpi_index`、`bis:JP:cpi_index`、`bis:GB:cpi_index`、`bis:XM:cpi_index`，单位 `Index`，使用 `A.{refArea}.628` 查询。
- 输出字段：`indicator/period/value/unit`，附 `indicator_name`、`attribution`；meta 带 `data_status=open-licensed`、`disclaimer`、`attribution`、`license_url`。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `bis` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/bis_provider.test.js](../test/bis_provider.test.js)
  - CSV 解析（含带逗号的引号字段）、五序列映射、E/A 双口径（`_avg` 不覆盖期末值）、`limit`、月份范围、署名、HTTP 错误与不支持能力；请求数 5 汇率 + 7 政策利率 + 5 CPI = 17，`limit=1` 返回 22 行（2026-12-17 第 29 轮新增 CH 后）。`_fetchMacro` 为逐序列串行请求（不再 `Promise.all` 并发）：并发大量序列请求时实测频繁 `BIS_NETWORK_ERROR: fetch failed` / `ECB_TIMEOUT`，串行后恢复；仍只尝试一次，不重试不绕过。
- `npm test`：**92/92 通过**。
- 真实小流量验证（2026-12-16，`limit=1`，改造前）：成功返回 14 行（4 个汇率序列 + 5 个政策利率序列 + 5 个 CPI 序列）。2026-12-17 改造后真实 `crosscheck macro`（`limit=60`）中 BIS 返回 **528 行**（含 E/A 双口径与 NO、CA、CH 序列；第 29 轮新增 CH 政策利率 24 期后由 504 增至 528），字段、周期、单位与署名已核对，macro 等价校验一致（见 source-resilience.md §11）。
- 正式聚合（2026-12-16，`node tools/academic_data_ops.js aggregate macro`）：
  - 首次新增 123 条；ECB 接入后再次聚合 macro 新增 171 条；BIS 政策利率接入后再聚合 macro 新增 231 条（其中 BIS 108）；
- Eurostat 接入后再次聚合 macro 新增 291 条；World Bank 指标扩展后再次聚合 macro 新增 306 条；ECB 政策利率接入后再次聚合 macro 新增 342 条；Eurostat GDP 接入后 `--source eurostat` 新增 120 条；World Bank 指标再次扩展后 `--source worldbank` 新增 50 条；Eurostat HICP 接入后 `--source eurostat` 新增 180 条；BIS CPI 接入后 `--source bis` 新增 168 条；World Bank 指标再扩展后 `--source worldbank` 新增 65 条；World Bank 指标三扩展后 `--source worldbank` 新增 75 条；正式归档当前总数 **3056** 条（9 个文件；53 条 legacy + 3003 条 v2）；BIS 累计 696 条；
  - `check` 通过；BIS 记录带 `authorization=open-licensed`、`authorization_ref=licenses/bis/LICENSE.md`、`schema_version=2`。
- 正式聚合（2026-12-17，第 26 轮，`node tools/academic_data_ops.js aggregate macro --source bis --json`）：新增 **252** 条（21 个 indicator × 12 期：E 口径 5×12、`_avg` 5×12、政策利率 6×12、CPI 5×12），`conflicts=0`、`errors=[]`、文件 `data/macro/2026-12-17.jsonl`、批次 `batch-20261217T105528024Z-5b62e72f`；BIS 累计 **948** 条；样例 `bis:NO:usd_exchange_rate_avg|2026-11`=9.575607、`bis:CA:policy_rate|2026-11`=2.5；`check` → ok=true、**8514 条 / 90 文件 / schema v2 8461 / legacy 53 / duplicate_snapshots 2655 / errors 0**、provider 契约 83/83。

## 4. 限制

- 目前实现 `WS_XRU` 汇率、`WS_CBPOL` 政策利率与 `WS_LONG_CPI` CPI 指数；BIS 其他数据流（信贷等）尚未实现。
- BIS API 按 as-is 提供；如遇限流/暂停需遵守 BIS 条款，不绕过访问控制。
- BIS 数据不得被解释为 BIS 对本项目或任何结论的认可；不构成投资建议。
