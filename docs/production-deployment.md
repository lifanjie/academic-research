# 生产部署

机构版目标按每 IP 每分钟 600 次、每日 100,000 次、最多 50 个白名单 IP 设计。服务默认只监听回环地址，生产环境应放在反向代理或容器网络后，并显式启用非回环监听。

## Docker Compose

```powershell
docker compose up -d --build
```

生产部署必须把 `logs` 和实时缓存挂载到持久卷，并通过 8766 管理端创建 API Key。创建 Key 时可传 `allowed_ips`，也可调用 `POST /api/keys/whitelist` 修改白名单。

```json
{
  "label": "research-prod",
  "allowed_ips": ["203.0.113.10", "203.0.113.11"]
}
```

数据 API 的 `GET /api/v1/health` 可作为容器探针。所有数据接口和 `POST /mcp` 都要求 API Key，超出 600 次/分返回 `429 RATE_LIMITED`，超过每日额度返回 `429 DAILY_QUOTA_EXCEEDED`。

## 直接启动

```powershell
$env:ACADEMIC_DATA_REQUIRE_KEY = "1"
$env:ACADEMIC_API_ALLOW_NON_LOOPBACK = "1"
$env:ACADEMIC_API_WORKERS = "4"
$env:ACADEMIC_API_RATE_LIMIT_PER_MINUTE = "600"
$env:ACADEMIC_API_DAILY_QUOTA = "100000"
node api/server.js --host 0.0.0.0 --allow-non-loopback --require-key --workers 4
```

反向代理应负责 TLS、访问日志和外部网络 ACL。应用层仍按 TCP socket IP 限制请求，代理部署时应保证到应用的连接来源可区分，避免所有请求被归为同一个代理 IP。
