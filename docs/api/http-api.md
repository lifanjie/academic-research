# HTTP API

只读 HTTP REST 接口，默认监听 `http://127.0.0.1:8787`。OpenAPI 3.1 规范见 [`openapi.json`](openapi.json)（也由服务在 `GET /api/v1/openapi.json` 返回）。

## 启动与认证

```powershell
# 默认：127.0.0.1:8787，数据目录 <project>/data；CLI 默认要求统一 API Key（先在 8766 后台生成）
node api/server.js

# 仅本地开发：关闭强制校验（不推荐对其它服务开放）
node api/server.js --no-require-key

# 指定数据目录与端口
node api/server.js --host 127.0.0.1 --port 8787 --data-dir D:\academic-research\data

# 可选 Bearer token（推荐用环境变量，避免进入命令历史）
$env:ACADEMIC_DATA_API_TOKEN = "<强随机 token>"
node api/server.js

# 统一 API Key（与 8766 后台共用 logs/api_keys.json；默认已强制，可显式写 --require-key）
node api/server.js --workers 4 --require-key --keys-file D:\academic-research\logs\api_keys.json
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--host` | `127.0.0.1` | 仅允许回环地址（`127.0.0.1` / `localhost` / `::1`），其他地址直接拒绝启动 |
| `--port` | `8787` | 监听端口 |
| `--data-dir` | `<project>/data` | 归档数据目录 |
| `--token` | 读 `ACADEMIC_DATA_API_TOKEN` | 可选（兼容旧接入的静态 token）；设置后除 health / openapi.json 外的 REST 与 `/mcp` 需 `Authorization: Bearer <token>`，同时接受统一 API Key |
| `--require-key` | CLI 默认开启（`ACADEMIC_DATA_REQUIRE_KEY=0`/`false` 或 `--no-require-key` 可关闭；编程调用 `createDataApiServer()` 默认关闭） | 开启后所有非 health/openapi 接口与 `POST /mcp` 需要有效 API Key（`X-API-Key` 或 `Authorization: Bearer <key>`）或静态 token；缺凭据 401 `UNAUTHORIZED`、无效/撤销 401 `INVALID_API_KEY` |
| `--no-require-key` | 未设置 | 关闭强制校验（仅本地开发/兼容旧接入；生产接入不要使用） |
| `--realtime-cache-dir` | 读 `ACADEMIC_REALTIME_CACHE_DIR` 或 `<project>/.cache/realtime` | 跨 worker（多进程）共享的实时快照缓存目录：每个缓存键一个 JSON（按 SHA-256 命名），同 key 由目录锁选出唯一 leader 回源，其它 worker 等待并复用共享快照（`meta.shared=true`）；`.cache/` 已在 `.gitignore` |
| `--no-realtime-cache` | 未设置 | 关闭跨 worker 共享实时缓存（仅每 worker 内存缓存；本地开发/测试用） |
| `--keys-file` | 读 `ACADEMIC_API_KEYS_FILE` / `ACADEMIC_ADMIN_KEYS_FILE` 或 `<project>/logs/api_keys.json` | 统一 API Key 存储文件（与 8766 后台共用；只存 SHA-256 哈希与前缀；多进程锁 + stamp 刷新） |
| `--call-log` | 读 `ACADEMIC_API_CALL_LOG` 或 `<project>/logs/api_calls.jsonl` | 调用日志（JSONL，append-only；不记录 token/Cookie） |
| `--no-call-log` | 未设置 | 关闭调用日志 |
| `--rate-limit-per-minute` | 读 `ACADEMIC_API_RATE_LIMIT_PER_MINUTE`，默认 `600` | 按 socket IP 的滑动窗口请求上限。设置为 `0` 可关闭。`--workers N` 时每个 worker 使用约 `600/N` 的额度，以保持单 IP 的总额度接近 600 次/分 |
| `--workers` | 读 `ACADEMIC_API_WORKERS`，默认 `1` | 多进程 worker 数（1–64）；`>1` 时用 Node `cluster`  fork 多个 worker 共享同一监听端口（仅回环），用于把 CPU 密集的归档过滤/排序分摊到多核；每个 worker 各自持有按 manifest 指纹失效的归档缓存 |

除 `/api/v1/health` 与 `/api/v1/openapi.json` 外，REST 和 `POST /mcp` 按客户端 socket IP 限流。 API Key 还可绑定最多 50 个 IP 白名单，白名单外返回 `403 IP_NOT_ALLOWED`。机构部署默认每日额度为 100,000 次，可由 `ACADEMIC_API_DAILY_QUOTA` 调整，超额返回 `429 DAILY_QUOTA_EXCEEDED`。成功响应带 `X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset`，超限返回 `429 RATE_LIMITED`，并带 `Retry-After` 秒数与重试信息。限流器在单个 API 进程内维护，集群模式按 worker 数分摊额度，适合本项目仅监听回环地址的部署。

所有响应 `Cache-Control: no-store`；错误统一为：

```json
{ "ok": false, "error": { "code": "INVALID_PARAM", "message": "参数 limit 必须是 1–500 的整数" } }
```

**性能说明（2026-12-19 起）**：归档查询不再每次请求都重新读取并解析 JSONL——`src/data_access.js` 以 `manifest.json` 的 stat 指纹（mtimeNs:size:ino）缓存解析后的只读视图，manifest 被聚合原子替换后下一次查询自动失效重建；查询语义（过滤、`latest` 去重、排序、分页）不变。单能力查询与全量查询均可受益。需要更高吞吐时用 `--workers 4`（或按 CPU 核数调整）启动；`/api/v1/status` 与 `/mcp` 的 `get_archive_status` 仍会执行完整完整性检查，较慢，建议低频调用。

## 端点

### GET /api/v1/health

健康检查，公开（不校验 token）。返回服务名、版本、能力数量、文档链接与声明。

```json
{
  "ok": true,
  "service": "academic-research",
  "api_version": "v1",
  "version": "0.4.0",
  "capabilities": 79,
  "links": {
    "openapi": "/api/v1/openapi.json",
    "catalog": "/api/v1/catalog",
    "archive": "/api/v1/archive",
    "archive_by_capability": "/api/v1/archive/{capability}",
    "archive_export": "/api/v1/archive/export",
    "batch": "/api/v1/batch",
    "realtime": "/api/v1/realtime/{capability}",
    "provider": "/api/v1/provider/{capability}",
    "status": "/api/v1/status",
    "sources": "/api/v1/sources",
    "data_dictionary": "/api/v1/data-dictionary",
    "mcp_http": "/mcp"
  },
  "disclaimer": "academic-research 数据：仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization/authorization_ref 为准。"
}
```

### GET /api/v1/openapi.json

返回本服务的 OpenAPI 3.1 规范，公开。

### GET /api/v1/catalog

可按 `category` 筛选。使用 `GET /api/v1/catalog?view=summary&category=market` 查看行情简表、候选源、最近尝试和备份数。详见[分类与部署](multi-source-deployment.md)。默认 `view=full` 返回 `id / label / domain / description / fields / variants / key / defaultParams / archive 计数`、当前 provider 与授权信息、归档记录结构 v2 字段。

- 与 `node tools/academic_data_ops.js catalog --json` 同源（`src/catalog.js`）。
- 字段含义、单位、默认参数见 [`capabilities.md`](capabilities.md)。

### GET /api/v1/status

归档与质量摘要（只读）：项目版本、能力列表、归档统计（`files / parsed_records / schema_v2_records / legacy_records / duplicate_snapshots / sources / data_statuses / authorizations`）、完整性检查摘要（`ok / error_count / warning_count / provider_ok`）、日志摘要、免责声明。

### GET /api/v1/sources

配置的数据源清单与覆盖摘要（只读）：配置版本、`summary`（total/enabled/pending_authorization/blocked/excluded/requested_external）、各源的 `id / name / kind / category / status / authorization / authorization_ref / license_file_exists / provider_module / provider_class / priority / terms_url / capabilities / blockers / notes`，以及 `archive`（归档记录总数和按 source 的记录数；无归档时为错误信息）。不访问网络、不加载 Provider 代码；配置部分反映 `config/data_sources.json` 与许可文件检查结果。

### GET /api/v1/data-dictionary

返回机器可读数据字典（`docs/data-dictionary.json` 的包装结果）：`dictionary` 含记录结构、能力字段、Provider 清单与能力覆盖矩阵；只读，不访问网络。接受统一 API Key 或 Bearer 凭据。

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
    "disclaimer": "academic-research 数据：仅为学术研究数据整理，不构成投资建议；归档可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），不代表真实行情、财务或新闻；请以每条记录的 data_status/authorization/authorization_ref 为准。"
  }
}
```

- `total_all`：能力范围内过滤前的条数；`total`：应用筛选（及 `latest` 去重）后的条数。
- **历史 legacy 记录**可能没有 `schema_version / batch_id / params / authorization_ref`；API 不补造这些字段。
- 示例中的数值均为合成样例。
- **DuckDB 派生读模型（可选加速路径）**：`GET /api/v1/archive*`、`POST /api/v1/batch` 的归档项与 MCP `query_archive` 会优先使用 `<project>/.cache/readmodel` 的 DuckDB 读模型（`node tools/read_model.js build` 构建；`verify` 双跑对比）。模型只在 manifest 指纹（`mtimeNs:size:ino`）与当前归档一致时生效，命中时响应 `meta.read_model = { engine: "duckdb", model, fingerprint, built_at, rows }`；模型缺失/过期/出错时自动回退 JSONL 视图（无 `meta.read_model`），查询语义不变。`data/` 仍是唯一事实来源，`.cache/readmodel` 可随时删除重建；`ACADEMIC_READMODEL=off` 可禁用。DuckDB 依赖 `@duckdb/node-api`（`package.json` 已声明；缺失时自动回退）。
- **聚合后自动重建**：`aggregate`（CLI `tools/academic_data_ops.js aggregate …`、`--failover`、后台 `POST /api/aggregate`）成功写入归档后自动重建读模型（fail-soft：重建失败只在结果 `read_model.ok=false` 体现，不影响归档写入；下一次查询自动回退 JSONL）。默认仅对项目默认 `data/` 目录生效；非默认 `dataDir` 不写模型，除非显式设置 `ACADEMIC_READ_MODEL_DIR` 或传入 `modelDir`。CLI 可用 `--no-readmodel-rebuild` 关闭；`ACADEMIC_READMODEL=off` 关闭引擎。聚合结果 JSON 中新增 `read_model` 字段（重建成功时含 file/rows/fingerprint/reused 等）。
- **ETag / 304**：`GET /api/v1/archive` 与 `GET /api/v1/archive/{capability}` 返回弱 ETag `W/"<24hex>"`（由 `manifest.json` 的 `mtimeNs:size:ino` + 请求路径 + 排序后的查询参数计算）与 `Cache-Control: no-cache`。请求带 `If-None-Match`（支持列表、`*`、弱校验）且匹配时返回 **304** 空响应（无 Content-Encoding/Content-Length 体）；归档追加聚合后 manifest 指纹改变 → 旧 ETag 自动失效，下一次条件请求返回 200 与新 ETag。gzip 与 identity 表示共用同一弱 ETag。

### GET /api/v1/archive/export（历史数据下载到本地）

与 `/api/v1/archive` 相同的过滤参数（`capability`、`source`、`data_status`、`authorization`、`q`、`latest` 默认 `true`、`order` 默认 `desc`），另加：

| 参数 | 默认 | 说明 |
|---|---|---|
| `format` | `jsonl` | `jsonl`（`application/x-ndjson`，每行一条归档记录，原样保留 v2 字段）或 `csv`（`text/csv; charset=utf-8`，表头 `archived_at,capability,key,source,authorization,authorization_ref,data_status,schema_version,batch_id,params,value`，`params`/`value` 为 JSON 字符串） |

- 分页参数 `limit` / `offset` 不适用于导出：导出的是当前筛选条件下的**全部匹配记录**（上限 200000 行，超出时截断）。
- 响应头：`Content-Disposition: attachment; filename="academic-<capability|archive>-<UTC时间>.jsonl|csv"`、`X-Export-Rows: <行数>`、`X-Export-Truncated: true|false`。
- **流式化**：导出不再在内存中拼整份文本，而是先取第一页确定计数/截断标志与响应头，随后按 500 条一页由 async generator 逐块写出（`Transfer-Encoding: chunked`，**不设 `Content-Length`**；按块等待背压）。`X-Export-Rows` 表示导出开始时的快照预期行数（`min(total, maxRows)`）；若导出过程中归档被追加，后续页按同参数继续分页，实际行数可能与头略有差异。JSONL 每块均为完整行；CSV 带表头块。
- 需要有效 API Key（`--require-key` 或配置静态 token 时；`X-API-Key` 或 `Authorization: Bearer <key>`）；复用归档只读视图缓存；只返回文本，不写归档、不在服务端写文件。客户端示例：`curl.exe -H "X-API-Key: <key>" -OJ "http://127.0.0.1:8787/api/v1/archive/export?capability=quote&latest=true&format=jsonl"`。

### GET /api/v1/metrics（运维观测；需要鉴权）

- 只读；鉴权方式与其它数据接口相同（统一 API Key 或 Bearer token）。**不计入**每 IP 限流与每日额度（避免监控请求消耗额度），但无效凭据仍返回 401。
- 每个 worker 独立计数（`process.pid` / `process.worker_id` 区分；`workers_configured` 为配置的 worker 数）。
- **多 worker 聚合视图**：`?aggregate=1`（或 `aggregate=true`）返回聚合结果；cluster CLI 且 `workers>1` 时默认即为聚合视图；`?local=1` 强制只返回本 worker 的指标（不聚合）。聚合视图在本地字段基础上增加：
  - `aggregate`：`workers`（实际收集到的 worker 数）、`collected_at`、`http{requests_total,status_counts,rate_limited,quota_exceeded,auth_failed,gzip_responses}`、`rate_limit{allowed_total,limited_total,tracked_ips}`、`realtime{...计数求和、cache_entries_sum、cache_bytes_sum}`、`archive{...}`、`read_model{...}`、`process{rss_bytes_sum,heap_used_bytes_sum,max_rss_bytes,max_heap_used_bytes}`、`cache.realtime/provider`（同一共享目录扫描取各 worker **最大值**，不重复求和）、`hit_rates{realtime_cache_hit_rate,realtime_upstream_success_rate,archive_query_cache_hit_rate,read_model_hit_rate}`、`notes`；
  - `workers`：每个 worker 的摘要（pid/worker_id/rss/heap/HTTP 请求与 429·502·503/限流拒绝/实时请求·命中·未命中·合并/实时内存缓存条数与字节/队列/归档缓存/读模型/共享缓存目录扫描）；
  - `collection`：`{expected_workers, collected_workers, complete}`；IPC 收集最多等待约 1.5 s，无响应 worker 只会计入 expected 而不阻塞响应。
- 返回结构：
  - `process`：pid、worker_id、workers_configured、uptime_s、rss_bytes、heap_used_bytes、heap_total_bytes、external_bytes
  - `http`：`requests_total`、`status_counts`（如 `"200"`/`"429"`/`"503"`/`"502"`）、`rate_limited`、`quota_exceeded`、`auth_failed`、`gzip_responses`
  - `rate_limit`：configured_per_minute、effective_per_minute（多 worker 分摊后的每 worker 限额）、window_ms、tracked_ips、allowed_total、limited_total
  - `quota`：limit_per_day
  - `realtime`：`RealtimeGateway.statsSnapshot()`（requests/hits/misses/coalesced/stale_hits/swr_served/upstream_ok/upstream_fail/rejected_busy/shared_hits/shared_waits/shared_writes/shared_wait_timeouts/gc_runs/gc_removed_bytes/gc_removed_files/cache_evictions/cache_entries/cache_bytes/max_cache_bytes/inflight/active_upstream/queued/max_concurrency/queue_limit/cache{gc 与字节预算配置}/last_gc）
  - `archive`：view_builds、view_reuses、capability_loads、capability_load_ms、query_cache_hits、query_cache_misses、views_cached、view_cache_max
  - `read_model`：enabled、engine、hits、misses、stale（指纹不一致回退次数）、errors、last_error、last_query_ms
  - `cache.realtime` / `cache.provider`：只读扫描 `files / bytes / fresh / stale / expired / corrupt / lock_dirs / tmp_files`（不修改文件）
- 示例：`curl.exe -H "X-API-Key: <key>" "http://127.0.0.1:8787/api/v1/metrics"`。

### 响应压缩（gzip）

- 所有 JSON 响应（含 `/api/v1/archive*`、`/api/v1/batch`、`/api/v1/metrics`、`/mcp`、`/api/v1/openapi.json`）与导出响应（JSONL/CSV），当原始大小 ≥ 1 KiB 时带 `Vary: Accept-Encoding`；若请求头 `Accept-Encoding` 含 `gzip` 则返回 `Content-Encoding: gzip`（普通 JSON 的 `Content-Length` 为压缩后字节数；流式导出为 chunked 无 `Content-Length`，经 gzip 流压缩），否则返回 identity。小于 1 KiB 的响应（如 `/api/v1/health`）不压缩。流式导出在客户端声明 gzip 时始终压缩。
- 客户端（curl 需 `--compressed`、Node fetch/undici 自动解压、Python requests 自动解压、浏览器自动）需支持 gzip；压缩失败时自动退回 identity。

### GET /api/v1/realtime/{capability}（实时查询）

可用能力以 `config/realtime_policy.json` 与本实例来源的交集为准。可通过 `/api/v1/catalog?view=summary` 查看。

- **来源与合规**：只使用已启用且 `authorization=open-licensed` 的 provider（不使用 `synthetic` 样例），按 `config/source_policy.json` 的 `order` 自动切换；无 `order` 时使用已加载的非 synthetic 候选源。**不写归档**。
- **参数**：`config/realtime_policy.json` 的 `params` 为能力默认参数，可被查询参数覆盖；查询参数按能力传递（如 `aShareSpot?code=sh600519&limit=50`、`sector` 无参数、`minute?code=sh600519&period=5&limit=50`）。`limit`/`count` 须为整数；数组/对象非法（400）。
- **并发策略**（与历史查询分离）：按能力短 TTL 内存缓存（`ttl_ms`）→ 同 `(capability, 合并默认后的 params)` 在途合并（singleflight）→ 上游并发信号量（`upstream.max_concurrency`）+ 有界等待队列（`queue_limit`、`queue_timeout_ms`）→ 失败降级（详见 `concurrency-strategy.md`）。
- **进程内缓存字节预算**：`config/realtime_policy.json` 的 `cache.max_bytes`（默认 128 MiB；`0` 关闭字节限制，仅按 `max_entries` 条数 LRU）。每个缓存条目按序列化响应大小计量，插入后若 `cache_bytes > max_bytes`（或条数超过 `max_entries`）则按 LRU 淘汰最旧条目；单条响应本身超过预算时不会被保留。`statsSnapshot()` 暴露 `cache_bytes/max_cache_bytes/cache_evictions`，`/api/v1/metrics` 的 `realtime` 字段同样可见。
- **跨 worker 共享缓存（CLI 默认开启）**：`--workers > 1` 时各 worker 通过 `--realtime-cache-dir`（默认 `<project>/.cache/realtime`）共享快照；同一 key 用目录锁（`<hash>.json.lock`）选出唯一 leader 执行上游刷新（最多等待 `cache.shared_wait_ms`，默认 30s），其它 worker 等待并复用磁盘快照（`meta.shared=true`、`meta.shared_waited=true`）——冷启动 N 个 worker 不再触发 N 次相同上游请求；成功快照写入磁盘缓存，`stale` 降级也会读取共享快照。实测 `aShareSpot` 全市场 24 并发冷启动仅 1 次上游调用，热缓存 3.6MB 响应 32 并发约 47 rps。
- `aShareSpot` 默认 `params` 为 `{ "limit": 6000 }`（全市场约 5582 行，`ttl_ms=15000`）；需要单只时传 `?code=sh600519`。`limit` 允许上限已从 500 提升到 6000（用于 `D:\dsh` 批量行情的数据源替换）。
- **响应**（成功示例结构）：

```json
{
  "ok": true,
  "api_version": "v1",
  "mode": "realtime",
  "capability": "aShareSpot",
  "params": { "code": "sh600519", "limit": 50 },
  "source": "akshare",
  "provider": { "name": "akshare", "authorization": "open-licensed" },
  "data": { "count": 1, "rows": [] },
  "meta": {
    "cached": false, "cache": "miss", "coalesced": false,
    "data_status": "open-licensed", "authorization": "open-licensed",
    "disclaimer": "...", "fetched_at": "...", "stored_at": "...", "expires_at": "...",
    "ttl_ms": 3000, "stale_ms": 300000, "fallback_used": false, "attempts": [], "upstream_cached": false
  }
}
```

- `meta.cache`：`miss`（新取数）/ `hit`（TTL 内缓存）/ `coalesced`（合并到在途同参数请求）/ `stale`（上游失败，返回 stale_ms 窗口内最近一次成功快照，`meta.stale=true` 且 `meta.upstream_error` 给出失败原因与上游尝试）。
- 错误：未知能力 404 `CAPABILITY_NOT_FOUND`；未开放实时的能力 400 `REALTIME_NOT_SUPPORTED`；参数非法 400 `INVALID_PARAM`；上游候选源全部失败且无可用 stale 快照 502 `REALTIME_UPSTREAM_FAILED`；并发队列满或排队超时 503 `REALTIME_BUSY`（`Retry-After` 建议 1 秒）；数据源不可用 503 `REALTIME_SOURCE_UNAVAILABLE`。

### POST /api/v1/batch（批量查询）

一次请求最多包含 20 个查询项，支持 `archive` 和 `realtime` 两种模式。服务端最多并行处理 4 个不同查询，重复的 `(mode, capability, params, fields)` 只执行一次，`results` 始终按输入顺序返回。单项错误写入该项的 `{ "ok": false, "error": ... }`，不会取消其他项。

```json
{
  "queries": [
    { "mode": "archive", "capability": "quote", "params": { "limit": 5 } },
    { "mode": "realtime", "capability": "companyProfile", "params": { "code": "sh600519" }, "fields": ["code", "listed_date"] }
  ]
}
```

响应为 `{ "ok": true, "total": 2, "failed": 0, "results": [...] }`。请求体上限 1 MiB，批量接口只读并继承 API 鉴权。`companyProfile` 的 `code`、`founded_date`、`listed_date` 可从跨进程持久化缓存返回。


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
| 401 | 启用 `--require-key` 或静态 token 时：未提供凭据 | `UNAUTHORIZED` |
| 401 | 提供了无效或已撤销的 API Key / 错误 token | `INVALID_API_KEY` |
| 403 | 非回环 `Origin` | `FORBIDDEN_ORIGIN` |
| 404 | 未知路由，或路径中的未知 capability | `NOT_FOUND` / `CAPABILITY_NOT_FOUND` |
| 405 | 非 GET（`/mcp` 仅 POST） | `METHOD_NOT_ALLOWED` |
| 500 | 服务内部错误 / 归档不可用 / manifest 损坏 | `INTERNAL_ERROR` |
| 502 | provider 调用失败且非参数错误 | provider 错误码（如 `PROVIDER_ERROR`） |
| 503 | 实时查询上游并发已满/排队超时（`REALTIME_BUSY`），或实时数据源不可用（`REALTIME_SOURCE_UNAVAILABLE`） | 见左 |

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
