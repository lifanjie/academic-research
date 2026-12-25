# 数据聚焦 agent 自身优化结果（2026-12-25）

> 结论：完成本轮方案的全部本地目标——运行手册从会被截断的 204,700 B 压缩为 16,819 B 完整核心手册；开工体检文本输出从约 30 万字节降到 16.2 KB / 0.7 KB；skill、persona、bundle README 与实测基线对齐；新增 7 项防回归测试；未改归档。随后按用户 2026-12-25 后续指令已提交（`d126ee3`）并上线生产（见 §6）。
> 声明：仅为学术研究数据整理，不构成投资建议。

## 1. 方案与执行范围

- 先立方案：`docs/agent-optimization-plan-20261225.md`（实现前已落盘；记录了基线、目标/非目标、WP-1..WP-5、验收矩阵、回滚）。
- 执行授权：用户直接指令「更新和优化数据聚焦 agent 本身，先立方案再执行」。
- 范围：agent 运行手册 `AGENTS.md`、skill、preset persona、bundle README/version、运维 CLI 文本体检输出与对应测试。**不涉及** `data/`、`logs/`、`releases/`、provider、catalog、API/MCP/admin 行为、生产部署或 `git push`。

## 2. 前后对比（实测）

| 指标 | 开工前 | 完成后 | 说明 |
|---|---|---|---|
| `AGENTS.md` 字节数 | 204,700 B / 323 行 | **16,819 B / 170 行** | preset `agent-instructions.maxBytes=65536`；旧版加载会在 §1 截断，现在完整进入上下文 |
| 旧版手册留存 | — | `docs/history/AGENTS-20261224-full.md` 204,700 B | 原件逐字节保留，SHA-256 `437369e9…cadde0f2c` 与原件一致 |
| `status` 默认文本 | 308,533 B / 2,878 行 | **16,209 B / 160 行** | 保留 2,722 条重复快照总数、2 条样例与提示；其他告警/错误逐条展示 |
| `check` 默认文本 | 282,137 B / 2,727 行 | **685 B / 9 行** | 同上；退出码仍为 0 |
| `status --all-warnings` | 308,533 B | **308,533 B** | 仍逐条输出 2,722 条 WARN，未丢失信息 |
| `check --all-warnings` | 282,137 B | **282,137 B** | 仍逐条输出 2,722 条 WARN |
| `check --json` | 573,898 B；结构含全部 warnings | **573,898 B**；解析结构不变 | `--json` 数据路径未改 |
| `npm test` | 518 通过 / 0 失败 | **525 通过 / 0 失败 / 0 跳过** | 新增 7 项：`agent_docs` 5 项 + `ops` 体检摘要 2 项；最终耗时约 4.27 s |
| `api:docs:check` / `data:docs:check` | exit 0 | **exit 0** | 文档与代码一致 |
| catalog / 归档 | 127 / 100 能力、127 文件、9,907 条 | **不变** | `check --json`：`ok=true`、errors 0、warnings 2,722、v2 9,854、legacy 53、provider 127/127 |
| 数据源 | 44 登记：enabled 36 / excluded 8 / pending 0 / blocked 0 | **不变** | `status --json` / `sources --json` |
| `data/manifest.json` SHA-256 | `65faa11ae767a7a32bb1555896f3c227b9899904ff217ee4abac0060c57354c3` | **相同** | 数据未被本轮写入；`updated_at` 仍为 `2026-12-24T06:04:37.341Z` |
| bundle 版本 | `1.2.0` | **`1.3.0`** | `agents/data-focus/package.json` |

## 3. 实际变更

| 文件 | 变更 |
|---|---|
| `AGENTS.md` | 重写为 ≤65,536 B 的运行时核心手册：当前环境/基线、先立方案开工流程、合规红线、常用命令、关键模块与资料索引、汇报格式、目录红线；不再内嵌 200 KB 的来源矩阵与历史阶段日志 |
| `docs/history/AGENTS-20261224-full.md` | 新增：旧版完整手册原件（204,700 B，SHA-256 校验保留） |
| `docs/agent-optimization-plan-20261225.md` | 新增：先立的执行方案（基线、目标/非目标、工作包、验收矩阵、回滚、后续） |
| `docs/agent-optimization-20261225.md` | 新增：本结果报告 |
| `docs/aliyun-production-release.md` | 修正「8766 管理后台未部署」旧表述为已部署/回环双路由现状；追加 §13 记录本轮 agent 优化（未发布生产） |
| `tools/academic_data_ops.js` | 新增 `summarizeWarnings` / `renderWarningLines`；`status`/`check` 默认折叠重复快照告警但保留总数、分类计数、样例与其他告警；新增 `--all-warnings`；`--json` 不变 |
| `test/agent_docs.test.js` | 新增 5 项：手册 ≤ preset maxBytes 且含核心章节；旧版手册 SHA 留存；preset 保留 `plan-mode` 与 persona 关键条款；bundle manifest 有效且 README 无旧基线；skill/README 约定一致 |
| `test/ops.test.js` | 新增 2 项 + 必要导入：告警归类/折叠/展开单元测试；CLI `status`/`check` 摘要、`--all-warnings`、`--json` 与 `status --json` 回归 |
| `package.json` | `scripts.test` 前置纳入 `test/agent_docs.test.js` |
| `.dsh/skills/academic-data-focus/SKILL.md` | 重写为 2026-12-25 一致版（13,348 B / 143 行）：先立方案、摘要体检、实测基线、合规红线、命令、发布/后台/历史核对、资料索引；移除互相冲突的旧数字 |
| `agents/data-focus/cordis.patch.yml` | 更新 description 与 persona（使命、先立最小方案、摘要体检、四道门禁、8766 后台 + 双冒烟 + Python 冒烟、生产发布/数据同步/历史下载、汇报格式、红线）；**保留**工作区原有的未提交 `plan-mode` 组（`planning` 组 → `plan-mode` 子项）及全部工具配置 |
| `agents/data-focus/package.json` | 版本 `1.2.0` → `1.3.0`，description 补充只读访问/8766 后台/发布职责 |
| `agents/data-focus/README.md` | 重写为当前组成、安装状态、使用、硬约束、验证基线、调整方式、生产发布入口；不再保留 79 能力/92 测试/9 文件 53 条等旧基线 |

### 关于 `cordis.patch.yml` 的已有未提交改动

本轮开始时工作区干净；读取与基线采集期间，`agents/data-focus/cordis.patch.yml` 出现了外部写入的未提交 `planning` 组（21 行，`plan-mode` 插件及其中文说明外的英文 plan-mode 指令）。该改动与本轮「先立方案，再执行」目标一致，已保留并纳入防回归测试；本轮仅在 persona/description 上做上述更新，没有回退或覆盖它。PyYAML（将 `!!js` 标签按不透明标量处理）解析结果：`row=preset-data-focus`、`preset=data-focus`、20 个顶层插件、`planning` 组存在且子项为 `plan-mode` / `@deepseek-ai/dsh-plan-mode`、persona 7,416 B。

## 4. 验证命令与结果

```powershell
npm test -- --test-reporter=dot
# exit 0；tests 525 / pass 525 / fail 0 / skipped 0 / duration_ms 4274.64

npm run api:docs:check
# exit 0：API 文档与代码一致：docs/api/openapi.json；docs/api/capabilities.md

npm run data:docs:check
# exit 0：数据文档与代码一致：docs/data-dictionary.md；docs/data-dictionary.json

node tools/academic_data_ops.js status
# exit 0；16,209 B / 160 行；含「告警合计 2722 条（重复快照 2722、其他 0）」

node tools/academic_data_ops.js check
# exit 0；685 B / 9 行；保留 2,722 条重复快照示例/折叠计数与 --all-warnings 提示

node tools/academic_data_ops.js check --json
# exit 0；ok=true；errors=0；warnings=2722；archive ok=true；
# capabilities=100；files=127；parsed_records=manifest_records=9907；
# schema_v2=9854；legacy=53；duplicate_snapshots=2722；provider ok=true；provider capabilities=127

node tools/academic_data_ops.js status --json
# exit 0；catalog 127；sources 44：enabled 36 / excluded 8 / pending 0 / blocked 0（按紧凑字段读取）

node tools/academic_data_ops.js status --all-warnings
# exit 0；308,533 B / 2,878 行；WARN 2,722

node tools/academic_data_ops.js check --all-warnings
# exit 0；282,137 B / 2,727 行；WARN 2,722

git diff --check
# exit 0
```

- 最终工作区变更（`git status --short`）：9 个已跟踪文件被修改（见 §3），4 个新文件（`docs/agent-optimization-plan-20261225.md`、`docs/agent-optimization-20261225.md`、`docs/history/AGENTS-20261224-full.md`、`test/agent_docs.test.js`）；`data/`、`logs/`、`releases/` 未出现在 git 变更中。
- 证据副本：`reports/agent-optimization-20261225.md`（`reports/` 已 gitignore，作为本地证据）。

## 5. 未验证、限制与下一步

- **新会话行为未验证**：persona、skill 与 `plan-mode` 在既有会话保持创建时版本；本轮只验证了文件内容、YAML 可解析、preset 插件列表与测试，没有新建会话实际走一遍「plan-mode 提交方案 → 用户批准 → 执行」。建议下一轮新开「数据聚焦」会话做一次冒烟并记录结果；正式验收前不要把新 persona 的实际会话表现写成已验证。
- **本轮结束时的状态与后续动作**：本轮（本地优化轮）结束时改动尚未提交/发布；随后用户明确指令「提交代码，然后上线」，已完成提交与生产发布，详见 §6。仍未执行 `git push`（用户未要求）。
- 测试基线会随未来新增测试变化；本报告与运行手册只把 525 作为 2026-12-25 核验快照，后续以当次 `npm test` 与 `check --json` 为准。
- `status`/`check` 的默认文本告警折叠是行为改进：日常摘要保留总数、分类、样例和其他告警，需要逐条证据时用 `--all-warnings`；机器消费继续用 `--json`（结构未改）。
- 未启用任何定时任务、未改 `data/` 或外部来源、未新增依赖。

## 6. 提交与生产上线（2026-12-25 13:27，用户后续明确指令）

- **提交**：`d126ee3 feat(agent): slim runbook, summarize health output and refresh data-focus preset`（13 个文件，含保留的 `cordis.patch.yml` `plan-mode` 组；提交前 `npm test` 525/525、`api:docs:check`、`data:docs:check`、`check --json` 均通过）。未 `git push`。
- **发布**：`node tools/release.js deploy` **exit 0**；发布包 `academic-research-0.4.0-d126ee3-20261225-132741.tar.gz`（2,420,816 字节，sha256 `88e45dd77e03c632a1f5a812b3fbcc5ff12fd7fde7018d8ee8c51c7af8b2cceb`），上传后远端 sha256 校验一致；备份 `/opt/academic-research-backup-20261225-132741`（138M）；保留生产 `data/` 与 `logs/`（未用 `--sync-data` 覆盖）。
- **远端门禁**：`npm ci --omit=dev` 成功（node v22.13.1 / npm 10.9.2）；归档 `check=true, errors=0, records=9907, capabilities=100, files=127, legacy=53, v2=9854`；DuckDB 读模型 `reused=true`（`readmodel-3aac61cf99abbb83-v2.duckdb`，rows 9907，version 2，engine duckdb），`verify PASS checked=311 failures=0 fallbacks=0`。
- **服务**：`academic-research-api.service` 与 `academic-research-admin.service` 均 active/enabled；API 4 worker；nginx `/academic-api/` 与 `/academic-admin/` 路由已存在；`admin.env` 保持 600 未打印。
- **冒烟与公网**：`deploy/prod_smoke.js` `ok=true`（health 200、无 Key archive/metrics 401、archive 200/duckdb、ETag 304、流式导出 23 行、metrics 4 worker 聚合完整）；`deploy/prod_python_smoke.js` `ok=true`（Python 3.13.3 / akshare 1.20.81 / baostock 0.9.3，两个 bridge 只读调用各 21 行）；`deploy/prod_admin_smoke.js` `ok=true`（登录 Cookie HttpOnly/Secure/SameSite=Strict、CSRF、登出 401）。`local_health=200`、`public_health=200`、`public_metrics_no_key=401`、`public_admin_html=200`、`public_admin_api_no_cookie=401`；`ACADEMIC_RELEASE_OK`。
- **发布后复核**：`node tools/release.js status --json` **exit 0**、`ok=true`：service/admin active，local/public health 200，`workers=4`，readmodel fresh=true/version=2/rows=9907/engine=true，`duckdb=2.0.1-r.2 native-ok`，`admin_env_perm=600`。`node tools/release.js verify-data --json` **exit 0**、`ok=true`：本地/生产 manifest sha256 均为 `65faa11a…54c3`，127 文件无缺失/内容不匹配/多余；远端 `admin_audit.jsonl` 因冒烟登录追加至 27,106 字节（append-only 日志保留），`aggregation_log.jsonl` 103,823 字节未重置。
- **证据**：`reports/evidence/deploy-20261225-132741.json`（deploy 完整 JSON）、`reports/evidence/deploy-status-20261225-132741.json`（status --json）、`reports/evidence/verify-data-20261225-132741.json`（verify-data --json）；`reports/` 已被 gitignore，属于本地证据。
- **说明**：本节及 `docs/aliyun-production-release.md` 的发布记录是上线后的文档留痕，单独 docs-only 提交；生产运行包绑定的是 `d126ee3`，未重发第二次发布。
