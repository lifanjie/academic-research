# AKShare × Egress Pool 接入验收报告（2026-12-26）

## 结论

已按用户要求实际修改并部署两个项目，并在用户提供青果凭据后完成生产激活：

- **`D:\egress-pool`（commit `b9adbda` + tunnel-shape fix `9050e4e`）**：新增动态到期感知、最小剩余寿命、summary 到期指标、`upstream_rejected` 冷却到到期、30 秒 timer 自动补货；并针对实际青果“固定时长动态 + 隧道转发”返回的 list shape（`[{server, distinct}]`，无 deadline）补充 `allocated`/`active_nodes` 解析。已部署 ECS，青果凭据写入 `/etc/egress-pool/qingguo.env`（600 root），timer 已 enabled + active，池中有 1 个健康节点。
- **`D:\academic-research`（代码 commit `19af917`）**：AKShare bridge 对东财 action 逐 HTTP 请求向 Egress Pool 申请租约/回写 outcome；限流不写入全东财 5 分钟冷却，改由池按节点隔离。已在 `/etc/academic-research/egress.env` 启用，`systemctl restart academic-research-api` 后 4 个 worker 正常。
- **已真实取数验证**：`fund_flow_minute sh600519` → ok 240 行；`fund_flow_batch sh600519,sz000001` → ok 2 行；均经 Egress Pool，未写入全局限流冷却。

## 检查（实际命令、exit code、关键数字）

| 命令 | exit | 结果 |
| --- | --- | --- |
| `D:\egress-pool: python -m pytest -q -p no:warnings` | 0 | **51 passed**（原 39 + 12 项新增/增强） |
| `D:\academic-research: npm test` | 0 | **592 pass / 0 fail / 0 skip**（原 585 + 7 项新增） |
| `npm run api:docs:check` | 0 | API 文档与代码一致 |
| `npm run data:docs:check` | 0 | 数据文档与代码一致 |
| `npm run docs:coverage:check` | 0 | 覆盖/来源文档一致（116 端点 / 1867 字段） |
| `npm run docs:candidates:check` | 0 | 候选/派生文档一致 |
| `node tools/academic_data_ops.js check --json` | 0 | `ok=true`、errors 0、归档 155 文件 / **32,659 条**、123 能力；duplicate_snapshots 2,741（append-only，非错误）；synthetic provider 契约 130/130 |
| 生产 `node --test test/akshare_egress.test.js test/akshare_bridge.test.js`（生产 venv） | 0 | **15 pass / 0 fail**（含真实 AkShare 1.20.81 HTTP 层兼容 harness） |
| 生产 `https://egress.lifanjie.cn/v1/health` | 0 | 200，`status=ok, redis=ok` |
| 生产 Egress `summary` | 0 | `total_nodes=1, available_now=1, cooling_down_nodes=0, expired_nodes=0, by_provider={"qingguo":1}` |
| 生产 `academic-research-api` health / workers | 0 | 200、4 个子 worker；部署返回 `ACADEMIC_RELEASE_OK` |
| 生产真实桥调用 | 0 | `fund_flow_minute` ok 240 行 / 1.25s；`fund_flow_batch` ok 2 行 / 1.44s |

## 变更

### egress-pool（`D:\egress-pool`）

- `app/models.py` / `app/config.py` / `app/store.py`：`expires_at`、`node_expires_at`、`MIN_REMAINING_TTL_SECONDS=60`、`EXPIRY_WARNING_SECONDS=300`、`QUARANTINE_REJECTED_UNTIL_EXPIRY=true`；summary 增加 `expired_nodes`、`expiring_soon_nodes`、`by_provider`。
- `app/qingguo.py`：deadline → UTC `expires_at`；**实际隧道 shape**：`data` 为 list of `{server, distinct}`（无 task_id/ips/deadline）时自动识别，节点 `metadata.dynamic_tunnel=true`、`expires_at=null`；`/get` 的 list shape 按 `len(data)` 计 `allocated`；`/query` 的 `data.tasks` 旧 shape 保持兼容。
- `app/qingguo_sync.py`：`--track-expiry`、`--max-allocate`（仅 `--allocate-idle`）；30 秒 timer 执行 `--allocate-idle --max-allocate 1 --prune --track-expiry`。
- `app/worker.py`：跳过已过期节点并输出 `skipped_expired_nodes`。
- `deploy/egress-pool-qingguo-sync.{service,timer}`、`install_alinux.sh`：只有 `/etc/egress-pool/qingguo.env` 存在才启用 timer；本轮写入凭据后由安装脚本自动 enable。
- 实际凭据配置：ECS `/etc/egress-pool/qingguo.env`（600 root）与本地 `D:\egress-pool\.secrets\qingguo.env`（gitignored；ACL 已限当前用户）均配置 `QG_API_KEY`、`QG_API_PWD`、`QG_AUTH_KEY`、`QG_AUTH_PWD`、`QG_PROVIDER=qingguo`、`QG_COUNTRY=CN`。**凭据值未写入任何报告/文档。**
- 文档更新：`docs/QINGGUO.md`（静态任务 shape 与隧道 shape 区别、激活步骤）、`USAGE.md`/`DEPLOYMENT.md`/`VERIFICATION.md`/`README.md`/.env.production.example。

### academic-research（`D:\academic-research`）

- 新增 `src/akshare_egress.js`：配置解析、action scope 默认 eastmoney、lease JSON/超时/最大尝试次数、子进程环境构造；不打印 Key/`proxy_url`，不设置全局 `HTTP_PROXY`。
- 新增 `scripts/akshare_egress.py`：`urllib` 调 Egress `/v1/proxies/lease` 与 `/report`；安装到 `akshare.utils.http.request`/`Session.request`（以及存在时的 curl 层）；每个底层 HTTP 请求一个新租约；403/429/`Push2RateLimitError` → `upstream_rejected`，超时/连接异常 → `timeout`/`connect_error`，成功 → `success`。
- `scripts/akshare_bridge.py`：初始化安装 Egress；`fund_flow_minute`/`fund_flow_batch` 直接 `requests.get` 也走租约 helper；顶层限流兜底最后节点；池空返回 `AKSHARE_EGRESS_UNAVAILABLE`，不伪装限流。
- `src/akshare_bridge.js`：只对 scope 命中的东财 action 注入环境；egress 模式忽略历史 `eastmoney` scope 冷却但保留 global；egress 限流不写持久冷却；按 `AKSHARE_EGRESS_MAX_ATTEMPTS=2` 重试 action；非 egress 行为不变。
- `deploy/academic-research-api.service`：增加可选 `EnvironmentFile=-/etc/academic-research/egress.env`。
- 测试：新增 `test/akshare_egress.test.js` + `test/akshare_egress_harness.py`（离线 fake pool/fake HTTP；含真实 AkShare 1.20.81 的 `request_with_retry(fresh_session=True)` 兼容验证）；`test/akshare_bridge.test.js` 增 4 项；原测试不改断言。
- 文档：`docs/data-sources-akshare.md §15` 更新为“已启用”，记录 systemd EnvironmentFile 的 JSON 单引号要求和真实形状；`AGENTS.md` 基线/合规例外/文件清单更新；方案见 `docs/akshare-egress-pool-plan-20261226.md`。

## 证据（生产，2026-12-26）

- ECS `47.116.72.228`。Egress 首次动态生命周期部署：commit `b9adbda`，archive sha256 `9305e3df6a52f9f1934654aec26f9077fe5d747d42d5808dbdfc63583868b81e`；tunnel-shape 修复：commit `9050e4e`，archive sha256 `672b70a8fe52318fbd344f75b4fce194e6ad9fc02a0be2ea4b36d6fd4c81f82f`；发布前备份 `/root/egress-pool-app-20261226T084808Z-pre-tunnel-fix.tar.gz`。
- 青果凭据：`GET /channels`（凭据值不记录）→ HTTP 200 `SUCCESS`，`total=1, idle=1`；首次 `/get` 返回隧道 list shape，修复后 `/query` → `active_nodes=1`，节点 `host=tunpool-mfmpg.qg.net`、`port=20882`、`provider=qingguo`、`expires_at=null`；`metadata.dynamic_tunnel=true`；真实代理 `https://httpbin.org/ip` → 200，出口 `27.192.174.164`；Worker `health_check ok_nodes=1 failed_nodes=0 latency≈1471ms`，score≈12.68。
- timer `egress-pool-qingguo-sync.timer` = active/enabled；summary 1 节点 / available_now 1；`by_provider={"qingguo":1}`；`expired_nodes=0`、`expiring_soon_nodes=0`（隧道无 deadline，按设计由青果云端换 IP）。
- academic-research 代码发布：`academic-research-0.4.0-19af917-20261226-161245.tar.gz`，sha256 `61c11ef209901040676481dc8dbc4ceaa11a20bb8d5d2242f165370c765a5e74`，备份 `/opt/academic-research-backup-20261226-161246`，`ACADEMIC_RELEASE_OK`；随后 `/etc/academic-research/egress.env`（600 root）写入 `AKSHARE_EGRESS_ENABLED=1`（业务 Key 从 `client-access.env` 读取，不落报告），重启 API 后 health 200、4 worker；进程环境 `AKSHARE_EGRESS_*` 全部存在。
- 首次 bridge 调用因 EnvironmentFile 去掉了 JSON 双引号报 `AKSHARE_EGRESS_CONFIG`；改成 systemd 单引号包裹后重启，实测两次小流量东财请求通过（240 行 / 2 行）。`/opt/academic-research/logs/akshare_rate_limit.json` mtime 仍为当日本地 03:50，没有新增全局限流冷却。
- 说明：本报告不记录任何 QG 凭据或 Egress 业务 Key 明文；只记录配置位置/权限与验证结果。

## 已知边界与后续

1. 该账户的“固定时长动态 + 隧道转发”只返回一个稳定隧道入口（`server`），无单个出口 IP 的 deadline；池无法按出口 IP 到期时间过滤/隔离，`expired_nodes`/`expiring_soon_nodes` 对隧道节点为 0，到期换 IP 由青果云端负责；`upstream_rejected` 对无到期节点按 `FAILURE_COOLDOWN_SECONDS=300` 冷却。
2. 当前只有 **1 个青果通道**；无法做多出口并发压测，429 后也没有第二个节点可立即切换（池会 503）。需要更多通道时在青果控制台扩容后再运行 timer 会自动补；`--max-allocate 1` 可错峰。
3. `--track-expiry` 仍只对含 deadline 的任务 shape 强制；隧道 shape 已通过 `dynamic_tunnel=true` 区分。
4. 仅为学术研究数据整理，不构成投资建议。
