# Deutsche Bundesbank 数据使用条款记录（open-licensed 依据）

- 来源：Deutsche Bundesbank（德意志联邦银行）统计在线 / SDMX REST API
- API：`https://api.statistiken.bundesbank.de/rest/data/{flowRef}/{key}`（`format=json`，无需 API Key、无需注册申请）
- 条款页面（2026-12-24 访问）：<https://www.bundesbank.de/en/homepage/user-information/conditions-for-the-general-use-of-the-website-764706>（Conditions for the general use of the website，section 4.1 "Using the general content of this website"）
- 德语页面（历史条款线索）：<https://www.bundesbank.de/de/startseite/benutzerhinweise/benutzerhinweise-642874>

## 条款原文摘录（英文页面，2026-12-24 抓取）

> Using the general content of this website
>
> Unless otherwise stated, the user rights for the content of this website lie with the Deutsche Bundesbank. The rules stated under 4.2 apply to images (photographs, photographic works, charts) and videos. You are free to save, forward or reproduce the information produced in physical or electronic form by the Deutsche Bundesbank for your personal or professional use. This information must not be altered or distorted in any way. Any of the uses listed above forwarding and reproduction of information produced by the Deutsche Bundesbank must cite the following: “Source: Deutsche Bundesbank”. Using images and videos … (以下略：图表/照片/视频作为独立文件的使用受限，本项目不使用这些内容)

（另据 ESZB 统计再利用规则说明：ESZB 发布的统计作为高质量公共品免费提供；本项目的使用限于下述范围，不对外再分发。）

## 项目使用边界

- 仅用于本人非商业学术研究、本地缓存/归档；**不公开、不再分发**原始数据。
- 必须署名：行内 `attribution: "Deutsche Bundesbank"`，并在展示/产出中注明 “Source: Deutsche Bundesbank”。
- 不篡改、不歪曲源数据；本项目仅做字段归一（如把 SDMX 观测值转为 `indicator/period/value/unit/indicator_name/attribution` 行），换算/派生会在 `indicator_name` 或 meta 中明确标注。
- 仅访问公开 SDMX REST 端点，遵守源端限流；不绕过访问控制、不声称 Bundesbank 认可本项目，也不声称交易所或 L2 官方授权。
- 不使用 Bundesbank 网站上的图片、照片、图表或视频。

## 使用的序列

| flowRef | key | 含义 | 单位 |
|---|---|---|---|
| `BBEX3` | `D.USD.EUR.BB.AC.000` | USD/EUR daily Frankfurt reference rate（源称 USD/EUR daily reference rate；与 ECB EXR `D.USD.EUR.SP00.A` 对照 2026-12-18/21/22/23 数值一致：1.0704 / 1.0707 / 1.0690 / 1.0678） | USD/欧元（USD per EUR） |

- 行 indicator：`bundesbank:EUR:USD`；unit：`USD/欧元`；attribution：`Deutsche Bundesbank`。
- API 无需 Key；实测 2026-12-24 返回 HTTP 200 / SDMX-JSON（`startPeriod`/`endPeriod` 为 camelCase 参数时按窗口返回，含周末 null 观测，provider 跳过空值）。
