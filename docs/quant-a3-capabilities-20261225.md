# A3：新增指数日线、ETF 净值历史与申赎篮子明细能力（2026-12-25，Round 4）

> 目标：按已批准方案新增 `indexKline`、`etfHoldingsDetail`、`etfNavHistory` 三个能力，并同步 catalog / synthetic / AKShare provider / bridge / 策略测试 / 文档。
> 仅使用已有开放许可 AKShare 源（新浪指数、天天基金净值、腾讯申赎篮子估值）；不新增外部源、不绕过限流；未发布生产、未 `git push`。
> 仅为学术研究数据整理，不构成投资建议。

## 1. 新能力与字段口径

| 能力 | 底层来源 / bridge action | 字段 | 口径与限制 |
|---|---|---|---|
| `indexKline` | AKShare `index_zh_daily_sina`；新 action `index_kline_sina` | `time, open, high, low, close, volume`（默认 `code=sh000300, limit=60`，按 time 升序最近 limit 条） | 新浪指数历史日线；源无成交额，`volume` 保留源单位未核实；指数无复权；非交易所官方授权数据 |
| `etfNavHistory` | AKShare `fund_open_fund_info_em`（天天基金 pingzhongdata，非实时）；新 action `etf_nav_history` | `date, unit_nav, accumulated_nav, daily_return_pct`（默认 `code=sh510300, limit=60`，按 date 升序最近 limit 条） | 单位净值/累计净值来自源；日增长率为源值（%）；净值披露可能滞后交易日 |
| `etfHoldingsDetail` | AKShare `fund_etf_holdings_tx`；复用已有 action `etf_holdings_tx` | `code, security_code, security_name, market_code, quantity, latest_price, currency, fx_rate, market_value, valuation_method, weight_pct`（默认 `code=sh510300, limit=300`，按 weight_pct 降序） | **是交易所 PCF 申赎篮子的最新价/汇率估算市值，不是基金定期报告持仓**；含现金替代行；口径/时点需核对 |

- 代码改动：
  - `src/catalog.js`：新增 3 个能力契约（能力总数 127→**130**；字段/主键/默认参数/分区规则）。
  - `src/akshare_provider.js`：`CAPABILITIES` 追加 3 项；新增字段常量与 `_fetchIndexKline` / `_fetchEtfNavHistory` / `_fetchEtfHoldingsDetail`；抽出 `_etfHoldingsTxRows` 供 Summary/Detail 共用（Summary 输出不变）。
  - `scripts/akshare_bridge.py`：新增 `INDEX_KLINE_SINA_ACTION` / `ETF_NAV_HISTORY_ACTION` 及白名单、`call_index_kline_sina` / `call_etf_nav_history`、分发分支；补 `import re`（初次探针发现 `NameError: re`，修复后重测通过）。
  - `src/synthetic_provider.js`：capabilities 按 catalog 顺序追加 3 项；新增合成样例分支（`data_status=sample`）。
  - 测试：`test/provider.test.js` 增补 synthetic 样例调用；`test/catalog.test.js` 等预期能力数更新为 130；`test/akshare.test.js` 新增 1 项 mock bridge 映射测试（540 项通过）。
- 文档再生：`npm run api:docs`、`npm run data:docs`、`npm run docs:coverage` 已执行；覆盖台账口径不变（91 端点 / 1,367 字段；mapped 932 / derived 132 / candidate 194 / unavailable 8 / platform 101）。

## 2. 真实探针与归档（受控 `runAggregate`）

1. 第一次临时探针（`reports/evidence/a3-probe-20261225.json`）：`indexKline`、`etfNavHistory` 失败（`NameError: name 're' is not defined`，rows 0；`etfHoldingsDetail` 成功 10 行）；修复 `import re` 后不再重试失败项以外的绕过动作。
2. 修复后临时探针（`reports/evidence/a3-probe2-20261225.json`）：`indexKline` 5 行（1.6 s）、`etfNavHistory` 5 行（1.8 s）全部成功。
3. 正式归档（`reports/evidence/a3-real-archive-20261225.json`，逐个 1.2 s 间隔，临时探针先通过才写 `data/`）：
   - `indexKline`：5 行（sh000300，最近 5 条，首条样例 `time=2026-12-18 close=3990.696 volume=13970015900`）；
   - `etfNavHistory`：5 行（sh510300，最近 5 条，首条样例 `date=2026-12-18 unit_nav=4.0694 accumulated_nav=1.836 daily_return_pct=0.02`）；
   - `etfHoldingsDetail`：10 行（sh510300，按权重前 10；首条样例 `security_code=600519 quantity=100 latest_price=1531.49 market_value=153149 weight_pct=4.3110446786`）。
   - 合计新增 **20 条**真实 open-licensed 归档；全部带 `authorization_ref`，未手改 `data/`。

## 3. 归档 / 读模型 / 测试结果

- `check --json`：ok=true、errors 0、warnings 2,722；**123 能力 / 151 文件 / 30,825 条**；v2 30,772 / legacy 53；缺失仍有 7 个无真实源能力（`bigOrderQueue,bigOrderSplit,marketMood,newHigh,limitReason,tailChase,northboundSector`）。
- `read_model.js build`：因 catalog 新增能力，增量前提不满足，按设计自动回退 **full** 重建；rows **30,825**，size **32,518,144 B**，build_ms **1,378**，文件 `readmodel-4785c47bf8a794bd-v3.duckdb`。
- `read_model.js verify`：**PASS checked=380 failures=0 fallbacks=0**（新增 3 个能力使校验查询数 371→380，约 3.8 s）。
- `npm test -- --test-reporter=dot`：exit 0，**540 通过 / 0 失败 / 0 跳过**（539 + A3 映射测试 1）；synthetic 契约 130/130。
- 量化湖未变（8 数据集，`fundamentals_pit` 219/219 PIT）：`node tools/quant_verify.js --lake-dir data-lake` 仍 PASS（snapshot `snap-20261225-065724276-3b0763f8`）；`quant_sync` 在 catalog 升级后可继续复用 active 版本（未执行新能力入湖，`etf_nav`/`etf_daily` 数据集留待后续）。
- 证据：`reports/evidence/readmodel-after-a3-20261225.json`、`reports/evidence/readmodel-verify-after-a3-20261225.txt`。

## 4. 后续（仍在已批准方案内）

1. 将 `etfNavHistory`/`etfKlineHistory`/`etfSize`/`etfHoldingsDetail`/`etfPcf` 纳入量化湖 `etf_daily`/`etf_holdings`/`etf_nav` 参考数据集（定义单位、除权/拆分、时点口径）。
2. derive 字段补齐：ETF 均值/规模变化/折溢价、LHB 胜率/席位聚合、finance FCFE/FCFF、macro FormerValue 等（逐项先定义公式、进入覆盖台账 `derived` 并加测试）。
3. A4：7 个缺失能力的候选/派生评估与免 Key 公开源许可矩阵；C4 独立性能压测；生产发布与 `data-lake/` 同步另行请示。
