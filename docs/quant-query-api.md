# 本地量化字段化查询接口

> 适用于 `POST /api/v1/quant`、MCP 同名工具与本机 `src/quant_query_service.js`。只读本地已发布快照，不访问上游、不写归档或湖泊。仅为学术研究数据整理，不构成投资建议。

## 1. 调用契约

请求固定为 `{ "tool": "...", "args": {...} }`。成功与失败都带 `ok/endpoint/tier/source/data/evidence/meta`；失败另有 `error.code/message`。HTTP 对参数错误返回 400、未构建/过期快照 410、队列繁忙或超时 503；是否成功以 `ok` 和 HTTP 状态共同判断。

### quant_status

`args = { "snapshot_id": "可选；不传为当前快照", "details": true }`。`details=true` 时读取已构建快照的每表实际 `MIN/MAX` 日期与行数（按快照缓存）；`coverage_entries` 是已发布请求覆盖摘要，不等于完整交易所历史。

### quant_query

`args` 字段：

| 参数 | 说明 |
|---|---|
| `dataset` | 必填，`quant_lake.DATASETS` 白名单（如 `bars_daily_raw`、`adj_factors`、`trade_calendar`、`instruments_history`、`fund_flow_daily`） |
| `fields` | 字段名数组或逗号字符串；必须在数据集列白名单内，最多 64 个；省略返回全部契约列 |
| `codes` / `code` | 证券代码数组或逗号字符串，最多 200 个；只适用于有 `code` 列的数据集 |
| `where` | 最多 20 个 `{field, op, value}`；`op` 支持 `= != > >= < <= in not in`；`value=null` 配合 `=/!=` 表示 IS NULL/IS NOT NULL；全部值参数绑定 |
| `date_from` / `date_to` | `YYYY-MM-DD`，只约束数据集的日期列；闭区间 |
| `order_by` | 字符串/数组，如 `"trade_date:desc,code:asc"`；字段必须在白名单内，自动追加主键作为确定性次序；最多 8 项 |
| `limit` | 1–1000，默认 100 |
| `cursor` | 上一页 `meta.next_cursor`；绑定快照、查询哈希和 offset；有固定快照时 offset 分页稳定 |
| `snapshot_id` | 固定读模型快照；不传时把请求开始时 `current.json` 的 ID 写入证据。游标跨快照会明确拒绝 |
| `adjust` | `bars_daily_raw` 专用：`raw`（默认，`adjust='none'` 事实）、`hfq`、`qfq`。复权为同快照因子推导，缺少匹配因子的行不返回；qfq 以该快照每只证券最后一个 hfq 因子为锚 |

不使用 SQL 字符串拼接客户端值；`fields/where/order_by` 的标识符先经契约列白名单校验，再引用为标识符。HTTP/MCP 不接受原始 SQL，原始 SQL 仍只在本机 CLI 经 `validateQuantSql`。

### quant_batch_query

`args = { "queries": [quant_query args...], "concurrency": 1..8, "snapshot_id": "可选" }`，一次 1–20 项；每项独立成功/失败，顺序与输入一致。并发受同一进程连接池与有界队列约束，不会发上游请求。

`quant_fetch` 保留兼容入口，实际走 `quant_query`；原有 dataset/limit 调用继续可用，不再绕过字段与行数白名单。

## 2. 结果与复算

- `evidence.snapshot_id/query_hash/as_of/data_status/formula_versions` 标识数据快照与查询；`meta.columns[].type/unit` 和 `meta.units` 标明单位，未知为 null。
- `meta.returned/limit/offset/truncated/next_cursor` 给出分页边界。`ok=true,data=[]` 是合法空结果，不等于上游故障；判断历史是否加载看 `quant_status` 的 `datasets.rows/coverage_entries` 与 `evidence.as_of`，不能把空数组当“无数据”或“服务坏”。
- `quant_factor/quant_screen/quant_backtest/quant_validate/quant_research` 仍在本地快照上运行；`quant_screen` 的 bars/valuation/events 下推到 800 天窗口并按代码过滤，fundamentals 仍按公告日过滤；不把全市场全历史整表搬入 Node。
- 成功的外层契约来自 `quant_envelope.js`；`dataset_versions`/`snapshot_id` 与 `query_hash` 共同用于核对结果属于哪份快照。

## 3. 并发与安全

- 每个 API/MCP worker 默认 4 条只读 DuckDB 连接（`ACADEMIC_QUANT_POOL_SIZE`，1–16）；等待上限 2 秒（`ACADEMIC_QUANT_QUEUE_TIMEOUT_MS`），单查询上限 5 秒（`ACADEMIC_QUANT_QUERY_TIMEOUT_MS`），超时调用连接 `interrupt`。满载返回 `QUANT_BUSY`/`QUERY_TIMEOUT`，不回落上游。
- 池按快照文件分离，最多保留 3 个快照池（无在用连接时可回收）；旧 DuckDB 文件和 `snapshots/<id>.json` 不自动删除，正在分页或读取旧快照的请求不受新构建影响。
- 路由仍经过现有 API Key、速率、日额度、JSON/大小限制；查询不接受任意 SQL、DDL、DML、文件读取或外部访问（连接设置 `enable_external_access=false`，同时列名白名单与绑定参数）。
- 并发验收脚本：`node tools/quant_loadtest.js --lake-dir data-lake --clients 64 --duration 15 --p95-ms 1000 --json`。它只访问回环 HTTP，报告 p50/p95/p99、错误与快照集合；吞吐和延迟是本机实测值，不是 SLA。

## 4. 边界

- 这是本地历史读取层，不是实时行情、自动交易或投资建议服务；当日/盘中数据仍由实时网关按原策略处理，不回写历史日线。
- 只服务开放许可湖泊；专业版 Key 只做字段核对，不进入该服务或任何本地数据文件。

### 请求级分页租约
meta.next_cursor 现在携带短期分页租约。每次成功续页都会换发同一租约的过期时间，租约只保护对应快照连接池在请求间不被回收，不跨请求持有 DuckDB 连接。后续请求会优先使用 cursor 内的 snapshot_id，不需要重复传 snapshot_id。租约过期后返回 SNAPSHOT_EXPIRED，客户端应从第一页重新查询。没有下一页时租约立即释放。旧版无租约 cursor 仍按原有快照校验规则兼容。
