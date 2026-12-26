# DuckDB-only 归档的发布工具链收尾（2026-12-26 后续）

## 背景与已知缺口（生产实证）

2026-12-26 生产发布 `4a6c4fe` 后，DuckDB-only 归档（184,378 条）已上线，但发现发布工具对
单文件 DuckDB 的几处假设仍停留在 JSONL 时代：

1. **deploy 默认保留逻辑失效**：远端判断只检查 `data/manifest.json`；生产 DuckDB-only
   没有 manifest，`node tools/release.js deploy` 不带 `--sync-data` 也会用 bundle 数据覆盖
   生产 archive，可能丢失发布后追加的 logs。缺少显式数据同步时不应覆盖。
2. **sync-data 不支持 DuckDB**：脚本固定读取 `$TMP/manifest.json` 与远端 manifest 做子集
   守卫，DuckDB-only 下会在 `STAGED_SHA` 处失败。需要单文件 `archive.duckdb` 分支，
   做 records 能力计数守卫、备份、覆盖后从旧 archive 合并 logs。
3. **verify-data 误报**：DuckDB 的 logs 表在 archive 文件内，`prod_admin_smoke` 登录后
   追加 2 条 admin_audit 改变文件 sha256，`verify-data` 报 `content_mismatch`。应按
   records（不含 logs）计算逻辑摘要对比，而不是把日志追加当数据不一致。

## 目标

- `deploy --sync-data` 加 DuckDB 分支自动从发布前备份合并 logs；`deploy` 无
  `--sync-data` 时识别远端 `data/archive.duckdb` 并保留 data/logs。
- `sync-data` DuckDB-only 分支：staged archive sha 校验、远端/本地 records 能力计数守卫、
  备份 data、停止 API/admin、原子替换、合并旧 logs、check、verify、重启、双 smoke。
- `verify-data` 在 raw sha 不等时用 records 逻辑摘要（不含 logs）判定 ok，并输出
  `raw_sha_match` 与 `logical_records` 证据。

## 改动

1. 新增 `tools/duckdb_archive_digest.js`：对 records（不含 logs）按 id 排序计算
   sha256 摘要、记录数、能力计数；`--counts-only` 供 sync guard。
2. `tools/release.js`：修 deploy 保留条件、自动 logs 合并；新增 DuckDB sync-data 分支；
   verify-data 支持逻辑 records 校验。
3. 测试：新增 `test/archive_digest.test.js`（摘要稳定/追加改变/仅追加 log 不改变）；
   本机 `npm test` 与现有 release 行为不回归。
4. 文档：本计划、`docs/aliyun-production-release.md`（若可正常读取）或
   `docs/duckdb-storage.md`、`AGENTS.md` 操作说明。

## 验收

- `node tools/release.js deploy`（不带 `--sync-data`）后，生产 records 仍 184,378、
  旧 logs 不减少；服务与 smoke 正常。
- `node tools/release.js verify-data --json` → **ok=true**（raw sha 可因 smoke logs 不同，
  但 logical_records.ok=true、records 对账 0 差异）。
- `node tools/release.js sync-data` → exit 0、`ACADEMIC_DATASYNC_OK`；日志保留、records
  仍 184,378。
- 全量测试与 docs 门禁通过；所有证据写入 `reports/evidence/`。

## 回滚

只改发布工具代码，不改 records。生产每次发布会先完整备份 `/opt/academic-research-backup-<ts>`；
若 deploy/sync 异常可 `release.js rollback --backup <dir>`。本机不执行 `git push`。

## 验收结果（2026-12-26 22:05 +08:00）

- **测试**：新增 `test/archive_digest.test.js`；`npm test` **604 pass / 0 fail**，四个 docs
  check exit 0；本地 `check` 继续 `184,378 条 / 123 能力 / errors 0`。
- **代码部署验证（不带 `--sync-data`）**：`node tools/release.js deploy` exit 0，commit
  `42473b3`，bundle sha256 `5a8737e5f3181d8328fd518b0e6767ffc9e93842564e4d35b7552513a74408eb`，
  备份 `/opt/academic-research-backup-20261226-215908`。日志显示
  **`preserved remote data/ and logs/`**；部署后生产 records **184,378**、logs 从 **455 → 457**
  （仅 smoke 新增 2 条 admin_audit，旧日志无减少），380 查询 verify、三项 smoke、4 worker 全通过。
- **verify-data 新逻辑**：`node tools/release.js verify-data --json` **exit 0, ok=true**；
  `raw_sha_match=false`（生产 smoke 追加 logs 的预期结果），但 `logical_records.ok=true`：
  本地/生产 records 均 184,378，digest 均
  `ce89715e7851252f86bd7bcf921b2d1703517d5dfc629474ff20a1f2062b8c08`；`content_mismatch`
  仅 `archive.duckdb`，missing/extra 均为 0。
- **sync-data DuckDB 分支**：`node tools/release.js sync-data --json` **exit 0, ok=true,
  mode=duckdb**；bundle `data-sync-duckdb-20261226-220357.tar.gz`，sha256
  `5d8ae896750a9aa915819971043830699e9e0f1c28a13e5889c7be2c0b4d1351`；数据备份
  `/opt/academic-research-data-backup-20261226-220357`；guard
  `remote=184378/local=184378, caps=123/123, issues=[]`；日志合并
  `logs_inserted=4, logs_total=457`（随后 smoke 追加 2 → 459），records 仍 184,378；
  远端 check / verify 380 / API+admin smoke 全通过；`ACADEMIC_DATASYNC_OK`。随后再跑
  `verify-data` 仍 `ok=true`（digest 相同）。
- 证据：`prod-deploy-tooling-only-20261226.json` / `-tail.txt`、
  `prod-checks-after-tooling-deploy-20261226.txt`、
  `prod-verify-data-logical-20261226.json`、`prod-sync-data-duckdb-20261226.json` / `-tail.txt`、
  `prod-verify-data-after-syncdata-20261226.json`、`prod-checks-after-syncdata-20261226.txt`。
