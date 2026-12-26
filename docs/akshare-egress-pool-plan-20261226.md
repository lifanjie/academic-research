# AKShare 东财出口池接入方案（2026-12-26）

## 1. 目标与范围

用户目标：真正修改 **Egress Pool**（`D:\egress-pool`）与 **academic-research 数据请求项目**（`D:\academic-research`），把东财 push2 类短时限流的生产链路接到青果 30 分钟动态 IP 出口池。

目标：

1. Egress Pool 支持 30 分钟动态 IP 的到期感知、自动补货和监控字段。
2. academic-research 的 AKShare bridge 对东财 action 使用 Egress Pool，逐 HTTP 请求申请租约，成功/失败回写池；限流时换节点而不是把全部东财接口冷却 5 分钟。
3. 两个项目均有自动化测试、部署配置和证据；不修改/不手改归档数据。

非目标：

- 不代替用户购买青果套餐、不创建青果账号、不打印凭据。
- 未收到青果有效 Key 前，不启用会让东财实时请求全部失败的开关；代码与部署可先就位，激活仍需要用户填入 `/etc/egress-pool/qingguo.env`。
- 不绕过验证码、登录、账号级配额；保留现有串行、最小间隔与遇限流停止的边界。
- 不改变已归档数据、读模型或只读 API 语义。

## 2. 已读基线（2026-12-26，工作区实测）

- `git status` 干净；HEAD `acd25da`（本地领先远端，按项目约束不 push）。
- `node tools/academic_data_ops.js check`：通过，归档文件 155、记录 32659、errors 0。
- `npm test`：585 通过 / 0 失败。
- 生产 `release.js status`：API/健康/后台/Nginx 均正常；读模型 rows 9907；Python 3.13.3 + akshare 1.20.81。
- 生产 `GET http://127.0.0.1:8000/v1/admin/summary`：0 个节点；ECS 没有 `/etc/egress-pool/qingguo.env`。

## 3. 设计

### 3.1 Egress Pool

- `ProxyNode`/`ProxyCreate`/`AdminNodeView` 增加 `expires_at`；青果 adapter 可把 `deadline` 解析为 UTC 时间（假设青果时间为 UTC+8），并保留原始 deadline 到 metadata。
- `LeaseRequest` 的 `eligible()` 增加最小剩余寿命门限（`MIN_REMAINING_TTL_SECONDS`，默认 60 秒）；`LeaseResponse` 增加 `node_expires_at`。
- 节点被上报 `upstream_rejected` 时，动态节点冷却到 `expires_at`（`QUARANTINE_REJECTED_UNTIL_EXPIRY=true`），防止 push2 在冷却后复用仍被封的 IP。
- `AdminSummary` 增加 `expired_nodes`、`expiring_soon_nodes`、`by_provider`。
- Worker 跳过已过期节点；同步命令增加 `--track-expiry` 与 `--max-allocate N`（用于 30 分钟动态 IP 逐批错峰补货）。
- 新增 `deploy/egress-pool-qingguo-sync.service` + `.timer`（30 秒周期，`--allocate-idle --max-allocate 1 --prune --track-expiry`）；仅当 `/etc/egress-pool/qingguo.env` 存在时启用。
- 文档更新：动态 30 分钟生命周期、生产启用步骤、常见故障与本轮验证。

### 3.2 academic-research

- 新增 `scripts/akshare_egress.py`：
  - 读取 `AKSHARE_EGRESS_URL` / `AKSHARE_EGRESS_API_KEY` / `AKSHARE_EGRESS_LEASE_JSON`；
  - 用 Python 标准库向 Egress Pool 申请租约、回写结果；
  - 安装到 `akshare.utils.http` 的 `request`、`Session.request`（以及 `curl_request`/`CurlSession.request` 若存在）；每个底层 HTTP 请求用独立租约；
  - 对 403/429/连接超时/连接错误/`Push2RateLimitError` 回写 `upstream_rejected`/`timeout`/`connect_error`；
  - bridge 里的两个直接 `requests.get` 调用改走同一租约 helper。
  - 顶层捕获 rate-limit 错误时，把最后租用的节点回写 `upstream_rejected`（覆盖“200 空 data”类推送限流）。
- 新增 `src/akshare_egress.js` 负责 Node 侧配置解析、action scope（默认 `eastmoney`）、租约环境变量构造。
- `src/akshare_bridge.js`：
  - 仅对配置的 action scope 注入 Egress 环境；保留所有 action 的串行队列与最小间隔；
  - egress 模式下忽略旧的 `eastmoney` 全局冷却，但保留 `global` 冷却；
  - egress 模式的限流不进入 5 分钟全东财冷却，可重试 action（默认 2 次）；无租约时返回明确的 `AKSHARE_EGRESS_UNAVAILABLE`；
  - 非 egress 路径保持原行为与测试不变。
- 配置与生产：给 systemd API 增加 `/etc/academic-research/egress.env`（可选；含 `AKSHARE_EGRESS_ENABLED=1`、Egress URL、专用业务 Key、lease JSON）。在没有青果 Key 的情况下保持禁用；激活步骤写入文档。
- 不在未验证情况下启用默认开关，不因为“已改代码”破坏现有生产取数。

## 4. 验收判据

1. Egress Pool：`pytest` 全过；新增 expiry/最小剩余寿命/冷却到到期/summary/worker 测试；生产服务 active，健康 200，summary 新字段可见，定时器 units 已安装（无 qingguo.env 时未激活/跳过）。
2. academic-research：`npm test` 全过（原 585 项不回归，新增 egress Node/Python 测试）；`api:docs:check`、`data:docs:check`、`docs:coverage:check`、`docs:candidates:check`、`check --json` 全过。
3. 用本地假 Egress Pool + fake HTTP 模块验证“每个请求领租约、成功后回写、429 后回写 upstream_rejected”和“东财 egress 模式不写全局冷却”；不访问外部网络。
4. 发布：Egress Pool 新包上 ECS 并重启；academic-research 用 `node tools/release.js deploy` 发布（保留生产 data/logs）；两个服务健康。
5. 未获得青果 Key 时，最终明确记录：代码/定时器/开关已就位，但生产 30 分钟动态池未激活；列出用户需要填写的 env 文件。

## 5. 回滚

- Egress Pool：保留上一版发布包；如新单元/字段引发问题，`git revert`/回退到上一版本归档重新 `install_alinux.sh`；Redis 不受新增字段影响（旧节点缺省 `expires_at=null`）。
- academic-research：`node tools/release.js rollback` 回到发布前生产备份；发布脚本默认不覆盖生产 `data/` 与 `logs/`。
- 任何验证不通过：不 deploy 到生产；不写归档、不改数据、不清空用户工作区。
