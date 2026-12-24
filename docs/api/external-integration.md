# 外部系统接入指南（HTTP / MCP）

本文面向需要调用或查阅本项目的**其他系统与开发者**：研究平台、脚本、数据处理流水线、MCP 客户端等。所有接口只读；当前配置 `synthetic`（`data_status=sample`）、AKShare（全部 79 个能力，`data_status=open-licensed`）、World Bank WDI（`macro`，CC BY 4.0）、BIS（`macro`，`WS_XRU/WS_CBPOL`）、ECB（`macro`，`EXR/FM`）、Eurostat（`macro`，`une_rt_m`）、OECD（`macro`，CLI）与 Bank of England（`macro`，Bank Rate），归档可能包含多类来源；请以记录字段为准。AKShare 数据使用须遵守其许可条款（licenses/akshare/LICENSE.md）；World Bank 数据须署名；BIS 数据须注明 BIS 来源；ECB 数据须署名 `European Central Bank (ECB), EXR`；Eurostat 数据须注明 Eurostat 来源；仅为学术研究数据整理，不构成投资建议。

## 1. 接入前确认

| 项目 | 约定 |
|---|---|
| API 版本 | `api_version = "v1"`；HTTP 路径前缀 `/api/v1` |
| 默认地址 | `http://127.0.0.1:8787`（HTTP REST 与 MCP Streamable HTTP 共用） |
| MCP stdio | `node mcp/server.js --data-dir <project>/data` |
| 机器可读规范 | `GET /api/v1/openapi.json` 或 [`openapi.json`](openapi.json) |
| 鉴权 | 统一 API Key（在 8766 后台生成，8766 与 8787 共用 `logs/api_keys.json`）：`X-API-Key: <key>` 或 `Authorization: Bearer <key>`；8787 CLI 默认开启强制校验（仅 `--no-require-key` 可关闭，供本地开发），除 health/openapi 外的 REST 与 `/mcp` 均需有效 key（缺凭据 401 `UNAUTHORIZED`，无效/撤销 401 `INVALID_API_KEY`）；兼容旧静态 `ACADEMIC_DATA_API_TOKEN` / `--token` |
| 数据状态 | `data_status` 可能为 `sample`（合成样例）或 `open-licensed`（如 AKShare）；不得将任一类数据表述为经核验的真实行情、财报或新闻；开放许可数据受其条款约束（见各记录 authorization_ref） |
| 写入能力 | 无。API/MCP 不提供聚合、写入、删除、修复 |
| 服务边界 | 仅回环绑定；不供公网直接访问；无 CORS；带非回环 `Origin` 返回 403 |
| 调用日志 | 默认 `<project>/logs/api_calls.jsonl`；管理后台「日志」模块可筛选「调用（API/MCP）」；不记录 token/Cookie |

启动与 token 配置见 [`README.md`](README.md) 与 [`http-api.md`](http-api.md)。外部机器接入不要修改监听地址为公网；应使用本机端口转发/隧道，并设置 token。

## 2. HTTP 快速索引

| 方法与路径 | 用途 | 鉴权（配置 token 时） |
|---|---|---|
| `GET /api/v1/health` | 健康检查、能力数、文档链接 | 公开 |
| `GET /api/v1/openapi.json` | OpenAPI 3.1 规范 | 公开 |
| `GET /api/v1/catalog` | 79 个能力的字段/单位/主键/默认参数/归档计数/记录结构 | 需要 |
| `GET /api/v1/status` | 归档统计、质量摘要、日志摘要 | 需要 |
| `GET /api/v1/sources` | 配置的数据源、启用/待授权状态与覆盖能力 | 需要 |
| `GET /api/v1/data-dictionary` | 机器可读数据字典（能力/Provider/覆盖矩阵） | 需要 |
| `GET /api/v1/archive` | 查询归档（可按 `capability` 筛选） | 需要 |
| `GET /api/v1/archive/{capability}` | 按能力查询归档 | 需要 |
| `GET /api/v1/provider/{capability}` | 调用当前 provider 取样例数据 | 需要 |

成功响应带 `ok: true`；REST 错误响应为：

```json
{ "ok": false, "error": { "code": "INVALID_PARAM", "message": "参数 limit 必须是 1–500 的整数" } }
```

## 3. 典型调用流程

1. `GET /api/v1/health` 确认服务与版本；
2. `GET /api/v1/catalog` 读取能力、字段、单位、主键、默认参数（或离线阅读 [`capabilities.md`](capabilities.md)）；
3. 用 `GET /api/v1/archive/{capability}` 查询归档，按 `latest=true`（默认）取最新快照、`latest=false` 取全部追加快照；
4. 需要最新样例时用 `GET /api/v1/provider/{capability}`；
5. 需要核验时用 `GET /api/v1/status`，再看 `quality` 与 `archive` 字段。

### 归档查询语义（重要）

- 数据是 append-only：同一 `source+key` 可能有多条快照。
- HTTP/MCP 的归档查询默认 `latest=true`：按 `source+key` 只保留 `archived_at` 最新的一条；`latest=false` 返回全部。
- `total_all` 是能力范围内过滤前的条数；`total` 是筛选（及 `latest` 去重）后的条数；分页用 `limit`（1–500，默认 100）与 `offset`。
- 过滤参数：`source`、`data_status`、`authorization`（`synthetic` / `open-licensed`）、`q`（匹配 key/source/batch_id/授权/data_status/value JSON）。
- 排序：`order=desc`（默认，新→旧）或 `asc`。
- legacy 记录可能没有 `schema_version`、`batch_id`、`params`、`authorization_ref`；消费方应按可选字段处理，不要假设结构 v2 字段始终存在。
- 示例数据中的数值均为合成样例，不能当作真实市场/财务数据。

## 4. 客户端示例（只读）

### Node.js（Node 18+ 自带 fetch）

```js
const base = "http://127.0.0.1:8787";
const token = process.env.ACADEMIC_DATA_API_TOKEN || "";

async function call(path) {
  const headers = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { headers });
  const body = await res.json();
  if (!res.ok || body.ok === false) {
    throw new Error(`${res.status} ${body.error ? body.error.code + ": " + body.error.message : "请求失败"}`);
  }
  return body;
}

const page = await call("/api/v1/archive/quote?latest=true&limit=5");
console.log(page.meta.data_status, page.total, page.items.length);
```

### Python 3（标准库，无第三方依赖）

```python
import json
import os
import urllib.request

url = "http://127.0.0.1:8787/api/v1/archive/kline?latest=true&limit=5"
req = urllib.request.Request(url, headers={"Accept": "application/json"})
token = os.environ.get("ACADEMIC_DATA_API_TOKEN")
if token:
    req.add_header("Authorization", f"Bearer {token}")
with urllib.request.urlopen(req, timeout=10) as resp:
    data = json.load(resp)
print(data["meta"]["data_status"], data["total"], len(data["items"]))
```

### curl（Windows 可用 `curl.exe`）

```powershell
curl.exe "http://127.0.0.1:8787/api/v1/catalog"
curl.exe "http://127.0.0.1:8787/api/v1/archive/quote?latest=false&limit=10"
curl.exe -H "Authorization: Bearer <token>" "http://127.0.0.1:8787/api/v1/status"
```

## 5. MCP 接入

### stdio（推荐给本机客户端）

客户端配置（字段名以客户端为准）：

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

- stdio 由客户端拉起子进程，通过 OS 进程权限隔离；没有 HTTP token（这是本地进程）。
- 所有工具只读，客户端调用前无需写审批；工具结果含 `data_status` 与免责声明（`fetch_provider_data` 当前仍为 synthetic 样例）。
- 工具：`list_capabilities`、`query_archive`、`fetch_provider_data`、`get_archive_status`、`list_sources`、`get_data_dictionary`（参数与返回见 [`mcp.md`](mcp.md)）。

### Streamable HTTP（无状态 JSON 响应模式）

```text
URL:       http://127.0.0.1:8787/mcp
Method:    POST
Headers:   Content-Type: application/json
           Accept: application/json, text/event-stream
           Authorization: Bearer <token>   （仅服务端启用 token 时）
```

- 发送单条 JSON-RPC 2.0 消息；通知返回 202 无响应体；请求返回 HTTP 200 JSON 响应。
- 不提供 GET SSE 流、会话恢复、服务端推送；不返回 `Mcp-Session-Id`。
- 请求体上限 1 MiB；非回环 `Origin` 返回 403。

调用示例：

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"query_archive","arguments":{"capability":"quote","latest":true,"limit":5}}}'
curl.exe -X POST "http://127.0.0.1:8787/mcp" -H "Content-Type: application/json" -d $body
```

工具执行错误返回 `result.isError=true`（`structuredContent.ok=false`），不是 HTTP 错误；协议错误见 JSON-RPC `error`（未知工具 -38872、未知方法 -38871、解析错误 -32700 等）。

## 6. 错误码与处理

| 代码 | HTTP | 含义 | 客户端处理 |
|---|---|---|---|
| `INVALID_PARAM` | 400 | 查询/路径参数非法（含未知 capability 查询参数、非法布尔/整数、非法 percent 编码） | 修正参数，不要重试 |
| `PARAM_MISSING` | 400 | provider 缺少必填参数（如 code） | 补参数 |
| `CAPABILITY_NOT_FOUND` | 404 | 路径中的 capability 不存在 | 用 `/catalog` 中的 id |
| `UNAUTHORIZED` | 401 | 启用 token 但未带/错误 | 检查 Bearer token |
| `FORBIDDEN_ORIGIN` | 403 | Origin 非回环 | 改用本机/隧道访问，不要伪造 Origin |
| `METHOD_NOT_ALLOWED` | 405 | 非 GET（REST 只读）；`/mcp` 需 POST | 修正方法 |
| `INTERNAL_ERROR` | 500 | 内部错误/归档 manifest 损坏 | 查看服务端日志与 `/status`、CLI `check` |
| `NOT_FOUND` | 404 | 路径不存在 | 检查 OpenAPI 路径 |

`/api/v1/status` 在 manifest 损坏时仍返回 200，但 `quality.ok=false`、`archive.error` 会给出信号；此时 `archive` 查询会返回 500。

## 7. 版本、兼容与变更

- HTTP 响应含 `api_version: "v1"`；破坏性变更将提升版本前缀。
- 能力/字段/单位以后台 `src/catalog.js` 为唯一来源；文档 `capabilities.md` 与 `openapi.json` 由它生成。
- 记录结构的变更遵循 `docs/data-architecture.md` 的 schema 版本策略；消费方应忽略未知新增字段，并容忍 legacy 可选字段缺省。
- 变更公开接口后，维护者应运行 `npm run api:docs` 与 `npm run api:docs:check`，并跑 `npm test`。

## 8. 接入自检清单

- [ ] 能访问 `GET /api/v1/health` 且返回 `api_version=v1`
- [ ] 如启用 token，所有非公开调用带 `Authorization: Bearer <token>`，token 不写入代码仓库/日志
- [ ] 能读取 `catalog` 并正确解释字段与单位
- [ ] 明确使用 `latest=true` 还是 `latest=false`，并处理 `total`/`total_all`/分页
- [ ] 按可选字段处理 legacy 记录
- [ ] 对 `400/401/403/404/405/500` 与 MCP `isError` 有错误处理
- [ ] 输出/展示时保留每条记录的 `data_status`、开放许可来源的 `authorization_ref` 与“仅为学术研究数据整理，不构成投资建议”声明
- [ ] 只在回环或受控隧道内访问，不把服务直接暴露到公网
