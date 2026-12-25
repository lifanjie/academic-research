# 量化湖 ETF / 指数参考数据集（2026-12-25，Round 5）

> 目标：把 A3 新增及已有 ETF/指数开放许可能力纳入不可变量化湖，支撑个人量化本地 SQL 分析；不改写原始归档、不发布生产、不 `git push`。
> 仅为学术研究数据整理，不构成投资建议；ETF 折溢价/权重为研究口径，不构成交易建议。

## 1. 新增数据集（11 个数据集）

| 数据集 | 来源（只读 archive） | 主键 | 说明 |
|---|---|---|---|
| `etf_daily` | `etfKlineHistory` + 同 `code+date` 的 `etfNavHistory` | code,trade_date,source | OHLCV/成交额（份/元）；`unit_nav`、`accumulated_nav`（源值）、`daily_return_pct`（源值 %）按同日左连接；`premium_discount_pct = (close/unit_nav - 1) × 100`，仅同日有净值时计算（保留 6 位） |
| `etf_holdings` | `etfHoldingsDetail`（腾讯 PCF 申赎篮子估值） | code,snapshot_date,security_code,market_code,source | snapshot_date 取归档观测日 `archived_at` 日期（不是官方持仓报告日）；不是基金定期报告持仓；若上游 limit 截断，权重合计只是样本权重 |
| `index_daily` | `indexKline`（新浪指数历史日线） | index_code,trade_date,source | OHLC/volume；无成交额，volume 保留源单位未核实 |

- 代码：`src/quant_lake.js` 增加 3 个 schema 与 `collectFromArchive` 分支；`tools/quant_sync.js` 默认 archive 数据集列表扩为 9 个（含上述 3 个）；新增 1 项测试 `test/quant_lake.test.js`（同日净值合并/折溢价 1.75% 样例、持仓与指数行、build+SQL+verify）。
- 没有修改 catalog/provider；不改变已有能力契约与 API 输出。

## 2. 真实样本与同步结果

- 先刷新同源 ETF 日线以与净值日期重叠：临时探针 10 行通过后，经受控 `runAggregate` 归档 `etfKlineHistory`（akshare，`{code:"sh510300", limit:10}`）**10 行**（证据 `reports/evidence/etf-bars-refresh-20261225.json`）。
- 归档现状（`check --json`）：ok=true、errors 0、warnings 2,722；**123 能力 / 152 文件 / 30,835 条**；v2 30,782 / legacy 53。
- `quant_sync run --from archive`：新增/更新 3 个数据集（旧数据集 unchanged）：
  - `etf_daily`：**55 行**，v0001-e49f2c41；sh510300 2026-10-09~2026-12-24，其中 **5 天**有同日净值与折溢价；
  - `etf_holdings`：**10 行**，v0001-3f5c0411；sh510300，snapshot_date=2026-12-25（top10 样本，权重合计 21.7527%，非完整篮子）；
  - `index_daily`：**5 行**，v0001-c7491885；sh000300 2026-12-18~2026-12-24。
- 实查折溢价（仅 5 天同日净值样本）：2026-12-18 close=4.078/unit_nav=4.0694 → **+0.211333%**；2026-12-21 → **-0.03197%**；2026-12-22 → **-0.069396%**；2026-12-23 → **-0.104811%**；2026-12-24 close=4.006/unit_nav=4.0073 → **-0.032441%**。
- `quant_build`：快照 `snap-20261225-072049925-c7491885`，物化 `quant-24eb04799474-v1.duckdb`（**3,420,160 B**），11 数据集；`quant_verify` PASS errors=0。
- 证据：`reports/evidence/quant-lake-etf-sync-20261225.json`、`reports/evidence/quant-lake-etf-build-20261225.json`。

## 3. 读模型与门禁

- 归档新增 10 条后 `read_model.js build` 真实增量刷新：`write_mode=incremental`，rows **30,835**，size **44,576,768 B**，build_ms **1,239**，文件 `readmodel-3b53c8b76fb509f2-v3.duckdb`；`read_model.js verify` → **PASS checked=380 failures=0 fallbacks=0**（约 4.0 s）。
- 量化湖 `fundamentals_pit` 仍 219/219 有公告日，既有 8 数据集未受影响。
- 最终测试/文档门禁见 §4（本轮最终运行）。

## 4. 最终门禁记录

- `npm test -- --test-reporter=dot`：exit 0，**541 通过 / 0 失败 / 0 跳过**（约 6.0 s；540 + ETF/index lake collector 1）。
- `api:docs:check`、`data:docs:check`、`docs:coverage:check`：全部 exit 0。
- `node tools/academic_data_ops.js check --json`：ok=true、errors 0、warnings 2,722、30,835 条 / 152 文件 / 123 能力 / v2 30,782 / legacy 53。
- `node tools/quant_verify.js --lake-dir data-lake`：exit 0，PASS errors=0（快照 `snap-20261225-072049925-c7491885`）。
- `git diff --check`：exit 0。

## 5. 后续

1. derived 字段补齐：ETF 规模变化/折溢价多源校验、LHB 统计、finance FCFE/FCFF、macro FormerValue 等；逐项在覆盖台账登记 `derived` 并测试。
2. A4：7 个无真实源能力的候选/派生评估与免 Key 公开源许可矩阵。
3. 独立性能压测；生产发布与 `data-lake/` 同步/备份另行请示。
