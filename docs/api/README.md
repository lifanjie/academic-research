# 数据访问 API 与 MCP

[多源部署、分类查询与故障切换验证](multi-source-deployment.md)

本项目提供**只读**的数据访问接口，把本地归档与当前合规 provider 暴露给研究脚本、HTTP 客户端和 MCP 客户端。已配置 `synthetic`（`data_status=sample`）、`AKShare`（`data_status=open-licensed`）、`World Bank WDI`（`macro`，CC BY 4.0）、`BIS`（`macro`，`WS_XRU/WS_CBPOL`）、`ECB`（`macro`，`EXR/FM`）、`Eurostat`（`macro`，`une_rt_m`）、`OECD`（`macro`，CLI）与 `Bank of England`（`macro`，Bank Rate）；归档可能包含多类来源，请以记录字段为准。**不代表真实行情、财务或新闻**；AKShare 数据使用须遵守其许可条款（licenses/akshare/LICENSE.md）；World Bank 数据须署名；BIS 数据须注明 BIS 来源；ECB 数据须署名 `European Central Bank (ECB)`；Eurostat 数据须注明 Eurostat 来源；仅为学术研究数据整理，不构成投资建议。

## 三种调用方式

| 形式 | 入口 | 启动 | 适用场景 |
|---|---|---|---|
| HTTP REST | `http://127.0.0.1:8787/api/v1/*` | `npm run api` 或 `node api/server.js` | 脚本、curl、浏览器/HTTP 客户端 |
| MCP Streamable HTTP | `POST http://127.0.0.1:8787/mcp` | 与 HTTP REST 同进程 | 支持 Streamable HTTP 的 MCP 客户端（无状态 JSON 响应模式） |
| MCP stdio | 子进程 `node mcp/server.js` | 由 MCP 客户端拉起 | 本地 MCP 客户端（newline-delimited JSON-RPC 2.0） |

三种形式共用同一数据访问核心（`src/data_access.js`）与同一目录契约（`src/catalog.js`），返回同样的数据与 `data_status`/免责声明。

> **统一 API Key 体系**：在 8766 后台「接口文档」页生成/撤销的同一把 API Key（`afk_...`）同时用于 8766 的只读数据接口（`/api/archive`、`/api/archive/export`、`/api/catalog` 等）与 8787 数据 API 的 REST（`/api/v1/*`）及 MCP Streamable HTTP（`POST /mcp`）；两者共用 `logs/api_keys.json`（可用 `--keys-file` / `ACADEMIC_API_KEYS_FILE` 指定）。8787 以 `--require-key`（或 `ACADEMIC_DATA_REQUIRE_KEY=1`）启动时，除 `/api/v1/health`、`/api/v1/openapi.json` 外都要求有效 key；旧的静态 `ACADEMIC_DATA_API_TOKEN` 仍兼容。自 2026-12-20 起支持**多用户分配多 key**：后台可新建用户并为同一用户生成任意多把 key；撤销单个 key 只影响该 key，撤销用户会同时撤销其名下全部有效 key；旧版无归属的 key 自动归入内置「默认用户」。详见 [统一 API Key 体系](admin-access-keys.md)。

> **历史 vs 实时（并发策略分离）**：历史数据走本地归档 `/api/v1/archive*`（+ 新增 `/api/v1/archive/export` 下载 JSONL/CSV 到本地）；实时数据走 `/api/v1/realtime/{capability}`（短 TTL 缓存 + 同参数在途合并 + 上游并发信号量/有界排队 + 失败时 stale 降级）。详见 [历史 / 实时查询并发策略与本地下载](concurrency-strategy.md)。

> **2026-12-24 增强**：`GET /api/v1/metrics`（需鉴权、不计限流/额度）暴露进程/HTTP 429·503 计数/限流器/实时网关 `statsSnapshot()`/归档缓存/读模型/缓存目录扫描；≥1 KiB 的 JSON 与导出响应支持 `Accept-Encoding: gzip`；`/api/v1/archive*` 在 DuckDB 派生读模型（`.cache/readmodel`，`meta.read_model.engine="duckdb"`）与当前归档指纹一致时走 SQL 路径，否则自动回退 JSONL 视图（详见 [HTTP API](http-api.md) 与 `docs/query-efficiency-cache-strategy.md` §10）。

## 快速开始

```powershell
# 1. 启动只读数据 API（默认 127.0.0.1:8787；仅回环地址）
npm run api

# 2. 另开终端调用
curl.exe "http://127.0.0.1:8787/api/v1/health"
curl.exe "http://127.0.0.1:8787/api/v1/catalog"
curl.exe "http://127.0.0.1:8787/api/v1/archive/quote?latest=true&limit=5"
curl.exe "http://127.0.0.1:8787/api/v1/provider/quote?code=sh600519&limit=5"
curl.exe "http://127.0.0.1:8787/api/v1/sources"
curl.exe "http://127.0.0.1:8787/api/v1/data-dictionary"
```

MCP stdio 客户端配置（字段名因客户端而异）：

```json
{
  "mcpServers": {
    "academic-research-data": {
      "command": "node",
      "args": ["D:\\academic-research\\mcp\\server.js", "--data-dir", "D:\\academic-research\\data"]
    }
  }
}
```

## 数据语义

- **数据状态**：已配置 `synthetic`、`AKShare`、`World Bank WDI`（`macro`）、`BIS`（`macro`）、`ECB`（`macro`）、`Eurostat`（`macro`）、`OECD`（`macro`）与 `Bank of England`（`macro`）；正式归档包含 synthetic、AKShare、World Bank、BIS、ECB、Eurostat、OECD 与 Bank of England 真实记录（AKShare 覆盖 quote/kline/finance/sector/lhb/news/macro/tradeCalendar/technical/shareholderCount/topShareholders/dividend/suspension/indexConstituent/buyback/blockTrade/limitUp/brokenBoard/restrictedRelease/ipoReview/lhbAgency/lhbActiveSeats/lhbSeats/lhbSeatRank/researchReport/chinaBondYield/chinaUsYield/lhbStockStats/lhbTraderStats/announcement/limitDown/strongPool/previousLimitUp/companyProfile/businessComposition/etfSpot/convertibleBond/convertibleBondTerms/shareCapital/valuation/controllerHoldings/aShareSpot/conceptSummary/boardIndex/earningsForecast/disclosureSchedule/earningsExpress/earningsReport/equityPledge/equityPledgeDetail/managementHoldings/managementHoldingsBse/managementHoldingsThs/institutionalResearch/institutionalResearchDetail/marginTrading/marginSummary/northboundFlow/southboundFlow/northboundHoldings/northboundHoldingsDetail/etfShares/indexWeights/newIpo/southboundStockStats/marketActivity/highLowStats/marketValuation/marketPb/indexPe/indexPb/marketDividendYield/institutionRatings/profitForecast/profitForecastNet/esgRating/fundHoldings/fundHoldingsDetail/buffettIndex/equityBondSpread；fundFlow/hot 仍因 push2 限流待补齐（已加限流冷却））。数据 API 本身不发起外部网络取数；聚合由 CLI/后台受控执行。
- **归档语义**：`data/` 为 append-only JSONL；同一 `source+key` 可有多条快照。HTTP/MCP 的 `archive` 查询默认 `latest=true`（同一 `source+key` 只返回最新快照）；传 `latest=false` 返回全部追加快照。
- **来源字段**：每条记录带 `source / authorization / data_status`；新写入结构 v2 还带 `authorization_ref / batch_id / params / schema_version`。历史 legacy 记录可能缺省这些字段，API 按原样返回，不伪造。
- **多源冲突**：同一 `key` 多来源值不一致时由聚合器写入 `conflicts`；API 不做静默覆盖。
- **provider 取数**：`/api/v1/provider/{capability}` 当前仍直接调用 `synthetic` 样例 provider，每次请求重新取数、不读取归档；AKShare 数据通过聚合写入归档后由归档查询端点读取。

## 安全边界

- **仅回环**：服务只允许绑定 `127.0.0.1` / `localhost` / `::1`；传入其他地址会被拒绝。
- **鉴权**：统一 API Key 通过 `X-API-Key: <key>` 或 `Authorization: Bearer <key>` 携带；8787 CLI（`node api/server.js` / `npm run api`）默认开启强制校验（仅 `--no-require-key` 或 `ACADEMIC_DATA_REQUIRE_KEY=0` 可关闭，供本地开发）。旧静态 `ACADEMIC_DATA_API_TOKEN` / `--token` 仍受支持且可与统一 key 并存。`/api/v1/health`、`/api/v1/openapi.json` 公开。key 明文只在 8766 生成时显示一次；8787 不保存明文、日志不记录凭据。
- **只读**：没有聚合、写入、删除、修复接口；MCP 工具全部标记 `readOnlyHint=true`。
- **调用日志**：HTTP/MCP 调用默认写入 `logs/api_calls.jsonl`（可用 `--call-log <file>` 指定，或 `--no-call-log` 关闭）；仅记录传输、请求路径/工具、状态、耗时、错误码与来源地址，不记录 Authorization/Cookie/token。该日志不属于 `data/` 归档，可在后台「日志」查看。
- **Origin/浏览器**：不开启 CORS；带非回环 `Origin` 的请求返回 403。
- **无会员/管理功能**：管理后台仍是独立的 `admin/server.js`（密码登录 + CSRF + CSP），与本数据 API 分离。

## 文档索引

- [HTTP API 详细说明](http-api.md)
- [MCP 详细说明（stdio + Streamable HTTP）](mcp.md)
- [外部系统接入指南（客户端示例、错误处理、自检清单）](external-integration.md)
- [统一 API Key 体系（8766 后台 + 8787 数据 API）](admin-access-keys.md)
- [历史 / 实时查询并发策略与本地下载](concurrency-strategy.md)
- [数据查询效率优化与缓存策略（大并发 + 历史持久化汇总）](../query-efficiency-cache-strategy.md)
- [OpenAPI 3.1 规范（机器可读）](openapi.json)
- [数据能力参考（自动生成）](capabilities.md)
- 数据架构与质量规则：[../data-architecture.md](../data-architecture.md)
- 后台信息架构：[../information-architecture.md](../information-architecture.md)

## 生成与校验

`docs/api/openapi.json` 与 `docs/api/capabilities.md` 由代码生成，请勿手改：

```powershell
npm run api:docs         # 重新生成
npm run api:docs:check   # 只校验是否与代码一致（不一致 exit 1）
```
