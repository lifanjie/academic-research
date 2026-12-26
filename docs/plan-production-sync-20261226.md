# 生产发布与生产归档同步计划（2026-12-26 目标轮 4，用户明确指令）

## 目标

用户明确要求：“回填数据与 etf_nav_history 的 Egress 修复发布到生产/生产归档”。将本地
`main` （DuckDB-only 迁移、key 修复、Egress 漏项修复、历史回填、主归档查询/导出优化）与
**180,817 条**本地 DuckDB 归档发布到生产 ECS `47.116.72.228:/opt/academic-research`。

## 生产现状（发布前只读核验）

- API/admin 均 active，4 worker，本地/公网 health 200，公网 metrics 无 Key 401，后台 HTML 200。
- 生产 `data/archive.duckdb` 4,993,024 B，sha256
  `004aaa3b178709d106c5db8a081f0485c13d0766aee0fdb23ea30ac7dc0eafe4`，**32,664 条**。
- 生产 DuckDB `logs` 表有 **411** 条（admin_audit 221 / aggregation_log 190），必须保留。
- 生产代码旧于本地 `c9b5ca7`（DuckDB 迁移、key 修复、历史回填、直接 SQL 与流式导出尚未上线）。

## 发布前准备

1. 本地新增 `tools/merge_archive_logs.js`（已测）：把旧生产归档 logs 表合并入本地归档，
   保留 kind/payload/created_at，重新分配 logs.id（不触碰 records），幂等；合并前备份。
2. 只读 scp 生产 archive.duckdb 到 `reports/evidence/prod-archive-before-round4-deploy-20261226.duckdb`
   （sha256 与生产一致），再合并其 411 条 logs 到本地 `data/archive.duckdb`；记录本地
   既有 logs，不可丢。
3. 发布前跑全量测试、文档门禁、`check`、`read_model.js verify`；确保 HEAD 干净。
4. 备份本地归档再合并，证据写入 `reports/evidence/`。

## 发布步骤

1. `git commit` 后确认 `git status` 干净。
2. 使用 `node tools/release.js deploy --sync-data`（保留 backup；显式同步数据；构建 bundle
   含 `data/archive.duckdb`）。本地门禁、scp sha256、远端备份、解压、`npm ci`、远端 check、
   primary `read_model verify`（380 查询）、systemd 重启、prod_smoke / prod_admin_smoke。
   `--sync-data` 会以本地数据覆盖生产 DuckDB，故必须先完成 logs 合并。
3. 发布后 `node tools/release.js status --json` 与 `verify-data --json` 复核；SSH 只读查询
   生产 records/logs 数量、样本 key、API 只读查询与导出（不写数据）。
4. 保留本次生产旧目录备份路径与 bundle sha256（不记录任何 Key/密码）。

## 验收判据

- 本地 `npm test` 全过、四个 docs check、`check --json`、`read_model.js verify` 通过。
- 生产 records **180,817**、DuckDB 文件 sha256 与本地一致（`verify-data` ok）；logs 不少于
  411 条旧生产日志且包含旧 admin_audit/aggregation_log 内容。
- 生产 API archive 查询返回 `direct-sql`，export 流式正常（prod_smoke），4 worker、本地/公网
  health 200、无 Key 仍 401，admin 正常；`dashboard`/`zhidaapi-site` 不受影响。
- `etf_nav_history` 代码在生产且 env 读取 `/etc/academic-research/egress.env`；不打印 Key。

## 回滚

- `deploy --sync-data` 会在 `/opt/academic-research-backup-<ts>` 保留发布前完整目录；
  异常时按 `node tools/release.js rollback --backup <backup>` 回滚并复核服务。
- 生产旧 archive 副本与本地合并前备份均保留于 `reports/evidence/` / `.cache/`。
