# 新浪财经美股实时报价端点 · 用户确认记录

- 记录日期：2026-12-23
- 决策方式：用户在本会话 `ask_user_question` 的 `overseas_quote_source` 问题中选择「授权新增 sina_us 实时报价 Provider（推荐）」
- 适用端点：`https://hq.sinajs.cn/list=gb_<symbol>`（带 Referer `https://finance.sina.com.cn/`；美股指数使用 `gb_$dji`、`gb_ixic`、`gb_$inx`、`gb_ndx`）
- 用途：仅本人非商业学术研究；新增 `sina_us` Provider 与 `usSpot` 能力，供 academic-research 服务内部封装、统一缓存/限流后，由本机 DSH（8008）只读调用；替代 DSH `/api/us` 对相同上游的直接抓取。
- 范围与边界：
  - 仅本地缓存/归档，不公开、不转售、不再分发原始数据；
  - 不宣称新浪财经、交易所或任何指数编制方官方授权、赞助或认可；该记录是用户确认记录，不是第三方许可原文；
  - 批量查询仅限 DSH 观察清单所需代码，单次最多 250 个；通过 `src/sina_us_provider.js` 受控访问，超时/失败不重试放大；
  - 页面显示「新浪」来源与延迟风险由使用方自行核对；不构成投资建议。
- 关联：同类做法见 `licenses/sina_fx/USER-AUTHORIZATION.md`（用户 2026-12-20 确认新浪 hq 外汇端点）。
- 声明：仅为学术研究数据整理，不构成投资建议。
