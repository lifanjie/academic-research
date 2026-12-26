# 本地归档补充（2026-12-26，目标轮 1）

> 仅为学术研究数据整理，不构成投资建议。本轮不发布生产、不 push、不修改其他 agent 的未提交改动。

## 1. 目标与非目标

- 目标：以已启用、open-licensed、有 `authorization_ref` 的现有 provider，通过受控 `aggregate` 补充 `data/` 中覆盖偏薄的能力（日历、K 线、ETF 档案/持仓集中度、公司简况、美股/外盘快照）。
- 非目标：不接入新源、不绕过限流、不换 IP、不伪造 7 个无真实源能力的记录、不手改 `data/`、不发布生产。

## 2. 改动文件

- 写入：`data/`（仅经 `tools/academic_data_ops.js aggregate`，append-only）
- 证据：`reports/evidence/archive-supplement-20261226.json`、`reports/evidence/archive-supplement-after-check-20261226.json`
- 文档：本文件（计划与结果）

## 3. 验收判据

- 每项来自已启用 open-licensed provider；新增记录 `authorization_ref` 存在，`schema_version=2`（或 provider 受控 legacy 但无错误）。
- `check --json`：`ok=true`、`errors=0`，记录数 > 基线 31,195，原有重复快照 WARN 非损坏。
- 读模型 `read_model.js build` 与 `verify` 通过。
- 失败项只记录错误，不重试绕过；遇限流信号立即停止后续项。

## 4. 验证命令

```powershell
node tools/academic_data_ops.js check --json
node tools/read_model.js build
node tools/read_model.js verify
```

## 5. 回滚

- 归档为 append-only；本轮不删除/不手改记录。若需回退，由用户确认范围后从写入前备份恢复 `data/`（本轮写入前先做目录备份到 `.cache/`），并保留证据。

## 6. 结果（2026-12-26 00:15 +08:00）

- 批次：26 个「临时目录探针 → 正式写入」项，**23 项写入成功、3 项失败未写入**，共新增 **1,464 条** open-licensed 记录；`data/` 记录数 **31,195 → 32,659**，文件 152 → 155，能力覆盖 123/130 不变（7 个无真实源能力仍未伪造）。
- 逐项证据：`reports/evidence/archive-supplement-20261226.json`（每项 params、probe/formal 行数、错误、batch_id）；汇总：`reports/evidence/archive-supplement-summary-20261226.json`。

| 能力 | 来源 | 新增行数 | 补充内容 |
|---|---|---:|---|
| `tradeCalendar` | akshare | 1,096 | 2024/2025/2026 三个完整年度（365/365/366） |
| `usSpot` | sina_us | 10 | usAAPL/MSFT/NVDA/GOOGL/AMZN/TSLA/META 与 usDJI/IXIC/INX |
| `futuresSpot` | akshare | 5 | hf_CL/GC/SI/HG/NG 等批量查询中源端实际返回的 5 个合约 |
| `etfProfile` | akshare | 6 | sh510500、sz159915、sh588000、sh512880、sh518880、sh510050 |
| `etfHoldingsSummary` | akshare | 2 | sz159915、sh588000 |
| `companyProfile` | akshare | 5 | sz000001、sh601318、sh600036、sz300750、sh688981 |
| `kline` | baostock | 200 | sz000001、sh601318 各 100 条日线（count 请求 120，源端/受控层返回 100） |
| `usKline` | akshare | 120 | MSFT、NVDA 各 60 条日线 |
| `etfSize` | akshare | 20 | 2026-12-25 规模前 20（仅上交所 ETF，估算口径） |
| **合计** | — | **1,464** | 全部为 open-licensed，无 synthetic 进入本轮 |

### 失败项（未重试、未绕过）

- `etfHoldingsSummary sh510500`：临时探针成功，正式写入时 `AKSHARE_CALL_FAILED`（`query.sse.com.cn` ReadTimeout 10s），未写入。
- `etfHoldingsSummary sh518880`：探针 `AKSHARE_CALL_FAILED`（`DataParsingError: 境外证券代码需要对应的行情来源`），源端不支持该标的的该汇总接口。
- `kline sh600036`（baostock）：探针 `BAOSTOCK_TIMEOUT`（bridge 超时 >90s），未写入；当日 BaoStock 预算计数未超限。

均为网络/源端数据问题，非限流信号；按规则不自动重试。

### 校验

- `node tools/academic_data_ops.js check`：exit 0，归档通过（155 文件 / 32,659 条），结构 v2 32,606 / legacy 53，errors=0，重复快照 WARN 2,741（append-only，非错误）；`data_status`：sample 168、open-licensed 32,491（+1,464）。
- `node tools/read_model.js build`：`reused file=readmodel-6b8ef43e1335f802-v3.duckdb rows=32659 caps=123/130 size=48771072`。
- `node tools/read_model.js verify`：`PASS checked=380 failures=0 fallbacks=0`（约 4.1s）。
- 写入前备份：`.cache/archive-backup-20261226-before-supplement`（未用于回滚，仅留证）。
- 证据：`reports/evidence/archive-supplement-after-check-20261226.json`、`reports/evidence/archive-supplement-readmodel-20261226.txt`。

### 下一步

- 剩余 7 个无真实 provider 的能力（`bigOrderQueue`、`bigOrderSplit`、`marketMood`、`newHigh`、`limitReason`、`tailChase`、`northboundSector`）仍缺真实开放许可源；如需继续补充，可在后续轮次对薄覆盖能力做小批量增量（遵守单源限流/预算与不重试原则），或评估本地派生（须标 derived，不冒充官方统计）。
