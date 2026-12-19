# MCP

本项目提供 MCP（Model Context Protocol）server，支持两种传输：

- **stdio**：`node mcp/server.js`，newline-delimited JSON-RPC 2.0，stdout 只输出协议消息；
- **Streamable HTTP**：`POST /mcp`，由 `api/server.js` 提供，**无状态 JSON 响应模式**（不提供 GET SSE 流、不维护会话）。

所有工具**只读**，不写归档、不聚合、不删除、不访问外部网络。已配置 `synthetic`（`data_status=sample`）、AKShare（全部 79 个能力，`data_status=open-licensed`）、World Bank WDI（`macro`，CC BY 4.0）、BIS（`macro`，`WS_XRU/WS_CBPOL`）、ECB（`macro`，`EXR/FM`）、Eurostat（`macro`，`une_rt_m`）、OECD（`macro`，CLI）与 Bank of England（`macro`，Bank Rate）；归档可能包含多类来源，provider 取数工具仍使用 synthetic。AKShare 数据仅限学术研究、不得公开或再分发；World Bank 数据须署名；BIS 数据须注明 BIS 来源；ECB 数据须署名 `European Central Bank (ECB), EXR`；Eurostat 数据须注明 Eurostat 来源；仅为学术研究数据整理，不构成投资建议。

## 1. stdio server

### 启动 / 客户端配置

```powershell
node mcp/server.js --data-dir D:\academic-research\data
# 或
npm run mcp
```

调用日志默认写入 `<project>/logs/api_calls.jsonl`（`kind=api_call`，`transport=mcp_stdio`）；可用 `--call-log <file>` 指定路径，或用 `--no-call-log` 关闭。不记录 token/Cookie；HTTP 方式的调用日志由 `api/server.js` 的 `--call-log` 选项控制。

通用 MCP 客户端配置（字段名因客户端而异，有的使用 `servers` 或 `mcp.servers`）：

```json
{
  "mcpServers": {
    "academic-research-data": {
      "command": "node",
      "args": [
        "D:\\academic-research\\mcp\\server.js",
        "--data-dir",
        "D:\\academic-research\\data"
      ]
    }
  }
}
```

- 传输：stdio；每条消息一行 JSON（JSON-RPC 2.0），UTF-8。
- stdout 仅输出协议响应；不输出启动日志。客户端关闭 stdin 后进程退出。
- 只读：工具都没有副作用；不需要单独授权/审批。
- 支持协商的协议版本：`2024-11-05`、`2025-03-26`、`2025-06-18`。客户端请求的版本在列表中则回显，否则返回 `2025-03-26`。
- `notifications/initialized`、`notifications/cancelled` 等通知不返回响应。

### 工具

#### `list_capabilities`

返回数据目录（与 HTTP `GET /api/v1/catalog` 同结构）：79 个能力的字段/单位/主键/默认参数/归档计数、记录结构 v2、当前 provider 与授权信息、免责声明。无参数。

#### `query_archive`

查询本地归档（与 HTTP `GET /api/v1/archive` 同结构）。参数：

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `capability` | string（79 个能力之一） | 全部 | 能力筛选 |
| `source` | string | 不限 | 来源过滤 |
| `data_status` | string | 不限 | 数据状态过滤（当前 `sample`） |
| `authorization` | string | 不限 | `synthetic` / `open-licensed` |
| `q` | string | 不限 | 关键词（key / source / batch_id / 授权 / data_status / value JSON） |
| `latest` | boolean | `true` | 同一 `source+key` 只返回最新快照；`false` 返回全部快照 |
| `order` | string | `desc` | `asc` / `desc` |
| `limit` | integer | `100` | 1–500 |
| `offset` | integer | `0` | 偏移量 |

#### `fetch_provider_data`

直接调用当前合规 provider（当前仅 `synthetic`，不访问网络）。参数：

| 参数 | 类型 | 说明 |
|---|---|---|
| `capability` | string（必填） | 能力 id |
| `code` | string | quote/kline/finance/fundFlow 的股票代码 |
| `limit` | integer | quote/news 行数（provider 校验上限） |
| `period` | string | kline：`day` / `week` / `month` |
| `count` | integer | kline 条数（1–100） |
| `category` | string | hot：`stock` / `article` / `sector` |
| `date` | string | lhb 日期 |

#### `get_archive_status`

返回归档统计、质量摘要、日志摘要与声明（与 HTTP `GET /api/v1/status` 同结构）。无参数。

#### `list_sources`

返回配置的数据源清单与覆盖摘要（与 HTTP `GET /api/v1/sources` 同结构）：`summary`、`sources[]`（状态、授权、许可元数据、能力、阻塞项）与 `archive`（归档记录总数和按 source 计数）。无参数；不访问网络。

#### `get_data_dictionary`

返回机器可读数据字典（与 HTTP `GET /api/v1/data-dictionary` 同结构）：`dictionary` 含记录结构、79 个能力字段、Provider 清单与能力覆盖矩阵。无参数；不访问网络。

### tools/call 响应格式

成功：

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [{ "type": "text", "text": "{ ... JSON 字符串 ... }" }],
    "structuredContent": { "ok": true, "items": [], "meta": { "data_status": "sample" } },
    "isError": false
  }
}
```

工具执行错误（如能力参数非法、provider 参数错误）以 `isError: true` 返回，`structuredContent` 为 `{ "ok": false, "error": { "code": "...", "message": "..." } }`：

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "result": {
    "content": [{ "type": "text", "text": "period 只支持 day/week/month" }],
    "structuredContent": { "ok": false, "error": { "code": "INVALID_PARAM", "message": "period 只支持 day/week/month" } },
    "isError": true
  }
}
```

协议级错误使用 JSON-RPC `error`：未知工具 `-38872`、未知方法 `-38871`、无效请求 `-38870`、解析错误 `-32700`、内部错误 `-38873`。

### 示例：批量 stdio 消息

向 stdin 依次写入（每行一条 JSON）：

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"demo","version":"1.0"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"query_archive","arguments":{"capability":"quote","latest":true,"limit":5}}}
```

预期 stdout 有且只有 3 行响应（对应 id 1、2、3；通知无响应）。

`--help` 与 `--version` 在命令行单独使用（不进入 stdio 会话）。

## 2. Streamable HTTP（`POST /mcp`）

由数据 API 进程提供，与 REST 共用端口（默认 `http://127.0.0.1:8787/mcp`）和数据访问核心。

- 请求：`POST /mcp`，`Content-Type: application/json`，请求体为单条 JSON-RPC 2.0 消息（不支持批量数组）。
- 响应：
  - 普通请求：HTTP 200，`Content-Type: application/json`，响应体为 JSON-RPC 响应；
  - 通知：HTTP 202，无响应体；
  - JSON 解析失败：HTTP 400，JSON-RPC `-32700`；
  - `GET /mcp` / `DELETE /mcp`：HTTP 405（本服务不提供 SSE 流与会话删除）。
- **无状态**：不返回/校验 `Mcp-Session-Id`；每个 POST 独立处理；`initialize` 可重复调用。
- 请求体上限 1 MiB。
- 需先启动 `node api/server.js`；仅回环地址。
- 启用 Bearer token 时，`/mcp` 同样要求 `Authorization: Bearer <token>`（health、openapi.json 不需要）。
- 会校验 `Origin`：非回环来源返回 403（防 DNS rebinding）。
- 客户端应发送 `Accept: application/json, text/event-stream`；服务端固定以 `application/json` 响应。

HTTP 方式示例：

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
curl.exe -X POST "http://127.0.0.1:8787/mcp" -H "Content-Type: application/json" -d $body
```

HTTP MCP 客户端配置示意（字段名因客户端而异）：

```json
{
  "mcpServers": {
    "academic-research-data-http": {
      "url": "http://127.0.0.1:8787/mcp",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer <token，如已启用>"
      }
    }
  }
}
```

## 3. 范围与限制

- 工具全部只读；没有写入、聚合、修复、删除工具。
- `fetch_provider_data` 当前使用合成样例 provider，不访问外部网络；AKShare 数据经聚合写入归档后由归档查询工具读取。
- MCP HTTP 传输为无状态 JSON 响应模式，不实现服务端推送/SSE 流、会话恢复或采样等可选能力。
- 工具返回的数据语义、字段与 HTTP API 一致；字段定义见 [`capabilities.md`](capabilities.md)，数据架构见 [`../data-architecture.md`](../data-architecture.md)。
