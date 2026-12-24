# 境外免 Key 宏观源接入评估（2026-12-21）

> 目的：评估 IMF / DBnomics / BLS / SEC EDGAR 四个境外免 Key 源接入本项目 `macro` 能力的可行性。
> 现状：本项目已启用 **16 个 macro 源**（worldbank / bis / ecb / eurostat / oecd / boe / treasury / boc / rba / snb / boj / fed / norges / statcan / akshare / synthetic），`macro` 是**唯一已实现多源交叉校验**的能力（`config/source_policy.json` 含 8 组 `equivalents` 等价指标）。
> **本轮仅评估，未接入任何源，未改动 `config/data_sources.json`，未抓取任何数据。**

## 1. 评估结论速览

| 源 | 免 Key | 限流 | 条款可核性 | 与既有源重叠 | 建议 |
|---|---|---|---|---|---|
| **DBnomics** | 是 | 未核（官方未公布明确阈值） | **高**（`docs.db.nomics.world/legal-terms` 原文可读） | **高**（IMF/ECB/Eurostat/World Bank/OECD/BLS/BEA/BIS 等本项目多已直连） | **不作为新源**；仅可作「官方源不可用时的中转」评估，需逐序列核对原始机构条款 |
| **IMF Data API / DataMapper** | 是（公开 SDMX 无需密钥） | 未核 | **未核实**（官网 `imf.org/external/terms.htm` 与 `/en/About/copyright-and-terms` 于 2026-12-21 返回 Akamai **Access Denied**，无法取得条款原文） | 中（WEO 预测、国际收支、财政统计为既有源未覆盖） | **暂缓**——条款原文未取得，不满足 `licenses/README.md` 的「可核对原文」要求 |
| **BLS Public Data API** | v1 免 Key（25 次/天）；v2 需注册（500 次/天） | 明确 | 中（美国联邦数据一般属公共领域，需核对 API 条款页） | 低（本项目无美国 CPI/失业率/非农就业源） | **P2 首选候选**——覆盖互补、限流明确；需先核 API 条款页并保存原文 |
| **SEC EDGAR APIs** | 是 | 须遵守 fair access（真实 User-Agent + 频率要求） | 中（公共领域披露数据，但有 fair access 政策） | 无（本项目无美股披露能力） | **低优先**——属新增能力面（美股 XBRL 披露），非当前风险；若要做需先定义新 capability |

## 2. 逐源评估

### 2.1 DBnomics

**条款原文**（`https://docs.db.nomics.world/legal-terms`，2026-12-21 读取）：

> DBnomics copyright © 2015 – present, Cepremap
>
> Data distributed by DBnomics is subject to the same license and terms of use as its original source provider. The DBnomics aggregated datasets are distributed under the Open Database License (ODbL). Each source code repository has its own license, available on our GitLab platform; most of the data fetchers are distributed under the GNU Affero General Public License version 3 or later (AGPLv3+). DBnomics republishes data from various official and public sources. DBnomics and Cepremap are not responsible for the accuracy or continued availability of the source data.

**评估**：

- API：`https://api.db.nomics.world/v22`，公开、无需鉴权；OpenAPI 规范 `apispec_1.json`（版本 22.1.17）。
- **关键点：DBnomics 明确声明其数据「受原始提供方相同许可与使用条款约束」。** 意味着通过 DBnomics 取数**不会比直连原始机构获得更多授权**——许可仍需回到原始机构条款。
- 与本项目既有源高度重叠：DBnomics 收录 IMF / ECB / Eurostat / World Bank / OECD / BLS / BEA / BIS / STATCAN / FED 等，其中多数本项目**已直连并有许可文件**。经 DBnomics 中转反而引入额外一层条款约束（ODbL + AGPLv3+ 抓取器），且要同时满足原始机构条款。
- ODbL 对「数据库」整体有署名与相同方式共享要求；本项目定位「本地缓存/归档、不再分发」，ODbL 的再分发义务在不分发场景下不触发，但仍需署名。
- 官方未公布明确限流阈值；社区观察为「宜聚焦查询，不宜大规模下载」。

**结论：不建议作为新源接入。** 它对本项目的增量价值主要是「当某个官方直连源临时不可用时的中转」，但这会引入许可链条复杂化。若未来确需中转，须逐序列回到原始机构条款核对，并在记录中保留 `provider_code` 与原始机构 `terms_of_use` 链接。

### 2.2 IMF Data API / DataMapper

- 接口：SDMX 2.1 / 3.0 API（`data.imf.org`）、DataMapper JSON API（`https://www.imf.org/external/datamapper/api/v1`）；公开 SDMX 访问无需密钥。
- 覆盖：跨国宏观、国际收支、财政与金融统计、WEO 预测——其中 **WEO 预测与国际收支是本项目既有 16 源未覆盖的部分**。
- **条款核验受阻**：2026-12-21 实测 `https://www.imf.org/external/terms.htm` 被重定向至 `imf.org/en/About/copyright-and-terms`，返回 Akamai `Access Denied`（Reference #18.16011002.1797821019.ed39cbc）。**无法取得条款原文。**
- 第三方数据目录（deepsdata.com 收录的 IMF WEO 条目）标注：「许可仅列发布方通用条款，不作为本数据集的使用授权」「本条目不提供商用或再分发授权」——这是第三方对该数据集许可状态的谨慎表述，**不能替代 IMF 官方条款原文**。

**结论：暂缓接入。** 按 `licenses/README.md`「保存的是可核对的条款原文/授权说明，不得编造或改写以让门禁通过」，在取得 IMF 官方条款原文之前不得登记为 open-licensed。解锁条件：取得 IMF 官方 terms/copyright 页面原文并保存到 `licenses/imf/`。

### 2.3 BLS Public Data API

- 接口：`https://www.bls.gov/developers/`；v1 免注册（**25 次/天**），v2 需注册（**500 次/天**，每年需续期；每次最多 50 条序列、20 年数据）。
- 覆盖：美国 CPI、失业率、非农就业等调查数据——**本项目现有 16 个 macro 源均无美国劳动力与通胀月度序列**，覆盖互补性最好。
- 限流明确且宽松（25 次/天对低频宏观序列足够）。
- 已在 `docs/public-source-candidates.json` 的 `official_macro_backup_ideas` 中标 `to_evaluate`。
- 仍需核对：API 条款页原文（美国联邦政府数据一般属公共领域，但需确认 API 使用条款与署名要求）。

**结论：P2 首选候选。** 下一步：抓取 `https://www.bls.gov/developers/` 条款原文 → 保存 `licenses/bls/` → 用户确认覆盖范围 → 再实现 Provider 与 capability 契约。

### 2.4 SEC EDGAR APIs

- 接口：`https://www.sec.gov/search-filings/edgar-application-programming-interfaces`；官方 JSON/XBRL。
- 须遵守 fair access：配置**真实 User-Agent**、遵守频率要求。
- 覆盖：美股发行人披露与 XBRL——属**本项目当前完全没有的能力面**，不是现有单源能力的备份。

**结论：低优先。** 若要做，需先在 `src/catalog.js` 定义新 capability（如 `usDisclosure`）并明确契约，属功能扩展而非风险缓解。已在 `official_macro_backup_ideas` 中标 `to_evaluate`，维持该状态。

## 3. 关键判断：本轮 P2 的价值有限

必须直说：**`macro` 是本项目唯一已实现多源交叉校验的能力（16 源 + 8 组等价指标），不是风险点。** 真正的风险是 79 个单源能力（见 `docs/single-source-backup-mapping-20261221.md`）。

因此 P2 的定位应是**能力面扩展**（补美国宏观、美股披露），而非风险缓解。若目标是降低风险，投入产出比更高的顺序是：

1. 挑出「可本地派生」的单源能力（`technical`、`buffettIndex`、`equityBondSpread`、`marketValuation`、`indexPe`、`indexPb`、`industryPe`、`highLowStats`、`marketActivity` 等），由已归档数据计算——**零许可成本、零外部依赖**；
2. 扩 `baostock` / `easyquotation` 已有 open-licensed 源的能力覆盖（`stockList`、`minute` 实时口径）；
3. 为官方源（sse/szse 已有 TERMS.md，结论待授权）申请书面许可或由用户给出合规判断；
4. 最后才是 P2 的境外源扩展。

## 4. 合规红线

- 本文档所有源在取得可核对许可原文并经用户确认覆盖本项目用途（仅本人非商业学术研究、本地缓存/归档、不再分发）之前，**一律 `enabled=false`、`authorization=null`，不得抓取或入库**。
- DBnomics 的 ODbL/AGPLv3+ **不改变**其原始提供方的条款约束；经中转取数不构成额外授权。
- IMF 条款原文未取得，本轮**不登记**该源。
- 不得抓取未授权站点、不得绕过访问控制或限流。

---

本报告仅供研究参考，不构成个人投资建议。
