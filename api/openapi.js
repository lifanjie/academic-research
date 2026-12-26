"use strict";

const { batchSchema, profileFields } = require("../src/query_batch");

/**
 * OpenAPI 3.1 规范生成器（零依赖）。
 * 从 src/catalog.js 与数据访问契约生成，供 /api/v1/openapi.json 与 docs/api/openapi.json 使用。
 */

const { CATEGORIES } = require("../src/data_access");
const realtimeIds = Object.keys(require("../config/realtime_policy.json").capabilities);
const pkg = require("../package.json");
const {
  CAPABILITY_IDS, RECORD_SCHEMA_VERSION,
} = require("../src/catalog");

const JSON_CONTENT = { "application/json": {} };

function jsonContent(schemaRef) {
  return { "application/json": { schema: { $ref: schemaRef } } };
}

function errorContent() {
  return jsonContent("#/components/schemas/Error");
}

function buildOpenApiSpec() {
  const capabilityEnum = CAPABILITY_IDS.slice();
  const recordSchema = {
    type: "object",
    required: ["capability", "key", "source", "authorization", "data_status", "archived_at", "value"],
    properties: {
      schema_version: { type: "integer", description: "归档记录结构版本；当前新写入为 2，历史 legacy 记录可能缺省" },
      capability: { type: "string", enum: capabilityEnum },
      key: { type: "string", description: "能力内业务主键" },
      source: { type: "string", description: "来源 provider 名称" },
      authorization: { type: "string", enum: ["synthetic", "open-licensed"] },
      authorization_ref: {
        type: ["string", "null"],
        description: "open-licensed 的许可文件相对路径；synthetic 为 null；历史记录可能缺省",
      },
      data_status: { type: "string", examples: ["sample", "open-licensed"], description: "数据状态；当前归档为 sample" },
      archived_at: { type: "string", format: "date-time", description: "归档时间（UTC ISO 8601）" },
      batch_id: { type: "string", description: "同一次聚合的批次标识（v2 新写入）" },
      params: { type: "object", additionalProperties: true, description: "取数参数（v2 新写入）" },
      value: { description: "归一化数据行；字段与单位见能力目录" },
    },
    additionalProperties: true,
  };
  const errorSchema = {
    type: "object",
    required: ["ok", "error"],
    properties: {
      ok: { const: false },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string" },
          message: { type: "string" },
          details: { type: "object", additionalProperties: true },
        },
      },
    },
  };
  const responseMeta = {
    type: "object",
    required: ["record_schema_version", "data_status", "generated_at", "disclaimer"],
    properties: {
      record_schema_version: { type: "integer", const: RECORD_SCHEMA_VERSION },
      data_status: { type: "string", enum: ["sample", "open-licensed", "mixed", "none"] },
      generated_at: { type: "string", format: "date-time" },
      disclaimer: { type: "string" },
    },
  };
  const archiveResponse = {
    type: "object",
    required: ["ok", "api_version", "filters", "total", "total_all", "offset", "limit", "returned", "items", "facets", "meta"],
    properties: {
      ok: { const: true },
      api_version: { const: "v1" },
      capability: { type: ["string", "null"], enum: [...capabilityEnum, null] },
      filters: {
        type: "object",
        properties: {
          source: { type: ["string", "null"] },
          data_status: { type: ["string", "null"] },
          authorization: { type: ["string", "null"] },
          q: { type: ["string", "null"] },
          latest: { type: "boolean" },
          order: { type: "string", enum: ["asc", "desc"] },
        },
      },
      total: { type: "integer", description: "过滤（及 latest 去重）后的总条数" },
      total_all: { type: "integer", description: "能力范围内过滤前的条数" },
      offset: { type: "integer" },
      limit: { type: "integer" },
      returned: { type: "integer" },
      items: { type: "array", items: { $ref: "#/components/schemas/Record" } },
      facets: {
        type: "object",
        properties: {
          sources: { type: "object", additionalProperties: { type: "integer" } },
          data_statuses: { type: "object", additionalProperties: { type: "integer" } },
          authorizations: { type: "object", additionalProperties: { type: "integer" } },
        },
      },
      archive: { type: "object", additionalProperties: true, description: "manifest 统计（供核验）" },
      meta: { $ref: "#/components/schemas/ArchiveMeta" },
    },
  };

  return {
    openapi: "3.1.0",
    info: {
      title: "academic-research",
      version: pkg.version,
      summary: "academic-research 只读数据访问 API（HTTP REST + MCP）",
      description: [
        "academic-research 只读数据访问 API：数据目录、归档查询、provider 样例取数与状态检查。",
        "数据可能包含合成样例（data_status=sample）与开放许可来源（open-licensed），provider 样例取数端点仍返回合成样例；来源、归属与许可信息以每条记录的 source / authorization_ref / attribution 字段为准。",
        "仅为学术研究数据整理，不构成投资建议。",
        "写归档操作不在本 API 内，请使用受控的运维 CLI 或后台管理端。",
        "除 health 与 openapi.json 外，REST 和 POST /mcp 按客户端 socket IP 使用滑动窗口限流，默认每 IP 每分钟 600 次。成功响应包含 X-RateLimit-Limit、X-RateLimit-Remaining、X-RateLimit-Reset，超限返回 429 RATE_LIMITED 与 Retry-After。",
      ].join(" "),
    },
    servers: [{ url: "http://127.0.0.1:8787", description: "默认本地回环服务（仅监听回环地址）" }],
    security: [{ apiKey: [] }, { bearerAuth: [] }],
    tags: [
      { name: "meta", description: "健康检查、OpenAPI 与运行状态" },
      { name: "catalog", description: "数据目录（能力/字段/单位/主键）" },
      { name: "archive", description: "本地归档查询（只读）" },
      { name: "realtime", description: "实时查询（开放许可上游；短 TTL 缓存 + 在途合并 + 并发上限 + stale 降级；只读、不写归档）" },
      { name: "provider", description: "provider 样例取数（只读、无网络）" },
      { name: "quant", description: "量化研究 Agent 工具（只读）" },
    ],
    paths: {
      "/api/v1/health": {
        get: {
          operationId: "getHealth",
          tags: ["meta"],
          summary: "健康检查",
          description: "不需要 Bearer token。",
          security: [],
          responses: {
            200: {
              description: "服务可用",
              content: jsonContent("#/components/schemas/HealthResponse"),
            },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/openapi.json": {
        get: {
          operationId: "getOpenApi",
          tags: ["meta"],
          summary: "获取本 OpenAPI 规范",
          description: "不需要 Bearer token。",
          security: [],
          responses: {
            200: { description: "OpenAPI 3.1 JSON", content: { "application/json": {} } },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
          },
        },
      },
      "/api/v1/catalog": {
        get: {
          operationId: "getCatalog",
          tags: ["catalog"],
          summary: "获取数据目录与记录结构",
          parameters: [
            { name: "category", in: "query", schema: { type: "string", enum: CATEGORIES } },
            { name: "view", in: "query", schema: { type: "string", enum: ["full", "summary"], default: "full" } },
          ],
          responses: {
            400: { description: "目录分类或视图无效" },
            200: { description: "能力的字段、单位、主键、默认参数、归档计数与记录结构", content: jsonContent("#/components/schemas/CatalogResponse") },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/status": {
        get: {
          operationId: "getStatus",
          tags: ["meta"],
          summary: "获取归档状态与完整性摘要",
          responses: {
            200: { description: "归档统计、质量摘要、日志摘要与声明", content: jsonContent("#/components/schemas/StatusResponse") },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/metrics": {
        get: {
          operationId: "getMetrics",
          tags: ["meta"],
          summary: "获取进程、限流、实时网关与缓存目录观测指标",
          description: "只读；需要与数据接口相同的鉴权（API Key / Bearer token）。不计入每 IP 限流与每日额度。返回 realtime.statsSnapshot()、archive 视图/查询缓存计数、read_model（DuckDB 读模型）命中计数、HTTP 429/503/502 状态计数、限流器计数与 .cache/realtime、.cache/provider 目录扫描。默认返回本 worker 的指标；?aggregate=1 返回多 worker 聚合视图（附加 aggregate 与 workers：计数类指标求和、共享缓存目录扫描取最大值、进程内实时缓存之和、派生命中率；cluster CLI 且 workers>1 时默认聚合）；?local=1 强制仅本 worker。",
          parameters: [
            { name: "aggregate", in: "query", schema: { type: "string", enum: ["1", "true"] }, description: "返回多 worker 聚合视图（附加 aggregate/workers/collection）" },
            { name: "local", in: "query", schema: { type: "string", enum: ["1"] }, description: "只返回当前 worker 的指标（不聚合）" },
          ],
          responses: {
            200: { description: "指标 JSON（process/http/rate_limit/quota/realtime/archive/read_model/cache）", content: { "application/json": {} } },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/sources": {
        get: {
          operationId: "listSources",
          tags: ["meta"],
          summary: "获取配置的数据源与覆盖摘要",
          description: "只读；不访问网络、不加载 Provider 代码；返回启用/待授权/排除状态、授权、能力与阻塞项。",
          responses: {
            200: { description: "数据源配置摘要与条目", content: jsonContent("#/components/schemas/SourcesResponse") },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/data-dictionary": {
        get: {
          operationId: "getDataDictionary",
          tags: ["meta"],
          summary: "获取机器可读数据字典",
          description: "只读；返回 docs/data-dictionary.json（由 src/catalog.js 与 config/data_sources.json 生成）。",
          responses: {
            200: { description: "数据字典 JSON", content: jsonContent("#/components/schemas/DataDictionaryResponse") },
            401: { $ref: "#/components/responses/Unauthorized" },
            404: { $ref: "#/components/responses/NotFound" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/archive": {
        get: {
          operationId: "queryArchive",
          tags: ["archive"],
          summary: "查询本地归档记录",
          description: "按能力、来源、状态、授权、关键词筛选并分页；默认 latest=true，同一 source+key 只返回最新快照。响应带弱 ETag（W/\"…\"，由 manifest 指纹 + 路径 + 查询参数决定）与 Cache-Control: no-cache；请求带 If-None-Match 匹配时返回 304 空响应；响应 ≥1 KiB 且客户端 Accept-Encoding 含 gzip 时压缩。",
          parameters: [
            { $ref: "#/components/parameters/CapabilityQuery" },
            { $ref: "#/components/parameters/SourceQuery" },
            { $ref: "#/components/parameters/DataStatusQuery" },
            { $ref: "#/components/parameters/AuthorizationQuery" },
            { $ref: "#/components/parameters/QQuery" },
            { $ref: "#/components/parameters/LatestQuery" },
            { $ref: "#/components/parameters/OrderQuery" },
            { $ref: "#/components/parameters/LimitQuery" },
            { $ref: "#/components/parameters/OffsetQuery" },
          ],
          responses: {
            200: {
              description: "归档查询结果（带 ETag；支持 gzip；可条件请求返回 304）",
              headers: { ETag: { schema: { type: "string" }, description: "弱 ETag，归档 manifest 变化后失效" } },
              content: jsonContent("#/components/schemas/ArchiveResponse"),
            },
            304: { description: "If-None-Match 匹配，归档与查询参数未变化；空响应体" },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/archive/{capability}": {
        get: {
          operationId: "queryArchiveByCapability",
          tags: ["archive"],
          summary: "按能力查询本地归档记录",
          parameters: [
            { $ref: "#/components/parameters/CapabilityPath" },
            { $ref: "#/components/parameters/SourceQuery" },
            { $ref: "#/components/parameters/DataStatusQuery" },
            { $ref: "#/components/parameters/AuthorizationQuery" },
            { $ref: "#/components/parameters/QQuery" },
            { $ref: "#/components/parameters/LatestQuery" },
            { $ref: "#/components/parameters/OrderQuery" },
            { $ref: "#/components/parameters/LimitQuery" },
            { $ref: "#/components/parameters/OffsetQuery" },
          ],
          responses: {
            200: {
              description: "归档查询结果（带 ETag；支持 gzip；可条件请求返回 304）",
              headers: { ETag: { schema: { type: "string" }, description: "弱 ETag，归档 manifest 变化后失效" } },
              content: jsonContent("#/components/schemas/ArchiveResponse"),
            },
            304: { description: "If-None-Match 匹配，归档与查询参数未变化；空响应体" },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            404: { $ref: "#/components/responses/NotFound" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/archive/export": {
        get: {
          operationId: "exportArchive",
          tags: ["archive"],
          summary: "导出归档查询结果（下载历史数据到本地）",
          description: "与 /api/v1/archive 相同的过滤、latest 去重与排序语义，但以附件流返回全部匹配记录（分页上限不适用，默认最多 200000 行，响应头 X-Export-Rows / X-Export-Truncated 标明行数与是否截断；注意该计数为导出开始时的快照，若导出过程中归档追加可能略有差异）。流式传输（无 Content-Length，chunked；按页生成、不整段拼接）；客户端 Accept-Encoding 含 gzip 时以 gzip 压缩流返回。format=jsonl（默认，每行一条归档记录）或 csv（UTF-8，含表头，params/value 为 JSON 字符串）。只读；不写归档、不写文件。",
          parameters: [
            { $ref: "#/components/parameters/CapabilityQuery" },
            { $ref: "#/components/parameters/SourceQuery" },
            { $ref: "#/components/parameters/DataStatusQuery" },
            { $ref: "#/components/parameters/AuthorizationQuery" },
            { $ref: "#/components/parameters/QQuery" },
            { $ref: "#/components/parameters/LatestQuery" },
            { $ref: "#/components/parameters/OrderQuery" },
            { $ref: "#/components/parameters/FormatQuery" },
          ],
          responses: {
            200: {
              description: "导出文件（Content-Disposition: attachment）；JSONL（application/x-ndjson）或 CSV（text/csv）",
              content: {
                "application/x-ndjson": { schema: { type: "string" } },
                "text/csv": { schema: { type: "string" } },
              },
            },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
          },
        },
      },
      "/api/v1/batch": {
        post: {
          operationId: "queryBatch",
          summary: "只读批量查询归档与实时数据，按输入顺序逐项返回",
          requestBody: { required: true, content: { "application/json": { schema: batchSchema } } },
          responses: {
            200: { description: "批次已处理，逐项检查 ok", content: { "application/json": { schema: {
              type: "object", required: ["ok", "total", "failed", "results"],
              properties: { ok: { type: "boolean" }, total: { type: "integer" }, failed: { type: "integer" },
                results: { type: "array", items: { type: "object", required: ["ok"], properties: { ok: { type: "boolean" } } } } },
            } } } },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            413: { description: "请求体超过 1 MiB" },
            415: { description: "需要 application/json" },
          },
        },
      },
      "/api/v1/quant": {
        post: {
          operationId: "runQuantTool",
          tags: ["quant"],
          summary: "本地优先的量化 Agent 只读工具（字段化查询、覆盖检查、批量读取与研究）",
          description: "只读取本地 data-lake 的已发布 DuckDB 快照，不访问上游、不写归档。quant_status 返回快照/字段/单位/覆盖摘要；quant_query（及其兼容入口 quant_fetch）使用字段白名单、绑定参数、固定快照与游标分页；quant_batch_query 运行 1-20 个独立查询。HTTP/MCP 不接受任意 SQL；原始 SQL 仅限本机 CLI。成功响应固定含 ok/endpoint/tier/source/data/evidence/meta；空数组可能表示合法空区间，应结合覆盖摘要判断，参数/过载/超时返回错误码和 4xx/5xx。读取过程上游调用恒为 0。",
          requestBody: {
            required: true,
            content: { "application/json": { schema: {
              type: "object",
              required: ["tool"],
              properties: {
                tool: {
                  type: "string",
                  description: "量化工具名；都在本地只读执行",
                  enum: ["quant_catalog", "quant_status", "quant_query", "quant_fetch", "quant_batch_query", "quant_factor", "quant_screen", "quant_backtest", "quant_validate", "quant_research"],
                },
                args: {
                  type: "object", additionalProperties: true,
                  description: "工具参数。quant_query：dataset, fields[], codes[], where[{field,op,value}], date_from, date_to, order_by[], limit(1-1000), cursor（请求级分页租约，过期后从第一页重试）, snapshot_id, adjust(raw/hfq/qfq，仅 bars_daily_raw)。quant_batch_query：queries[1-20], concurrency(1-8), snapshot_id。quant_status：snapshot_id, details。",
                },
              },
              additionalProperties: false,
            } } },
          },
          responses: {
            200: { description: "量化工具结果；先判 ok，再按 meta.truncated/next_cursor 翻页，按 evidence.snapshot_id/query_hash 复算", content: { "application/json": { schema: {
              type: "object", required: ["ok", "endpoint", "tier", "source", "data", "evidence"],
              properties: {
                ok: { type: "boolean" }, endpoint: { type: "string" }, tier: { type: "string" }, elapsed_ms: { type: "number" }, source: { type: "string" },
                data: { description: "字段化行数组、状态对象或工具数据；空数组合法" },
                evidence: { type: "object", properties: { snapshot_id: { type: "string" }, as_of: { type: "string", nullable: true }, query_hash: { type: "string", nullable: true }, data_status: { type: "string" }, parameters: { type: "object" }, formula_versions: { type: "object" } } },
                meta: { type: "object", properties: { columns: { type: "array", items: { type: "object", properties: { name: { type: "string" }, type: { type: "string" }, unit: { type: "string", nullable: true } } } }, units: { type: "object" }, returned: { type: "integer" }, truncated: { type: "boolean" }, next_cursor: { type: "string", nullable: true }, adjust: { type: "string" } } },
                error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } },
              },
            } } } },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            410: { description: "cursor 所属快照已不可用，或请求的指定快照未构建" },
            429: { description: "API Key 限流/每日额度耗尽" },
            503: { description: "本地查询连接池繁忙或执行超时；带错误码，不回落上游" },
          },
        },
      },
      "/api/v1/realtime/{capability}": {
        get: {
          operationId: "fetchRealtimeData",
          tags: ["realtime"],
          summary: "实时查询（开放许可上游）",
          description: "仅对 config/realtime_policy.json 中列出的实时能力开放。只使用 open-licensed provider，按 config/source_policy.json 的 order 自动切换，不使用 synthetic 样例，不写归档。并发策略：按能力配置的短 TTL 内存缓存 + 同参数在途合并（singleflight）+ 上游并发信号量/有界排队（满或超时返回 503 REALTIME_BUSY）+ 失败时在 stale_ms 窗口内返回最近一次成功快照（meta.cache=\"stale\"、meta.stale=true、meta.upstream_error）。响应 meta 含 fetched_at/expires_at/ttl_ms/stale_ms/cached/cache/coalesced/fallback_used/attempts 等。",
          parameters: [
            { name: "capability", in: "path", required: true, schema: { type: "string", enum: realtimeIds } },
            { name: "fields", in: "query", explode: false, schema: profileFields },
            { $ref: "#/components/parameters/CodeQuery" },
            { $ref: "#/components/parameters/ProviderLimitQuery" },
            { $ref: "#/components/parameters/CategoryQuery" },
            { $ref: "#/components/parameters/DateQuery" },
          ],
          responses: {
            200: { description: "实时查询响应（ProviderResponse 结构 + mode=realtime + 缓存/时效元数据）", content: jsonContent("#/components/schemas/RealtimeResponse") },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            404: { $ref: "#/components/responses/NotFound" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
            502: { $ref: "#/components/responses/BadGateway" },
            503: { $ref: "#/components/responses/ServiceUnavailable" },
          },
        },
      },
      "/api/v1/provider/{capability}": {
        get: {
          operationId: "fetchProviderData",
          tags: ["provider"],
          summary: "调用 provider 取数（当前仅 synthetic）",
          description: "按能力传递参数，直接调用当前合规 provider；不访问外部网络，仅返回合成样例。",
          parameters: [
            { $ref: "#/components/parameters/CapabilityPath" },
            { $ref: "#/components/parameters/CodeQuery" },
            { $ref: "#/components/parameters/ProviderLimitQuery" },
            { $ref: "#/components/parameters/PeriodQuery" },
            { $ref: "#/components/parameters/CountQuery" },
            { $ref: "#/components/parameters/CategoryQuery" },
            { $ref: "#/components/parameters/DateQuery" },
          ],
          responses: {
            200: { description: "provider 统一响应信封", content: jsonContent("#/components/schemas/ProviderResponse") },
            400: { $ref: "#/components/responses/BadRequest" },
            401: { $ref: "#/components/responses/Unauthorized" },
            404: { $ref: "#/components/responses/NotFound" },
            405: { $ref: "#/components/responses/MethodNotAllowed" },
            500: { $ref: "#/components/responses/InternalError" },
            502: { $ref: "#/components/responses/BadGateway" },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        apiKey: { type: "apiKey", in: "header", name: "X-API-Key" },
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "后台生成的 API Key 或兼容的静态 token。仅发送一个鉴权请求头。",
        },
      },
      parameters: {
        CapabilityPath: {
          name: "capability", in: "path", required: true,
          description: "数据能力标识", schema: { type: "string", enum: capabilityEnum },
        },
        CapabilityQuery: {
          name: "capability", in: "query", required: false,
          description: "只查询某个能力；缺省返回全部能力", schema: { type: "string", enum: capabilityEnum },
        },
        SourceQuery: {
          name: "source", in: "query", required: false,
          description: "按来源过滤（如 synthetic）", schema: { type: "string" },
        },
        DataStatusQuery: {
          name: "data_status", in: "query", required: false,
          description: "按 data_status 过滤（当前为 sample）", schema: { type: "string" },
        },
        AuthorizationQuery: {
          name: "authorization", in: "query", required: false,
          description: "按授权类型过滤", schema: { type: "string", enum: ["synthetic", "open-licensed"] },
        },
        QQuery: {
          name: "q", in: "query", required: false,
          description: "关键词，匹配 key / source / batch_id / 授权 / data_status / value JSON",
          schema: { type: "string" },
        },
        LatestQuery: {
          name: "latest", in: "query", required: false,
          description: "true（默认）：同一 source+key 只返回最新快照；false：返回全部追加快照",
          schema: { type: "boolean", default: true },
        },
        OrderQuery: {
          name: "order", in: "query", required: false,
          description: "按 archived_at 排序，默认 desc（最新在前）",
          schema: { type: "string", enum: ["asc", "desc"], default: "desc" },
        },
        LimitQuery: {
          name: "limit", in: "query", required: false,
          description: "返回条数，默认 100，最大 500",
          schema: { type: "integer", minimum: 1, maximum: 500, default: 100 },
        },
        OffsetQuery: {
          name: "offset", in: "query", required: false,
          description: "偏移量，默认 0",
          schema: { type: "integer", minimum: 0, default: 0 },
        },
        CodeQuery: {
          name: "code", in: "query", required: false,
          description: "股票代码（带市场前缀或 6 位），quote/kline/finance/fundFlow 使用；默认 sh600519",
          schema: { type: "string" },
        },
        ProviderLimitQuery: {
          name: "limit", in: "query", required: false,
          description: "返回行数上限；provider 会按能力校验范围（quote ≤30，news ≤50 等）",
          schema: { type: "integer", minimum: 1, maximum: 100 },
        },
        PeriodQuery: {
          name: "period", in: "query", required: false,
          description: "kline 周期", schema: { type: "string", enum: ["day", "week", "month"], default: "day" },
        },
        CountQuery: {
          name: "count", in: "query", required: false,
          description: "kline 返回条数（1–100）", schema: { type: "integer", minimum: 1, maximum: 100 },
        },
        CategoryQuery: {
          name: "category", in: "query", required: false,
          description: "hot 榜单类型", schema: { type: "string", enum: ["stock", "article", "sector"], default: "stock" },
        },
        DateQuery: {
          name: "date", in: "query", required: false,
          description: "lhb 上榜日期（YYYY-MM-DD）", schema: { type: "string", format: "date" },
        },
        FormatQuery: {
          name: "format", in: "query", required: false,
          description: "导出格式：jsonl（默认，每行一条归档记录）或 csv（UTF-8 含表头）",
          schema: { type: "string", enum: ["jsonl", "csv"], default: "jsonl" },
        },
      },
      responses: {
        BadRequest: {
          description: "参数错误",
          content: jsonContent("#/components/schemas/Error"),
        },
        Unauthorized: {
          description: "缺少有效凭据或凭据已撤销",
          content: jsonContent("#/components/schemas/Error"),
        },
        NotFound: {
          description: "接口不存在，或路径中的 capability 不存在",
          content: jsonContent("#/components/schemas/Error"),
        },
        MethodNotAllowed: {
          description: "方法不允许，请参阅 Allow 响应头",
          content: jsonContent("#/components/schemas/Error"),
        },
        InternalError: {
          description: "服务内部错误或归档不可用",
          content: jsonContent("#/components/schemas/Error"),
        },
        BadGateway: {
          description: "provider 调用失败且并非客户端参数错误",
          content: jsonContent("#/components/schemas/Error"),
        },
        ServiceUnavailable: {
          description: "实时上游并发已满/排队超时（REALTIME_BUSY）或实时数据源不可用（REALTIME_SOURCE_UNAVAILABLE）",
          content: jsonContent("#/components/schemas/Error"),
        },
      },
      schemas: {
        Error: errorSchema,
        Record: recordSchema,
        ArchiveMeta: responseMeta,
        HealthResponse: {
          type: "object",
          required: ["ok", "service", "api_version", "version"],
          properties: {
            ok: { const: true },
            service: { type: "string" },
            api_version: { const: "v1" },
            version: { type: "string" },
            generated_at: { type: "string", format: "date-time" },
            capabilities: { type: "integer" },
            links: { type: "object", additionalProperties: { type: "string" } },
            disclaimer: { type: "string" },
          },
        },
        CatalogResponse: {
          type: "object",
          required: ["ok", "record_schema", "provider", "capabilities", "disclaimer"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            categories: { type: "array", items: { type: "string", enum: CATEGORIES } },
            record_schema: {
              type: "object",
              properties: {
                version: { type: "integer", const: RECORD_SCHEMA_VERSION },
                fields: { type: "array", items: { type: "object", additionalProperties: true } },
              },
            },
            provider: { type: "object", additionalProperties: true },
            capabilities: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "label", "category", "realtime"],
                properties: {
                  id: { type: "string", enum: capabilityEnum },
                  label: { type: "string" },
                  domain: { type: "string" },
                  category: { type: "string", enum: CATEGORIES },
                  realtime: {
                    type: "object", properties: {
                      sources: { type: "array", items: { type: "object", additionalProperties: true } },
                      backup_count: { type: "integer", minimum: 0 },
                    },
                  },
                  description: { type: "string" },
                  fields: { type: "array", items: { type: "object", additionalProperties: true } },
                  variants: { type: "array", items: { type: "object", additionalProperties: true } },
                  key: { type: "string" },
                  key_description: { type: "string" },
                  defaultParams: { type: "object", additionalProperties: true },
                  partition: { type: "string" },
                  archive: { type: "object", additionalProperties: true },
                  authorization: { type: "string" },
                  data_status: { type: "string" },
                },
                additionalProperties: true,
              },
            },
            disclaimer: { type: "string" },
          },
        },
        ArchiveResponse: archiveResponse,
        ProviderResponse: {
          type: "object",
          required: ["ok", "api_version", "capability", "params", "provider", "source", "data", "meta"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            capability: { type: "string", enum: capabilityEnum },
            params: { type: "object", additionalProperties: true },
            provider: { type: "object", additionalProperties: true },
            source: { type: "string" },
            data: { type: "object", additionalProperties: true },
            meta: { type: "object", additionalProperties: true },
          },
        },
        RealtimeResponse: {
          type: "object",
          required: ["ok", "api_version", "mode", "capability", "params", "source", "data", "meta"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            mode: { const: "realtime" },
            capability: { type: "string", enum: capabilityEnum },
            params: { type: "object", additionalProperties: true },
            source: { type: "string", description: "实际返回数据的开放许可 provider" },
            provider: { type: "object", additionalProperties: true },
            data: { type: "object", additionalProperties: true },
            meta: { type: "object", additionalProperties: true, description: "含 cached/cache(hit|miss|coalesced|stale)/coalesced/fetched_at/expires_at/ttl_ms/stale_ms/fallback_used/attempts，以及 stale=true 时的 upstream_error" },
          },
        },
        StatusResponse: {
          type: "object",
          required: ["ok", "api_version", "archive", "quality", "logs", "disclaimer"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            generated_at: { type: "string", format: "date-time" },
            project: { type: "object", additionalProperties: true },
            capabilities: { type: "object", additionalProperties: true },
            archive: { type: "object", additionalProperties: true },
            quality: { type: "object", additionalProperties: true },
            logs: { type: "object", additionalProperties: true },
            disclaimer: { type: "string" },
          },
        },
        SourcesResponse: {
          type: "object",
          required: ["ok", "api_version", "generated_at", "summary", "sources", "disclaimer"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            generated_at: { type: "string", format: "date-time" },
            config: { type: "object", additionalProperties: true },
            summary: { type: "object", additionalProperties: true },
            sources: { type: "array", items: { type: "object", additionalProperties: true } },
            disclaimer: { type: "string" },
          },
        },
        DataDictionaryResponse: {
          type: "object",
          required: ["ok", "api_version", "generated_at", "dictionary", "disclaimer"],
          properties: {
            ok: { const: true },
            api_version: { const: "v1" },
            generated_at: { type: "string", format: "date-time" },
            dictionary: { type: "object", additionalProperties: true },
            disclaimer: { type: "string" },
          },
        },
      },
    },
  };
}

module.exports = { buildOpenApiSpec, JSON_CONTENT };

