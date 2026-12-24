# Banco Central do Brasil SGS（macro，2026-12-24）

## 结论

新增无需 API Key 的公开宏观数据源 **Banco Central do Brasil SGS**（`bcb`），Provider `src/bcb_provider.js`（`BcbProvider`，能力 `macro`），已启用并通过实测与聚合。数据源总数 43 → **44**（启用 35 → **36**，requested_external 42 → **43**）；catalog 能力数不变（仍 116）。

## 许可与合规

- BCB 开放数据门户（<https://opendata.bcb.gov.br>）数据集元数据 `license_id: "odc-odbl"`、`license_title: "Open Data Commons Open Database License (ODbL)"`（2026-12-24 经门户 CKAN API `package_search` 核对：如 “Exchange rate - Free - United States dollar (buy)”、 “Broad national consumer price index (IPCA) - Diffusion index” 均为 `odc-odbl`）。
- ODbL 1.0（<https://opendatacommons.org/licenses/odbl/1-0/>）要点：可复制/分发/使用/衍生；条件为**署名**（保留版权、许可、免责声明并注明来源）、**相同方式共享**（如对外公开使用衍生数据库须按 ODbL 提供）、不得附加技术限制。
- 项目边界：仅本人非商业学术研究、本地缓存/归档、**不公开不再分发**；行内 `attribution: "Banco Central do Brasil (BCB), SGS"`；不篡改数值、仅字段归一；不暗示 BCB 认可；不声称交易所或 L2 官方授权。
- 许可记录：[`licenses/bcb/LICENSE.md`](../licenses/bcb/LICENSE.md)。无需 API Key、无需申请、无付费。

## 接口与数据

- API：`https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json&dataInicial=DD/MM/YYYY&dataFinal=DD/MM/YYYY`（公开 JSON，无 Key）。
- 使用 3 条序列（SGS 代码）：

| SGS 代码 | indicator | 含义 | 单位/频率 | 实测最新（2026-12-24） |
|---|---|---|---|---|
| 432 | `bcb:selic_target_rate` | Selic target rate（Meta Selic definida pelo Copom） | % p.a. / 日频（含周末假日每日值） | 2026-12-24 = 13.75 |
| 433 | `bcb:ipca_mom` | IPCA monthly inflation（月度通胀） | % / 月频（日期为当月 1 日） | 2026-11-01 = 0.36 |
| 1 | `bcb:usd_brl_sell` | USD/BRL sell exchange rate（Dólar americano venda） | BRL/美元 / 日频 | 2026-12-23 = 5.6568 |

- 行契约：`indicator, period(YYYY-MM-DD), value, unit, indicator_name, attribution`。
- 解析：`data`（DD/MM/YYYY）→ ISO 日期（校验真实日期）；`valor` 字符串 → 数值；**过滤 `period > 当日(UTC)`**（实测 `/dados/ultimos/N` 变体对 432 会返回 2026-12 之后的 2027-01 未来日期值，因此 provider 统一使用日期窗口查询并丢弃未来日期）；每序列按 period 降序取 `limit` 条（1–60，默认 12；总行数 = 3×limit 上限）。
- 请求窗口：日频 `max(30, limit*2+14)` 天；月频 `max(200, limit*32+80)` 天；逐序列串行一次、不重试、不绕过源端限流。
- 错误码：`BCB_TIMEOUT` / `BCB_NETWORK_ERROR` / `BCB_HTTP_ERROR` / `BCB_INVALID_RESPONSE` / `NO_DATA` / `CAPABILITY_NOT_SUPPORTED` / `INVALID_PARAM`。

## 变更清单

- 新增 `src/bcb_provider.js`、`licenses/bcb/LICENSE.md`、`docs/data-sources-bcb.md`。
- `config/data_sources.json`：新增 `bcb` 源（`enabled: true`, `authorization: "open-licensed"`, `authorization_ref: "licenses/bcb/LICENSE.md"`, `provider_module: "src/bcb_provider.js"`, `provider_class: "BcbProvider"`, `capabilities: ["macro"]`）。
- 测试：新增 `test/bcb_provider.test.js` 3 项（SGS 映射/日期转换/未来日期过滤/每序列 limit/URL 与 UA/attribution；错误码矩阵；provider loader 门禁含 license ref）；`package.json` test 追加。
- 计数同步：`test/sources.test.js`（total 43→44、enabled 35→36、requested_external 42→43；已启用源排除名单 +bcb）、`test/admin.test.js`（42→43, 35→36）、`test/http_api.test.js`（35→36）、`test/mcp.test.js`（35→36）。
- `docs/api/*`、`docs/data-dictionary.*` 已重新生成。

## 实测证据（2026-12-24 13:00–13:07）

- 只读 CLI：`node tools/academic_data_ops.js fetch macro --sources bcb --params '{"limit":5}' --json` → `ok=true` / `source=bcb` / **15 行**（3 序列 × 5）/ `meta.data_status=open-licensed`（7.2s）：
  - `bcb:selic_target_rate`: 2026-12-24=13.75, 12-23=13.75, 12-22=13.75, 12-21=13.75, 12-20=13.75；
  - `bcb:ipca_mom`: 2026-11-01=0.36, 10-01=0.14, 09-01=0.82, 08-01=-0.32, 07-01=0.07；
  - `bcb:usd_brl_sell`: 2026-12-23=5.6568, 12-22=5.6635, 12-21=5.6759, 12-18=5.6807, 12-17=5.7256。
- 归档（仅经 CLI）：`node tools/academic_data_ops.js aggregate macro --source bcb --params '{"limit":5}'` → `ok=true` / records=15 / conflicts=0 / file `macro/2026-12-24.jsonl` / batch `batch-20261224T050441527Z-cf4e8048`。
- `node tools/academic_data_ops.js check --json`：exit 0，ok=true；archive capabilities 93, files **120**, parsed **9870**, schema_v2 **9817**, legacy 53, duplicate_snapshots 2722, errors 0；provider checks 116。
- `npm test`：**478/478 通过**（新增 bcb 3 项）；`npm run api:docs:check`、`npm run data:docs:check` 均 exit 0。
- 备注：首次 `npm test` 出现 1 项失败 `data API: batch endpoint preserves order, coalesces duplicates and isolates item errors`（`fetch failed`），紧接着原样重跑 `npm test` 全量 **478/478 通过**（判定为测试并发/端口瞬时抖动，非本轮代码；未修改测试断言）。

## 限制与下一步

1. 仅接入 3 条巴西货币政策/通胀/汇率序列；BCB SGS 还有数千条序列（GDP、信贷、储备等），后续可按需扩展并记录指标口径。
2. 432 为含周末假日的每日目标利率序列（值与 Copom 目标一致），不是日度市场利率；`indicator_name` 已标注 `Selic target rate`。
3. 未加入 `source_policy.crosscheck.macro` 的自动交叉校验（macro 等价投影未包含 bcb 指标）；`macro` 不在 realtime 策略中（沿用低频宏观设计）。
4. 本机 8787 数据 API 进程仍运行旧代码，新源需重启后才通过 HTTP 暴露。
5. 东财限流（bigOrderHistory 实网复验）：12:57:33 再试一次仍 `AKSHARE_RATE_LIMITED`（`Push2RateLimitError`，新冷却至约 13:02:35）；按源端提示“反复触发可能需 40 分钟以上”，将暂停东财探测至少 40 分钟（约 13:40 后再单次复验）。
