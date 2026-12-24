# 历史 / 实时查询并发策略与历史数据本地下载（2026-12-19）

本项目把「查历史（本地归档）」与「查实时（开放许可上游最新快照）」拆成两条独立路径，分别采用不同的并发与降级策略：历史查询是 CPU/IO 型的本地只读访问（缓存 + 多进程）；实时查询是延迟/限流型的上游访问（短 TTL 缓存 + 在途合并 + 上游并发上限 + stale 降级）。

> 本文按时间记录各项能力的落地过程；面向容量规划、缓存治理与验收指标的汇总策略见 [数据查询效率优化与缓存策略（大并发 + 历史持久化）](../query-efficiency-cache-strategy.md)（2026-12-24）。

| 维度 | 历史数据（本地归档） | 实时数据（开放许可上游） |
|---|---|---|
| 入口 | `GET /api/v1/archive`、`/api/v1/archive/{capability}`、`/api/v1/archive/export` | `GET /api/v1/realtime/{capability}` |
| 数据来源 | 本地 `data/<capability>/*.jsonl` + `manifest.json`（append-only） | 已启用且 `open-licensed` 的 provider；按 `config/source_policy.json` `order` 自动切换；**不使用 synthetic** |
| 是否写归档 | 否（只读） | 否（只读、不写归档） |
| 缓存 | 按 `manifest.json` 指纹 `mtimeNs:size:ino` 失效的进程内只读视图；聚合追加后下一次查询自动重建 | 按能力配置的短 TTL 内存缓存（`config/realtime_policy.json` 的 `ttl_ms`，多数 3–60 秒） |
| 并发扩展 | Node `cluster` 多 worker 共享回环端口（`--workers N`，默认 1；当前在线服务用 4）+ 缓存 | 每 worker：`upstream.max_concurrency` 信号量 + `queue_limit` 有界等待队列 + `queue_timeout_ms`；超出返回 503 `REALTIME_BUSY`（带 `Retry-After: 1`） |
| 相同请求合并 | 无（缓存命中后为内存过滤/排序，成本低） | 同 `(capability, 合并默认值后的 params)` 在途合并（singleflight），并发相同请求只触发一次上游调用 |
| 失败处理 | 本地 manifest 损坏 fail-closed（抛错，不静默重建） | 先尝试候选源自动切换；全部失败时在 `stale_ms` 窗口内返回最近一次成功快照（`meta.cache="stale"`, `meta.stale=true`, `meta.upstream_error`）；超出窗口 502 `REALTIME_UPSTREAM_FAILED` |
| 数据形态 | `archive` 查询结果（`items`、`facets`、`total` 等） | `mode="realtime"` 信封：`source`、`provider`、`data`、`meta`（`fetched_at/expires_at/ttl_ms/stale_ms/cache/coalesced/fallback_used/attempts` 等） |
| 本地下载 | `GET /api/v1/archive/export?format=jsonl\|csv`；8766 `GET /api/archive/export`（管理员会话或 API Key）；后台「归档数据」页「下载当前筛选（JSONL）」 | 不提供下载；实时数据随上游变化，如需留存请走受控聚合流程（`tools/academic_data_ops.js aggregate`，不在本 API 内） |

## 1. 历史数据并发策略

- **只读视图缓存**（`src/data_access.js`）：`queryArchive` / `sourceBreakdown` / `exportArchive` 共享 `getArchiveView(dataDir)`；以 manifest 的 `stat` 指纹（`mtimeNs:size:ino`，bigint）判断是否重建。`LocalArchive.append` 先写 JSONL 再原子重写 manifest，故指纹变化可靠触发下一次查询重建缓存；`clearArchiveCache()` 可手工清空（测试/运维）。
- **查询语义不变**：过滤（`capability/source/data_status/authorization/q`）、`latest` 去重（默认 `true`）、`order`、`limit`（1–500）/`offset` 均与缓存前一致；`test/data_access_cache.test.js` 对比冷/热缓存结果一致。
- **多进程**（`api/server.js --workers N`）：Node `cluster` fork N 个 worker 共享 `127.0.0.1:<port>`（仍只允许回环地址）；每个 worker 独立持有视图缓存，在 manifest 变更后各自重建。单 worker 行为与之前相同；默认 `1`，可用 `ACADEMIC_API_WORKERS` 或 `--workers` 指定（1–64）。
- **实测（本机 6 核 12 线程，只读，并发 1/32/128，均 0 失败；详见 `reports/api-key-concurrency-20261219.md`）**：
  - 8787 `--workers 4`：`/api/v1/archive/quote?latest=true&limit=100` 754/1230/1452 rps（128 并发 p99 159 ms）；全能力 `/api/v1/archive?latest=true&limit=100` 151/256/402 rps（128 并发 p99 516 ms；优化前单进程无缓存为 23.6/24.3/24.7 rps、p99 11.3 s）。
  - 8766 单进程后台（API Key）：`/api/archive?capability=quote&latest=true&limit=100` 761/1441/1711 rps（p99 127 ms）；全能力 141/167/173 rps（p99 766 ms）。
- **本地下载 / 导出**：见下文 §3。

## 2. 实时数据并发策略（`src/realtime_gateway.js`）

### 2.1 实时能力与策略配置

`config/realtime_policy.json`（新增）决定哪些能力开放实时查询、缓存时效与上游并发上限：

```json
{
  "version": 1,
  "cache": { "default_ttl_ms": 10000, "default_stale_ms": 300000, "max_entries": 512 },
  "upstream": { "max_concurrency": 4, "queue_limit": 64, "queue_timeout_ms": 15000 },
  "capabilities": {
    "aShareSpot": { "ttl_ms": 3000, "stale_ms": 300000, "params": { "code": "sh600519", "limit": 50 } },
    "sector": { "ttl_ms": 15000, "stale_ms": 300000 },
    "quote": { "ttl_ms": 15000, "stale_ms": 600000, "params": { "code": "sh600519", "limit": 5 } },
    "...": "etfSpot、etfThsSpot、hot、convertibleBond、boardIndex、limitUp、limitDown、brokenBoard、strongPool、marketActivity、minute、flash、indexConstituent"
  }
}
```

- 默认参数合并顺序：`DEFAULT_PARAMS[capability]` ← `realtime_policy.capabilities[cap].params` ← 本次请求查询参数（`limit`/`count` 必须为整数；数组/对象非法 400）。
- 每能力可配 `ttl_ms`、`stale_ms`、`params`，可选 `sources` 覆盖候选顺序；候选源优先取 `config/source_policy.json` 的 `order[capability]`，没有 `order` 时取已加载且声明了该能力的非 synthetic provider。
- 未列入 `capabilities` 的能力调用 `/api/v1/realtime/{capability}` 返回 400 `REALTIME_NOT_SUPPORTED`（历史数据请走 `/api/v1/archive/{capability}`）。

### 2.2 请求处理流程

1. 校验 capability 与参数；计算缓存键 `capability + 规范化后的 params`（键排序后 JSON）。
2. **TTL 命中**：`now < expiresAt` → 直接返回缓存响应，`meta.cache="hit"`、`cached=true`、`age_ms`、`expires_in_ms`；不占用上游槽位。
3. **在途合并（singleflight）**：同一缓存键已有请求在途 → 等待同一个 Promise，返回 `meta.cache="coalesced"`、`coalesced=true`；只触发一次上游调用。
4. **上游并发控制**：当前活跃上游调用 `< max_concurrency` 立即执行；否则进入等待队列（长度上限 `queue_limit`）。队列已满立即 503 `REALTIME_BUSY`；排队超过 `queue_timeout_ms` 也返回 503 `REALTIME_BUSY`（并带 `details.retry_after_ms=1000`，HTTP 响应头 `Retry-After: 1`）。
5. **取数**：调用 `SourceRouter.fetchWithFailover(capability, params, { sources })`，按 order 依次尝试已加载的 open-licensed provider；记录 `meta.attempts`（source/stage/ok/duration_ms/cached/authorization/rows/error_code/error_message）与 `meta.fallback_used`。
6. **成功**：写入缓存条目 `{ response, storedAt, expiresAt=now+ttl, staleUntil=now+stale }`；返回 `meta.cache="miss"`、`fetched_at`、`stored_at`、`expires_at`、`ttl_ms`、`stale_ms`、`data_status`、`authorization`、`disclaimer`。
7. **失败**：若存在缓存条目且 `now <= staleUntil` → 返回最近一次成功快照（`ok:true`、`meta.cache="stale"`、`meta.stale=true`、`meta.age_ms`、`meta.stale_expires_in_ms`、`meta.upstream_error={code,message,details}`，其中 details 含上游错误与 attempts）；否则抛出/返回 502 `REALTIME_UPSTREAM_FAILED`（或数据源不可用 503 `REALTIME_SOURCE_UNAVAILABLE`）。
8. **不重试、不绕过**：除 order 内的源自动切换外不做额外重试；不绕过上游限流/验证码/访问控制；AKShare bridge 自带的串行队列、最小间隔、限流冷却、在途合并与每日预算照常生效。

### 2.3 实测（2026-12-19，本机）

- 真实上游直取：`GET /api/v1/realtime/aShareSpot?code=sh600519&limit=5`（8787）→ HTTP 200，`source=akshare`，`authorization=open-licensed`，`rows=1`，`cache=miss`，上游耗时约 **12.1 s**（`akshare` 新浪 A 股全市场快照后按 code 过滤；上游耗时不属于本项目可控范围）。返回字段为实时快照（`fetched_at=2026-12-19T11:13:58.696Z`，`ticktime=15:34:58`），非交易所官方授权，仅供学术研究。
- `sector` 实时能力（TTL 15 s，上游约 1.7 s）在单 worker 临时实例（`127.0.0.1:8788`，`--no-call-log`）上的压测：

| 阶段 | 并发 / 请求数 | 结果 | 耗时 / 吞吐 | 延迟 |
|---|---|---|---|---|
| 冷启动（TTL 已过期） | 24 / 24（相同参数） | 24×200；**miss=1、coalesced=23**（仅 1 次上游调用） | wall 2.27 s（含首次加载 provider） | p50 2242 ms / p99 2259 ms |
| TTL 内热缓存 | 1 / 30 | 30×200；hit=30 | 1272 rps | p99 1.4 ms |
| TTL 内热缓存 | 32 / 320 | 320×200；hit=320 | 2114 rps | p99 27 ms |
| TTL 内热缓存 | 128 / 640 | 640×200；hit=640 | 2460 rps | p99 108 ms |
| TTL 过期（等待 16 s）后再冷启动 | 16 / 16（相同参数） | 16×200；**miss=1、coalesced=15**（上游刷新 1 次） | wall 1.72 s | p99 1715 ms |

- 单元测试（`test/realtime_gateway.test.js`，注入假 router、零网络）覆盖：TTL 命中/过期、singleflight（12 并发→1 次上游）、不同参数隔离、上游并发信号量（`max_concurrency=1` 时 `maxActive=1`）、队列满 503、排队超时 503、stale 窗口内降级、超窗 502、上游抛错、异常恢复、未知/未开放能力与非法参数、open-licensed 多源 failover 且 synthetic 永不被调用。

### 2.4 调优与限制

- **跨 worker 共享缓存（2026-12-20 起，CLI 默认开启）**：`api/server.js --workers N` 时，每个 worker 仍有进程内内存缓存、在途表与上游信号量；此外通过 `--realtime-cache-dir`（默认 `<project>/.cache/realtime`，可用 `--no-realtime-cache` 关闭）共享磁盘快照。刷新某 key 前先抢目录锁（`<hash>.json.lock`，带陈旧锁清理）：唯一 leader 回源成功后写共享文件，其它 worker 等待并复用（`meta.shared=true`/`shared_waited=true`）；`stale` 降级也会读取共享快照。实测（4 worker，`aShareSpot?limit=6000`，5582 行 / 3.61MB）：冷启动 24 并发全部 200，`cache` 计数为 `miss=1`、`coalesced=12`、`hit+shared+waited=2`、`coalesced+shared+waited=9`，即只有 1 次上游调用；TTL（15s）内热缓存 1/16/32 并发分别约 22/43/47 rps（p99 54/528/943 ms）。历史查询偏重吞吐时用 `--workers 4`；实时查询偏重合并上游调用时可减少 worker 数。
- **aShareSpot 全市场快照**：策略默认 `params={"limit":6000}`、`ttl_ms=15000`；上游 AKShare 新浪全市场快照约 12–14s，返回约 5582 行（`data.rows[].code` 带 sh/sz/bj 前缀，`volume` 股、`amount` 元）。用于 `D:\dsh`（8008 看板）的批量行情对接；单只查询仍可传 `code=sh600519`。
- **实时不是逐笔行情**：`aShareSpot` 为全市场快照后过滤；`quote`/`minute`/`limitUp` 等能力返回的是上游最新日线/快照/盘中池，具体以各能力 `data_status`、`fetched_at`、上游 `ticktime` 为准；上游在非交易时段返回最近交易日快照属正常。
- **stale 响应是显式降级**：`meta.stale=true` 与 `meta.upstream_error` 同时给出；不在 stale 窗口内不会用旧数据伪装成功；不写归档。
- **8766 后台不提供实时端点**：8766 为单进程管理后台 + API Key 只读数据面（归档/目录/文档/巡检快照/导出），实时查询走 8787。

## 3. 历史数据下载到本地

### 3.1 HTTP 导出（8787）

```powershell
# 默认 latest=true（每个 source+key 仅最新快照），JSONL，附件下载
curl.exe -OJ "http://127.0.0.1:8787/api/v1/archive/export?capability=quote&latest=true&format=jsonl"
# CSV，全部追加快照
curl.exe -OJ "http://127.0.0.1:8787/api/v1/archive/export?capability=quote&latest=false&format=csv"
# 过滤 + 导出（source / data_status / authorization / q 与 archive 查询一致）
curl.exe -OJ "http://127.0.0.1:8787/api/v1/archive/export?capability=macro&source=akshare&authorization=open-licensed&format=jsonl"
```

- `format`：`jsonl`（默认；`application/x-ndjson; charset=utf-8`，每行一条归档记录，原样保留 v2 字段）或 `csv`（`text/csv; charset=utf-8`；表头 `archived_at,capability,key,source,authorization,authorization_ref,data_status,schema_version,batch_id,params,value`；`params`/`value` 为 JSON 字符串并按 RFC 4180 转义）。
- 分页参数 `limit`/`offset` 不适用于导出：导出当前筛选下**全部匹配记录**，默认上限 200000 行，超过截断；响应头 `X-Export-Rows`、`X-Export-Truncated` 标明实际行数与是否截断。
- 响应头 `Content-Disposition: attachment; filename="academic-<capability|archive>-<UTC时间>.jsonl|csv"`、`Cache-Control: no-store`。只返回文本，不在服务端写文件、不写归档。
- 若服务设置了 `ACADEMIC_DATA_API_TOKEN`，导出与其他 REST 接口一样需要 `Authorization: Bearer <token>`。
- 实测（8787，2026-12-19）：`capability=quote&latest=true&format=jsonl` → HTTP 200、`X-Export-Rows: 23`、`X-Export-Truncated: false`，23 行 JSON 解析成功且全部 `capability=quote`；`latest=false&format=csv` → `X-Export-Rows: 114`，CSV 115 行（表头 + 114 条记录）。

### 3.2 8766 后台下载（管理员会话或 API Key）

- 后台「归档数据」页筛选栏新增 **「下载当前筛选（JSONL）」** 链接（`id=archive-download`），其 `href` 随当前能力/来源/数据状态/关键词更新为 `/api/archive/export?...&latest=false&format=jsonl`（下载当前筛选的全部快照；不受分页限制）。
- 外部服务用 API Key 调用（`GET /api/archive/export` 已加入 API Key 只读白名单）：

```powershell
curl.exe -H "X-API-Key: afk_<your-key>" -o quote.jsonl "http://127.0.0.1:8766/api/archive/export?capability=quote&latest=true&format=jsonl"
curl.exe -H "Authorization: Bearer afk_<your-key>" -o quote.csv "http://127.0.0.1:8766/api/archive/export?capability=quote&latest=false&format=csv"
```

- 8766 的 `/api/archive/export` 参数与 `/api/archive` 相同（`capability/source/data_status/authorization/q/latest` 默认 `true`/`format=jsonl|csv`），权限规则与 `/api/archive` 一致（会话 Cookie 或有效 API Key；无效 Key 401、未授权 401、格式非法 400）。

### 3.3 本地保存建议

- JSONL 适合研究脚本逐行读取（每行一条完整归档记录，可直接 `json.loads`/`JSON.parse`）；CSV 适合表格工具（`params`/`value` 列是 JSON 字符串）。
- 下载文件包含数据来源与许可属性（`source/authorization/data_status/authorization_ref`）；请保留这些字段，按许可范围使用（`synthetic` 为合成样例、`open-licensed` 受各自许可约束，不得公开或再分发未授权数据）。
- 历史文件为下载时点的归档快照；后续聚合会追加新快照，重新下载即可获得最新归档状态。

## 4. 与 D:\dsh（8008 看板）的数据源替换对接（第 1 阶段，2026-12-20）

- `D:\dsh\src\server\academic_quote.js`（新增）：`/api/ulist` 的 A 股实时行情主源适配器；仅在 `ACADEMIC_QUOTE_PRIMARY=1` 时启用（默认关，可秒切回既有链路）。
  - 调 `GET {ACADEMIC_API_BASE}/api/v1/realtime/aShareSpot?limit=6000`（`X-API-Key` 为 8766 生成的统一 API Key，可配 `ACADEMIC_API_KEY` 或 `ACADEMIC_API_KEY_FILE`），进程内 TTL 缓存（`ACADEMIC_QUOTE_TTL_MS` 默认 10s）+ 同进程在途合并。
  - 用 `src/shared/ulist_row.js` 的 `rowOf` 把快照映射为 `/api/ulist` 的 diff 行：`f2/f3/f4/f15-f18` 直接映射；`f5` 成交量 股→手（/100）；`f6` 成交额 元 直接用；上游没有的 `f8/f9/f20/f21/f62/f184/f66` 一律 `null`（不写 0、不伪造）；响应带 `data.priceSrc="academic-research"`、`data.flowSrc=null`。
  - `D:\dsh\server.js` 的 `/api/ulist` 在既有 `ULIST_PAID` 判定之前单行调用 `require("./src/server/academic_quote.js").tryServe(res, secids, () => ulistFallback(res, secids))`；任何失败（未开、未配 Key、网络/超时、上游非 ok、0 命中）都退回既有东财/腾讯/新浪链路。`/api/health` 的 `upstream.quotePrimary` 为 `academic-research`（启用时）。
  - 验证：`D:\dsh\test\test_academic_quote.js` 21 项离线测试通过；在线探测（使用统一 API Key）首轮 11.05s 取回 5582 行快照并映射 5 个请求代码（含 1 个不存在 → `{f12}` 占位），TTL 内第二轮 0ms 命中进程缓存；错误 base 返回 `serve=false` 不写响应（触发退回）；`D:\dsh` 的 `scripts/lint.js`、`structure_audit.js --check`、`tools/pack_deploy.js --check`、`scripts/acceptance.js`、`test/test_api_routes.js` 全部通过；`test/test_dashboard.js` 中打包闭包断言已修复，剩余 6 项为数据覆盖状态类告警（character_data/daily_bars/events_data/fin_data/行情快照覆盖与日线缓存对齐），与本次代码改动无关。
- 后续阶段（待做）：`/api/txmin`、`/api/kline`、`/api/px`、`/api/fflow`、`/api/sflow`、板块/资金流/历史日线等 D:\dsh 数据源与 academic-research 的 `kline`/`minute`/`sector`/`fundFlow` 等能力逐项映射；历史数据先下载保存到本地（`/api/v1/archive/export` → 本地快照 → D:\dsh 读取）仍需落地；最后在 8008 服务上以 `ACADEMIC_QUOTE_PRIMARY=1` 启动并做页面级验证（本轮未启动 8008）。

### 第 2 阶段补充（2026-12-20）

- **`/api/txmin` 分时主源替换**：新增 `D:\dsh\src\server\academic_minute.js`，`ACADEMIC_MINUTE_PRIMARY=1` 启用；调 `GET {base}/api/v1/realtime/minute?code=<sym>&period=1&limit=5000`（`x-api-key`），只取最新交易日并转为腾讯分时形状 `{code:0,data:{<sym>:{data:{data:["HHMM price 累计手数"],date:"YYYYMMDD"}}}}`（前端 `parseTencentMin` 无需改动）；进程内 TTL 缓存（`ACADEMIC_MINUTE_TTL_MS` 默认 10s）+ 在途合并；失败/未启用时退回既有 `proxyTencent`。实测：`600519`/`000001` 各 238 条、`920001` 144 条（最新交易日 2026-12-18），首轮约 1.5–1.6s、缓存复请求 0ms、坏 base 返回 `serve=false`。
- `config/realtime_policy.json` 的 `minute.ttl_ms` 由 5000 调为 **15000**（与 D:\dsh 15s 轮询匹配，减少上游）。
- **历史本地镜像（对应目标①）**：新增 `tools/history_mirror.js` + `src/history_mirror.js`（`pull`/`verify`/`query`/`bench`）与文档 `docs/api/history-mirror.md`；实测 `pull --all` 90 个能力 / 6848 行 / 3.98MB、`verify` 通过、内存读取 5000 次查询约 3597 qps（零上游）。D:\dsh 的历史读者尚未接镜像，列为下一步。

### 第 3 阶段补充（2026-12-20）

- **`/api/px` 单股价格K线主源替换**：新增 `D:\dsh\src\server\academic_px.js`，`ACADEMIC_PX_PRIMARY=1` 启用（默认关）：
  - `klt=1`（分钟/分时）→ `GET {base}/api/v1/realtime/minute?code=<sym>&period=1&limit=5000`，只取最新交易日，输出东财风格 `klines` 行 `YYYY-MM-DD HH:MM,open,close,high,low,volume,amount,amplitude,pct,change,turnover`（上游分钟行只有 price/volume/amount ⇒ open=high=low=close=price；`parseEmPx` 只取 f[0] 时间与 f[2] 收盘）。
  - `klt=101`（日K）→ `GET {base}/api/v1/realtime/quote?code=<sym>&limit=30`，升序输出 **最近 30 个交易日**（不是东财的年初至今；仅作 `/api/px` 回退图线数据，pct map 长度相应变短）。
  - 输出 `{secid,klt,klines,src:"academic-research",asOf}`（与既有 `servePx` 同形）；按 `symbol|klt` 进程内 TTL 缓存（`ACADEMIC_PX_TTL_MS` 默认 10s）+ 在途合并；失败/未启用回退既有 `servePx`（`/api/px` 路由行内 `tryServe` 接入，server.js 不增加行数）；`/api/health` 的 `upstream.pxPrimary` 启用时为 `academic-research`。
- **D:\dsh 8008 实际 HTTP 验证（本轮已启动测试实例验证）**：在 `127.0.0.1:8008` 启动 `D:\dsh\server.js`（`ACADEMIC_QUOTE_PRIMARY=1`、`ACADEMIC_MINUTE_PRIMARY=1`、`ACADEMIC_PX_PRIMARY=1`、`ACADEMIC_API_KEY` 经环境变量；测试用 `AUTH_OFF=1` + 各写/抓取计时器 `*_OFF=1`）：
  - `GET /api/ulist?secids=1.600519,0.000001,1.300750,1.999999` → 200，11.99s 冷启动，`rc=0,total=4,priceSrc=academic-research,flowSrc=null`；600519：`f2=1516.44,f3=2.021,f4=30.04,f5=33470.04,f6=5044425977,f17=1490,f18=1486.4,f15=1522,f16=1486.6`；第二次 `secids=1.600519` → 200，43ms。
  - `GET /api/txmin?code=600519` → 200，1.63s，`code=0`、`data.sh600519.data.date=20261218`、238 条（`0931 1493.54 1404` … `1500 1516.44 33439`）。
  - `GET /api/px?secid=1.600519&klt=1&beg=20261218&end=20261218` → 200，1.58s，`src=academic-research`，238 条（`2026-12-18 09:31` … `15:00`），`parseEmPx` 等价解析通过。
  - `GET /api/px?secid=1.600519&klt=101&beg=20260101&end=20261231` → 200，1.81s，`src=academic-research`，30 条（`2026-11-09` … `2026-12-18`），解析通过。
  - `GET /api/health` → 200，`upstream.quotePrimary=academic-research`、`upstream.minutePrimary=academic-research`、`upstream.pxPrimary=academic-research`。
  - 测试实例验证后已停止（避免以 `AUTH_OFF=1` 非生产配置常驻）；正式启用请保留 D:\dsh 账号鉴权，按上述环境变量启动（不设置时自动回退既有链路）。

### 第 4 阶段补充（2026-12-20）· 浏览器主表改为优先走服务端（academic 路径）

- **问题**：`D:\dsh\public\js\quote_source.js` 的 `loadQuotesBestEffort()` 原先只在 `quotePrimary === "ashareapi"` 时先问 `/api/ulist`；而我们的 `/api/health` 在启用 academic 行情后返回 `quotePrimary="academic-research"`，于是浏览器仍先直连东财 `push2.eastmoney.com`，academic 主源只被当作后端回退——"服务端替换"未真正被前端采用。
- **改动**：
  - `public/js/quote_source.js`：`loadQuotesBestEffort()` 条件改为 `quotePrimary === "ashareapi" || quotePrimary === "academic-research"`（先问 `/api/ulist`，失败再按原路东财→腾讯）；`hasFlow(src)` 增 `src !== "academic-research"`（该源无资金流字段，不能冒充有 flow）。
  - `public/js/render_table.js`：新增来源徽章分支 `state.source === "academic-research"` → 「数据源：academic-research 统一数据服务（行情；暂无资金流）」。
  - `public/sw.js`：壳缓存 `CACHE` 从 `dsh-shell-v271` 升到 `dsh-shell-v272`（壳文件变化后客户端不命中旧缓存；当前仓库 SW 的 fetch handler 已无 respondWith，constraints 注明缓存不参与校验，但按纪律仍升版本）。
- **验证**：
  - 新增 `D:\dsh\test\test_quote_source_academic.js`（vm 离线加载 `quote_source.js`，13 项）：`hasFlow("academic-research")===false`；`quotePrimary="academic-research"` 时先请求 `/api/ulist?secids=…`、`source=academic-research`、不直连东财/腾讯；`/api/ulist` 失败回退东财、东财失败再回退腾讯；`quotePrimary="eastmoney"` 保持直连；`quotePrimary="ashareapi"` 仍先问服务端；静态断言 render_table 徽章与 SW CACHE v272 → **13/13 通过**。
  - 在 8008 测试实例上实测静态响应：`GET /quote_source.js` 200 且含新条件与 hasFlow 行；`GET /sw.js` 200 含 `dsh-shell-v272`；`GET /render_table.js` 200 含 academic 徽章分支；`GET /api/health` 返回 `quotePrimary=minutePrimary=pxPrimary="academic-research"`（测试实例已停止）。
  - D:\dsh 门禁：`lint`、`acceptance`(16/16)、`pack_deploy --check`、`structure_audit --check`、`check_requires`（610 个 .js / 1153 处）全部通过；`test_dashboard.js` 仍仅 6 项既有数据覆盖告警。
- **范围说明**：本次让**主表实时行情**在浏览器端真正以服务端（academic）为主源；`public/js/market_data.js` / `mobile_app.js` 的 `fetchPxKline` 仍先尝试东财直连→`/api/px`→腾讯直连→`/api/txmin`，尚未改为本机优先；`/api/kline`（sparkline/缺失回退）与 `/api/fflow`、`/api/sflow` 等仍未替换。

### 第 5 阶段补充（2026-12-20）· 图表价格曲线（`fetchPxKline`）改为本机优先

- **改动**（`D:\dsh\public\js\market_data.js` 与 `public\js\mobile_app.js` 的同名函数，桌面/手机各一份）：
  - `klt===1`（分时）：`/api/px?…` → `/api/txmin?code=…` → 东财 `push2his…kline/get` 直连 → 腾讯 `web.ifzq.gtimg.cn` 分时直连。前两者都是本机 D:\dsh 服务端（启用对应 `ACADEMIC_*_PRIMARY` 时走 academic-research，未启用时代理东财/腾讯）。
  - `klt===101`（日级，供资金流曲线叠加涨跌幅）：`/api/px?…` 本机优先 → 失败才回退东财直连。启 academic 后 `/api/px` 日K 只有**最近 30 个交易日**（academic `quote` 上限 30）；`fetchFFlowKline` 的日级序列本就截取最近 30 个，因此叠加窗口匹配；其他依赖整年日K的场景仍走原链路/需扩展行数。
  - `public/sw.js` `CACHE`：`dsh-shell-v272` → **`dsh-shell-v273`**（壳文件变化）。
- **验证**：
  - 新增 `D:\dsh\test\test_px_order_academic.js`（vm 抽出两份 `fetchPxKline` 注入桩，**12/12 通过**）：
    - market_data：klt=1 先请求 `/api/px?secid=1.600519&klt=1…` 并解析；`/api/px` 失败 → 次选 `/api/txmin?code=600519`；本机两者失败 → 才直连 `push2his.eastmoney.com`；klt=101 先 `/api/px?…&klt=101…`，失败才回退东财直连。
    - mobile_app：klt=1/klt=101 同样本机优先；本机全失败 → 东财直连 → 腾讯分时直连（原调用点仍在，`test_table_align` 静态守卫不破）。
    - 静态：两份 `fetchPxKline` 内 `/api/px?` 在 `push2his` 之前、`/api/txmin?code=` 在 `web.ifzq` 之前；SW `CACHE="dsh-shell-v273"`。
  - `test_quote_source_academic.js` 随 SW 版本更新断言后仍 **13/13 通过**。
  - 8008 测试实例（`AUTH_OFF=1` + 计时器 `*_OFF=1`，三个 `ACADEMIC_*_PRIMARY=1`，验证后已停止）静态响应：`GET /market_data.js` 200（新顺序成立）、`GET /mobile_app.js` 200（新顺序成立）、`GET /sw.js` 200（v273）。
  - D:\dsh 门禁：`lint` 通过、`acceptance` 16/16、`pack_deploy --check` 通过、`check_requires` **611 个 .js / 1153 处**；`test_dashboard.js` 仍仅 6 项既有数据覆盖告警。
- **浏览器整页验证尝试**：用浏览器打开 `http://127.0.0.1:8008/storage_dashboard.html` 时在 `AUTH_OFF=1` 测试实例下被重定向到 `/login`（页面自身登录态检查与 `AUTH_OFF` 交互所致；curl 同 URL 为 200）；因此**页面级真实渲染/网络面板验证仍未完成**，待用 D:\dsh 正常鉴权账号验收。vm 测试已覆盖本轮前端逻辑。

### 第 6 阶段补充（2026-12-20）· 日级资金流（`/api/fflow?klt=101`、`/api/sflow`）接入 academic `fundFlow`

- **academic 侧**：`config/realtime_policy.json` 新增
  `"fundFlow": { "ttl_ms": 30000, "stale_ms": 600000, "params": { "code": "sh600519", "limit": 30 } }`。
  上游 AKShare `stock_fund_flow_individual_hist_em` 原本就返回完整日级资金流历史；Provider `_fetchFundFlow` 的 `limit` 允许 1–30（默认 3，故此前描述为“近 3 个交易日”）；实时策略默认改为 `limit=30`。实测 `GET /api/v1/realtime/fundFlow?code=sh600519&limit=30` → 200 / **1.54s** / **30 行** / 13,670 bytes / `ttl_ms=30000` / `source=akshare`；首行 `2026-12-18 main_net=-137194160, small_net=-98481, medium_net=137292640, large_net=-148344848, super_large_net=11150688, close=1516.44`，末行 `2026-11-09 main_net=14648544, super_large_net=59465824`（日期降序）。8787 已重启加载策略（job `pwsh-cf2e8e3cdd384e96`）。
- **D:\dsh 新增 `src/server/academic_flow.js`**（`ACADEMIC_FLOW_PRIMARY=1` 启用，默认关）：
  - `GET {base}/api/v1/realtime/fundFlow?code=<sym>&limit=30`（`x-api-key`）；进程内 TTL 30s + 同进程在途合并；按 symbol 缓存共享给 `/api/fflow?klt=101` 与 `/api/sflow`。
  - `/api/fflow?klt=101`：`{rc:0, data:{klines:["YYYY-MM-DD,main,small,mid,large,super",…]}, src:"academic-research"}`，**升序** 30 行（单位元，与东财 fflow kline 列序一致）。
  - `/api/sflow`：`{list:[{t,main,super}], src:"academic-research"}`，**新→旧**（与新浪 sflow 列表一致）。
  - **只接管日级**（klt=101）与 `/api/sflow`；`klt=1` 分钟级资金流曲线交还原代理（`tryFflow` 对 klt≠101 同步调用原 `proxyEastmoney`）；任何失败/未启用回退原东财代理或原新浪 `serveSflow`。
  - `server.js`：`/api/fflow` 的 `proxyEastmoney(...)` 行内改为 `tryFflow(res, secid, klt, () => proxyEastmoney(...))`、`/api/sflow` 的 `serveSflow(res, code)` 改为 `trySflow(res, code, () => serveSflow(res, code))`、`/api/health` 增 `upstream.flowPrimary`（启用时 `academic-research`）；均**不增加行数**。
  - `tools/pack_deploy.js` BACKEND 登记 `src/server/academic_flow.js`；`test/test_academic_flow.js` **24/24 通过**（开关/配置、`buildSflow` 新→旧、`buildFflowKlines` 升序与列序、空值保持空、请求 URL/`x-api-key`、同代码缓存复用、klt=1 不接管、并发合并、失败/未启用回退）。
- **前端 `fetchFFlowKline`（`market_data.js` 与 `mobile_app.js` 两份）**：`klt===101` 改为 **`/api/fflow` 本机优先 → 东财 host101 直连 → `/api/sflow`**（原顺序为东财直连优先）；`klt===1` 保持原顺序（东财直连 → `/api/fflow`）。`public/sw.js` `CACHE` `dsh-shell-v273` → **`dsh-shell-v274`**（`test_quote_source_academic.js`、`test_px_order_academic.js` 的 SW 断言同步更新）。
- **验证**：
  - 新增 `D:\dsh\test\test_flow_order_academic.js`（vm 两份源文件 `fetchFFlowKline` + 静态断言）→ **11/11 通过**：market_data klt=101 首先 `/api/fflow?lmt=0&secid=1.600519&klt=101…`，解析 main/small/mid/large/super；`/api/fflow` 失败 → 东财 host101；两者失败 → `/api/sflow?code=600519`（新→旧再反转）；klt=1 仍东财直连优先；mobile 同样本机优先；静态 `/api/fflow` 在 host101 之前、SW v274。
  - **8008 测试实例实测**（`AUTH_OFF=1` + 计时器 `*_OFF=1`，`ACADEMIC_QUOTE/MINUTE/PX/FLOW_PRIMARY=1`；验证后已停止）：
    - `GET /api/fflow?secid=1.600519&klt=101&lmt=0` → 200 / **1.395s** / 1,933 bytes，`rc=0, src=academic-research, klines=30`，首行 `2026-11-09,14648544,-73551,-14575008,-44817280,59465824`，末行 `2026-12-18,-137194160,-98481,137292640,-148344848,11150688`；
    - `GET /api/sflow?code=600519` → 200 / **2.7ms**（命中同代码缓存）/ 1,674 bytes，`src=academic-research, list=30`，首 `{t:"2026-12-18",main:-137194160,super:11150688}`，末 `{t:"2026-11-09",main:14648544,super:59465824}`；
    - `GET /api/health` → `upstream.quotePrimary/minitePrimary/pxPrimary/flowPrimary` 均为 `academic-research`（`quoteCooldownMs=0`）；
    - `GET /market_data.js`、`GET /mobile_app.js` 服务内容中 `fetchFFlowKline` 的 `/api/fflow?` 在 `host101` 之前；`GET /sw.js` 含 `dsh-shell-v274`。
  - D:\dsh 门禁：`lint` 通过（同步 AGENTS：src 模块 245、文件/requires 614/1157、工作树 16996 文件/422MB）；`acceptance` 16/16；`check_requires` 614 个 .js / 1157 处；`pack_deploy --check` 通过；`test_academic_flow.js` 24/24、`test_flow_order_academic.js` 11/11、`test_quote_source_academic.js` 13/13、`test_px_order_academic.js` 12/12。
  - academic：`npm test` **350/350 通过**；`generate_api_docs --check`、`generate_data_docs --check` exit 0；`academic_data_ops.js check` exit 0（116 文件 / 9827 条；重复快照 2722、结构 v2 9774、历史结构 53）。
- **口径与限制**：`fundFlow` 数据来自 AKShare 东财口径 `stock_fund_flow_individual_hist_em`（开放许可、本地缓存；口径与新浪 `sflow` 不可直接横比，替换后 `/api/sflow` 的 `src` 为 `academic-research`）；仅日级（30 个交易日）；分钟级资金流（klt=1）未替换；`f62` 等主表实时主力净额仍未接入。

### 第 7 阶段补充（2026-12-20）· `/api/kline` 接入 academic 日K + **本地磁盘缓存预下载**（目标①：“历史数据先下载保存再高并发读”）

- **academic 侧**：
  - `src/akshare_provider.js` `_fetchKline` 的 `count` 上限 **100 → 320**；`src/synthetic_provider.js` kline 的 `count` 上限同步 100 → 320；`src/catalog.js` kline 描述改为“最多返回 320 条”；重新生成 `docs/data-dictionary.*`、`docs/api/openapi.json`、`docs/api/capabilities.md`。
  - `config/realtime_policy.json` 新增 `"kline": { "ttl_ms": 60000, "stale_ms": 600000, "params": { "code": "sh600519", "period": "day", "count": 320 } }`。
  - 实测 `GET /api/v1/realtime/kline?code=sh600519&period=day&count=320` → 200 / **2.23s** / **320 行** / 44,798 bytes；首行 `2025-08-25`、末行 `2026-12-18`；当年首条 `2026-01-05 close=1372.38`；`close60`（倒数第 61 条）= `2026-09-17 close=1241.38`。8787 已重启加载（job `pwsh-1c30e800055a4432`）。
- **D:\dsh 新增 `src/server/academic_kline.js`**（`ACADEMIC_KLINE_PRIMARY=1` 启用，默认关）：
  - `GET {base}/api/v1/realtime/kline?code=<sym>&period=day&count=320`（`x-api-key`）取日K → **保存到本地磁盘缓存** `<DATA>/academic_kline/<code6>.json`（`ACADEMIC_KLINE_CACHE_DIR` 可覆盖；默认 TTL 6h = `ACADEMIC_KLINE_CACHE_TTL_MS=21600000`；内容 `{code,fetchedAt,source,rows}` 原子写）。读取顺序：进程内 memory → 磁盘（TTL 内）→ academic 回源（成功后落盘）；回源失败但磁盘有旧数据 → 返回旧数据（`stale`，不伪造）；空缓存+回源失败 → `serve=false` 回退原 `serveKlines`。
  - 计算与 D:\dsh 原 `/api/kline` 同形：`{list:[{code,firstClose,closes(最近30个交易日 close，升序),close60(升序倒数第61条；不足61条为 null),src:"academic-research"}], src:"academic-research"}`；`firstClose` = rows 中当前自然年第一条 close（无当年则最早一条）。
  - `server.js`：`/api/kline` 的 `serveKlines(res, secids, u.searchParams.get("src") === "tx")` 一行替换为 `require("./src/server/academic_kline.js").tryServe(res, secids, () => serveKlines(res, secids, u.searchParams.get("src") === "tx"))`；`/api/health` 同一行内增 `upstream.klinePrimary`；不增加行数。
  - **预下载 CLI** `D:\dsh\tools\academic_kline_sync.js`：`node tools/academic_kline_sync.js --codes "600519,000001,300750"`（PowerShell 下逗号参数需加引号）或 `--codes-file codes.txt [--force] [--limit N] [--json]`；按 TTL 跳过已缓存，`--force` 重取；失败计数不静默当成功；CLI 有 `KNOWN` 参数白名单（通过 N293 研发入口闸门）。
  - `tools/pack_deploy.js` BACKEND 登记 `src/server/academic_kline.js`；`test/test_academic_kline.js` **29/29 通过**（配置/`cleanRows`/`computeKline` 首收+近30收+close60、URL 与 `x-api-key`、首次落盘、清空内存后磁盘命中零上游、回源失败用旧缓存 stale、空缓存回源失败 `serve=false`、批量/缓存复用/singleflight、`tryServe` 三态、`syncCodes` 首次/跳过/`--force`/失败计数、CLI `--help`）。
- **实测（8008 测试实例：`AUTH_OFF=1` + 计时器 `*_OFF=1` + 五个 `ACADEMIC_*_PRIMARY=1`，`ACADEMIC_KLINE_CACHE_DIR=%TEMP%\dsh-akline-live`；验证后已停止）**：
  - `node tools/academic_kline_sync.js --codes "600519,000001,300750"`：落盘 3 个缓存文件（各 320 行；600519 43,768 bytes、000001 41,943、300750 42,826）；第二次运行 `skipped=2`（当时仅传入 2 个有效代码），再同步 `000001` 得 `synced=1 rows=320`；TTL 内再次运行全部跳过、零上游。
  - `GET /api/kline?secids=1.600519,0.000001,1.300750`（磁盘缓存热读）→ 200 / **17.9ms** / 904 bytes，`list=3, src=academic-research`：600519 `firstClose=1372.38, closes=30 [1419.39..1516.44], close60=1241.38`；000001 `firstClose=10.89, closes [11.89..11.7], close60=11.36`；300750 `firstClose=369.19, closes [248.64..205.3], close60=304.3`。
  - `GET /api/kline?secids=1.688981`（缓存未命中）→ 200 / **2.23s**，`firstClose=129.95, closes [109.02..120.15], close60=118.62`，并写出 `688981.json`（43,381 bytes）；紧接着再次请求 → 200 / **2.38ms**（本地读）。
  - `GET /api/health` → `upstream.quotePrimary/minutePrimary/pxPrimary/flowPrimary/klinePrimary` 均为 `academic-research`。
- **D:\dsh 门禁**：`test_academic_kline.js` **29/29**；`lint` 通过（同步 AGENTS：src 模块 **246**、**617 文件 / 1162 处 requires**、工作树 **16999 文件 / 422MB**）；`check_requires.js` 617 个 .js / 1162 处全部存在；`structure_audit.js --check` 通过（新工具经 `KNOWN` 参数白名单通过 N293 研发入口闸门）；`pack_deploy.js --check` 通过；`acceptance.js` 16/16；`test_dashboard.js` 仍仅 6 项既有数据覆盖告警（先出现 N293 入口未挂闸门，已给 CLI 加 `KNOWN` 白名单后恢复）。
- **academic**：`npm test` **350/350 通过**；`generate_api_docs --check`、`generate_data_docs --check` exit 0（重新生成 openapi/capabilities/data-dictionary）；`academic_data_ops.js check` exit 0（116 文件 / 9827 条；重复快照 2722、结构 v2 9774、历史结构 53）。
- **说明/限制**：`/api/kline` 主源返回的 `src` 为 `academic-research`；`firstClose` 取当前自然年首条（与原东财“beg=当年0101”语义一致）；缓存 TTL 6h 内不会自动感知当日盘中新数据（历史日K为主；盘中新一根由原 `daily_bars`/其它链路负责）；`syncCodes` 是串行回源，首次全池预下载耗时较长（可分批运行，仅未命中股票会访问上游）。D:\dsh 的 `loadSparksApi` 仅在本地 `daily_bars.js` 缺失时调用 `/api/kline`，本轮未改前端；该回退路径自动享受本地缓存。

### 第 8 阶段补充（2026-12-20）· 真实浏览器验收 + 冷取超时 / 缓存节拍修复

- **真实浏览器里发现并修复的两个集成问题**（8008 测试实例：`AUTH_OFF=1` + 计时器 `*_OFF=1` + `ACADEMIC_QUOTE/MINUTE/PX/FLOW/KLINE_PRIMARY=1`，`ACADEMIC_KLINE_CACHE_DIR=%TEMP%\dsh-akline-live`）：
  1. **看板被自身登录态检查重定向到 `/login`**：`dashboard_app.js` / `dashboard_boot.js` 读 `/api/auth/me`，AUTH_OFF=1 时 `currentUser(req)` 为 null → 401 → 页面跳 `/login`。修复：`D:\dsh\src\server\auth_core.js` 的 `/api/auth/me` 在 `AUTH_OFF === "1"` 时直接返回本机身份 `{user:{name:"admin",role:"admin"},admin:true,auth_off:true}`（+2 行）；未设 AUTH_OFF 时完全保持原逻辑（无会话仍 401）。新增 `D:\dsh\test\test_auth_off_me.js` **4/4 通过**（AUTH_OFF=1 → 200 admin+auth_off；未设 AUTH_OFF 无会话 → 401、currentUser=null）。
  2. **`/api/ulist` 冷取被前端默认 8s 超时提前中止**：真实浏览器中 `GET /api/ulist?secids=…` 出现 `net::ERR_ABORTED`（status 0）→ 前端回退东财直连；原因是 `ui_core.js` 的 `fetchJson(url, timeout=8000)` 对 academic 全市场冷取（约 12–14s）过短。修复：`D:\dsh\public\js\quote_source.js` 的 `loadServerQuotes()` 改为 `fetchJson("/api/ulist?secids=" + secids, 25000)`；`public/sw.js` `CACHE` `dsh-shell-v274` → **`dsh-shell-v275`**；`test_quote_source_academic.js` 增静态断言（仍 **14/14 通过**），`test_px_order_academic.js`（12/12）与 `test_flow_order_academic.js`（11/11）的 SW 断言同步为 v275。
  3. **academic 缓存节拍**：`config/realtime_policy.json` 的 `aShareSpot.ttl_ms` **15000 → 60000**（`stale_ms` 仍 300000；`limit` 6000）。原因：aShareSpot 全市场冷取本身约 12–14s，TTL 15s 会让看板 15s 刷新几乎每次都触发全市场回源；60s 让 4 次刷新中 3 次命中共享缓存，冷取频率约降至 1/4（数据新鲜度 ≤ ~60–75s，仍优于原付费通道 5 分钟缓存）；8787 已重启加载（job `pwsh-add03406f2d04f20`，主进程 PID 14696）。
- **真实浏览器验收证据**（Chrome via browser 工具；验证后标签已关闭、8008 实例已停止）：
  - 打开 `http://127.0.0.1:8008/storage_dashboard.html?v=275`：页面标题「存储产业链每日监控看板 · 实时资金流+涨幅」正常渲染，**数据源徽章显示「数据源：academic-research 统一数据服务（行情；暂无资金流）」**；截图 `reports/evidence/dsh-round8-browser-dashboard.jpg`。
  - 首屏加载时因 `quotePrimary` 尚未由 `/api/health` 写入，第一次仍走东财直连（已知首屏竞态）；随后点击「立即刷新」：网络记录 `GET /api/ulist?secids=…` → **200**，该轮无新的东财直连请求（对比修复前：`/api/ulist` 在 8s 出现 `net::ERR_ABORTED` 后回退东财）。
  - 点击表格首行「紫光国微（002049）」→ 弹出业绩快照；切换「分时」标签 → 资金流曲线图正常渲染（约 240 个点；琥珀色线=涨跌幅）：网络 `GET /api/px?secid=0.002049&klt=1&fqt=1&beg=20261220&end=20261220` → **200**（本机 academic `minute` 主源）、`GET /api/txmin?code=002049` → **200**、`https://push2.eastmoney.com/api/qt/stock/fflow/kline/get?lmt=0&secid=0.002049&klt=1&…` → **200**（**分钟级资金流线仍东财直连**，与设计一致）；截图 `reports/evidence/dsh-round8-browser-chart.jpg`。
- **验证边界**：以上在 `AUTH_OFF=1` 单用户测试实例下完成；**未用真实账号在开启鉴权（不设 AUTH_OFF）的 8008 上做页面验收**。浏览器关闭后未保留任何会话。
- **门禁**：D:\dsh `test_auth_off_me.js` 4/4；`test_quote_source_academic.js` 14/14；`test_px_order_academic.js` 12/12；`test_flow_order_academic.js` 11/11；`lint` 通过；`acceptance` 16/16；`pack_deploy --check` 通过；`structure_audit --check` 通过；`check_requires` **618 个 .js / 1162 处**；AGENTS 数字同步（src 模块 246、工作树 **17000 文件 / 422MB**）；`test_dashboard` 仍仅 6 项既有数据覆盖告警。academic `npm test` **350/350**、api/data docs check exit 0、`academic_data_ops.js check` exit 0（116 文件 / 9827 条）。
- **仍未替换（浏览器网络实证）**：分钟级资金流曲线 `klt=1` 仍为东财直连（academic 暂无等价能力）；`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻等未替换；主表实时主力资金 `f62` 等仍未接入（徽章注明“暂无资金流”）。

### 第 9 阶段补充（2026-12-20）· aShareSpot stale-while-revalidate + 首屏先取 health 再刷新

- **academic 实时网关新增 per-capability `stale_while_revalidate`（SWR）**：
  - `src/realtime_gateway.js`：`normalizePolicy` 透传 `stale_while_revalidate`（缺省 false）；`stats` 新增 `swr_served`；`fetch()` 在 fresh 内存/共享命中检查之后、in-flight 合并之前：若该能力开启 SWR 且存在“TTL 已过、但仍在 `stale_ms` 窗口内”的快照（进程内优先，其次共享磁盘）→ **立即返回旧快照** `meta:{cached:true, cache:"stale", stale:true, stale_while_revalidate:true, refreshing:true, age_ms}`，并调用 `_startBackgroundRefresh()` 做**后台刷新**；同进程同 key 仅一个后台刷新（`inflight`），跨 worker 由 `_load` 内共享目录锁保证唯一 leader；后台刷新失败被吞掉（继续返回旧快照，下一次请求再次尝试）；**冷缓存（无任何快照）仍走原阻塞取数**；未开启 SWR 的能力行为完全不变（TTL 过期照旧阻塞 miss）。
  - `config/realtime_policy.json`：`aShareSpot` 增加 `"stale_while_revalidate": true`（`ttl_ms` 60000、`stale_ms` 300000、`limit` 6000、`params.limit=6000` 不变）。其他能力未开启。
  - 新增 `test/realtime_swr.test.js`（并加入 `package.json` 的 `npm test` 列表）**4 项全部通过**：策略开关透传（默认 false）；TTL 过期仍在 stale 窗口 → 5 个并发请求都在 <25ms 返回 `cache:"stale", stale_while_revalidate:true, refreshing:true, age_ms>=1500` 且只触发 1 次后台刷新，后台完成后下一次请求为 `cache:"hit"` 新数据；未开启 SWR 的能力 TTL 过期后阻塞刷新（miss）行为不变；后台刷新失败不抛错、继续返回旧快照且下一次请求重试。`npm test` → **354/354 通过**（原 350 + 新 4）。
  - **8787 实测**（已重启加载，job `pwsh-3c3958fabd9042b9`，主进程 PID **3932**，4 worker）：
    - 冷取（重启后首次）：`GET /api/v1/realtime/aShareSpot?limit=6000` → 200 / **14.198s** / 3,827,324 bytes / `meta.cache="miss"` / 5,582 行；
    - TTL 内：再次请求 → 200 / **24ms** / `meta.cache="hit"`, `age_ms≈16s`, `expires_in_ms≈43.8s`；
    - **TTL 过期仍在 stale 窗口**：200 / **63.5ms** / `meta={cache:"stale", stale:true, stale_while_revalidate:true, refreshing:true, age_ms:75966}` / 5,582 行（后台开始刷新，调用方不再等 12–14s）；
    - 16s 后（后台刷新完成）：200 / **32ms** / `meta={cache:"hit", age_ms:7308, expires_in_ms:52692}` / 5,582 行。
  - 效果：D:\dsh 盘中 15s 轮询在 TTL 过期时也**立即**得到最近快照（≤ stale 300s，通常约 60–75s 前），由后台统一刷新（同 key 跨 worker 仅 1 个 leader 回源）；冷启动才需等待约 14s。
- **D:\dsh 首屏竞态修复（首屏即走 `/api/ulist`）**：
  - `public/js/dashboard_app.js`：初始 `refresh()` 改为 `loadHealth().then(function () { refresh(); });`（单行，带行内注释）；底部重复的 `loadHealth();` 调用移除（`loadHealth` 仍由 `setInterval(loadHealth, 60000)` 周期刷新，`loadHealth` 内 `ashareapi` 分支的 `setTimeout(refresh, 1200)` 保持不变）。`dashboard_app.js` 热点文件只许拆分不许加长（file-length 容差 5）：加注释导致 1122 行（+6）过不了 lint，改为单行 + 行内注释并移除重复调用行后 lint 通过。
  - `public/sw.js` `CACHE` `dsh-shell-v275` → **`dsh-shell-v276`**；`test_quote_source_academic.js` 增静态断言「`loadHealth().then(function () { refresh(); })`」→ **15/15 通过**；`test_px_order_academic.js` 12/12、`test_flow_order_academic.js` 11/11 的 SW 断言同步 v276。
  - **真实浏览器复验**（8008 测试实例：`AUTH_OFF=1` + 计时器 `*_OFF=1` + 五个 `ACADEMIC_*_PRIMARY=1`，验证后实例已停止、标签已关闭）：新标签打开 `storage_dashboard.html?v=276`，首次加载网络顺序为 `GET /api/health` → 200（01:57:10）→ `GET /api/ulist?secids=…` → 200（~190ms 后）→ 未出现东财 `push2.eastmoney.com/api/qt/ulist.np/get` 直连（此前首屏会先走一次东财直连）；看板正常渲染，徽章仍为「数据源：academic-research 统一数据服务（行情；暂无资金流）」（截图 `reports/evidence/dsh-round9-browser-dashboard.jpg`）。本轮浏览器只验证了首屏加载，未重复点击分时图（第 8 轮已验：`/api/px` 200、`/api/txmin` 200、`klt=1` 资金流仍东财直连）。
- **门禁**：D:\dsh `test_quote_source_academic` 15/15、`test_px_order_academic` 12/12、`test_flow_order_academic` 11/11、`test_auth_off_me` 4/4；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警；AGENTS 数字不需变（218/1162、17000 文件/422MB 不变）。academic `npm test` **354/354**、api/data docs check exit 0、`academic_data_ops.js check` exit 0（116 文件 / 9827 条）。
- **仍未替换**：分钟级资金流 `klt=1`（东财直连）、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻等；主表实时主力资金 `f62`；全池历史日K预下载；真实账号（开启鉴权）页面验收。

### 第 10 阶段补充（2026-12-20）· 移动端首屏同样本机优先 + 存储产业链 25 只日K预下载到默认缓存

- **移动端首屏竞态修复（`D:\dsh\public\js\mobile_app.js`）**：
  - 与桌面 `dashboard_app.js` 同样的修复：初始 `refresh();` → `loadHealthM().then(function () { refresh(); });`（行内注释），并移除底部重复的 `loadHealthM();` 调用（保留 `setInterval(loadHealthM, 60000)` 周期刷新）。`loadHealthM()`（`async function` 声明）提升可用；`quotePrimary` 未设置时 `loadQuotesBestEffort` 会走直连东财，修复后移动端首屏先拿到 `/api/health.upstream.quotePrimary="academic-research"` 再刷新。
  - 移动端的 `/api/fx`、美股 `loadEMQuotes/openUSMap` 等仍走原链路（未改）；本轮只改首刷顺序。`public/sw.js` `CACHE` `dsh-shell-v276` → **`dsh-shell-v277`**；`test_quote_source_academic.js` 增移动端静态断言 `loadHealthM().then(function () { refresh(); })` → **16/16 通过**；`test_px_order_academic.js` 12/12、`test_flow_order_academic.js` 11/11 的 SW 断言同步 v277。
  - **真实浏览器复验**（8008 测试实例：`AUTH_OFF=1` + 计时器 `*_OFF=1` + 五个 `ACADEMIC_*_PRIMARY=1`，未设 `ACADEMIC_KLINE_CACHE_DIR`，使用默认缓存；验证后实例已停止、标签已关闭）：新标签打开 `http://127.0.0.1:8008/mobile.html?v=277`：网络顺序 `GET /api/health` → 200（02:01:37）→ `GET /api/ulist?secids=…` → 200（约 243ms 后）；无东财 `ulist.np/get` 直连；页面正常渲染（标题「每日监控看板 · 移动端」，显示紫光国微等行情）→ 截图 `reports/evidence/dsh-round10-browser-mobile.jpg`。
- **历史日K预下载：存储产业链 25 只全量落盘到默认缓存 `<DATA>/academic_kline`**：
  - 运行 `node tools/academic_kline_sync.js --codes "603986,300223,603893,300327,600667,000021,600584,002156,002185,301308,001309,300042,300475,300672,603005,300857,300212,000062,001287,300184,300975,300302,002049,002079,300493" --json`（未设 `ACADEMIC_KLINE_CACHE_DIR`，落到 `D:\dsh\data\academic_kline`）：
    - 首次：`total=25, synced=25, skipped=0, failed=0, rows=8000`，耗时 **54.4s**（平均约 2.2s/只，25 只 × 320 行），缓存目录 25 个 JSON（单个约 41–43KB；例 000021.json 41,682 bytes、000062.json 41,191、001287.json 41,504、001309.json 42,612）；结果存档 `reports/evidence/dsh-round10-kline-sync-storage.json`；
    - 第二次（TTL 6h 内）：`synced=0, skipped=25, failed=0, rows=8000`，零上游。
  - **8008 实测（未设 `ACADEMIC_KLINE_CACHE_DIR`，走默认缓存路径）**：`GET /api/kline?secids=1.603986,0.300223,1.603893,0.300327` → 200 / **18.6ms** / 1,157 bytes / `list=4, src=academic-research`：603986 `firstClose=234.93, closes 30 [238.41..225.12], close60=369.88`；300223 `firstClose=115.54, closes [103.23..89.55], close60=135.06`；603893 `firstClose=184.62, closes [212..235.04], close60=181.21`；300327 `firstClose=28.91, closes [22.15..20.77], close60=24.9`。
  - 意义：D:\dsh 默认存储产业链看板（25 只）的日K全部已保存到默认本地缓存；`/api/kline` 在该池上热读 ~18.6ms（4 只）/零上游；全池（2600+ 只）尚未预下载，可按同样方式分批执行。
- **D:\dsh 文档/门禁**：新增 25 个缓存数据文件后工作树 **17000 → 17025 文件 / 423MB**（`AGENTS.md` 同步）；`check_requires` 618 个 .js / 1162 处不变；`lint` 通过；`acceptance` 16/16；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警；vm 测试 quote 16/16、px 12/12、flow 11/11、auth_off 4/4。academic `npm test` **354/354**、`academic_data_ops.js check` exit 0（116 文件 / 9827 条；未改 `data/` 归档）。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表实时主力资金 `f62`；全池（2600+）历史日K预下载；`daily_bars_long.js` 底座仍为 D:\dsh 原有；真实账号（开启鉴权）页面验收。

### 第 11 阶段补充（2026-12-20）· 正式鉴权（AUTH ON）下的真实浏览器登录与看板验收

- **目的**：关闭第 8–10 轮遗留的“仅 `AUTH_OFF=1` 单用户测试、未验证正式鉴权”缺口；不改真实用户数据。
- **隔离测试环境**：`robocopy D:\dsh\data → %TEMP%\dsh-auth-e2e-data`（253.6MB / 15,397 文件，12.4s，robocopy exit 1=成功复制）；**仅删除临时副本中的** `users.json` / `sessions.json`（真实 `D:\dsh\data\users.json` 未动）；启动 8008：**不设 `AUTH_OFF`**，`DSH_DATA_DIR=%TEMP%\dsh-auth-e2e-data`，计时器 `*_OFF=1`（SNAPSHOT/NIGHT/NEWS_SCAN/NEWS_FEED/ALERT/H1H2/AUCTION_INTRADAY/AUCTION_MARKS/INTRADAY_MARKS/NEWS_AGENT/NEWS_PUSH_DAY/CHAIN_LATE/NEWS_ARCHIVE），`ACADEMIC_QUOTE_PRIMARY=1`、`ACADEMIC_MINUTE_PRIMARY=1`、`ACADEMIC_PX_PRIMARY=1`、`ACADEMIC_FLOW_PRIMARY=1`、`ACADEMIC_KLINE_PRIMARY=1`、`ACADEMIC_KLINE_CACHE_DIR=D:\dsh\data\academic_kline`、`ACADEMIC_API_BASE=http://127.0.0.1:8787`、`ACADEMIC_API_KEY=<统一 Key>`；`auth.init` 在临时数据目录创建默认管理员（仅测试副本）。随后 `POST /api/auth/register` 创建临时普通用户 `e2e_tester` → 200 `{ok:true,user:{name:"e2e_tester",role:"user",mustChange:false}}`（密码仅用于本次临时测试，不记录、临时目录已删除）。
- **鉴权开启确认**：无 Cookie `GET /api/auth/me` → **401**。
- **浏览器（真实 Chrome）登录流程**：打开 `http://127.0.0.1:8008/login?next=%2Fstorage_dashboard.html%3Fv%3D277` → 在登录表单填入 `e2e_tester` 与临时密码（`#loginName` / `#loginPass`）→ 点「登 录」（`#loginBtn`）→ 成功跳转 `http://127.0.0.1:8008/storage_dashboard.html?v=277`。
- **登录后看板验收**：
  - 页面右上显示用户名 **`e2e_tester`**（普通用户，无「管理员」标签，有「改密/退出」）；数据源徽章显示「数据源：academic-research 统一数据服务（行情；暂无资金流）」；截图 `reports/evidence/dsh-round11-browser-auth-dashboard.jpg`。
  - 网络：`/api/auth/me` → 200（多次，带 Cookie）、`/api/health` → 200、`/api/ulist?secids=…` → 200；首屏请求 21 个代码（watch 池释放前），点「立即刷新」后 `/api/ulist?secids=…` 含 **32 个代码**（页面显示「存储 · 32 只 A 股」）→ 200；两轮均**无东财 `push2.eastmoney.com/api/qt/ulist.np/get` 直连**。
  - 页面正常渲染行业分组（存储设计/主控、封测/接口、模组/品牌、分销/渠道）、涨跌与个股行情（紫光国微 51.30 -0.66% 等）；主力资金列因 academic 无实时主力资金显示为「—」，与徽章“暂无资金流”一致。
- **收尾**：关闭浏览器标签、停止 8008 实例、删除临时数据目录 `%TEMP%\dsh-auth-e2e-data`（已确认不存在）；真实 `D:\dsh\data\users.json` 未被改动。**本轮未改任何代码**（只做验证与文档记录）；未发现需修复的问题。
- **结论**：正式鉴权（AUTH ON）下 登录 → Cookie 会话 → `/api/auth/me` → 看板 → `/api/ulist`（academic 主源）全链路通过真实浏览器验收；`AUTH_OFF=1` 分支（`/api/auth/me` 返回本机 admin）不影响正式鉴权行为。

### 第 12 阶段补充（2026-12-20）· 历史日K预下载第二批 100 只（累计 125 只 / 40,000 行）

- **选码**：从 `D:\dsh\data\daily_bars.js` 的 `DAILY_BARS` 键提取唯一代码 **2,628** 只（正则 `"(\d{6})":\{"c":\[`）；排除已在默认缓存 `D:\dsh\data\academic_kline` 的 25 只后，取前 **100** 只（`000001,000002,000010,000011,000017,000020,000026,000029 … 000620,000625,000626`；代码清单存档 `reports/evidence/dsh-round12-kline-batch2-codes.txt`）。
- **预下载**：`node tools/academic_kline_sync.js --codes "<100 只>" --json`（未设 `ACADEMIC_KLINE_CACHE_DIR`，默认 `D:\dsh\data\academic_kline`）：
  - 结果：`total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **217.6s**（约 2.18s/只），`errors=[]`；存档 `reports/evidence/dsh-round12-kline-sync-batch2.json`；
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`（读磁盘，零上游）；
  - 默认缓存目录现状：**125 个 JSON 文件 / 4.87 MB**（25 + 100），累计 **40,000 行**（8,000 + 32,000）。
- **热读验证（模块级 `academic_kline.serve`，默认缓存，无网络）**：
  - `0.000001,0.000002,0.000010` → served=true / **12ms**（进程首次读盘）/ 200 / `list=3, src=academic-research`：000001 `firstClose=10.89, closes 30 [11.89..11.7], close60=11.36`；000002 `firstClose=4.75, closes [3.19..2.98], close60=3.02`；000010 `firstClose=3.49, closes [1.09..1.19], close60=1.56`；
  - `0.000011,0.000017,0.000020` → served=true / **1ms** / `list=3`：000011 `firstClose=9.02, close60=8.93`；000017 `firstClose=7.91, close60=7.44`；000020 `firstClose=14.16, close60=12.69`；
  - `stat.fetches=0, stat.fetchOk=0`（全部命中磁盘缓存；第二组 3 次 `diskHits`）。
- **D:\dsh 文档/门禁**：新增 100 个缓存数据文件后工作树 **17025 → 17125 文件 / 427MB**（`ws_size` 实测 files=17125, mb=427.24；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。academic `npm test` **354/354**、`academic_data_ops.js check` exit 0（116 文件 / 9827 条；未改 `data/` 归档）。
- **进度**：已预下载 **125 / 2628** 只（约 4.8%），累计 40,000 行；按 2.18s/只估算全池约 95 分钟，可分批执行。仍未替换/待做：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座；移动端正式鉴权/正式鉴权下分时图复验。

### 第 13 阶段补充（2026-12-20）· 历史日K预下载第三批 100 只（累计 225 只 / 72,000 行）+ 移动端正式鉴权登录验收

- **预下载第三批 100 只（后台 job `pwsh-781970aae0a645e7`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 125 只后取前 100 只（`000627,000628,000630,000631,000632,000635,000636,000639 … 000909,000910,000912`；清单 `reports/evidence/dsh-round13-kline-batch3-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **216.7s**（≈2.17s/只）；存档 `reports/evidence/dsh-round13-kline-sync-batch3.json`；
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **225 个 JSON / 8.74 MB / 累计 72,000 行**（125 只×320 = 40,000 + 100×320 = 32,000）；
  - 模块级热读（默认缓存，无网络）：`0.000627,0.000628,0.000630` → served=true / **11ms** / `list=3, src=academic-research`：000627 `firstClose=2.39, closes 30 [3.51..1.58], close60=3.84`；000628 `firstClose=45.49, closes [41.14..42.9], close60=56.19`；000630 `firstClose=5.71, closes [4.89..4.46], close60=5.96`；`0.000909,0.000910,0.000912` → **2ms** / `list=3`：000909 `firstClose=5.59, close60=5.48`；000910 `firstClose=7.28, close60=5.17`；000912 `firstClose=4.18, close60=4.1`；`stat.fetches=0`（全磁盘命中）。
  - D:\dsh 文档/门禁：工作树 **17125 → 17225 文件 / 427 → 431 MB**（ws_size 实测 files=17225, mb=431.11；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **225 / 2628** 只（约 8.6%），累计 72,000 行；按 ~2.18s/只估算剩余约 87 分钟，可继续分批。
- **移动端正式鉴权（AUTH ON）登录验收（隔离临时数据目录；无代码变更）**：
  - 环境：`robocopy D:\dsh\data → %TEMP%\dsh-auth-e2e-data`（15,595 文件，11.7s），删除**临时副本**的 `users.json`/`sessions.json`（真实用户库未动）；启动 8008 **不设 `AUTH_OFF`**、`DSH_DATA_DIR=%TEMP%\dsh-auth-e2e-data`、计时器 `*_OFF=1`、五个 `ACADEMIC_*_PRIMARY=1`、`ACADEMIC_KLINE_CACHE_DIR=D:\dsh\data\academic_kline`、`ACADEMIC_API_BASE=http://127.0.0.1:8787`、`ACADEMIC_API_KEY`；`POST /api/auth/register` 创建临时普通用户 `e2e_tester`（200, mustChange:false）；无 Cookie `/api/auth/me` → **401**。
  - 浏览器（真实 Chrome）：打开 `http://127.0.0.1:8008/mobile.html?v=277` → 被重定向 `/login?next=%2Fmobile.html%3Fv%3D277` → 登录表单填 `e2e_tester` + 临时密码点「登 录」→ 跳转 `mobile.html?v=277`；页面右上显示 **`e2e_tester`**，移动端页面正常渲染（存储 · 31 只 A 股、紫光国微 51.30 -0.66% 等）→ 截图 `reports/evidence/dsh-round13-browser-auth-mobile.jpg`。
  - 网络：`/api/auth/me` → **200**（带 Cookie）、`/api/health` → 200、`/api/ulist?secids=…`（32 个代码）→ **200**；无东财 `ulist.np/get` 直连。
  - 收尾：关闭标签、停止 8008（job `pwsh-e9773ad981e049a5`）、删除临时数据目录（确认不存在）；真实 `users.json` 未动；仅 8766 PID 468 / 8787 PID 3932 在监听。
- **结论**：移动端正式鉴权（AUTH ON）下 登录 → Cookie → `/api/auth/me` 200 → 移动端页面 → `/api/ulist`（academic）200 全链路通过真实浏览器验收；桌面正式鉴权第 11 轮已验。仍未替换/待做：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 225 只）；`daily_bars_long.js` 底座；正式鉴权下分时图复验。

### 第 14 阶段补充（2026-12-20）· 历史日K预下载第四批 100 只（累计 325 只 / 103,077 行）+ 正式鉴权下分时图复验

- **预下载第四批 100 只（后台 job `pwsh-d59e2da1bbf549fb`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 225 只后取前 100 只（`000919,000922,000925,000933,000935,000938,000948,000953 … 002008,002009,002010`；清单 `reports/evidence/dsh-round14-kline-batch4-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=31077`（本次非 32000：部分代码历史不足 320 个交易日），耗时 **211.1s**；存档 `reports/evidence/dsh-round14-kline-sync-batch4.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=31077`；默认缓存现 **325 个 JSON / 12.52 MB / 累计 103,077 行**（72,000 + 31,077）。
  - 模块级热读（默认缓存，无网络）：`0.000919,0.000922,0.000925` → served=true / **12ms** / `list=3, src=academic-research`：000919 `firstClose=7.71, closes 30 [6.26..5.59], close60=6.47`；000922 `firstClose=11.32, closes [9.65..9.66], close60=11.94`；000925 `firstClose=8.88, closes [7.05..6.36], close60=7.97`；`0.002008,0.002009,0.002010` → **2ms** / `list=3`：002008 `firstClose=42.51, close60=94.81`；002009 `firstClose=22.16, close60=15.52`；002010 `firstClose=5.98, close60=4.52`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17225 → 17325 文件 / 431 → 435 MB**（ws_size 实测 files=17325, mb=434.9；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **325 / 2628** 只（约 12.4%），累计 103,077 行；剩余约 2303 只、按 ~2.1s/只估算约 81 分钟，可继续分批。
- **正式鉴权（AUTH ON）下分时图复验（隔离临时数据目录；无代码变更）**：
  - 环境：`robocopy D:\dsh\data → %TEMP%\dsh-auth-e2e-data`（15,695 文件，11.5s），删除**临时副本** `users.json`/`sessions.json`（真实用户库未动）；启动 8008 **不设 `AUTH_OFF`**、`DSH_DATA_DIR=%TEMP%\dsh-auth-e2e-data`、计时器 `*_OFF=1`、五个 `ACADEMIC_*_PRIMARY=1`、`ACADEMIC_KLINE_CACHE_DIR=D:\dsh\data\academic_kline`、`ACADEMIC_API_BASE=http://127.0.0.1:8787`；`POST /api/auth/register` 创建临时普通用户 `e2e_tester`；无 Cookie `/api/auth/me` → **401**。
  - 真实 Chrome：打开 `/login?next=%2Fstorage_dashboard.html%3Fv%3D277` → 填表登录 → 跳转 `storage_dashboard.html?v=277`；点击首行「紫光国微（002049）」→ 弹出业绩快照 → 点击「分时」标签 → 「资金流曲线」图正常渲染（约 240 个点；琥珀色线=涨跌幅）→ 截图 `reports/evidence/dsh-round14-browser-auth-chart.jpg`。
  - 网络（均带登录 Cookie）：`/api/auth/me` 200、`/api/health` 200、`/api/ulist?secids=…`（32 codes）200、`/api/px?secid=0.002049&klt=1&fqt=1&beg=20261220&end=20261220` → **200**、`/api/txmin?code=002049` → **200**、`https://push2.eastmoney.com/api/qt/stock/fflow/kline/get?lmt=0&secid=0.002049&klt=1&…` → **200**（分钟级资金流线仍东财直连，与设计一致）；无东财 `ulist.np/get` 直连。
  - 收尾：关闭标签、停止 8008（job `pwsh-fa762367e6f44a6e`）、删除临时数据目录（确认不存在）；真实 `users.json` 未动；仅 8766 PID 468 / 8787 PID 3932 在监听。
- **结论**：正式鉴权（AUTH ON）下桌面首屏/移动端首屏/分时图均已通过真实浏览器验收；`/api/px`、`/api/txmin` 命中学术主源，分钟级资金流 `klt=1` 仍东财直连。仍未替换/待做：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 325 只）；`daily_bars_long.js` 底座。

### 第 15 阶段补充（2026-12-20）· 历史日K预下载第五批 100 只（累计 425 只 / 135,077 行）

- **预下载第五批 100 只（后台 job `pwsh-ad1d710af08f4661`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 325 只后取前 100 只（`002015,002017,002019,002021,002025,002026,002027,002028 … 002173,002175,002176`；清单 `reports/evidence/dsh-round15-kline-batch5-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **216s**（≈2.16s/只）；存档 `reports/evidence/dsh-round15-kline-sync-batch5.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **425 个 JSON / 16.4 MB / 累计 135,077 行**（103,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002015,0.002017,0.002019` → served=true / **12ms** / `list=3, src=academic-research`：002015 `firstClose=10.09, closes 30 [13.43..9.37], close60=16.09`；002017 `firstClose=23.03, closes [12.48..18.46], close60=14.1`；002019 `firstClose=12.5, closes [9.43..8.18], close60=9.28`；`0.002173,0.002175,0.002176` → **1ms** / `list=3`：002173 `firstClose=23.66, close60=17.53`；002175 `firstClose=4.44, close60=2.5`；002176 `firstClose=9.91, close60=8.53`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17325 → 17425 文件 / 435 → 439 MB**（ws_size 实测 files=17425, mb=438.77；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **425 / 2628** 只（约 16.2%），累计 135,077 行；剩余约 2203 只、按 ~2.1s/只估算约 78 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 425 只）；`daily_bars_long.js` 底座。

### 第 16 阶段补充（2026-12-20）· 历史日K预下载第六批 100 只（累计 525 只 / 167,077 行）+ `/api/fx` 可行调研

- **预下载第六批 100 只（后台 job `pwsh-d157b98ad4df41f8`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 425 只后取前 100 只（`002177,002178,002179,002181,002183,002186,002187,002190 … 002343,002344,002345`；清单 `reports/evidence/dsh-round16-kline-batch6-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **214.2s**（≈2.14s/只）；存档 `reports/evidence/dsh-round16-kline-sync-batch6.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **525 个 JSON / 20.28 MB / 累计 167,077 行**（135,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002177,0.002178,0.002179` → served=true / **11ms** / `list=3, src=academic-research`：002177 `firstClose=8.62, closes 30 [5.11..4.7], close60=5.61`；002178 `firstClose=6.5, closes [4.52..4.18], close60=4.63`；002179 `firstClose=35.22, closes [34.34..34.08], close60=34.78`；`0.002343,0.002344,0.002345` → **1ms** / `list=3`：002343 `firstClose=7.21, close60=5.63`；002344 `firstClose=4.68, close60=3.99`；002345 `firstClose=11.82, close60=8.64`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17425 → 17525 文件 / 439 → 443 MB**（ws_size 实测 files=17525, mb=442.65；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **525 / 2628** 只（约 20.0%），累计 167,077 行；剩余约 2103 只、按 ~2.1s/只估算约 74 分钟，可继续分批。
- **`/api/fx` 替换可行调研（仅调研，未改代码）**：D:\dsh `serveFx` 走新浪 `hq.sinajs.cn/list=fx_susdcnh,fx_susdcny` 返回 `{cnh:{time,price,chg,pct}, cny:{...}}` 的实时离岸/在岸人民币。AKShare 1.20.81 有 `fx_realtime_em` / `fx_spot_quote` / `fx_quote_baidu` 等函数（无 `forex_spot_em`/`forex_hist_em`）；实测 `ak.fx_realtime_em()` 触发 **Push2RateLimitError**（东财 push2 限流，提示等待约 5 分钟以上且不要重复调用）。结论：暂不将 `/api/fx` 接入 academic（东财实时外汇接口在当前限流环境下不稳定，且 academic catalog 目前没有 FX 能力；需新增 capability/字段/Provider/bridge 并由合规评估后才可做）；D:\dsh `/api/fx` 维持原新浪链路。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 525 只）；`daily_bars_long.js` 底座。

### 第 17 阶段补充（2026-12-20）· 历史日K预下载第七批 100 只（累计 625 只 / 199,077 行）

- **预下载第七批 100 只（后台 job `pwsh-ca3d94dbc6e8491b`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 525 只后取前 100 只（`002346,002347,002348,002351,002352,002353,002354,002355 … 002519,002520,002526`；清单 `reports/evidence/dsh-round17-kline-batch7-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **216.1s**（≈2.16s/只）；存档 `reports/evidence/dsh-round17-kline-sync-batch7.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **625 个 JSON / 24.16 MB / 累计 199,077 行**（167,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002346,0.002347,0.002348` → served=true / **12ms** / `list=3, src=academic-research`：002346 `firstClose=19.46, closes 30 [13.98..14.11], close60=18.48`；002347 `firstClose=13.14, closes [7..5.74], close60=5.88`；002348 `firstClose=6.16, closes [6.86..7.04], close60=10.54`；`0.002519,0.002520,0.002526` → **1ms** / `list=3`：002519 `firstClose=7.13, close60=5.98`；002520 `firstClose=6.23, close60=6.17`；002526 `firstClose=3.57, close60=2.64`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17525 → 17625 文件 / 443 → 447 MB**（ws_size 实测 files=17625, mb=446.53；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **625 / 2628** 只（约 23.8%），累计 199,077 行；剩余约 2003 只、按 ~2.1s/只估算约 70 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 625 只）；`daily_bars_long.js` 底座。

### 第 18 阶段补充（2026-12-20）· 历史日K预下载第八批 100 只（累计 725 只 / 231,077 行）

- **预下载第八批 100 只（后台 job `pwsh-6cf572670bd4499f`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 625 只后取前 100 只（`002527,002528,002529,002531,002532,002533,002534,002535 … 002688,002691,002692`；清单 `reports/evidence/dsh-round18-kline-batch8-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **214.9s**（≈2.15s/只）；存档 `reports/evidence/dsh-round18-kline-sync-batch8.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **725 个 JSON / 28.03 MB / 累计 231,077 行**（199,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002527,0.002528,0.002529` → served=true / **12ms** / `list=3, src=academic-research`：002527 `firstClose=16.96, closes 30 [10.36..10.88], close60=10.58`；002528 `firstClose=2.69, closes [5.87..5.33], close60=7.18`；002529 `firstClose=7.13, closes [6.25..5.07], close60=6.63`；`0.002688,0.002691,0.002692` → **1ms** / `list=3`：002688 `firstClose=5.93, close60=5.17`；002691 `firstClose=8.81, close60=4.26`；002692 `firstClose=5.08, close60=4.31`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17625 → 17725 文件 / 447 → 450 MB**（ws_size 实测 files=17725, mb=450.4；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **725 / 2628** 只（约 27.6%），累计 231,077 行；剩余约 1903 只、按 ~2.1s/只估算约 67 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 725 只）；`daily_bars_long.js` 底座。

### 第 19 阶段补充（2026-12-20）· 历史日K预下载第九批 100 只（累计 825 只 / 263,077 行）

- **预下载第九批 100 只（后台 job `pwsh-bb5ec14b085f40d7`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 725 只后取前 100 只（`002693,002695,002696,002697,002698,002702,002703,002706 … 002868,002869,002870`；清单 `reports/evidence/dsh-round19-kline-batch9-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **216s**（≈2.16s/只）；存档 `reports/evidence/dsh-round19-kline-sync-batch9.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **825 个 JSON / 31.92 MB / 累计 263,077 行**（231,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002693,0.002695,0.002696` → served=true / **11ms** / `list=3, src=academic-research`：002693 `firstClose=7.15, closes 30 [7.91..8.09], close60=8.91`；002695 `firstClose=11.75, closes [10.91..7.7], close60=10.66`；002696 `firstClose=7.22, closes [11.3..7.27], close60=6.54`；`0.002868,0.002869,0.002870` → **2ms** / `list=3`：002868 `firstClose=35.4, close60=22.82`；002869 `firstClose=23.64, close60=15.34`；002870 `firstClose=38.54, close60=50.75`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17725 → 17825 文件 / 450 → 454 MB**（ws_size 实测 files=17825, mb=454.3；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **825 / 2628** 只（约 31.4%），累计 263,077 行；剩余约 1803 只、按 ~2.1s/只估算约 63 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 825 只）；`daily_bars_long.js` 底座。

### 第 20 阶段补充（2026-12-20）· 历史日K预下载第十批 100 只（累计 925 只 / 295,077 行）

- **预下载第十批 100 只（后台 job `pwsh-9e510da09fb94e31`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 825 只后取前 100 只（`002871,002872,002876,002877,002881,002882,002885,002886 … 003036,003037,003038`；清单 `reports/evidence/dsh-round20-kline-batch10-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215s**（≈2.15s/只）；存档 `reports/evidence/dsh-round20-kline-sync-batch10.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **925 个 JSON / 35.82 MB / 累计 295,077 行**（263,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.002871,0.002872,0.002876` → served=true / **12ms** / `list=3, src=academic-research`：002871 `firstClose=18.04, closes 30 [13.97..12.16], close60=17.35`；002872 `firstClose=4.89, closes [6.21..7.05], close60=5.84`；002876 `firstClose=23.73, closes [27.93..26.94], close60=31.58`；`0.003036,0.003037,0.003038` → **2ms** / `list=3`：003036 `firstClose=15.93, close60=55.42`；003037 `firstClose=8.14, close60=5.72`；003038 `firstClose=15.9, close60=10.42`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17825 → 17925 文件 / 454 → 458 MB**（ws_size 实测 files=17925, mb=458.2；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **925 / 2628** 只（约 35.2%），累计 295,077 行；剩余约 1703 只、按 ~2.1s/只估算约 60 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 925 只）；`daily_bars_long.js` 底座。

### 第 21 阶段补充（2026-12-20）· 历史日K预下载第十一批 100 只（累计 1025 只 / 327,077 行）

- **预下载第十一批 100 只（后台 job `pwsh-4d1a7b2e489d4151`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 925 只后取前 100 只（`003039,003040,003041,003042,003043,003816,300002,300003 … 300285,300287,300294`；清单 `reports/evidence/dsh-round21-kline-batch11-codes.txt`）——本批开始覆盖创业板 300xxx。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **214.4s**（≈2.14s/只）；存档 `reports/evidence/dsh-round21-kline-sync-batch11.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1025 个 JSON / 39.73 MB / 累计 327,077 行**（295,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.003039,0.003040,0.003041` → served=true / **13ms** / `list=3, src=academic-research`：003039 `firstClose=17.29, closes 30 [11.95..12.54], close60=12.42`；003040 `firstClose=19.99, closes [12.51..12.05], close60=15.74`；003041 `firstClose=54.98, closes [32.64..32.21], close60=38.2`；`0.300285,0.300287,0.300294` → **1ms** / `list=3`：300285 `firstClose=28.85, close60=66.11`；300287 `firstClose=5.02, close60=3.52`；300294 `firstClose=22.9, close60=14.1`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **17925 → 18025 文件 / 458 → 462 MB**（ws_size 实测 files=18025, mb=462.1；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1025 / 2628** 只（约 39.0%），累计 327,077 行；剩余约 1603 只、按 ~2.1s/只估算约 57 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1025 只）；`daily_bars_long.js` 底座。

### 第 22 阶段补充（2026-12-20）· 历史日K预下载第十二批 100 只（累计 1125 只 / 359,077 行）

- **预下载第十二批 100 只（后台 job `pwsh-98db249933ff4f36`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1025 只后取前 100 只（`300299,300300,300308,300310,300311,300313,300316,300318 … 300563,300567,300568`，全部为创业板 300xxx；清单 `reports/evidence/dsh-round22-kline-batch12-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215.4s**（≈2.15s/只）；存档 `reports/evidence/dsh-round22-kline-sync-batch12.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1125 个 JSON / 43.65 MB / 累计 359,077 行**（327,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.300299,0.300300,0.300308` → served=true / **12ms** / `list=3, src=academic-research`：300299 `firstClose=7.4, closes 30 [6..4.72], close60=5.47`；300300 `firstClose=15.17, closes [9.63..8.71], close60=8.8`；300308 `firstClose=621.32, closes [452.03..452], close60=894.81`；`0.300563,0.300567,0.300568` → **1ms** / `list=3`：300563 `firstClose=38, close60=26.16`；300567 `firstClose=94.82, close60=204.77`；300568 `firstClose=15.4, close60=15.28`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18025 → 18125 文件 / 462 → 466 MB**（ws_size 实测 files=18125, mb=466.02；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1125 / 2628** 只（约 42.8%），累计 359,077 行；剩余约 1503 只、按 ~2.1s/只估算约 54 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1125 只）；`daily_bars_long.js` 底座。

### 第 23 阶段补充（2026-12-20）· 历史日K预下载第十三批 100 只（累计 1225 只 / 391,077 行）

- **预下载第十三批 100 只（后台 job `pwsh-463bd5c7a4d54f91`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1125 只后取前 100 只（`300570,300571,300572,300579,300580,300586,300587,300590 … 300809,300812,300814`，全部创业板 300xxx；清单 `reports/evidence/dsh-round23-kline-batch13-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **214.2s**（≈2.14s/只）；存档 `reports/evidence/dsh-round23-kline-sync-batch13.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1225 个 JSON / 47.57 MB / 累计 391,077 行**（359,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.300570,0.300571,0.300572` → served=true / **12ms** / `list=3, src=academic-research`：300570 `firstClose=119.37, closes 30 [102.15..126.26], close60=215.98`；300571 `firstClose=28.7, closes [24.43..23.46], close60=28.61`；300572 `firstClose=28.96, closes [21.9..20.26], close60=24.13`；`0.300809,0.300812,0.300814` → **2ms** / `list=3`：300809 `firstClose=37.32, close60=24.15`；300812 `firstClose=21.09, close60=19.64`；300814 `firstClose=76.6, close60=141.7`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18125 → 18225 文件 / 466 → 470 MB**（ws_size 实测 files=18225, mb=469.95；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1225 / 2628** 只（约 46.6%），累计 391,077 行；剩余约 1403 只、按 ~2.1s/只估算约 50 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1225 只）；`daily_bars_long.js` 底座。

### 第 24 阶段补充（2026-12-20）· 历史日K预下载第十四批 100 只（累计 1325 只 / 423,077 行）

- **预下载第十四批 100 只（后台 job `pwsh-8c41d55bdf5644c7`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1225 只后取前 100 只（`300815,300820,300821,300824,300825,300827,300829,300842 … 301165,301168,301171`，全部创业板；清单 `reports/evidence/dsh-round24-kline-batch14-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **214.7s**（≈2.15s/只）；存档 `reports/evidence/dsh-round24-kline-sync-batch14.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1325 个 JSON / 51.48 MB / 累计 423,077 行**（391,077 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`0.300815,0.300820,0.300821` → served=true / **15ms** / `list=3, src=academic-research`：300815 `firstClose=22.43, closes 30 [16.45..16.42], close60=14.26`；300820 `firstClose=48.59, closes [51.2..53.93], close60=68.5`；300821 `firstClose=12.03, closes [13.35..11.95], close60=15.23`；`0.301165,0.301168,0.301171` → **1ms** / `list=3`：301165 `firstClose=63.9, close60=116.08`；301168 `firstClose=45.85, close60=39.86`；301171 `firstClose=33.2, close60=33.94`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18225 → 18325 文件 / 470 → 474 MB**（ws_size 实测 files=18325, mb=473.85；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1325 / 2628** 只（约 50.4%），累计 423,077 行；剩余约 1303 只、按 ~2.1s/只估算约 46 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1325 只）；`daily_bars_long.js` 底座。

### 第 25 阶段补充（2026-12-20）· 历史日K预下载第十五批 100 只（累计 1425 只 / 452,825 行）

- **预下载第十五批 100 只（后台 job `pwsh-1a85830f4c9c447a`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1325 只后取前 100 只（`301172,301175,301177,301178,301189,301190,301191,301205 … 600018,600025,600026`；清单 `reports/evidence/dsh-round25-kline-batch15-codes.txt`）——本批从创业板 301xxx 过渡到沪市 600xxx（`1.` 前缀）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=29748`，耗时 **208.2s**（≈2.08s/只）；**rows=29748 < 32000**：部分代码（如较新的 301xxx）历史不足 320 个交易日，按实际可用行落盘，非失败；存档 `reports/evidence/dsh-round25-kline-sync-batch15.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=29748`；默认缓存现 **1425 个 JSON / 55.11 MB / 累计 452,825 行**（423,077 + 29,748）。
  - 模块级热读（默认缓存，无网络）：`0.301172,0.301175,0.301177` → served=true / **12ms** / `list=3, src=academic-research`：301172 `firstClose=18.02, closes 30 [14.5..14.13], close60=18.41`；301175 `firstClose=5.84, closes [5.75..5.61], close60=5.64`；301177 `firstClose=29.15, closes [21.42..19.36], close60=22.36`；`1.600018,1.600025,1.600026` → **1ms** / `list=3`：600018 `firstClose=5.19, close60=5.38`；600025 `firstClose=8.9, close60=9.73`；600026 `firstClose=11.03, close60=21.81`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18325 → 18425 文件 / 474 → 477 MB**（ws_size 实测 files=18425, mb=477.48；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1425 / 2628** 只（约 54.2%），累计 452,825 行；剩余约 1203 只、按 ~2.1s/只估算约 42 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1425 只）；`daily_bars_long.js` 底座。

### 第 26 阶段补充（2026-12-20）· 历史日K预下载第十六批 100 只（累计 1525 只 / 484,825 行）

- **预下载第十六批 100 只（后台 job `pwsh-7bdc0c3dfe5a4a27`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1425 只后取前 100 只（`600027,600028,600029,600030,600031,600032,600036,600038 … 600265,600272,600276`，全部沪市 `600xxx`，secid 前缀 `1.`；清单 `reports/evidence/dsh-round26-kline-batch16-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215.9s**（≈2.16s/只）；存档 `reports/evidence/dsh-round26-kline-sync-batch16.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1525 个 JSON / 58.98 MB / 累计 484,825 行**（452,825 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.600027,1.600028,1.600029` → served=true / **12ms** / `list=3, src=academic-research`：600027 `firstClose=4.87, closes 30 [5.16..5.04], close60=4.78`；600028 `firstClose=5.87, closes [5.8..5.67], close60=5.04`；600029 `firstClose=8.08, closes [5.14..5.13], close60=4.86`；`1.600265,1.600272,1.600276` → **2ms** / `list=3`：600265 `firstClose=20.17, close60=22.06`；600272 `firstClose=13.94, close60=15.04`；600276 `firstClose=62.88, close60=43.23`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18425 → 18525 文件 / 477 → 481 MB**（ws_size 实测 files=18525, mb=481.36；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1525 / 2628** 只（约 58.0%），累计 484,825 行；剩余约 1103 只、按 ~2.1s/只估算约 39 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1525 只）；`daily_bars_long.js` 底座。

### 第 27 阶段补充（2026-12-20）· 历史日K预下载第十七批 100 只（累计 1625 只 / 516,825 行）

- **预下载第十七批 100 只（后台 job `pwsh-66da36dce0064273`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1525 只后取前 100 只（`600280,600281,600289,600293,600295,600301,600302,600303 … 600522,600525,600527`，全部沪市 `600xxx`；清单 `reports/evidence/dsh-round27-kline-batch17-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215s**（≈2.15s/只）；存档 `reports/evidence/dsh-round27-kline-sync-batch17.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1625 个 JSON / 62.87 MB / 累计 516,825 行**（484,825 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.600280,1.600281,1.600289` → served=true / **12ms** / `list=3, src=academic-research`：600280 `firstClose=3.89, closes 30 [2.93..3.09], close60=2.96`；600281 `firstClose=5.95, closes [5.04..3.83], close60=4.61`；600289 `firstClose=6.68, closes [5.65..5.06], close60=4.14`；`1.600522,1.600525,1.600527` → **2ms** / `list=3`：600522 `firstClose=18.04, close60=36.39`；600525 `firstClose=3.71, close60=4.74`；600527 `firstClose=2.12, close60=2.2`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18525 → 18625 文件 / 481 → 485 MB**（ws_size 实测 files=18625, mb=485.25；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1625 / 2628** 只（约 61.8%），累计 516,825 行；剩余约 1003 只、按 ~2.1s/只估算约 36 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1625 只）；`daily_bars_long.js` 底座。

### 第 28 阶段补充（2026-12-20）· 历史日K预下载第十八批 100 只（累计 1725 只 / 548,825 行）

- **预下载第十八批 100 只（后台 job `pwsh-c5f02f481ae4426e`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1625 只后取前 100 只（`600530,600531,600536,600537,600539,600540,600545,600547 … 600753,600756,600758`，全部沪市 `600xxx`；清单 `reports/evidence/dsh-round28-kline-batch18-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215.3s**（≈2.15s/只）；存档 `reports/evidence/dsh-round28-kline-sync-batch18.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1725 个 JSON / 66.75 MB / 累计 548,825 行**（516,825 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.600530,1.600531,1.600536` → served=true / **12ms** / `list=3, src=academic-research`：600530 `firstClose=6.44, closes 30 [4.03..4.67], close60=3.73`；600531 `firstClose=12.38, closes [10..9.15], close60=11.98`；600536 `firstClose=46.74, closes [29.91..28.7], close60=31.07`；`1.600753,1.600756,1.600758` → **2ms** / `list=3`：600753 `firstClose=8.43, close60=11.99`；600756 `firstClose=18.82, close60=13.5`；600758 `firstClose=3.69, close60=3.67`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18625 → 18725 文件 / 485 → 489 MB**（ws_size 实测 files=18725, mb=489.12；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1725 / 2628** 只（约 65.6%），累计 548,825 行；剩余约 903 只、按 ~2.1s/只估算约 32 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1725 只）；`daily_bars_long.js` 底座。

### 第 29 阶段补充（2026-12-20）· 历史日K预下载第十九批 100 只（累计 1825 只 / 580,566 行）

- **预下载第十九批 100 只（后台 job `pwsh-60d11d9ac8a54093`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1725 只后取前 100 只（`600759,600760,600765,600769,600770,600776,600778,600783 … 601100,601106,601111`；本批从 `600xxx` 进入 `601xxx` 沪市主板；清单 `reports/evidence/dsh-round29-kline-batch19-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=31741`，耗时 **215.2s**（≈2.15s/只）；**rows=31,741 < 32,000**：部分代码历史不足 320 个交易日，按实际可用行落盘，非失败；存档 `reports/evidence/dsh-round29-kline-sync-batch19.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=31741`；默认缓存现 **1825 个 JSON / 70.6 MB / 累计 580,566 行**（548,825 + 31,741）。
  - 模块级热读（默认缓存，无网络）：`1.600759,1.600760,1.600765` → served=true / **12ms** / `list=3, src=academic-research`：600759 `firstClose=3.04, closes 30 [2.13..1.79], close60=2.35`；600760 `firstClose=57.88, closes [48.06..42.1], close60=44`；600765 `firstClose=19.03, closes [12.14..10.63], close60=13.32`；`1.601100,1.601106,1.601111` → **2ms** / `list=3`：601100 `firstClose=112.64, close60=93.19`；601106 `firstClose=4.03, close60=2.98`；601111 `firstClose=9.2, close60=5.77`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18725 → 18825 文件 / 489 → 493 MB**（ws_size 实测 files=18825, mb=492.98；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1825 / 2628** 只（约 69.4%），累计 580,566 行；剩余约 803 只、按 ~2.1s/只估算约 28 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1825 只）；`daily_bars_long.js` 底座。

### 第 30 阶段补充（2026-12-20）· 历史日K预下载第二十批 100 只（累计 1925 只 / 612,566 行）

- **预下载第二十批 100 只（后台 job `pwsh-ace8498f64994b98`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1825 只后取前 100 只（`601113,601118,601126,601127,601128,601133,601136,601138 … 603004,603007,603009`；覆盖沪市 `601xxx` 与 `603xxx` 主板；清单 `reports/evidence/dsh-round30-kline-batch20-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215s**（≈2.15s/只）；存档 `reports/evidence/dsh-round30-kline-sync-batch20.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **1925 个 JSON / 74.5 MB / 累计 612,566 行**（580,566 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.601113,1.601118,1.601126` → served=true / **12ms** / `list=3, src=academic-research`：601113 `firstClose=4.76, closes 30 [3.26..2.94], close60=3.4`；601118 `firstClose=5.61, closes [5.24..5.84], close60=6.23`；601126 `firstClose=29.14, closes [31.05..28.92], close60=39.22`；`1.603004,1.603007,1.603009` → **1ms** / `list=3`：603004 `firstClose=23.44, close60=18.56`；603007 `firstClose=5.75, close60=4.64`；603009 `firstClose=48.86, close60=47.37`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18825 → 18925 文件 / 493 → 497 MB**（ws_size 实测 files=18925, mb=496.88；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **1925 / 2628** 只（约 73.3%），累计 612,566 行；剩余约 703 只、按 ~2.1s/只估算约 25 分钟，可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 1925 只）；`daily_bars_long.js` 底座。

### 第 31 阶段补充（2026-12-20）· 历史日K预下载第二十一批 100 只（累计 2025 只 / 644,528 行）

- **预下载第二十一批 100 只（后台 job `pwsh-e2739f2726d549d2`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 1925 只后取前 100 只（`603011,603014,603015,603017,603018,603019,603021,603023 … 603215,603216,603219`，全部沪市 `603xxx`；清单 `reports/evidence/dsh-round31-kline-batch21-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=31962`，耗时 **213.9s**（≈2.14s/只）；**rows=31,962 < 32,000**：部分代码历史不足 320 个交易日，非失败；存档 `reports/evidence/dsh-round31-kline-sync-batch21.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=31962`；默认缓存现 **2025 个 JSON / 78.39 MB / 累计 644,528 行**（612,566 + 31,962）。
  - 模块级热读（默认缓存，无网络）：`1.603011,1.603014,1.603015` → served=true / **11ms** / `list=3, src=academic-research`：603011 `firstClose=24.78, closes 30 [17.2..19.93], close60=27.53`；603014 `firstClose=40.92, closes [34.06..33], close60=30.8`；603015 `firstClose=12.64, closes [9.91..9.66], close60=10.73`；`1.603215,1.603216,1.603219` → **2ms** / `list=3`：603215 `firstClose=22.33, close60=14.13`；603216 `firstClose=46.3, close60=20`；603219 `firstClose=17.02, close60=12.83`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **18925 → 19025 文件 / 497 → 501 MB**（ws_size 实测 files=19025, mb=500.77；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2025 / 2628** 只（约 77.1%），累计 644,528 行；剩余约 603 只、按 ~2.1s/只估算约 21 分钟（约 6 批），可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2025 只）；`daily_bars_long.js` 底座。

### 第 32 阶段补充（2026-12-20）· 历史日K预下载第二十二批 100 只（累计 2125 只 / 675,543 行）

- **预下载第二十二批 100 只（后台 job `pwsh-7604ab59cfec4f7d`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 2025 只后取前 100 只（`603220,603221,603222,603225,603226,603227,603228,603230 … 603499,603500,603501`，全部沪市 `603xxx`；清单 `reports/evidence/dsh-round32-kline-batch22-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=31015`，耗时 **212.5s**（≈2.13s/只）；**rows=31,015 < 32,000**：部分代码历史不足 320 个交易日，非失败；存档 `reports/evidence/dsh-round32-kline-sync-batch22.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=31015`；默认缓存现 **2125 个 JSON / 82.17 MB / 累计 675,543 行**（644,528 + 31,015）。
  - 模块级热读（默认缓存，无网络）：`1.603220,1.603221,1.603222` → served=true / **12ms** / `list=3, src=academic-research`：603220 `firstClose=21.68, closes 30 [14.6..15.11], close60=17.93`；603221 `firstClose=14.38, closes [17.88..14.1], close60=31.29`；603222 `firstClose=9.46, closes [7.03..6.46], close60=7.8`；`1.603499,1.603500,1.603501` → **2ms** / `list=3`：603499 `firstClose=14.87, close60=13.68`；603500 `firstClose=11.93, close60=9.1`；603501 `firstClose=128.64, close60=78.62`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **19025 → 19125 文件 / 501 → 505 MB**（ws_size 实测 files=19125, mb=504.55；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2125 / 2628** 只（约 80.9%），累计 675,543 行；剩余约 503 只、按 ~2.1s/只估算约 18 分钟（约 5 批），可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2125 只）；`daily_bars_long.js` 底座。

### 第 33 阶段补充（2026-12-20）· 历史日K预下载第二十三批 100 只（累计 2225 只 / 707,543 行）

- **预下载第二十三批 100 只（后台 job `pwsh-6e1137a9b003462d`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 2125 只后取前 100 只（`603516,603520,603528,603533,603536,603538,603551,603556 … 603823,603828,603838`，全部沪市 `603xxx`；清单 `reports/evidence/dsh-round33-kline-batch23-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **215.3s**（≈2.15s/只）；存档 `reports/evidence/dsh-round33-kline-sync-batch23.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **2225 个 JSON / 86.06 MB / 累计 707,543 行**（675,543 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.603516,1.603520,1.603528` → served=true / **12ms** / `list=3, src=academic-research`：603516 `firstClose=224.92, closes 30 [57.03..46.6], close60=85.58`；603520 `firstClose=9.5, closes [8.05..7.15], close60=8.38`；603528 `firstClose=10.26, closes [6.82..6.43], close60=6.48`；`1.603823,1.603828,1.603838` → **2ms** / `list=3`：603823 `firstClose=15.33, close60=57.6`；603828 `firstClose=8.8, close60=5.6`；603838 `firstClose=7.51, close60=12.3`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **19125 → 19225 文件 / 505 → 508 MB**（ws_size 实测 files=19225, mb=508.44；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2225 / 2628** 只（约 84.7%），累计 707,543 行；剩余约 403 只、按 ~2.1s/只估算约 14 分钟（约 4 批），可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2225 只）；`daily_bars_long.js` 底座。

### 第 34 阶段补充（2026-12-20）· 历史日K预下载第二十四批 100 只（累计 2325 只 / 739,543 行）

- **预下载第二十四批 100 只（后台 job `pwsh-1e534a4209344b23`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 2225 只后取前 100 只（`603843,603859,603861,603871,603876,603877,603880,603881 … 605303,605318,605337`；覆盖沪市 `603xxx` 与 `605xxx`；清单 `reports/evidence/dsh-round34-kline-batch24-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **224.1s**（≈2.24s/只）；存档 `reports/evidence/dsh-round34-kline-sync-batch24.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **2325 个 JSON / 89.96 MB / 累计 739,543 行**（707,543 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.603843,1.603859,1.603861` → served=true / **12ms** / `list=3, src=academic-research`：603843 `firstClose=5.64, closes 30 [4.92..2.97], close60=6.77`；603859 `firstClose=44.13, closes [37.83..33.45], close60=37.96`；603861 `firstClose=12.7, closes [10.27..10.11], close60=11.08`；`1.605303,1.605318,1.605337` → **1ms** / `list=3`：605303 `firstClose=17.64, close60=24.83`；605318 `firstClose=63.42, close60=76.12`；605337 `firstClose=11.56, close60=8.68`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **19225 → 19325 文件 / 508 → 512 MB**（ws_size 实测 files=19325, mb=512.34；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2325 / 2628** 只（约 88.5%），累计 739,543 行；剩余约 303 只、按 ~2.1s/只估算约 11 分钟（约 3 批），可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2325 只）；`daily_bars_long.js` 底座。

### 第 35 阶段补充（2026-12-20）· 历史日K预下载第二十五批 100 只（累计 2425 只 / 771,543 行）

- **预下载第二十五批 100 只（后台 job `pwsh-2fca032b28ed40e3`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 2325 只后取前 100 只（`605338,605339,605358,605366,605376,605378,605388,605389 … 688223,688225,688227`；从沪市 `605xxx` 进入科创板 `688xxx`；清单 `reports/evidence/dsh-round35-kline-batch25-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **219.2s**（≈2.19s/只）；存档 `reports/evidence/dsh-round35-kline-sync-batch25.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **2425 个 JSON / 93.97 MB / 累计 771,543 行**（739,543 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.605338,1.605339,1.605358` → served=true / **13ms** / `list=3, src=academic-research`：605338 `firstClose=29.7, closes 30 [20.38..22.68], close60=17.16`；605339 `firstClose=19.47, closes [14.78..12.15], close60=12.76`；605358 `firstClose=38.15, closes [30.61..28.72], close60=45.27`；`1.688223,1.688225,1.688227` → **2ms** / `list=3`：688223 `firstClose=5.7, close60=3.74`；688225 `firstClose=19.57, close60=13.1`；688227 `firstClose=70.5, close60=69.53`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **19325 → 19425 文件 / 512 → 516 MB**（ws_size 实测 files=19425, mb=516.34；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2425 / 2628** 只（约 92.3%），累计 771,543 行；剩余约 203 只、按 ~2.1s/只估算约 8 分钟（约 2 批），可继续分批。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2425 只）；`daily_bars_long.js` 底座。

### 第 36 阶段补充（2026-12-20）· 历史日K预下载第二十六批 100 只（累计 2525 只 / 803,543 行）

- **预下载第二十六批 100 只（后台 job `pwsh-c3360ba8aa004bc7`，exit 0）**：
  - 选码：从 `DAILY_BARS` 2,628 只中排除已缓存 2425 只后取前 100 只（`688233,688235,688237,688239,688244,688247,688248,688249 … 688596,688599,688600`，全部科创板 `688xxx`；清单 `reports/evidence/dsh-round36-kline-batch26-codes.txt`）。
  - `node tools/academic_kline_sync.js --codes "<100 只>" --json`（默认 `D:\dsh\data\academic_kline`）→ `total=100, synced=100, skipped=0, failed=0, rows=32000`，耗时 **235.5s**（≈2.36s/只）；存档 `reports/evidence/dsh-round36-kline-sync-batch26.json`。
  - 第二次（TTL 6h 内）：`synced=0, skipped=100, failed=0, rows=32000`；默认缓存现 **2525 个 JSON / 97.98 MB / 累计 803,543 行**（771,543 + 32,000）。
  - 模块级热读（默认缓存，无网络）：`1.688233,1.688235,1.688237` → served=true / **12ms** / `list=3, src=academic-research`：688233 `firstClose=74.38, closes 30 [62.4..57.09], close60=100.18`；688235 `firstClose=300.89, closes [285..289.68], close60=255.41`；688237 `firstClose=48.59, closes [57.49..54.85], close60=57.24`；`1.688596,1.688599,1.688600` → **2ms** / `list=3`：688596 `firstClose=32.84, close60=65.36`；688599 `firstClose=17.03, close60=10.8`；688600 `firstClose=25.56, close60=34.16`；`stat.fetches=0`（磁盘命中）。
  - D:\dsh 门禁：工作树 **19425 → 19525 文件 / 516 → 520 MB**（ws_size 实测 files=19525, mb=520.35；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
  - 进度：已预下载 **2525 / 2628** 只（约 96.1%），累计 803,543 行；剩余约 103 只、按 ~2.1s/只估算约 4 分钟（1 批发完余量 + 约 3 只收尾），可下一轮完成全池。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；全池 2628 只预下载（已 2525 只）；`daily_bars_long.js` 底座。

### 第 37 阶段补充（2026-12-20）· 全池 2628 只日K预下载完成（831,559 行 / 101.45 MB）

- **第二十七批 100 只 + 第二十八批 3 只（收尾）**：
  - 第二十七批：`688605,688606,688608 … 920819,920870,920895`（科创板 `688xxx` → 北交所 `920xxx`；清单 `reports/evidence/dsh-round37-kline-batch27-codes.txt`）；后台 job `pwsh-30e10d2929054c05` exit 0 → `total=100, synced=100, skipped=0, failed=0, rows=27056`，耗时 **240.1s**（≈2.4s/只；**rows=27,056 明显低于 32,000**：北交所等部分代码历史不足 320 个交易日，按实际可用行落盘，非失败）；存档 `reports/evidence/dsh-round37-kline-sync-batch27.json`；二次运行 `skipped=100, rows=27056`。
  - 第二十八批（全池最后 3 只）：`920906,920924,920961`（清单 `reports/evidence/dsh-round37-kline-batch28-codes.txt`）；`total=3, synced=3, skipped=0, failed=0, rows=960`，耗时 **9.7s**；存档 `reports/evidence/dsh-round37-kline-sync-batch28.json`；二次 `skipped=3, rows=960`。
  - **全池缓存现状：2628 个 JSON / 101.45 MB / 累计 831,559 行**（803,543 + 27,056 + 960）。
- **全池核对（脚本逐文件解析，结果存档 `reports/evidence/dsh-round37-kline-pool-verification.txt`）**：
  - `DAILY_BARS` 代码 2628 个 vs 缓存文件 2628 个：`missing=0, extra=0`（一一对应）。
  - 全部 JSON 可解析、`code` 与文件名一致、`source="academic-research"`、`fetchedAt` 为数值毫秒时间戳、每行 `date`(YYYY-MM-DD)/`open/high/low/close` 数值有效：`badFiles=0, rowBad=0`（逐行校验 831,559 行）。
  - 行数分布：`maxRows=320`（000001），`minRows=24`（920309）；恰好 320 行的 2573 个，<320 行的 **55 个**（新股/北交所等历史不足，属正常）；总行数 **831,559**（≠ 2628×320 = 840,960，差额为这 55 个不足 320 行所致）。
  - 日期覆盖：`2024-02-06..2026-12-18`；`distinctFetchedAt=2628`，抓取时间范围 `2026-12-19T18:02:51Z .. 2026-12-20T06:05:15Z`（跨两天分批）。
- **模块级热读（默认缓存，无网络）**：`1.688605,1.688606,1.688608` → served=true / **12ms** / `list=3, src=academic-research`：688605 `firstClose=64.93, close60=87.05`；688606 `firstClose=63.65, close60=44.6`；688608 `firstClose=169.8, close60=96`；`0.920906,0.920924,0.920961`（北交所在 8787 secid 前缀为 `0.`）→ **1ms** / `list=3`：920906 `firstClose=28.821, close60=15.01`；920924 `firstClose=21.32, close60=14.15`；920961 `firstClose=27.8, close60=18.92`；`stat.fetches=0`（磁盘命中）。
- **D:\dsh 门禁**：工作树 **19525 → 19628 文件 / 520 → 524 MB**（ws_size 实测 files=19628, mb=523.83；`AGENTS.md` 同步）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / 1162 处；`pack_deploy --check` 通过；`test_dashboard` 仍仅 6 项既有数据覆盖告警。
- **服务状态**：8787 PID 3932（监听）、8766 PID 468（监听）；`GET /api/v1/health` → 200；8008 无监听。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座（仍为 D:\dsh 原有 640 根日线）；全池预下载已完成，但缓存 TTL 6h 过期后访问会回源刷新（不自动后台更新）。

### 第 38 阶段补充（2026-12-20）· `academic_kline_sync.js` 新增选码/增量刷新（`--pool` / `--only-missing` / `--only-stale` / `--list`）

- **动机**：全池 2628 只预下载完成后，例行刷新需要能从“全池 + 本地缓存 TTL 状态”自动选出该更新的代码，不必再靠临时脚本人工挑码。
- **CLI 变更（D:\dsh\tools\academic_kline_sync.js）**：
  - `--pool`：从 `<DATA>/daily_bars.js`（DATA 取 `../data_root.js` 的 `DATA`，遵循 `DSH_DATA_DIR`）用正则 `/"(\d{6})"\s*:\s*\{/g` 读取顶层 6 位代码键（保序去重，不 eval 数据文件；实测 2628 只，首 000001 末 920961）。
  - `--only-missing`：只保留无有效磁盘缓存的代码（`AK.readDisk` 为 null：缺失/损坏/空 rows）。
  - `--only-stale`：只保留“无有效缓存 或 已超过 TTL”的代码（`Date.now() - fetchedAt >= AK.ttlOf(env)`，TTL 由 `ACADEMIC_KLINE_CACHE_TTL_MS` 决定，默认 6h）——日常刷新用这一个开关即可。
  - `--list`：只输出选中的代码（纯文本每行一个；`--json` 输出 `{total, codes}`），不取数、不写缓存（dry-run）；`--limit N` 在过滤后截前 N 个。
  - 所有输入代码统一标准化（去 `sh/sz/bj` 前缀、去重、只留 6 位）；新增 `module.exports = { main, parseArgs, normalizeCodes, needsFetch, loadPoolCodes }`；全池同时提供时 apply 顺序：codes/codes-file/pool → 标准化 → 过滤 → limit → list 或 sync。`syncCodes` 模块逻辑未改（仍串行回源 + TTL 跳过 + `--force` 重取）。
- **离线测试（`node test/test_academic_kline.js`，D:\dsh）**：**35/35 通过**（原 29 + 新增 6 项）：`--help` 新标志；`--only-missing`（有缓存 tmpSync→0 个、空 tmpEmpty→2 个）；`--only-stale`（TTL 内→0 个、`ACADEMIC_KLINE_CACHE_TTL_MS=0`→2 个）；`--pool` 用临时 `DSH_DATA_DIR` 的最小 `daily_bars.js` → 3 只保序去重；`--pool --only-missing --limit 2` → 前 2 只；`--list` 文本标准化去前缀/去重。
- **真实全池选码冒烟（`--list`，不取数不写缓存）**：`--pool --list --json` → `total=2628, first=000001, last=920961`；`--pool --only-missing` → `total=0`；`--pool --only-stale`（默认 TTL 6h）→ `total=2225`（首 000001 末 603986），fresh=403（近 6h 内抓取的批次 19–28 等）。证据 `reports/evidence/dsh-round38-cli-selection-and-refresh.txt`。
- **真实增量刷新冒烟**：`node tools/academic_kline_sync.js --pool --only-stale --limit 2 --json` → `total=2, synced=2, skipped=0, failed=0, rows=640`，**5.3s**，exit 0；随后 `--only-stale --list` → `2225 → 2223`（首 2 只变为 000010,000011），`--only-missing` 仍 `0`；`000001.json` 的 `fetchedAt` 由 `1797704033207`（2026-12-19T18:13:53Z）更新为 `1797747068176`（2026-12-20T06:11:08Z）、`000002.json` → `1797747070424`（06:11:10Z）；缓存目录仍 **2628 文件 / 101.45 MB**（覆盖写 2 个文件，文件数不变）。
- **D:\dsh 门禁**：`lint` 通过；`acceptance` 16/16；`check_requires` **618 个 .js / 1163 处**（+1：CLI 新增 `require("../data_root.js")`；`AGENTS.md` 同步 1162→1163）；`pack_deploy --check` 通过；`test_dashboard` 通过 604 / 失败 6（既有数据覆盖告警）；`ws_size` 不变（files=19628, mb=523.83）。
- **口径**：`--only-stale` 是“按需刷新”工具（不自动运行、不设定时任务）；全池刷新可 `node tools/academic_kline_sync.js --pool --only-stale --json`（TTL 6h 下通常每次约数千只串行，约 2.2s/只，注意耗时与上游限流）；`--force` 仍可强制重取（与过滤叠加时先过滤再强制取）。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座（仍 640 根日线）。

### 第 39 阶段补充（2026-12-20）· 目标① 实测：预下载全池本地读高并发基准（`academic_kline.serve`，模块级、无网络）

- **目的**：用全池 2628 只已预下载缓存量化“历史数据先下载保存 → 高并发读本地”的实际吞吐/延迟（目标①）。脚本 `reports/evidence/dsh-round39-local-read-bench.cjs`，输出 `reports/evidence/dsh-round39-local-read-bench.txt`；本轮无仓库代码变更（仅新增证据/文档）。
- **方法**：直接调用 `D:\dsh\src\server\academic_kline.js` 的 `serve(res, secids, {env})`（D:\dsh `/api/kline` 的 academic 主源模块，进程内模拟并发客户端；非 HTTP/8008 端到端）。缓存目录 `D:\dsh\data\academic_kline`（2628 文件 / 101.45MB）；`ACADEMIC_KLINE_CACHE_TTL_MS=30d`（容许上限 2592000000）使预下载文件视为新鲜，从而只测 memory/disk 命中路径、**不回源**；`ACADEMIC_API_KEY` 为占位符（未发任何请求）。
- **PASS1 冷内存 → 磁盘**（263 个请求，每请求 10 只 secid，轮转覆盖 2628 只；并发 16）：`ok=263/263, fail=0, items=2628, badShape=0`；wall **980ms** ≈ **268 rps / 2682 codes/s**；延迟 p50 **58ms** / p95 77ms / p99 80ms / max 81ms；`stat: fetches=0, diskHits=2628, memHits=0, staleHits=0`（零上游）。
- **PASS2 热内存（同一批 263 请求，不清内存）**：`ok=263/263, items=2628`；wall **281ms** ≈ **936 rps / 9352 codes/s**；p50 **20ms** / p95 25ms / p99 25ms / max 25ms；`stat: memHits=2628, diskHits=0, fetches=0`。
- **PASS3 单只请求风暴**（2000 个随机单只 secid 请求，并发 32）：`ok=2000/2000, items=2000`；wall **317ms** ≈ **6309 rps**；p50 **4ms** / p95 10ms / p99 11ms / max 12ms；`stat: memHits=1364, diskHits=636（重复代码二次走盘）, fetches=0`。
- **PASS4 默认 TTL 6h 过期 + 注入上游失败（回源失败兜底）**：`ACADEMIC_KLINE_CACHE_TTL_MS=21600000`，注入 `http.get` 立即 `ECONNREFUSED`（**不触真实网络**）；263 请求 / 并发 16 → `ok=263/263, items=2628, badShape=0`；wall **1487ms** ≈ 177 rps；p50 96ms / p95 212ms / p99 218ms / max 223ms；`stat: fetches=2223, fetchOk=0, fetchFail=2223, diskHits=405（TTL 内）, staleHits=2223` —— 已过期的 2223 只全部走“回源失败 → 用磁盘旧数据（stale）”兜底仍返回 200，数据未丢失（此时 405 只仍在 TTL 内：第 38 轮刷新 2 只 + 最近批次）。
- **解读**：① 本地命中路径（内存/磁盘）在单进程内可达 **数百~数千 rps、p99 ≤ 80ms（磁盘）/ ≤ 25ms（内存）**，完全不占上游；② 冷启动首次批量读盘约 0.98s 覆盖全池（≈100MB JSON 解析）；③ 默认 TTL 6h 过期后每次读取会先尝试回源（8787 realtime kline → AKShare），失败才回退 stale；若上游慢/限流，延迟会显著高于本地命中（PASS4 的 96ms 是注入的立即失败；真实上游每只约 2s 量级）→ 如需纯本地读为主，建议按需调大 `ACADEMIC_KLINE_CACHE_TTL_MS`（上限 30 天）或定期 `--pool --only-stale` 刷新；④ 本基准为**模块级、单进程事件循环、内存+磁盘**，不含 D:\dsh HTTP 路由、鉴权、前端渲染与 8008 端到端；也不是 8787 实时网关的压测（后者见第 2.3/2.4 节）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座（仍 640 根日线）。

### 第 11 阶段补充（2026-12-24）· 缓存治理 + 指标 + gzip + DuckDB 读模型 + 4 worker/限流落地

- **共享缓存 TTL-GC / 容量上限**（`src/cache_gc.js` + `src/realtime_gateway.js` + `src/cache.js` + `config/realtime_policy.json`）：
  - `cache` 新增 `gc_interval_ms=300000`、`max_disk_bytes=1073741824`、`gc_grace_ms=600000`（删除重复的 `blockTrade` 键）；网关启动后约 2 s 首扫 + 每 5 分钟清理：损坏/孤儿（当前 namespace 不可达）→ 超过 `staleUntil+grace` → 超容量按 `storedAt` 最旧淘汰；陈旧 `.lock` 目录与 `.tmp` 文件清理。`sweepSharedCache()` 可手工调用；`statsSnapshot()` 含 `gc_runs/gc_removed_bytes/gc_removed_files/last_gc/cache{...}`。
  - provider 文件缓存：`FileCache.write` 后按 `ACADEMIC_CACHE_GC_INTERVAL_MS` 节流触发 TTL-GC + `ACADEMIC_PROVIDER_CACHE_MAX_BYTES`（默认 512 MiB）容量限制。
  - CLI `node tools/cache_gc.js status|run [--dry-run] [--json]`。实测：开工前 `.cache/realtime` 6,332 文件 / 428.21 MiB（6,088 个 / 405.33 MiB 已过期）、provider 110 / 2.22 MiB、`.cache` 446.7 MiB；重启后自动回收，手工 `run` 后 realtime 47 文件 / 3.87 MiB（expired 0）、provider 9 文件 / 174 KB（该次删 3 个过期文件 5,086 字节），`.cache` 合计约 20.6 MiB。证据：`reports/evidence/cache-before-20261224.json`、`cache-gc-run-20261224.json`、`cache-status-after-20261224.json`。
  - 测试：`test/cache_gc.test.js` 4 项（TTL/孤儿/损坏/陈旧锁与 tmp、grace、容量最旧淘汰、provider TTL+容量+节流、网关 sweep + statsSnapshot）。
- **观测与压缩**：
  - 新增 `GET /api/v1/metrics`（需鉴权；**不计入** per-IP 限流与每日额度；每 worker 独立）：`process`、`http`（status_counts/rate_limited/quota_exceeded/auth_failed/gzip_responses）、`rate_limit`（configured/effective/tracked_ips/allowed_total/limited_total）、`quota`、`realtime`（`statsSnapshot()`）、`archive`（view_builds/view_reuses/capability_loads/capability_load_ms/query_cache_hits/misses）、`read_model`（hits/cache_hits/misses/stale/errors/last_query_ms）、`cache.realtime/provider` 只读扫描。OpenAPI 增 `getMetrics`；`test/admin.test.js` REST 端点数 12→13 并断言 metrics 端点。
  - gzip：`api/server.js` 的 `sendBody` 对 ≥1 KiB 的 JSON 与导出响应按 `Accept-Encoding` 协商 gzip（`Vary: Accept-Encoding`；<1 KiB 不压缩；失败退回 identity）。实测（`reports/evidence/gzip-bench-20261224.json`）：全能力 `archive` 97,273→13,449 B（13.8%）；`quote` 41,343→6,497 B（15.7%）；JSONL 导出 5,527,740→372,056 B（6.7%）；CSV 导出 4,288,885→356,967 B（8.3%）；单请求耗时小幅增加（全能力 3.17→3.44 ms、JSONL 导出 43.74→68.49 ms）。
  - 测试：`test/http_gzip_metrics.test.js` 3 项。
- **DuckDB 派生读模型**（`src/read_model.js` + `tools/read_model.js` + `src/data_access.js` + `api/server.js` + `src/query_batch.js` + `mcp/server.js`）：
  - 引入 `@duckdb/node-api@2.0.1-r.2`（`package.json` + `package-lock.json`；缺失模块或 `ACADEMIC_READMODEL=off` 时自动回退 JSONL）。模型文件位于 `.cache/readmodel`（`ACADEMIC_READ_MODEL_DIR` 可覆盖），版本化文件 + `current.json`（含 manifest 指纹 `mtimeNs:size:ino`）；模型 v2 表：`records`、`latest_cap`、`latest_all`、`cap_counts`、`facets`、`meta`（构建期预去重与预计算，避免查询期窗口排序）。
  - 新增 `queryArchiveAsync()` / `exportArchiveAsync()`：读模型与当前 manifest 指纹一致时走 SQL（`meta.read_model.engine="duckdb"`），否则自动回退同步 `queryArchive`（JSONL 视图，保持语义与旧接口）。HTTP `/api/v1/archive*`、`/api/v1/archive/export`、批量归档项、MCP `query_archive` 均已走异步入口；`queryArchive` 保留为回退与双跑基线。
  - CLI：`node tools/read_model.js build|status|verify [--json]`（`package.json` 增 `readmodel:build/status/verify`）。当前模型 `readmodel-cf5ea6a594cc5161-v2.duckdb`：13,381,632 字节 / 9,907 行 / 100 有记录能力；`verify` → **PASS checked=311 failures=0 fallbacks=0**（约 3.3–6.1 s）。未缓存唯一过滤 30 个查询键：DuckDB 253.6 ms vs JSONL 343.7 ms；热查询（结果缓存）约 0.4 ms。读模型路径 HTTP 单进程基准（`reports/evidence/query-bench-duckdb-20261224.json`）：`archive/quote` 717/859/916 rps（并发 1/32/128，p99 2.24/58.23/297.88 ms）、全能力 452/464/454 rps（p99 7.29/96.79/567.71 ms）、batch 20 项 92/97.7/97.6 HTTP rps（约 1,840–1,954 查询/秒）。热路径吞吐相对 JSONL 视图略降（全能力约 20%），换取了更大数据量/唯一过滤键下的 SQL 索引化路径；需更高吞吐时直接加 worker 或 `ACADEMIC_READMODEL=off`。
  - 测试：`test/read_model.test.js` 2 项（多组查询/sync 逐字段一致、导出逐字节一致、非法参数同报错、verify、归档追加后 stale 自动回退与重建恢复）。
- **8787 运行配置**：原单进程 PID 18236 已停止；现以 `node api/server.js --require-key --port 8787 --workers 4 --rate-limit-per-minute 60000` 运行（主进程 PID 9784 + 4 worker：13812/2316/10808/6228），仍只监听 `127.0.0.1`、`--require-key` 强制、沿用 `logs/api_keys.json`；`/api/v1/health` ok（capabilities=127）；4 worker 下每 worker 限流预算 15000 次/分钟/IP（聚合 ≈ 60000）；重启后 `logs/api_calls.jsonl` 正常记录实时请求 200。每日额度仍为默认 100,000/主体/日。
- **验证**：`npm test` **502/502 通过**（新增 3 个测试文件共 9 项：cache_gc 4、http_gzip_metrics 3、read_model 2）；`npm run api:docs:check`、`npm run data:docs:check` exit 0；`node tools/read_model.js verify` PASS 311/0/0；`node tools/academic_data_ops.js check --json` ok=true errors=0（归档 9,907 条未被本轮写入）。
- **限制/后续**：DuckDB 读模型需在归档追加后重建（`node tools/read_model.js build`；未重建时自动回退 JSONL 保证正确）；当前读模型结果缓存为进程内 128 条（每 worker 独立）；实时内存缓存仍按条数上限（字节预算待做）；metrics 为每 worker 独立计数（需按 pid 汇总）；导出仍为同步整串（流式化待做）。

### 第 42 阶段补充（2026-12-20）· `fundFlow` SWR 复验仍被限流 + `daily_bars_long.js`（640 根底座）可替换性盘点

- **`fundFlow` 在线 SWR 复验（未通过，受上游限流阻塞）**：冷却到期（本地 `logs/akshare_rate_limit.json` `until=06:36:24Z`）后于 **06:36:29Z** 重试 `GET /api/v1/realtime/fundFlow?code=sh600519&limit=30` 一次：502 `ms=1446`（真实发起了上游尝试后失败）；随后本地限流文件记录新冷却 `until=06:41:31Z`（`recorded_at=06:36:31Z`，约剩 250s）。遵循限流纪律**停止继续重试**（上游提示反复触发可能延长到 40 分钟以上）。证据 `reports/evidence/dsh-round42-realtime-fundflow-swr-live.txt`。→ `fundFlow` SWR 仍仅由策略测试（`realtime_policy_swr_config.test.js`）覆盖，在线 stale→refresh 路径未实测。
- **目标③前置调研：`daily_bars_long.js`（D:\dsh 640 根前复权日K底座）盘点（只读）**——为“底座替换”提供可核验事实。脚本 `reports/evidence/dsh-round42-longbars-inventory.cjs`、`dsh-round42-longbars-vs-academic.cjs`、`dsh-round42-longbars-mismatch-detail.cjs`；输出同名 `.txt`。
  - 规模：文件 **48,340,548 字节**；`DATES_LONG` **640** 个真实交易日 `2024-05-06 .. 2026-12-18`；`DAILY_BARS_LONG` **2628** 只，与 `DAILY_BARS` 代码集合完全一致（onlyInDaily=0, onlyInLong=0）；每只 `c/v/o/h/l` 五数组长度均为 640（2628/2628）；附 `y0`（年初首日收盘）、`ld`（该股末根日期）。样例：000001 `c0=8.72 cLast=11.7 y0=10.89 ld=2026-12-18`；600519 `c0=1600.26 cLast=1516.44`；688981 `c0=41.11 cLast=120.15`；920906 `c0=12.23 cLast=13.63`。
  - 与 academic 预下载 320 根（`D:\dsh\data\academic_kline`，qfq，截至 2026-12-18）对比（2628 只全覆盖）：
    - **末根价格锚一致**：最后收盘价完全相等（相对差 ≤1e-9）**2628/2628**（maxRel=0）；`base.ld === academic 最后一根日期` **2628/2628**（2621 只对齐全局末日 2026-12-18；7 只停牌股 `000627/301611/600180/601059/603213/603359/688311` 各自最后交易日一致，如 000627 最后 2025-08-13）。
    - **重叠区间 32 万对点**：按日期对齐后 academic 与底座重叠的收盘价点 **831,496** 个（总行 831,559 = 831,496 + 53 个 academic 日期不在底座 DATES_LONG 内 + 10 行落在底座日历内但底座 `c[i]=null`——这 10 行全来自 `001285`（底座 001285 有 356 个 null：2024-05-06..2025-10-21；academic 284 行自 2025-09-30 起）；脚本 `dsh-round42-longbars-nullcount.cjs/.txt`）：**exact(≤1e-9) 778,564 = 93.634%**，near(≤1e-4) 485 → 合计 **93.692%** 匹配；**不匹配（>1e-4）约 6.31%**。
    - 不匹配集中在 **320 只**：11 只 ≥300/320 点（如 301611 320/320：ak 56.26 vs base 55.18 → 末日 ak 78.42 vs base 70.78；601059、688311、603359、603213 等）；234 只 100–299 点；70 只 10–99 点；5 只 1–9 点；其余 **2308 只全部点匹配（≤1e-4）**。差异疑似前复权因子口径/重算锚不同（同股票不同日期比值不同），需先核对复权口径才能替换底座。
    - **成交量单位**：末根 volume 比值 `long/academic` = 1 的 **2385** 只（同为“手”），比值 ≈100 的 **243** 只（底座为“股”，与 `bars_append.js` 记载的 688/689 按板归一一致）；无其他异常比值。
  - **深度缺口**：academic `kline` provider `clampInt(p.count, 1, 320, 5)`（akshare_provider `_fetchKline`）——8787 单次最多 **320** 根，而底座需要 **640** 根（2024-05-06 起）；即便 provider `_history` 的 `days=count*4` 足够回溯，当前 `count` 被钳到 320 → 要由 academic 生成 640 根底座，需先把 kline count 上限提高（契约/文档/测试联动）并核对复权口径与成交量单位。**本轮未改 provider/底座**（仅盘点证据）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根。

### 第 46 阶段补充（2026-12-20）· `fundFlow` SWR 复验仍限流 + 其余缺口端点（US 日K / 期货 / 汇率）AKShare 可行性探测 + 全量构建进度

- **`fundFlow` SWR 在线复验（仍失败，未通过）**：距上次触发约 23 分钟后（本地 `logs/akshare_rate_limit.json` 旧 `until=06:41:31Z` 早已过期）于 **06:59:23Z** 单次重试 `GET /api/v1/realtime/fundFlow?code=sh600519&limit=30`（脚本内 T0/T1/等32s后T2/再等6s后T3 共 4 次，均 502）：`ms=11677 / 11578 / 8969 / 14412`（真实上游尝试耗时，区别于冷却期内的 3ms 立即 502）；本地限流文件新记录 `recorded_at=06:59:23Z`、`until=07:04:23Z`、原因 `Push2RateLimitError … 反复触发后可能需要 40 分钟以上`。→ 东财 push2 仍在限流惩罚期，**停止重试**；`fundFlow` SWR 在线 stale→refresh 路径仍只有策略测试覆盖（`realtime_policy_swr_config.test.js`）。证据 `reports/evidence/dsh-round46-realtime-fundflow-swr-live.txt`。
- **缺口端点可行性探测（AKShare 1.20.81，实际调用 Sina 基函数；只读；证据 `reports/evidence/dsh-round46-akshare-probe.txt`、`dsh-round46-fx-pairs.txt`、脚本 `dsh-round46-akshare-probe.py`）**：
  - `/api/uskline`（D:\dsh `server.js:496-545`：Sina `US_MinKService.getDailyK` → `{list:[{symbol, closes:[{d,c}]×5}]}`）：AKShare `stock_us_hist_sina(symbol="AAPL", period="daily", adjust="")` **可用** → `rows=10099`，列 `[date, open, high, low, close, volume]`，`first 1984-09-07`、`last 2026-12-18 close 337.76` → 取末 5 行可映射 `{d,c}`；**未实现**（需新增 academic 能力：catalog/provider/bridge 白名单/policy/测试/文档）。注：本版本无 `stock_us_daily`（旧名）；有 `stock_us_hist_em`（EM，限流）。
  - `/api/futures`（D:\dsh `server.js:425-490`：`FuturesFetch.fetchQuotes(codes)`，codes 白名单 `hf_/nf_`；返回 items + alerts + 日线 ctx）：AKShare **`futures_foreign_realtime_sina(symbol=["CL","GC"])` 可用** → `rows=2`，列 `名称/最新价/人民币报价/涨跌额/涨跌幅/开盘价/最高价/最低价/昨日结算价/持仓量/买价/卖价/行情时间/日期`；例 `NYMEX原油 最新价 81.103`（日期 2026-12-19 05:59:53）、`COMEX黄金 3672.319`；国内：`futures_zh_realtime_sina(symbol="PTA")`（品种全合约）与 `futures_zh_contract_realtime_sina(symbol, market, adjust)`（单合约）存在；`futures_zh_spot` 在本版本不存在。→ 外盘快照**可映射**；国内主连（nf_RB0 等）与 D:\dsh 的 alerts/ctx/字段口径**未验证、不等价证明**；未实现。
  - `/api/fx`（D:\dsh `server.js:388-418`：Sina hq `fx_susdcnh,fx_susdcny` → `{cnh:{time,price,chg,pct}, cny:{...}}`）：AKShare `fx_spot_quote()` → 25 行、列 `货币对/买报价/卖报价`，其中 **USD/CNY 买 6.703 / 卖 6.7063**（唯一美元相关）；`fx_pair_quote()` 16 行但 `EUR/USD、GBP/USD、USD/JPY` 均为 `nan`；两者**均无 USD/CNH（离岸）**、无 `time/chg/pct` → **不能等价替代** `/api/fx` 的 cnh+cny 双报价；`fx_realtime_em` 存在但属东财（当前限流冷却中）→ 继续暂缓。
  - 结论：US 日K 与（外盘）期货快照有 Sina 基的候选函数；汇率目前不等价。若要接入需新增 academic 能力（契约变更，需单独轮次+测试）；本轮仅探测，未改 provider/bridge/catalog。
- **全量 positional 构建进度**（job `pwsh-1626b1b48f624704`，第 45 轮启动）：截至 15:02:48 本地 `got=150/2628 failed=0 wall=443s`（≈2.95s/只，ETA ≈17:05）；日志 `reports/evidence/dsh-round45-longbars-full-positional-build.txt`；其余不变（产物 %TEMP%，不写 D:\dsh\data）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（全量对比待构建完成）。

### 第 47 阶段补充（2026-12-20）· 候选生成器“生产化”进 D:\dsh（`tools/academic_long_bars_build.js` + 23 项离线测试 + 门禁 + 3 只在线冒烟）

- **D:\dsh 代码变更**（新增 2 文件；不触碰 `data/*`、不覆盖生产底座）：
  - `tools/academic_long_bars_build.js`（候选生成器，带完整头注）：
    - 取数：`GET {ACADEMIC_API_BASE|http://127.0.0.1:8787}/api/v1/realtime/kline?code=<sym>&period=day&count=640`，Key 取 `ACADEMIC_API_KEY`/`ACADEMIC_API_KEY_FILE`（只放 `x-api-key` 请求头，不打印/不落盘/不写候选文件）。
    - 口径：**位置对齐**（同 `bars_fetch.pack()`：每只自身最后 640 行按位；价格 r2；成交量 `Math.round`，688/689 ×100 为“股”其余“手”；不足前向补 null(c/o/h/l)/0(v)；y0=当年首个交易日 close、ld=末行日期）。输出结构同 `renderBars()`（`DATES_LONG`/`BARS_META_LONG`/`DAILY_BARS_LONG` + `window.*` + `module.exports`）；meta 含 `candidate:true, mode:"positional", src:{academic:N,tencent:0,sina:0}`。
    - 日历：从现 `<DATA>/daily_bars_long.js` 读 `DATES_LONG`（vm 沙箱；路径由 `data_root.js` 的 DATA 决定，测试可注入 `deps.baseFile`）；候选默认输出 `<DATA>/academic_long_bars_candidate/daily_bars_long.candidate.js`（`--out` 可覆盖，但拒绝指向生产两文件）。
    - 参数：`--pool | --codes a,b | --codes-file f`、`--sample N`、`--limit N`、`--out <候选文件>`、`--rows-dir <逐只 rows 缓存目录>`、`--conc 1-8`、`--refetch`、`--allow-partial`、`--json`、`--help`。
    - 保护：`assertSafeOut` **拒绝**写 `<DATA>/daily_bars_long.js` / `<DATA>/daily_bars.js`；写盘为临时文件 + rename；有失败默认**不写**、退出码 2（重跑利用 `--rows-dir` 缓存续传）；`--allow-partial` 才写成功子集。
  - `test/test_academic_long_bars_build.js`（**23 项离线检查**，注入假 `fetchOne`、临时目录、零网络）：r2/Math.round/688×100/前向补 null·0/y0/ld 共 9 项；渲染 round-trip（三变量+window+module.exports+候选头注）6 项；候选保护（拒绝生产两文件、允许候选路径）2 项；`main()`：成功返回 0 且候选 2 只/000001 全值/688981 前 540 位 null、rows 缓存落盘、已缓存代码不再回源（cached=1、fetch 未增）、有失败无 `--allow-partial` → 返回 2 且不写、`--allow-partial` → 返回 0 且只含成功 1 只、`--out` 指向生产底座抛错 —— 6 项。结果 **23/23 通过**（exit 0）。
- **D:\dsh 门禁（改代码后全跑）**：`node scripts/lint.js` 通过（6 条规则；仅既有文件“略增容差内”提示，无违规）；`check_requires` → **620 个 .js / 1164 处**（原 618 / 1163）；`ws_size --json` → **files=19630, mb=523.86**（原 19628 / 523.84）；`acceptance` **16/16**；`pack_deploy --check` 通过；`test_dashboard` 通过 604 / 失败 6（与既有基线相同的 6 个数据覆盖告警）。`D:\dsh\AGENTS.md` 数字已同步（19628→19630；618 个文件/1163 处→620/1164）。证据 `reports/evidence/dsh-round47-gates.txt`、`dsh-round47-builder-test.txt`。
- **在线冒烟（新工具 → 8787 → 候选 → 对比现底座）**：`node tools\academic_long_bars_build.js --codes "600519,000001,688981" --out %TEMP%\dsh-r47-builder-smoke2\daily_bars_long.smoke.js --rows-dir %TEMP%\...\rows --json` → exit 0：`total=3 ok=3 cached=0 failed=0 eq640=3 written=true bytes=74536`；加载候选与现底座对比：**3 只 c/v/o/h/l/ld/y0 全部相等**、`datesEq=true`、`meta={codes:3, mode:"positional", candidate:true, calendarN:640}`。证据 `reports/evidence/dsh-round47-builder-smoke.txt`。注：PowerShell 里未加引号的 `--codes 600519,000001,688981` 会被当作数组拆开（首跑只得 2 只），**代码须加引号**传列表（工具内也接受 `--codes-file`）。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`，原型脚本仍在跑）：截至 15:09:07 本地 `progress got=250/2628 failed=0 wall=728s`（≈2.91s/只，ETA ≈17:06）；待完成后运行 `dsh-round45-verify-full.cjs`。本轮新工具**未用于全量**（仅 3 只冒烟）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 56 阶段补充（2026-12-20）· **全量 positional 候选完成 + 独立 verify 全量通过（G1–G4 达成）**；G5 待用户确认（未切换）

- **原型全量构建完成**（job `pwsh-1626b1b48f624704`，14:54:59 启动 → 17:01:23 写出；日志 `reports/evidence/dsh-round45-longbars-full-positional-build.txt` 末 5 行）：
  `got=2628/2628 failed=0 wall=7582.5s avg/code=2.89s`；`rows640=2541 rowsLt=87 rowsGt=0 exactAll=2628 diffAny=0 diffC/V/O/H/L/Ld/Y0=0 frontNullCodes=87`（87 只为新股前导 null，最早如 001221:2025-07-30 firstValIdx=302、001232:2026-08-04 firstValIdx=547）；产物 `%TEMP%\dsh-r45-longbars-candidate-full\daily_bars_long.full.pos.js` **48,340,503 bytes**，`roundTrip=true lensOk=true`；`DATES_LONG first=2024-05-06 last=2026-12-18`；meta `{gen:"2026-12-20T09:01:23.704Z", last:"2026-12-18", n:640, codes:2628, src:{academic:2628}, calendarN:640, sample:2628, candidate:true, mode:"positional"}`（原型脚本无 `datesFrom`）。
- **独立 verify**（`node --max-old-space-size=4096 reports/evidence/dsh-round45-verify-full.cjs`，输出 `reports/evidence/dsh-round56-full-verify.txt`，exit **0**）：
  `candidate codes=2628 base codes=2628 missingFromCandidate=0 extraInCandidate=0 | datesEq=true lensBad=0`；**`identical(all c/v/o/h/l/ld/y0)=2628 diff=0 fieldDiff={"c":0,"v":0,"o":0,"h":0,"l":0,"ld":0,"y0":0}`**。
- **SHA-256**：候选 `5A14C7001D0C322CA5A5E136E94016908BC97329BE3BA02DE29D4DD430E8B985`（48,340,503 bytes）；现底座 `D08D9399B18B5A8778CAF6F3F55FDF31CC262E7D01DB8B92D941F5A65FB35644`（48,340,548 bytes，mtime 2026/12/18 17:31:43，**未变**）。候选小 45 字节（头注/时间戳不同），数组逐位全等。
- **验收门（切换方案 §2）**：G1 全量构建完整 ✓、G2 全量一致 ✓、G3 数据时点一致 ✓（候选截至日=底座末日 2026-12-18）、G4 证据落盘 ✓；**G5 用户确认切换 = 未满足**。生产底座**未切换**；`close_chain`/`chain_steps`/`bars_fetch` 未改。
- **待用户决策**（§5）：① 是否切换生产底座（候选为**原型** positional 产物；生产工具 `academic_long_bars_build.js` 已具备同口径并已 24/24 样本验证 + 28/28 测试，如要“生产工具产物”可再全量跑一次 ~2h 可续传）；② 刷新链：(a) 推荐 = 在 `bars` 之后、`index/cyq` 之前加不挂 `par` 的 academic 长历史步骤（`--dates-from rows`），bars_fetch 仍写短/长，cyq 随后 `freshRequire` 新 `DATES_LONG` 对齐；(b) 不推荐（`skipLong` 未暴露 + 刷新守卫“两文件都新”）；③ 是否修停牌错位（需 calendar 对齐 + 改 `ymdOfCode/charAt/backtest_core` 等消费者 + 回归）；④ 688/689 的 `v` 单位是否沿用“股”（academic 为手，底座 688/689 为股，当前候选与底座一致→沿用则无需改）；⑤ `test_picks` 卡点是否单独排查（D:\dsh 既有，与本任务无直接关系）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 56 阶段·执行（2026-12-20，用户确认「切换 + 刷新链 (a)」后执行）：生产 `daily_bars_long.js` 已切换 + 收盘链新增 `acadlong` 步骤

- **授权**：第 56 轮 `ask_user_question` → 用户选「同意切换 + 刷新链 (a)」（停牌错位沿用位置对齐、688/689 单位沿用；不新增定时任务）。
- **备份**：`D:\dsh\backups\academic-switch-20261220-181817\daily_bars_long.orig.js`（48,340,548 bytes，SHA-256 `D08D9399…B35644`）。
- **切换**：候选（SHA-256 `5A14C700…E8B985`）经 `data\daily_bars_long.js.tmp-acadlong-*` → `Move-Item -Force` 覆盖；切换后 **48,340,503 bytes / mtime 2026-12-20 17:01:24 / SHA-256 同候选**；加载校验：`codes=2628 datesLen=640 first=2024-05-06 last=2026-12-18 lens640=2628 has600519/688981/920906=true c600519_last=1516.44`（`reports/evidence/dsh-round56-switch-loadcheck.txt`）。
- **D:\dsh 代码**：新增 `src/fetch/academic_long_bars_fetch.js`（187 行；收盘窗口守卫 ≥15:05、`force`、当天标记 `academic_long_bars/last_build.json`（day+目标 size/mtimeMs；目标被 bars_fetch 重写则重建）、rows 按天 `academic_long_bars/rows/<YYYYMMDD>/`、成功后清理更早日期目录；异步 spawn `tools/academic_long_bars_build.js --pool --dates-from rows --out data/academic_long_bars/candidate/daily_bars_long.candidate.js --rows-dir <rows> --conc 4`；失败/候选校验不过（calendarN·n=640、datesFrom=rows、codes=got、stdout 可解析）→ `{error}` **不覆盖**；成功→ tmp+rename 原子覆盖→写标记）；`src/server/chain_steps.js` 在 bars 之后/index 之前插入 **`acadlong`**（async/retry、products `["daily_bars_long.js"]`、window close、**不挂 par**）；`tools/pack_deploy.js` BACKEND += `src/fetch/academic_long_bars_fetch.js`、`tools/academic_long_bars_build.js`；新增 `test/test_academic_long_bars_fetch.js`（**30 项**，离线）；既有断言按 17 步更新：`test_chain_skip.js`（→10 项）、`test_loop_calendar.js`（N267 10→11；N259 去重比较）、`test_loop_manual_cli.js`（N271 16→17，→72 项）。
- **D:\dsh 文档数字**：`AGENTS.md` 工作树 19630/524MB/96% → **19633/570MB/97%**、源码 16→**17** MB、运行模块 246→**247**、requires 620/1164→**622/1165**；`docs/LoopEngineering方案.md` 16 步→**17 步**。
- **门禁（切换后）**：lint ✓（6 规则）、acceptance **16/16**、check_requires **622/:1165** ✓、pack_deploy --check ✓、ws_size files **19633** mb **569.99** noisePct 97 codeMb 16.76；`close_chain --dry --only=acadlong` → `1. acadlong`；`--list` 第 4 项为 acadlong。
- **回归（切换后实跑）**：通过 `test_academic_long_bars_fetch`30、`test_academic_long_bars_build`28、`test_cyq`256、`test_backtest_panel`36、`test_freshness_guard`6、`test_loop_calendar`88、`test_phase_windows`101、`test_boot_timers`39、`test_loop`59、`test_loop_docs`31、`test_loop_report`111、`test_chain_skip`10、`test_loop_manual_cli`72、`test_loop_regressions`97、`test_dashboard_modules`78、`test_alerts_side`65、`test_chip_shape`52、`test_picks_frozen`10；既有失败不变：`test_dashboard` 604/6、`test_badge_clock` 109/2、`test_data_state_counts` 28/2；`test_constraints` 117/1（N141：11 个未接入 `scripts.check` 的 test_*.js，其中 9 个既有 + test_academic_long_bars_build(R47) + 本轮 test_academic_long_bars_fetch → 既有治理缺口）；`test_split_modules`/`test_render_diff`（需服务+Chrome）未跑；`test_picks` 仍卡（R52–54）。证据 `reports/evidence/dsh-round56-switch-gates-regression.txt`。
- **真实链路端到端验证（进行中）**：~18:41 启动真实 `refresh()`（job `pwsh-c7b72e52f0be4864`，日志 `reports/evidence/dsh-round56-acadlong-realtime-run.txt`；18:43:56 时 rows=35）→ 预计数小时；成功会再次重写 `daily_bars_long.js` 并写 `last_build.json`，失败则不覆盖。结果待后续记录。
- **仍未替换/待做**：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；停牌错位（calendar 对齐 + 消费者）未修；`daily_bars_long.js` 现由 academic 数据生成（由 `acadlong` 步骤每日刷新，bars_fetch 仍写短/长后由本步重写）。

### 第 81 阶段补充（2026-12-21 08:58）· 启用后首次运行态观察（只读，无代码/配置变更）：futures 适配器真实触发回退 1 次（瞬时 502），8787 现恢复 200

- 08:58:12：8008 PID 4260（08:56:01 起）存活；`dashboard-20261221.log` 334 行，启动补算后新增：`[lhb-backfill] 最近 30 个交易日龙虎榜存档完整，无需回填`；**1 条** `[futures-academic] 主源异常（退回既有链路）：HTTP 502 {"ok":false,"error":{"code":"REALTIME_UPSTREAM_FAILED","message":"实时取数失败：所有候选源均未返回数据：akshare:AKSHARE_CALL_FAILED",…}}` → futures 适配器（hf_→academic futuresSpot）主源瞬时 502，按设计回退原链路；`fx-academic` 回退 0 条；无 quote/minute/px/kline 报错行（这些适配器仅在有请求时调用；8008 首屏需登录，本会话未带 cookie）。
- 08:59 只读探测（key 经 env）：`GET 8787 /api/v1/realtime/futuresSpot?codes=hf_CL,hf_GC` → **200** 2026ms ok source=akshare rows=2；`GET /api/v1/realtime/fxSpot` → **200** 68ms ok source=sina_fx rows=2 → 502 为瞬时上游失败，现已恢复。证据 `reports/evidence/dsh-round81-8787-futures-probe.txt`；报告 `reports/dsh-data-source-replacement-round81-20261221.md`。
- 未改任何代码/配置/数据/服务；继续观察：盘中 quote/minute/px/kline、futures 是否反复 502；15:05 自动链 + 15:20 picks；flow 未启用（东财限流）。

### 第 80 阶段补充（2026-12-21 08:56）· 启用既有 4 个 academic 适配器：quote / minute / px / kline（配置变更 + 8008 重启；无源码变更）

- **更正 R79 盘点**：`D:\dsh\src\server\academic_{quote,minute,px,kline,flow}.js` 早已存在并在 server.js 接线（1137 /api/ulist→quote、1148 分钟→minute、1154 sflow、1177 /api/px→px、1186 /api/kline→kline、1196 /api/fflow→flow）；只是 `.env` 只开了 USKLINE/FUTURES/FX。真正缺口是「开关未启用 + 未验证」。
- **live 冒烟**（`%TEMP%\r80-smoke-adapters-live.cjs`，进程内临时开开关、不改 .env；证据 `reports/evidence/dsh-round80-existing-adapters-live-smoke.txt`）：quote `serve(["1.600519"])` → **200** 13.1s（data.diff f2 1516.44 f3 2.021 f4 30.04 f12 600519…，stats ok=1 lastRows 5582）；minute `serve("600519")` → **200** 1.5s（sh600519 分钟 1970 条）；px klt=101 → **200** 1.7s klines=30（first 2026-11-09…）；px klt=1 → **200** 4ms klines=238（first `2026-12-18 09:31`）；kline `serve(["1.600519"])` → **200** 2.1s（closes 320 根）；flow sflow/fflow(101)/fflow(1) → **超时 25–26s 失败**（stats ok=0 fail=2，上游东财限流）→ 不启用。
- **用户决策（ask_user_question）**：选「启用 4 个可用的：quote / minute / px / kline」。→ `.env` 追加 `ACADEMIC_QUOTE_PRIMARY=1`、`ACADEMIC_MINUTE_PRIMARY=1`、`ACADEMIC_PX_PRIMARY=1`、`ACADEMIC_KLINE_PRIMARY=1`（FLOW 未加）；当前已开 7 个：USKLINE/FUTURES/FX/QUOTE/MINUTE/PX/KLINE（key 仍走 ACADEMIC_API_KEY_FILE，无密钥写入）。
- **8008 重启**：08:55:55 停 PID 20016 → schtasks /run → **08:56:01 新 PID 4260**；端口 open；`/api/ulist` 无 cookie 401。启动补算（dashboard-20261221.log）：成功 4 / 跳过 11 / 失败 0（14.1s）——character 0.5s、backtest 2.5s、futuresBars 10.6s、alerts 0.4s；其余「未到收盘时间（<15:05）」或池守卫；night「早窗 06:00–09:15 当天已生成过」；无异常/Error/⚠ 行。
- 观察：quote 首次 live 13.1s（可能拖慢首屏 /api/ulist，看缓存命中）；minute/px 开盘前是上一交易日数据，9:30 后看是否实时；各适配器失败回退原链路；`/api/sfflow`、`/api/fflow` 仍原链路。未改源码/数据。报告 `reports/dsh-data-source-replacement-round80-20261221.md`。

### 第 79 阶段补充（2026-12-21 00:2x）· 剩余数据源缺口盘点（只读扫描，无代码/数据变更）

- 扫描 `D:\dsh\server.js` + `src/**/*.js` 的外部数据主机与调用点（脚本 `%TEMP%\r79-scan-external.cjs`）：仍直接调用 push2his（fetchKlineOnce@166 日K、fetchPxOnce@243、cyq_fetch）/ push2+push2delay（ulistPaid@330、proxyEastmoney~1140、**klt=1 分钟线~1194**、chain_ind、us_quotes、character_fetch 等）/ push2ex+datacenter-web（lhb_live、lhb_seats、events_fetch、fetch_fin、fetch_sectors、bars_append）/ qt.gtimg+proxy.finance.qq.com+gu.qq.com（bars_fetch、cyq_fetch、index_fetch、character_fetch、boards_fallback、snapshot_core、ulist_fallback、history_backfill）/ hq.sinajs（futures_fetch 回退、us_fetch、serveFx 回退）/ finance.sina.com.cn·money.finance.sina.com.cn·stock.finance.sina.com.cn（bars_fetch、character_fetch、futures_bars_fetch、us_daily_backfill、us_fetch、fetchUSK@496）/ data.10jqka（zt_reason）/ kuaixun·newsapi.eastmoney（news_feed）。
- academic 8787 实时网关当前 21 个能力：aShareSpot, quote, etfSpot, etfThsSpot, sector, hot, convertibleBond, boardIndex, limitUp, limitDown, brokenBoard, strongPool, marketActivity, minute, fundFlow, kline, flash, indexConstituent, usKline, futuresSpot, fxSpot。
- 新增 `docs/dsh-data-source-replacement-r79-gap-inventory.md`（已替换 3 项 / 仍直接访问主机清单 / 下一步候选项与映射建议：分钟 klt=1→minute、fetchKlineOnce→kline、px/ulist→aShareSpot/quote、板块→sector/boardIndex、涨停池→limitUp/strongPool、新闻→flash、龙虎榜→lhb*（实时网关未暴露）、主表 f62/f184/f66→fundFlow）。报告 `reports/dsh-data-source-replacement-round79-20261220.md`。本轮未改代码/数据/服务；未 git commit/push。

### 第 78 阶段补充（2026-12-21 00:1x）· 切换后消费者冒烟（只读，无代码/数据变更）：picks_load.buildCtx / ymdOfCode / charAt / gradeAt 在新日历对齐底座上

- 脚本 `%TEMP%\r78-smoke-picks-load.cjs`（只读）：`PL.buildCtx("D:/dsh/data")` → OK 2.28s，`n=640 calendarExact=true calendarLen=640`；`picks_factors` 需先 `PF.init({CFG:PC.CFG, panelDays:PC.panelDays, hasOHLC:PC.hasOHLC})`（CFG 由宿主注入是模块约定；首次脚本漏 init 报 `Cannot read properties of null (reading 'CHAR')` 为脚本问题）。
- 结果：`600238` 新底座 null 下标 `[241,545]` ↔ cal `2025-04-30`/`2026-07-31`；`ymdOfCode("600238",241/545)` → `2025-04-30`/`2026-07-31`（gap 2/2 == cal[i]）；`600519` `ymdOfCode(241)=2025-04-30`、`charAt(600519,241,20)={s:7,sigma:1.42,amp:1.85,big:0,lu:0,days:20,win:20,turnoverIncluded:false}`；**缺口处** `charAt(600238,241,20)=null`（不抛）、`gradeAt(600238,241)="A"`（用 ymdOfCode，不抛）、`ctx.ymdOf(241)=2025-04-30`。说明：旧 `ymdOfCode` 对 real=640/first=0 的股票也化简为 cal[i]，真正的错位在旧底座「缺口日 c[i] 是别的日期的价格」；新底座缺口=null → charAt 跨停牌窗口返回 null（不再用错位价格算伪 σ/振幅）。证据 `reports/evidence/dsh-round78-picks-load-smoke.txt`；报告 `reports/dsh-data-source-replacement-round78-20261220.md`。
- 未触发真实 picks（15:20 任务）；leftside/backtest_core 等其余消费者待 15:05 后真实链验证。未改代码/数据/服务；未 git commit/push。

### 第 77 阶段补充（2026-12-21 00:02）· 停牌错位改造：全量（2649）验证 → 受控切换生产底座为日历对齐 → 重启 8008（PID 20016）生效（无源码变更）

- **全量候选**（rows 缓存 `%TEMP%\dsh-academic-long-bars\rows\20261220`）：`--pool --out %TEMP%\r77-cand-full.js --dates-from rows` → exit 0，3.5s，`total=2649 ok=2649 cached=2649 failed=0 bars=2649 bytes=48684457 lenStat={eq640:2561, lt640:88, gt640:0}`；meta `align:"calendar" mode:"calendar" candidate:true gen:"2026-12-20T23:59:34+08:00" last:"2026-12-18" codes:2649 calendarN:640 datesFrom:"rows"`。
- **全量对比**（旧底座 gen 2026-12-20T20:52:20+08:00、codes 2649、无 align）：`DATES_LONG` 相等（640）；codes 2649=2649（newOnly 0/oldOnly 0）；**identical=2176 / differ=473**（`subseqFalse=0`、`ldChanged=0`，473 只全为 newNN<640，其中 4 只 oldNN==newNN 为新股内部缺口）；differ 非空合计 oldSum=301740 → newSum=298370（dropped=3370 = 窗口外老行丢弃），gapSum=3406；缺口分布 1天×93、2×73、3×30、4×11、5×70、6×17、7×10、8×13、9×22、10×96、11×5、12×3、13×2、14×3、15×5、16×1、17×2、19/20/21/26/27/29/31/33/36/42×3/44/48/49/83/373 各 1。证据 `reports/evidence/dsh-round77-calendar-full-verify.txt`。
- **受控切换**：备份 `D:\dsh\backups\r77-pre-calendar\{daily_bars_long.js,last_build.json}`（旧 base size 48,703,172 sha256 前 16 位 `912584BACBD3596D`；旧 marker day 20261220 at 20:51:17）。调 `src/fetch/academic_long_bars_fetch.js refresh("D:/dsh/data", {force:true}, {now:new Date(2026,11,20,23,59,30)})` → day 20261220 → rows 缓存 → spawnBuilder → 校验（calendarN=640/datesFrom=rows/codes==got==meta.codes）→ 原子 copy+rename → marker 更新。返回 `{saved:true, reason:"…codes=2649 got=2649 日历 2024-05-06→2026-12-18（640，3s）", wallSec:3, prunedRowsDirs:0}`。切换后生产 base **48,684,457 bytes sha `17D768F17A734607`**；marker `{day 20261220, at 2026-12-20T23:59:30+08:00, ok:true, codes 2649, got 2649, calendarFirst 2024-05-06, calendarLast 2026-12-18, calendarN 640, targetBytes 48684457, targetMtimeMs 1797782456054, candBytes 48684457, wallSec 3, source "academic_long_bars_fetch.js → tools/academic_long_bars_build.js (--dates-from rows)"}`。vm 重载生产文件：meta align=calendar mode=calendar candidate=true codes=2649 n=640 calendarN=640 datesFrom=rows gen=2026-12-21T00:00:55+08:00；600238 c[241]=null c[545]=null（2025-04-30、2026-07-31 缺口）v=0；600519 非空 640 ld=2026-12-18。证据 `reports/evidence/dsh-round77-calendar-switch.txt`。
- **8008 重启**：00:01:16 停 PID 10932 → schtasks /run → **00:01:22 新 PID 20016**；`/api/fx` 无 cookie 401；8787 health 200。新一天日志 `dashboard-20261221.log`：`[chain] 收盘链已接入：17 步`；启动补算 **成功 4 / 跳过 11 / 失败 0（11.8s）**：character OK 0.4s、backtest OK 2.4s、futuresBars OK 8.8s、alerts OK 0.1s；chainfill/bars/acadlong/index/events/sectors/cyq/history/sentiment SKIPPED「未到收盘时间（<15:05）」、poolguard SKIPPED（池 2610 · fin 缺 1 · 股性K线缺 0）、night SKIPPED 未到 06:00。→ 未触发全量网络重建；backtest 步在新底座上 OK。
- **未改源码/academic 数据**；未重启 8787/8766。回滚：把备份两份复制回原位并重启 8008（旧底座无 align → picks_load 走旧换算分支，可回滚）。
- **下一步（周一 2026-12-21）**：15:05 后看 `bars` 日志（`[bars] 日历对齐重排：对齐 N 只…`；若出现「旧缓存合并条目(无日期序列)保持原样」需评估）→ `acadlong`（新 builder，rows/20261221 无缓存 → 全量网络 ~2–2.4h）→ 后续；15:20 `picks` 在 bars 之后运行（底座日历对齐 → ymdOfCode 走 cal[dayIdx]）；观察 backtest/charAt/leftside/cyq 对停牌日 null 的健壮性。报告 `reports/dsh-data-source-replacement-round77-20261220.md`。

### 第 76 阶段补充（2026-12-21）· 停牌错位改造：小样本候选验证（只读，无代码变更）——40 只样本：35 只与旧底座完全一致，5 只按日历对齐修正（停牌缺口 null、窗口外老行丢弃、非空序列为旧序列子序列）

- 用 R74 builder 从 rows 缓存（`%TEMP%\dsh-academic-long-bars\rows\20261220`，2649 文件）生成 40 只样本候选到 `%TEMP%\r76-cand.js`：`--pool --sample 40 --out … --rows-dir … --dates-from rows --json` → exit 0，1.1s，`total=40 ok=40 cached=40 failed=0 bars=40 bytes=749687 lenStat={eq640:37, lt640:3, gt640:0}`；候选 meta `align:"calendar" mode:"calendar" calendarN:640 codes:40`；旧底座 meta `align` 未定义 codes:2649；`DATES_LONG` 新旧相等（640；2024-05-06…2026-12-18）。
- 对比（只读 vm 加载）：35/40 只 c/v/ld 完全一致；5 只不同且符合预期——600238（非空 640→638，缺口 2025-04-30、2026-07-31，丢 2 条窗口外老行）、603887（640→635，缺口 2024-10-08…10-14 5 天，丢 5）、001285 新股（284→284，序列子序列，缺口 2026-02-09…03-02 等）、002049（640→630，缺口 2025-12-30…2026-01-14 10 天，丢 10）、002160（640→635，缺口 5 天，丢 5）；5 只 `newSeqIsSubseqOfOld=true`、ld 均 2026-12-18；`v` 差异仅这 5 只缺口处。证据 `reports/evidence/dsh-round76-calendar-sample-verify.txt`；报告 `reports/dsh-data-source-replacement-round76-20261220.md`。
- **未做**：全量候选（2649 只）、生产底座切换、重启 8008、真实数据下 picks/backtest 复核（charAt 等对 null 的处理）。下一步见报告 §三。本轮只写 `%TEMP%` 与 evidence；未改 data/、未改代码、未重启。

### 第 75 阶段补充（2026-12-20）· 停牌错位改造第二步：bars_fetch 日历重排（新 `src/fetch/bars_align.js`）+ picks_load.ymdOfCode 适配（D:\dsh；未重建/未重启）

- **新增 `D:\dsh\src\fetch\bars_align.js`**：`alignToCalendar(result, codes, cal)`（纯函数，从 bars_fetch 拆出以守 file-length）：`n=cal.length`；`calIdx[d]=i`；每只 `b._d`：`off=n-b._d.length`（pack 左补语义 → j=off+k）；命中日 `nc/nv/no/nh/nl[i]=b.*[j]`（v null→0）；未覆盖日 c/o/h/l=null、v=0；无 `_d` 旧缓存条目原样 + `unaligned` 计数；返回 `{aligned, unaligned}`。
- **`src/fetch/bars_fetch.js`** 485→490 行（+5 容差内）：`"use strict";` 同行 require bars_align；DATES_LONG 算出后一行调用 `alignToCalendar(result, codes, DATES_LONG)` + 一行日志（`[bars] 日历对齐重排：对齐 N 只…`）；`calMeta` 加 `align:"calendar"`（只进长历史 meta）；长历史头注更新（下标 i ↔ DATES_LONG[i]；停牌/缺失日 null/0）。
- **`src/core/picks_load.js`** `ymdOfCode`：`if (meta && meta.align === "calendar") return (dayIdx>=0 && dayIdx<cal.length) ? cal[dayIdx] : ctx.ymdOf(dayIdx);`（放在 `if (!cal) return ctx.ymdOf(dayIdx);` 之后）；旧位置对齐数据（无 align）仍走原 real/ld 换算 → 双兼容。
- **新增 `test/test_bars_align.js`（离线 8 项 ✓）**：全交易日不变；停牌股（缺 cal[1]/cal[2]）`c=[10,null,null,40,50,60]`、`v=[1,0,0,4,5,6]`、缺口 o/h/l=null；新股（只有 cal[4],cal[5]）前 4 位 null/0、c[4]=500 c[5]=600；无 `_d` 旧缓存原样；窗口外老行忽略（`c=[20,21,22,23,24,null]`）；aligned=4/unaligned=1。
- **回归**：test_academic_long_bars_build 29 ✓、test_academic_long_bars_fetch 33 ✓、test_phase_windows exit 0、test_vol_unit 27 ✓、test_academic_flow 24 ✓、test_flow_order_academic 11 ✓、test_picks_frozen 10 ✓、test_picks_gates_frozen 13 ✓、test_picks_promote_frozen 13 ✓、test_picks_bfguard 3 ✓。D:\dsh：lint ✓ 6 规则（bars_fetch 490=485+5 容差内）、acceptance ✓ 16 项、pack_deploy --check ✓、check_requires 630 个 .js / 1172 处、ws_size files=19647 mb=570.84 noisePct=97 codeMb=16.81。AGENTS：src 模块 251、ws-size 19647、requires 630/1172。
- **未做/下一步**：生产底座 `D:\dsh\data\daily_bars_long.js` 未动（仍位置对齐、无 align → 线上/新 picks_load 均走旧逻辑，自洽）；**未重启 8008**（PID 10932 仍旧模块）。下一步：① 小样本/离线验证 bars_fetch run() 全链路；② 重建底座（acadlong 全量 ~2–2.4h 或小样本 candidate）；③ verify 旧 vs 新（无停牌股一致；停牌/缺行股差异仅在日期位置）；④ 复核 cyq/backtest 等消费者；⑤ 重启 8008 → 观察周一（2026-12-21）15:05 自动链 + 15:20 picks。`test_picks.js` 卡点未跑。报告 `reports/dsh-data-source-replacement-round75-20261220.md`。

### 第 74 阶段补充（2026-12-20）· 停牌错位改造第一步：acadlong builder 改日历对齐（D:\dsh 2 文件；未重建、未重启）

- **`D:\dsh\tools\academic_long_bars_build.js` `buildSeries(rows, dates, code)`**（位置对齐→日历对齐）：`idx[String(dates[i]).slice(0,10)]=i`；遍历 rows：`d=String(r.date).slice(0,10)` → `i=idx[d]`，`c[i]=r2(close)`、`o/h/l` 同、`v[i]=round(volume*mult)`（688/689 ×100；null→0）；未覆盖日 `c/o/h/l=null、v=0`；`hits`=命中行数；`y0`/`ld` 口径不变；头注与 renderBars 说明更新；meta `mode:"positional"`→`"calendar"`、新增 `align:"calendar"`。行数 248→256。
- **测试** `test_academic_long_bars_build.js`：旧断言「缺最后一天 → c[0]=null、c[639]=7.77（前向补位）」按新口径改为 `c[0]=7.77、c[638]=7.77、c[639]=null、ld===dates[638]`；新增 1 项「缺 dates[10]/dates[11] → c[10]/c[11]=null、c[9]/c[12] 原值、v[10]=0、hits=638」。**29 项全部通过**（28→29）。回归：test_academic_flow 24 ✓、test_flow_order_academic 11 ✓、test_academic_long_bars_fetch 33 ✓；D:\dsh lint ✓ 6 规则。
- **未做**：bars_fetch.pack 对齐、picks_load.ymdOfCode 等消费方、重建底座、重启。**运行中 8008 PID 10932（23:44:14 起）仍是启动时加载的旧模块 → 线上行为不变；在完成上述步骤前不要重启 8008**（否则新 builder+旧 bars_fetch+旧 picks_load 混合）。若意外重启的风险与后续顺序见 `reports/dsh-data-source-replacement-round74-20261220.md` §三/§四。
- 未改任何 data/、未 git commit/push。下一步：bars_fetch 日历重排（含无 `_d` 旧缓存条目处理）→ picks_load `ymdOfCode` 改 `cal[dayIdx]`（或按 meta.align 双兼容）→ 离线验证 → 重建 → 回归 → 重启。

### 第 73 阶段补充（2026-12-20）· 新实时能力 `fxSpot`（外汇即期 USD/CNH、USD/CNY，第 99 个能力）+ 新 provider `sina_fx`（用户确认的 Sina hq FX 端点）+ D:\dsh `/api/fx` opt-in 适配器

- **授权**：`licenses/sina_fx/USER-AUTHORIZATION.md`（R72 用户 ask_user_question 确认「允许：把 Sina hq FX 端点注册为 academic 新 provider」；仅本人非商业学术研究、本地缓存；为用户确认记录，非第三方许可原文）。
- **academic**：新增 `src/sina_fx_provider.js`（`SinaFxProvider`；name `sina_fx`；authorization `open-licensed`，authorizationRef `licenses/sina_fx/USER-AUTHORIZATION.md`；capabilities `["fxSpot"]`；Node https GET `https://hq.sinajs.cn/list=fx_susdcnh,fx_susdcny` 带 Referer；解析 f[0]=time f[3]=price f[8]=prev f[11]=chg；`pct = chg/prev*100`（prev>0）→ rows `{pair:"cnh"|"cny", name, time, price, prev, chg, pct}`；错误 `SINA_FX_UPSTREAM_ERROR`/`SINA_FX_NO_DATA`）；`src/catalog.js` 新增 `fxSpot`（fields pair/name/time/price/prev/chg/pct；key `pair|time`；defaultParams {}）；`src/synthetic_provider.js` 加 sample 两行；`config/data_sources.json` 新增 provider `sina_fx`（enabled=true，provider_module src/sina_fx_provider.js，class SinaFxProvider，capabilities ["fxSpot"]，notes R73）+ synthetic capabilities 追加 fxSpot；`config/realtime_policy.json` 加 `fxSpot {ttl_ms:30000, stale_ms:300000, params:{}}`（实时能力 21）。
- **测试**：计数 98→99（admin/admin_api_keys/catalog/http_api/mcp/ops/unified_keys）；provider cases 加 `["fxSpot",{}]`；`sources.test.js`：summary total 36→37、enabled 28→29、requested_external 35→36（result 与 parsed 两处）、豁免 enabled 源过滤加 `sina_fx`；admin.test.js source_registry.enabled 28→29、requested_external 35→36；http_api.test.js summary.enabled 28→29；mcp.test.js summary.enabled 28→29；admin `capabilities_without_records` 97→98。**`npm test` 360/360 fail 0**；`api:docs:check`/`data:docs:check` exit 0；`academic_data_ops check` exit 0（归档通过 文件 116 记录 9827；v2 9774 / legacy 53；合成契约 通过 能力 99）。证据 `reports/evidence/dsh-round73-academic-npm-test.txt`。
- **8787 重启**（旧 job `pwsh-02aa238fa8444005` → 新 job **`pwsh-f850fbbfafc74813`**）：`GET /api/v1/realtime/fxSpot`（x-api-key）→ **200** ok capability=fxSpot source=**sina_fx** data_status=open-licensed count=2：cnh `{time:"05:59:57", price:6.7109, prev:6.7109, chg:-0.0013, pct:-0.019371}`；cny `{time:"03:00:01", price:6.703, prev:6.703, chg:0, pct:0}`；2nd call `meta.cache=hit cached=true age_ms=3`。
- **D:\dsh**：新增 `src/server/academic_fx.js`（`ACADEMIC_FX_PRIMARY=1`；`fetchFx(fresh, opts)` → GET `{base}/api/v1/realtime/fxSpot`（fresh 时 `?fresh=1`，x-api-key）→ 映射为 `{cnh:{time,price,chg,pct}, cny:{...}}`（仅这 4 键）；失败抛错；`tryServe(fresh, ctx)`：enabled 时取数成功 `ctx.store(data); ctx.send(data)`，失败 `ctx.fallback()`，返回 true；未启用返回 false；`stat()`）；`server.js` `serveFx(res, fresh, __fxBypass)`：缓存检查行尾接 `if (!__fxBypass && require("./src/server/academic_fx.js").tryServe(fresh, {send, store:(d)=>{fxCache.ts=Date.now();fxCache.data=d;}, fallback:()=>serveFx(res,fresh,true)})) return;`（**同行追加、0 新增行**，server.js 1299 行 = +5 容差内；回退调用原链路的 `fetchUrl` 分支）；`tools/pack_deploy.js` BACKEND + `src/server/academic_fx.js`；`.env` 追加 `ACADEMIC_FX_PRIMARY=1`；`AGENTS.md` src 运行模块 249→250；`test/test_academic_fx.js` **14 项通过**。门禁：lint ✓ 6 规则、acceptance ✓、pack_deploy --check ✓、check_requires 628 个 .js / 1171 处、ws_size files=19645 mb=570.84 noisePct=97 codeMb=16.8。
- **8008 重启**：23:44:08 停 PID 14052 → `schtasks /run /tn "\dsh-dashboard"` → 23:44:14 新 `node server.js 8008` **PID 10932**；端口 8008 open；启动补算 `成功 5 / 跳过 10 / 失败 0（46.6s）`，`bars SKIPPED 当天文件已是最新`、`acadlong SKIPPED …codes=2649`。
- **适配器 live**（server 同款 `.env` 直连 8787）：`enabled=true`；`fetchFx(false)` → keys cnh,cny；cnh `{time:"05:59:57",price:6.7109,chg:-0.0013,pct:-0.019371}`、cny `{time:"03:00:01",price:6.703,chg:0,pct:0}`；stat calls=1 served=1 fallbacks=0。证据 `reports/evidence/dsh-round73-fxspot-8787-and-adapter-live.txt`。
- **未验证**：8008 `/api/*` 需登录会话（无 cookie `/api/fx` → 401）→ 经 8008 HTTP 的 `/api/fx` 带鉴权请求未验证（无用户密码）；以适配器直连 8787 live + 新进程 23:44:14 加载 `.env` 为证据。`fxSpot` 是实时快照（未归档写入）。

### 第 72 阶段补充（2026-12-20）· `/api/fx` web 线索调研：Tencent `fx_usr` 代码实测无匹配；公开免费源多为日度；新增 `docs/fx-source-research.md`，待用户确认是否允许 academic 包一层 D:\dsh 原 Sina hq FX 端点（无代码变更）

- **Web 线索**（外部内容仅作线索）：AKShare 文档 `forex_spot_em`/`fx_realtime_em` 均为东财push2 同源（限流）；第三方 skill 文档称腾讯 `https://qt.gtimg.cn/q=fx_usr` 支持 USD/CNY 实时；FMP 等商业 API 有 USDCNY/USDCNH 但需 Key/付费；免费公开 API（exchangerate.host/frankfurter/ECB）多为日度，无 time/chg/pct。
- **实测（R72）**：`GET https://qt.gtimg.cn/q=fx_usr,fx_usdcny,fx_usdcnh,fx_usdcnh,fx_usdcny` → HTTP 200 len=21 `v_pv_none_match="1";`（无匹配）→ 未找到该代码体系下的 USD/CNY·USD/CNH 代码（不强猜更多代码）。
- **新增 `docs/fx-source-research.md`**（调研记录 + 4 个下一步选项）。关键点：腾讯财经属 7 个「待授权源」之一（`authorization=null, enabled=false`）；D:\dsh 原链路的 Sina `fx_susdcnh/fx_susdcny` 若搬到 academic，需要为 Sina 新 provider 取得授权确认——**待用户决策**：是否允许把「Sina hq FX 原始端点（D:\dsh 现直接调用的同一端点）」作为 academic 新 provider 并登记？（需用户确认 sina hq FX 可用于 academic 服务）。本轮未启用任何新源、未改代码/配置。
- **同轮后续（R72）用户答复**：ask_user_question「是否允许 academic 包一层 D:\dsh 现有 Sina hq FX 端点」→ **「允许：把 Sina hq FX 端点注册为 academic 新 provider（用户确认）」**。→ R73 起实施：新增 provider（如 `sina_fx`，用户确认的待授权源使用，`licenses/sina_fx/` 记录确认）+ bridge action（python 调 `hq.sinajs.cn/list=fx_susdcnh,fx_susdcny`，Referer，解析 [0]time/[3]price/[8]prev/[11]chg → pct）+ catalog 新实时能力 `fxSpot`（cnh/cny × time/price/chg/pct）+ `config/data_sources.json`/`realtime_policy.json` + 测试 + 文档；D:\dsh 加 `/api/fx` opt-in 适配器（`ACADEMIC_FX_PRIMARY`；失败回退原链路）。已记入 `docs/fx-source-research.md` §2.1；**R72 未改代码**。

### 第 71 阶段补充（2026-12-20）· `/api/fx` 源调研（只读探测，无代码变更）：AKShare 其他外汇函数逐一评估，暂无可用等价源

- **候选逐一探测**（本地 introspect + 少量实网，遵守限流不再重试东财）：
  - `fx_realtime_em()`（东财 push2 外汇所有汇率实时）→ **Push2RateLimitError**（akshare 自带提示：push2 行情服务器断开/短时间请求过多，被临时限流，首次约 5 分钟、反复可能 40 分钟以上；与 fundFlow 长期限流同源）→ 不再调用东财；字段未知（未拿到 df）；待长冷却后单次复验。
  - `fx_quote_baidu(symbol="美元")` → **风控拒绝**「hit risk，需要 acs-token（浏览器复制、很快过期）」→ 不可用。
  - `fx_boc_rate_sina(symbol="美元", start_date="2026-12-10", end_date="2026-12-20")` → 能取，列 `["日期","中行汇买价","中行钞买价","中行钞卖价/汇卖价","央行中间价","中行折算价"]`，本次窗口 n=0（可能节假日/窗口）；性质=中行牌价历史（**日度、无行情时间/涨跌额/涨跌幅**）→ 不满足 D:\dsh `{time,price,chg,pct}`。
  - `fx_hist_em(symbol)` → 同属东财 push2 历史（未调用，避免延长限流）；`fx_spot_quote`/`fx_pair_quote`（R46 已探不足）；`fx_pair_map_investing` 抓 investing.com（第三方站点、非本项目授权范围内）。
  - 在已安装 AKShare 1.20.81 源码里 grep `susdcnh`/`fx_susdcny` → **0 处**（AKShare 没有封装新浪 `hq.sinajs.cn/list=fx_susdcnh,fx_susdcny` 的函数）→ 不能用 AKShare 既有白名单通道直接拿到 D:\dsh 原链路的同一组字段。
- **需求回顾（D:\dsh `/api/fx`，server.js:388-418）**：`{cnh:{time,price,chg,pct}, cny:{time,price,chg,pct}}`，`pct=chg/prev*100`，缓存 300s；USD/CNH 与 USD/CNY 的 时间/最新价/涨跌额/涨跌幅。
- **本轮结论**：在现有 open-licensed 授权（AKShare）范围内**暂无可用等价源**；下一步候选：(a) 等东财冷却后**单次**复验 `fx_realtime_em()`（看是否含 USDCNH/USDCNY 及 时间/涨跌额/涨跌幅；若含则可设计 `fxSpot` 能力，但东财限流风险高）；(b) 通过 web_search 调研其他**公开/开放许可**的外汇实时源（覆盖 USD/CNH、USD/CNY 的 time/price/chg/pct；需登记许可证据后才可启用）；(c) 不替换（保持 D:\dsh 原链路）。**本轮未改代码/数据/服务**。

### 第 70 阶段补充（2026-12-20）· `/api/fx` 用户决策：更新 academic 服务字段以满足 D:\dsh 需求（允许寻找更多公共源数据）+ 停牌错位改造只读影响面评估（无代码变更）

- **用户 `/api/fx` 决策（ask_user_question 自定义答复）**：「更新 8766 服务的字段，满足 dsh 服务的需求（允许寻找更多公共源数据）」。→ 解读：允许我寻找更多公开/开放许可源，为 academic 数据服务补齐 D:\dsh `/api/fx` 所需字段；后续轮次做源调研（只登记候选、不启用未授权源）与字段/能力设计。**本轮未改代码**。
- **D:\dsh `/api/fx` 需求字段（server.js:388-418 `serveFx`）**：上游 `https://hq.sinajs.cn/list=fx_susdcnh,fx_susdcny`（Referer），原始字段 `f[0]=time, f[3]=price, f[8]=prev, f[11]=chg`；输出 `{cnh:{time,price,chg,pct}, cny:{time,price,chg,pct}}`，`pct = chg/prev*100`（prev 非 0 且有效），缓存 300s。需覆盖 **USD/CNH（离岸）与 USD/CNY（在岸）**、含行情时间/最新价/涨跌额/涨跌幅。R46 已探 AKShare `fx_spot_quote`/`fx_pair_quote` 不等价（无 USD/CNH、USD 相关多 nan、无 time/chg/pct）→ 下一轮起调研其他公开/开放许可源（如 AKShare 其他 fx/forex 函数：`forex_spot_em`、`currency_boc_sina`、`fx_quote_*` 等，先本地 introspect 再实网探测；不绕过限流/不启用未确认源）。
- **停牌错位影响面评估**：新增 `docs/suspension-alignment-impact-assessment.md`（只读）：现状=位置对齐（`tools/academic_long_bars_build.js` 头注「位置对齐」；`bars_fetch.js:208 pack(rows)` 原生产者）；`picks_load.js` `ymdOfCode`（约 210–227 行）假设「最后 real 行=截至 ld 的连续日历日」→ 停牌股日期错位（影响 `gradeAt`/`picks_factors.js:242`/`picks_run`/`news_measure`）；`cyq_fetch.loadDailyCalendar` 读 DATES_LONG 是另一套按位对齐的 cyq 数据。建议方案 A：`DATES_LONG` 日历对齐（停牌日 c/o/h/l null、v 0），**同时改** `bars_fetch.pack` 与 acadlong builder（否则 15:05→acadlong 完成间口径混用），再改 `picks_load.ymdOfCode` 等消费者与测试（`test_cyq`/`test_backtest_panel`/`test_picks_frozen`/`test_academic_long_bars_*`/`test_loop_*`），需重建一次底座（~2–2.4h）。风险高；下一步按文档 §4 顺序（先读 pack/backtest 前瞻/cyq buildCalendar 定稿细节）。**本轮只读，未改代码/数据**。
- 备注：本轮无 D:\dsh 改动；上一轮（R69）的 futuresSpot/academic_futures 已上线并生效（8787 job `pwsh-02aa238fa8444005`、8008 PID 14052 22:03:32 起）。

### 第 69 阶段补充（2026-12-20）· 新实时能力 `futuresSpot`（外盘期货快照，第 98 个能力）+ D:\dsh `/api/futures` opt-in 适配器（hf_ 走 academic、nf_ 原链路合并）—— 用户选定第 2 项

- **academic**：`src/catalog.js` 新增 `futuresSpot`（fields: code/name/price/prev_settle/open/high/low/bid/ask/chg/pct_chg/hold/time/date；key `code|date|time`；defaultParams `{codes:"hf_CL,hf_GC"}`）；`src/akshare_provider.js` CAPABILITIES + `_fetchFuturesSpot`（codes 仅 `hf_`（可带/不带前缀），≤60；`_bridge({action:"futures_foreign_sina", params:{symbols:[...]}})`；过滤到请求 codes、计算 chg/pct、按请求顺序排列；nf_ → INVALID_PARAM）；`src/synthetic_provider.js` 加 sample（hf_CL/hf_GC 样例）；`config/data_sources.json` akshare/synthetic 追加；`config/realtime_policy.json` 加 `futuresSpot {ttl_ms:30000, stale_ms:300000, params:{codes:"hf_CL,hf_GC"}}`；`scripts/akshare_bridge.py` 新增 action `futures_foreign_sina` → `call_futures_foreign_sina`（`ak.futures_foreign_realtime_sina(symbol=...)` + `ak.futures_hq_subscribe_exchange_symbol()` 名称→代码映射，输出 `code=hf_+code`、name、price、prev_settle、open/high/low/bid/ask、hold、time、date；`ALLOWED_ACTIONS.add`；dispatch）。测试：计数 97→98（admin/admin_api_keys/catalog/http_api/mcp/ops/unified_keys）、provider/sources/akshare 期望列表加 futuresSpot、provider cases 加 `["futuresSpot",{codes:"hf_CL,hf_GC"}]`、admin without_records 96→97。生成文档重跑；`api:docs:check`/`data:docs:check` exit 0。
- **学术全量测试**：`npm test` → **tests 360 / pass 360 / fail 0**；bridge 冒烟 `futures_foreign_sina(symbols=["CL","GC"])` → rows=2（hf_CL NYMEX原油 81.103 prev_settle 80.91；hf_GC COMEX黄金 3672.319 prev_settle 3734.6；time/date 05:59:53 / 2026-12-19 等）；provider `futuresSpot` count=2；`hf_GC,hf_NG` → 2 行（NG 2.318 pct -3.62%）；`nf_RB0` → INVALID_PARAM。证据 `reports/evidence/dsh-round69-futuresspot-bridge-smoke.txt`、`dsh-round69-academic-npm-test.txt`。
- **8787 重启**（旧 job `pwsh-a71fd2456d864761` → 新 job **`pwsh-02aa238fa8444005`**）：`GET /api/v1/realtime/futuresSpot?codes=hf_CL,hf_GC` → **200** ok capability=futuresSpot source=akshare data_status=open-licensed count=2（hf_CL price 81.103 prev_settle 80.91 chg 0.193 pct_chg 0.23854 hold 0 time 05:59:53 date 2026-12-19；hf_GC price 3672.319 prev_settle 3734.6 chg -62.281 pct_chg -1.66768）；2nd call `meta.cache=hit cached=true age_ms=4`；`codes=nf_RB0` → 502 INVALID_PARAM。证据 `reports/evidence/dsh-round69-8787-futuresspot-live.txt`。
- **D:\dsh**：新增 `src/server/academic_futures.js`（`ACADEMIC_FUTURES_PRIMARY=1`；`fetchQuotes(codes, opts)` 返回与 `FuturesFetch.fetchQuotes` 同形：`{ok,ts,ask,items,usable,unsupported,missing,cached,src:"academic-research",academic_codes,fallback_codes}`；`hf_` 子集走 8787 futuresSpot（items 映射为 FuturesCore 形状：c/market:"hf"/name/price/prev/open/high/low/time/date/hold:null/vol:null/chg/pct/suspect?）；`nf_` 子集走 `FuturesFetch.fetchQuotes(other)` 并合并（按请求顺序）；未启用/无 hf_/academic 失败或空/国内子集失败 → 整个请求回退原链路；`stat()`）；`server.js` `serveFutures` 的 `FuturesFetch.fetchQuotes(codes,{fresh})` 单行改为按 enabled 选择 academic_futures 或原函数；`tools/pack_deploy.js` BACKEND + `src/server/academic_futures.js`；`AGENTS.md` 模块 248→249、requires 623/1166→626/1170；`.env` 追加 `ACADEMIC_FUTURES_PRIMARY=1`。新增 `test/test_academic_futures.js` **16 项通过**。D:\dsh 门禁：lint ✓ 6 规则、acceptance 16/16、pack_deploy --check ✓、check_requires 626 个 .js / 1170 处、ws_size 19641/570.86/97/16.79。
- **8008 重启**（加载新代码+env）：22:03:27 停 PID 22484 → `schtasks /run /tn "\dsh-dashboard"` → 22:03:32 新 `node server.js 8008` **PID 14052**；上一次重启（21:52，PID 22484）的启动补算：`bars SKIPPED 当天文件已是最新`、`acadlong SKIPPED …codes=2649`、index/sectors/cyq/poolguard/history/sentiment SKIPPED；character/events/backtest/futuresBars/alerts OK；`[chain] 启动补算 结束：成功 5 / 跳过 10 / 失败 0（44.4s）`；本次（22:03）同样 chainfill/character/bars/acadlong/index/sectors/cyq… 按守卫跳过（见日志）。
- **适配器 live**（server 同款 `.env` 直连 8787 + 原链路 nf_）：`fetchQuotes(["hf_CL","hf_GC"])` → ok src=academic-research items 2 usable 2 missing []（hf_CL 81.103 pct 0.2385；hf_GC 3672.319 pct -1.6677）；`fetchQuotes(["hf_CL","nf_RB0"])` → ok src=academic-research items 2 usable 2 missing [] academic_codes=1 fallback_codes=1（hf_CL 来自 academic；nf_RB0 螺纹钢 2942 pct -0.57 来自原链路）；stat calls=2 served=2 fallbacks=0 foreign=3 domestic=1。证据 `reports/evidence/dsh-round69-futures-adapter-live.txt`。
- 说明：8008 `/api/*` 需登录会话（无 cookie 401）→ 经 8008 HTTP 未验证（同 R68）；以适配器直连 8787 live + 新进程加载 `.env` 为证据。国内 nf_ 期货未替换（AKShare 外盘函数只含 hf_；用户未要求）。

### 第 68 阶段补充（2026-12-20）· 新实时能力 `usKline`（美股日K，第 97 个能力）+ 8787 重启后实测 200 / 缓存命中；D:\dsh `/api/uskline` opt-in 适配器上线（用户选定第 1 项）

- **academic**：`src/catalog.js` 新增 `usKline`（symbol/date/open/high/low/close/volume；key `symbol|date`；默认 `{symbol:"AAPL",count:5}`）；`src/akshare_provider.js` 加 CAPABILITIES + `_fetchUsKline`（`_bridge({action:"us_hist_sina",params:{symbol,period,adjust}})`，period daily/weekly/monthly，adjust 空/qfq/hfq/qfq-factor/hfq-factor，count 1–1000 默认 5，rows 按 date 升序取末 count）；`src/synthetic_provider.js` 加 sample；`config/data_sources.json` akshare/synthetic 追加；`config/realtime_policy.json` 加 `usKline {ttl_ms:600000, stale_ms:86400000, params:{symbol:"AAPL",count:5}}`（实时能力 19）；`scripts/akshare_bridge.py` 新增 action `us_hist_sina` → `ak.stock_us_hist_sina(symbol, period, adjust)`（date→YYYY-MM-DD）并 `ALLOWED_ACTIONS.add`。测试：计数 96→97（admin/admin_api_keys/catalog/http_api/mcp/ops/unified_keys/provider）、akshare/sources 期望列表加 usKline、provider cases 加 usKline、admin 两处 without_records 95→96。生成文档重跑（api/openapi.json、api/capabilities.md、data-dictionary.*），`api:docs:check`/`data:docs:check` exit 0。
- **学术全量测试**：`npm test` → **tests 360 / pass 360 / fail 0**（exit 0）。
- **bridge/provider 实网冒烟**：`us_hist_sina(AAPL,daily,"")` rows=10099 cols `[date,open,high,low,close,volume]`（1984-09-07…2026-12-18，last close 337.76，ms≈2122）；provider usKline rows 5 2026-12-14…12-18（证据 `dsh-round68-uskline-bridge-smoke.txt`）。
- **8787 重启**（旧 job `pwsh-0c93b12bc56d4f8f` → 新 job **`pwsh-a71fd2456d864761`**）：`GET /api/v1/realtime/usKline?symbol=AAPL&count=5` → **200** ok source akshare data_status open-licensed count=5 lastRow 2026-12-18 close 337.76；2nd → `meta.cache=hit cached=true age_ms=4`；`symbol=.DJI` → 502 `REALTIME_UPSTREAM_FAILED … INVALID_PARAM`（函数仅个股）（证据 `dsh-round68-8787-uskline-live.txt`）。
- **D:\dsh**：新增 `src/server/academic_uskline.js`（`ACADEMIC_USKLINE_PRIMARY=1` 才启用；`tryServe(res,symbols,fallback,opts)`：非个股符号（前导点指数/非法）整请求走原链路；逐只 GET 8787 usKline count=5 → `{list:[{symbol,closes:[{d,c}],src}],src}`；全失败→异步 fallback；`stat()`）；`server.js` `/api/uskline` 单行接线；`tools/pack_deploy.js` BACKEND +1；`AGENTS.md` 模块 247→248 / requires 622→623、1165→1166；`.env` 追加 `ACADEMIC_USKLINE_PRIMARY=1`。新增 `test/test_academic_uskline.js` **13 项通过**。D:\dsh 门禁：lint ✓ 6 规则、acceptance 16/16、pack_deploy --check ✓、check_requires 624 个 .js/1166 处、ws_size 19639/570.83/97/16.78。
- **8008 重启**（加载新代码+env）：21:52:48 停 PID 1320 → `schtasks /run /tn "\dsh-dashboard"` → 21:52:57 新 `node server.js 8008` **PID 22484**；重启后的启动补算链：`bars SKIPPED 当天文件已是最新`、`acadlong SKIPPED 当天已生成（academic 长历史 2026-12-20T20:51:17+08:00；codes=2649）`、`index/sectors/cyq/poolguard/history/sentiment SKIPPED`、character OK 0.4s、events OK 33.0s、backtest OK 2.5s → 无重复重写（验证 R64/R66 的头部印记 & marker 守卫）。
- **适配器 live**：用 server 同款 `.env` 直连真实 8787：`tryServe(["AAPL","MSFT"])` → 200 src=academic-research list 2（AAPL 12-14 332.67…12-18 337.76；MSFT …12-18 452.15）fallback 0；`[".DJI",".IXIC"]` → fallback 1 headersSent false ✓（证据 `dsh-round68-uskline-adapter-live.txt`）。
- 备注：8008 `/api/*` 需登录会话（无 cookie 时 `/api/uskline`、`/api/health` 均 401）→ **经 8008 HTTP 的带鉴权请求未验证**（无用户密码）；以「适配器直连 8787 live」+「未鉴权 401 说明服务在响应」+「新进程已加载 `.env`」为证据。美国指数 sparkline（`.DJI/.IXIC/.INX/.NDX`）保持原链路。

### 第 67 阶段补充（2026-12-20）· 启用后稳态核查（chain_last_run: 15/15 ok、acadlong 63.4s；幂等 refresh → skipped）+ 用户选定下一阶段四项：uskline / futures / fx 决策 / 停牌错位（无代码变更）

- `data/chain_last_run.json`：`at 2026-12-20T12:56:49.608Z, label "[启动补算] ", counts {ok:15, skipped:0, error:0}, ms 399215`；`acadlong` 条目 `status ok, ms 63433, detail "academic 长历史已重写 daily_bars_long.js：codes=2649 got=2649 日历 2024-05-06→2026-12-18（640，63s）", changed ["daily_bars_long.js"]`；全部 15 步 ok。
- 幂等实测：`refresh(DATA,{log:noop})` → `{"saved":false,"skipped":true,"reason":"当天已生成（academic 长历史 2026-12-20T20:51:17+08:00；codes=2649）"}`；8008 仍 open（PID 1320）；周日无新链触发。证据 `reports/evidence/dsh-round67-post-enable-state.txt`。
- **用户选定下一阶段优先（多选 4 项）**：① 新能力 `/api/uskline`（美股日K）；② 新能力 `/api/futures`（外盘期货快照）；③ `/api/fx` 决策；④ 修停牌错位（长历史按日期对齐）。→ 后续按此推进；①② 是契约变更（academic 新 realtime capability + provider + bridge action + realtime_policy + 测试 + 文档；D:\dsh opt-in 适配器）。
- 摸底：`D:\dsh\server.js:458-545`：`/api/uskline` 响应 `{list:[{symbol, closes:[{d,c}]}]}`（近 5 日收盘，缓存 10 分钟，4 并发）；`/api/futures` → `FuturesFetch.fetchQuotes(codes,{fresh})`，codes 白名单 `^(hf|nf)_[A-Za-z0-9]{1,14}$` ≤60，返回 `{ok, items:[…]}` + alerts/ctx 附加字段。academic `config/realtime_policy.json` 现有 18 能力；`src/catalog.js` 的 `CAPABILITY_CATALOG`（83 项）派生 `CAPABILITY_IDS`。

### 第 66 阶段补充（2026-12-20）· 真实运行成功（2628/2628，verify 全等）→ 启用 `\dsh-dashboard` → 8008 进程内收盘链「启动补算」15/15 成功，链内 `acadlong` 63.4s 重写成功 ✅

- **手动真实运行**（job `pwsh-3dfb931810264036`）exit 0（20:47:24）：`RESULT {"saved":true,…codes":2628,"got":2628,"wallSec":6646}`；`cached=278 failed=0`；底座 48,340,694 bytes、sha256 `08D4EE6D…FF9A6`、头 `于 2026-12-20T20:47:24+08:00`（existingFresh 正则匹配 ✓）、marker 与底座一致；`verify-full`（R56 备份副本 vs 新底座）：`identical=2628 diff=0 datesEq=true lensBad=0`。
- **启用 `\dsh-dashboard`**（20:48:30 `schtasks /change /enable`，Next Run 20:50:00）→ 20:50:02 `node server.js 8008`（PID 1320）；端口 8008 open；`GET /api/health` 401（需认证，服务在响应）；任务 Status=Running（wrapper 等待 server）。
- **进程内「启动补算」15/15 成功（399.2s）**：chainfill 4.7s、character 0.5s、bars 62.2s（周日 append 0/2586 → 回退全量；腾讯 2607 成功/3 失败/保留旧缓存 42；daily_bars.js 2649 只、daily_bars_long.js ≈47561KB）、**acadlong 63.4s OK**（codes=2649 got=2649，`cached=2628 failed=0`，21 只新码回源；由 server 的 `.env` 的 `ACADEMIC_API_KEY_FILE` 凭据成功）、index 1.3s、events 34.5s、sectors 11.4s、cyq 146.1s（2595 成功/15 失败）、poolguard 96.6s、history 0.4s、backtest 1.8s、sentiment 0.0s、futuresBars 8.2s、night 2.2s、alerts 0.3s；`[chain] 启动补算 结束：成功 15 / 跳过 0 / 失败 0（399.2s）`。
- **链后核对**：marker（at 20:51:17, codes 2649, targetBytes 48703172）与底座一致 ✓；底座 48,703,172 bytes、sha256 `912584BA…F3015A`、头 `于 2026-12-20T20:52:20+08:00` ✓；`verify-full`（备份 2628 vs 底座 2649）：共同 2628 只 `identical=2628 diff=0`、`missingFromCandidate=21`（bars 新增码）、`datesEq=true lensBad=0`。
- 证据：`reports/evidence/dsh-round66-verify-real-run-vs-backup.txt`、`…-verify-after-chain-vs-backup.txt`、`…-dashboard-boot-chain-log.txt`；门禁（底座替换后）lint ✓ 6 规则（ws_size 19634/570，+1 为 `last_build.json`，在容差内）、acceptance 16/16、pack_deploy --check ✓。
- 备注：原「手动运行成功且底座带 于 印记」这一前置条件已满足；进程内链已复验「bar 步跳过」逻辑不再需要在周日验证（下次交易日 15:05 后即真正验证）。
- 服务器保持运行（PID 1320，127.0.0.1:8008）；更新 `docs/academic-long-bars-switch-plan.md` §7、`docs/acadlong-automation-trigger-facts.md` §3.5。

### 第 65 阶段补充（2026-12-20）· 等待真实运行收尾期间的就绪核查：8008 健康端点/日志事实 + 只读收尾检查脚本（无代码变更）

- 8008 探活与日志：`server.js:805/813` `GET /api/health`（非 GET → 405）；`DATA=D:\dsh\data`（`data_root.js`）；`run_dashboard.cmd` 日志 `D:\dsh\data\logs\dashboard-<YYYYMMDD>.log`（PowerShell `*>` 输出为 UTF-16LE+BOM，读取须按 utf16le 解码）。
- 新增 `reports/evidence/dsh-round65-post-run-check.cjs`（只读）：日志末尾（progress/RESULT/EXIT，UTF-16LE 兼容）、`last_build.json`、底座 size/mtime/sha256/头 110 字符/existingFresh 正则、marker 与底座一致性、temp rows 计数。19:49:52 输出：`progress got=1350 failed=0/2628 wall=3101s`，无 RESULT/EXIT；marker 不存在；底座 `48,340,503 / 2026-12-20T09:01:24.111Z / sha256 5A14C700…E8B985`；头部 `CANDIDATE SAMPLE — built by academic_long_bars prototype` → `existingFresh regex: NO MATCH`；rows 1387。→ 真实运行尚未收尾，继续等待（未启用 dashboard）。
- 运行进度：19:48:59 `got=1350 failed=0/2628 wall=3101s`（续跑后 1072/3101s ≈ 0.346 只/s → ETA ≈20:50）。

### 第 64 阶段补充（2026-12-20）· 门禁复跑全绿 + 只读核查 `bars_fetch.existingFresh` 与新旧底座头部「于 <时间>」印记的兼容性（无代码变更）

- **门禁（R62/R63 改动后）**：lint ✓ 6 规则、acceptance **16/16**、check_requires **622/1165** ✓、pack_deploy --check ✓、ws_size **19633/570/97/16.76** —— 全部 exit 0（证据 `reports/evidence/dsh-round64-freshness-guard-check.txt`）。
- **兼容性核查（为启用 dashboard 做前置验证）**：`src/fetch/bars_fetch.js:448-458` 的 `existingFresh(outName)` 只读文件前 400 字符，匹配 `/gen:"(…)/` 或 `/于 (YYYY-MM-DD)T(HH):(MM)/`，并且要求「日期=今天」且「若现在 ≥15:05 则生成时间 ≥15:05」；`bars_fetch.js:470` 只有 `existingFresh(OUT_NAME) && existingFresh(LONG_NAME)` 才 `skipped:"当天文件已是最新"`。
  - 实测当前生产底座（R56 原型候选）头：`/* daily_bars_long.js (CANDIDATE SAMPLE — built by academic_long_bars prototype …` → **不匹配** → `existingFresh(LONG_NAME)=false`；备份（旧 bars_fetch 产物）头 `…由 bars_fetch.js 于 2026-12-18T17:31:43+08:00 生成` → 匹配 `于 2026-12-18T17:31`。
  - 正式 builder（本轮真实运行正在用）头一行：`…（由 academic_long_bars_build.js 于 " + meta.gen + " 生成；…`，`meta.gen=isoLocal()`（本地时间带 +08:00）。计算前缀 63 字符、时间戳结束于偏移 88（<400）→ 匹配 `于 2026-12-20T19:50`。⇒ 真实运行把底座换成 builder 产物后，`existingFresh(LONG_NAME)` 在当天 ≥15:05 生成时为 true → 之后每 5 分钟的链触发 bars 步会 `skipped:当天文件已是最新`，**不会**重复 bars→acadlong 重写（此风险仅存在于「仍装原型候选」的窗口）。
  - **启用 dashboard 的前置条件**：真实运行成功且确认底座头部出现 `于 2026-12-20T…`（builder 产物）后再启用 `\dsh-dashboard`。当前底座仍是 R56 原型候选（无「于」印记）；此刻启用会让启动补算链的 bars 步重抓并重写底座、acadlong 与手动运行并发（§3.2 第 5 条）——故继续等待。
- **真实运行**（job `pwsh-3dfb931810264036`）：19:46:42 本地 `progress got=1300 failed=0/2628 wall=2972s`（续跑后 1022 只/2972s ≈ 0.344 只/s → ETA ≈20:50），rows 1320+；底座仍 48,340,503 bytes（mtime 17:01:24）；`last_build.json` 未写出。

### 第 63 阶段补充（2026-12-20）· 用户决策落地（一）：loop 自动动作排除 `acadlong` + 8008 服务凭据就绪；`\dsh-dashboard` 启用推迟到真实运行结束后（有 D:\dsh 代码变更）

- **用户决策**（ask_user_question）：① 每日自动刷新 = **启用 `\dsh-dashboard`（8008 服务、恢复进程内收盘链）**；② **从 loop 自动动作中排除 `acadlong`**。
- **loop 排除 acadlong**：`src/core/loop_diag_rules.js` 四类 actions 过滤（missing / stale / ancient / lagging）加 `k !== "acadlong"`（ancient 用 `x.key !== "acadlong"`）→ 再不会生成 `data.chain-step[acadlong]` 动作（evidence 仍如实列出落后事实）。`test/test_academic_long_bars_fetch.js` §11 静态钉（`!== "acadlong"` 恰 4 处）→ **33 项**。
- **测试期望更新**：`test/test_loop_report.js` 增 `NOAUTO150`（STEPS 里 key==="acadlong" 计数），N150/N153/N156 的 `--skip 砍掉 N 条` 期望改为 `NCHAIN150 - SUPP150 - NOAUTO150`（droppedBySkip 少 1 条是排除 acadlong 的直接结果）→ 111 项通过。
- **附带修复**（`test_loop_cli.js` N248 全量真 spawn 查到）：`tools/academic_long_bars_build.js`、`tools/academic_kline_sync.js` 未知参数此前退 1 → 按全仓 CLI 闸门约定退 **2**（`e.exitCode=2`；`--help` 仍 0，其它错误仍 1）→ `test_loop_cli.js` **77 项**通过。
- **8008 服务凭据**：密钥值只写 `C:\Users\lifanjie\.dsh-academic\api-key.txt`（icacls 限当前用户+SYSTEM；不进仓库/报告/输出；可读、len 36、前缀 afk_）；`D:\dsh\.env`（已 gitignore）追加 `ACADEMIC_API_BASE=http://127.0.0.1:8787`、`ACADEMIC_API_KEY_FILE=…\api-key.txt`（不含密钥）；`env_file.load` 验证 keys=6/added=6。未启用任何 `ACADEMIC_*_PRIMARY` 开关。
- **`\dsh-dashboard` 启用推迟**（原因）：`boot_timers.js` 服务启动 8s 后无条件 `runChain("启动补算")`；周日 `existingFresh(daily_bars.js)`=false ⇒ bars_fetch 全量重取并重写 `daily_bars_long.js`，随后链里的 acadlong 会与正在跑的手动 refresh **并发写同一个 temp rows 目录并各自回源**（网关并发 4 → 可能 503），且共用同一 candidate 路径。顺序：真实运行收尾（marker 写成功）→ 再启用任务（启动补算链将 bars→acadlong（rows 全缓存，重建快）→…→cyq）。
- **本轮测试/门禁**：lint ✓ 6 规则；fetch 33；loop 59；loop_calendar 88；loop_regressions 97；loop_manual_cli 72；loop_report 111；loop_cli 77；loop_round 81；loop_safety 80；loop_cleanup 50；build 28。
- **真实运行**（job `pwsh-3dfb931810264036`）：19:40:53 `[acadlong] progress got=1150 failed=0/2628 wall=2534s`（≈0.34 只/s → ETA ≈20:50），rows=1189；底座仍 48,340,503 bytes。

### 第 62 阶段补充（2026-12-20）· 修复环路 `data.chain-step` 对 `acadlong` 的超时不匹配（30→200 分钟）+ 测试钉住（有 D:\dsh 代码变更）

- **变更**：`D:\dsh\src\core\loop_act.js`（`data.chain-step` runner，~116 行）超时表达式 `(heavy ? 120 : 30)` → `(heavy ? 120 : step === "acadlong" ? 200 : 30)`（分钟；`a.args.timeoutMs` 仍可覆盖；`heavy=/^(picks|leftside)$/` 不变 ⇒ acadlong 堆仍 4096MB）。理由：R61 查出 loop 诊断可能对 `acadlong` 发 `data.chain-step` 动作，而默认 30 分钟 ≪ 实测全量 ~145 分钟 → 会被杀并记失败。
- **测试**：`test/test_academic_long_bars_fetch.js` 新增 §10 静态钉（检查 `loop_act.js` 含 `step === "acadlong" ? 200 : 30` 与 heavy 规则）→ **32 项通过**；`test_loop.js` 59、`test_loop_calendar.js` 88、`test_loop_regressions.js` 97、`test_loop_manual_cli.js` 72 通过。
- **门禁**：lint ✓ 6 规则、acceptance 16/16、pack_deploy --check ✓、ws_size 19633/570/97/16.76（文件未增）；check_requires 未重跑（无 require 变化；最近 622/1165）。
- **未改**：任务计划（`\dsh-dashboard` 仍 Disabled）、服务、环境；「是否让 loop 自动执行 acadlong（单轮可能 3h+）/ 是否启用 8008 进程内链 / 新增定时任务」仍待用户决策。
- **真实运行**（job `pwsh-3dfb931810264036`）：19:07:10 本地 `[acadlong] progress got=500 failed=0/2628 wall=619s`（续跑后 222 只/619s ≈ 0.36 只/s → ETA ≈20:45），rows=503；底座仍 48,340,503 bytes。
- `docs/acadlong-automation-trigger-facts.md` §3.1 已补记修复。

### 第 61 阶段补充（2026-12-20）· 只读补查：loop 的 `data.chain-step` 动作对 `acadlong` 的超时风险（30 分钟 vs 实测 ~145 分钟）—— 建议待用户决策（无代码变更）

- 追查 R60「`\dsh-loop` 是否涵盖 acadlong」的代码路径（只读 D:\dsh）：
  - `src/core/loop_observe.js`：`products.stale / lagging / missing` 是**步骤 key**（`x.key`）；`acadlong` 已进 STEPS 且 `products:["daily_bars_long.js"]`、`window:"close"` → `daily_bars_long.js` 落后/缺失时可能同时列出 `bars` 与 `acadlong`。
  - `src/core/loop_diag_rules.js:180/193/204/225`：对 stale/missing/lagging 每个 key 发 `{action:"data.chain-step", args:{step:k}}` → **可能发出 `step:"acadlong"` 的动**作。
  - `src/core/loop_act.js`（~112–116 行）`data.chain-step` runner：`const heavy = /^(picks|leftside)$/.test(step)`；`node --expose-gc --max-old-space-size=(heavy?8192:4096) src/server/close_chain.js --only=<step>`（`args.force` 时加 `--refetch`）；**timeout = args.timeoutMs || (heavy ? 120 : 30) 分钟**。
  - ⇒ `acadlong` 不在 heavy 名单 → 若 loop 执行该动作，**30 分钟**超时；全量实测约 **145 分钟**（2628 只 × ~3.3s，网关并发 4）→ 会被杀死并记失败；带 force 时还可能在白天重复撞上游。
  - **建议（需用户授权后才改；本轮未改 loop 代码）**：把 `acadlong` 列入 long-running 名单并给 ≥180 分钟超时，或让 loop 不自动对 `acadlong` 发动作（仅手动/8008 进程内链触发）。
- 已写入 `docs/acadlong-automation-trigger-facts.md` §3.1。
- **真实运行**（job `pwsh-3dfb931810264036`）：19:03:36 本地 `progress got=400 failed=0/2628 wall=329s`（续跑后 122 只/329s ≈ 0.37 只/s → ETA ≈20:45），rows=430；底座仍 48,340,503 bytes。

### 第 60 阶段补充（2026-12-20）· 只读核查「`acadlong` 每日自动触发靠什么」：当前启用的计划任务都不会自动跑它（`\dsh-dashboard` 被禁用）→ 待用户决定（无代码变更）

- **新增 `docs/acadlong-automation-trigger-facts.md`**（只读 `schtasks` + `D:\dsh\deploy\run_*.cmd`）：
  - `\dsh-picks`（周一–五 15:20，上次 12-18 15:20 结果 0，下次 12-21 15:20）→ `run_picks.cmd`：`picks_guard.js`（真交易日 15:05–23:30 才放行）→ `node --expose-gc --max-old-space-size=5120 src/server/close_chain.js --only=picks,leftside --refetch` —— **只跑 picks,leftside**。
  - `\dsh-loop`（周一–五 17:30，上次 12-18 结果 **1**）→ `run_loop.cmd`：`node scripts\loop.js --once --auto-commit --health-session=auto`（环路 agent；是否/如何涵盖新步骤 `acadlong` 未核实）。
  - `\dsh-dashboard`（One Time Only + 每 5 分钟）**状态 Disabled**；`run_dashboard.cmd` 设 `BARS_APPEND=1`、`BARS_CONC=8`、`CYQ_CONC=8`、`CHAIN_SKIP=picks,leftside` → `node --expose-gc --max-old-space-size=4096 server.js 8008 --host=127.0.0.1`；其进程内收盘链（快照成功后触发）才会按表跑 bars→**acadlong**→index→…→cyq；但任务禁用 + 本会话 8008 未运行 ⇒ 该触发当前不会发生。
  - **结论**：当前启用中的任务没有任何一条会自动跑 `acadlong`。要让 acadlong 每日自动刷新，需用户授权其一：(i) 启用 `\dsh-dashboard`/让 8008 服务运行（其链 `CHAIN_SKIP=picks,leftside` 含 acadlong）；(ii) 新增/调整定时任务（例如每日 15:10 起 `--only=bars,acadlong,cyq,…`；acadlong 全量约 2–2.4h，需 8787 可用）。**本轮未改任何任务/服务/环境**。
  - 既有现象（非本轮引起）：picks 任务 15:20 只读现有 `daily_bars_long.js`；若当天 bars 未刷新（8008 未跑）则用上一交易日长历史（今天底座覆盖到 2026-12-18）；`\dsh-loop` 上次结果 1。手动补跑：`node src/server/close_chain.js --only=acadlong`（≥15:05 才工作；当天已成功则 skipped）；不要并发手动 `refresh()`（不受 close_chain 的 RUNNING 锁约束）。
- **真实运行进度**（job `pwsh-3dfb931810264036`，修复后代码续跑）：19:00:45 本地 `[acadlong] progress got=350 failed=0/2628 wall=186s`（续跑后 72 只/186s ≈ 0.39 只/s → ETA ≈20:40），rows=370；底座仍为 R56 候选 48,340,503 bytes。

### 第 59 阶段补充（2026-12-20）· 代码自查发现并修复 `acadlong` 两处缺陷（解析 got= 取错 progress 值；缓存写入工作树撑大 ws_size）→ 门禁复绿；真实运行从缓存续跑（有代码变更）

- **缺陷 1（会使真实运行误判失败）**：`src/fetch/academic_long_bars_fetch.js` 原用 `outText.match(/got=(\d+)/)` 扫整个 stdout → 会命中第一条进度行 `progress got=50 failed=0/2628` 而非最终 `got=2628` → 即使构建成功也会报「候选代码数不一致（got=50 codes=2628）」并**不覆盖**。**修复**：只解析最后那行 `候选写入：…`（`/^候选写入：[^\r\n]*/m`）+ `codes=(\d+)` / `/\|\s*got=(\d+)/`；没有该行 → error「无法从构建输出解析 codes/got」。
- **缺陷 2（会使 lint/acceptance 每天变红）**：原先把 rows 缓存（2628 个 JSON）与 48MB 候选写在 `D:\dsh\data\academic_long_bars\` → 工作树 ws_size 被撑大（运行中实测 19633→19866 文件、570→588MB；跑完更大）→ `scripts/lint.js` 的「文档数字/ws-size」（±12 文件 / ±2MB）失败、acceptance 连带失败。**修复**：缓存根默认 `<os.tmpdir()>/dsh-academic-long-bars/`（`rows/<YYYYMMDD>/`、`candidate/`），`ACADEMIC_LONG_CACHE_DIR` 可覆盖；工作树只留小标记 `<DATA>/academic_long_bars/last_build.json`。`test_academic_long_bars_fetch.js` 增加「data/ 下不产生 rows/candidate 大文件」断言，共 **31 项通过**；另把 fake stdout 改为进度行 `got=1`、汇总行 `got=2`（旧实现会因此失败）以钉住缺陷 1。
- **处置**：18:55–18:56 终止旧代码真实运行（job `pwsh-c7b72e52f0be4864`，无孤儿 builder 进程）；将 278 个已验证 rows 文件移到 `%TEMP%\dsh-academic-long-bars\rows\20261220`；删除 `D:\dsh\data\academic_long_bars`（仅剩空目录）；18:56:40 以修复后代码重启真实 `refresh()`（job **`pwsh-3dfb931810264036`**，日志 `reports/evidence/dsh-round59-acadlong-realtime-run.txt`）→ 从 278 个缓存续跑，18:57:14 rows=297、18:57:38 rows=306（继续增长）。
- **修复后门禁（均 exit 0）**：lint ✓ 6 规则（含 ws-size 19633/570/97）、acceptance **16/16**、check_requires **622/1165** ✓、pack_deploy --check ✓、ws_size `files=19633 mb=570 noisePct=97 codeMb=16.76`（与 `D:\dsh\AGENTS.md` 一致）；`test_academic_long_bars_fetch.js` **31/31**。证据 `reports/evidence/dsh-round59-fixes-and-gates.txt`。
- **未变**：生产底座仍为 R56 切换后的候选（48,340,503 bytes；新运行成功后才会再重写）；未替换清单与停牌错位等不变。

### 第 58 阶段补充（2026-12-20）· 剩余缺口登记（`docs/dsh-data-source-gap-register.md`）+ `acadlong` 真实运行进度（无代码变更）

- **新增规划文档 `docs/dsh-data-source-gap-register.md`**：把 D:\dsh 的「已替换 / 已有 opt-in 适配器 / 未替换」一次讲清（只读代码 + 前序实测）：
  - ✅ 已替换：640 根日K长历史底座（第 56 轮，`acadlong` 步骤）。
  - ◐ 已有适配器（`src/server/academic_*.js`，均 **opt-in 环境变量开关、默认关**；8008 本会话未运行 → 部署 env 是否启用**未验证**）：`/api/kline`（`ACADEMIC_KLINE_PRIMARY=1`；另有 `ACADEMIC_KLINE_CACHE_DIR/TTL_MS/COUNT`、`ACADEMIC_KLINE_SWR=1` 默认关）、`/api/px`（`ACADEMIC_PX_PRIMARY=1`）、`/api/txmin`（`ACADEMIC_MINUTE_PRIMARY=1`）、`/api/ulist`（`ACADEMIC_QUOTE_PRIMARY=1`，全球 secid 不走）、`/api/fflow?klt=101` 与 `/api/sflow`（`ACADEMIC_FLOW_PRIMARY=1` → 8787 fundFlow，受东财限流阻塞，见 R57）。
  - ✗ 未替换：`/api/fflow?klt=1`（分钟级，academic_flow.js 头注明 academic 暂无等价能力）；`/api/fx`（R46 探测 AKShare 无等价：仅 USD/CNY、无 USD/CNH、无 time/chg/pct）；`/api/futures`（R46 探测 `futures_foreign_realtime_sina(["CL","GC"])` OK rows=2）；`/api/uskline`+`/api/us`（R46 探测 `stock_us_hist_sina("AAPL","daily","")` OK rows=10099 last 2026-12-18 close 337.76）；主表实时主力资金 `f62/f184/f66`；板块/龙虎榜/公告/新闻。
  - 代码定位：`D:\dsh\server.js` 行号：`/api/ulist` 1129、`/api/txmin` 1145、`/api/sflow` 1151、`/api/fx` 1157、`/api/futures` 1161、`/api/uskline` 1165、`/api/px` 1171、`/api/kline` 1180、`/api/fflow` 1189、`/api/lhb*` 1027、`/api/us` 1028。
- **`acadlong` 真实端到端运行**（job `pwsh-c7b72e52f0be4864`）：18:51:19 本地 `[acadlong] progress got=150 failed=0/2628 wall=482s`（≈0.31 只/s），rows 缓存 174 个文件；底座仍为切换后的 48,340,503 bytes。

### 第 57 阶段补充（2026-12-20）· `fundFlow` SWR 在线复验仍 502（东财仍限流，单次后不再重试）+ `acadlong` 真实端到端运行进度（无代码变更）

- **`fundFlow` SWR 在线复验（第 4 次尝试，仍失败）**：UTC `2026-12-20T10:47:20Z`（距上次 06:59:23Z 约 **3h48m**，冷却早已过期）单次 `GET http://127.0.0.1:8787/api/v1/realtime/fundFlow?code=sh600519&limit=30`（x-api-key）→ **HTTP 502，~12.1s**；`logs/akshare_rate_limit.json` 更新 `recorded_at=2026-12-20T10:47:32.303Z`、scope `eastmoney`、`until=1797763952302`（= `2026-12-20T10:52:32Z`），reason `Push2RateLimitError: 东方财富 push2 行情服务器断开了连接…`。→ 东财 push2 对当前 IP 仍在限流（即使冷却窗口已过很久，一请求就再次触发）；**未再重试、未绕过**。`fundFlow` 的 SWR（policy ttl 30s / stale 600s / `stale_while_revalidate:true`）仍**只有策略测试覆盖、无在线 stale 命中实证**，受上游不可用阻塞。证据 `reports/evidence/dsh-round57-online-checks.txt`。
- **`acadlong` 真实端到端运行（job `pwsh-c7b72e52f0be4864`，18:41 起）**：`progress got=100 failed=0/2628 wall=330s`（18:47:58 本地；≈0.30 只/s → ETA ≈21:10 本地）；rows 缓存文件 109 个；`D:\dsh\data\daily_bars_long.js` 仍为切换后的 48,340,503 bytes（运行结束后才会替换）。8787 的 kline 单请求约 13s（api_calls 最近记录 duration_ms≈13000）。
- **未变**：整体目标仍未完成；无代码变更。

### 第 55 阶段补充（2026-12-20）· 生产工具（`D:\dsh\tools\academic_long_bars_build.js`）24 只样本实跑：并发下 503 失败时 fail-safe（不写候选）→ 重跑续传成功 → 24/24 与底座全等 + 全量构建进度

- **生产工具 24 只等距样本实跑（`--pool --sample 24 --dates-from base`，`--conc 4`）**：
  - 第一次（与全量构建并行、16:28–16:30 本地）：`total=24 ok=22 cached=0 failed=2 bars=0 written=false wallSec=130` exit **2**；2 个失败均为 `status=503 REALTIME_BUSY 实时上游并发已满，排队超时，请稍后重试`（`603103`、`688187`）→ 工具按设计**未写候选**（fail-safe），但已成功的 22 只 rows 已入缓存。证据 `reports/evidence/dsh-round55-prod-tool-sample24-build.txt`。
  - 第二次（重跑续传，16:30:48–16:31:05）：`total=24 ok=24 cached=22 failed=0 bars=24 eq640=24 lt640=0 gt640=0 wallSec=17 written=true bytes=456395` exit **0** → 已缓存 22 只直接读、只回源 2 只；候选 `%TEMP%\dsh-r55-prod-sample\daily_bars_long.sample24.js`（meta `gen 2026-12-20T16:31:05+08:00, codes 24, candidate:true, mode:positional, datesFrom:base, calendarN:640`）。
  - **verify（`dsh-round45-verify-full.cjs` 对 24 只候选）**：`candidate codes=24 base codes=2628 missingFromCandidate=2604 extraInCandidate=0 datesEq=true lensBad=0`；**`identical(all c/v/o/h/l/ld/y0)=24 diff=0 fieldDiff={c:0,v:0,o:0,h:0,l:0,ld:0,y0:0}`**（missing 2604 因只抽 24 只）。证据 `reports/evidence/dsh-round55-prod-tool-sample24-verify.txt`。
  - 结论：生产工具在真实 8787 下（含上游繁忙 503 场景）表现符合设计：失败→exit 2 且不写；缓存续传后成功；样本 24/24 与现底座逐位全等（累计样本：原型 positional 48/48 + 冒烟 3/3 + 生产工具 24/24）。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：16:31:05 本地 `progress got=1900/2628 failed=0 wall=5568s`（≈2.93s/只；剩余 728 只 ≈36 分钟，ETA ≈17:07）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 54 阶段补充（2026-12-20）· `test_picks` 卡点**复现**（第二次同样停在 `packOnce(ctx)`；WS 7.3GB）→ 终止、基线记为“无法合理时间内完成” + 全量构建进度

- **`test_picks` 重跑（job `pwsh-4041b4a418f24448`，日志 `reports/evidence/dsh-round53-test-picks-rerun.txt`）**：
  - 16:03:43 启动；16:05:20 日志 18,444 bytes（§11）；16:09:45 39,410 bytes / 321 行 / 259✓ 2✗；16:15:22 41,358 bytes / 342 行 / 278✓ 4✗（最后行「✓ IC 区块渲染不出现 undefined/NaN」）；
  - **16:20:47 起 43,296 bytes / 362 行 / 295✓ 4✗**，最后一行「✓ 指数 1 日均值与独立重算一致（±0.02）｜重算 0.064% / 面板 0.06%」——与首次运行停在**完全相同**的位置（其后是一次 `packOnce(ctx)`）；
  - 16:20:47→16:26:13 无新断言；node PID 11216 工作集 6093MB→**7300MB**（8GB 堆上限）、CPU 1560s；
  - → 16:27 左右 `job_kill` 终止（**非测试裁定**）；已向日志追加终止说明。两次运行终止前统计一致：**295 ✓ / 4 ✗**（同 4 项：反转变体 fade 改变打分；pack_deploy：FRONTEND 含 picks_view.js；判读文本由数字生成（三种措辞齐全成体系）；★实测 ①位置 IC<0.05 不足以覆盖 0.30% 成本，1日 IC=-0.0539；本轮 ✗ 列表 `reports/evidence/dsh-round54-test-picks-rerun-failures.txt`）。
  - **结论**：`test_picks.js` 基线在当前状态下**无法在合理时间内完成**（可复现地停在 `packOnce(ctx)`，疑似该全池打包在当前数据规模下的内存/性能问题）；我方自第 43 轮以来未改 D:\dsh 源码（仅新增 `tools/academic_long_bars_build.js` 与它的测试、以及 `AGENTS.md` 数字），非本任务改动引起；原因未排查。切换后必须另行安排 `test_picks` 回归（先排查该卡点），或以其已能完成的部分 + 4 个既有 ✗ 作对照。
- **切换方案 §3.5** 已更新为上述结论。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：16:26:13 本地 `progress got=1850/2628 failed=0 wall=5419s`（≈2.93s/只；剩余 778 只 ≈38 分钟，ETA ≈17:04）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 53 阶段补充（2026-12-20）· `test_picks` 首次基线运行被终止（36 分钟无新断言；部分日志 295✓/4✗）+ 已重新单独启动 + 全量构建进度

- **`test_picks` 首次基线尝试（job `pwsh-584557a712554f03`）**：15:26:48 启动，15:44:23 起日志停在 43,296 bytes（362 行）；到 16:03 共 36 分钟无新断言（node 进程 CPU 1939→2441s、WS ~3.4GB，单线程忙；`test_picks.js:1563-1569` 该行之后是一次 `packOnce(ctx)`）→ 按第 52 轮计划于 ~16:03 `job_kill` 终止（**终止≠测试裁定**，无最终 exit code）。
  - 终止前日志统计：**295 个 ✓、4 个 ✗**；4 个 ✗（明细 `reports/evidence/dsh-round53-test-picks-partial-failures.txt`）：
    - `L107 ✗ 反转变体 fade 改变打分（②的 20 日涨幅项与 ④ 反向）`
    - `L231 ✗ pack_deploy：FRONTEND 含 picks_view.js`
    - `L333 ✗ 判读文本由数字生成（不稳定/无预测力/显著 三种措辞齐全成体系）｜例：负向较弱（t=-7.1 显著）· **与设计方向相反**`
    - `L337 ✗ ★ 实测：①位置与设计方向一致但强度弱（|IC| < 0.05，不足以覆盖 0.30% 往返成本）｜① 1日 IC=-0.0539`
  - 这些 ✗ 属当前工作区既有状态（本轮未改 D:\dsh 源码）；是否与数据漂移/未提交改动有关未判定；仅作为切换前对照基线的一部分记录。
- **重新单独启动**：~16:03:30 起 job **`pwsh-4041b4a418f24448`**（`npm run test:picks`，日志 `reports/evidence/dsh-round53-test-picks-rerun.txt`，结束时追加 `EXIT=<code>`）→ 结果待下一轮读取；若仍长时间停在同一处，则基线记为“无法在合理时间内完成（日志停在…；295✓/4✗ 为终止前部分统计）”，切换后另择时单独补跑。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：16:03:53 本地 `progress got=1400/2628 failed=0 wall=4078s`（≈2.91s/只；剩余 1228 只 ≈60 分钟，ETA ≈17:04）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 52 阶段补充（2026-12-20）· `test_picks.js` 切换前基线尝试（进行中/异常慢）+ 全量构建过半（无代码变更）

- **尝试补跑 `test_picks.js` 基线**（`npm run test:picks` = `node --max-old-space-size=8192 test/test_picks.js`；后台 job `pwsh-584557a712554f03`，日志 `reports/evidence/dsh-round52-test-picks-baseline.txt`；另见观察记录 `dsh-round52-test-picks-observation.txt`）：
  - 15:26:48 启动；15:28–15:44 正常输出 chk 行；**15:44:23 起日志停在 43,296 bytes、最后一行「✓ 指数 1 日均值与独立重算一致（±0.02）｜重算 0.064% / 面板 0.06%」**；
  - 到 16:01:05（已 34 分钟）仍无新行：node PID 1232 CPU 从 1939s（15:55）→ 2321.8s（16:01）、工作集 2978MB → 3431MB（单线程持续计算、非死锁；疑似 `packOnce(ctx)`（全池 picks 打包）在与全量构建并行时极慢/GC 压力）；
  - → **基线 PENDING**（不是通过也不是失败）。job 保持运行；若下一轮仍无新行则终止，待全量构建结束后单独重跑（旧记录 ~687s 未经本状态验证）。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：16:01:05 本地 `got=1350/2628 failed=0 wall=3957s`（≈2.93s/只，剩余约 62 分钟，ETA ≈17:03）；已过半。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 51 阶段补充（2026-12-20）· 引用长历史的 D:\dsh 测试清单 + 切换前基线（无代码变更）

- **grep `test/`（引用 `DAILY_BARS_LONG|daily_bars_long|DATES_LONG`）**：`test_picks.js`(21)、`test_loop_calendar.js`(16)、`test_academic_long_bars_build.js`(14)、`test_cyq.js`(13)、`test_phase_windows.js`(8)、`test_loop_report.js`(4)、`test_backtest_panel.js`(2)、`test_boot_timers.js`(1)、`test_badge_clock.js`(1)、`test_freshness_guard.js`(1)、`test_loop.js`(1)、`test_data_state_counts.js`(1)、`test_loop_docs.js`(1)、`test_dashboard.js`(1)。
- **切换前基线（本轮实跑 `node test/<file>`；证据 `reports/evidence/dsh-round51-prefixture-test-baseline.txt`）**：
  - 通过：`test_cyq.js` **256** 项 / exit 0（3.4s）；`test_backtest_panel.js` **36** / 0（0.4s）；`test_freshness_guard.js` **6** / 0（0.1s）；`test_loop_calendar.js` **88** / 0（4.5s）；`test_phase_windows.js` **101** / 0（0.2s）；`test_boot_timers.js` **39** / 0（3.4s）；`test_loop_report.js` **111** / 0（59.1s）；`test_loop.js` **59** / 0（0.1s）；`test_loop_docs.js` **31** / 0（16.0s）。
  - **既有失败**（非本轮代码；切换后对比用）：`test_dashboard.js` 604 通过 / **6** 失败（数据覆盖告警，第 47 轮基线）；`test_badge_clock.js` 109 通过 / **2** 失败（N358 徽章重算 vs `leftside_watch.json` 数量不一致：低位转折 34 vs 48、低位观察 1641 vs 1623 —— 数据漂移）；`test_data_state_counts.js` 28 通过 / **2** 失败（其两项断言是 `test_dashboard`/`test_badge_clock` 在本机数据下 exit 1 → 连带失败）。
  - **未跑**：`test_picks.js`（重；`npm run test:picks` 用 `--max-old-space-size=8192`，旧记录约 687s）——切换后必须补跑。
- **切换方案 §3.5 更新**：把“按仓内清单”替换为上述具体测试名与基线数字（切换后应与之一致或更好）。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：15:25:37 本地 `progress got=600/2628 failed=0 wall=1747s`（≈2.91s/只，ETA ≈17:05）；待完成 verify。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 50 阶段补充（2026-12-20）· 收盘刷新链只读核对（为切换方案定稿）+ 全量构建进度（无代码变更）

- **只读核对 D:\dsh 收盘链（未改任何代码）**：
  - `src/server/close_chain.js` 按 `src/server/chain_steps.js` 的顺序执行（`chain_parallel` 只并发标了同一 `par` 的连续步骤）。`chain_steps.js:47` `bars`：`module:"../fetch/bars_fetch.js"`、`run:(m,dir,o)=>m.refresh(dir,o)`、`products:["daily_bars.js","daily_bars_long.js"]`、`window:"close"`、`retry:true`。
  - `src/fetch/bars_fetch.js:461 refresh(dir,opts)`：收盘后（≥15:05，或 `force`）跑一次；`run()` 同时写短 `daily_bars.js`（61 收盘/21 量）与长 `daily_bars_long.js`（640 + DATES_LONG）；新鲜度守卫 `if (existingFresh(OUT_NAME) && existingFresh(LONG_NAME)) return skipped`（**两个文件都新**才跳过）；`module.exports` 含 `refresh` 等。
  - `chain_steps.js:67` `cyq`（`module:"../fetch/cyq_fetch.js"`、`par:"fetch"`、`products:[…,"cyq_bars_long.js"]`）：`cyq_fetch.js` 的 `loadDailyCalendar()` 用 `FR.freshRequire(daily_bars_long.js)` 读 `DATES_LONG`，`renderLong()` 的 `alignTo(cal, r.fd, r.fw/…)` 把筹码序列按位对齐为 `cyq_bars_long.js`（注释：日期轴与 daily_bars_long 按位对齐，供 picks/backtest 用同一 `dayIdx`）。
  - **切换方案更新（`docs/academic-long-bars-switch-plan.md` §5.2）**：推荐 **(a)** 在 `bars` 之后、`index/cyq` 之前加一个不挂 `par` 的“academic 长历史”步骤（或把 `bars` 的 run 改为先 `bars_fetch.refresh` 再调 academic 构建）：`bars_fetch` 仍写短/长；随后 academic 工具 `--dates-from rows`（当天新日历，与 bars_fetch 同规则）重写 `daily_bars_long.js`；`cyq` 随后 `freshRequire` 读到新 `DATES_LONG` 并按它对齐 → 日历一致由构造保证（仍须实测核对 cyq/picks 面板）。**(b) 不推荐/未核清**：`bars_fetch.run(opts)` 有 `o.skipLong` 分支但 CLI 未暴露 `--skip-long`，且 `refresh` 的“两文件都新才 skip”守卫在 long 不再由它写时会一直判不新鲜 → 反复重抓；需同时改守卫。跨交易日必须 `--dates-from rows`。本轮未改 `chain_steps.js`/`bars_fetch.js`/`close_chain.js`。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`）：15:18:30 本地 `progress got=450/2628 failed=0 wall=1301s`（≈2.89s/只，ETA ≈17:05）；待完成后运行 `dsh-round45-verify-full.cjs`。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 49 阶段补充（2026-12-20）· 生成器增 `--dates-from rows`（跨交易日刷新所需的自推导日历）+ 28 项测试 + 门禁

- **问题**：第 47 轮工具沿用现底座的 `DATES_LONG`（同日候选/对比没问题），但**跨交易日做每日刷新时现底座的日历还是昨天的** → 必须能由本次取到的 rows 自行推导新日历（同 `bars_fetch`：各股日期并集、只保留覆盖 ≥50% 标的的日期、升序截最后 640；不足 640 不写）。
- **D:\dsh 变更（`tools/academic_long_bars_build.js`）**：
  - 新增 `--dates-from base|rows`（默认 `base`，行为同第 47 轮）：`rows` = 由本次 `got` 的 rows 推导 `DATES_LONG`（`cnt[d] >= max(1, floor(got.size*0.5))` → sort → slice(-640)；长度≠640 抛错 `从 rows 推导的交易日历只有 N 天…→ 不写候选`）；非法值报错；`meta` 增 `datesFrom`；`meta.last` 改为各股最晚末根日期（同 bars_fetch 的 lastDate 口径；同日候选时等于 `dates[末]`）；把“有失败且无 --allow-partial → 返回 2”的判断提前到日历推导/打包之前（失败时不因部分数据导致日历不足而抛错）。
  - 头注与 `--help` 同步说明 `--dates-from`。
- **测试**：`test/test_academic_long_bars_build.js` 新增第 5 节 5 项（共 **28 项**，全过）：① 两只中一只缺最后一天（覆盖 1/2 ≥50%）→ 日历仍 640 且与 dates 一致；② `meta.datesFrom="rows"`、`meta.last=dates[639]`；③ 缺一天的那只前向补 1 位 null（c[0]=null、c[639]=7.77），另一只 c[0]=7.77；④ 推导日历不足 640（只有 100 天）→ 报错且不写候选；⑤ 非法 `--dates-from` 值报错。`✓ 全部通过（28 项）` exit 0。
- **门禁（改后再跑）**：lint 通过（6 规则）；acceptance **16/16**；check_requires **620 个 .js / 1164 处**（不变）；pack_deploy --check 通过；ws_size **files=19630 mb=523.87**（mb 由 523.86 微增；D:\dsh AGENTS 记“19630 / 524 MB”仍准确，无需改）。
- **在线冒烟**（缓存 rows）：`--codes "600519,000001" --out %TEMP%\dsh-r49-dates-from-rows\cand.js --rows-dir %TEMP%\dsh-r47-builder-smoke2\rows --dates-from rows --json` → `total=2 ok=2 cached=2 failed=0 wallSec=0 written=true bytes=53273` exit 0；加载候选：`datesFrom=rows datesLen=640 first=2024-05-06 last=2026-12-18 datesEqBase=true meta.last=2026-12-18`。证据 `reports/evidence/dsh-round49-dates-from-rows.txt`。
- **切换方案更新（`docs/academic-long-bars-switch-plan.md`）**：§1 备件表加 `--dates-from`；§5.2 刷新链细化——`bars_fetch.js` 每天同时写 `daily_bars.js`（短 61/21，浏览器用）与 `daily_bars_long.js`（长 640+DATES_LONG，服务端用）；`close_chain.js` 的 `bars` 步骤（`chain_steps.js` 步骤表）调用它；`cyq_fetch`（`cyq_bars_long.js`）随后读 `DATES_LONG`、`picks` 再读。真替换需用户确认的方案：(a) 在 `bars` 之后由 academic 工具 `--dates-from rows` 重写 `daily_bars_long.js`（须与 `cyq_bars_long.js` 日历一致，可能需同步重写 cyq）；(b) 改 `bars_fetch` 不写 long、academic 步骤独占（`run(opts)` 内有 `o.skipLong` 分支但 **CLI 未暴露 `--skip-long`**（KNOWN 仅 `--conc/--days/--limit/--long-c/--long-v/--out/--out-long/--help/-h`），`chain_steps` 的 bars 步骤是否传 skipLong 未核 → 仍需改代码）。跨交易日刷新必须用 `--dates-from rows`。
- **全量后台构建进度**（第 45 轮 job `pwsh-1626b1b48f624704`，原型脚本）：15:15:48 本地 `progress got=400/2628 failed=0 wall=1152s`（≈2.88s/只，ETA ≈17:05）；待完成后 verify。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 48 阶段补充（2026-12-20）· 切换准备与验收方案 + 生成器在线安全/续传复验（无代码变更）

- **新增方案文档 `docs/academic-long-bars-switch-plan.md`（草稿，未执行切换）**：现状（生产文件 48,340,548 bytes / mtime 2026-12-18 17:31:43 / 2628 只 / 640 日期；生成者 `bars_fetch.js` 收盘链 `bars` 步骤会重写；消费者 `picks_load/backtest_load/...`）、已备件（第 43–47 轮）、**验收门 G1–G5**（全量 2628 成功且 codes=2628/lensBad=0/datesEq；verify `identical=2628 diff=0 missing=0 extra=0`；数据时点一致；证据落盘；**用户确认**）、切换步骤（备份→新工具再生成候选→原子替换→即时 require 校验→D:\dsh 门禁→ws_size/AGENTS 同步）、回滚、决策点（是否切换；**收盘刷新链**：`bars_fetch.js` 每日会重写底座 → 真正替换须改刷新链的 long 输出；是否修停牌错位=calendar 需改消费者；688/689 单位是否沿用）、未决/风险。
- **生成器在线复验（D:\dsh\tools\academic_long_bars_build.js，证据 `reports/evidence/dsh-round48-builder-live-checks.txt`）**：
  - `--help` → 打印用法、exit 0；
  - `--codes "600519" --out D:\dsh\data\daily_bars_long.js` → **拒绝**（stderr：`[academic_long_bars_build] 拒绝写入生产底座文件…`）、exit 1；生产文件未变：`Length=48340548 LastWriteTime=2026/12/18 17:31:43`；
  - 续传：`--codes "600519,000001,688981" --out %TEMP%\dsh-r48-builder-resume\daily_bars_long.resume.js --rows-dir %TEMP%\dsh-r47-builder-smoke2\rows --json` → `total=3 ok=3 cached=3 failed=0 bars=3 wallSec=0 written=true bytes=74536`、exit 0（**0 次回源**，全从 rows 缓存读）。
- **全量后台构建进度**：15:11:29 本地 `progress got=300/2628 failed=0 wall=856s`（≈2.85s/只，ETA ≈17:05）；待完成后运行 `dsh-round45-verify-full.cjs`。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（未切换）。

### 第 43 阶段补充（2026-12-20）· kline `count` 上限 320 → 1000（默认仍 5；为 640 根底座替换铺路）+ 8787 重启实测

- **变更（academic-research，向后兼容）**：
  - `src/akshare_provider.js` `_fetchKline`：`clampInt(p.count, 1, 320, 5)` → **`clampInt(p.count, 1, 1000, 5)`**；`src/synthetic_provider.js` kline 同步 `clampInt(p.count, 1, 1000, 30)`；`src/catalog.js` kline description 改为“最多返回 1000 条（count 默认 5；日K可传 640 取更长历史）”；重新生成 `docs/api/openapi.json`、`docs/api/capabilities.md`、`docs/data-dictionary.md/.json`（`npm run api:docs` / `npm run data:docs`）。
  - 默认行为不变：不传 `count` 仍是 5（provider）／30（synthetic clamp，样例行数固定约 5）；`realtime_policy.json` kline 默认 `params.count` 仍 320；只提高可用上限。上游原始可行性（read-only）：`ak.stock_zh_a_hist_tx(symbol="sh600519", start_date="20230501", end_date="20261220", adjust="qfq")` 返回 **882 行**（2023-05-04..2026-12-18），其中自 2024-05-06 起 **640 行**（够 640 根底座窗口）；provider `_history` 回看 `days=count*4` 对 count=640 为 2560 天，足够。
  - 新增 `test/kline_count_cap.test.js`（3 项，注入假 bridge 零网络）：① count=640 透传（action `hist_tx`、`adjust=qfq`、`start_date<2024-06-01`）、返回 640 行（`rows[639].date` 为末行、`rows[0]` 为 700 行中第 61 行起）；② count=5000 被钳到 1000；不传 count 仍 5；③ synthetic 接受 count=640 不报错且仍 `data_status="sample"`。并把新测试加入 `package.json` `scripts.test`。
- **测试**：`npm test` → **360/360 通过**（原 357 + 新增 3）；`npm run api:docs:check` 通过；`npm run data:docs:check` 通过；`node tools/academic_data_ops.js check` exit 0。
- **8787 重启**：停旧 job `pwsh-7a8552778c774039`（上一轮实例）→ 用原命令重启为新 job **`pwsh-0c93b12bc56d4f8f`**：监听 PID **1664** + 4 worker（20948 / 22940 / 5260 / 15400，启动 14:43:54 本地）；`GET /api/v1/health` → 200；8766 PID 468（job `pwsh-f9232e3489d4427a`）未动；8008 无监听。
- **实测（重启后 8787，真实 HTTP + x-api-key；证据 `reports/evidence/dsh-round43-kline-count640-live.txt`、`dsh-round43-kline640-vs-base.txt`）**：
  - `GET /api/v1/realtime/kline?code=sh600519&period=day&count=640` → 200 / **2993ms** / `cache=miss` / **rows=640, data.count=640** / first `2024-05-06/1600.26` / last `2026-12-18/1516.44`（与底座 600519 `c0=1600.26 cLast=1516.44` 一致）；
  - `count=320`（默认）→ 200 / 2229ms / rows=320 / first `2025-08-25/1412.75`（默认口径不变）；
  - `sz000001 count=640` → rows=640，first `2024-05-06/8.72` last `2026-12-18/11.7`；`sh688981 count=640` → rows=640，first `2024-04-23/41.11` last `2026-12-18/120.15`；`bj920906 count=640` → rows=640，first `2024-05-06/12.233` last `2026-12-18/13.63`。
  - **12 只样本股 count=640 与底座逐日对比**（`dsh-round43-kline640-vs-base.txt`；000001/000002/300750/600036/600519/601318/688981/688111/920906/605338/601113/300059；总点 7,674）：**10 只 640/640 完全一致（exact ≤1e-9）**（000001、000002、300750、600036、600519、601318、688111、605338、601113、300059；其中 688111 volume 比 =100、其余 =1）；`688981` exact=309、bad=325、outside=6（firstBad：2024-05-06 academic 42.56 vs base 41.11 —— base 该股 `c[0]=41.11` 等于 academic **2024-04-23** 的收盘，说明底座 688981 相对 `DATES_LONG` 有约 8 个交易日的错位/自身对齐问题）；`920906` exact=133、near(≤1e-4)=360、bad=147（firstBad：2024-05-06 academic 12.233 vs base 12.23 —— 底座为 2 位小数/精度差异）；合计 exact 6842（89.158%）、near 360、bad 472（6.151%）；12 只均返回 rows=640。
  - 结论：**上限放开后 academic 可稳定返回 640 根**；多数样本与底座 640 根逐日完全一致 → 640 根底座由 academic 生成的路径技术上可行；但需处理 ① 个别代码（样本中 688981）底座自身错位（这是底座问题，academic 按日期对齐正确）；② 精度/四舍五入差异（920906 类）；③ 成交量单位（688/689 股、其余手）；④ D:\dsh 侧 `academic_kline.js` 的 `ACADEMIC_KLINE_COUNT` 上限仍 61–320（本轮未改 D:\dsh），以及生成器/切换与多模块重测试。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（本轮未生成/未切换）。

### 第 44 阶段补充（2026-12-20）· 640 根底座候选生成原型（日期对齐）+ 48 只样本验证（无仓库代码变更）

- **原型（放在 `reports/evidence/`，未进 D:\dsh 仓库）**：
  - `dsh-round44-longbars-sampler.cjs`：对样本代码调 8787 `GET /api/v1/realtime/kline?code=<sym>&period=day&count=640`（qfq）→ 按现底座 `DATES_LONG`（640 日，2024-05-06..2026-12-18）**按日期**填 `c/o/h/l`（`r2` 两位小数，同 `bars_fetch.pack`）、`v`（`Math.round`；688/689 按底座习惯 ×100 为“股”、其余为“手”）、`y0`（当年首个交易日 close）、`ld`（末行日期）；缺日 → `c/o/h/l=null, v=0`（前向补齐）；按 `bars_fetch.renderBars` 同结构渲染候选文件（`DATES_LONG`/`BARS_META_LONG`/`DAILY_BARS_LONG` + window/module.exports）；写后 `vm` 重新加载校验 round-trip。输出默认写到 `%TEMP%\dsh-r44-longbars-candidate\daily_bars_long.sample48.js`（**不写** `D:\dsh\data\daily_bars_long.js`）。
  - `dsh-round44-diff-diagnose.cjs`：候选 vs 现底座差异定位（差异位置、null 位置、首个差异、是否与移位吻合）。
- **样本结果（48 只等距抽样，`--conc 4`；`reports/evidence/dsh-round44-longbars-sampler.txt`）**：
  - `got=48 failed=0 wall=137.7s avg/code=2.87s`；48/48 `rows=640`（rowsLt=0 rowsGt=0）；**40/48 与现底座完全一致**（`exactAll=40`：c/v/o/h/l 五数组、ld、y0 全等）；`diffAny=8`（`diffC=diffV=diffO=diffH=diffL=8`，`diffLd=0 diffY0=0`）；`frontNullCodes=0`（无新股前置补空）。
  - 候选文件 896,999 bytes；`roundTrip=true lensOk=true`（每只 c/v/o/h/l 长度均 640、导出三变量、codes=48）；`DATES_LONG first=2024-05-06 last=2026-12-18`。
  - 8 只差异及其性质（`dsh-round44-diff-diagnose.txt`）：`000639`（窗口内停牌 1 天：null@2026-04-29；diffPositions=483，首差 index 0：cand 3.30 vs base 3.25）、`002515`（null 5 天：2025-04-21..25；diff 239）、`300366`（null 2 天；diff 627）、`300663`（1 天；diff 627）、`600323`（2 天；diff 479）、`600446`（5 天；diff 179）、`601519`（10 天；diff 220）、`688588`（10 天；diff 370）。这些股票 academic 的 640 根自 2024-04-17..30 起（早于日历首日，因窗口内有停牌）→ **现底座 `pack()` 是按位截取每只股票自己的 640 根（位置对齐）**，所以其数组相对 `DATES_LONG` 错位；候选按日期对齐：把停牌日在日历位置上置 `null/0`，并丢弃日历外的更早行——差异集中在首个停牌日之前，最后停牌日之后两者又一致（如 000639 最后差异 index 482=2026-04-29，之后 483..639 相同；base/cand 末 3 个 close 均 [1.39,1.33,1.35]）。→ **候选是“日期正确”的版本；现底座对窗口内有停牌的股票（本样本 8/48=16.7%）存在与 `DATES_LONG` 错位**（也解释了第 43 轮 688981 的现象）。
- **影响/注意（切换前必须处理）**：① 候选会在序列中间出现 `null/0`（停牌日）——现底座所有 640 个位置均为数值，`picks`/因子代码是否容忍中间 null 未验证，切换前需核查消费者并做多模块回归；② 候选的 8 只股票历史数值位置变化会改变这些股票的回测/因子结果（属修正）；③ 688/689 的 `v` 是沿用底座“股”的习惯 ×100（并非标准手），如要改正单位需同步消费者；④ 全量 2628 只按本样本均值 2.87s/只（conc=4）约需 **~2.1 小时**，需后台分批跑（每批落盘中间产物）并处理失败重试/合并（本轮未跑全量）。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根（本轮未生成全量/未切换）。

### 第 45 阶段补充（2026-12-20）· 消费者对“中间 null”的容忍度审查 + 位置对齐（positional）模式 48/48 全等 + 全量后台构建启动

- **消费者审查（只读代码审查，D:\dsh）——结论：现消费者不能安全接受“中间 null/0”（日期对齐候选不能直接替换）**：
  - `src/core/picks_load.js:207-224` `ctx.ymdOfCode`：注释写明“日线数组是**前向补齐**的（新股补 null）”并据此算 `first`（跳过前导 null）、`real = b.c.length - first`，再 `k = dayIdx - first; j = end - (real - 1) + k` 映射日期——**假设非 null 行是连续的**；若序列中间有停牌 null，`real` 变小 → 该股 PIT 评级日期错位（`gradeAt` 用 `ymdOfCode`）。
  - `src/core/picks_factors.js:54-79` `charAt()`：窗口 `k=i-w+1..i` 内 `if (!(p0>0) || !(p1>0)) return null; if (!(h>0)||!(l>0)) return null;` → 任何一根停牌 null 落在 20 日（或配置 win）窗口内 → 该股当日特征值直接变 **null（缺失）**，覆盖面下降（不是报错）。
  - `src/core/backtest_core.js:129-160`：基线 `const pxOk = b.c[i] > 0;` 后 `if (pxOk && i <= b.c.length - 1 - h) baseAcc[h].push((b.c[i+h] / b.c[i] - 1) * 100);`，信号分支同判据 —— **只检查当日 `b.c[i]`，不检查前瞻日 `b.c[i+h]`**；若 `b.c[i+h]` 为 null → JS `null / 正数 = 0` → 收益 **−100%** 被计入基线/信号累计（且 `maeOf` 同理）。
  - 有防护的地方（可作为对照）：`picks_load.js:291` `(… && b.c[i] > 0) ? … : null`；`picks_env.js:71` / `picks_stats.js:53` `if (x > 0)`；`picks_panel.js:435` `if (b.c[i] > 0 && b.c[j] > 0)`；`picks_gates.js:74` 检查 `b.c[dayIdx] > 0 && b.o[dayIdx+1] > 0`（未逐一穷举全部消费者）。
  - → 第 44 轮的“日期对齐（calendar）+ 中间 null/0”候选**不能直接切换**；若要修停牌错位，需同步改 `ymdOfCode`（按日期映射而非按连续非空行数）并处理因子/回测的 null（跳过 `i+h` 为 null 的样本）等，属另一个改造项。
- **positional 模式（同 `bars_fetch.pack()`：每只自身最后 640 行按位；前向补 null/0）** —— 给 `dsh-round44-longbars-sampler.cjs` 增 `--mode calendar|positional`（默认 calendar；positional 另写文件）。**48 只同一样本重跑：`exactAll=48 diffAny=0`（c/v/o/h/l/ld/y0 全等），`roundTrip=true lensOk=true`**；候选 `%TEMP%\dsh-r45-longbars-candidate-pos\daily_bars_long.sample48.pos.js`（897,215 bytes，`meta.mode="positional"`）。→ **academic 640 根按位置口径可以逐位复现现底座**（同一样本的 48/48），这是“同口径替换”的可行路径；它保留现底座对停牌股的按位约定（不修正错位）。
  - 注：该次 `wall=0.2s` 是因为 8787 的 kline 缓存刚被上一轮同 48 只请求暖过（TTL 60s + SWR），不是冷取速度；冷取速度以第 44 轮 `avg 2.87s/code (conc=4)` 为准。
- **全量后台构建已启动**（本轮末）：`node dsh-round44-longbars-sampler.cjs --mode positional --sample 2628 --conc 4 --out %TEMP%\dsh-r45-longbars-candidate-full\daily_bars_long.full.pos.js`，后台 job **`pwsh-1626b1b48f624704`**；日志 `reports/evidence/dsh-round45-longbars-full-positional-build.txt`（每 50 只一行 progress）；预计 ~2 小时（按 2.87s/只）。验证脚本 `dsh-round45-verify-full.cjs [candidateFile]`（对比全量候选与现底座：identical/diff 字段、missing/extra、datesEq、lensBad）已备好，待构建完成后运行；**产物在 %TEMP%，不写 D:\dsh\data、不切换**。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座仍 640 根。

### 第 41 阶段补充（2026-12-20）· 实时网关 SWR 扩到 `kline` / `fundFlow`（目标②）+ 8787 重启与实测

- **变更（academic-research）**：
  - `config/realtime_policy.json`：给 `kline`（ttl 60s / stale 600s）与 `fundFlow`（ttl 30s / stale 600s）加 `"stale_while_revalidate": true`（`aShareSpot` 原有）。策略的 SWR 机制本身（`RealtimeGateway._staleEntry` / `_startBackgroundRefresh`，见第 2.3/2.4 节与 `test/realtime_swr.test.js`）未改，仅开启范围扩大——只给“日级/历史型”实时能力开启；盘中/短时效能力（`quote`、`minute`、`sector`、`hot`、`limitUp` 等 15 个）保持默认关闭（TTL 过期后仍阻塞等新快照）。
  - 新增 `test/realtime_policy_swr_config.test.js`（3 项）：锁定 `kline/fundFlow/aShareSpot` 开启 SWR 且 TTL/stale 窗口保持原值（60s/600s、30s/600s）；15 个盘中能力保持关闭；开启集合恰为 `["aShareSpot","fundFlow","kline"]`。并把新测试加入 `package.json` 的 `scripts.test` 显式文件列表。
- **测试（academic-research）**：`npm test` → **357/357 通过**（原 354 + 新增 3；加入 `scripts.test` 后实际运行到新文件，354→357）；`npm run api:docs:check` 通过、`npm run data:docs:check` 通过、`node tools/academic_data_ops.js check` exit 0（上一轮 116 文件 / 9827 条不变）。
- **8787 重启（使新策略生效）**：停掉旧 job `pwsh-3c3958fabd9042b9`（旧 master PID 3932；确认 8787 端口已释放、仅剩 8766 的 PID 468），用同一命令 `node api/server.js --host 127.0.0.1 --port 8787 --workers 4` 重启为新 job **`pwsh-7a8552778c774039`**；新监听 PID **1232** + 4 个 worker 进程（9180/10132/21848/22896，同一启动时刻 14:29:18）；`GET /api/v1/health` → 200；8766 PID 468（job `pwsh-f9232e3489d4427a`）未动。旧进程的进程内缓存已丢弃（`.cache/realtime` 共享磁盘缓存仍在）。
- **实测（重启后的 8787，真实 HTTP + x-api-key，4 worker）**：
  - `GET /api/v1/realtime/kline?code=sh600519&period=day&count=320`（证据 `reports/evidence/dsh-round41-realtime-kline-swr-live.txt`）：
    - T0 冷启动：200 / **2340ms** / `cache=miss` / 44710 bytes / rows=320 / last `2026-12-18` close 1516.44 / source=akshare；
    - T1 立即再请求：200 / **2ms** / `cache=hit`；
    - 等 62s（TTL 60s 过期）后 T2：200 / **4ms** / **`cache=stale, stale=true, stale_while_revalidate=true, refreshing=true`** / rows=320 —— 立即返回旧快照并后台刷新；
    - 再等 6s 后 T3：200 / 3ms / **`cache=hit`**（后台刷新已完成写入新快照；last 仍为 2026-12-18/1516.44，因日K当日不变）；T4：2ms / hit。
  - `GET /api/v1/realtime/fundFlow?code=sh600519&limit=30`（证据 `dsh-round41-realtime-fundflow-swr-live.txt`）：冷启动即 **502 `REALTIME_UPSTREAM_FAILED`**，上游 `akshare:AKSHARE_RATE_LIMITED`（AKShare eastmoney 处于限流冷却期，约剩 250 秒，原因 Push2RateLimitError；efinance/adata 未启用）；无旧快照 → 不触发 SWR stale 路径。**结论：`fundFlow` 的 SWR 仅由策略测试覆盖（开启与 TTL 锁定），本轮未能在线实测其 stale→refresh 路径（受上游限流冷却阻塞，待冷却恢复后可复验）**。
- **口径/限制**：SWR 开启后，TTL 过期但仍在 `stale_ms` 窗口内的快照会被立即返回并在 `meta` 中显式标注 `cache="stale", stale=true, stale_while_revalidate=true, refreshing=true, age_ms`（与第 2.2 节一致；不会把旧数据当新数据：仍带 `fetched_at/stored_at/expires_at`）；后台刷新由网关 singleflight + 跨 worker 共享目录锁保证只一个 leader 回源；`fundFlow` 上游（东财 push2）当前有冷却限流风险。D:\dsh 侧的本轮 SWR（第 40 阶段，`ACADEMIC_KLINE_SWR`，默认关）未改，也未在 8008 启用。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座（仍 640 根日线）。

### 第 40 阶段补充（2026-12-20）· 历史日K本地缓存 stale-while-revalidate（`ACADEMIC_KLINE_SWR=1`，opt-in）+ 基准

- **动机（第 39 轮实测发现）**：默认 TTL 6h 过期后，`getRows` 会先阻塞回源（8787 realtime kline → AKShare，真实约 2s/只），失败才回退旧数据；上游慢/挂起时 `/api/kline` 批量请求延迟被上游拖住（第 39 轮 PASS4：注入立即失败时 263 请求仍要 1487ms、p99 218ms；若上游挂起则每个代码要等到超时 30s）。
- **代码变更（D:\dsh\src\server\academic_kline.js）**：新增 opt-in SWR（默认关，行为与之前完全一致）：
  - 新环境变量：`ACADEMIC_KLINE_SWR=1` 启用；`ACADEMIC_KLINE_SWR_RETRY_MS`（后台刷新失败后的冷却，默认 60000ms，范围 0–24h）。
  - `getRows`：memory(TTL 内) → disk(TTL 内) → **SWR 分支**（仅当 `!force && swrOf(env) && 磁盘有过期旧数据`）：`_stat.staleHits += 1`，调用 `startBackgroundRefresh(...)` 后**立即返回** `{rows: 旧 rows, cached: true, stale: true, from: "disk-swr"}`（不等待上游）。
  - `startBackgroundRefresh(code6, mk, o)`：若 `_inflight` 或 `_bg` 已有同 key 在途则跳过（单飞）；若该 key 处于失败冷却期（`_bgFail` 距上次失败 `< swrRetryOf(env)`）则跳过；否则异步 `fetchKline` → 成功才 `writeDisk`（原子替换）+ `_mem.set(now)`；失败/异常只记录 `_bgFail`，**不覆盖旧缓存**、不抛出；`finally` 清理 `_bg`。后台刷新失败不产生未处理 Promise 拒绝。
  - 模块状态：新增 `_bg`（mk→Promise）与 `_bgFail`（mk→失败时间）两个 Map，`resetMemory()` 一并清空；导出新增 `swrOf`、`swrRetryOf`。
  - `force: true` 仍走阻塞回源（跳过 SWR 短路）；冷缓存（无磁盘数据）仍阻塞取数；`syncCodes` 预下载逻辑未改（它直接回源并写盘，与 SWR 无关）。
- **测试（`node test/test_academic_kline.js`，D:\dsh）**：**41/41 通过**（原 35 + 新增 6 项 SWR 检查；全部离线、注入假 http、临时目录）：
  1. SWR 默认关（`swrOf({})=false`、仅 `=1` 启用；`swrRetryOf({})=60000`）。
  2. TTL 过期 + SWR：两个并发 `getRows` 立即返回旧数据（`cached/stale/from=disk-swr`，旧 close=1069），elapsed **1ms**，不等待挂起的后台刷新。
  3. 后台同 key 单飞：两次读取只触发 **1** 次上游（`bgCalls=1, fetches=1, staleHits=2`），刷新在途期间不写盘（文件仍为旧快照）。
  4. 刷新成功 → 原子写盘为新快照（旧 close 1069→新 close 2069，`fetchedAt` 更新）并更新内存；TTL 内再读命中内存新数据（`from=memory`，不再取数）。
  5. 后台刷新失败（注入 ECONNREFUSED）：仍返回旧数据（`disk-swr`, close=2069）不抛错；冷却期内（默认 60s）第二次读取不再回源（`failCalls=1, fetchFail=1`）。
  6. `force:true` 仍走阻塞回源（`from=upstream`）。
- **SWR 基准（`reports/evidence/dsh-round40-swr-bench.cjs` → `.txt`）**：默认 TTL 6h（不覆写）+ `ACADEMIC_KLINE_SWR=1` + **上游挂起**（注入 `http.get` 从不回调，模拟上游慢/无响应；不触真实网络）；全池 2628 只 / 263 请求×10 只 / 并发 16：
  - `ok=263/263, fail=0, items=2628, badShape=0`；wall **897ms** ≈ **293 rps / 2930 codes/s**；延迟 p50 **53ms** / p95 62ms / p99 **65ms** / max 73ms；
  - `stat: fetches=2223, hungUpstreamCalls=2223, diskHits=405（TTL 内）, staleHits=2223, memHits=0, fetchOk=0, fetchFail=0` —— 2223 只过期缓存全部立即返回旧数据并在后台各发起 1 次刷新（挂起未完成，不计成功/失败）。
  - 对照：第 39 轮 PASS4（无 SWR、上游“立即失败”）263 请求 wall 1487ms / p99 218ms；若上游“挂起”，非 SWR 路径会阻塞到超时（默认 30s/只）——SWR 把读延迟与上游彻底解耦（本地盘读速度）。
- **D:\dsh 门禁（改代码后全跑）**：`test_academic_kline` **41/41**；其余 academic 主源测试：quote **21/21**、px **21/21**、flow **24/24**、minute **18/18**（均 exit 0）；`lint` 通过；`acceptance` 16/16；`check_requires` 618 个 .js / **1163 处**（无新增 require）；`pack_deploy --check` 通过；`test_dashboard` 通过 604 / 失败 6（既有数据覆盖告警）；`ws_size` files=19628, mb=**523.84**（`AGENTS.md` 19628/524 仍在容差内）。
- **启用方式与注意**：在 D:\dsh（8008）进程环境设置 `ACADEMIC_KLINE_SWR=1` 即启用（本轮未修改任何服务进程的环境/启动方式，默认仍为关；8787/8766 服务未重启）。启用后 TTL 过期时 `/api/kline` 返回的是最近一次成功落盘的旧 rows（`getRows` 层带 `stale:true/from:"disk-swr"`；`serve` 输出的 `{code,firstClose,closes,close60,src}` 形状不变、不含 stale 标记——与此前“回源失败回退旧数据（disk-stale）”的对外形态一致）；后台刷新每个 key 至多一个在途、失败冷却 60s，仍受 8787 实时网关自身的上游并发上限（4）/排队（64）约束。
- **仍未替换/待做**（不变）：分钟级资金流 `klt=1`、`/api/fx`、`/api/futures`、`/api/uskline`、板块/龙虎榜/公告/新闻、主表 `f62`；`daily_bars_long.js` 底座（仍 640 根日线）。


### 第 12 阶段补充（2026-12-24）· 实时内存缓存字节预算 + 导出流式化 + ETag + 聚合后自动重建读模型 + metrics 多 worker 聚合视图

- **实时内存缓存字节预算**（`src/realtime_gateway.js`、`config/realtime_policy.json`）：
  - `cache.max_bytes` 默认 128 MiB（`134217728`；`0` = 关闭字节限制，仅 `max_entries` LRU）；`normalizePolicy` 透传；`_putCache` 按条目序列化响应大小计量，`cacheBytes` 超预算或条数超上限时从最旧条目开始淘汰（单条超过预算则不保留该条，仍正常返回本次响应）；`statsSnapshot()` 增加 `cache_bytes/max_cache_bytes/cache_evictions`，`cache` 子对象含 `max_bytes`。
  - 测试：`test/realtime_cache_bytes.test.js` 3 项（策略默认值 + 字节上限淘汰最旧且新条目命中/旧条目回源、单条超预算不保留、`max_entries` 独立生效与 `max_bytes=0`）。
- **导出流式化**（`src/data_access.js` 的 `createExportStream` + `api/server.js` 的 `beginStream`）：
  - 先取第一页确定 total/count/truncated 与响应头（`X-Export-Rows` = `min(total,maxRows)`、`X-Export-Truncated` = `total>maxRows`），随后按 500 条一页由 async generator 生成文本块，经 `beginStream` 写出（chunked，**无 Content-Length**；`write` 在缓冲满时等待 `drain` 背压；客户端 `Accept-Encoding: gzip` 时经 `zlib.createGzip` 流式压缩并带 `Vary: Accept-Encoding`）。JSONL 每块为完整行、CSV 含表头块；空结果 JSONL 为空体、CSV 仅表头。中途出错销毁连接（不输出半条 JSON 行）。`exportArchive` / `exportArchiveAsync` 保留给后台/单元测试直接调用；HTTP 导出改用流式。
  - 测试：`test/export_stream.test.js` 2 项（1,200 行多页：流式输出与非流式 `exportArchive` 逐字节一致、JSONL/CSV、`maxRows` 截断、空结果；HTTP：无 `Content-Length`、`Transfer-Encoding: chunked`、`X-Export-*`、`Cache-Control: no-store`、gzip 解压后与 identity 一致）。
- **ETag / 304**（`api/server.js`）：
  - `GET /api/v1/archive` 与 `/api/v1/archive/{capability}` 生成弱 ETag `W/"<24hex>"`（`manifest.json` 的 `mtimeNs:size:ino` + 路径 + 排序后的查询参数），响应头 `ETag` + `Cache-Control: no-cache`（替代原默认 `no-store`，允许客户端条件缓存）；`If-None-Match` 匹配（支持列表、`*`、弱比较）返回 304 空体（`ETag`、`Cache-Control: no-cache`、`Vary: Accept-Encoding`）；归档 manifest 指纹变化（追加聚合）后旧 ETag 失效；gzip 与 identity 共用同一弱校验器。
  - 测试：`test/etag.test.js`（200 ETag/304/列表与弱比较/gzip 下 304 与 200 同 ETag/不同查询与能力不同 ETag/追加后旧 ETag 失效返回新 ETag）。
- **聚合后自动重建读模型**（`src/read_model.js` 的 `autoRebuildReadModel` + `tools/academic_data_ops.js` + `admin/server.js`）：
  - `runAggregate`（含 failover 路径）与后台 `aggregateInto`（all-sources 路径；failover 由 `runFailoverAggregate` 内部处理）在确有成功写入后调用 `autoRebuildReadModel(dataDir, {modelDir})`：默认对项目 `data/` 生效；非默认 `dataDir` 仅在显式 `modelDir` / `ACADEMIC_READ_MODEL_DIR` 时才重建（避免测试/试验目录生成派生文件）；`ACADEMIC_READMODEL=off` 或 `--no-readmodel-rebuild` / `readModel:false` 跳过。fail-soft：重建失败只出现在结果 `read_model={ok:false,error}`，不影响归档写入；模型过期时查询仍自动回退 JSONL。聚合结果新增 `read_model` 字段（成功时含 `file/rows/fingerprint/reused/...`）。
  - 测试：`test/read_model_auto.test.js`（非默认目录跳过、首次/再次聚合自动重建且 `queryArchiveAsync` 命中 duckdb、`readModel:false` 后模型 stale 并回退、显式重建恢复、`ACADEMIC_READMODEL=off` 跳过）。
- **metrics 多 worker 聚合视图**（`src/metrics_aggregate.js` + `api/server.js`）：
  - `GET /api/v1/metrics?aggregate=1` 返回多 worker 聚合；cluster CLI 且 `workers>1` 时默认聚合；`?local=1` 只返回本 worker。聚合通过 primary IPC 协调：worker 向 primary 发送 `metrics:aggregate:request`，primary 向其它 worker 广播 `metrics:snapshot:request` 并收集 `server.metricsSnapshot()`（`metricsPayload()`）回传；最多等待约 1.5 s，无响应 worker 不阻塞。非 cluster 单进程带 `?aggregate=1` 时聚合仅含本 worker。
  - 聚合内容：计数类指标跨 worker 求和（HTTP 请求/状态码/429 限额与限流拒绝/限流器放行与拒绝/实时网关 requests·hits·misses·coalesced·stale·swr·上游成败·rejected_busy·shared_*/gc_*/cache_evictions/归档视图与查询缓存/读模型 hits·stale·errors/进程 RSS·heap 总量）；`cache.realtime/provider` 是同一共享目录扫描 → 取各 worker 最大值（不重复求和）；`realtime.cache_entries_sum/cache_bytes_sum` 为各 worker 进程内缓存之和；派生 `hit_rates`（实时缓存命中率、上游成功率、归档查询缓存命中率、读模型命中率）；`workers` 摘要数组（pid/worker_id/rss/heap/HTTP 与 429·502·503/限流拒绝/实时 requests·hits·misses·coalesced/缓存条数与字节/队列/归档缓存/读模型/共享目录扫描）；`collection:{expected_workers,collected_workers,complete}`。
  - 附带修复：**多 worker 下 `--rate-limit-per-minute 0`（关闭限流）此前被 `Math.max(1, floor(0/workers))` 变成每 worker 1 次/分钟**；现为 `configuredRateLimit<=0 ? 0 : …`，并加回归测试。
  - 测试：`test/metrics_aggregate.test.js` 2 项（纯聚合：求和/共享目录取最大/内存缓存求和/命中率；HTTP `?aggregate=1` 汇总本地+注入远端 worker，`?local=1` 仅本地，无标志本地）；`test/http_gzip_metrics.test.js` 增 1 项（workerCount=4 且限流 0 仍放行且 effective_per_minute=0）。
  - 实测（临时 2-worker cluster CLI，`--no-require-key --rate-limit-per-minute 0 --no-call-log`、离线、临时模型/额度目录）：8 次归档请求后 `GET /api/v1/metrics` 默认聚合 → `aggregate.workers=2`、`workers.length=2`、`worker_ids=[2,1]`、`collection.complete=true`、`aggregate.http.requests_total=10`、`aggregate.archive.query_cache_hits=7/misses=1`、`archive_query_cache_hit_rate=0.875`；`?local=1` 返回单 worker（无 `aggregate`）。证据：`reports/evidence/metrics-cluster-20261224.json`。
- **验证**：`npm test` 512/512 通过（原 502 + 新增 10 项：realtime_cache_bytes 3、export_stream 2、etag 1、read_model_auto 1、metrics_aggregate 2；另 http_gzip_metrics 增 1 项）；`npm run api:docs` 重新生成（metrics 聚合参数、archive 200 ETag 头与 304、导出流式说明）；`api:docs:check`、`data:docs:check` exit 0。
- **限制/后续**：导出 `X-Export-Rows` 为导出开始时的快照计数（导出中归档追加可能使实际行数略有差异）；流式导出不设 `Content-Length`，需要客户端/代理支持 chunked；ETag 为弱校验器且只在归档 JSON 查询端点启用（导出仍 `no-store`）；读模型自动重建为同步等待（约 1–2 s，取决于归档规模），失败不影响归档，查询自动回退 JSONL；metrics 聚合依赖 IPC（最多等待约 1.5 s），worker 无响应时以 `collection.complete=false` 明示。
