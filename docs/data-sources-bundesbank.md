# Deutsche Bundesbank SDMX REST（macro，2026-12-24）

## 结论

新增无需 API Key 的公开宏观数据源 **Deutsche Bundesbank**（`bundesbank`），Provider `src/bundesbank_provider.js`（`BundesbankProvider`，能力 `macro`），已启用并通过实测与聚合。数据源总数 42 → **43**（启用 34 → **35**，外部启用源 34 → **35**，requested_external 41 → **42**）；catalog 能力数不变（仍 116，`macro` 已有）。

## 许可与合规

- 条款依据：Bundesbank 官网 *Conditions for the general use of the website*（section 4.1，2026-12-24 访问）：
  “You are free to save, forward or reproduce the information produced in physical or electronic form by the Deutsche Bundesbank for your personal or professional use. This information must not be altered or distorted in any way. Any of the uses listed above … must cite the following: ‘Source: Deutsche Bundesbank’.”
- 项目边界：仅本人非商业学术研究、本地缓存/归档、**不公开不再分发**；行内 `attribution: "Deutsche Bundesbank"`，meta 含 attribution 与许可链接，disclaimer 要求注明 “Source: Deutsche Bundesbank”；不篡改/歪曲源数据；不使用网站图片/照片/图表/视频；不暗示 Bundesbank 认可；不宣称交易所或 L2 官方授权。
- 许可记录：[`licenses/bundesbank/LICENSE.md`](../licenses/bundesbank/LICENSE.md)。无需 API Key、无需申请、无付费。

## 接口与数据

- 端点：`https://api.statistiken.bundesbank.de/rest/data/BBEX3/D.USD.EUR.BB.AC.000?format=json&startPeriod=YYYY-MM-DD&endPeriod=YYYY-MM-DD`（SDMX-JSON；`startPeriod`/`endPeriod` 须为 camelCase；小写 `startperiod` 在本机实测被忽略、返回全史）。
- 序列：`BBEX3` 数据流 `D.USD.EUR.BB.AC.000` = USD/EUR daily Frankfurt reference rate（USD per EUR，单位 `USD/欧元`）。
- 与 ECB EXR `D.USD.EUR.SP00.A` 对照（同为 ECB reference rate，数据一致）：2026-12-18 1.0704、12-21 1.0707、12-22 1.0690、12-23 1.0678。
- 行契约（macro 通用字段）：`indicator="bundesbank:EUR:USD"`, `period=YYYY-MM-DD`, `value`, `unit="USD/欧元"`, `indicator_name="US dollar/Euro exchange rate (Frankfurt daily reference rate)"`, `attribution="Deutsche Bundesbank"`。
- 解析：读取 `data.structure.dimensions.observation[TIME_PERIOD].values` 与 `data.dataSets[0].series[*].observations`；跳过 `null`/空串（周末与假日）；按 `period` 降序，`limit` 1–60（默认 12）；窗口 `start = end - max(30, limit*2+14) 天`（UTC 日期，`this._now()` 可注入）；逐序列串行请求一次、不重试、不绕过源端限流。
- 错误码：`BUNDESBANK_TIMEOUT` / `BUNDESBANK_NETWORK_ERROR` / `BUNDESBANK_HTTP_ERROR` / `BUNDESBANK_INVALID_RESPONSE` / `NO_DATA` / `CAPABILITY_NOT_SUPPORTED` / `INVALID_PARAM`。

## 变更清单

- 新增 `src/bundesbank_provider.js`（`BundesbankProvider`）；`licenses/bundesbank/LICENSE.md`。
- `config/data_sources.json`：新增 `bundesbank` 源（`enabled: true`, `authorization: "open-licensed"`, `authorization_ref: "licenses/bundesbank/LICENSE.md"`, `provider_module: "src/bundesbank_provider.js"`, `provider_class: "BundesbankProvider"`, `capabilities: ["macro"]`）；`updated_at` → 2026-12-24。
- `test/bundesbank_provider.test.js`：3 项（SDMX 映射/空值跳过/降序/limit/URL 与 UA/attribution；错误码矩阵；provider loader 门禁含 license ref）。
- `package.json`：test 脚本追加 `test/bundesbank_provider.test.js`。
- 计数同步：`test/sources.test.js`（total 42→43、enabled 34→35、requested_external 41→42；已启用源排除名单 +bundesbank）、`test/admin.test.js`（41→42, 34→35）、`test/http_api.test.js`（34→35）、`test/mcp.test.js`（34→35）。
- `docs/api/*`、`docs/data-dictionary.*`：`npm run api:docs`、`npm run data:docs` 重新生成（数据源表新增 bundesbank）。

## 实测证据（2026-12-24 12:50–12:55）

- 只读 CLI：`node tools/academic_data_ops.js fetch macro --sources bundesbank --params '{"limit":5}' --json` → `ok=true` / `source=bundesbank` / 5 行 / `meta.data_status=open-licensed`（809ms）：
  `2026-12-23 bundesbank:EUR:USD = 1.0678 USD/欧元 [Deutsche Bundesbank]`、
  `12-22 1.069`、`12-21 1.0707`、`12-18 1.0704`、`12-17 1.0711`。
- 归档（仅经 CLI）：`node tools/academic_data_ops.js aggregate macro --source bundesbank --params '{"limit":10}'` → `ok=true` / records=10 / conflicts=0 / file `macro/2026-12-24.jsonl` / batch `batch-20261224T045432137Z-f0632190`。
- `node tools/academic_data_ops.js check --json`：exit 0，ok=true；archive capabilities **93**, files **120**, parsed **9855**, schema_v2 **9802**, legacy **53**, duplicate_snapshots **2722**, errors 0；provider checks 116。
- `npm test`：**475/475 通过**（前 472 + 新增 3）；`npm run api:docs:check`、`npm run data:docs:check` 均 exit 0。

## 限制与下一步

1. 仅接入 1 条日频 USD/EUR 参考汇率序列（BBEX3）；Bundesbank 还有利率/货币供应等大量序列，后续可扩展（需逐条确认口径）。
2. 未加入 `source_policy.crosscheck.macro`（指标命名 `bundesbank:EUR:USD` 未建 equivalents 投影；与 ECB EXR 数值人工对照一致但未配置自动交叉校验）。如需要，可在 `config/source_policy.json` 的 `equivalents` 增加映射并做 crosscheck 实测。
3. `macro` 不在 `realtime_policy.capabilities`（沿用现有设计：宏观为低频、非实时端点）。
4. 本机 8787 数据 API 进程仍运行旧代码，新源/新能力需重启后才通过 HTTP/实时网关暴露。
5. 与 bigOrderHistory 相关的东财冷却：12:46:07 冷却到期后单次重试仍被限流（新冷却至 12:51:08，提示反复触发可能需 40 分钟以上），随后停止重试；`bigOrderHistory` 实网复验仍待更长时间窗口。

## 多源交叉校验（2026-12-24 第 7 轮加入）

- `config/source_policy.json`：`crosscheck.macro` 由 8 源扩展为 **9 源**（追加 `bundesbank`）；`equivalents.macro` 的 `fx_eur_usd_monthly_avg` 组（unit `USD/欧元`, rel_tol 0.0005）追加成员：
  `{source:"bundesbank", indicator:"bundesbank:EUR:USD", period_transform:"monthly_average", value_transform:"reciprocal", min_observations:15}`。
  即：Bundesbank 日频 USD/EUR → 月均值 → 取倒数（EUR/USD）与 ECB（月度 USD/EUR 取倒数）、BIS `XM:usd_exchange_rate_avg` 对齐比较。
- 实网命令（2026-12-24 13:23 本机）：`node tools/academic_data_ops.js crosscheck macro --sources ecb,bundesbank --json`
  → exit 0；`consistent=true`；`overlap_keys=2`（2026-10、2026-11 月均值）；`matched_keys=2`；`compared_fields=8`；`agreed_fields=8`；`discrepancies=0`；sources: ecb ok=true rows=276、bundesbank ok=true rows=60；`equivalents_applied` 含 `fx_eur_usd_monthly_avg`。
- 测试：`test/source_router.test.js`（crosscheck.macro 长度 8→9、含 bundesbank；fx 组成员断言）、`test/admin.test.js`（fx.members 期望追加 `["bundesbank","reciprocal"]`）；`npm test` **478/478 通过**。
- 说明：`equivalents` 仅用于交叉校验投影，不改写归档行；归档中仍保留 Bundesbank 原始日频 `bundesbank:EUR:USD` 行（macro 2026-12-24 批次 10 条）。
