# 腾讯个股资金流备援端点 · 用户确认记录

- 记录日期：2026-12-24
- 决策依据：用户 2026-12-23 在本会话 `ask_user_question` 的 `super_large_net` 问题中授权「允许评估其他公开来源」。评估结果：东方财富 push2 批量接口在反复限流后仍不可用；腾讯 `proxy.finance.qq.com/cgi/cgi-bin/fundflow/hsfundtab` 的 `todayFundFlow` 可稳定返回 `mainNetIn/mainInRate/superFlow`（单只约 0.37s）。将其作为 `fundFlowBatch` 的 **备援 Provider**（`tencent_fundflow`），仅在东方财富失败时启用，且仅限单次 ≤60 个代码（DSH 主表请求范围）。
- 适用端点：`https://proxy.finance.qq.com/cgi/cgi-bin/fundflow/hsfundtab`，固定查询 `code=<sh/sz+bj? 仅沪深>`、`type=historyFundFlow,todayFundFlow,fiveDayFundFlow`、`klineNeedDay=1`（带 `Referer: https://gu.qq.com/`）。
- 口径差异（必须显式标注）：腾讯 `superFlow` 与东方财富 f66 的「超大单」分档不同（腾讯文档口径：成交金额 ≥20 万元或 ≥6 万股归为主力=超大单+大单；实测 2026-12-23 600519：腾讯 superFlow=84,834,814 元、东财 f66=-2,191,728 元）。因此所有备援行写 `flow_source="tencent"`，DSH 行 `flowSrc="tencent"`（界面标注「腾 / 腾讯口径，与东财不可比」），不冒充东财口径，不静默混用。
- 范围与边界：仅本人非商业学术研究、本地缓存、不公开不再分发；不宣称腾讯/交易所/官方授权或开放许可；仅按 DSH 请求的少量代码逐只取数（并发 4、每批 ≤60、超时不重试放大）；此为用户确认记录，不是腾讯许可原文。
- 声明：仅为学术研究数据整理，不构成投资建议。
