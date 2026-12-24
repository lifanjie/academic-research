# 东方财富分钟资金流端点 · 用户确认记录

- 记录日期：2026-12-23
- 决策方式：用户在本会话 `ask_user_question` 的 `minute_flow_source` 问题中选择「授权新增东财分钟资金流桥接（推荐）」
- 适用端点：`https://push2.eastmoney.com/api/qt/stock/fflow/kline/get`，查询参数固定 `klt=1`（以及 `lmt=0`、`secid`、`fields1=f1,f2,f3,f7`、`fields2=f51,f52,f53,f54,f55,f56,f57`）
- 用途：仅本人非商业学术研究；供 academic-research 服务内部封装、统一缓存/限流后，由本机 DSH（8008）只读调用
- 范围与边界：
  - 仅本地缓存/归档，不公开、不转售、不再分发原始数据；
  - 不宣称东方财富或交易所官方授权、赞助或认可；
  - 统一经由 `scripts/akshare_bridge.py` 白名单 action `fund_flow_minute` 访问，沿用 `src/akshare_bridge.js` 的串行、最小间隔与东方财富限流冷却，不重试、不更换 IP、不绕过访问控制；
  - 该记录是用户确认记录，不是东方财富的许可原文；若后续条款或用途变化，应停止使用并重新确认。
- 关联：`licenses/akshare/LICENSE.md` 记录了用户 2026-12-16 对 AKShare 底层数据仅用于本人非商业学术研究的范围确认；本端点不由已安装 AKShare 包直接封装（AKShare 1.20.81 未提供分钟资金流函数），因此单列本确认记录。
- 声明：仅为学术研究数据整理，不构成投资建议。
