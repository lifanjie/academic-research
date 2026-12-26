# 归档主键契约与 Egress 覆盖补齐（2026-12-26 目标轮 2）

## 目标

1. 修复 2026-12-23 之后新增能力的 `keyFor` 缺省：此前 46 个能力落入
   `stableStringify(row)`，导致归档 `key` 变成整行 JSON，而不是 catalog 声明的
   `code|time` 等稳定主键。生产归档审计发现 **1,051 条 / 39 个能力** 的 key 以 `{` 开头。
2. 对既有错误 key 做受控、可回滚的 key 修复（只改 `key` 列，不改任何 provenance /
   value / params / archived_at / batch_id / 记录数）；先备份，后验证。
3. 使 `AKSHARE_EGRESS_ACTION_SCOPE=eastmoney` 真正覆盖东财接口：`etf_nav_history`
   使用 `fund_open_fund_info_em`，此前不在 `EASTMONEY_ACTIONS`，因此没有走 Egress。

## 非目标

- 不新增数据源、不修改上游 URL/参数/限流，不绕过验证码/登录。
- 不进行历史数据批量下载（在 key 契约修复并验证后再做，避免带错 key 归档）。
- 不发布生产、不 `git push`、不修改其他 agent 的改动。
- 不改动 `value` 字段或虚假补字段。

## 改动

1. `src/aggregator.js`：按 `src/catalog.js` 的 `key` 契约，为 46 个缺省能力补齐 `keyFor`；
   `keyValue()` 同时对行内字段与请求参数取 fallback（如 `etfKlineHistory` 的 `code` 只在 params）。
2. `src/akshare_bridge.js`：把 `etf_nav_history` 纳入 `EASTMONEY_ACTIONS`。
3. 新增 `tools/rekey_archive_keys.js`：只读审计 / `--apply` 受控修复（仅更新 `key` 以 `{`
   开头且能算出非空 canonical key 的行）；apply 前自动备份到 `.cache/`，事务提交，验证
   其它字段与总行数完全不变。
4. 测试：`test/key_for_contract.test.js` 对全部能力检查 key 符合 catalog 且不回退整行 JSON；
   `test/akshare_bridge.test.js` 增 `etf_nav_history` Egress 注入断言；新增 key 修复工具测试。
5. 文档：本计划、`docs/data-sources-akshare.md §15`、必要时 `AGENTS.md` 基线。

## 验收判据

- `keyFor` 契约测试对全部 130 能力通过，0 个 JSON-like key 回退。
- `--dry-run` 统计修复前 **1,051 条 / 39 能力**；`--apply` 后为 **0 条**。
- 备份文件 sha256 与 apply 前 `archive.duckdb` 一致；apply 前后记录数（32,664）、
  capability 分布、value/params/authz/archived_at 等的哈希不变；仅有 `key` 列变化。
- `node tools/academic_data_ops.js check --json` 通过（错误 0）；`npm test`、四个 docs check 通过。
- `etf_nav_history` 在 eastmoney scope 下注入 `AKSHARE_EGRESS_*` 子进程环境；非东财 action 不注入。

## 验证命令

```powershell
node tools/rekey_archive_keys.js --data-dir data --json
node tools/rekey_archive_keys.js --data-dir data --apply --json
node tools/academic_data_ops.js check --json
npm test
npm run api:docs:check
npm run data:docs:check
npm run docs:coverage:check
npm run docs:candidates:check
```

## 回滚

- 任何一步失败即停止，不手改数据。
- apply 前备份到 `.cache/archive-key-rekey-backup-<timestamp>.duckdb`；如需回滚，
  停掉读取进程后，将备份校验 sha256 后复制回 `data/archive.duckdb`（需用户确认范围）。
  修复工具只在事务中 `UPDATE records SET key=? WHERE id=? AND key=?`，更新数量不符即回滚。

## 验收结果（2026-12-26）

- **keyFor**：补齐 46 个缺省 case；新增全 130 能力 catalog key 契约测试通过。
- **本地归档修复**：dry-run `would_update=1051 / 39 capabilities`；`--apply` 成功更新
  **1,051 条**，`json_like_keys 1051 → 0`；记录数 **32,664**、`distinct_ids=32,664` 不变，
  `non_key_changed_forward=0 / reverse=0`（除 `key` 外所有列与备份完全一致，`EXCEPT` 双查）。
- **备份**：`.cache/archive-key-rekey-backup-20261226T114619462Z.duckdb`
  sha256 `ddfa33af9609c836a9f9fc68b19ea67a54d018346d833a77a7e7a2c4402f6a01`，等于 apply 前归档。
  修复后 `check` 通过，重复快照 WARN 3,079 → 3,084（规范 key 使 5 对旧记录归并成快照，非损坏）。
- **Egress**：`etf_nav_history` 纳入 `EASTMONEY_ACTIONS`；测试确认 eastmoney scope 下注入
  Egress 子进程环境，非东财 `index_pe` 仍不注入。未读取/发布生产凭据。
- **历史归档回填（同轮后续）**：通过 `aggregate --source akshare --no-readmodel-rebuild`
  （显式本地 `ACADEMIC_UPSTREAM_MODE=archive-backfill`，非生产运行时）写入 8 个指数、
  10 个 ETF 的完整可得日线：新增 **65,038 条**，总记录数 **32,664 → 97,702**，
  覆盖日期最早 **2006-06-06** 至 **2026-12-25**。其中 indexKline 33,684 条新增
  （sh000300 原有 5 条保留为快照）、etfKlineHistory 31,354 条新增；两个能力 key 均规范、
  0 个 JSON-like key，`check` 通过（重复快照 WARN 3,144）。
- **测试**：新测试文件已加入 `npm test` 脚本；`npm test` **600 pass / 0 fail**。
- **追加与接口核验**：回填后 `read_model.js verify` 仍 **380/380 direct-sql、0 失败、0 回退**；
  `check --json` 为 `ok=true, errors=0, 97,702 条 / 123 能力 / 1 文件`；本地 HTTP API 查询
  indexKline（total=33,684 / total_all=33,689）与 etfKlineHistory（total=3,545 /
  total_all=31,414）均返回 `meta.read_model.query_mode=direct-sql`，key 形如
  `sh000688|2026-12-25`、`sh510300|2026-12-25`。

证据：

- `reports/evidence/archive-key-audit-before-20261226.json`
- `reports/evidence/archive-key-rekey-dryrun-20261226.json`
- `reports/evidence/archive-key-rekey-applied-20261226.json`
- `reports/evidence/archive-key-rekey-after-dryrun-20261226.json`
- `reports/evidence/history-backfill-summary-20261226.json`
- `reports/evidence/history-backfill-{index,etf}-*-20261226.json`（18 个逐项结果）
- `.cache/archive-backup-20261226-195328-before-history-backfill.duckdb`
