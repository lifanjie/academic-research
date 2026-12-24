# a-stock-data 安装与合规边界

> 日期：2026-12-21。本文记录 [`simonlin1212/a-stock-data`](https://github.com/simonlin1212/a-stock-data) 在本项目中的固定版本安装与验证结果；**不是新数据源启用公告**。

## 1. 安装结果

| 项 | 结果 |
|---|---|
| 上游版本 | V3.11.2，commit `e48df42f8ca9fdd1096016f12d1e2db3e1caf2c1` |
| 安装目录 | `vendor/a-stock-data/` |
| 代码许可 | Apache-2.0（`licenses/a-stock-data/LICENSE.md`） |
| Python 环境 | `vendor/a-stock-data/.venv/`，CPython 3.12.15，依赖锁定 `requirements-lock.txt` |
| 离线测试 | `Ran 300 tests in 22.042s` → `OK (skipped=8)`：292 通过、8 条联网测试跳过、0 失败 |
| 数据源配置 | 未改 `config/data_sources.json`，未新增 Provider，未改 `config/source_policy.json` |
| 真实取数/归档 | 未调用真实数据端点，未写入 `data/` |

安装采用上游 README FAQ 推荐的第二种形态：**不放入自动触发 skill 目录，放在项目目录按需读取**。因此没有把 `SKILL.md` 复制到 `.dsh/skills/`；`academic-data-focus` 仍是本项目唯一自动加载的取数操作规范。

## 2. 为什么暂不接入为数据源

a-stock-data 是「Markdown + 内嵌 Python」的 Skill 文件，不是带独立数据许可的 SDK。上游声明 37 个数据源、大部分免 Key，但仓库 Apache-2.0 只覆盖工具代码。经核对：

- 上游主要直连的腾讯财经在本项目已有记录中为待授权，相关协议禁止自动化抓取；
- 东方财富、新浪、同花顺、巨潮、沪深交易所等均在本项目 `licenses/*/TERMS.md` 中登记为待授权/禁止抓取；
- BaoStock、AKShare 的既有许可只覆盖各自渠道与项目已确认的使用范围，不自动扩展到 a-stock-data 的其它直连端点。

因此「安装工具」与「启用数据源」分开处理。未取得可核对授权并经用户确认前，不能把 a-stock-data 的网络取数函数接到聚合、归档、HTTP API 或 MCP。

## 3. 已安装内容与复验

复验依赖：

```powershell
cd vendor\a-stock-data
.\.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

复验要点：

- 固定上游归档 SHA-256 为 `210AAA2D18AA159419D10BD223724A06844978450B48664C04415AF825114319`；
- 未设置 `ASTOCK_LIVE_*`，8 条联网测试按上游设计自动跳过；
- 上游 README 对 pandas 未设上限；本机用最新 `pandas 3.1.2` 时 1 条离线测试因 `NaN` vs `None` 失败，锁到 `pandas==2.3.3` 后通过，未修改上游源码或测试。

## 4. 受控接入的前置条件

**当前决定（2026-12-21）：用户选择仅保留离线参考，不接入数据源。** 以下条件仅作为未来改变决定时的门槛，当前不启动实现。

1. 先确定要补的能力与具体上游源，而不是把 37 个来源整体接入；
2. 逐源取得可核对许可并保存到 `licenses/<source-id>/`，由用户确认本项目用途（本人非商业研究、本地缓存/归档、不再分发）；
3. 在 Provider 内把端点白名单、限流、超时、fail-closed 与字段契约落盘，按项目流程写入 `config/data_sources.json` / `config/source_policy.json` 并补测试；
4. 只有通过合规门禁和离线/受控联网验证后，才可归档。

详细结论见 `licenses/a-stock-data/TERMS.md`。

仅为学术研究数据整理，不构成投资建议。
