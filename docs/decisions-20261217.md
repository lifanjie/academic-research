# 用户决策记录与后续动作（2026-12-17）

针对第 16 轮报告的阻塞项，用户于 2026-12-17 给出三项决定；本文件记录决定、已执行的后续动作与边界，避免后续漂移。

## 决定 1：BaoStock —— 起草发给 baostock@163.com 的书面许可申请

- **用户决定**：由我起草书面许可申请，发给 BaoStock。
- **已执行**：起草 [baostock-permission-request.md](baostock-permission-request.md)（邮件草稿，含用途、数据范围、使用边界承诺、需对方明确的事项、联系方式占位符）。
- **尚未执行**：没有发送邮件（本环境无邮件发送能力；请用户填写 `[姓名]`、`[身份/机构]`、`[联系邮箱]` 后自行发送到 `baostock@163.com`）。未拿到书面答复前，`baostock` 仍保持 `enabled=false`、`authorization=null`。
- **拿到许可后**：保存对方书面许可/协议原文到 `licenses/baostock/`，在 `config/data_sources.json` 登记 `authorization=open-licensed`（或按许可实际条款标注）与 `authorization_ref`，再实现 Provider、小流量核对、加入 `source_policy.json`。

## 决定 2：候选独立库 —— 允许接入，允许本地缓存/归档、仅限非商业研究

- **用户决定**：对候选独立库（adata、efinance、easyquotation、qstock、mootdx 等）允许接入；允许本地缓存/归档；仅限非商业研究。
- **项目边界（仍需遵守）**：代码许可证不等于底层数据许可；接入前仍须逐个保存许可原文到 `licenses/<id>/`、在 `config/data_sources.json` 记录 `authorization_ref` 与用户确认的使用范围（仅非商业研究、本地缓存/归档、不再分发），并完成小流量真实核对与测试后才可 `enabled=true`；不绕过登录/验证码/限流；不得再分发原始数据。
- **本轮已做的接入前可行性核对（2026-12-17）**：
  - `efinance 0.5.9`（MIT）已安装；`ef.stock.get_quote_history('600519', beg='20261208', end='20261217', klt=101, fqt=1)` 报 `ConnectionError: HTTPSConnectionPool(host='push2his.eastmoney.com', ... RemoteDisconnected)`；直接请求 `push2his.eastmoney.com` 同样被远端断开 → **当前网络环境无法完成实时核对，暂不启用**（Provider 未实现）。
  - `adata 2.9.5`（Apache License）已安装；`adata.stock.market.get_market(stock_code='600519', start_date='2026-12-08', end_date='2026-12-17', k_type=1, adjust_type=1)` 返回 0 行/空列（内部走 `east_market`，即东方财富 push2his 同类端点）；尝试 `qq_market.get_market` / `sina_market.get_market` 未返回 DataFrame（None）→ **当前无法完成真实核对，暂不启用**。
  - `mootdx 0.11.7`（MIT）尝试安装：依赖将 `httpx` 降级到 0.25.2（与已安装 `mcp 1.26.0` 冲突）；`Quotes.factory(...)` 报 `ValueError: not enough values to unpack (expected 2, got 0)`，`python -m mootdx bestip` 写入了配置（`C:\Users\lifanjie\.mootdx\config.json`）但 kline 仍失败（通达信行情服务器不可达）→ **已卸载 mootdx 并把 httpx 恢复到 0.29.0**（`mcp 1.26.0` 可正常导入）；未启用。
  - `yfinance`、`tqsdk` 环境已存在，但在前期调研中分别标记为 `not_suitable` / `not_suitable_for_stock_backup`（A 股覆盖/条款/账户与品种不匹配）；其余候选（easyquotation、qstock、CNEquity、investpy、pywencai 等）本轮未安装/未做实时核对。
- **下一步（待网络可用或换环境后）**：优先复核 efinance / adata 的行情接口（或改试 easyquotation 的新浪/腾讯实时源是否可达），先保存许可原文与失败/成功证据，再做 Provider + 交叉校验；不把无法真实核对的数据源直接启用。

## 决定 3：指数成分统一以官方 `indexMembership` 为准

- **用户决定**：新浪名单与中证官网仅 216/300 重叠，研究用指数成分**统一以官方 `indexMembership` 为准**。
- **已执行**：
  - 在 [multi-source-status.md](multi-source-status.md) 的 `indexConstituent` 行与决策节标注：`indexMembership`（中证官网 `index_stock_cons_csindex`，已归档 300 条 2026-12-16 名单）是研究用成分的权威口径；`indexConstituent`（新浪 `index_stock_cons_sina`，含行情快照）仅作参考/快照用途，不再作为成分权威。
  - 策略与代码保持 `indexConstituent` 交叉校验如实返回 `consistent=false`（已知差异、显式暴露）；不删除该告警、不把新浪名单当权威；需要行情快照时仍可用 `indexConstituent`，需要官方成分/权重时用 `indexMembership` / `indexWeights`。

## 备注

- 本轮不写正式归档、不改 `data/`；只做文档、许可申请草稿、候选库安装/探测与清理。
- 学术研究数据整理，不构成投资建议。
