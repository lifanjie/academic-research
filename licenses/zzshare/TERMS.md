# zzshare（`zzshare`）条款摘录与合规评估

- 状态：**待授权（未取得授权）**；本项目 `config/data_sources.json` 中**尚未登记该源**（无 `enabled` / `authorization` 字段）。本文件不是许可文件，仅记录公开条款原文摘录与合规评估，供用户/许可方决策。
- 候选来源：PyPI `zzshare` 0.4.23（上传 2026-12-19T09:49:27）；GitHub `zzquant/zzshare`（487★，pushed 2026-12-19，created 2026-01-31）
- 核验方法：PyPI JSON API（`https://pypi.org/pypi/zzshare/json`）+ GitHub REST API（`https://api.github.com/repos/zzquant/zzshare`）+ 仓库 LICENSE / README 原文
- 复核日期：2026-12-21（Asia/Shanghai）

## 1. 代码许可（已核到原文）

- PyPI 元数据：`info.license` 字段**为空**；分类器含 `License :: OSI Approved :: MIT License`。
- 仓库 `LICENSE` 原文（`https://api.github.com/repos/zzquant/zzshare/contents/LICENSE`，2026-12-21 读取）：

> MIT License
>
> Copyright (c) 2026 zzquant
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## 2. README 中的数据范围与使用声明（原文摘录）

来源：`https://api.github.com/repos/zzquant/zzshare/contents/README.md`（2026-12-21 读取，共 898 行）

> 🚀 **开箱即用** - 无需申请，安装即可使用
>
> 📅 **数据范围** - 行情数据2005年至今(20年+)，其他数据根据接口提供方数据为准。
>
> 📊 **丰富数据** - 行情数据、涨停复盘、龙虎榜、情绪指标、板块热度等 40+ 接口。
>
> 🔄 **兼容 某些接口** - 接口规范兼容某些接口,比如tushare等。
>
> ⚡ **实时数据** - 支持日线、分钟线、资金流向等盘中实时数据。
>
> 🐍 **类型提示** - 完整的 `.pyi` 类型文件，IDE 自动补全。
>
> 🏢 **财务基本面** - 提供估值数据、财务指标、利润表、资产负债表、现金流量表等 5 张核心财务大表（详见 FUNDAMENTALS.md）。

README 的 License 段落仅写「MIT License」，**未包含任何关于底层数据来源、授权范围或使用限制的说明**。

## 3. 合规评估

- **代码 MIT 许可不覆盖底层数据。** zzshare 的数据来自其上游接口提供方（README 自述「其他数据根据接口提供方数据为准」，且未披露具体提供方清单）。MIT 仅覆盖 zzquant 的 SDK 代码。
- **上游提供方未披露 = 数据条款无法核对。** 无法确认其数据是否来自东方财富/新浪/腾讯等已有 TERMS.md 记录为「待授权」的源；若上游为这些源，则本项目既有的 `licenses/eastmoney/TERMS.md` 等结论（要求事先书面许可、不得复制行情数据）同样适用。
- README 未见「仅供学习交流」「不得商用」之类的限制性声明，但也**未见任何允许程序化访问 + 本地缓存 + 归档 + 再分发的数据授权**。缺失声明不等于授予许可。
- 仓库创建于 2026-01-31，历史较短；无独立的数据服务条款页面可核对。

## 4. 结论

**保持不启用、不抓取、不入库。** 不得因「免 Token、免费」而视同开放许可。

解锁条件（满足其一，由用户/许可方提供证明并由用户确认覆盖范围）：

1. zzquant 明确披露上游数据提供方清单，且该提供方对本项目用途（仅本人非商业学术研究、本地缓存/归档、不再分发）有可核对的开放许可或已取得书面授权；
2. 用户取得 zzquant 或上游提供方的书面授权并保存到 `licenses/zzshare/`；
3. 用户基于非商业学术研究用途自行给出明确的合规判断并记录在案（须注明所依据的条款范围）。

在此之前，`config/data_sources.json` 不新增该源。
