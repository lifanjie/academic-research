# AKShare × Egress Pool 接入验收报告（2026-12-26）

## 结论

已按用户要求实际修改并部署两个项目：

- **`D:\egress-pool`**（commit `b9adbda`）：新增 30 分钟动态出口生命周期——`expires_at`、最小剩余寿命、到期前自动补货/错峰（systemd timer，30 秒一轮、每轮最多 1 个空闲通道）、动态节点被限后冷却到到期、summary 到期监控；已部署 ECS，服务 active、健康 200。
- **`D:\academic-research`**（commit `19af917`）：AKShare bridge 对东财 action 逐 HTTP 请求向 Egress Pool 申请租约/回写 outcome；限流不再把全部东财 action 冷却 5 分钟，而是由池按节点隔离；保留串行、最小间隔、全局冷却边界。已发布生产（bundle `academic-research-0.4.0-19af917-20261226-161245.tar.gz`，sha256 `61c11ef209901040676481dc8dbc4ceaa11a20bb8d5d2242f165370c765a5e74`）。
- **唯一阻塞**：截至本报告，生产仍没有 `/etc/egress-pool/qingguo.env`，青果账号未提供，生产出口池为 **0 节点**。因此 `AKSHARE_EGRESS_ENABLED` 保持关闭，没有把东财实时请求切到空池。填入青果 Key 并验证 `available_now > 0` 后按 `docs/data-sources-akshare.md §15.3` 启用即可，无需再改代码。

## 检查（实际命令、exit code、关键数字）

| 命令 | exit | 结果 |
| --- | --- | --- |
| `D:\egress-pool: python -m pytest -q -p no:warnings` | 0 | **49 passed**（原 39 + 10 项新增/增强） |
| `D:\academic-research: npm test` | 0 | **592 pass / 0 fail / 0 skip**（原 585 + 7 项新增） |
| `npm run api:docs:check` | 0 | API 文档与代码一致 |
| `npm run data:docs:check` | 0 | 数据文档与代码一致 |
| `npm run docs:coverage:check` | 0 | 覆盖/来源文档一致（116 端点 / 1867 字段） |
| `npm run docs:candidates:check` | 0 | 候选/派生文档一致 |
| `node tools/academic_data_ops.js check --json` | 0 | `ok=true`、errors 0、归档 155 文件 / **32,659 条**、123 能力；duplicate_snapshots 2,741（append-only，非错误）；synthetic provider 契约 130/130 |
| 生产 `node --test test/akshare_egress.test.js test/akshare_bridge.test.js`（AKSHARE_PYTHON=生产 venv） | 0 | **15 pass / 0 fail**（含真实 AkShare 1.20.81 HTTP 层兼容 harness） |
| 生产 `systemctl is-active egress-pool-api ...`、`/v1/health` | 0 | 4 个服务 active、公网 health 200 |
| 生产 `academic-research-api` health / workers | 0 | 200、4 个子 worker；admin/api/nginx 冒烟均通过（`ACADEMIC_RELEASE_OK`） |

## 变更

### egress-pool（`D:\egress-pool`，commit `b9adbda`）

- `app/models.py`：`ProxyNode`/`ProxyCreate`/`AdminNodeView` 增加 `expires_at`；`LeaseResponse` 增加 `node_expires_at`；`AdminSummary` 增加 `expired_nodes`、`expiring_soon_nodes`、`by_provider`。
- `app/config.py`：`MIN_REMAINING_TTL_SECONDS`（60）、`EXPIRY_WARNING_SECONDS`（300）、`QUARANTINE_REJECTED_UNTIL_EXPIRY`（true）。
- `app/store.py`：租约过滤已过期/剩余寿命不足节点；动态节点 `upstream_rejected` 的冷却延到 `expires_at`；summary 到期计数；重导入保留显式未提供的 expiry。
- `app/qingguo.py`：`_parse_deadline`（无时区按北京时间 UTC+8）与 `track_expiry`；deadline 缺失/非法时跳过并 warn。
- `app/qingguo_sync.py`：`--track-expiry`、`--max-allocate`（只在 `--allocate-idle` 生效，防一次全部提取导致同到期）。
- `app/worker.py`：跳过已过期节点并输出 `skipped_expired_nodes`。
- `deploy/egress-pool-qingguo-sync.{service,timer}`：30 秒周期、`--allocate-idle --max-allocate 1 --prune --track-expiry`；`install_alinux.sh` 在 `/etc/egress-pool/qingguo.env` 存在时启用 timer，否则保持 disabled。
- 文档：`docs/QINGGUO.md` 改写为 30 分钟动态方案、生命周期与激活步骤；同步更新 `USAGE.md`/`DEPLOYMENT.md`/`VERIFICATION.md`/`README.md`/.env.production.example。

### academic-research（`D:\academic-research`，commit `19af917`）

- 新增 `src/akshare_egress.js`：配置解析、action scope（默认 eastmoney）、lease JSON/超时/最大尝试次数、子进程环境构造；不把 Key/`proxy_url` 写日志，不设置全局 `HTTP_PROXY`。
- 新增 `scripts/akshare_egress.py`：标准库 `urllib` 调 Egress Pool `/v1/proxies/lease` 与 `/report`；安装到 `akshare.utils.http.request`/`Session.request`，存在时也覆盖 `curl_request`/`CurlSession.request`；每个底层请求一个新租约；403/429/`Push2RateLimitError` → `upstream_rejected`，超时/连接异常 → `timeout`/`connect_error`，成功 → `success`；池空/配置错有明确错误码。
- `scripts/akshare_bridge.py`：初始化安装 Egress；push2 的 `fund_flow_minute`/`fund_flow_batch` 直接 `requests.get` 也走租约 helper；顶层限流异常回写最后节点 `upstream_rejected`；池空不伪装为限流。
- `src/akshare_bridge.js`：仅 scope 命中东财 action 注入 Egress env；egress 模式忽略历史 `eastmoney` scope 冷却但保留 global；egress 限流不写持久冷却；按 `AKSHARE_EGRESS_MAX_ATTEMPTS`（默认 2）重试 action；非 egress 路径和旧测试不做行为改变。
- `deploy/academic-research-api.service`：增加可选 `EnvironmentFile=-/etc/academic-research/egress.env`。
- 新增测试：`test/akshare_egress.test.js` + `test/akshare_egress_harness.py`（离线本地假池/fake HTTP；含真实 AkShare 1.20.81 的 `request_with_retry(fresh_session=True)` 兼容验证）；`test/akshare_bridge.test.js` 新增 4 项。未访问真实东财/青果，未写归档。
- 文档：`docs/data-sources-akshare.md` 新增 §15；`AGENTS.md` 基线数字/合规例外/文件清单更新；方案见 `docs/akshare-egress-pool-plan-20261226.md`。

## 证据（生产）

- ECS `47.116.72.228`，`/opt/egress-pool` 已覆盖安装并重启；备份 `/root/egress-pool-app-20261226T081155Z-pre-dynamic.tar.gz`（17,562,739 bytes）。
- `GET https://egress.lifanjie.cn/v1/health` → `{"status":"ok","redis":"ok","storage":"redis","version":"0.2.0"}`。
- 管理 summary（经 SSH / 本机回环）：`total_nodes:0, available_now:0, expired_nodes:0, expiring_soon_nodes:0, by_provider:{}`；`qingguo_env=absent`；`egress-pool-qingguo-sync.timer` 为 `disabled`/`inactive`（不向青果发请求）。
- academic-research 发布返回 `ACADEMIC_RELEASE_OK`；生产单元有 `EnvironmentFile=-/etc/academic-research/egress.env`；4 个 node worker；`/opt/academic-research` 中新文件可读；进程环境中 `AKSHARE_EGRESS` 为空；发布前备份 `/opt/academic-research-backup-20261226-161246`；生产 Python venv 运行 15 项新增测试通过。
- 生产 `release.js status` 相关：API/admin active，health 200，读模型 fresh rows 9907。

## 阻塞与下一步

1. **需要用户提供/填写青果凭据**：`/etc/egress-pool/qingguo.env`（`QG_API_KEY`、按鉴权方式设置 `QG_API_PWD`，代理账密 `QG_AUTH_KEY`/`QG_AUTH_PWD`）；当前没有此文件。
2. 填好后：
   - 在 ECS 上加载 `client-access.env` + `qingguo.env`，先跑 `.venv/bin/python -m app.qingguo_sync --dry-run --track-expiry`；
   - `systemctl enable --now egress-pool-qingguo-sync.timer`，确认 `summary.available_now > 0`、`expiring_soon_nodes` 可观测，并看 `journalctl -u egress-pool-qingguo-sync.service`；
   - 创建 `/etc/academic-research/egress.env`（`AKSHARE_EGRESS_ENABLED=1`、URL、业务 Key、lease JSON），`systemctl restart academic-research-api`，用**一次**小流量 push2 action 验证租约/回放与不再写全局冷却。
3. 在此之前，生产东财走原路径，不启用空池；本轮只完成代码、测试、部署与可验证的本地/生产离线集成证据。

仅为学术研究数据整理，不构成投资建议。
