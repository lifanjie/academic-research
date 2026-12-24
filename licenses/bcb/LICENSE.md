# Banco Central do Brasil (BCB) 开放数据许可记录（open-licensed 依据）

- 来源：Banco Central do Brasil（巴西中央银行）开放数据门户 / SGS（Sistema Gerenciador de Séries Temporais）时间序列 API
- 门户：<https://opendata.bcb.gov.br>
- API：`https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo_serie}/dados?formato=json&dataInicial=DD/MM/YYYY&dataFinal=DD/MM/YYYY`（无需 API Key、无需申请、无付费）
- 许可：**Open Data Commons Open Database License (ODbL) v1.0**（BCB 开放数据门户数据集元数据 `license_id: "odc-odbl"`，`license_title: "Open Data Commons Open Database License (ODbL)"`；2026-12-24 经门户 CKAN API `package_search` 核对，例如 “Exchange rate - Free - United States dollar (buy)”、 “Broad national consumer price index (IPCA) - Diffusion index” 均为 `odc-odbl`）
- 许可全文：<https://opendatacommons.org/licenses/odbl/1-0/>

## ODbL 1.0 要点（摘要，非全文）

- 允许：复制、分发、使用数据库；制作衍生数据库；基于数据库产生作品。
- 条件：
  - **署名（Attribution）**：须保留版权声明、许可声明与免责声明，并注明来源；
  - **相同方式共享（Share-Alike）**：如对外公开使用衍生数据库或产生作品，须按 ODbL 提供；
  - 保持开放：不得对数据库施加技术限制或附加条款改变其开放性。
- 本项目仅为**本人非商业学术研究、本地缓存/归档，不公开、不再分发**；如未来对外分发衍生数据库，须另行按 ODbL 评估合规。

## 项目使用边界

- 行内 `attribution: "Banco Central do Brasil (BCB), SGS"`；不得暗示 BCB 认可本项目；不声称交易所或 L2 官方授权。
- 仅做字段归一（`data`→`period`、`valor`→`value` 等）并在 `indicator_name` 标注指标含义；不篡改数值。
- 仅访问公开 SGS REST 端点，遵守源端限流；串行请求、不重试、不绕过访问控制。
- 仅使用数值型时间序列；不使用 BCB 网站上的图片、标识等。

## 使用的序列（SGS 代码）

| SGS 代码 | 指标 | indicator | 单位/频率 |
|---|---|---|---|
| 432 | Meta Selic definida pelo Copom（Selic target rate） | `bcb:selic_target_rate` | % p.a. / 日频（含周末假日的每日值） |
| 433 | IPCA – variação mensal（月度通胀） | `bcb:ipca_mom` | % / 月频（日期为当月 1 日） |
| 1 | Taxa de câmbio – Livre – Dólar americano (venda)（USD/BRL 卖出价） | `bcb:usd_brl_sell` | BRL/美元 / 日频 |

- 实测（2026-12-24，`dataInicial=01/12/2026&dataFinal=24/12/2026`）：432 每日 13.75；433 最近期 2026-11-01 = 0.36；1 最近 2026-12-23 = 5.6568。
- 注意：`/dados/ultimos/{N}` 变体在本机实测对 432 返回了 2027-01 的未来日期值；provider 统一走日期窗口查询并过滤 `period > 当日(UTC)`，避免写入未来日期观测。
