# A 股 / 美股多年日线历史回填计划（2026-12-26 目标轮 3）

## 目标

在第二轮已回填 8 个指数 + 10 个 ETF 的基础上，继续使用已启用的 open-licensed
AKShare provider（新浪/腾讯历史行情，非东财）补足 A 股与美股日线多年历史：

- A 股 `kline`：10 只跨行业大市值代表，`count=1000`（provider 上限），预期每只约 4 年日线。
- 美股 `usKline`：8 只大市值代表 + 4 个美股指数（.DJI/.INX/.IXIC/.NDX），
  `count=9999`，取得可得全历史。
- 只通过 `tools/academic_data_ops.js aggregate ... --no-readmodel-rebuild` 写入 DuckDB；
  逐项文件记录；遇首个失败立即停止，不重试绕过。

## 非目标

- 不抓取全市场 5,000+ 股票，不新增数据源，不改限流阈值，不绕验证或登录。
- 不发布生产、不 `git push`、不覆盖/删除既有记录。
- 不修改 `etfNavHistory`（本地无 Egress 凭据，避免东财直连风险）。

## 改动

- `data/archive.duckdb`：经受控 `aggregate` 追加 20 只个股 + 4 个指数日线（append-only）。
- `reports/evidence/history-backfill-*.json`：逐项记录请求、行数与错误。
- 文档：本计划、`docs/duckdb-storage.md`、必要时 `AGENTS.md` 基线。

## 验收判据

- 每项返回 `ok=true`、`authorization=open-licensed` 且有 `licenses/akshare/LICENSE.md`。
- `kline` 10 只至少 900 行/只、`usKline` 每只/指数尽量覆盖多年（以源返回为准并如实记录）。
- 回填后 `key` 全规范（0 个 JSON-like key），无错误；`check` 通过。
- `read_model.js verify` 通过；只读 API 显示 `direct-sql`。
- 全量测试与 docs 门禁通过。

## 验证命令

```powershell
node tools/academic_data_ops.js check --json
node tools/read_model.js verify --data-dir data --json
npm test
npm run api:docs:check; npm run data:docs:check
npm run docs:coverage:check; npm run docs:candidates:check
```

## 回滚

回填前备份到 `.cache/archive-backup-<ts>-before-kline-backfill.duckdb` 并记录 sha256。
归档为 append-only，本轮不删记录；如需回退，须用户确认范围后以备份恢复。

## 验收结果（2026-12-26）

- 22 个回填项全部 `ok=true`（10 只 A 股 + 8 只美股 + 4 个美股指数）；逐项写入成功，
  **新增 83,115 条**，归档 **97,702 → 180,817 条**。备份
  `.cache/archive-backup-20261226-201303-before-kline-backfill.duckdb`
  sha256 `172fddb85c036e09914361ebaac477362005800bbad6fddcdbb639b5a41c1f20`。
- A 股 `kline`：10 只、每只 1,000 条（`sh600519` 此前已有 akshare 5 条，最新视角 1,005）；
  日期范围约 **2022-11-04 至 2026-12-25**（`sh688981` 起始较早，其余起始 2022-11-14）。
- 美股 `usKline`：8 只股票 + 4 个指数，源返回最早 **1985-02-04**（JPM）至 2026-12-24；
  META 源仅返回自 2022-06-09、TSLA 自 2011-01-26、GOOGL 自 2007-03-19（按源实际范围记录，
  不宣称其更早历史存在）；usKline 总数 73,240（源 akshare 73,240，含此前 125 条快照）。
- `node tools/academic_data_ops.js check` → exit 0：`errors=0`、**180,817 条 / 123 能力 /
  1 文件**；重复快照 WARN 3,274（append-only）。`key` 全规范：JSON-like key **0**。
- 回填后 `node tools/duckdb_query_benchmark.js ...`：全库 latest 冷 **425.5 ms**、热 p50
  **0.09 ms**（`latest` 后 176,882 行），数据量较 round 1 末约 5.5 倍时仍稳定。
- `node tools/read_model.js verify` 在 180,817 条下仍 **380/380 direct-sql、0 失败、0 回退**；
  本地 HTTP API 返回 `meta.read_model.query_mode=direct-sql`：`usKline q=AAPL` total=9,999 /
  total_all=73,240，`kline source=akshare q=sh600519` total=1,000 / total_all=10,230。
- 证据：`reports/evidence/history-backfill-summary-round3-20261226.json`、
  `reports/evidence/history-backfill-{kline,usKline}-*-20261226.json`（22 份）、
  `reports/evidence/duckdb-query-after-kline-backfill-20261226.json`、
  `reports/evidence/readmodel-primary-verify-after-round3-20261226.json`、
  `reports/evidence/round3-http-smoke-20261226.json`。
