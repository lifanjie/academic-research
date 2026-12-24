# 已有 open-licensed 源能力扩展边界核实（2026-12-21）

> 任务：核实 `baostock→stockList`、`easyquotation→minute` 两个扩展的可行性与合规边界。
> **本轮未改动 `config/data_sources.json`、未改动任何 Provider/bridge 源码、未归档任何数据。**
> 全部结论基于本机 `C:\Python314\python`（baostock 00.9.30 / easyquotation 0.7.7 / akshare 1.20.81）小流量只读探针，遵守 `licenses/baostock/TERMS.md` 串行与间隔约束。

## 0. 结论速览

| 扩展方向 | 结论 | 阻塞点 |
|---|---|---|
| `easyquotation → minute` | ❌ **不可行，建议放弃** | `timekline` 端点已停更，数据冻结在 2021-10-08 |
| `baostock → minute` | ⚠️ **仅可作 failover-only** | 不支持 1 分钟；与主通道逐 bar 差异全面超默认容差，**不可 crosscheck** |
| `baostock → stockList` | ⚠️ **仅可作 sh/sz 降级备份** | 北交所 0 覆盖；`sector` 无来源；`industry` 口径层级与主通道不同 |

**关键修正**：上一轮把 `easyquotation → minute` 列为「不需要新授权的可行路径」，**这是错的**。本轮实测证伪，详见 §2。

---

## 1. `baostock → stockList`

### 1.1 上游接口实测（可批量，无需逐只调用）

| 接口 | 调用方式 | 返回行数 | 字段 |
|---|---|---|---|
| `query_stock_basic` | `code=""`（空 code = 全市场） | **9077** | `code, code_name, ipoDate, outDate, type, status` |
| `query_stock_industry` | `code=""` | **5565** | `updateDate, code, code_name, industry, industryClassification` |

**重要前提成立**：`query_stock_basic`/`query_stock_industry` 均支持空 code 全市场返回，因此 `stockList` 只需 **2 次调用**，不需要 5500+ 次逐只查询——这决定了它不会击穿 BaoStock 每日 5 万次上限。

`type` 分布实测（`status=1` 为上市、`status=0` 为退市）：

| type | 含义 | 行数 | 样本 |
|---|---|---|---|
| 1 | 股票 | 5568（其中 `status=1` 上市 5223、`status=0` 退市 345） | `sh.600000` 浦发银行 |
| 2 | 指数 | 596 | `sh.000001` 上证综合指数 |
| 4 | 可转债 | 1153 | `sh.100001` 南化转债 |
| 5 | ETF | 1760 | `sh.510010` 交银上证180公司治理ETF |

→ `stockList` 应只取 `type=1`；**是否含退市股（`status=0`）需先确定口径**，主通道 `stock_info_a_code_name` 返回 5583 条，无法直接判定是否含退市。

### 1.2 字段映射

| 契约字段 | baostock 来源 | 可行性 |
|---|---|---|
| `code` | `code`（`sh.600519` → 需转 `sh600519`） | ✅ |
| `name` | `code_name` | ✅ |
| `market` | `code` 前缀（仅 `sh`/`sz`） | ⚠️ 无 `bj` |
| `listedDate` | `ipoDate` | ✅ |
| `industry` | `industry`（`J66货币金融服务`） | ❌ **口径层级不同**，见 §1.3 |
| `sector` | — | ❌ **无来源** |

### 1.3 三个实质缺口

**缺口 1：北交所覆盖为 0**

```
type=1 前缀分布: {'sh': 2469, 'sz': 3099}
bj 总数: 0
```

`query_stock_basic` 完全不返回 `bj.*` 代码，而 `stockList` 契约明确 `market` 取值含 `bj`（主通道 `stock_list_sources` 调 `ak.stock_info_bj_name_code()`）。作为 failover 备份时，北交所股票会**静默缺失**——这比明确报错更危险。

**缺口 2：`sector` 无来源**

契约的 `sector`（主板/科创板/创业板/北交所）在主通道来自交易所列表的板块列（`src/akshare_bridge.py` 的 `put(..., sector)`：沪市按函数 symbol 赋「主板」/「科创板」，深市取 `板块` 列）。baostock 无对应字段。

理论上可由代码前缀推导（`600/601/603/605`→主板、`688/689`→科创板、`000/002`→主板、`300/301`→创业板），但这是**本地派生规则而非源方字段**，与「降级备份应反映源方口径」的原则冲突，且北交所新号段 `920xxx` 会推错。**不建议派生**。

**缺口 3：`industry` 口径层级不同（交叉校验必然失败）**

| 通道 | 样本值 | 层级 |
|---|---|---|
| 主通道（深交所 `所属行业` 列） | `J 金融业` | 证监会**门类** |
| baostock（`query_stock_industry.industry`） | `J66货币金融服务` | 证监会**二级** |

且主通道**沪市 `industry` 恒为 null**（`put(rec.get("证券代码"), listed, None, sector)` 第三个参数传 `None`），只有深市/北交所有值。

即使沿用 `companyProfile` 已有的「去分类代码前缀」处理（`C15酒、饮料和精制茶制造业`→`酒、饮料和精制茶制造业`），得到的仍是「货币金融服务」，**不等于**「金融业」。层级不同，无法通过归一化对齐。

### 1.4 `stockList` 判定

**不建议接入为完整备份能力。** 若要接入，唯一自洽的形态是：

- `order.stockList = ["akshare", "baostock"]`，**failover-only，不配 `crosscheck`**
- 显式标注降级范围：仅 `sh`/`sz`、`type=1`、`sector=null`、`industry` 为证监会二级口径（与主通道不可比）
- 北交所缺失须**显式抛出可识别错误或标注**，不得静默返回不完整列表
- `fields.stockList` 不应包含 `industry`/`sector`（口径不可比）

---

## 2. `easyquotation → minute`：证伪

### 2.1 上一轮判断的错误

上一轮把 `easyquotation → minute` 列为「不需要任何新授权的可行路径」。**实测证明不可行。**

### 2.2 实测证据

`easyquotation` 包内确实存在 `timekline.py`（腾讯 `data.gtimg.cn/flashdata/hushen/minute/`）与 `daykline.py`，但：

```
sh600519: date=20211008 rows=205 first=['0930','1822.42','2098'] last=['1423','1841.00','41255']
sz000001: date=20211008 rows=208 first=['0930','18.17','69011']   last=['1426','18.61','1069071']
sh601398: date=20211008 rows=206 first=['0930','4.66','74082']    last=['1424','4.70','1390687']
sz300750: date=20211008 rows=208 first=['0930','534.00','8093']   last=['1426','528.91','113371']
```

**4 只不同市场/板块的股票全部冻结在同一天 `2021-10-08`**，且最后一根 bar 停在 `14:2x`（未到 15:00 收盘），说明这是历史静态文件而非实时端点。

直接请求端点（只读单次）：

```
GET http://data.gtimg.cn/flashdata/hushen/minute/sh600519.js?maxage=110
→ 302 Found（stgw）
```

当前日期 2026-12-21，数据停留在 **5 年多前**。

### 2.3 附带问题

- 字段仅 `time / price / volume`，**无 `amount`**，不满足 `minute` 契约 5 字段
- 第三列（`2098 → 2644 → 3174 …` 单调递增）疑为**累计成交量**而非每 bar 成交量，与契约「volume（股）」的 per-bar 语义不符

### 2.4 判定

**`easyquotation → minute` 放弃。** 与 mootdx 同类问题（`docs/public-source-candidates.json` 已登记 K 线失效）。若后续要登记，应比照 mootdx 记为 `rejected_for_minute`。

---

## 3. `baostock → minute`：仅 failover-only

### 3.1 能力实测

| frequency | 结果 |
|---|---|
| `5` | ✅ 144 行（3 个交易日，48 行/日） |
| `15` | ✅ 48 行 |
| `30` | ✅ 24 行 |
| `60` | ✅ 12 行 |
| `1` | ❌ `error_code=10004012`「请求数据类型不正确」 |
| `2` / `3` | ❌ 同上 |

**不支持 1 分钟**，而 `minute` 契约 `period` 允许 `1/5/15/30/60`（`src/akshare_provider.js` 校验）。failover 在 `period=1` 时必须**显式不可用**，不得静默降级或返回错误数据。

### 3.2 字段与格式

```
fields: date, time, code, open, high, low, close, volume, amount, adjustflag
time  : 20261218093500000   ← 17 位 YYYYMMDDHHMMSSmmm
adjustflag=3（不复权）
```

- `volume` 单位为**股**：2026-12-18 的 48 根 5min bar 的 `volume` 合计 `3,347,004`，与同日日线 `volume=3347004` **完全一致** → 单位口径与契约「volume（股）」一致 ✅
- `price` ← `close`（契约只输出 `price`，不含 OHLC）
- `time` 需从 17 位转 `YYYY-MM-DD HH:MM:SS`（契约格式）

### 3.3 与主通道（新浪 `stock_zh_a_hist_min_sina`）逐 bar 对比

2026-12-18 `sh600519` `period=5`，48 根 bar：

| 项 | 结果 |
|---|---|
| 时间键 | ✅ **完全一致**（48 = 48） |
| OHLC 不一致 | **73 处**（多为 0.04–0.4 元量级，如 `0935 high`: 1497.95 vs 1498.0） |
| `close` 不一致 | **7 处**，最大差 1.44 元（`1345`: 1507.55 vs 1506.11） |
| `volume` 不一致 | **21 处**，±100 ~ ±1000 股（如 `1310`: 42300 vs 41300） |
| `amount` 最大绝对差 | **1,960,071 元** |

对照 `config/source_policy.json` 默认容差：

```
defaults.abs_tol = 1e-6, defaults.rel_tol = 1e-6
field_tolerances.volume.rel_tol = 1e-4
field_tolerances.amount.rel_tol = 1e-4
```

**全部超容差。** 结论：**minute 只能 failover-only，不能配 crosscheck**——这与 `aShareSpot` 现有处理一致（`easyquotation` 备注：实时快照随行情变动且与主榜新浪源略有差异，故 failover-only）。

### 3.4 判定

**可接入，但严格限定为 failover-only**，且需满足：

1. `order.minute = ["akshare", "baostock"]`，**不配 `crosscheck.minute`**
2. `period=1` 时 baostock 显式不可用（`INVALID_PARAM` 或明确的 `NO_DATA`），不得静默返回错误数据
3. `time` 格式转换（17 位 → `YYYY-MM-DD HH:MM:SS`）
4. `price ← close`，`volume` 保持「股」，`amount` 元
5. bridge 白名单需新增 action（当前 `scripts/baostock_bridge.py` 的 `ALLOWED_ACTIONS` 无分钟线 action，且 `_kline_history` 显式限制 `frequency not in ("d","w","m")`）

---

## 4. 许可边界核对

| 源 | 现有记录 | 是否覆盖本次扩展 |
|---|---|---|
| `baostock` | `licenses/baostock/TERMS.md` §2.6「只调用官方 SDK 正常接口（`bs.login` → 白名单查询 → `bs.logout`）；不抓取网页、不绕过访问控制」 | ✅ `query_stock_basic` / `query_stock_industry` / `query_history_k_data_plus(frequency=5/15/30/60)` 均为官方 SDK 正常接口 |
| `baostock` | §3「仅启用已实现并验证的 `quote`/`kline`/`tradeCalendar` 三个能力，其余候选能力暂不启用」（此后已逐步扩展至 11 个能力） | ⚠️ 新增能力须**先实现并验证、再登记启用**，不得先改 config |
| `baostock` | §2.3 串行、§2.4 每日 40,000 次预算、§2.5 黑名单 fail-closed | ✅ 全市场批量接口只需 2 次调用，远低于预算 |
| `easyquotation` | `licenses/easyquotation/LICENSE.md` 第 5–7 行仅授权 aShareSpot / orderbook 五档 / snapshot 字段 | ❌ **未授权 `timekline`**；且该端点已死，无接入价值 |

**未发现需要新授权的路径**——`baostock` 现有 `open-licensed` 记录已覆盖上述官方 SDK 接口。但 `easyquotation` 的 `timekline` 从未在许可记录中，且技术上已失效，双重否定。

---

## 5. 建议

### 5.1 建议放弃

- **`easyquotation → minute`**：端点停更 5 年、字段不全、许可未覆盖。应在 `docs/public-source-candidates.json` 比照 mootdx 登记为失效，避免后续重复评估。

### 5.2 建议接入（需你确认降级语义）

- **`baostock → minute`（failover-only）**：这是本次唯一有实际价值的扩展。消除 `minute` 的单点，且**不需要任何新授权**。代价：仅覆盖 5/15/30/60、不可 crosscheck。
- **`baostock → stockList`**：价值明显低于 `minute`（缺 bj、缺 sector、industry 口径不可比）。若接入必须严格标注降级范围，否则会引入「静默不完整」风险。

### 5.3 实施前置条件（若确认接入）

1. `scripts/baostock_bridge.py` 新增白名单 action（如 `kline_minute`、`stock_list_all`），放开 `_kline_history` 的 `frequency` 限制（**新增独立 action，不放宽现有 `kline_history`**，避免影响已验证的 `kline` 能力）
2. `src/baostock_provider.js` 新增 `_fetchMinute` / `_fetchStockList`
3. 小流量验证 + 单元测试（参照 `test/baostock_suspension.test.js` 等既有范式）
4. 验证通过后再改 `config/data_sources.json` 的 `capabilities` 与 `config/source_policy.json` 的 `order`
5. `licenses/baostock/TERMS.md` 追加本轮核验记录

---

## 6. 本轮验证

- `config/data_sources.json` **未改动**（本轮为核实任务，仅出结论）
- 源码未改动（`src/baostock_provider.js`、`scripts/baostock_bridge.py`、`src/easyquotation_provider.js` 均未修改）
- 探针遵守 `licenses/baostock/TERMS.md` 约束：每次 `bs.login()` → 查询 → `bs.logout()`，串行，无并发，未触发黑名单
- 未归档任何数据；未写入 `data/`

---

本报告仅供研究参考，不构成个人投资建议。
