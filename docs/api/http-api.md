# HTTP API

只读 HTTP REST 接口，默认监听 `http://127.0.0.1:8787`。OpenAPI 3.1 规范见 [`openapi.json`](openapi.json)（也由服务在 `GET /api/v1/openapi.json` 返回）。

## 启动与认证

```powershell
# 默认：127.0.0.1:8787，数据目录 <project>/data，不校验 token
node api/server.js

# 指定数据目录与端口
node api/server.js --host 127.0.0.1 --port 8787 --data-dir D:\academic-research\data

# 可选 Bearer token（推荐用环境变量，避免进入命令历史）
$env:ACADEMIC_DATA_API_TOKEN = "<强随机 token>"
node api/server.js
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--host` | `127.0.0.1` | 仅允许回环地址（`127.0.0.1` / `localhost` / `::1`），其他地址直接拒绝启动 |
| `--port` | `8787` | 监听端口 |
| `--data-dir` | `<project>/data` | 归档数据目录 |
| `--token` | 读 `ACADEMIC_DATA_API_TOKEN` | 可选；设置后除 health / openapi.json 外都要求 `Authorization: Bearer <token>` |
| `--call-log` | 读 `ACADEMIC_API_CALL_LOG` 或 `<project>/logs/api_calls.jsonl` | 调用日志（JSONL，append-only；不记录 token/Cookie） |
| `--no-call-log` | 未设置 | 关闭调用日志 |

所有响应 `Cache-Control: no-store`；错误统一为：

```json
{ "ok": false, "error": { "code": "INVALID_PARAM", "message": "参数 limit 必须是 1–500 的整数" } }
```

## 端点

### GET /api/v1/health

健康检查，公开（不校验 token）。返回服务名、版本、能力数量、文档链接与声明。

```json
{
  "ok": true,
  "service": "academic-research-data-api",
  "api_version": "v1",
  "version": "0.4.0",
  "capabilities": 79,
  "links": {
    "openapi": "/api/v1/openapi.json",
    "catalog": "/api/v1/catalog",
    "archive": "/api/v1/archive",
    "archive_by_capability": "/api/v1/archive/{capability}",
    "provider": "/api/v1/provider/{capability}",
    "status": "/api/v1/status",
    "sources": "/api/v1/sources",
    "data_dictionary": "/api/v1/data-dictionary",
    "mcp_http": "/mcp"
  },
  "disclaimer": "仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization 为准。"
}
```

### GET /api/v1/openapi.json

返回本服务的 OpenAPI 3.1 规范，公开。

### GET /api/v1/catalog

数据目录：83 个能力的 `id / label / domain / description / fields / variants / key / defaultParams / archive 计数`、当前 provider 与授权信息、归档记录结构 v2 字段。

- 与 `node tools/academic_data_ops.js catalog --json` 同源（`src/catalog.js`）。
- 字段含义、单位、默认参数见 [`capabilities.md`](capabilities.md)。

### GET /api/v1/status

归档与质量摘要（只读）：项目版本、能力列表、归档统计（`files / parsed_records / schema_v2_records / legacy_records / duplicate_snapshots / sources / data_statuses / authorizations`）、完整性检查摘要（`ok / error_count / warning_count / provider_ok`）、日志摘要、免责声明。

### GET /api/v1/sources

配置的数据源清单与覆盖摘要（只读）：配置版本、`summary`（total/enabled/pending_authorization/blocked/excluded/requested_external）、各源的 `id / name / kind / category / status / authorization / authorization_ref / license_file_exists / provider_module / provider_class / priority / terms_url / capabilities / blockers / notes`，以及 `archive`（归档记录总数和按 source 的记录数；无归档时为错误信息）。不访问网络、不加载 Provider 代码；配置部分反映 `config/data_sources.json` 与许可文件检查结果。

### GET /api/v1/data-dictionary

返回机器可读数据字典（`docs/data-dictionary.json` 的包装结果）：`dictionary` 含记录结构、83 个能力字段、Provider 清单与能力覆盖矩阵；只读，不访问网络。需要 Bearer token。

### GET /api/v1/archive 与 GET /api/v1/archive/{capability}

查询本地归档。`/archive` 可用 `capability` 查询参数筛选；路径形式 `/archive/{capability}` 固定能力。

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `capability` | string | 全部 | 能力 id（`quote`/`kline`/`hot`/`finance`/`sector`/`fundFlow`/`lhb`/`news`/`macro`/`tradeCalendar`/`technical`/`shareholderCount`/`topShareholders`/`dividend`/`suspension`/`indexConstituent`/`buyback`/`blockTrade`/`limitUp`/`brokenBoard`/`restrictedRelease`/`ipoReview`/`lhbAgency`/`lhbActiveSeats`/`lhbSeats`/`lhbSeatRank`/`researchReport`/`chinaBondYield`/`chinaUsYield`/`lhbStockStats`/`lhbTraderStats`/`announcement`/`limitDown`/`strongPool`/`previousLimitUp`/`companyProfile`/`businessComposition`/`etfSpot`/`convertibleBond`/`convertibleBondTerms`/`shareCapital`/`valuation`/`controllerHoldings`/`aShareSpot`/`conceptSummary`/`boardIndex`/`earningsForecast`/`disclosureSchedule`/`earningsExpress`/`earningsReport`/`equityPledge`/`equityPledgeDetail`/`managementHoldings`/`managementHoldingsBse`/`managementHoldingsThs`/`institutionalResearch`/`institutionalResearchDetail`/`marginTrading`/`marginSummary`/`northboundFlow`/`southboundFlow`/`northboundHoldings`/`northboundHoldingsDetail`/`etfShares`/`indexWeights`/`newIpo`/`southboundStockStats`/`marketActivity`/`highLowStats`/`marketValuation`/`marketPb`/`indexPe`/`indexPb`/`marketDividendYield`/`institutionRatings`/`profitForecast`/`profitForecastNet`/`esgRating`/`fundHoldings`/`fundHoldingsDetail`/`buffettIndex`/`equityBondSpread`）；路径形式必填 |
| `source` | string | 不限 | 来源过滤，如 `synthetic` |
| `data_status` | string | 不限 | 数据状态过滤，当前为 `sample` |
| `authorization` | string | 不限 | `synthetic` / `open-licensed` |
| `q` | string | 不限 | 关键词，匹配 `key`、`source`、`batch_id`、授权、`data_status`、`value` JSON |
| `latest` | boolean | `true` | `true`：同一 `source+key` 只返回最新快照；`false`：返回全部追加快照 |
| `order` | string | `desc` | 按 `archived_at` 排序：`asc` / `desc` |
| `limit` | integer | `100` | 1–500 |
| `offset` | integer | `0` | 偏移量 |

响应（示例结构）：

```json
{
  "ok": true,
  "api_version": "v1",
  "capability": "quote",
  "filters": {
    "source": null, "data_status": null, "authorization": null,
    "q": null, "latest": true, "order": "desc"
  },
  "total": 5,
  "total_all": 10,
  "offset": 0,
  "limit": 100,
  "returned": 5,
  "items": [
    {
      "schema_version": 2,
      "capability": "quote",
      "key": "sh600519|2026-12-15",
      "source": "synthetic",
      "authorization": "synthetic",
      "authorization_ref": null,
      "data_status": "sample",
      "archived_at": "2026-12-15T15:48:21.406Z",
      "batch_id": "batch-20261215154821406-96b34f84",
      "params": { "code": "sh600519", "limit": 5 },
      "value": { "date": "2026-12-15", "open": 149.44, "close": 150.04 }
    }
  ],
  "facets": {
    "sources": { "synthetic": 5 },
    "data_statuses": { "sample": 5 },
    "authorizations": { "synthetic": 5 }
  },
  "archive": { "dir": "...", "updated_at": "...", "capabilities": { } },
  "meta": {
    "record_schema_version": 2,
    "data_status": "sample",
    "generated_at": "2026-12-16T00:00:00.000Z",
    "disclaimer": "仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization 为准。"
  }
}
```

- `total_all`：能力范围内过滤前的条数；`total`：应用筛选（及 `latest` 去重）后的条数。
- **历史 legacy 记录**可能没有 `schema_version / batch_id / params / authorization_ref`；API 不补造这些字段。
- 示例中的数值均为合成样例。

### GET /api/v1/provider/{capability}

直接调用当前合规 provider（当前仅 `synthetic`），不读归档、不访问网络。查询参数按能力传递：

| 参数 | 适用能力 | 说明 |
|---|---|---|
| `code` | quote / kline / finance / fundFlow | 带市场前缀或 6 位代码，默认 `sh600519` |
| `limit` | quote / news | 返回行数，provider 按能力校验上限（quote ≤30，news ≤50） |
| `period` | kline | `day` / `week` / `month`，默认 `day` |
| `count` | kline | 1–100 |
| `category` | hot | `stock` / `article` / `sector`，默认 `stock` |
| `date` | lhb | `YYYY-MM-DD` |

响应：

```json
{
  "ok": true,
  "api_version": "v1",
  "capability": "quote",
  "params": { "code": "sh600519", "limit": 2 },
  "provider": { "name": "synthetic", "authorization": "synthetic", "authorization_ref": null },
  "source": "synthetic",
  "data": { "code": "sh600519", "count": 2, "fields": ["date", "open", "high", "low", "close", "volume", "amount", "turnover"], "rows": [] },
  "meta": { "cached": false, "data_status": "sample", "authorization": "synthetic", "disclaimer": "合成样例数据，仅用于接口/缓存开发测试，非真实行情，不构成投资建议" }
}
```

## 状态码

| HTTP | 场景 | 错误码 |
|---|---|---|
| 200 | 成功 | — |
| 400 | 参数非法（如 `limit` 越界、`latest=maybe`、`authorization` 非法、查询参数中的未知 capability、provider 参数非法） | `INVALID_PARAM`（或 provider 的 `PARAM_MISSING`） |
| 401 | 启用 token 但未提供/错误 | `UNAUTHORIZED` |
| 403 | 非回环 `Origin` | `FORBIDDEN_ORIGIN` |
| 404 | 未知路由，或路径中的未知 capability | `NOT_FOUND` / `CAPABILITY_NOT_FOUND` |
| 405 | 非 GET（`/mcp` 仅 POST） | `METHOD_NOT_ALLOWED` |
| 500 | 服务内部错误 / 归档不可用 / manifest 损坏 | `INTERNAL_ERROR` |
| 502 | provider 调用失败且非参数错误 | provider 错误码（如 `PROVIDER_ERROR`） |

## 示例

```powershell
# 能力目录（JSON）
curl.exe "http://127.0.0.1:8787/api/v1/catalog"

# 最新 5 条 quote 归档（去重快照）
curl.exe "http://127.0.0.1:8787/api/v1/archive/quote?latest=true&limit=5"

# 查看所有 quote 快照（含重复），按时间正序
curl.exe "http://127.0.0.1:8787/api/v1/archive/quote?latest=false&order=asc&limit=10"

# 按来源/状态/授权过滤 + 关键词
curl.exe "http://127.0.0.1:8787/api/v1/archive/quote?source=synthetic&data_status=sample&authorization=synthetic&q=sh600519"

# 实时调用 synthetic provider
curl.exe "http://127.0.0.1:8787/api/v1/provider/kline?code=sh600519&period=day&count=5"

# 归档与质量摘要
curl.exe "http://127.0.0.1:8787/api/v1/status"

# 启用 token 后：
curl.exe -H "Authorization: Bearer <token>" "http://127.0.0.1:8787/api/v1/catalog"
```

PowerShell 原生示例：

```powershell
$r = Invoke-RestMethod "http://127.0.0.1:8787/api/v1/archive/quote?limit=5"
$r.meta
$r.items | Select-Object key, source, data_status, archived_at
```

## 限制与说明

- 只读；没有写入/聚合/删除端点。
- 调用日志默认写入 `<project>/logs/api_calls.jsonl`：记录 `time/kind=api_call/transport/action/method/path/status/ok/duration_ms/remote`，MCP HTTP 额外记录 `rpc_method/tool/error_code`；**不记录** Authorization、Cookie、token 或请求头。写日志失败只打印 stderr，不影响数据响应。
- 不提供 CORS；浏览器跨域请求会被浏览器拦截（服务端也不返回 CORS 头）。
- 不提供分页游标；用 `offset/limit`。
- 返回的归档数据来自本地 `data/`；manifest 损坏时归档查询返回 500，而 `/api/v1/status` 仍返回 200 并在 `quality.ok=false` / `archive.error` 中体现问题；完整性细节请看运维 CLI `check` 或后台「数据质量」。
- `archive` 响应中的 `archive` 字段含 manifest 统计，可用于核对。
