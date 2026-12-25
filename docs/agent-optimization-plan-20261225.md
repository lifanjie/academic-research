# 数据聚焦 agent 自身优化方案（2026-12-25）

> 状态：先立方案，再按本方案执行；本轮已执行并验证，结果与证据见 `docs/agent-optimization-20261225.md`。执行授权来自用户本轮直接指令「更新和优化数据聚焦 agent 本身，先立方案再执行」。
> 范围仅限 agent 的运行手册、skill、preset 文档与运维 CLI 的体检输出；不改归档、不联网取数、不发布生产。

## 1. 决策摘要

本轮只解决 agent 自身四个可度量的问题：

1. **运行手册被截断（P0）**：`AGENTS.md` 为 204,700 字节，而 preset 的 `agent-instructions.maxBytes` 是 65,536 字节；固定加载会在 §1 的巨型表格中途截断，§2–§6 的开工流程、红线、命令与汇报格式不能保证进入上下文。
2. **开工体检输出淹没上下文（P0）**：`status` 文本输出 308,533 字节 / 2,878 行，`check` 文本输出 282,137 字节 / 2,727 行，其中各含 2,722 条重复快照 WARN（均非错误）。固定动作第一步就会消耗大量上下文。
3. **agent 文档漂移（P1）**：`agents/data-focus/README.md` 仍写 79 个能力、92 项测试、9 文件 / 53 条记录；skill 同一文件内混有 96 / 110 等旧能力数与 326 / 454 旧测试数，与本机 127 能力、518 测试、9,907 条归档矛盾。persona 未覆盖 8766 管理后台发布、`data:docs:check` 等现行职责。
4. **缺少防回归（P1）**：没有测试保证运行手册不超过 preset 的加载上限，也没有测试锁定文本体检的摘要语义。

## 2. 基线（实测）

采集时间：2026-12-25 12:25–12:36 CST；工作区 `D:\academic-research`，基线提交 `cee1f14`。

| 项 | 命令 / 来源 | 实测 |
|---|---|---|
| 运行手册 | `AGENTS.md` 字节统计 | 204,700 B / 323 行；含超长表格行与历史阶段日志 |
| 指令加载上限 | `agents/data-focus/cordis.patch.yml` | `agent-instructions.maxBytes: 65536` |
| 文本体检 | `node tools/academic_data_ops.js status` / `check` | 308,533 B / 2,878 行；282,137 B / 2,727 行；各 2,722 条 WARN |
| JSON 体检 | `status --json` / `check --json` | 757,655 B；573,898 B（退出码 0，`ok=true`） |
| 能力与归档 | `status --json` | catalog 127；归档能力 100；文件 127；记录 9,907；v2 9,854；legacy 53；errors 0 |
| 数据源 | `sources --json` | 合计 44：enabled 36 / excluded 8 / pending 0 / blocked 0 |
| 测试 | `npm test` | 518 通过 / 0 失败 / 0 跳过（exit 0，约 5.4 s） |
| skill | `.dsh/skills/academic-data-focus/SKILL.md` | 17,026 B；同一文件混有 96 / 110 / 127 与 326 / 454 等互相冲突的数字 |
| agent README | `agents/data-focus/README.md` | 13,755 B；79 能力、92 测试、9 文件 / 53 条记录等旧基线 |
| bundle 版本 | `agents/data-focus/package.json` | `1.2.0` |
| 工作区预存改动 | `git status` / `git diff` | `agents/data-focus/cordis.patch.yml` 在本轮采集后出现未提交的 `plan-mode` 组（21 行）；与本轮目标一致，执行时必须保留，不覆盖不回退 |

## 3. 目标与非目标

### 目标

- 让 agent 每次会话实际加载到完整、准确、可操作的核心手册。
- 让固定开工体检的默认文本输出短、可读，同时保留全部原始信息入口。
- 让 persona、skill、bundle README 与当前项目事实一致，并明确「先立最小可验收方案再执行」。
- 新增自动化防回归并跑完本地门禁。

### 非目标

- 不改 `data/`、`logs/`、`releases/`，不追加聚合，不手改归档或日志。
- 不接新数据源、不改 provider、catalog、source policy、API/MCP/admin 行为。
- 不执行 `git push`、不部署生产、不改 ssh/nginx/systemd；生产发布需另行明确指令。
- 不改变 preset 的工具集合与权限；保留工作区已有的 `plan-mode` 改动。

## 4. 执行工作包

### WP-1 运行手册瘦身与原件留存

- 将当前 `AGENTS.md` 原件完整留存到 `docs/history/AGENTS-20261224-full.md`，历史细节不丢失。
- 将 `AGENTS.md` 重写为运行时核心手册，目标 ≤ 40 KB（硬上限 65,536 B），保留：
  - 使命、当前环境事实（开发/生产/API/后台/读模型/数据镜像）；
  - 每次开工流程（先用摘要体检、先立最小方案再执行、验证门禁）；
  - 数据与合规红线（逐条保留）；
  - 常用命令（体检、取数/聚合、测试、发布、全量历史、只读 API/MCP、后台）；
  - 汇报格式（结论｜检查｜变更｜证据｜阻塞与下一步）；
  - 目录约定与红线、详尽资料索引（指向 `docs/` 现有专题文档，不再把来源矩阵与阶段日志复制进运行手册）。
- 验收：字节数 ≤ 65,536（留余量）；所有核心章节存在；关键红线与命令可检索；不保留旧的 96/110/83/326/454 等互相冲突的基线。

### WP-2 体检文本摘要化（保留 JSON 与错误明细）

- `tools/academic_data_ops.js`：
  - 新增告警归类摘要：重复快照提示计数，其余告警逐条展示；
  - 默认 `status` / `check` 在文本输出中把 2,722 条重复快照 WARN 折叠为统计，并给出少量示例与 `--all-warnings` 提示；
  - 新增 `--all-warnings`，文本输出完整告警；`--json` 结构与内容保持不变；
  - 错误始终逐条展示；摘要中保留 `duplicate_snapshots` 与告警总数，避免把 WARN 当成已消失。
- 验收：`status`、`check` 默认文本输出从约 30 万字节降到可控范围（目标 < 20 KB），退出码不变；`--all-warnings` 行数与原默认输出一致；`--json` 字节数与解析结果不变。

### WP-3 skill、persona、bundle 文档更新

- `.dsh/skills/academic-data-focus/SKILL.md`：改写为与当前一致的简明操作手册；标注基线核验日期与「以命令输出为准」；移除互相冲突的旧数字；加入摘要体检、先立方案、验证门禁、生产发布/后台/全量历史入口。
- `agents/data-focus/cordis.patch.yml`：persona 补充 8766 后台发布与双冒烟、`data:docs:check`、摘要体检、先立最小方案再执行、证据与汇报格式；保留已有 `plan-mode` 组与全部工具配置。
- `agents/data-focus/README.md`：更新为当前组成、安装状态、验证命令与 2026-12-25 基线；不再堆叠历史日志。
- `agents/data-focus/package.json`：版本 `1.2.0` → `1.3.0`，描述同步只读访问/管理后台/发布职责。
- `docs/aliyun-production-release.md`：修正与现行事实冲突的「8766 未部署」表述（若执行时仍存在），并追加本轮优化记录。

### WP-4 防回归测试

- 新增 `test/agent_docs.test.js`（或并入既有测试并由 `npm test` 执行）：
  - `AGENTS.md` 字节数 ≤ preset 的 `maxBytes`（65,536）；
  - 运行手册包含开工流程、合规红线、汇报格式、发布/历史下载入口；
  - `agents/data-focus/package.json` 的版本与 `dsh.bundle.patch` 有效；
  - persona 保留合规与发布关键条款；
  - 体检摘要：重复快照 WARN 被折叠计数且不丢失总数，非重复 WARN 与 ERROR 仍展示；`--json` schema 不变；`--all-warnings` 恢复完整告警；
  - 文本体检输出大小小于阈值。
- 现有 `test/ops.test.js` 如有需要补充断言；不得删断言/跳测试/放宽校验。

### WP-5 验证与证据

- 运行并记录：
  - `npm test`（预期 ≥ 518 通过，新增测试通过）；
  - `npm run api:docs:check`、`npm run data:docs:check`；
  - `node tools/academic_data_ops.js check --json`（`ok=true`、`errors=0`、9,907 条不变）；
  - `node tools/academic_data_ops.js status` / `check` 文本输出字节数；
  - `node tools/academic_data_ops.js status --json` 关键字段与开工前一致；
  - `git diff --check`；`git status --short` 核对未提交文件均在预期范围。
- 产出 `reports/agent-optimization-20261225.md`（即使 `reports/` 被 gitignore，也作为本地证据保留），并在最终汇报给出数字与文件路径。

## 5. 验收矩阵

| 验收项 | 判据 |
|---|---|
| 核心手册完整加载 | `AGENTS.md` 字节数 ≤ 65,536，且含 §开工/红线/命令/汇报/发布入口 |
| 体检降噪 | 默认 `status`/`check` 输出不含数千行 WARN；重复快照总数仍可见；错误仍逐条可见 |
| 原始能力保留 | `--json` 输出与 `--all-warnings` 语义不变；退出码不变 |
| 文档一致 | skill、persona、agent README 不再出现旧能力/测试/记录数基线；统一 2026-12-25 实测基线 |
| 计划先行 | 本方案文件先于实现提交；persona 与 skill 写明先立最小可验收方案再执行 |
| 无数据副作用 | `check --json` 记录数 9,907 / 归档文件 127 / errors 0 与基线一致；`data/` 未进入 git 变更 |
| 门禁通过 | `npm test` 全绿；api/data docs check exit 0；`git diff --check` 通过 |
| 生产安全 | 本轮不 deploy、不 push、不改远端；已有 `plan-mode` 改动保留 |

## 6. 回滚

- 文档与 preset：用 git 恢复对应文件（或从 `docs/history/AGENTS-20261224-full.md` 还原手册原件）。
- CLI 摘要：仅改文本渲染与参数解析；回滚 `tools/academic_data_ops.js` 与对应测试即可，`--json` 数据路径未改。
- 全程不触碰 `data/`、`logs/`、`releases/`，无需数据回滚。

## 7. 后续（本轮不做）

- 新会话中的实际 persona / skill 加载与 plan-mode 交互验证（已有会话保持创建时版本）。
- 如需上线上述改动：先 `git commit`，再按 `docs/aliyun-production-release.md` 执行 `deploy` 与发布后复核；待用户明确要求。
- 更高阶的 agent 自动化（会话级指标、定期自检任务）另行立项，不在本轮悄悄启用定时任务。
