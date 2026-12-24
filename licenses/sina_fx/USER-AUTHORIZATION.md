# Sina hq FX 端点 · 用户授权确认记录（sina_fx）

- 日期：2026-12-20（R72）
- 方式：`ask_user_question`（问题 id `fx_sina_wrapper_ok`）；用户选中选项：
  **「允许：把 Sina hq FX 端点注册为 academic 新 provider（用户确认）」**
- 适用端点：`https://hq.sinajs.cn/list=fx_susdcnh,fx_susdcny`（新浪财经外汇实时报价；与 D:\dsh `/api/fx` 原链路同一上游）
- 使用范围（用户确认）：仅本人非商业学术研究使用；允许本项目在 academic 服务中统一取数、本地缓存/归档；不公开、不再分发；不宣称交易所或官方授权。
- 本文件是**用户确认记录**，不是新浪的第三方许可原文；`config/data_sources.json` 中 `sina_fx.authorization="open-licensed"` 的 `authorization_ref` 指向本文件。
- 变更限制：仅新增 `fxSpot` 能力（USD/CNH、USD/CNY 的 time/price/prev/chg/pct）；不得扩展到其他新浪端点或用例，除非用户另行确认。
- 仅为学术研究数据整理，不构成投资建议。
