# a-stock-data 代码许可与数据条款评估

- 状态：**代码已安装；数据源未授权、未启用**。
- 本项目位置：`vendor/a-stock-data/`（固定上游 commit `e48df42f8ca9fdd1096016f12d1e2db3e1caf2c1`，V3.11.2）。
- 评估日期：2026-12-21（Asia/Shanghai）。
- `config/data_sources.json`：**未登记**该源，无 `enabled` / `authorization` 字段。

## 1. 代码许可

- 上游仓库：`https://github.com/simonlin1212/a-stock-data`
- 仓库 LICENSE：Apache License 2.0，Copyright 2026 Simon Lin（GitHub API 的 `license.spdx_id` 也为 `Apache-2.0`）。
- 原文已保存到 `licenses/a-stock-data/LICENSE.md`，并保留在 `vendor/a-stock-data/LICENSE`。
- Apache-2.0 允许复制、修改、分发代码，但**只覆盖代码**，不覆盖该工具访问的底层数据。

## 2. 数据条款状态

上游 README 自述为「A 股全栈数据工具包 …… 37 个数据源 …… 零鉴权（iwencai 除外）」，并明确「本项目仅提供数据获取工具，不构成任何投资建议」；README 与 LICENSE 均未给出底层数据允许程序化访问、本地缓存、归档或再分发的开放许可。

上游汇聚的主要来源与本项目许可状态高度重叠，且多家已明确为待授权或禁止自动抓取：

- 腾讯财经：`licenses/tencent_finance/TERMS.md` 结论为待授权；相关协议明确禁止爬虫、机器人、自动化程序抓取/复制。
- 东方财富、新浪财经、同花顺、巨潮、上交所、深交所：本项目已登记为待授权（见对应 `licenses/*/TERMS.md`），代码许可不改变其数据条款。
- BaoStock：已有 `licenses/baostock/TERMS.md` 允许项目在严格串行、每日预算、本人非商业研究范围内使用官方 SDK；该范围**不自动扩展到** a-stock-data 的其它上游来源。
- AKShare：已有 `licenses/akshare/LICENSE.md` 仅覆盖 AKShare 自身渠道及项目确认的范围，不自动覆盖 a-stock-data 的直连端点。

因此，**不得**把本文件或 `licenses/a-stock-data/LICENSE.md` 填作 `open-licensed` Provider 的 `authorizationRef`。

## 3. 结论与解锁条件

**保持不启用、不联网取数、不入库。** 当前只完成代码安装、依赖隔离与离线测试验证；未实现 Provider、未改数据源配置与归档。

**2026-12-21 用户决定：仅保留离线参考（不接入数据源）。** 因此本项目当前不推进 Provider 实现，不以 a-stock-data 作为取数通道；后续如改变决定，仍须先满足下列解锁条件。

解锁条件（满足其一，并由用户确认覆盖范围）：

1. 对 a-stock-data 实际拟使用的每一个上游数据源，取得可核对的开放许可或书面授权，保存到对应 `licenses/<source-id>/`，并按项目流程实现、测试 Provider；
2. 仅使用本项目已完成授权的渠道（例如 BaoStock 官方 SDK）时，先评估该渠道已有许可是否覆盖新增字段/用途，并复用项目受控 bridge（串行、预算、黑名单保护），不得借 a-stock-data 绕过限流；
3. 用户明确决定仅保留本工具作为离线代码/研究参考，不接入任何数据源。

依据项目红线，不得通过安装工具的方式绕过对未授权站点的访问控制、验证码或限流。
