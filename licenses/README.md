# 许可文件目录

本目录用于保存外部数据源的**许可条款/授权说明原文**，供 `open-licensed` Provider 的 `authorizationRef` 引用。

当前状态：**已启用 `synthetic` 与 `akshare`**。

- `licenses/akshare/LICENSE.md`：已保存 AKShare MIT 代码许可与官方“数据仅用于学术研究、不可商用”声明（获取日期 2026-12-16）；用户确认仅本人学术研究、本地缓存/归档、不公开不再分发。AKShare Provider 已实现全部 79 个能力；AKShare 1.20.81；当前 `enabled=true`。
- `licenses/tushare/LICENSE.md`：保留 Tushare 历史许可记录；用户 2026-12-16 因收费贵决定排除 Tushare，配置为 `excluded=true`、`enabled=false`，不再要求 token。
- 其他外部源仍无有效许可文件，保持 `enabled=false`、`authorization=null`。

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
