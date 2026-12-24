# 多源部署与验收

本服务为本机数据研究与数据整理提供服务。参考 [A 股数据 API 服务状态](https://ashareapi.com/status/) 的按类查看和多通道切换方式。项目只调用本地登记、启用并通过许可检查的开放许可 Provider。参考页只用于了解功能。上游免申请密钥与客户端访问本机的授权相互独立。

## 启动一个多源实例

在项目根目录打开 PowerShell。需要 Node.js 和各通道对应的 Python 环境。行情示例使用项目登记的 AKShare 1.20.81 和 BaoStock 0.9.3。可分别设置 `AKSHARE_PYTHON`、`BAOSTOCK_PYTHON` 为已有解释器的绝对路径，缺省使用 PATH 中的 python。以下命令检查默认解释器和来源清单。

```powershell
python -c "from importlib.metadata import version; print(version('akshare'),version('baostock'))"
node tools/academic_data_ops.js sources
node tools/academic_data_ops.js check
```

在 8766 后台按[统一 API Key 指南](admin-access-keys.md)为客户端分别生成密钥。8787 默认读取同项目的 `logs/api_keys.json`，也可用 `ACADEMIC_API_KEYS_FILE` 指向共用的密钥文件。启动服务后只监听本机回环地址。

```powershell
$env:ACADEMIC_REALTIME_SOURCES = "akshare,akshare_sina,baostock"
node api/server.js --port 8787 --workers 1 --require-key
```

这组配置允许 quote、kline、technical 在三条通道之间切换。变量是有序白名单，优先级从左到右，与各能力的策略候选和实际支持范围取交集。若要使用全部已启用来源及默认顺序，在新终端不设置该变量，或执行 `Remove-Item Env:ACADEMIC_REALTIME_SOURCES -ErrorAction SilentlyContinue` 后启动。修改配置需重启对应实例。重复项、空项、未启用源和 synthetic 会使在线实例启动失败。无匹配源的实时调用返回 503，历史归档仍可查询。设置 `ACADEMIC_OFFLINE=1` 可关闭实时外部源及其共享快照读取。白名单仅约束实时网关，归档读取、聚合、CLI 巡检另按各自配置执行。

## 双实例和多进程

在第二个 PowerShell 窗口切换优先级并使用另一端口。两个进程可以读取相同归档和密钥文件。

```powershell
$env:ACADEMIC_REALTIME_SOURCES = "baostock,akshare"
node api/server.js --port 8788 --workers 1 --require-key
```

实例内自动换源。客户端可选择任一端口，实例之间未配置负载均衡。相同部署可用 `--workers 2` 启动多个 worker。默认跨进程共享本机 `.cache/realtime` 中的快照和刷新锁，按有效路由及实时策略隔离。可用 `ACADEMIC_REALTIME_CACHE_DIR` 指定本机私有可写目录，或用 `--no-realtime-cache` 仅保留内存缓存。不要让非受信进程写入缓存。不同主机各自部署时分别维护本地许可、密钥和缓存。

REST 和同进程的 MCP HTTP 共用网关。内存按 LRU 淘汰，默认 512 项，同参数并发请求合并。每个 worker 默认上游并发 4，队列 64，排队超时 15 秒。扩进程前按总并发核对上游预算，优先增加缓存复用。各实例和 worker 的并发限制、健康状态分别计数，不提供集群总限额。遇到限流遵守上游冷却，不通过增开实例重试。

## 验证授权和分类

在客户端终端通过本机密钥管理工具注入环境变量 `ACADEMIC_CLIENT_KEY`。不要把真实密钥放进 URL、MCP 参数、代码或日志。只发一个鉴权头，可用 `X-API-Key` 或 `Authorization: Bearer`。兼容静态 token 仅用 Bearer。开启校验时缺失、无效或已撤销的凭据返回 401，重复或冲突鉴权头返回 400。health 和 openapi.json 可匿名读取。

```powershell
$headers = @{ "X-API-Key" = $env:ACADEMIC_CLIENT_KEY }
foreach ($port in 8787,8788) {
  $base = "http://127.0.0.1:$port"
  Invoke-RestMethod "$base/api/v1/health"
  $result = Invoke-RestMethod "$base/api/v1/catalog?view=summary&category=market" -Headers $headers
  ($result.capabilities | Where-Object id -eq quote).realtime.sources
}
```

两个窗口的 quote 首选源应分别为 akshare、baostock。目录请求不访问上游。省略 category 返回所有分类。完整视图保留原 domain、字段及归档计数。

| category | 覆盖内容 |
| --- | --- |
| market | 行情、K 线、技术指标、期货外汇 |
| boards | 板块、指数及成分 |
| sentiment | 热榜、涨跌停与市场情绪 |
| finance | 财务、业绩、估值、ESG |
| flows | 资金流、机构、融资融券、大宗交易 |
| lhb | 龙虎榜及席位 |
| reports | 公告、新闻、研报 |
| company | 公司、股东股本、新股 |
| funds | 基金、ETF、可转债 |
| macro | 宏观及债券收益率 |
| reference | 证券检索、交易日历、停牌 |

默认策略有 47 项实时能力，其中 21 项具有多条候选通道。候选数按 Provider 统计，同一 Python bridge 下的通道可能同时受影响。`realtime.sources` 按初始顺序列出，空数组代表实例不能实时提供该能力。`backup_count` 为备用通道数。`last_attempt` 为本 worker 对该能力及该源最近一次尝试，null 表示未观测。它不保证当前可用。连续失败默认两次后暂时降权，`demoted` 和 `cooldown_until` 按来源共享。实际顺序以响应 `meta.attempts` 为准。

## MCP 与取数

```powershell
$body = @{
  jsonrpc = "2.0"
  id = 1
  method = "tools/call"
  params = @{ name = "list_capabilities"; arguments = @{ category = "market"; view = "summary" } }
} | ConvertTo-Json -Depth 6
Invoke-RestMethod "http://127.0.0.1:8787/mcp" -Method Post -Headers $headers -ContentType "application/json" -Body $body
```

MCP stdio 通过 `node mcp/server.js` 由受信本地客户端拉起，沿用进程权限及来源环境变量，不传 HTTP 密钥。显式设置相同的 `ACADEMIC_REALTIME_CACHE_DIR` 可复用同配置 HTTP 实例的磁盘快照。

需要实际取数时调用 `GET /api/v1/realtime/technical?code=sh600519&count=5` 或 MCP 工具 `fetch_realtime_data`，参数为 `{"capability":"technical","params":{"code":"sh600519","count":5}}`。请求可能产生外部访问，不写归档。核对 source、meta.fetched_at、meta.health_reordered、meta.fallback_used 和 meta.stale。缓存时间从取数成功时算起，交易日期以数据行本身为准。aShareSpot、kline、fundFlow 在允许窗口内可能先返回旧快照并后台刷新。需要新鲜值时拒用 stale 响应。

备份有范围限制。例如 easyquotation 只支持指定代码，BaoStock 分钟线不含 1 分钟，部分财务备份只能返回指标子集。不同宏观序列不能互相替代。用 `npm test` 在离线模拟环境验证主源错误、降权、第三通道接替以及共享缓存隔离，无需故意制造真实上游故障。
