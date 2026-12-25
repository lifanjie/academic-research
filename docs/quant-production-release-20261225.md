# 阿里云生产发布记录（2026-12-25）

> 用户明确指令：「提交git，然后发布阿里云生产环境」。本记录只记载实际执行与观测结果。
> 默认发布保留远端 `data/` 与 `logs/`；未使用 `--sync-data`。另外部署了本地 `data-lake/`（远端此前不存在）供新量化研究接口使用。

## 1. 代码提交

- 发布前 HEAD：`20dc649 feat(quant): add research factors, backtest, enhanced features and events lake dataset`（干净）。
- 发布前本地验证：`npm test -- --test-reporter=dot` → 569 通过 / 0 失败 / 0 跳过；`api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check` exit 0；`check --json` ok=true、errors 0、31,195 条；`git diff --check` exit 0。

## 2. `node tools/release.js deploy --json`（exit 0）

- 发布包：`academic-research-0.4.0-20dc649-20261225-171038.tar.gz`，sha256 `595d2861e7d02141ed0a7b9001f35b373d1b266f4a1144ca8f7dc2971b26deb1`，3,001,638 bytes。
- 远端备份：`/opt/academic-research-backup-20261225-171040`（约 299M）。
- 解压：保留远端 `data/` 与 `logs/`（`sync_data=0`）。
- 远端归档 check：`ok=true`、errors 0、9,907 条 / 127 文件 / 100 能力（生产旧归档，按默认保留未覆盖）。
- 远端读模型：DuckDB **v3** rebuild 9,907 行，`verify PASS checked=311 failures=0 fallbacks=0`（7.5 s）；`read_model=3`、rows 9,907（`readmodel-3aac61cf99abbb83-v3.duckdb`）。
- systemd：`academic-research-api`、`academic-research-admin` 均 active/enabled；API 4 worker；nginx 双路由存在；`ACADEMIC_RELEASE_OK`。
- 冒烟：
  - `prod_smoke`：ok=true，health 200（capabilities 130）、无 Key 401、archive/etag/export/metrics 全部通过；
  - `prod_admin_smoke`：ok=true（登录/Cookie/CSRF/CSP/概览/Keys/登出/无 Cookie 401 全通过）；
  - `prod_python_smoke`：非阻塞，`akshare_bridge` ok（21 行），**`baostock_bridge` 失败**（`login: error_code=10002007 网络接收错误。`，上游登录网络错误）；发布脚本仍返回 `ok=true` / exit 0。
- 证据：`reports/evidence/deploy-20dc649-20261225.json`。

## 3. 量化湖部署（新目录，非覆盖旧数据）

- 本地 `data-lake/` 打包（排除 `_runs.jsonl`）：`releases/data-lake-20dc649-20261225.tar.gz`，334,381 bytes，sha256 `9872df4c655bbb290c17844dc1873fb6df881caa2c48740f47a8e609060f9077`。
- scp 到远端 `/opt/academic-research-data-lake-20dc649-20261225.tar.gz`；远端 sha256 一致；远端此前无 `/opt/academic-research/data-lake`，解压到 `/opt/academic-research/data-lake`。
- 远端 `node tools/quant_verify.js --lake-dir data-lake --json`：exit 0，PASS errors=0；snapshot `snap-20261225-080302023-e23424ed`；12 数据集（含 `events` 21,157 行；trade_calendar 31、instruments 51、bars_daily_raw 5、macro_obs 2,020、valuation_daily 60、index_membership 1,200、fundamentals_pit 219、adj_factors 5、etf_daily 55、etf_holdings 300、index_daily 5）。
- 远端只读量化工具探测：`quantCatalog` factors=10、read_only=true；`quant_fetch(dataset=fundamentals_pit, limit=2)` → ok=true、rows=2、snapshot_id `snap-20261225-080302023-e23424ed`。
- 证据：`reports/evidence/data-lake-deploy-20dc649-20261225.txt`、`reports/evidence/prod-quant-probe-20dc649-20261225.txt`。

## 4. 发布后状态与差异

- `node tools/release.js status --json`：exit 0；API/admin active；local/public health 200；public metrics 无 Key 401；admin public HTML 200；`readmodel` version 3 / fresh / 9,907 行；python 3.13.3 + akshare 1.20.81 + baostock 0.9.30；DuckDB 2.0.1-r.2 native-ok；磁盘 23G free（40% used）。证据：`reports/evidence/post-release-status-20dc649-20261225.json`。
- `node tools/release.js verify-data --json`（只读）：exit 1（预期差异）；本地 31,195 条 / 123 能力 / 152 文件 vs 远端 9,907 条 / 127 文件；`missing_on_remote_count=25`、`content_mismatch_count=0`、`extra_on_remote_count=0`。即生产旧归档按默认保留，未覆盖；新增能力归档文件未同步到生产 `data/`。证据：`reports/evidence/post-release-verify-data-20dc649-20261225.json`。
- 生产新量化接口读取的是已部署的 `data-lake/`（12 数据集）；生产归档 `/api/v1/archive/*` 仍为旧数据 9,907 条，除非用户明确要求执行 `node tools/release.js sync-data`。
- 后续如需归档同步：`node tools/release.js sync-data`（会先备份并做远端子集守卫）；需用户明确指示，未擅自执行。
- 发布后的文档记录提交将位于 `20dc649` 之后；生产运行源码仍为 `20dc649`。
