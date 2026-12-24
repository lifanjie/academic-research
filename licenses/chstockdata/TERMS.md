# chstockdata（`chstockdata`）条款摘录与合规评估

- 状态：**待授权（未取得授权）**；本项目 `config/data_sources.json` 中**尚未登记该源**（无 `enabled` / `authorization` 字段）。本文件不是许可文件，仅记录公开条款原文摘录与合规评估，供用户/许可方决策。
- 候选来源：PyPI `chstockdata` 0.4.4（上传 2026-10-26T01:31:56）；PyPI 标注 Homepage `https://github.com/joycoding2000/chstockdata`
- 核验方法：PyPI JSON API（`https://pypi.org/pypi/chstockdata/json`）+ GitHub REST API
- 复核日期：2026-12-21（Asia/Shanghai）

## 0. 核验中发现的重要问题：仓库不可访问

- PyPI 元数据 `project_urls` 标注 Homepage/Issues 均为 `https://github.com/joycoding2000/chstockdata`。
- **2026-12-21 实测：GitHub API `GET /repos/joycoding2000/chstockdata` 返回 `{"message": "Not Found"}`；`GET /search/repositories?q=chstockdata` 返回 `total_count: 0`。**
- 含义：**无法核对该项目的 LICENSE 原文与 NOTICE 文件**（PyPI 描述中引用了 `LICENSE` 与 `NOTICE`，但仓库不可访问）。PyPI 元数据中 `info.license` 字段含 Apache-2.0 全文、分类器为 `License :: OSI Approved :: Apache Software License`——这仅是**发布者自述**，无法与仓库原文交叉核对。
- 本项目 `licenses/README.md` 要求「保存的是可核对的条款原文/授权说明，不得编造或改写以让门禁通过」。在仓库不可访问、无法取得可核对原文的情况下，**不满足登记为 open-licensed 的条件**。

## 1. 代码许可（仅发布者自述，未能交叉核对）

- PyPI `info.license`：Apache License 2.0 全文；分类器 `License :: OSI Approved :: Apache Software License`。
- 描述中声明：`Apache-2.0 — see LICENSE and NOTICE.`（文件不可访问）。
- 依赖（`requires_dist`）：`pandas>=2.3.0`、`numpy>=1.26.0`、`requests>=2.32.4`、`python-dateutil>=2.9.0`、`typing-extensions>=4.14.0`、`lxml>=4.9.0`、`stockstats>=0.6.5`；extras：`mootdx>=0.10.0`、`pypdf>=6.0`（opening-pdf）、`baostock>=0.8.9`、`mcp>=1.0,<2`。

## 2. 使用与风险声明（PyPI 描述原文摘录，2026-12-21 读取）

> ## Risk & usage notes
>
> - All endpoints are **public, unofficial interfaces** of the respective vendors. Rate-limit thresholds cited anywhere in the docs are community observations, **not vendor guarantees**; endpoints can break or change at any time without notice.
> - Built-in throttling must be kept as-is. For heavy or commercial workloads use official paid feeds (Eastmoney Choice, exchange data services).
> - Data is provided for research/educational purposes, as-is, with no warranty of accuracy or fitness for trading decisions.

> ## Relationship to upstream projects
>
> Extracted from [TradingAgents-astock](https://github.com/joycoding2000/TradingAgents-astock) (Apache-2.0, itself a fork of [TauricResearch/TradingAgents](https://github.com/TauricResearch/TradingAgents)). Starting with 0.2.0, selected upstream-unique endpoints of [a-stock-data](https://github.com/simonlin1212/a-stock-data) (Apache-2.0) were reverse-ported: ETF options (contracts / T-quote / greeks + IV), limit-up pools (including the previous-day pool and THS limit-up reasons), CYQ chip distribution, market-wide dragon-tiger board, board fund flow, investor Q&A (互动易), hot rank / popularity rank / concept hits, and the upstream ticker routing fix (market identifier conflicts fail loud; `5x` ETFs route to Shanghai).
>
> This package is still **not** a full superset of a-stock-data. Deliberately not included: intraday anomaly pools (product hard boundary in the source project), Shenwan industry history, minute/tick order flow, and any `push2`/`push2his` dependency (board fund flow uses the non-push2 `bkzj` endpoint with a reduced field set — no four-tier breakdown).

描述开头自述其直连的上游厂商：

> Free China A-share market data toolkit — direct HTTP/TCP access to public quote vendors, **no API keys, no mandatory third-party market-data SDK in the core path** (akshare-free by design).

## 3. 合规评估

- **项目自述所有端点均为各厂商「公开、非官方接口」（public, unofficial interfaces）。** 这直接说明它并未取得上游厂商授权；「非官方」是项目自己的定性。
- 上游厂商与本项目已登记为「待授权」的源高度重叠（描述明确提到 Eastmoney、exchange data services、mootdx/TDX、baostock、互动易等）。因此本项目既有的 `licenses/eastmoney/TERMS.md`（要求事先书面许可、不得复制行情数据）、`licenses/baostock/TERMS.md` 等结论同样构成约束。
- 描述要求「heavy or commercial workloads 应使用官方付费数据源」，并要求「内置节流必须保持原样」——即项目方自己也不主张可无限制批量取数。
- 「Data is provided for research/educational purposes」是**项目方对其自身代码交付物的免责声明**，不构成上游数据厂商对本项目的授权。
- 仓库不可访问导致 LICENSE/NOTICE 无法核对（见第 0 节）。

## 4. 结论

**保持不启用、不抓取、不入库。** 不得因「no API keys、免费、Apache-2.0」而视同开放许可——代码许可不覆盖底层数据，且上游为「非官方接口」。

解锁条件（满足其一，由用户/许可方提供证明并由用户确认覆盖范围）：

1. 仓库恢复可访问，核对其 LICENSE / NOTICE 原文并保存到 `licenses/chstockdata/`；
2. 明确其上游厂商清单，且该厂商对本项目用途（仅本人非商业学术研究、本地缓存/归档、不再分发）有可核对的开放许可或已取得书面授权；
3. 用户取得相关方书面授权并保存到本目录。

在此之前，`config/data_sources.json` 不新增该源。
