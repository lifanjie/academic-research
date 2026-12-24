# 许可文件目录

本目录用于保存外部数据源的**许可条款/授权说明原文**，供 `open-licensed` Provider 的 `authorizationRef` 引用。

> 2026-12-24：按用户要求清理项目文中自我限制的用途/传播表述；第三方许可原文、署名、访问限制与用户对具体 Provider 的接入确认继续适用，项目不宣称获得超出上游条款的授权。

当前状态：已启用 `synthetic`、`akshare` 及多个用户确认/开放许可外部源（清单以 `config/data_sources.json` 为准）。

- `licenses/akshare/LICENSE.md`：已保存 AKShare MIT 代码许可与官方“数据仅用于学术研究、不可商用”声明（获取日期 2026-12-16）；用户确认接入、本地缓存/归档。AKShare Provider 已实现全部 79 个能力；AKShare 1.20.81；当前 `enabled=true`。
- `licenses/tushare/LICENSE.md`：保留 Tushare 历史许可记录；用户 2026-12-16 因收费贵决定排除 Tushare，配置为 `excluded=true`、`enabled=false`，不再要求 token。
- `licenses/a-stock-data/LICENSE.md` / `TERMS.md`：a-stock-data V3.11.2 的 Apache-2.0 **代码**许可原文与数据条款评估；代码已以项目目录按需读取方式安装到 `vendor/a-stock-data/`，数据源未授权、未登记、未启用。
- `licenses/eastmoney-minute/USER-AUTHORIZATION.md`：用户 2026-12-23 在本会话确认新增东财 push2 分钟资金流桥接（`klt=1`）；受控 action `fund_flow_minute`。
- `licenses/eastmoney-fundflow/USER-AUTHORIZATION.md`：用户 2026-12-23 允许评估其他公开来源后，采用东财 push2 批量 `ulist.np`（f62/f184/f66）替代逐页排名；受控 action `fund_flow_batch`；失败保持 null 且不混用分档口径。
- `licenses/sina_us/USER-AUTHORIZATION.md`：用户 2026-12-23 确认新增 `sina_us` Provider（新浪 hq `gb_*` 美股/美股指数实时报价）；非官方授权或开放许可。
- `licenses/tencent-fundflow/USER-AUTHORIZATION.md`：用户 2026-12-23 允许评估其他公开来源后，采用腾讯 `hsfundtab` 作为 `fundFlowBatch` 备援 Provider（`tencent_fundflow`，单次≤60 代码）；腾讯 `superFlow` 与东财 f66 分档不同，所有行 `flow_source=tencent`、DSH `flowSrc=tencent` 显式标注，不静默混用。
- `licenses/sina_fx/USER-AUTHORIZATION.md`：用户 2026-12-20 确认的新浪 hq 外汇报价 Provider（`fxSpot`）。
- 其他外部源仍无有效许可文件。用户 2026-12-21 决定排除所有需要申请/另行授权的外部数据源：`eastmoney`、`sina_finance`、`tencent_finance`、`nbs`、`pbc`、`sse`、`szse` 已标记 `excluded=true`、`enabled=false`、`authorization=null`（加上此前排除的 `tushare` 共 8 个）；仅使用免费公开数据源与已确认范围的开源/开放许可来源。

接入时建议结构：

```text
licenses/
└── <source-id>/
    ├── LICENSE.md      # 条款/授权原文，记录来源 URL、获取日期、允许用途与限制
    └── notes.md        # 可选：核对记录（不替代原文）
```

要求：

- 保存的是可核对的条款原文/授权说明，不得编造或改写以让门禁通过；
- 记录来源 URL、获取日期、适用主体、允许用途（程序化访问 / 本地缓存 / 归档 / 再分发）与限制；
- 必须先由用户或授权方确认覆盖本项目用途，再实现 Provider；
- 不把 API Key、密码或 Cookie 写进本目录。
