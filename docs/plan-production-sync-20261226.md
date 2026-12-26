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

## 验收结果（2026-12-26 21:00 +08:00）

- **发布**：`node tools/release.js deploy --sync-data` exit 0，commit `591218e`；bundle
  `academic-research-0.4.0-591218e-20261226-205617.tar.gz`，sha256
  `6310551045ddd546906c278ed79d9d5f2ae2a27f263cca0c8f0c4e037136a854`；生产备份
  `/opt/academic-research-backup-20261226-205619`。
- **发布内门禁**：远端 `check`: `true / errors 0 / 180,817 条 / 123 能力 / 1 文件`；
  `read_model verify PASS checked=380 failures=0 fallbacks=0 duration_ms=78919`；
  `prod_smoke`、`prod_admin_smoke`、`prod_python_smoke` 全 `ok=true`；API/admin 4 worker active；
  `dashboard`、`zhidaapi-site`、`nginx` active。
- **生产数据**：`records=180,817`、`logs=453`（admin_audit 223 / aggregation_log 230）；
  发布前生产 411 条旧日志全部保留（`merge` 复检 `missing_before=0`）。本地与生产 records
  双向 `EXCEPT` 均为 **0** 差异。生产 archive 现为 29,896,704 B / sha256
  `aec0b417aef1b5f683f417c7888553d03adaf71bae26bf533f8cf5827e060a5f`。
- **生产 API 数据核验**：indexKline total 33,684 / total_all 33,689；etfKlineHistory
  total 3,545 / total_all 31,414；usKline (q=AAPL) total 9,999 / total_all 73,240；
  kline (source=akshare,q=sh600519) total 1,000 / total_all 10,230，均 `duckdb/direct-sql`；
  导出行数与 `X-Export-Rows=10000` 一致、chunked。
- **Egress 实时验证**：在生产 API 进程环境中 `etf_nav_history` 的配置检查
  `egress_enabled=true, scope_is_eastmoney=true, config_error=null`；真实 bridge 调用
  `ok=true, rows=3561, source=akshare.fund_open_fund_info_em`，无错误输出。`/etc/academic-research/egress.env`
  权限 600，API systemd 环境变量名已加载 `AKSHARE_EGRESS_*`（值不记录）。
- **已知工具语义**：部署后 `node tools/release.js verify-data --json` exit 1 仅因
  `content_mismatch: ["archive.duckdb"]` —— `prod_admin_smoke` 登录按设计在 DuckDB `logs`
  表追加 2 条 admin_audit 使字节哈希变化。逻辑 records 对账 0 差异、旧日志保留核验 0 缺失，
  不应把该字节差异误判为记录内容差异。
- 证据：`reports/evidence/prod-deploy-round4-20261226.json`、
  `prod-deploy-round4-20261226-tail.txt`、`prod-status-after-round4-deploy-20261226.json`、
  `prod-postdeploy-checks-20261226.txt`、`prod-records-parity-after-deploy-20261226.json`、
  `prod-logs-preservation-check-20261226.json`、`prod-extra-smoke-round4-20261226.json`、
  `prod-etf-nav-egress-check-20261226.txt`、`prod-verify-data-after-round4-20261226.json`。

### 最终补充发布（含 etfNavHistory sh510300 全历史，21:26 +08:00）

- 第二轮 `node tools/release.js deploy --sync-data` exit 0，commit `4a6c4fe`；bundle
  `academic-research-0.4.0-4a6c4fe-20261226-212627.tar.gz`，sha256
  `6e68e576cdc8e5bc5762b66bfa10018feb24c8892d5334ceb30a02f9a9df9d06`；备份
  `/opt/academic-research-backup-20261226-212629`。
- 远端 check：`true / errors 0 / 184,378 条 / 123 能力 / 1 文件`；verify PASS 380/0/0；
  prod_smoke、prod_admin_smoke、prod_python_smoke 全 ok；4 worker、API/admin、dashboard、
  zhidaapi-site、nginx active；`source_commit=4a6c4fe`。
- 生产 `records=184,378`、`logs=455`（admin_audit 225 / aggregation_log 230）；
  第二轮发布前 453 条 logs 全部保留（missing=0）；本地与生产 records 双向 EXCEPT 为 0；
  生产 archive 29,896,704 B / sha256 `1ffe61e3f47e556afa31dECD41b392eec506f9d11f046069b85446ecc2a63826`。
- 生产 API `etfNavHistory?latest=true&limit=2&code=sh510300` 返回 `duckdb/direct-sql`、
  total **3,561** / total_all **3,626**，最早 key `sh510300|2012-05-04` 可查。
- 证据：`prod-deploy-round4-final-20261226.json` / `-tail.txt`、
  `prod-postdeploy-checks-final-20261226.txt`、`prod-records-parity-final-20261226.json`、
  `prod-logs-preservation-final-20261226.json`、`prod-etfnav-api-smoke-final-20261226.json`、
  `archive-check-after-etfnav-round4-20261226.json`、`readmodel-primary-verify-after-etfnav-20261226.json`。
