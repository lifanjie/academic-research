# ETF 净值全历史回填（2026-12-26 目标轮 4 补充）

## 目标

用户要求 `etfNavHistory` 全历史待 Egress 配置可用后回填。生产已上线
`AKSHARE_EGRESS_ACTION_SCOPE=eastmoney` 且包含 `etf_nav_history`；不复制或打印凭据，
使用生产 API 进程同一 `AKSHARE_EGRESS_*` 环境取一次 `etfNavHistory sh510300`（limit 5000），
把规范化结果转回本地受控归档，再同步生产。

## 边界

- 仅用已授权 AKShare open-licensed provider 与已购 Egress Pool；串行、单次调用，不重试绕过。
- 不打印 API Key/密码/proxy；不写生产临时文件到敏感目录。
- 只追加 `etfNavHistory` 记录，`key` 用 canonical `code|date`（修复后的 keyFor）。

## 步骤与验收

1. 生产脚本用 API 进程 env 调用 `AKShareProvider.fetch("etfNavHistory",{code:"sh510300",limit:5000})`，
   将规范化 rows 写到本地 `.cache` 文件（不输出凭据）。
2. 本地以 `LocalArchive` 受控 append（authorization_ref=`licenses/akshare/LICENSE.md`，
   source=`akshare`），校验日期范围、重复/规范化 key。
3. `check`、`rekey --dry-run`、`read_model verify` 与只读 API 验证，再 `release.js deploy --sync-data`
   同步并运行 prod smoke；保留生产旧 logs。

## 回滚

本地 append-only 不删除旧记录；若失败，不发布。生产发布前有完整
`/opt/academic-research-backup-<ts>`，必要时 `release.js rollback`；旧 archive 副本与
本地备份保存在 `.cache/` / `reports/evidence/`。

## 验收结果（2026-12-26）

- 通过生产 API 进程同一 Egress 环境调用 AKShare `etfNavHistory sh510300 / limit=5000`：
  `ok=true, rows=3561, first_date=2012-05-04, last_date=2026-12-25`，
  `source=akshare, authorization=open-licensed, data_status=open-licensed`，
  `authorization_ref=licenses/akshare/LICENSE.md`。没有打印凭据。
- 本地受控 append 3,561 条：批次 `backfill-etfNavHistory-sh510300-20261226`；
  归档 **180,817 → 184,378 条**；etfNavHistory 3,626 条（distinct keys 3,561 +
  此前 65 条旧快照），日期范围 **2012-05-04 → 2026-12-25**，JSON-like key=0。
- 回填前备份 `.cache/archive-backup-20261226-211929-before-etfnav-backfill.duckdb`；
  `check`：`ok=true, errors=0, 184,378 条 / 123 能力 / 1 文件`，重复快照 WARN 3,334；
  `rekey` 复核 `would_update=0`。
- 证据：`reports/evidence/prod-etfnav-fetch-20261226.json`、
  `etfnav-backfill-local-append-20261226.json`、
  `etfnav-backfill-coverage-20261226.json`、
  `archive-check-after-etfnav-round4-20261226.json`。
