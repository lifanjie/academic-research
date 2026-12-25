# 量化因子目录与方法论库

因子机器元数据位于 `config/quant_factors.json`，计算实现位于 `src/quant_factors.js`。本目录用于 Agent 发现因子定义、输入、公式、缺失处理和研究风险。因子值必须通过 `as_of` 过滤，不允许把未来数据带入历史截面。

## 因子目录

| ID | 领域 | 单位 | 公式摘要 | 缺失处理 | 研究用途 | 主要风险 |
|---|---|---|---|---|---|---|
| `momentum_5d` | price | percent | `(close_t / close_t-5 - 1) × 100` | 历史不足返回 null | 短周期趋势 | 交易成本、跳空和极端行情 |
| `momentum_20d` | price | percent | `(close_t / close_t-20 - 1) × 100` | 历史不足返回 null | 中短周期趋势 | 参数敏感、样本外衰减 |
| `volatility_20d` | risk | percent | 日收益标准差 × `sqrt(252)` | 历史不足返回 null | 风险筛选和仓位约束 | 年化假设、异常值 |
| `avg_volume_20d` | liquidity | source volume unit | 近 20 日成交量均值 | 历史不足返回 null | 流动性排序 | 源单位必须核对 |
| `turnover_rate_latest` | liquidity | percent | `as_of` 前最近换手率 | 无记录返回 null | 流动性上下文 | 流通股本口径变动 |
| `pe_ttm_latest` | valuation | source declared | `as_of` 前最近 PE(TTM) | 无记录返回 null | 估值筛选 | 负利润、指标名称差异 |
| `pb_latest` | valuation | source declared | `as_of` 前最近 PB | 无记录返回 null | 估值筛选 | 负净资产、会计口径 |
| `roe_latest_pit` | quality | source declared | 公告日不晚于 `as_of` 的最近 ROE | 非 PIT 记录排除 | 质量筛选 | 财报重述和行业差异 |
| `main_net_flow_latest` | flow | CNY | 最近资金流净额 | 无记录返回 null | 资金面上下文 | 来源字段异名和日内时点 |
| `event_risk_20d` | event | count | 近 20 日停牌/跌停/解禁事件数 | 无事件返回 0 | 风险过滤 | 事件覆盖不等于完整风险模型 |

## 方法论规则

1. **先定义假设**：写清 universe、`as_of`、持有期、调仓日、价格口径、费用和样本外区间。
2. **点时取数**：财务因子只使用 `announcement_date <= as_of` 的记录，公告日为空的记录排除。
3. **缺失值不填零**：缺失返回 null，筛选器必须显式指定 `drop_null` 或缺失分组。
4. **单位先核对**：成交量保留来源单位，金额统一为 CNY，百分比统一为数值百分比，不静默换算。
5. **因子值可复算**：结果记录 `formula_version`、`as_of`、输入数据集版本和 query hash。
6. **组合使用前去极值和标准化**：这些是策略层选择，不能隐藏在基础因子函数中。
7. **避免单因子结论**：至少报告基准、样本量、交易成本、样本外结果和失败原因。

## Agent 查询入口

```powershell
node tools/quant_factor_catalog.js --json
node tools/quant_factor_catalog.js --domain valuation --json
node tools/quant_factor_catalog.js --q momentum --json
```

计算入口：

```js
const { computeFactors } = require('./src/quant_factors');
const result = computeFactors({
  as_of: '2026-12-24',
  codes: ['sh600519'],
  bars_daily_raw: bars,
  valuation_daily: valuation,
  fundamentals_pit: fundamentals,
  events,
  factorNames: ['momentum_20d', 'pe_ttm_latest', 'roe_latest_pit']
});
```

输出遵循量化信封，包含 `ok`、`endpoint`、`tier`、`elapsed_ms`、`source`、`data` 和 `evidence`。因子结果仅用于学术研究数据整理，不构成投资建议。
