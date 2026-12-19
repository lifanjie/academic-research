# Tushare 接入方案（优先数据源）

> **状态更新（2026-12-16）：用户已决定排除 Tushare（收费贵），不再作为当前接入目标。** 本文与 `src/tushare_provider.js` 保留作为历史准备记录；`config/data_sources.json` 中 `tushare` 标记 `excluded=true`、`enabled=false`，不再请求 `TUSHARE_TOKEN`，不作为启用候选。

用户于 2026-12-16 选择 **Tushare** 作为优先接入的数据源，并确认：仅本人非商业学术研究使用、允许本项目本地缓存/归档、不公开不再分发。本文件记录已完成的准备、官方条款要点、实现进度与待完成事项；**当前仍未启用，也未发起任何 Tushare 网络请求**。

## 1. 当前状态

- `config/data_sources.json`：`tushare` 为 `enabled=false`、`authorization=open-licensed`；已登记 `authorization_ref=licenses/tushare/LICENSE.md`、`provider_module=src/tushare_provider.js`、`provider_class=TushareProvider`、`credential_env=TUSHARE_TOKEN`、`priority=user-selected-2026-12-16`、`license_confirmed_at=2026-12-16`、`capabilities=["quote","finance","fundFlow"]`（其余能力见 `planned_capabilities`）。
- `licenses/tushare/LICENSE.md`：已保存 Tushare 官方《用户协议》《数据服务协议》关键条款摘录与来源链接（获取日期 2026-12-16）。
- 许可确认：用户已于 2026-12-16 确认仅本人非商业学术研究使用，并允许本地缓存/归档、不公开不再分发。
- 已实现 `src/tushare_provider.js` 的四个切片：`quote`（`daily` + `daily_basic`）、`finance`（`fina_indicator`）、`fundFlow`（`moneyflow`）、`lhb`（`trade_cal` + `top_list`），并通过离线 mock 测试；字段映射见下文。
- 其余能力（`kline/macro/news`）待实现：`kline` 需先确认前复权口径，`macro` 需确定指标集合与口径，`news` 需单独权限与链接字段处理。
- 当前阻塞项：
  1. 当前 DSH/agent 进程环境、Windows User/Machine 环境均未检测到 `TUSHARE_TOKEN`（token 只能通过环境变量注入；用户需把它设置到启动 DSH 的进程环境中并重启）；
  2. 尚未在真实 token 下做小流量验证；验证前保持 `enabled=false`；
  3. `quote` 扩展字段依赖 `daily_basic`、`finance` 依赖 `fina_indicator`、`fundFlow` 依赖 `moneyflow`、`lhb` 依赖 `trade_cal/top_list`，均需至少 2000 积分账号权限；需确认账号积分/接口权限。
- 没有 token、没有网络调用、没有把 Tushare 数据写入归档。

## 2. 官方条款要点（非法律意见）

来源：[Tushare 数据服务协议](https://tushare.pro/document/1?doc_id=405)、[Tushare 用户协议](https://tushare.pro/document/1?doc_id=409)。

- 数据服务协议 §二（二）5：Tushare 给予用户“一项个人的、不可转让的、非商业用途的、可撤销的、有期限及非排他性的许可”，并要求“仅可为非商业目的使用，并仅可用作个人查看使用”。
- 数据服务协议 §二（二）6：账号不得转借、出租、分享、出售给他人。
- 用户协议 §二（三）：账号仅限本人使用，授权第三方使用账号或获取账号项下信息的行为无效。
- 用户协议 §五（二）：Tushare 不对第三方提供的数据负责；数据不保证准确性、完整性、及时性；不构成投资建议。
- 协议没有明确提及“本地缓存、写入本地归档、与其他来源聚合、再分发”。用户已于 2026-12-16 确认：仅本人非商业学术研究使用、允许本项目本地缓存/归档、不公开不再分发；**不得公开或再分发 Tushare 原始数据。**

## 3. 官方 HTTP API（准备，不调用）

来源：[通过 HTTP 调取数据](https://tushare.pro/document/1?doc_id=130)。

- HTTPS 地址：`https://api.tushare.pro`
- 方法：`POST`，JSON body：`api_name`、`token`、`params`、`fields`
- 响应：`code`（`2002` 表示权限问题）、`msg`、`data.fields`、`data.items`
- token：从环境变量 `TUSHARE_TOKEN` 读取；禁止写入配置、仓库、日志、报告或命令输出；Provider/测试不得记录完整请求体或 token。
- 权限与频次：以 Tushare 官方积分/权限为准；例如 `daily` 文档写明最低 120 积分可试用、每分钟 50 频次（不同接口/积分档位不同，接入前需按账号权限确认）。

## 4. 能力与字段映射（部分已实现）

项目现有能力字段以 `src/catalog.js` 为准；Tushare 的原始字段名、单位、复权口径与请求参数需要在实现时逐项核对并转换，不能直接把原始行伪装成现有契约。

| 项目能力 | 计划使用的 Tushare 接口（以实际权限为准） | 映射/扩展字段要点 |
|---|---|---|
| `quote` **（已实现雏形）** | `daily` + `daily_basic`（按 `ts_code + trade_date` 对齐） | 已映射：`trade_date→date`、`open/high/low/close`、`vol→volume`（手）、`amount`（Tushare 千元 ×1000 → 项目元）、`turnover_rate→turnover`，扩展字段 `pre_close/change/pct_chg/pe_ttm/pb/total_mv/circ_mv/turnover_rate/volume_ratio`；代码支持 `sh/sz/bj+6位`、`600519.SH` 或 6 位（按首位推断）；`name` 暂未接入（留待 `stock_basic`）。 |
| `kline` | `daily` / `weekly` / `monthly`，复权需叠加 `adj_factor` 或确认可用接口 | 项目 kline 固定前复权；Tushare `daily` 为未复权行情，必须按官方口径计算/验证，避免把未复权价格冒充前复权；字段：`trade_date→date`、`open/high/low/close`、`vol→volume`、`amount` 单位换算。 |
| `finance` **（已实现雏形）** | `fina_indicator`；绝对额字段留待 `income/balancesheet/cashflow` | 已映射为 `report_period/metric/value/unit/ann_date` 长表；指标：`eps`（元）、`roe/roe_waa/netprofit_margin/gross_margin/debt_to_assets`（%）、`current_ratio/quick_ratio`（倍）；同一报告期多次公告按最新 `ann_date` 去重；默认取最近 4 个报告期（`limit` 1–12）。**尚未接入绝对额 `revenue/net_profit`**。 |
| `fundFlow` **（已实现雏形）** | `moneyflow`（个股资金流） | 买入/卖出各档金额（万元 ×10000 → 元）计算 `small_net/medium_net/large_net/super_large_net`；`main_net` 暂用 `net_mf_amount`（净流入额，万元 ×10000 → 元），**不代表与其它厂商“主力净额”同口径，不可直接横比**；默认最近 3 个交易日（`limit` 1–10）。 |
| `lhb` **（已实现雏形）** | `trade_cal`（取最近交易日）+ `top_list` | 支持 `date`/`trade_date` 显式日期；未提供时用 `trade_cal` 最近 30 天开市日（需 2000 积分）；`trade_date→date`、`ts_code→项目 code`、`name`、`reason`、`net_amount→net_buy`（元）；扩展字段：`close/pct_change/turnover_rate/amount/l_sell/l_buy/l_amount/net_rate/amount_rate/float_values`；`limit` 1–500 默认 100。 |
| `macro` | `cn_gdp`、`cn_cpi`、`cn_ppi`、`cn_m`、`shibor`、`lpr` 等（按权限） | 统一为 `indicator/period/value/unit`；`indicator` 用稳定名称（如 GDP、CPI、PPI、M2、Shibor、LPR），并保留来源/单位元数据（可放扩展字段）。 |
| `news` | 新闻/快讯接口（需先确认接口权限与内容许可） | `time/title/source/url`；原文链接与来源需保留；不得把新闻内容再分发到公开服务。 |

**暂不接入** Tushare 的 `hot` 等未列入当前优先级的能力；如需扩展，先核对接口权限与字段，再更新能力目录与契约测试。

## 5. 实现与验收计划（部分已实现）

1. 用户已确认：仅本人非商业学术研究使用 Tushare，接受官方协议；允许本地缓存/归档，不公开、不再分发。
2. 用户提供：在启动本项目的 DSH/进程中设置 `TUSHARE_TOKEN`（不写入仓库/文件），并确认账号积分/接口权限足够。当前 agent 子进程中未检测到该变量。
3. 已实现 `src/tushare_provider.js` 的 `quote`、`finance`、`fundFlow`、`lhb` 切片：
   - 继承 `DataProvider`；`name="tushare"`、`authorization="open-licensed"`、`authorizationRef="licenses/tushare/LICENSE.md"`；
   - 只调用官方 `https://api.tushare.pro`，不抓取网页、不使用非官方接口；
   - 支持注入 `fetch` 进行离线测试；默认测试不发网络请求；
   - token 只从环境变量读取；错误信息/日志/缓存/归档不包含 token；
   - 处理 Tushare `code` 非 0（含 2002 权限）并映射为 `ProviderError`，明确限频/权限错误；
   - 当前 capabilities：`quote`、`finance`、`fundFlow`、`lhb`；其余能力（`kline/macro/news`）在后续逐步实现并分别测试。
4. 配置登记：`tushare` 的 `provider_module`/`provider_class`、`authorization=open-licensed`、`authorization_ref` 已登记；**只有 token 可见、离线测试通过并真实小流量验证后才把 `enabled` 设为 `true`**。
5. 验证：`npm test`（已新增离线 mock 测试）、`check`、`sources`；先用小范围参数（如单只股票最近若干交易日）验证，不扩大抓取范围；失败时保留证据、不绕过权限/频控。

## 6. 禁止事项

- 不把 token 写入仓库、配置文件、日志、报告、截图或对话；不把账号借给他人。
- 不抓取/逆向非官方接口，不绕过验证码、登录、权限或频次限制。
- 不把 Tushare 数据放入公开接口、对外发布或再分发。
- 不把 Tushare 数据描述成“交易所官方数据”或“L2 官方授权”。
- 不把合成样例数据冒充 Tushare 真实数据。

> 仅为学术研究数据整理，不构成投资建议。
