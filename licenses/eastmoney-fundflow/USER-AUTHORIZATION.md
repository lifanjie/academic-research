# 东方财富批量资金流（f62/f184/f66）端点 · 用户确认记录

- 记录日期：2026-12-23
- 决策方式：用户在本会话 `ask_user_question` 的 `super_large_net` 问题中授权「允许评估其他公开来源」；随后评估确认使用东方财富 push2 批量报价资金流端点（DSH 原 `/api/ulist` 同源）替代会触发限流的 AKShare 全市场逐页排名调用。
- 适用端点：`https://push2.eastmoney.com/api/qt/ulist.np/get`，查询参数 `fltt=2`、`invt=2`、`secids`（最多 600 个/批）、`fields=f12,f14,f62,f184,f66`；仅供 `aShareSpot?enrich=dsh` 补充主力/超大单资金流字段，经 `scripts/akshare_bridge.py` 白名单 action `fund_flow_batch` 受控访问。
- 范围与边界：
  - 仅本人非商业学术研究；仅本地缓存/归档，不公开、不转售、不再分发；
  - 不宣称东方财富或交易所官方授权；该记录是用户确认记录，不是东方财富许可原文；
  - `src/akshare_bridge.js` 将 `fund_flow_batch` 纳入东方财富限流冷却范围；批量 600 个 secids/请求、批间 200ms、串行、不重试、不更换 IP、不绕过访问控制；失败时保留 null 并让主力字段退回腾讯同源口径（`flow_source=tencent`，`super_large_net=null`），不混用不同分档口径。
- 声明：仅为学术研究数据整理，不构成投资建议。
