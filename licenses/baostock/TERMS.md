# BaoStock（证券宝）官方公开说明与项目使用范围记录

> 来源：BaoStock 官网公开页面（2026-12-17 由浏览器渲染/官方页面接口核对）。本文件不是 BaoStock 出具的许可协议，而是项目对官方公开说明的摘录、出处与本项目自我约束的记录，供 `open-licensed` 门禁与审计核对。

## 1. 官方公开说明（原文摘录）

### 1.1 平台介绍（https://www.baostock.com/mainContent?file=home.md ）

- 「证券宝`www.baostock.com`是一个**免费、开源**的**证券数据平台**（无需注册）。」
- 「提供大量准确、完整的证券历史行情数据、上市公司财务数据等。」
- 「通过 python API 获取证券数据信息，满足量化交易投资者、数量金融爱好者、计量经济从业者数据需求。」
- 「返回的数据格式：pandas DataFrame类型，以便于用pandas/NumPy/Matplotlib进行数据分析和可视化。」
- 「持续更新：BaoStock.com还在不断的完善和优化……为成为一个免费金融数据平台努力。」
- 联系方式：官方 QQ 群 1128507078；EMail `baostock@163.com`。

### 1.2 A 股 K 线数据示例（https://www.baostock.com/mainContent?file=stockKData.md ）

官方示例演示 `query_history_k_data_plus(...)` 返回结果后直接保存到本地 CSV：

```python
result = bs.query_history_k_data_plus("sh.600519", "date,code,open,high,low,close,volume,amount,adjustflag", start_date='2017-07-01', end_date='2017-12-31', frequency="d", adjustflag="3")
result.to_csv("D:\\history_A_stock_k_data.csv", index=False)
```

### 1.3 访问限制（https://www.baostock.com/blacklist ）

- 「每日 API 请求总量上限为 5 万次，且不支持并发访问，触发限制后 IP 将被自动列入黑名单。」
- 「若 IP 被拉入黑名单，请加入官方 QQ 交流群联系管理员解封，并提供互联网 IP 地址。」
- 黑名单错误码：`10001011`（「黑名单用户，请与管理员联系」）。

### 1.4 免责声明（https://www.baostock.com/disclaimer ）

- 第 1 节：网站信息「仅供参考，不构成任何形式的投资、法律或专业建议」，可能包含错误、遗漏或过时信息。
- 第 3 节：尽力确保网站正常运行，但不保证服务绝对无中断、无错误。
- 第 5 节：「网站内容（包括文字、图片、代码、设计等）版权归我们所有，未经书面许可不得复制、传播或用于商业用途。」第三方内容由其各自所有者负责。
- 第 8 节：联系邮箱 `baostock@163.com`。

## 2. 项目解读与使用边界（非法律意见）

- 官方平台介绍明确提供**免费、无需注册**的 Python API 获取证券历史行情与财务数据，官方示例也演示**本地 CSV 保存**；项目据此将普通 API 查询 + 本人本地研究/归档纳入使用范围，而不是把网站免责声明第 5 节直接解读为普通 SDK 查询须事先取得书面许可。
- 仍存在未明确的事项（例如长期自动增量归档、对外提供衍生数据等），项目采取保守自我约束：
  1. **仅本人非商业学术研究**；不用于商业产品、收费服务、投资建议、荐股或代客理财；不向第三方提供数据服务。
  2. **本地缓存/归档仅限本人研究使用**；不公开、不再分发、不出售、不转授权原始数据或实质性替代原始数据的批量导出。
  3. **严格串行、不并发**：`src/baostock_bridge.js` 进程内队列串行执行，相邻请求间隔默认 ≥1000ms（`BAOSTOCK_MIN_INTERVAL_MS`）。
  4. **每日请求预算**：官方上限 50,000 次/日；项目默认上限 **40,000 次/日**（`BAOSTOCK_DAILY_CAP`，预留 10,000 次余量），按北京时间日期在 `logs/baostock_usage.json` 计数；超过预算直接拒绝、不发请求。
  5. **黑名单 fail-closed**：一旦登录/查询返回 `10001011` 或 `BAOSTOCK_BLACKLISTED`，写入 `logs/baostock_block.json` 并在人工清除前停止一切后续 BaoStock 请求；按官方要求通过 QQ 群联系管理员解封，不换 IP、不绕限流。
  6. **只调用官方 SDK 正常接口**（`bs.login` → 白名单查询 → `bs.logout`）；不抓取网页、不绕过访问控制。
  7. **如实署名、不冒称授权**：注明数据来源为 BaoStock（证券宝），不宣称交易所或 BaoStock 官方背书；需要署名格式时按官方要求执行。
  8. 如 BaoStock 官方提出异议或更新条款，项目停止使用并按需删除本地缓存。

## 3. 用户确认记录

- 2026-12-17：用户确认候选独立库「都允许接入，允许本地缓存/归档、仅限非商业研究」。
- 2026-12-17：用户指出 BaoStock 官方文档说明可以免费取数，并给出访问限制页面（https://www.baostock.com/blacklist ）——据此更正此前「普通 API 查询需先取得书面许可」的保守判断。
- 据此项目将 `baostock` 登记为 `open-licensed`（`authorization_ref: licenses/baostock/TERMS.md`），**仅启用已实现并验证的 `quote` / `kline` / `tradeCalendar` 三个能力**，其余候选能力暂不启用。

## 4. 核验记录

- 2026-12-17 用 Python `baostock 0.9.3`（PyPI 元数据 License: BSD License）实际调用：`bs.login()` 成功（error_code=0）；`query_history_k_data_plus('sh.600519', 'date,code,open,high,low,close,volume,amount,turn,...', start_date='2026-12-08', end_date='2026-12-17', frequency='d', adjustflag='2')` 返回 7 行（2026-12-16 收盘 1514.02、成交量 2,820,869 股、成交额 4,272,482,854.47 元、换手率 0.2257%）；`query_trade_dates('2026-12-18','2026-12-22')` 返回 5 行（周末 is_trading_day=0）；`query_hs300_stocks()` 返回 300 行（updateDate 2026-12-14）。
- 正式归档/自动切换/交叉校验结果见 `docs/data-sources-baostock.md` 与对应 `reports/`。

## 5. 2026-12-21 追加：minute 能力（failover-only）

- **接入范围**：新增 `minute` 能力，登记为 `open-licensed`，仅作 `order.minute = ["akshare","baostock"]` 的**自动切换备用**；**不配置 crosscheck**。依据 §2.6「只调用官方 SDK 正常接口」——使用 `query_history_k_data_plus(frequency=5/15/30/60, adjustflag=3)`，未抓取网页、未绕过访问控制。
- **本机环境**：`C:\Python314\python`（baostock 00.9.30）。注意默认 `python`（3.13）与 `D:\Program Files (x86)\python`（3.11）均未安装 baostock/easyquotation/akshare。
- **实测能力边界（均已写入 Provider 并显式报错，不静默降级）**：
  - `frequency` 支持 `5/15/30/60`；**`1` 不支持**（实测 `error_code=10004012`「请求数据类型不正确」）→ 抛 `UNSUPPORTED_PERIOD`。
  - **北交所不支持**（`bj.*` 实测 `error_code=10004011`「股票代码未标识sh或sz」）→ 抛 `UNSUPPORTED_MARKET`。
  - 历史起点 **2020-01-02**；2016–2019 全年查询均返回 0 行且 `error_code=0`（**静默空**）→ 空结果抛 `NO_DATA` 并在消息中说明该起点。
  - `volume` 单位为**股**（48 根 5min bar 合计 3,347,004 = 同日日线 volume），与 `minute` 契约一致，**不做日线的 /100（手）换算**。
  - `time` 为 17 位 `YYYYMMDDHHMMSSmmm`，已转为契约格式 `YYYY-MM-DD HH:MM:SS`。
- **为何不可 crosscheck**：与主通道新浪 `stock_zh_a_hist_min_sina` 逐 bar 对比（2026-12-18 `sh600519` `period=5`，48 bar，时间键完全一致）：OHLC 73 处不一致、`close` 7 处（最大差 1.44 元）、`volume` 21 处（±100~±1000 股）、`amount` 最大差约 196 万元——全面超出 `config/source_policy.json` 默认容差（abs/rel 1e-6，volume/amount rel 1e-4）。
- **错误码设计**：`UNSUPPORTED_PERIOD` / `UNSUPPORTED_MARKET` 故意**不用** `INVALID_PARAM`——`src/source_router.js` 的 `NON_RETRYABLE` 含 `INVALID_PARAM`，会中断整条 failover 链、阻止其他本可提供 1 分钟或北交所的源被尝试。已用 `tools/academic_data_ops.js fetch` 实测对照验证。
- **bridge 实现**：`scripts/baostock_bridge.py` 新增**独立白名单 action `kline_minute`**，未放宽现有 `kline_history` 的 `frequency` d/w/m 限制，已验证 `kline` 能力不受影响。
- **测试**：`test/baostock_minute.test.js`（5 项全通过）；`test/baostock.test.js`、`test/sources.test.js` 的能力清单断言已同步。
- **未改动**：`licenses/easyquotation/` 未涉及；本轮未归档任何数据（仅 `fetch` 只读验证）。
