# Statistics Canada Open Licence（加拿大统计局开放许可）

- 来源：
  - 许可正文：<https://www.statcan.gc.ca/en/reference/licence>（Statistics Canada Open Licence）
  - 使用条款说明：<https://www.statcan.gc.ca/en/terms-conditions>（写明 "The Statistics Canada Open Licence governs the use of most data products and other materials that are published by Statistics Canada. This licence allows you to use Statistics Canada information without restrictions on sharing and redistribution, for commercial and non-commercial purposes."；部分第三方材料可能另有版权）
  - Web Data Service（WDS）：<https://www150.statcan.gc.ca/t1/wds/rest/...>（公开 REST 接口，无 API Key）
- 获取日期：2026-12-17（Asia/Shanghai；公开 HTTP GET 读取许可页面文本）
- 项目使用范围（用户 2026-12-17 要求继续收集公开免费数据源；按本许可允许的使用）：本人非商业学术研究、本地缓存/归档、不公开不再分发；注明来源；不暗示 Statistics Canada 认可。完整条款见下方摘录/原文链接。

## 许可原文摘录（Statistics Canada Open Licence）

> This licence is issued on behalf of His Majesty the King in Right of Canada, as represented by the Minister for Statistics Canada ("Statistics Canada") to you (an individual or a legal entity that you are authorized to represent). The following are terms governing your use of the Information. Your use of any Information indicates your understanding and acceptance of the terms below. If you do not agree to these terms, you may not use the Information. Statistics Canada may modify this licence at any time, and such modifications shall be effective immediately upon posting of the modified licence on the Statistics Canada website. Your use of the Information will be governed by the terms of the licence in force as of the date and time you accessed the Information.
>
> **Licence Grant** — Subject to this licence, Statistics Canada grants you a worldwide, royalty-free, non-exclusive licence to:
> - use, reproduce, publish, freely distribute, or sell the Information;
> - use, reproduce, publish, freely distribute, or sell Value-added Products; and,
> - sublicence any or all such rights, under terms consistent with this licence.
>
> In doing any of the above, you shall:
> - reproduce the Information accurately;
> - not use the Information in a way that suggests that Statistics Canada endorses you or your use of the Information;
> - not misrepresent the Information or its source;
> - use the Information in a manner that does not breach or infringe any applicable laws;
> - not merge or link the Information with any other databases for the purpose of attempting to identify an individual person, business or organization;
> - not present the Information in such a manner that gives the appearance that you may have received, or had access to, information held by Statistics Canada about any identifiable individual person, business or organization; and
> - not disassemble, decompile or in any way attempt to reverse engineer any software provided as part of the Information.
>
> **Intellectual Property Rights** — ……Intellectual property rights that Statistics Canada may have in the Information shall remain the property of Statistics Canada. Intellectual property rights that third parties may have in the Information shall remain their property.
>
> **Acknowledgment of Source**
> (a) You shall include and maintain the following notice on all licensed rights of the Information:
> **Source: Statistics Canada, name of product, reference date. Reproduced and distributed on an "as is" basis with the permission of Statistics Canada.**
> (b) Where any Information is contained within a Value-added Product, you shall include on such Value-added Product the following notice:
> **Adapted from Statistics Canada, name of product, reference date. This does not constitute an endorsement by Statistics Canada of this product.**
>
> **Advertising and Publicity** — You shall not include on any reproduction of the Information or any material relating to your Value-added Product, or elsewhere: (a) the name, crest, logos or other insignia or domain names of Statistics Canada or the official symbols of the Government of Canada……without written authorization from Statistics Canada.

（以上为 2026-12-17 读取的许可正文关键段摘录；完整、最新条款以官方页面 <https://www.statcan.gc.ca/en/reference/licence> 为准。）

## 本项目使用的 WDS 序列与署名

| vectorId | 指标（项目 indicator） | 内容 | 单位 | 表 |
|---|---|---|---|---|
| 41690973 | `statcan:ca_cpi_all_items` | Consumer Price Index (CPI), all-items, Canada, monthly, 2002=100, not seasonally adjusted | 指数（2002=100） | Statistics Canada Table 18-10-0004-01 |
| 2062815 | `statcan:ca_unemployment_rate` | Unemployment rate, 15 years and over, both sexes, Canada, monthly, seasonally adjusted | % | Statistics Canada Table 14-10-0287-01 |

- 归档记录与 Provider 免责声明包含署名：`Source: Statistics Canada, Table 18-10-0004-01 and Table 14-10-0287-01. Reproduced and distributed on an "as is" basis with the permission of Statistics Canada.`，并说明仅用于本人非商业学术研究、本地缓存/归档、不公开不再分发、不暗示 Statistics Canada 认可。
- 访问约束：WDS REST 公开接口（无 Key）、仅 2 个 vector 的 latestN 查询、单次 POST、串行、超时 20 秒、不重试、不绕过任何访问控制。
- 本文件不是对第三方的再分发许可；项目不公开/不再分发数据。仅为学术研究数据整理，不构成投资建议。
