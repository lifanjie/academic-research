# `/api/fx` 公开源调研记录（R71–R72，只读调研，未启用任何新源）

> 用户 R70 决策：「更新 8766 服务的字段，满足 dsh 服务的需求（允许寻找更多公共源数据）」。
> 需求（D:\dsh `server.js:388-418 serveFx`）：`{cnh:{time,price,chg,pct}, cny:{time,price,chg,pct}}`；`pct=chg/prev*100`；缓存 300s；USD/CNH（离岸）、USD/CNY（在岸）的行情时间/最新价/涨跌额/涨跌幅。

## 1. 已评估候选（AKShare 1.20.81，经实际调用）
| 函数 | 结果 | 结论 |
|---|---|---|
| `fx_realtime_em()` | `Push2RateLimitError`（东财 push2 限流；akshare 自带提示首次约 5 分钟、反复可能 40 分钟以上） | 未知（未取到 df）；待长冷却后单次复验 |
| `fx_quote_baidu("美元")` | 风控 `hit risk`，需 `acs-token`（很快过期） | ✗ |
| `fx_boc_rate_sina("美元", start, end)` | 可调用：列 `[日期, 中行汇买价, 中行钞买价, 中行钞卖价/汇卖价, 央行中间价, 中行折算价]`；本次窗口 n=0 | ✗ 日度牌价，无 time/chg/pct |
| `fx_hist_em(symbol)` | 东财 push2 历史（未调） | — |
| `fx_spot_quote` / `fx_pair_quote` | R46：无 USD/CNH、USD 相关 nan、无 time/chg/pct | ✗ |
| `fx_pair_map_investing` | 抓 investing.com | 不使用（非授权范围） |
| AKShare 源码 grep `susdcnh`/`fx_susdcny` | 0 处 | AKShare 无新浪 fx hq 封装 |

## 2. Web 调研线索（2026-12-20，外部内容仅作线索，未验证）
- AKShare 官方文档（[fx.md](https://github.com/akfamily/akshare/blob/0aa4d480560b67493da1af3ef40055c1d0590beb/docs/data/fx/fx.md)）：`forex_spot_em()`/`fx_realtime_em()` 均为东方财富「外汇市场-所有汇率-实时行情数据」（push2 同源 → 限流）。
- 腾讯财经行情 `https://qt.gtimg.cn/q=<代码>` 被第三方 skill 文档称为支持外汇代码 `fx_usr`（USD/CNY）；**未在官方文档核实**。实测（R72，HTTP GET `qt.gtimg.cn/q=fx_usr,fx_usdcny,fx_usdcnh,...`）返回 `v_pv_none_match="1"`（无匹配）→ 该文档口径的代码没取到数据（可能代码体系不同/需前缀）。
- FMP 等商业 API 提供 `USDCNY/USDCNH` 实时报价（price/changePercentage），但需 API Key/付费、条款需确认 → 仅线索。
- 免费公开 API（exchangerate.host、frankfurter/ECB 等）多为**日度**，不含行情时间/涨跌额/涨跌幅 → 不满足。
- Tencent Finance 属项目 7 个「待授权源」（`tencent_finance`）之一，`config/data_sources.json` 中 `authorization=null, enabled=false`；若要把它（或 Sina hq 原始 `fx_susdcnh/fx_susdcny`，即 D:\dsh 原链路同一上游）作为 academic 新 provider 使用，**需用户/许可方确认授权范围**（待决策，未启用）。

## 2.1 用户决策（R72，ask_user_question 答复）
- **「允许：把 Sina hq FX 端点注册为 academic 新 provider（用户确认）」** → 授权把 `hq.sinajs.cn/list=fx_susdcnh,fx_susdcny`（D:\dsh 现直接调用的同一上游；仅本人非商业学术研究、本地缓存）作为 academic 新 realtime 能力（拟名 `fxSpot`，字段 cnh/cny × time/price/chg/pct）的 provider 来源；登记为用户确认的待授权源使用（在 `config/data_sources.json` 新增 provider 如 `sina_fx`，`authorization` 记为用户确认，`licenses/sina_fx/` 记录用户确认文本与使用范围）。实施在下一轮（R73）：bridge action（python requests 调 Sina hq，Referer 头）、catalog 能力、akshare? 不——新 provider 或 AKShare provider 内的新 action（待定：按既有 provider 结构，新增 `src/sina_fx_provider.js` 或直接复用 AKShare bridge 的 action 归属 `akshare`？设计时定，注意不要把 Sina 源说成 AKShare）；realtime_policy、测试、文档；D:\dsh `/api/fx` opt-in 适配器（ACADEMIC_FX_PRIMARY）→ `serveFx` 优先走 academic，失败回退原链路。

## 3. 结论与下一步
- 现有 open-licensed（AKShare）范围内**暂无满足 D:\dsh `/api/fx` 四字段的等价源**；未启用任何新源、未改代码。
- 下一步选项：
  1. 东财 push2 长冷却后**单次**复验 `fx_realtime_em()` → 若字段含 USDCNH/USDCNY+time/chg/pct → 设计 academic `fxSpot` 能力 + D:\dsh `/api/fx` opt-in 适配器（风险：限流）。
  2. 继续找公开可授权源（需许可证据；腾讯/新浪待授权，需用户确认）。
  3. **academic 侧包一层 D:\dsh 原链路同一上游**（Sina `hq.sinajs.cn/list=fx_susdcnh,fx_susdcny`）→ 迁移到 academic 服务统一缓存/字段，但需为 `sina_finance` 新 provider 取得授权确认（当前 `authorization=null`）。
  4. 不替换（保持 D:\dsh 原链路）。
- 待用户决策：是否允许把「Sina hq FX 原始端点（D:\dsh 现在直接调用的同一端点）」作为 academic 的新 provider（需要把 sina_finance 的许可/授权登记为可用），还是继续只用 AKShare/其他开放许可源。
