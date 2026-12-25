# 量化回测引擎

入口是 `src/quant_backtest.js`，命令行自检是 `node tools/quant_backtest.js --self-test --json`。引擎只读输入行情、信号和事件，不写 `data/` 或 `data-lake/`。

## 输入

- `bars`：至少包含 `code`、`trade_date`、`close`。成交量等字段可保留用于上层因子。
- `signals`：`code`、`trade_date`、`target_weight`，权重非负且同日合计不超过 1。
- `events`：事件 mart 行。停牌阻止交易，涨停阻止买入，跌停阻止卖出。
- `initial_cash`：正数，单位 CNY。
- `fees`：必须显式提供 `commission_rate`、`stamp_duty_rate`、`transfer_fee_rate`、`slippage_rate`。缺一项会返回 `BACKTEST_ERROR`，避免无意中忽略交易成本。

默认不允许融资。买入目标权重会为滑点、佣金和过户费预留现金。输出包含每日 NAV、现金、持仓、逐笔交易和累计收益、年化收益、波动率、夏普、最大回撤、换手率。

## 研究边界

回测结果只代表给定数据、信号、费用和约束下的历史计算。它不处理自动下单，也不构成收益预测或投资建议。进行正式研究前仍需 Q8 的样本外、前视偏差和样本量检查。
