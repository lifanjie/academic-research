# 生产部署

机构版目标按每 IP 每分钟 600 次、每日 100,000 次、最多 50 个白名单 IP 设计。服务默认只监听回环地址，生产环境应放在反向代理或容器网络后，并显式启用非回环监听。

> 阿里云 ECS（`47.116.72.228`，`/opt/academic-research`，systemd + nginx `/academic-api/`）的实际发布流程、数据推送与回滚见 [`aliyun-production-release.md`](aliyun-production-release.md)。

**高并发查询推荐配置（2026-12-24 起）**：历史查询为 CPU 型，建议 `--workers 4`（不超过物理核数）；单 IP 默认 600 次/分钟 ≈ 10 rps，会远低于多 worker 的查询吞吐，面向高并发研究客户端时应显式提高 `ACADEMIC_API_RATE_LIMIT_PER_MINUTE`（本机在线实例使用 60000 次/分钟，约 1000 rps；多 worker 时每 worker 分得 `floor(值/workers)`）。每日额度仍由 `ACADEMIC_API_DAILY_QUOTA` 控制（默认 100,000/主体/日）。生产变更前先按 `reports/evidence/query-bench-20261224.cjs` 做只读压测。

## Docker Compose

```powershell
docker compose up -d --build
```

生产部署必须把 `logs` 和实时缓存挂载到持久卷，并通过 8766 管理端创建 API Key。创建 Key 时可传 `allowed_ips`，也可调用 `POST /api/keys/whitelist` 修改白名单。

```json
{
  "label": "research-prod",
  "allowed_ips": ["203.0.113.10", "203.0.113.11"]
}
```

数据 API 的 `GET /api/v1/health` 可作为容器探针。所有数据接口和 `POST /mcp` 都要求 API Key，超出 600 次/分返回 `429 RATE_LIMITED`，超过每日额度返回 `429 DAILY_QUOTA_EXCEEDED`。

## 直接启动

```powershell
$env:ACADEMIC_DATA_REQUIRE_KEY = "1"
$env:ACADEMIC_API_ALLOW_NON_LOOPBACK = "1"
$env:ACADEMIC_API_WORKERS = "4"
$env:ACADEMIC_API_RATE_LIMIT_PER_MINUTE = "60000"
$env:ACADEMIC_API_DAILY_QUOTA = "100000"
node api/server.js --host 127.0.0.1 --require-key --workers 4 --rate-limit-per-minute 60000
```
（示例保持回环监听；容器/反向代理场景再加 `--host 0.0.0.0 --allow-non-loopback`。）

反向代理应负责 TLS、访问日志和外部网络 ACL。应用层仍按 TCP socket IP 限制请求，代理部署时应保证到应用的连接来源可区分，避免所有请求被归为同一个代理 IP。

## 依赖与派生组件

- **DuckDB 派生读模型（可选加速）**：依赖 `@duckdb/node-api`（`package.json` 已声明、`package-lock.json` 锁定；Linux x64 绑定由可选依赖安装）。构建：`node tools/read_model.js build`；校验：`node tools/read_model.js verify`（对代表性查询与每个有记录能力双跑对比 JSONL 视图，必须全部一致）。读模型文件位于 `.cache/readmodel`（可用 `ACADEMIC_READ_MODEL_DIR` 覆盖），仅当 manifest 指纹一致时生效，否则自动回退 JSONL；`data/` 仍是唯一事实来源，模型损坏/过期可删除重建。`ACADEMIC_READMODEL=off` 可禁用。
- **缓存治理（TTL-GC + 容量上限）**：实时共享缓存 `.cache/realtime` 默认每 5 分钟（`realtime_policy.cache.gc_interval_ms=300000`）清理超过 `staleUntil + gc_grace_ms`（默认 10 分钟）的文件、旧命名空间孤儿文件、过期锁/临时文件，超过 `max_disk_bytes`（默认 1 GiB）时按 `storedAt` 最旧优先淘汰；provider 缓存 `.cache/provider` 写后节流清理（TTL 过期即删；容量上限 `ACADEMIC_PROVIDER_CACHE_MAX_BYTES` 默认 512 MiB；间隔 `ACADEMIC_CACHE_GC_INTERVAL_MS` 默认 600000）。手工运维：`node tools/cache_gc.js status --json`（只读统计）、`node tools/cache_gc.js run --dry-run --json`、`node tools/cache_gc.js run --json`。仅作用于派生缓存，不触碰 `data/` 与日志凭据。
- **观测**：`GET /api/v1/metrics`（需要 API Key / token；不计入限流与每日额度）返回进程、HTTP 状态计数（429/503/502）、限流器计数、实时网关 `statsSnapshot()`、归档视图/查询缓存计数、读模型命中计数与两个缓存目录的只读扫描。每个 worker 独立计数，可用 `process.pid` 区分。容器探针仍用公开的 `/api/v1/health`。
- **容器持久卷**：`data/` 必须持久化只读挂载；`logs/`（`api_keys.json`、`api_quota.jsonl`、`api_calls.jsonl`）与 `.cache/`（`realtime`、`provider`、`readmodel`）按需持久化；`.cache` 均为可重建派生数据。Docker 镜像以 `node:20-bookworm-slim` 运行，`npm ci --omit=dev` 会按 lock 安装 Linux 版 DuckDB 绑定；若目标平台缺少预编译绑定，读模型自动回退 JSONL（不影响历史查询正确性）。

## 运行增强（2026-12-24 后续）

- **实时内存缓存字节预算**：`config/realtime_policy.json` 的 `cache.max_bytes`（默认 128 MiB，`0` 关闭）与 `max_entries` 同时生效；`/api/v1/metrics` 的 `realtime.cache_bytes/max_cache_bytes/cache_evictions` 可观测。
- **导出流式化**：`/api/v1/archive/export` 采用 chunked 流式输出（无 `Content-Length`）；反代/网关需支持 chunked 或等待缓冲完整响应；支持 gzip 流式压缩。
- **ETag/304**：归档查询端点返回弱 ETag（`Cache-Control: no-cache`），归档追加后自动失效；客户端可带 `If-None-Match` 减少重复传输。
- **多 worker 指标聚合**：`GET /api/v1/metrics` 在 cluster 且 workers>1 时默认返回聚合视图（`aggregate` + `workers` + `collection`）；`?aggregate=1` 显式聚合、`?local=1` 仅本 worker。聚合通过 primary IPC 收集（上限约 1.5 s）；监控可按 `aggregate` 指标告警，缺失 worker 时看 `collection.complete`。
- **聚合后自动重建读模型**：CLI `aggregate`（含 `--failover`）与后台聚合成功后自动重建（fail-soft）；非默认 dataDir 需显式 `ACADEMIC_READ_MODEL_DIR`/`modelDir`；`--no-readmodel-rebuild`、`ACADEMIC_READMODEL=off` 可关闭。
- **已知行为**：多 worker 下 `--rate-limit-per-minute 0` 表示关闭限流（修复了此前被折算为每 worker 1 次/分钟的问题）。
