# 龙虎榜个股详情 lhbDetail：东财详情 + 席位合成降级源（2026-12-24 第 10 轮）

## 结论

第 6 轮新增的机构版能力 `lhbDetail`（龙虎榜个股详情/分榜单席位）从 synthetic-only 升级为 **akshare 真实源（降级实现）**：同一股票的明细与席位在 `AKShareProvider._fetchLhbDetail` 内由两个既有 bridge action 合成——

1. `lhb_detail`（AKShare `stock_lhb_detail_em`，与 `lhb`/`lhbList` 同源）：当日全市场龙虎榜详情，按 `code+date` 定位该股票，取名称/上榜原因/买入合计/卖出合计/净买入；
2. `lhb_stock_seats`（AKShare `stock_lhb_stock_detail_em`，与 `lhbSeats` 同源）：该股票当日 `flag=买入` 与 `flag=卖出` 两个席位列表，逐席位生成行。

AKShare 声明能力 114 → **115**；已实网 fetch 并写入归档。

## 字段映射

| lhbDetail 字段 | 来源 | 说明 |
|---|---|---|
| date | 请求的 date（YYYY-MM-DD） | `YYYY-MM-DD` 或 `YYYYMMDD`；无效 → INVALID_PARAM |
| code | 请求的 code（`normalizeCode`：`sh`/`sz`/`bj` 前缀） | 默认 `sh600519` |
| name | `lhb_detail` 行「名称」 | — |
| group_name | 席位行「类型」文案；缺失时回退 `lhb_detail`「上榜原因」 | 榜单组/类型的替代（非 ashareapi 分榜单结构） |
| reason | 同上（席位行「类型」或「上榜原因」） | — |
| buy_total | `lhb_detail` 行「龙虎榜买入额」 | 元 |
| sell_total | `lhb_detail` 行「龙虎榜卖出额」 | 元 |
| net_buy | `lhb_detail` 行「龙虎榜净买额」 | 元 |
| seat_name | `lhb_stock_seats` 行「交易营业部名称」 | 空名称跳过 |
| buy | `lhb_stock_seats` 行「买入金额」 | 元，源为空 → null |
| sell | `lhb_stock_seats` 行「卖出金额」 | 元，源为空 → null |

规则：

- `lhb_detail` 一次调用取当日全部上榜股票（约 75 行），只保留 `代码` 归一后等于请求 code 且 `上榜日` 等于请求 date 的行；**同一股票多条上榜原因只取首条**；无命中 → `NO_DATA`（当日未上榜或源端无数据）。
- 随后**串行**调用 `lhb_stock_seats`：先 `flag=买入` 再 `flag=卖出`（每次仅该股票单日席位，各约 5 行）；任一调用失败按桥接错误码抛出；两列表合并后**按营业部名称去重**（首次出现者保留，先买入列表后卖出列表），所以同一营业部同时出现在买入与卖出前五时，只保留首次出现那一行（其 `buy`/`sell` 为源行中的对应值；卖出列表中的重复营业部行会被丢弃）。
- 行数上限 `limit` 1–100 默认 50；行顺序为 买入席位源顺序 → 卖出席位（去重后新增）源顺序。
- 属东财作用域：受 AKShare 桥接的东财冷却约束，冷却期返回 `AKSHARE_RATE_LIMITED`，不重试、不绕过限流。

## 配置

- `src/akshare_provider.js`：`CAPABILITIES` 追加 `lhbDetail`（114 → **115**）；新增 `_fetchLhbDetail` 与分发。
- `config/data_sources.json`：`akshare.capabilities` 追加 `lhbDetail`。
- `config/source_policy.json`：`order.lhbDetail=["akshare"]`（单源，无 crosscheck，不加入 realtime_policy）。
- 测试：新增 `test/lhb_detail_real.test.js` 3 项（action 序列与 params、席位去重与字段映射、另的 code/date → NO_DATA、非法 date/code → INVALID_PARAM、策略声明）；`test/akshare.test.js`、`test/sources.test.js` 能力期望数组 +lhbDetail；`package.json` test 列表追加；`npm test` **491/491 通过**；docs 已重新生成。

## 实网证据（2026-12-24 13:57:58，2026-12-23 数据）

- `fetch lhbDetail --params '{"code":"sh600376","date":"2026-12-23","limit":10}' --json` → **ok=true** / source=akshare / **6 行** / 4.410s：
  - `date=2026-12-23 sh600376 首开股份 seat=沪股通专用 buy=80358123.98 sell=null buy_total=245757505.74 sell_total=311423187.89 net=-65665682.15`
  - 其后 4 个买入席位：国信证券股份有限公司浙江互联网分公司 buy=52894305.45；东方财富证券股份有限公司拉萨金融城南环路证券营业部 buy=43649735.34；东方财富证券股份有限公司昌都两江大道证券营业部 buy=35506972；国泰海通证券股份有限公司总部 buy=33348368.97；
  - 最后 1 个卖出席位（去重后新增）：中国银河证券股份有限公司桂林中山中路证券营业部 sell=43351868.32，buy=null；
  - `group_name`/`reason`=「非S证券连续三个交易日内收盘价格跌幅偏离值累计达到20%的证券」。
- 归档：`aggregate lhbDetail --source akshare --params '{"code":"sh600376","date":"2026-12-23","limit":10}'` → ok=true / records=6 / conflicts=0 / file `lhbDetail/2026-12-24.jsonl` / batch `batch-20261224T055812766Z-01f1a404`。
- `node tools/academic_data_ops.js check --json`：exit 0 / ok=true；archive capabilities **99**（+lhbDetail）、files **126**、parsed **9897**、schema_v2 **9844**、legacy 53、duplicate_snapshots 2722、errors 0；provider checks **127**。

## 限制

1. **降级合成口径**：`group_name`/`reason` 取源「类型/上榜原因」文案，不是 ashareapi 按榜单分组的原始结构；无「昨日买入/卖出排名」字段；同一股票多条上榜原因仅保留首条；营业部按名称去重（可能丢掉同一营业部在卖出前五中的独立行）。
2. 每次 `lhbDetail` 需要 3 次东财调用（1 次 lhb_detail + 2 次 lhb_stock_seats），比单 action 更重；东财冷却期间不可用（本轮 13:57 冷却恢复后实测成功）。
3. 机构版 11 个新能力现状：真实源 5/11（lhbList、lhbDetail、youziSeats、dabanDaily、dabanLadder）；仍 synthetic-only 6 个（bigOrderFlowFull、marketMood、newHigh、limitReason、tailChase、northboundSector）。
