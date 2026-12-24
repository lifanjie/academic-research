# 数据查询效率优化与缓存策略（大并发查询 + 历史数据持久化）

- 版本：2026-12-24（基于当时仓库代码、归档状态与实测）
- 适用范围：`academic-research` 的本地归档只读访问（`/api/v1/archive*`、`POST /api/v1/batch`、MCP）、实时网关（`/api/v1/realtime/{capability}`）、离线镜像与缓存目录
- 口径：仅为学术研究数据整理，不构成投资建议。文中数字来自本机回环实测或只读扫描，标注了命令与证据文件；**不代表生产容量承诺**。

> 相关文档：[历史 / 实时并发策略落地记录](api/concurrency-strategy.md)（按时间记录实现过程）、[历史数据本地镜像](api/history-mirror.md)、[生产部署](production-deployment.md)、[HTTP API](api/http-api.md)。

## 0. 结论摘要

1. **两条路径分开治理**：历史查询读本地归档（CPU/内存型，追求吞吐与低尾延迟）；实时查询访问开放许可上游（延迟/限流型，追求合并回源与可降级）。实时网关**不写归档**，归档只用 append-only 写入（`aggregate` / `Aggregator` / `LocalArchive`）。
2. **缓存分 5 层**：进程内归档只读视图 + 查询结果缓存（L1）→ provider 响应文件缓存（L2）→ 实时网关进程内 TTL/LRU/在途合并（L3）→ 跨 worker 实时共享磁盘快照（L4）→ 持久派生副本（历史镜像 / 累积旁路 / 固定字段长期缓存，L5）。`data/` 归档是唯一事实来源，其余均可重建。
3. **当前能力基线（已实现）**：manifest 指纹失效的归档视图与查询结果缓存、`--workers` 多进程、单 IP 滑动窗口限流、按主体的每日额度、批量查询（≤20 项、内部并发 4、响应 ≤4 MiB）、导出（≤200,000 行）、实时 singleflight/TTL-LRU/SWR/上游信号量+有界队列/stale 降级、跨 worker 共享磁盘缓存（目录锁 leader 刷新）、历史镜像（sha256 校验 + 增量同步）。
4. **本轮实测（2026-12-24，单进程、热缓存、关闭 per-IP 限流与调用日志）**：归档 9,907 条 / 100 个能力 / 5.43 MiB；冷建视图 62–82 ms，堆增量约 +7.1 MiB；进程内热查询约 2.06–2.25 万 qps；HTTP 单能力 `quote` 吞吐 810→1,083 rps（并发 1→128，p99 321 ms）；全能力查询约 565–567 rps（并发 128 p99 452 ms）；20 项批量语义吞吐约 2.1–2.5 千查询/秒。对比 2026-12-19 旧报告：4 worker + 鉴权 + 调用日志下全能力 402 rps（优化前无缓存 24.7 rps、p99 11.3 s）。
5. **本轮发现的最大运维缺口**：跨 worker 共享实时缓存目录 `.cache/realtime` **无淘汰/无容量上限**，实测 6,332 个文件 / 428.21 MiB，其中已过 `staleUntil` 的 6,088 个文件占 **405.33 MiB（约 94.7%）**，`kline` 单能力 6,120 个文件 / 377.18 MiB。建议 P1 立即加 TTL-GC + 目录容量上限（见 §4.4、§7）。
6. **并发瓶颈不在查询本身，而在限流与单进程部署**：默认单 IP 600 次/滚动分钟（多 worker 按 worker 数分摊预算）≈ 单客户端 10 rps；当前在线 8787 进程命令行未带 `--workers`，为单进程。面向“大并发”需显式提高 `ACADEMIC_API_RATE_LIMIT_PER_MINUTE`（或走批量端点）并启用 `--workers 4`（见 §5）。
7. **历史持久化**：继续以 append-only JSONL + manifest 为事实来源（fail-closed、`check` 必须 errors=0）；离线高并发读走历史镜像；`.cache/` 均为派生数据可重建，但窗口型能力的 `accumulation` 旁路需要受控聚合提升进归档后才能长期保存（见 §6）。

## 1. 目标、SLO 与负载模型

### 1.1 建议的验收目标（初始 SLO，随数据量复核）

| 场景 | 目标 | 当前证据 |
|---|---|---|
| 历史-单能力热查询（`/api/v1/archive/{cap}`，`latest=true&limit=100`） | 并发 128 时 p99 < 300 ms、0 失败；4 worker 下 > 1,000 rps | 单进程实测 1,083 rps / p99 321 ms（§2.2） |
| 历史-全能力热查询（`/api/v1/archive?latest=true&limit=100`，约 6.5k 条） | 并发 128 时 p99 < 500 ms、0 失败 | 单进程 565 rps / p99 452 ms；4 worker 历史实测 402 rps / p99 516 ms |
| 历史-冷启动 | 首次视图构建 < 200 ms（10k 条量级） | 62–82 ms |
| 实时-命中缓存（TTL 内） | p99 < 150 ms | 历史实测 TTL 内 128 并发 p99 108 ms（sector，12-19） |
| 实时-回源 | 排队与超时受控；满/超时返回 503 `REALTIME_BUSY` + `Retry-After: 1`；失败在 `stale_ms` 内显式 stale，否则 502 | 代码与单测（`test/realtime_gateway.test.js`、`test/realtime_swr.test.js`） |
| 持久化完整性 | `node tools/academic_data_ops.js check --json` → `ok=true`、`errors=0`；不手改 `data/` | 2026-12-24：ok=true，errors=0，warnings 2,722（均为 append-only 重复快照提示） |
| 缓存治理 | 共享实时缓存目录占用 ≤ 配置上限；过期文件自动回收；命中率/回源数可观测 | **尚未满足**：428.21 MiB 中 94.7% 已过 stale 窗口，无自动回收（§2.3） |

### 1.2 负载分类

| 类别 | 典型请求 | 成本特征 | 主要策略 |
|---|---|---|---|
| 点查 | `GET /api/v1/archive/quote?latest=true&limit=20` | 单能力视图 + 过滤/去重/排序，受 `limit` 影响序列化 | 只用单能力端点；热缓存；小 `limit`；可批量 |
| 过滤扫描 | `GET /api/v1/archive?source=akshare&latest=true&limit=100` | 全能力读入 + 每新过滤键做一次全量过滤 | 能限定 capability 就限定；重复过滤键命中查询缓存 |
| 全量导出 | `GET /api/v1/archive/export?format=jsonl&latest=false` | O(记录数) 序列化，同步响应 | 离线/低频；超 200k 行截断；下游用历史镜像 |
| 批量查询 | `POST /api/v1/batch`（1–20 项） | 单 HTTP 只占 1 次限流计数；内部并发 4、相同项去重、总响应 ≤4 MiB | 客户端聚合多个点查；超出拆批 |
| 实时轮询 | `GET /api/v1/realtime/{capability}` | 受上游限流/延迟支配（秒级到十几秒） | 短 TTL + singleflight + SWR + 共享磁盘 + stale |
| 离线高并发读 | 下游直接读历史镜像 | 纯内存，无网络 | `pull --all` + `verify` + `createMirrorReader()` |
| 后台/质量 | `check`、`/api/v1/status`、`/api/v1/catalog` | 全量解析/统计 | 低频；不与在线查询争用主进程 |

## 2. 当前基线与实测（2026-12-24）

### 2.1 已落地组件清单

| 层 | 组件 | 关键位置 | 机制与参数 |
|---|---|---|---|
| 归档视图 | `getArchiveView` / `readCachedCapability` / `clearArchiveCache` | `src/data_access.js:144-199` | 按 `manifest.json` 的 `mtimeNs:size:ino` 指纹失效；视图 LRU 最多 16 个目录；按 capability 懒加载并缓存解析后的记录 |
| 查询结果缓存 | `queryArchive` 内的 `view.queries` | `src/data_access.js:235-290` | 键 = 过滤/去重/排序参数（不含 limit/offset）；每视图最多 64 个结果集且总行数 ≤100,000；仅当键长 ≤1024 字符且过滤后 ≤50,000 行才缓存 |
| provider 缓存 | `FileCache` + `ProviderService.get` | `src/cache.js`、`src/service.js:159-230` | 每 key 一个 JSON 文件；`sha256(namespace|capability|stableStringify(params))`；原子写（唯一 tmp + rename）；TTL 见 `DEFAULT_TTL_MS`；在途同 key 合并；`shared:<authorization>` 域只允许同授权兜底命中 |
| 实时网关（内存） | `RealtimeGateway` | `src/realtime_gateway.js:146-703` | 进程内 LRU `max_entries=512`；TTL 按能力；singleflight；`stale_ms` 显式降级；SWR（`aShareSpot`/`fundFlow`/`kline`）；`companyProfile` 固定字段（`code/founded_date/listed_date`）持久化 30 天 |
| 实时网关（并发控制） | `_acquire` / `_release` | `src/realtime_gateway.js:253-283` | 上游信号量 `max_concurrency=4`；等待队列 `queue_limit=64`；`queue_timeout_ms=15000`；满/超时 503 `REALTIME_BUSY` |
| 实时共享磁盘缓存 | `_sharedRead/_sharedWrite/_sharedTryLock/_waitForShared` | `src/realtime_gateway.js:306-397` | 默认目录 `.cache/realtime`；命名空间 = `sha256([routes, realtimePolicy])`；leader 抢 `mkdir` 目录锁（30 s 陈旧锁接管）、follower 每 120 ms 轮询、最长 `shared_wait_ms=30 s`；原子写；IO 失败静默降级为仅内存 |
| 多进程 | `--workers N`（1–64） | `api/server.js:658-668` | `cluster.fork()` 共享回环端口；每 worker 独立视图/实时缓存/限流器；限流预算按 worker 数分摊（`api/server.js:170-173`） |
| 请求限流与额度 | `IpRateLimiter` / `DailyQuota` | `src/ip_rate_limiter.js`、`src/daily_quota.js` | 单 IP 滚动窗口默认 600 次/60 s（`0` 关闭）；每主体每日额度默认 100,000 次，落盘 `logs/api_quota.jsonl`（跨 worker 以文件增量同步） |
| 批量与导出 | `queryBatch` / `exportArchive` | `src/query_batch.js`、`src/data_access.js:322-377` | 批量 1–20 项、相同项合并、内部并发 ≤4、总响应 ≤4 MiB；导出 JSONL/CSV、`maxRows` 默认 200,000、响应头 `X-Export-Rows`/`X-Export-Truncated` |
| 历史镜像 | `pullMirror` / `verifyMirror` / `createMirrorReader` | `src/history_mirror.js`、`tools/history_mirror.js` | 导出 → 逐能力校验（rows/bytes/sha256）→ 原子写 manifest；`--incremental` 按目录指纹只重下变化能力；内存查询 |
| 窗口型累积旁路 | `AccumulationStore` | `src/accumulation.js` | `.cache/accumulation/<capability>.jsonl`；去重合并；裁剪默认 `maxRows=5000 / maxDays=365 / maxAgeDays=365 / maxDataAgeDays=365`；**非归档** |
| 写入/校验 | `Aggregator` / `LocalArchive` / `check` | `src/aggregator.js`、`src/archive.js`、`src/integrity.js`、`tools/academic_data_ops.js` | append-only JSONL + 原子 manifest；v2 记录字段；fail-closed |

### 2.2 查询吞吐与延迟实测

命令：`node "$env:TEMP/query_bench_20261224.cjs"`（脚本副本见 `reports/evidence/query-bench-20261224.cjs`；结果 `reports/evidence/query-bench-20261224.json`）。环境：Node v25.2.1，本机回环；**单进程**、热视图、关闭 per-IP 限流与每日额度、无调用日志、stub 实时网关；每组先预热再按并发 1/32/128 发 100/640/1280 个请求，全部 0 失败。

| 场景 | 并发 | 吞吐 (rps) | p50 / p95 / p99 (ms) | 平均响应字节 |
|---|---|---|---|---|
| `archive/quote?latest=true&limit=100` | 1 / 32 / 128 | 810.2 / 829.7 / 1,082.8 | 0.88/1.48/2.12 · 37.4/50.3/70.1 · 105.6/157.7/320.8 | 41,154 |
| `archive?latest=true&limit=100`（全能力） | 1 / 32 / 128 | 567.0 / 566.3 / 565.3 | 1.22/1.53/5.23 · 53.6/64.1/100.1 · 216.1/251.6/452.4 | 97,084 |
| `archive?latest=true&source=akshare&limit=100` | 1 / 32 / 128 | 521.7 / 499.8 / 536.8 | 1.22/2.01/6.43 · 60.7/80.8/88.7 · 230.2/272.5/536.0 | 99,545 |
| `archive/quote?latest=false&limit=100`（全快照） | 1 / 32 / 128 | 637.4 / 728.1 / 687.9 | 0.91/1.97/5.64 · 41.4/60.0/63.5 · 185.0/209.4/341.5 | 74,071 |
| `POST /api/v1/batch`（20 项归档查询） | 1 / 32 / 128 | 104.3 / 118.6 / 123.2 HTTP rps → 语义约 2,086 / 2,372 / 2,464 查询/秒 | 5.52/9.19/15.08 · 263.7/289.5/304.0 · 1,023.9/1,098.0/1,716.9 | 809,465 |

其他一次性测量：

| 指标 | 结果 |
|---|---|
| 冷建全量视图（清缓存后连续 3 次） | 75.45 / 81.81 / 62.46 ms（`total=6,548` latest，`total_all=9,907`，100 个能力） |
| 视图内存 | 冷加载后 `heapUsed` +7.10 MiB、`rss` +18.58 MiB（含解析临时对象；`--expose-gc` 测量） |
| 进程内热查询（绕过 HTTP） | `quote` 5,000 次 / 222.1 ms ≈ **22,509 qps**；全能力 500 次 / 24.2 ms ≈ **20,642 qps** |
| 导出全归档 `latest=false`（JSONL） | HTTP 200，**52.0 ms**，5,527,740 字节（9,907 行） |
| 导出全归档 `latest=true`（JSONL） | HTTP 200，**29.6 ms**，3,811,548 字节（6,548 行） |

对照 2026-12-19 旧报告（`reports/api-key-concurrency-20261219.md`，含 API Key 校验、调用日志、默认限流与每请求落盘，4 worker）：`quote` 754/1,230/1,452 rps（128 并发 p99 159 ms）；全能力 151/256/402 rps（p99 516 ms）；优化前单进程无缓存全能力仅 23.6/24.3/24.7 rps、p99 11.3 s。两份数据环境不同，只用于量级对照。

**解读**：
- 归档查询的主要成本是 HTTP/JSON 序列化与事件循环调度（进程内 2 万+ qps → 单进程 HTTP 约 0.6–1.1 千 rps）；全能力响应约 97 KB，约为单能力（41 KB）的 2.4 倍，吞吐约为其一半。
- 单 worker 在并发 128 时延迟上升但吞吐不再增长（`quote` 1,083 rps、全能力 565 rps 趋平），说明单进程事件循环已接近饱和；提升吞吐优先加 worker，而非继续加并发。
- 批量端点单 HTTP 返回 20 项、约 0.8 MB，HTTP 级 rps 低但**语义查询吞吐约 2.1–2.5 千/秒**，且只计 1 次限流/额度，是受限流约束时最有效的客户端聚合方式。

### 2.3 缓存目录现状（只读扫描，2026-12-24T07:43:29Z）

| 目录 | 文件数 | 体积 | 说明 |
|---|---|---|---|
| `.cache/realtime`（跨 worker 实时共享快照） | 6,332 | **428.21 MiB** | fresh 26 个 / 2.18 MiB；stale 窗口内 218 个 / 20.71 MiB；**已过 `staleUntil` 6,088 个 / 405.33 MiB（约占 94.7%）**；损坏 0 |
| `.cache/realtime` 按能力 Top | — | — | `kline` 6,120 个 / 377.18 MiB；`aShareSpot` 10 个 / 33.97 MiB；`disclosureSchedule` 16 个 / 9.20 MiB；`futuresKline` 92 个 / 2.35 MiB；`minute` 10 个 / 1.84 MiB；其余 ≤1.1 MiB |
| `.cache/provider`（provider 响应文件缓存） | 110 | 2.22 MiB | 有 TTL 失效但无物理清理/容量上限 |
| `.cache/history-mirror`（历史镜像） | 91 | 3.82 MiB | 2026-12-20 拉取（90 能力 / 6,848 行），需重新 `pull` 才包含之后新增归档 |
| `.cache/accumulation`（窗口型旁路） | 1 | <0.01 MiB | 有裁剪策略（非归档） |
| `.cache` 合计（含锁/临时文件） | 6,434 | 446.7 MiB | 均为派生数据，删除不影响 `data/` 归档 |

`.cache/realtime` 文件名是 `sha256(namespace + key).json`；**namespace 包含路由与策略哈希**，修改 `realtime_policy.json` 或来源路由后旧文件永远不再被读取，却仍占磁盘——进一步说明必须做 GC/容量上限。

### 2.4 数据与运行状态

- `node tools/academic_data_ops.js status --json`：`archive = {version:2, record_schema:2, capabilities:100, total_records:9907, updated_at:"2026-12-24T06:04:37.341Z"}`；catalog 127 个能力（含未归档能力）；已配置 providers 36 个；聚合日志 190 条、管理审计 189 条（无非法行）。
- `node tools/academic_data_ops.js check --json`：exit 0，`ok=true`，`errors=[]`，`warnings` 2,722 条（均为“与第 N 行 source+key 重复（append-only 快照，非错误）”）；`files=127`，`manifest_records=parsed_records=9907`，`schema_v2_records=9854`，`legacy_records=53`，`sources` 中 `akshare=5330`、`baostock=443`、`synthetic=126`、`synthetic_b=42` 等。
- `data/` 实际体积：130 个文件 / 5,697,496 字节（约 5.43 MiB）；最大文件 `data/macro/2026-12-15.jsonl` 1,827,200 字节。
- 在线进程：`127.0.0.1:8787` → PID 18236，命令行 `node api/server.js --require-key --port 8787`（无 `--workers`，且未观察到子 worker 进程 → 当前为**单进程**）；`127.0.0.1:8008` 为 D:\dsh 看板进程，不在本轮范围。

## 3. 查询效率优化策略

### 3.1 已经生效的优化（使用方式层面，无需改代码）

1. **点查只走单能力端点**：`/api/v1/archive/{capability}` 只读取该能力的 JSONL；全能力端点会把 100 个能力全部读入并过滤。实测单能力热查询约 810–1,083 rps，全能力约 565 rps。
2. **聚合后主动预热**：`LocalArchive.append` 原子重写 manifest 后，下一个查询会触发视图重建（当前全量 62–82 ms，随数据量线性增长；并发冷启动时多个请求可能同时触发重建于同一 worker 的事件循环，造成一次尾延迟尖峰）。在 `aggregate` 完成或服务重启后，先发 1 次轻量全能力/热点能力查询预热，再接流量。
3. **优先 `latest=true`（默认）**：同一 `source+key` 只返回最新快照；`latest=false` 仅用于审计/历史回溯（`quote` 场景响应从 41 KB 增到 74 KB）。
4. **客户端聚合用 `POST /api/v1/batch`**：≤20 项、相同项去重、内部并发 4、总响应 ≤4 MiB；每个 HTTP 只占 1 次 IP 限流与 1 次每日额度。批量 20 项实测语义吞吐约 2.1–2.5 千查询/秒。
5. **字段投影**：`companyProfile` 支持 `fields=code,founded_date,listed_date`（仅这 3 个固定字段可持久化、长期缓存 30 天）；批量中同理。按需字段可显著减小响应与缓存体积。
6. **大范围历史下载走导出 / 历史镜像**：导出为同步文本（全归档 5.5 MB / 52 ms），默认上限 200,000 行；下游高频只读用 `tools/history_mirror.js pull --all --incremental` + `verify`，再由 `createMirrorReader()` 进程内查询，零网络零上游。
7. **HTTP 连接复用**：客户端使用 keep-alive 连接池（服务端 `keepAliveTimeout=5000 ms`、`maxRequestsPerSocket=1000`、`requestTimeout=30000 ms`、`headersTimeout=10000 ms`），避免每请求新建 TCP 连接。
8. **合理设置分页**：`limit` 1–500，默认 100；只需要少量行时用 `limit=20/50` 可降低序列化与网络字节。

### 3.2 部署配置层面（立即可做，属于运维变更）

| 调整项 | 现状 | 建议 | 依据/备注 |
|---|---|---|---|
| 8787 worker 数 | 在线进程无 `--workers`（单进程） | `--workers 4`（或 `ACADEMIC_API_WORKERS=4`），不超过物理核数；实时回源偏重可减少 worker，历史吞吐偏重可加到 4–8 | `api/server.js:658-668`；12-19 旧报告 4 worker 全能力 402 rps vs 单进程无缓存 24.7 rps；需计划内重启并确认窗口 |
| 单 IP 限流 | 默认 600 次/滚动分钟，多 worker 时每 worker `floor(600/workers)` | 研究内网/单机高并发客户端按需提高 `ACADEMIC_API_RATE_LIMIT_PER_MINUTE`（如 60,000），或让客户端走批量端点；不要把限流关闭后直接暴露到非可信网络 | `api/server.js:166-178`、`src/ip_rate_limiter.js`；默认值对单 IP 相当于 10 rps |
| 每日额度 | 默认 100,000 次/主体/日（UTC 日界），落盘 `logs/api_quota.jsonl` | 按研究计划调整 `ACADEMIC_API_DAILY_QUOTA`；多用户按 Key 主体隔离 | `src/daily_quota.js`；额度记录按主体累加 |
| 实时共享缓存目录 | `.cache/realtime` 无上限（实测 428 MiB） | 见 §4.4：加 GC 与容量上限；临时缓解可计划停服清理过期文件（派生数据，不涉 `data/`） | 本次扫描证据 |
| 调用日志 | `logs/api_calls.jsonl`（CLI 默认开启；本机已有写入） | 高并发压测/基准用 `--no-call-log` 或独立实例；生产保留日志并做轮转/容量监控 | 日志写入在请求路径上，本次基准关闭后单进程吞吐更高 |
| 非回环部署 | 默认只允许回环 | 仅在反向代理/TLS/ACL 后就绪时显式 `--allow-non-loopback --host …`，并保持 `--require-key` | `docs/production-deployment.md`、`api/server.js:155-158` |

### 3.3 代码层的进一步优化（建议，按优先级）

| 优先级 | 优化 | 现状/问题 | 方案 | 预期收益与验收 |
|---|---|---|---|---|
| **P1** | 共享实时缓存 TTL-GC + 容量上限 | 无淘汰；428 MiB 中 405 MiB 已过 stale 窗口；namespace 变化产生孤儿文件 | 启动时 + 周期性（如每 5 min 或每 N 次写后）扫描 `.cache/realtime`：删除 `now > staleUntil + grace`（如 10 min）的文件、非当前 namespace 文件；总大小超过上限（如 `ACADEMIC_REALTIME_CACHE_MAX_BYTES`，默认 1 GiB 或卷容量 5%）时按 `storedAt` LRU 淘汰；只动 `.cache/realtime`，不触碰 `data/`；加单测（过期清理、上限淘汰、不删 fresh/stale、leader 锁不误删） | 立即回收约 405 MiB；目录稳定 ≤ 上限；验收：7 天监控文件数/字节数不再单调上升 |
| **P1** | 暴露缓存与网关指标 | `RealtimeGateway.statsSnapshot()` 已存在但无 HTTP 出口；归档视图命中率无计数 | 增加受鉴权保护的只读运维指标（如 `/api/v1/metrics` 或并入 `/api/v1/status` 的精简字段）：每 worker 的 `requests/hits/misses/coalesced/stale_hits/swr_served/shared_hits/shared_waits/upstream_ok/upstream_fail/rejected_busy/active/queued/cache_entries`；归档 `view_builds/cold_build_ms/query_cache_hits`；缓存目录 files/bytes/expired_bytes | 命中率、回源数、429/503 可观测；验收：压测后指标自洽（hits+misses≈requests，coalesced≤misses） |
| **P1** | 响应压缩（gzip/br） | JSON 响应未压缩；全能力 97 KB、批量 0.8 MB | 对 `Accept-Encoding: gzip` 且响应 >1 KB 的 JSON/JSONL 压缩，加 `Vary: Accept-Encoding`、`Content-Length` 调整；导出仍 `no-store` | JSON 重复键多，通常 3–8× 传输字节下降；验收：相同查询解压后字节一致、压测 p99 不劣化 |
| **P2** | 实时内存缓存改为字节预算 | `max_entries=512` 按条数；`kline` 单条约 4.66 MB、`aShareSpot` 约 3.8 MB，理论最坏 512×4.6 MB ≈ 2.4 GB/worker | 增加 `max_bytes`（如 64–128 MiB/worker）并按 LRU 按字节淘汰；大响应能力（kline 320 条）可考虑缩短 TTL/只缓存必要字段 | 控制单 worker 内存上限；验收：内存监控不随不同代码 key 数量线性上涨 |
| **P2** | 大归档读模型（索引/列存） | 当前每次新过滤键做全量内存过滤（当前 9.9k 条 ~65 ms 冷建 + 热查询 20k qps 足够）；内存随记录数线性增长；每 worker 一份视图 | 当触发阈值（归档 > 约 500k 条或 > 200 MB，或全量查询 p99 > 500 ms、单 worker 堆 > 256 MB）时：构建派生只读索引（建议 SQLite/duckdb 本地文件，索引 `(capability, source, key, archived_at)` 与 `(capability, archived_at)`；或 Parquet + DuckDB）；**JSONL+manifest 仍是事实来源**，索引用 `check` 后重建、可用 `clear` 重建并对比；每 worker 只读连接或共享读模型 | 全量/过滤查询从 O(N) 扫描降到索引查找；验收：双跑对比结果逐条一致，p99 回到目标内 |
| **P2** | 导出流式化与游标分页 | 当前 `exportArchive` 在内存拼整串、分页 500 循环调用 `queryArchive`；offset 大时切片仍 O(N)；上限 200k 行 | 流式逐页写 `res`（背压）；大偏移用基于 `(archived_at, seq)` 的 keyset 游标；导出大小上限可配置 | 减少峰值内存；验收：200k 行导出的峰值 RSS 增量 < 50 MB，首字节时间降低 |
| **P2** | HTTP 条件缓存（ETag/304） | 归档响应无 ETag/Last-Modified | 基于 `manifest` 指纹 + 查询参数生成强/弱 ETag；对 `If-None-Match` 返回 304；保持 `Authorization` 语义与 `Vary` | 下游重复轮询零字节传输；验收：同一查询二次请求 304 |
| **P3** | provider 文件缓存治理 | `.cache/provider` 无清理解析（当前 110 文件 / 2.22 MiB） | 复用 TTL-GC/容量上限；key 含参数，可加按 capability 的目录上限 | 长期运行不膨胀 |
| **P3** | 预计算 facets/latest 表 | 每个新查询键都会重算 facets 与 `dedupeLatest` | 视图构建时预计算 facets 与 `latest` 索引表（`Map<source|key, 最新项>`），新查询键复用 | 削减新过滤键首次查询的 CPU |

## 4. 缓存策略（分层、键、失效、TTL、容量治理）

### 4.1 分层与职责边界

```
客户端 → [L0 连接复用 keep-alive]
        → 8787 worker（cluster）
            ├─ 历史：L1 归档视图缓存（按 dataDir + manifest 指纹）→ 查询结果缓存（64 项/10 万行）
            │           └─ 事实来源：data/（append-only JSONL + manifest，永不手改）
            ├─ 实时：L3 进程内 TTL 缓存（≤512 项 LRU）+ singleflight + SWR
            │           └─ L4 跨 worker 共享磁盘快照（.cache/realtime，leader 锁）
            │                  └─ 上游 provider 层：L2 FileCache（.cache/provider，按 provider/共享授权域）
            └─ 离线派生：L5 历史镜像（.cache/history-mirror，sha256 清单）/ 窗口累积旁路（.cache/accumulation）
```

| 层 | 位置 | 键 | 值 | 失效/淘汰 | 并发语义 | 能否丢 |
|---|---|---|---|---|---|---|
| L1a 视图 | 每 worker 进程内 Map（≤16 个 dataDir，LRU） | `path.resolve(dataDir)`；校验 `manifest.json` 的 `mtimeNs:size:ino` | manifest + 按能力懒加载的已解析记录 | manifest 指纹变化即重建（`LocalArchive.append` 原子替换）；`clearArchiveCache()` 手工 | 单线程同步构建；无跨进程共享 | 可丢，自动重建（65 ms 量级） |
| L1b 查询结果 | 挂在 L1a 视图上的 Map | 过滤/去重/排序参数（capability、source、data_status、authorization、q、latest、order）；**不含** limit/offset | `{filtered, facets, responseStatus, totalAll}` | 随视图失效；LRU：≤64 项且总行数 ≤100,000；键长 ≤1024 且结果 ≤50,000 行才写入 | 同 worker 内复用分页切片 | 可丢 |
| L2 provider 缓存 | `.cache/provider/<sha256>.json` | `sha256(namespace|capability|stableStringify(params))`，namespace=provider 名或 `shared:<authorization>` | provider 成功结果（data/source/meta） | TTL（`DEFAULT_TTL_MS`，秒级–24h–7d）；读取时校验结构、TTL、授权一致；错误不写缓存；**无物理清理（P3）** | 原子唯一 tmp + rename；同 key 在途合并；跨源共享只在全源失败兜底路径且如实标注 origin | 可丢，回源重建 |
| L3 实时内存缓存 | 每 worker `Map`（LRU ≤512 项） | `capability|canonicalParams(合并默认值后的参数)`；`companyProfile` 固定字段另有 `fixed:v1|…` 键 | `{response, storedAt, expiresAt=now+ttl, staleUntil=now+stale}` | TTL 到期转 stale（窗口 `stale_ms`）；LRU 超 512 淘汰；策略参数变化后键变化 | singleflight 在途合并；`stale_while_revalidate` 能力 TTL 过期立即返回 stale 并后台刷新 | 可丢 |
| L4 实时共享磁盘 | `.cache/realtime/<sha256(namespace+key)>.json` + `.lock/` | 同 L3；`namespace=sha256([routes, realtimePolicy])` | `{key, storedAt, expiresAt, staleUntil, response}` | 同 TTL/stale；namespace 变化即逻辑失效（旧文件成孤儿，**无 GC，P1**） | leader 抢 `mkdir` 锁刷新（30 s 陈旧锁接管）；follower 轮询 120 ms、最长 30 s 复用 leader 结果；原子写；读写失败降级 | 可丢 |
| L5 历史镜像 | `.cache/history-mirror/*.jsonl` + `mirror_manifest.json` | 能力 → 文件；`latest` 语义 | 归档导出的 JSONL 与清单（rows/bytes/sha256） | 手动/定时 `pull`（`--incremental` 按目录指纹只重下变化能力）；`verify` 校验完整性，损坏 fail-closed | 先全部取回并校验，再统一原子落盘 | 可重建，需重新 `pull` |
| L5 累积旁路 | `.cache/accumulation/<capability>.jsonl` | 能力 + 去重键（row-key / param-date） | 合并后的历史行 + 来源/合并时间 | 裁剪 `maxRows/maxDays/maxAgeDays/maxDataAgeDays`（默认 5000/365/365/365） | 非归档；需长期保存的数据必须走受控聚合进入 `data/` | 可丢但窗口历史可能无法回溯（上游仅滚动窗口） |
| 事实来源 | `data/<capability>/<YYYY-MM-DD>.jsonl` + `manifest.json` | — | 归档记录（v2 信封 + value） | 只追加；**不可手改、不可通过 API 写**；`check` 校验 | `LocalArchive` fail-closed；聚合写入串行受控 | **不可丢**，需备份 |

### 4.2 缓存键、隔离与失效规则

- **授权隔离是硬约束**：synthetic 与 open-licensed 绝不互相命中。L2 共享域带 authorization；实时网关只允许 open-licensed 来源；L5 镜像保留每条记录的 `source/authorization/data_status/authorization_ref`，不得跨许可分发。
- **规范化键**：实时参数先合并 `DEFAULT_PARAMS` ← `realtime_policy.capabilities[cap].params` ← 请求参数，再按 key 排序生成规范 JSON；拒绝对象/数组值与凭据类参数名；缓存键与参数顺序无关。
- **版本化命名空间**：L4 的 namespace 含路由与策略哈希，改策略/来源后不会误读旧口径快照；L2 的 key 含 provider/授权域；L1 以 manifest 指纹为准。
- **永不缓存失败**：provider 错误、实时上游失败、限流错误均不写正常缓存条目；stale 仅在 `stale_ms` 窗口内且响应显式带 `meta.cache="stale"`、`meta.stale=true`、`meta.upstream_error`。
- **缓存不能改变语义**：`latest` 去重、过滤、排序、分页与未缓存时一致（`test/data_access_cache.test.js` 冷/热对比）；manifest 损坏时 fail-closed，不静默重建。

### 4.3 TTL 建议矩阵（以 `config/realtime_policy.json` 与 `src/service.js` 的 `DEFAULT_TTL_MS` 为准）

| 数据类别 | 例子 | 内存 TTL（L3/L4） | stale 窗口 | SWR | 说明 |
|---|---|---|---|---|---|
| 高频快照/盘口类 | `aShareSpot`、`quote`、`sector`、`minute`、`etfSpot`、`convertibleBond`、`boardIndex`、`limitUp/Down`、`brokenBoard`、`strongPool` | 15–60 s（`aShareSpot` 60 s，上游冷取约 12–14 s） | 2–10 min | `aShareSpot` 开；其余关 | TTL 不应小于上游冷取耗时，否则缓存形同虚设；盘中短、非交易时段可接受旧快照（带时间戳） |
| 资金流/分钟聚合 | `fundFlow`（30 s）、`fundFlowMinute`/`fundFlowBatch`（15–30 s）、`bigOrder*`（15–60 s） | 15–60 s | 2–10 min | `fundFlow` 开 | 与下游轮询节拍对齐（如 15 s 轮询 → TTL 15–30 s） |
| 低频日频/榜单 | `lhb*`、`announcement`、`news`、`suspension`、`technical`、`indexConstituent`、`kline` | 60 s–5 min（`kline` 60 s + SWR；`finance` 300 s） | 5–15 min（`kline` 10 min） | `kline` 开 | 收盘后数据不再变，可延长 TTL；SWR 用于 320 根大响应 |
| 静态/低频变动 | `companyProfile`（固定字段 30 天）、`tradeCalendar`、`indexMembership`、`valuation`、`dividend`、`shareholders*` | 5 min | 15 min | 否 | `companyProfile` 仅 `code/founded_date/listed_date` 且主源成功、非降级、值为非空字符串时写长期固定键 |
| 日更/报告类 | `blockTrade`、`earningsReport`、`marginSummary`、`northboundFlow`、`disclosureSchedule`、`marginTrading`、`institutionalResearch*`、`restrictedRelease` | 1 h | 2 h | 否 | 按上游发布节奏 |
| 跨日/长尾 | `usKline`（10 min/24 h）、`futuresKline`（5 min/30 min） | 按策略 | 30 min–24 h | 否 | 注意不同市场交易时段 |
| provider 响应（L2） | `quote` 60 s、`kline` 6 h、`macro`/`finance` 24 h、`companyProfile` 7 d 等 | 文件 TTL | — | 同 key 在途合并 | 由 `DEFAULT_TTL_MS` 定义；应定期与实时策略表对齐，避免同一能力两套 TTL 漂移 |

> 调参原则：`TTL ≥ 上游冷取耗时`（否则每次轮询都回源）；`stale_ms ≥ 2×TTL` 且需与下游可接受陈旧度一致；重响应能力（全市场/320 根日线）优先开 SWR；所有降级必须显式标记，不能把过期数据伪装成 fresh。
>
> 注：`config/realtime_policy.json` 中 `blockTrade` 键重复出现两次（值相同，JSON 解析取后者）；建议清理重复键并加配置校验，避免后续编辑歧义。

### 4.4 容量与淘汰治理（重点）

- **现状**：L3 仅按条数（512）淘汰、按字节无上限；L4 与 L2 只有 TTL 逻辑失效，没有物理清理与容量上限。实测 `.cache/realtime` 428.21 MiB 中 405.33 MiB 已无任何命中价值（超过 `staleUntil`），且 `kline` 占 377.18 MiB——每个不同 `code|count|period` 参数都生成一个约 4.66 MB 的文件。
- **目标策略**：
  1. **TTL-GC（每日/周期或按写入节流）**：删除 `now > staleUntil + grace` 的 L4 文件；删除非当前 namespace 哈希的孤儿文件；L2 删除 TTL 已过文件。只操作 `.cache/realtime`、`.cache/provider`，**不触碰 `data/`、`logs/`、`logs/api_keys.json`**。
  2. **容量上限 + LRU**：L4 目录设置上限（如 `ACADEMIC_REALTIME_CACHE_MAX_BYTES=1GiB` 或卷容量 5%），超限时按 `storedAt` 从旧到新淘汰（先淘汰已过期，再淘汰最旧）；L2 同理。
  3. **单 worker 内存字节预算**：L3 增加 `max_bytes`（建议 64–128 MiB），按字节 LRU 淘汰，防止大响应能力（kline/aShareSpot/批量快照）导致堆膨胀。
  4. **降低大对象写入**：对超大响应能力按需开启 SWR 但缩短 stale；或把 `kline` 320 行这类响应压缩（见 §3.3 P1）；不同 `code` 的热点集合应受控（下游只轮询固定股池）。
  5. **可观测**：每次 GC 记录 `scanned/removed_files/removed_bytes/remaining_bytes/remaining_files`（日志，不含敏感信息），纳入运维巡检。
- **临时缓解（需计划内窗口）**：停服或维护窗口内清理 `.cache/realtime` 中已过期文件（或整个 `.cache/realtime`，派生缓存会自动重建）；不要删除 `data/`、`logs/api_keys.json`、`logs/api_quota.jsonl`。历史镜像如需最新数据请 `pull --incremental` 而不是删除。

## 5. 大并发架构策略

### 5.1 请求链路与控制点

```
客户端（keep-alive、有界并发、重试尊重 Retry-After）
  → [可选] 反向代理/TLS/ACL（仅非回环部署）
  → Node cluster workers（--workers N，共享回环端口）
      1) 每 worker IpRateLimiter：单 IP 滑动窗口，limit=floor(配置/worker 数)
      2) requireAuth：统一 API Key（sha256 存储、timingSafeEqual）或静态 token；可选 IP 白名单
      3) DailyQuota：按主体每日额度（logs/api_quota.jsonl，增量同步）
      4) 路由：归档 L1 缓存 / 实时网关 / 批量 / 导出
      5) 实时网关：singleflight → 上游信号量(4) + 有界队列(64, 15s) → 503 Retry-After:1
      6) 上游 bridge：串行队列、最小间隔、限流冷却、在途合并、每日预算；不重试不绕过
```

### 5.2 Worker 与资源规划

- **历史查询 CPU 型**：`workers ≈ min(物理核数, 8)`（本机 6 核 12 线程，建议 4–6；从 4 起步压测后调整）。每 worker 独立持有归档视图（当前 +7.1 MiB 堆/约 10k 条）与查询缓存；内存预算 ≈ `workers × (归档视图堆 + 实时内存缓存字节上限 + Node 基础 RSS)`。当前 Node 基础 RSS 约 100 MiB 量级。
- **实时查询上游型**：上游并发上限是每 worker 独立的（`max_concurrency=4`、队列 64）；worker 越多总上游并发越高，可能触碰上游限流。策略：实时为主时可减少 worker（1–2）或依靠 L4 共享磁盘让多 worker 共享一份快照（leader 唯一回源）；高并发 TTL 内命中主要消耗 CPU 序列化大响应，`aShareSpot` 等大响应可考虑在网关层做 gzip。
- **混合部署**：历史与实时使用同一进程时，实时大响应的序列化会占用事件循环；压力大时可按端口拆两个实例（同一数据目录/同一缓存目录即可，归档只读、缓存有锁）——属于 P3 运维选项。
- **超时参数**（服务端默认，可由环境变量覆盖）：`requestTimeout=30 s`、`headersTimeout=10 s`、`keepAliveTimeout=5 s`、`maxRequestsPerSocket=1000`。客户端超时建议 ≥ 实时冷取上限（如 `quote` 冷取数秒、`aShareSpot` 约 12–14 s）并区分 429/503/502 重试策略。

### 5.3 限流、额度与降级语义

| 信号 | 触发 | 响应 | 客户端应对 |
|---|---|---|---|
| `429 RATE_LIMITED` | 单 IP 滚动 60 s 超限 | 带 `Retry-After`、`retry_after_ms`、窗口信息 | 退避重试（尊重 Retry-After，带抖动）；合并请求/批量；申请提高配置 |
| `429 DAILY_QUOTA_EXCEEDED` | 主体当日额度用尽 | `Retry-After` 到 UTC 日界 | 停止当日批量任务或调整额度；不要循环重试 |
| `503 REALTIME_BUSY` | 上游信号量满且队列满/排队超 15 s | `Retry-After: 1` | 退避重试或读取 `meta.stale` 可用快照；降低轮询频率 |
| `502 REALTIME_UPSTREAM_FAILED` | 所有候选源失败且无可用 stale | `details.upstream_error/attempts` | 告警；不要绕过上游限流；稍后重试 |
| `meta.cache="stale"` / `stale_while_revalidate` | 上游失败或 SWR 后台刷新中 | 200，但显式 `stale=true`、`age_ms`、`upstream_error`（若失败） | 展示数据时效；不要把 stale 当 fresh |
| `400 REALTIME_NOT_SUPPORTED` | 能力未列入实时策略 | 提示改走 `/api/v1/archive/{capability}` | 走历史归档 |

### 5.4 批量与导出

- 批量：每项 `mode=archive|realtime`；重复项只执行一次并共享结果；单项失败不影响其他项（`failed` 计数）；总响应 >4 MiB 时超出项返回 `RESULT_TOO_LARGE` 并建议拆批。批量端点内部并发 4，且同步归档查询之间会 `setImmediate` 让出事件循环。
- 导出：`limit/offset` 不生效，导出当前筛选下所有匹配记录；>200,000 行截断（`X-Export-Truncated: true`）；响应 `Cache-Control: no-store`；JSONL 适合脚本逐行解析，CSV 的 `params/value` 为 JSON 字符串。

### 5.5 压测方法与容量换算

- 可复现脚本：`reports/evidence/query-bench-20261224.cjs`（只读、临时端口、无日志/无限流；结果写 `reports/evidence/query-bench-20261224.json`）。正式容量验收应使用与生产一致的鉴权、调用日志、限流配置和真实 worker 数。
- 换算：所需并发 ≈ 目标 rps × 平均延迟(s)（Little 定律）。例：目标 1,000 rps、p99 预算 0.5 s → 约 500 个在途请求，需多 worker 或客户端连接池 ≥ 该在途量级；当前单 worker 全能力约 565 rps 饱和，4 worker 历史实测约 402 rps（含鉴权/日志，环境不同）。
- 不要只看 rps：同时观察 p99、事件循环延迟、429/503 比例、上游 `active/queued/rejected_busy`、缓存命中率与目录占用。

### 5.6 监控与告警建议

| 指标 | 来源 | 建议告警 |
|---|---|---|
| 实时 `requests/hits/misses/coalesced/stale_hits/swr_served/shared_hits/shared_waits/shared_wait_timeouts/upstream_ok/upstream_fail/rejected_busy/active_upstream/queued` | `RealtimeGateway.statsSnapshot()`（需 P1 暴露） | 命中率下降、`rejected_busy` 持续增长、`upstream_fail` 增长、队列长期非空 |
| 归档冷建耗时 / 视图堆 / 查询缓存命中 | 需 P1 增加计数 | 冷建 > 200 ms 或堆持续增长 → 评估 P2 索引/字节预算 |
| 进程 RSS/heap、event loop lag | Node `process.memoryUsage()` / `perf_hooks` | RSS 超预算 80%、lag 持续 > 50 ms |
| 缓存目录 files/bytes/expired_bytes | 扫描脚本/运维巡检（本次只读扫描） | 任一缓存目录超容量上限、过期字节占比 > 50% 持续数小时 |
| HTTP 429/503/502 比例、p95/p99 | 调用日志 `logs/api_calls.jsonl`（不含凭据） | 5xx > 1%、429 突增、p99 超 SLO |
| 数据完整性 | `node tools/academic_data_ops.js check --json` | `ok!=true` 或 errors>0 立即处理并保留证据 |
| 每日额度使用率 | `logs/api_quota.jsonl` / 响应头 | 超过 80% 提醒 |

## 6. 历史数据持久化策略

### 6.1 事实来源与写入纪律

- **事实来源（system of record）**：`data/<capability>/*.jsonl` 与 `data/manifest.json`。每条记录含 `schema_version / capability / key / source / authorization / authorization_ref / data_status / archived_at / batch_id / params / value`（v2；legacy 53 条缺省字段按原样保留，不算损坏）。
- **写入路径**：只通过 `node tools/academic_data_ops.js aggregate …` 或 `Aggregator` / `LocalArchive`。流程：按来源/策略取数 → 冲突检测（`conflicts` 显式暴露，不静默覆盖）→ 信封校验 → 追加 JSONL → 原子重写 manifest。**禁止手改 `data/` 任何文件**；发现损坏/缺文件/计数不一致时保留证据、报告，不伪造数字、不静默删记录。
- **append-only 语义**：同一 `source+key` 的重复追加是快照（`warnings` 提示非错误）；默认 `latest=true` 读取每个 `source+key` 的最新快照，`latest=false` 取全部历史。
- **多源与许可**：`open-licensed` 必须有非空 `authorization_ref` 指向项目内许可文件；`synthetic` 保持 `data_status="sample"` 与免责声明；不得把样例说成真实行情/财报/新闻。冲突必须显式保留。
- **写入后动作**：`check --json` 验证（errors=0）；查询侧由 manifest 指纹自动失效并重建视图，无需手工清缓存；建议聚合后立即发一次预热查询。

### 6.2 派生副本与离线持久化

| 形式 | 用途 | 生成/更新 | 完整性 | 说明 |
|---|---|---|---|---|
| 归档原文件 `data/` | 事实来源、审计、重建一切派生数据 | 仅受控聚合 | `check`（manifest vs 文件、JSON 合法、授权引用） | 需备份；不可手改 |
| 历史镜像 `.cache/history-mirror` | 下游/离线进程高并发内存读（零上游） | `node tools/history_mirror.js pull --out <dir> --all [--incremental]` | `verify`：文件存在、bytes/rows/sha256、JSON 合法；损坏 fail-closed | `--incremental` 按能力目录指纹（`total_records/last_archived_at`）只重下变化能力；`latest=false` 可保留全部快照；不含 API Key |
| 导出文件（用户自存） | 研究脚本/表格工具离线分析 | `/api/v1/archive/export?format=jsonl\|csv`、8766 `/api/archive/export` | `X-Export-Rows`/`X-Export-Truncated`；记录自带来源与许可字段 | 导出是时点快照，后续聚合后需重新导出 |
| 窗口累积旁路 `.cache/accumulation` | 上游只给滚动窗口的能力在两次聚合之间保留更早历史 | 取数成功时合并 | 行去重；裁剪策略 | **不是归档**；要长期保存必须用受控 `aggregate` 写入 `data/`；不要把它当 archive 校验 |
| provider 缓存 / 实时共享缓存 | 性能加速 | 自动 | 读取时结构/TTL 校验；失败降级 | 全部可丢可重建 |

### 6.3 备份、恢复与保留

- **备份对象**：`data/`（必须）、`config/`（来源清单、策略）、`licenses/`（许可原文）、`docs/`（如与数据口径绑定）；**不要备份** `.cache/`（可重建）与 `logs/api_keys.json`/凭据类文件到不安全位置；备份介质应符合同样的许可约束（不得公开/再分发未授权数据）。
- **建议节奏**：每日一次 `data/` 全量或增量快照 + 每次大型聚合后；保留 ≥7 个日版本 + 每月归档；每季度做一次恢复演练：恢复至临时目录 → `node tools/academic_data_ops.js check --data-dir <restore> --json` → 对比 manifest 记录数与关键能力抽样 → 用临时 `--data-dir` 启动 API 抽查查询。
- **保留**：append-only 快照默认全部保留（研究可复现性）；如需压缩/去重/删除旧快照属于用户决策，必须先确认范围并留存导出备份；不得静默删除。
- **增长估算**：当前 9,907 条 / 5.43 MiB（均值约 0.57 KB/条，宏观类文件最大 1.8 MiB/文件）。容量 ≈ `日增记录数 × 均值 × 保留天数 × (1+索引/开销)`。触发评估读模型的阈值见 §3.3（约 50 万条 / 200 MB，或查询 p99 超 SLO）。
- **重建演练**：清空 `.cache/realtime`、`.cache/provider` 后服务应自动回到正常（回源/重建）；删除 `.cache/history-mirror` 后执行 `pull --all` + `verify` 恢复；归档损坏时 `LocalArchive` fail-closed，应停止写入并保留现场，由人确认修复/恢复方案，绝不绕过 manifest 重建。

### 6.4 数据质量门禁（纳入每次变更/发布）

1. `node tools/academic_data_ops.js check --json` → `ok=true`、`errors=0`；warnings 仅允许已知 append-only 重复快照提示。
2. `npm test`（代码变更时）、`npm run api:docs:check`、`npm run data:docs:check` 通过。
3. 归档写入后查询侧自动失效并重建（`test/data_access_cache.test.js` 覆盖冷/热一致与追加失效）。
4. 定期复核 `legacy_records` 比例、`authorization_ref` 引用完整性与许可文件是否存在。

## 7. 分阶段路线图与验收

| 阶段 | 内容 | 状态 | 验收标准 |
|---|---|---|---|
| **P0 已完成** | 归档视图 + 查询结果缓存；provider 缓存 + singleflight；实时网关 TTL/LRU/singleflight/信号量+队列/stale/SWR；跨 worker 共享磁盘缓存；cluster workers；单 IP 限流 + 每日额度；批量；导出；历史镜像；累积旁路裁剪 | 已落地（对应测试见 §8） | `check` ok；缓存/限流/镜像/并发单测通过；历史基线见 §2.2 |
| **P1 已完成（2026-12-24 实施）** | ① 共享实时缓存 TTL-GC + 目录容量上限；② 暴露实时/缓存指标（`GET /api/v1/metrics`）；③ 响应 gzip；④ 运维配置：8787 已切 `--workers 4` + `--rate-limit-per-minute 60000`；⑤ 清理 `realtime_policy.json` 重复键 | **已落地**（详见 §10 与 `docs/api/concurrency-strategy.md` 第 11 阶段补充） | 过期缓存已被自动回收（428.21 MiB → 实时目录稳定在数 MiB 量级）；指标可观测；gzip 后体积降至 6.7%–15.7%；4 worker 在线 |
| **P2（部分提前完成）** | 实时内存缓存字节预算；归档 ≥50 万条/查询超阈时引入 SQLite/DuckDB 派生读模型（双跑一致）；导出流式化 + keyset 游标；ETag/304；provider 缓存 GC；预计算 facets/latest 表 | DuckDB 读模型与 provider 缓存 GC 已完成；字节预算/流式导出/ETag 仍规划 | 全量/过滤查询 p99 回 SLO；200k 行导出峰值 RSS 增量 < 50 MB；ETag 二次请求 304；双跑结果逐条一致 |
| **P3（规模化/可选）** | 历史与实时拆分实例/端口；跨主机只读副本（派生读模型放本地 NVMe）；导出任务队列；容量自动扩缩 | 规划（需部署决策） | 持续压测达标；故障切换/降级演练通过；许可与审计复核通过 |

**持续复盘**：每次发布或数据量级翻倍后重跑基准（§5.5）与只读缓存扫描，更新 §2 数字；SLO 不达标时按“先缓存/配置 → 再索引/读模型 → 最后拆分实例”的顺序处理。

## 8. 验证记录（2026-12-24）

| 检查 | 命令 | 结果 |
|---|---|---|
| 归档状态 | `node tools/academic_data_ops.js status --json` | `archive.capabilities=100`、`total_records=9907`、`version=2`、`record_schema=2`；聚合日志 190 条、0 非法行 |
| 归档完整性 | `node tools/academic_data_ops.js check --json` | exit 0，`ok=true`，`errors=0`，`warnings=2722`（重复快照提示）；`files=127`，`manifest_records=parsed_records=9907`，`schema_v2=9854`，`legacy=53`，`duplicate_snapshots=2722` |
| 本机查询基准 | `node "$env:TEMP/query_bench_20261224.cjs"`（副本 `reports/evidence/query-bench-20261224.cjs`） | 结果见 `reports/evidence/query-bench-20261224.json` 与 §2.2；全部 0 失败 |
| 缓存目录只读扫描 | 扫描 `.cache/realtime` 的 `expiresAt`/`staleUntil` 与 `.cache` 各子目录体积 | `.cache/realtime` 6,332 文件 / 428.21 MiB；expired 6,088 / 405.33 MiB；fresh 26 / 2.18 MiB；stale 218 / 20.71 MiB；kline 6,120 / 377.18 MiB；`.cache` 合计 446.7 MiB |
| 运行进程 | `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` | 8787 PID 18236 `api/server.js --require-key --port 8787`（单进程）；8008 为 D:\dsh 看板进程 |
| 相关单测（缓存/并发） | `node --env-file-if-exists=.env.test --test test/data_access_cache.test.js test/realtime_gateway.test.js test/realtime_swr.test.js test/shared_cache.test.js test/history_mirror.test.js test/ip_rate_limiter.test.js test/daily_quota.test.js` | exit 0：**31 tests / 31 pass / 0 fail**（耗时约 0.67 s） |
| API/数据文档一致性 | `npm run api:docs:check`、`npm run data:docs:check` | 均 exit 0（OpenAPI 与数据字典与代码一致） |
| 归档未被本次操作改变 | 复查 `node tools/academic_data_ops.js check --json` | exit 0，`ok=true`，`errors=0`，`parsed_records=9907`（与开工体检一致） |

> 本轮未修改 `data/` 归档、未修改生产代码与配置、未重启 8787；仅新增本策略文档、文档索引链接与 `reports/evidence/` 基准证据。基准脚本运行在临时端口、临时 keys/quota 文件、`--no-call-log` 等价配置下，不写 `data/` 与 `logs/`。

## 9. 合规与风险边界

- 只接受 `synthetic` 与 `open-licensed`；不抓取未授权源、不绕过验证码/登录/限流/访问控制；不宣称交易所或 L2 官方授权。缓存/镜像/导出数据同受原许可约束（仅本地学术研究、不得公开或再分发）。
- 服务只读：API/MCP 无聚合/写入/删除工具；默认只监听回环；非回环需显式开关 + API Key + 反向代理/TLS/ACL；凭据不写入文件、日志、报告或终端回显（基准与扫描均不读取 Key 文件）。
- 缓存只作加速：事实来源永远是 `data/`；manifest 损坏 fail-closed；stale 必须显式标记；不得用缓存绕过许可或访问控制。
- 主要风险与缓解：

| 风险 | 现状/证据 | 缓解 |
|---|---|---|
| 共享缓存磁盘无限增长 | 428.21 MiB，94.7% 已过期，无 GC | P1 TTL-GC + 容量上限 + 监控告警 |
| 单 worker 内存被大响应撑高 | 512 条上限按条数，`kline` 约 4.66 MB/条 | P2 字节预算；控制热点 `code` 集合 |
| 默认限流与“大并发”目标冲突 | 600 次/分/IP ≈ 10 rps | 按部署提高限流、批量端点、多客户端/IP 白名单 |
| 单进程部署成为瓶颈 | 在线 8787 未带 `--workers` | 计划内切 `--workers 4` 并压测验收 |
| 数据量增长后全量过滤变慢 | 9.9k 条冷建 65 ms；线性增长 | P2 索引/列存读模型，阈值触发 |
| 归档损坏/误删 | fail-closed；本轮 errors=0 | 备份演练；只经受控聚合写入；不手改 `data/` |
| 权限/许可越界 | 实时仅 open-licensed；缓存隔离 authorization | 保持鉴权、许可校验与审计；缓存目录不公开 |

## 10. 2026-12-24 目标轮落地记录（P1 + DuckDB 读模型）

本节记录策略落地后的实际状态与验证；所有数字来自本轮实际命令/只读扫描，未修改 `data/` 归档。

### 10.1 ① 共享缓存 TTL-GC 与容量上限（已落地）

| 项 | 实现 |
|---|---|
| 模块 | `src/cache_gc.js`：`scanRealtimeCache/scanProviderCache`（只读统计）、`sweepRealtimeCache/sweepProviderCache`（TTL-GC + 命名空间孤儿 + 容量 LRU + 过期锁/临时文件清理）、`maybeSweepProviderCache`（写后节流）。只读文件头部提取过期时间，避免反序列化 4.6 MB 级大文件 |
| 实时共享缓存 | `RealtimeGateway` 构造时按 `config/realtime_policy.json` 的 `cache.gc_interval_ms=300000`、`max_disk_bytes=1073741824`、`gc_grace_ms=600000` 启动后台 GC（unref 定时器，启动后约 2 s 首扫）；`sweepSharedCache()` 可手工触发；`statsSnapshot()` 增加 `gc_runs/gc_removed_bytes/gc_removed_files/last_gc` 与 `cache{...}`；`close()` 停定时器。淘汰顺序：损坏/孤儿 → `now > staleUntil + grace` → 超容量按 `storedAt` 最旧优先；锁目录仅删除超过 `max(4×sharedLockStaleMs, 5min)` 的陈旧目录 |
| provider 缓存 | `FileCache.write` 成功后按 `ACADEMIC_CACHE_GC_INTERVAL_MS`（默认 600000）节流触发 `sweepProviderCache`：TTL 过期即删、容量上限 `ACADEMIC_PROVIDER_CACHE_MAX_BYTES`（默认 512 MiB）、按 `expiresAt` 先到期先淘汰 |
| CLI | `node tools/cache_gc.js status [--json]`、`run [--dry-run] [--json]`（可覆盖 `--max-realtime-bytes/--max-provider-bytes/--grace-ms`）；`package.json` 增加 `cache:gc` / `cache:status` |
| 实测效果 | 开工前 `.cache/realtime` 6,332 文件 / 428.21 MiB（其中 6,088 个 / 405.33 MiB 已过 stale 窗口）、`.cache/provider` 110 文件 / 2.22 MiB、`.cache` 合计 6,434 文件 / 446.7 MiB。重启 8787 后新网关首扫自动回收旧命名空间/过期文件；再次手工 `cache_gc.js run` 结果：realtime 47 文件 / 3.87 MiB（fresh 40 / stale 7 / expired 0）、provider 9 文件 / 174 KB（该次删除 3 个过期文件共 5,086 字节）；`.cache` 合计约 20.6 MiB（accumulation 0 + history-mirror 3.82 + provider 0.17 + readmodel 12.76 + realtime 3.87）。证据：`reports/evidence/cache-before-20261224.json`、`cache-gc-run-20261224.json`、`cache-status-after-20261224.json` |
| 测试 | `test/cache_gc.test.js` 4 项：TTL/孤儿/损坏/陈旧锁与临时文件清理且不误删 fresh、grace 窗口保留、容量最旧淘汰、provider TTL+容量+节流、网关 `sweepSharedCache` 与 `statsSnapshot` 上报 |

### 10.2 ② 8787 切 4 worker + 限流调整（已生效）

- 停掉原单进程 PID 18236（命令行无 `--workers`），以新参数启动：`node api/server.js --require-key --port 8787 --workers 4 --rate-limit-per-minute 60000`。
- 验证：`127.0.0.1:8787` 监听正常，`/api/v1/health` → `ok=true, capabilities=127, version=0.4.0`；主进程 PID 9784 下 4 个 worker 子进程（13812 / 2316 / 10808 / 6228）；`logs/api_calls.jsonl` 可见重启后真实请求（`GET /api/v1/realtime/kline` 200）继续被服务。
- 限流：配置 60000 次/分钟/IP；4 worker 时每 worker `floor(60000/4)=15000` 次/分钟/IP（聚合预算 ≈ 60000/分钟）；每日额度仍为默认 100,000/主体/日（`ACADEMIC_API_DAILY_QUOTA` 可调）。仍只监听 `127.0.0.1`，`--require-key` 保持强制；沿用 `logs/api_keys.json`（未改动、未读取明文）。

### 10.3 ③ 观测指标与响应压缩（已落地）

- **`GET /api/v1/metrics`**（`api/server.js`；OpenAPI `getMetrics` 已生成）：需要鉴权，但**不计入**每 IP 限流与每日额度；每 worker 独立计数。内容：`process`（pid/worker_id/workers_configured/uptime/rss/heap）、`http`（requests_total/status_counts/rate_limited/quota_exceeded/auth_failed/gzip_responses）、`rate_limit`（configured/effective/window/tracked_ips/allowed_total/limited_total）、`quota`、`realtime`（`RealtimeGateway.statsSnapshot()`，含 GC 信息）、`archive`（view_builds/view_reuses/capability_loads/capability_load_ms/query_cache_hits/misses）、`read_model`（hits/cache_hits/misses/stale/errors/last_query_ms）、`cache.realtime` / `cache.provider`（只读扫描 files/bytes/fresh/stale/expired/corrupt/lock_dirs/tmp_files）。
  - `src/ip_rate_limiter.js` 增加 `allowed_total/limited_total/tracked_ips` 计数；`src/data_access.js` 增加归档视图/查询缓存计数 `getArchiveMetrics()`；HTTP 层记录状态码分布与 429/额度/鉴权失败计数。
- **gzip**：`api/server.js` 的 `sendBody` 对 ≥1 KiB 的 JSON（含 archive/batch/metrics/MCP/openapi）与导出（JSONL/CSV）响应，在请求 `Accept-Encoding` 含 gzip 时返回 `Content-Encoding: gzip` + `Vary: Accept-Encoding`（`Content-Length` 为压缩后字节数）；<1 KiB 如 health 不压缩；压缩失败退回 identity。实测（`reports/evidence/gzip-bench-20261224.json`）：

| 响应 | 原始字节 | gzip 字节 | 比例 | 单请求耗时 plain → gzip |
|---|---|---|---|---|
| `/api/v1/archive?latest=true&limit=100` | 97,273 | 13,449 | 13.8% | 3.17 → 3.44 ms |
| `/api/v1/archive/quote?latest=true&limit=100` | 41,343 | 6,497 | 15.7% | 1.75 → 2.26 ms |
| `/api/v1/archive/export?latest=false&format=jsonl` | 5,527,740 | 372,056 | 6.7% | 43.74 → 68.49 ms |
| `/api/v1/archive/export?latest=false&format=csv` | 4,288,885 | 356,967 | 8.3% | 54.11 → 106.61 ms |

- 测试：`test/http_gzip_metrics.test.js` 3 项（gzip 压缩/解压一致、小响应不压缩、metrics 字段/鉴权/不计额度与限流/429 与 503 计数）。

### 10.4 ④ DuckDB 派生读模型（已引入并接入查询路径）

| 项 | 实现 |
|---|---|
| 依赖 | `@duckdb/node-api@2.0.1-r.2`（MIT；`package.json` dependencies + `package-lock.json` 锁定；原生绑定 `@duckdb/node-bindings-win32-x64` 等按平台可选安装；缺失时自动回退 JSONL） |
| 模块 | `src/read_model.js`：`buildReadModel()` 读取 `data/`（LocalArchive 只读）生成版本化 DuckDB 文件与 `current.json` 指针；`queryReadModel()` 执行与 `queryArchive` 等价的 SQL；`modelStatus()`；`getReadModelMetrics()`；`ACADEMIC_READMODEL=off` 可关闭，`ACADEMIC_READ_MODEL_DIR` 可改模型目录 |
| 模型结构（v2） | `records`（全量快照行：capability/cap_rank/ord/rec_key/src/authz/dstatus/archived_at_text/search_text/record_json）、`latest_cap`（每能力内 source+key 最新）、`latest_all`（跨能力 source+key 最新，对应无 capability 过滤的 `latest=true`）、`cap_counts`（能力总行数）、`facets`（按能力范围预计算 + `__all__`）、`meta`；`record_json` 原样保存用于精确还原 items。当前模型：`readmodel-cf5ea6a594cc5161-v2.duckdb`，13,381,632 字节，9,907 行，100 个有记录能力 / 127 能力，位于 `.cache/readmodel/` |
| 语义等价 | 过滤（capability/source/data_status/authorization/q 的 search_text 与 JS 相同的拼接+lowercase）、latest 去重（archived_at 最大，其次全局 seq 即 cap_rank/ord 更大者）、排序（archived_at_text + cap_rank + ord，支持 asc/desc）、分页、facets、total/total_all、data_status 推导（none/单值/mixed）均与 `queryArchive` 对齐；命中时 `meta.read_model={engine:"duckdb",model,fingerprint,built_at,rows}` |
| 一致性与回退 | 仅当 `current.json` 的 manifest 指纹（`mtimeNs:size:ino`）与当前 `data/manifest.json` 一致且 `data_dir` 相同才使用；归档追加后指纹变化 → 自动回退 JSONL（`read_model.stale` 计数 +1），重新 `build` 后恢复 DuckDB 路径；读模型异常永不外抛（计入 `errors` 并回退） |
| 接入 | `queryArchiveAsync()`（`src/data_access.js`）：验证规则与同步 `queryArchive` 共用 `parseArchiveQuery`；`api/server.js` 的 `/api/v1/archive`、`/api/v1/archive/{capability}`、`/api/v1/archive/export` 改用异步入口；`src/query_batch.js` 归档项与 `mcp/server.js` 的 `query_archive` 同样走 `queryArchiveAsync`；`exportArchiveAsync` 分页复用读模型。`queryArchive`（同步 JSONL 视图）保留为回退与双跑基线 |
| 性能优化 | 构建期预去重（`latest_cap/latest_all`）避免查询时窗口排序；`cap_counts` 预计算 total_all；一次小查询得出 total+data_status；进程内结果缓存 LRU 128（键含指纹+构建时间）让热查询 ~0.4 ms；DuckDB 实例按模型文件缓存只读实例（最多 4 个版本），每查询短连接 |
| 运维 CLI | `node tools/read_model.js build [--force]`、`status`、`verify`（`--json` 可选；`package.json` 增加 `readmodel:build/status/verify`）。`verify` 对 11 个代表性查询 + 每个有记录能力的 3 个查询（latest/all-asc/offset）双跑对比 `items/total/total_all/facets/filters/archive/meta.data_status`，要求全部由 DuckDB 提供且完全一致 |
| 实测 | `build` → 9,907 行 / 13.38 MB；`verify` → **PASS checked=311 failures=0 fallbacks=0 duration_ms≈3.3 s**（临时模型目录验证同样 311/0/0）。未缓存唯一过滤（30 个不同查询键）：DuckDB 约 253.6 ms vs JSONL 视图约 343.7 ms；热查询（结果缓存）约 0.4 ms/次。HTTP 单进程（读模型路径，无日志/限流）：`archive/quote` 717/859/916 rps（并发 1/32/128，p99 2.24/58.23/297.88 ms）、全能力 452/464/454 rps（p99 7.29/96.79/567.71 ms）、`batch` 20 项 92/97.7/97.6 HTTP rps（语义约 1,840–1,954 查询/秒）。与 JSONL 视图热路径相比全能力吞吐略低（约 20%），换取更大数据量/更多唯一过滤键下的索引化 SQL 路径；当前 4 worker 仍远超建议 SLO。证据：`reports/evidence/query-bench-duckdb-20261224.json` |
| 测试 | `test/read_model.test.js` 2 项：构建/复用/状态、多组查询（过滤/latest/order/分页/空结果/offset 越界）与 sync 路径逐字段一致、JSONL/CSV 导出逐字节一致、非法参数同报错、`verify` 通过；归档追加后自动回退（stale 计数）并重建恢复 DuckDB 路径 |

### 10.5 本轮验证汇总

| 检查 | 结果 |
|---|---|
| `npm test`（含新增 `cache_gc.test.js`、`http_gzip_metrics.test.js`、`read_model.test.js`；`admin.test.js` 端点计数 12→13 并断言 metrics 端点） | exit 0：**502 tests / 502 pass / 0 fail** |
| `npm run api:docs:check`、`npm run data:docs:check` | 均 exit 0（OpenAPI 含 `GET /api/v1/metrics`） |
| `node tools/read_model.js verify` | PASS：311 查询 / 0 失败 / 0 回退 |
| `node tools/cache_gc.js status --json`（GC 后） | realtime 47 文件 / 3.87 MiB（expired 0）、provider 9 文件 / 174 KB（expired 0）、`.cache` 合计约 20.6 MiB |
| `node tools/academic_data_ops.js check --json` | exit 0、ok=true、errors=0（详见收尾复核输出；`data/` 未被本轮写入） |
| 8787 运行态 | PID 9784 主进程 + 4 worker；health ok；`--require-key --port 8787 --workers 4 --rate-limit-per-minute 60000`；仅回环监听 |

**后续可选**：实时内存缓存字节预算（P2）、导出流式化与 ETag（P2）、聚合后自动重建读模型（可在 `aggregate` 后调用 `node tools/read_model.js build` 或接入运维脚本）、为 `GET /api/v1/metrics` 增设多 worker 聚合视图（当前每 worker 独立，按 pid 汇总即可）。

## 11. 2026-12-24 后续增强（字节预算 / 流式导出 / ETag / 自动重建 / 多 worker 指标）

在第一轮提交 `5680c57` 之后继续落地并验证（同一日；`data/` 归档未改动）：

1. **实时内存缓存字节预算**：`config/realtime_policy.json` 的 `cache.max_bytes=134217728`（128 MiB；`0` 关闭）；`RealtimeGateway._putCache` 按条目序列化响应大小累计 `cacheBytes`，超字节预算或超 `max_entries` 时从最旧条目 LRU 淘汰；单条响应超过预算则不保留（本次仍正常返回）。`statsSnapshot()` 增 `cache_bytes/max_cache_bytes/cache_evictions`（`cache.max_bytes` 亦可见）。测试 `test/realtime_cache_bytes.test.js` 3 项。
2. **导出流式化**：`createExportStream()`（`src/data_access.js`）+ `beginStream()`（`api/server.js`）：先取第一页确定 `X-Export-Rows/X-Export-Truncated` 与响应头，再按 500 条/页由 async generator 分块写出（`Transfer-Encoding: chunked`、无 `Content-Length`、等待 `drain` 背压；支持 gzip 流式压缩）。流式输出与非流式 `exportArchive` 逐字节一致（JSONL/CSV/截断/空结果）；1,200 行多页测试通过。测试 `test/export_stream.test.js` 2 项。
3. **ETag / 304**：`GET /api/v1/archive` 与 `/api/v1/archive/{capability}` 返回弱 ETag（manifest 指纹 + 路径 + 查询参数）与 `Cache-Control: no-cache`；`If-None-Match` 匹配返回 304 空体；归档追加后旧 ETag 自动失效；gzip/identity 共用弱校验器。测试 `test/etag.test.js` 1 项。
4. **聚合后自动重建读模型**：`autoRebuildReadModel()` 接入 `runAggregate`（含 failover）与后台 all-sources 聚合；仅在确有成功写入时触发；默认对项目 `data/` 生效，非默认 dataDir 需显式 `modelDir`/`ACADEMIC_READ_MODEL_DIR`；`--no-readmodel-rebuild`、`readModel:false`、`ACADEMIC_READMODEL=off` 可关闭；fail-soft（失败不影响归档，结果 `read_model` 字段标注，查询自动回退 JSONL）。测试 `test/read_model_auto.test.js` 1 项。
5. **metrics 多 worker 聚合视图**：`GET /api/v1/metrics?aggregate=1`（cluster 且 workers>1 时默认）返回 `aggregate`（计数求和、共享缓存目录扫描取最大值、进程内实时缓存 `cache_entries_sum/cache_bytes_sum` 求和、`hit_rates` 命中率）+ `workers` 摘要数组 + `collection{expected_workers,collected_workers,complete}`；`?local=1` 仅本 worker。通过 primary IPC 协调收集（约 1.5 s 上限，缺 worker 不阻塞）。实测临时 2-worker cluster：`aggregate.workers=2`、`worker_ids=[2,1]`、`collection.complete=true`、8 次归档请求后 `aggregate.http.requests_total=10`、`archive.query_cache_hits=7/misses=1`、`archive_query_cache_hit_rate=0.875`，证据 `reports/evidence/metrics-cluster-20261224.json`。同时修复多 worker 下限流配置 0 被 `Math.max(1,0)` 变成每 worker 1 次/分钟的缺陷。测试 `test/metrics_aggregate.test.js` 2 项 + `http_gzip_metrics.test.js` 增 1 项。

**本轮验证**：`npm test` **512/512 通过**；`npm run api:docs` 重新生成 OpenAPI/能力文档，`api:docs:check`、`data:docs:check` exit 0；`node tools/read_model.js verify` 保持 PASS（模型指纹仍与归档一致）；8787 重新加载新代码后 health 200、4 worker 在线。更详细记录见 `docs/api/concurrency-strategy.md` 第 12 阶段补充与 `docs/api/http-api.md`。

*仅为学术研究数据整理，不构成投资建议。*
