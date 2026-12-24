# 统一 API Key 体系（多用户 · 8766 后台 + 8787 数据 API）

自 2026-12-19 起，项目用**同一套 API Key** 保护对外只读数据访问：在 8766 后台「接口文档」页生成/撤销的 `afk_...` key，既可用于 8766 的只读数据面，也可用于 8787 数据 API 的 REST（`/api/v1/*`）与 MCP Streamable HTTP（`POST /mcp`）。两者共用同一个密钥存储文件（默认 `<project>/logs/api_keys.json`）。

2026-12-20 起支持**多用户分配多 key**：管理员先新建「用户」（调用方/团队主体），再为该用户生成任意多把 API Key（每把可单独备注、查看使用次数、单独撤销）；撤销用户会同时撤销其名下所有有效 key。旧版没有归属的 key 自动归入内置「默认用户」（`usr_default`），无需迁移即可继续使用。

## 1. 多用户与多 Key 管理（8766 后台）

在后台「接口文档」页底部的「统一 API Key（多用户 · 8766 只读接口 + 8787 数据 API）」：

1. **用户（调用方）**区域：填写「用户名称」（必填，≤40 字符，名称唯一且不区分大小写）、「备注」（可选，≤120 字符），点击「新建用户」。用户表格显示名称、备注、创建时间、密钥（有效/总数）、调用次数、最近使用、状态，可对有效用户点击「撤销用户」（同时撤销其名下全部有效 key，不可恢复）。
2. **为指定用户生成 API Key**：在「归属用户」下拉选择有效用户（含内置「默认用户」），填写「密钥用途备注」（可选，≤60 字符），点击「生成 API Key」——明文 `afk_...` **只显示这一次**，请立即复制；服务端只保存 SHA-256 哈希与可识别前缀。可对同一用户重复生成多把 key。
3. 密钥表格显示归属用户、备注、前缀、创建时间、最近使用、调用次数、状态，可对有效密钥点击「撤销」（仅该 key 失效，同用户其它 key 不受影响）。

对应的管理员 API（必须管理员会话 Cookie；写操作还须 `X-CSRF-Token`，API Key 不可调用）：

| 方法 | 路径 | 说明 |
|---|---|---|
| `GET` | `/api/users` | 列出用户与汇总：`items[]`（`id`/`name`/`note`/`created_at`/`revoked_at`/`status`/`key_count`/`active_key_count`/`revoked_key_count`/`use_count`/`last_used_at`）+ `summary`（`users`/`active_users`/`total_keys`/`active_keys`）；始终包含内置「默认用户」（尚无记录时为虚拟展示项） |
| `POST` | `/api/users` | 新建用户，body `{ "name": "研究平台 A", "note": "团队" }`；名称必填且唯一（不区分大小写，「默认用户」为保留名）；重名/空名/保留名返回 400 `INVALID_PARAM`；响应 `{ ok, user }` |
| `POST` | `/api/users/revoke` | 撤销用户，body `{ "id": "usr_..." }`；标记用户 `revoked_at` 并撤销其名下所有有效 key；返回 `{ ok, user, revoked_keys }`；幂等（重复撤销 `revoked_keys=0` 并保留原 `revoked_at`）；不存在返回 404 `USER_NOT_FOUND`；之后不能为该用户生成新 key |
| `GET` | `/api/keys` | 列出密钥元数据（`id`/`label`/`prefix`/`user_id`/`user_name`/`created_at`/`last_used_at`/`use_count`/`revoked_at`/`status`），不含明文与哈希；支持 `?user_id=usr_...` 过滤；另返回 `readable_paths`、`header_names` |
| `POST` | `/api/keys` | 生成密钥，body `{ "label": "研究平台同步", "user_id": "usr_..." }`；`user_id` 省略/为空时归属「默认用户」（兼容旧调用），指定用户必须存在且未撤销；响应 `{ ok, key, item }`，`key` 仅此一次返回 |
| `POST` | `/api/keys/revoke` | 撤销密钥，body `{ "id": "key_..." }`；幂等撤销返回同一 `revoked_at`；不存在返回 404 `KEY_NOT_FOUND` |

### 密钥存储与多进程一致性

- 默认路径：`<project>/logs/api_keys.json`（运行时状态，`.gitignore` 已忽略 `logs/`）；8766 与 8787 均可用 `--keys-file <path>` 指定同一文件；环境变量 `ACADEMIC_API_KEYS_FILE`（推荐统一使用）优先，兼容旧 `ACADEMIC_ADMIN_KEYS_FILE`。
- 文件为 version 2：`users[]`（`id/name/note/created_at/revoked_at`）+ `keys[]`（`id/label/prefix/hash(sha256)/user_id/created_at/last_used_at/use_count/revoked_at`）；不含任何明文 key。文件损坏时 fail-closed（不接受任何 key，管理操作报错，不静默重建或覆盖）。读取兼容 v1（无 `users`/`user_id`，旧 key 归属「默认用户」）；首次写入时升级为 v2。
- **跨进程刷新**：每个 8766/8787 进程（含 8787 的每个 worker）各自持有 `ApiKeyStore` 实例，按文件 `mtimeNs:size` 判断变更；后台新建/撤销用户或 key 后，8787 各 worker 在下一次请求校验时自动重新加载——无需重启；被撤销的 key/用户的 key 立即返回 401 `INVALID_API_KEY`。鉴权同时校验 key 自身的 `revoked_at` 与归属用户的 `revoked_at`。
- **多进程写入安全**：新建用户、撤销用户、生成 key、撤销 key 与使用计数落盘都在文件锁（`<file>.lock` 目录，`mkdir` 原子创建，带超时与陈旧锁清理）内执行「重新读取 → 修改 → 原子写（临时文件 + rename）」。使用计数只以增量合并（`use_count += delta`、`last_used_at = max(...)`），不会用旧快照覆盖其它进程刚完成的撤销或新增；用户汇总（`GET /api/users`）的 `use_count/last_used_at/key_count` 由该用户的全部 key 聚合，并包含尚未落盘的增量。统计每 30 秒最多落盘一次（退出前可忽略少量计数丢失，不影响鉴权）。

## 2. 外部服务如何调用

请求头二选一（两者等价）：

- `X-API-Key: afk_...`
- `Authorization: Bearer afk_...`

### 2.1 8787 数据 API（REST + MCP）

启动示例（要求 API Key）：

```powershell
node api/server.js --host 127.0.0.1 --port 8787 --workers 4 --require-key --keys-file D:\academic-research\logs\api_keys.json
# 或：$env:ACADEMIC_DATA_REQUIRE_KEY = "1"; node api/server.js --workers 4
```

- `--require-key`（或 `ACADEMIC_DATA_REQUIRE_KEY=1`）时：除 `GET /api/v1/health`、`GET /api/v1/openapi.json` 外的所有 REST 接口与 `POST /mcp` 都需要有效 API Key（或配置的静态 token）。
- 当前在线 8787 即以此模式运行（4 个 worker）；未携带有效凭据返回 `401 UNAUTHORIZED`（缺凭据）或 `401 INVALID_API_KEY`（无效/已撤销），并带 `WWW-Authenticate: Bearer realm="academic-research-data"` 响应头。
- 8787 的 CLI（`node api/server.js` / `npm run api`）**默认开启强制校验**；仅 `--no-require-key`（或 `ACADEMIC_DATA_REQUIRE_KEY=0`）可关闭（本地开发用，不推荐对其它服务开放）。编程调用 `createDataApiServer()` 默认不强制（旧测试/嵌入用，可传 `requireKey:true`）。
- **兼容旧静态 token**：`ACADEMIC_DATA_API_TOKEN` / `--token` 仍受支持，与统一 API Key 并存（配置了 token 时，带任一有效凭据即可）；新接入请使用 8766 生成、可独立撤销的统一 API Key。静态 token 不会写入日志或文件。
- `/api/v1/health` 与 `/api/v1/openapi.json` 公开；`/mcp` 的 `POST` 同样校验凭据（stdio 模式由 MCP 客户端本地拉起，不做 HTTP 鉴权）。

```powershell
# REST：查询历史归档
curl.exe -H "X-API-Key: afk_<your-key>" "http://127.0.0.1:8787/api/v1/archive/quote?latest=true&limit=5"
# 下载历史数据到本地（JSONL / CSV）
curl.exe -H "X-API-Key: afk_<your-key>" -OJ "http://127.0.0.1:8787/api/v1/archive/export?capability=quote&latest=true&format=jsonl"
# 实时查询
curl.exe -H "Authorization: Bearer afk_<your-key>" "http://127.0.0.1:8787/api/v1/realtime/sector"
# MCP Streamable HTTP（tools/list）
curl.exe -X POST "http://127.0.0.1:8787/mcp" -H "Content-Type: application/json" -H "Authorization: Bearer afk_<your-key>" ^
  -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}"
```

### 2.2 8766 后台只读数据面（API Key）

可用 API Key 访问的**只读 GET** 端点（白名单）：

| 端点 | 说明 |
|---|---|
| `GET /api/archive` | 查询本地归档。参数：`capability`、`source`、`data_status`、`authorization`、`q`、`latest`（默认 `true`，同一 `source+key` 只返回最新快照；`false` 返回全部追加快照）、`offset`、`limit`（1–500，默认 50）；按归档时间倒序。响应与数据访问 API 的 archive 查询同源（`ok`、`total`、`total_all`、`items`、`facets`、`archive`、`meta`）。 |
| `GET /api/archive/export` | 下载历史数据到本地：与 `/api/archive` 相同过滤参数，另加 `format=jsonl\|csv`（默认 jsonl）；以附件返回全部匹配记录（不受分页限制，默认最多 200000 行，响应头 `X-Export-Rows` / `X-Export-Truncated`）。 |
| `GET /api/catalog` | 能力目录与归档计数（同数据访问核心的 `catalogPayload`） |
| `GET /api/documentation` | HTTP 端点 + MCP 工具与传输配置 |
| `GET /api/docs/{name}` | 白名单读取 `docs/api/*.md`；`openapi.json` 直接返回规范 |
| `GET /api/healthcheck` | 最新一次多源健康巡检快照（只读） |

```powershell
curl.exe -H "X-API-Key: afk_<your-key>" "http://127.0.0.1:8766/api/archive?capability=quote&latest=true&limit=5"
curl.exe -H "Authorization: Bearer afk_<your-key>" -o quote.jsonl "http://127.0.0.1:8766/api/archive/export?capability=quote&latest=true&format=jsonl"
```

**不可用 API Key 访问 8766 管理面**：`POST /api/aggregate`（聚合写入）、`POST /api/healthcheck`（写快照）、`POST /api/keys`、`POST /api/keys/revoke`，以及 `GET /api/keys`、`GET /api/overview`、`GET /api/quality`、`GET /api/sources`、`GET /api/logs`、`GET /api/me`、`GET/POST /api/login|logout` 等，用 API Key 调用返回 `403 { "error": { "code": "API_KEY_FORBIDDEN" } }`。8766 的 `GET /api/health` 仍公开（仅存活探针）。

## 3. 权限与错误码对照

| 场景 | HTTP | 错误码 |
|---|---|---|
| 未带任何凭据访问受保护接口（8787 require-key 模式 / 8766 未登录且未带 key） | 401 | `UNAUTHORIZED` |
| 带无效或已撤销 key 访问受保护接口 | 401 | `INVALID_API_KEY` |
| 用 API Key 访问 8766 管理/写入接口 | 403 | `API_KEY_FORBIDDEN` |
| 8766 管理员生成/撤销 key 缺少会话或 CSRF | 401 / 403 | `UNAUTHORIZED` / `CSRF_FAILED` |
| 8787 仅 `GET /api/v1/health`、`GET /api/v1/openapi.json` 公开 | 200 | — |

## 4. 安全注意

- 明文 key 只在生成响应中出现一次；不要写入代码仓库、归档、报告或调用日志。后台审计日志只记录 `id`/`label`/`prefix`；8787 调用日志（`logs/api_calls.jsonl`）不记录 Authorization/X-API-Key。
- 泄露或不再使用时立即在 8766 后台撤销；撤销即时生效（8787 各 worker 下次校验自动刷新）。
- 8787 与 8766 均只允许监听回环地址；其他机器接入须经本机端口转发/网关，并自行确保传输安全。
- 密钥文件损坏时 fail-closed（拒绝所有 key、管理操作报错、不覆盖损坏文件）；迁移/备份请保持权限最小化（POSIX 写入 mode 0600；Windows 依赖目录 ACL）。
- 数据仍为本地归档内容：可能包含 `data_status=sample` 合成样例与 `open-licensed` 开放许可数据（受各自许可约束，见各记录 authorization_ref）；仅为学术研究数据整理，不构成投资建议。
