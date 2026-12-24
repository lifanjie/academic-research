# 历史数据本地镜像（先下载保存，再本地高并发读）

`tools/history_mirror.js` 把数据 API 的归档导出（`GET /api/v1/archive/export?format=jsonl`）下载到本地目录，生成带校验的 `mirror_manifest.json`，之后用 `src/history_mirror.js` 的 `createMirrorReader()` 在**进程内内存**做同步查询——零网络、零上游请求，适合下游（如 `D:\dsh` 8008 看板）对历史数据的高并发读取。

## 用法

```powershell
# 需要：ACADEMIC_API_KEY（或 --api-key-file 指向仅含 key 的文件）；key 不会打印/落盘
# 1) 下载全部"有归档记录"的能力（默认 latest=true：每个 source+key 只保留最新快照）
node tools/history_mirror.js pull --out .cache\history-mirror --all
# 或只拉指定能力 / 保留全部快照（latest=false）
node tools/history_mirror.js pull --out .cache\history-mirror --capabilities quote,kline,finance --latest false
# 定时同步时只重新下载归档指纹发生变化的能力
node tools/history_mirror.js pull --out .cache\history-mirror --all --incremental

# 2) 校验镜像（manifest 中每个文件存在、bytes/sha256/行数/JSON 合法性一致）
node tools/history_mirror.js verify --dir .cache\history-mirror

# 3) 本地查询（同步、内存）
node tools/history_mirror.js query --dir .cache\history-mirror --capability quote --q 600519 --limit 5

# 4) 本地读取吞吐自测
node tools/history_mirror.js bench --dir .cache\history-mirror --rounds 5000
```

选项：`--base`（默认 `http://127.0.0.1:8787` 或 `ACADEMIC_API_BASE`）、`--all`、`--capabilities a,b,c`、`--latest true|false`、`--incremental`、`--timeout <ms>`、`--json`。

`--incremental` 会读取现有 `mirror_manifest.json`，先查询 API 目录中的每个能力的 `total_records` 和 `last_archived_at`。指纹未变化且本地文件通过 bytes/行数/SHA-256 校验时直接复用，不发起该能力的导出请求。指纹变化、文件缺失或文件损坏时只重新下载对应能力。首次 pull、`base` 或 `latest` 变化时会完整下载选定能力。

## 镜像目录

- `<capability>.jsonl`：该能力的归档导出（NDJSON；每行一条归档记录，字段与 `/api/v1/archive` 返回项一致：`schema_version/capability/key/source/authorization/authorization_ref/data_status/archived_at/batch_id/params/value/...`）。
- `mirror_manifest.json`：

```json
{
  "version": 1,
  "generated_at": "2026-12-19T16:54:58.403Z",
  "base": "http://127.0.0.1:8787",
  "latest": true,
  "incremental": true,
  "source_fingerprints": { "quote": { "total_records": 114, "last_archived_at": "2026-12-17T18:05:59.633Z" } },
  "capabilities": ["quote", "kline", "..."],
  "files": [{ "capability": "quote", "file": "quote.jsonl", "rows": 23, "bytes": 13416, "sha256": "…", "latest": true }],
  "total_rows": 6848,
  "total_bytes": 3983602
}
```

- 镜像**不含 API Key**；数据来自本地归档（开放许可来源，见各记录 authorization_ref）。`.cache/` 已在 `.gitignore`。

## 语义与 fail-closed

- `latest=true`（默认）沿用服务端 `queryArchive` 语义：同一 `source+key` 只导出最新快照；`latest=false` 导出全部快照（append-only 历史）。
- 任一能力导出失败、`X-Export-Truncated=true`（超过服务端导出上限 200000 行）、`X-Export-Rows` 与实际行数不一致、JSONL 非法 → 抛错，**不写 manifest、不留下半成品文件**（先全部取回并校验，再统一落盘）。
- `verifyMirror()` 检测文件缺失、字节数/sha256/行数不一致、非法 JSON（被篡改或损坏的镜像 fail-closed 返回 `ok:false`）。
- `pullMirror()` 只写调用方指定的镜像目录，不写 `data/` 归档。

## 实测（2026-12-20，运行中的 8787，4 worker）

- `pull --all`：**90 个能力 / 6848 行 / 3,983,602 bytes**，exit 0；`verify` → 90 个文件 / 6848 行，通过。
  - 说明：归档 manifest 共 9827 条（含历史快照）；`latest=true` 导出去重后为 6848 行。
  - 最大文件：`macro.jsonl` 980,260 bytes、`indexMembership.jsonl` 345,274、`indexConstituent.jsonl` 326,249、`lhb.jsonl` 186,524、`finance.jsonl` 91,462 bytes。
- `bench --rounds 5000`（全部 90 个能力载入内存，6848 行）：5000 次查询 / 1.39ms → **约 3597 qps**，返回 177,946 条，`upstream_requests=0`（本机内存读取；仅作本地读吞吐量级参考，不代表跨进程/网络吞吐）。

## 测试

`test/history_mirror.test.js`（已加入 `npm test`）：本地假服务（校验 `x-api-key`）验证 `pull → manifest(rows/bytes/sha256) → verify → 篡改检测`、`createMirrorReader` 过滤/分页、CLI `verify/query/bench`；以及 `all` 只选有记录能力、HTTP 500/截断/401 全部 fail-closed（不写 manifest/半成品）。

## 限制与下一步

- 镜像为**下载时点**的归档快照；后续聚合追加的数据需要重新 `pull`。
- 尚未把 `D:\dsh` 的历史读者（如 `data/daily_bars_long.js` / `/api/kline` / `/api/px`）映射到该镜像；本轮先把"下载→校验→本地高并发读"的通用设施与实测做出来，下一步按 D:\dsh 具体历史格式（日线 OHLCV 640 根、交易日历等）做适配。
- 仅为学术研究数据整理，不构成投资建议。
