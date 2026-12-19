# Bank of Japan Time-Series Data Search 接入说明

## 1. 许可与范围

- 网站使用说明：https://www.stat-search.boj.or.jp/info/notice_en.html
- API 使用手册：https://www.stat-search.boj.or.jp/info/nme_aphelp_en.html
- 本次使用：
  - `FM08` / `FXERD04`：US.Dollar/Yen Spot Rate at 17:00 in JST, Tokyo Market（日度，日元/美元）
  - `FM01` / `STRDCLUCON`：Call Rate, Uncollateralized Overnight, Average (Daily)（日度，%）
- 条款要点（2026-12-16 核对）：
  - BOJ 网站信息受版权保护；除商业用途等例外外可复制/转载，须明确注明来源 `Bank of Japan`；
  - 商业用途复制/转载需事先联系 BOJ Research and Statistics Department 请求许可；
  - API 无需注册/密钥；数据可能修订/终止，按 as-is 提供。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Bank of Japan`。
- 许可记录：[licenses/boj/LICENSE.md](../licenses/boj/LICENSE.md)

## 2. 实现

- Provider：[src/boj_provider.js](../src/boj_provider.js)
- 名称：`boj`；授权：`open-licensed`；`authorizationRef=licenses/boj/LICENSE.md`；能力：`macro`。
- 请求：
  `https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=en&db={FM08|FM01}&startDate=YYYYMM&endDate=YYYYMM&code={FXERD04|STRDCLUCON}`
- 输出：
  - `boj:usd_jpy`（日元/美元，日度）
  - `boj:uncollateralized_overnight_call_rate`（%，日度）
- 每条记录输出 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；周期来自 `SURVEY_DATES`（`YYYYMMDD`）转换为 `YYYY-MM-DD`；跳过 null/NA。
- 默认最近 24 个月、每序列最近 12 条有效观测；`limit` 1–60。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `boj` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/boj_provider.test.js](../test/boj_provider.test.js)（两个 BOJ 序列、日期窗口、limit、署名、错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：返回 4 行；2026-12-11 USD/JPY 161.24、无担保隔夜拆借利率 1.227%；2026-12-10 161.07、1.228%。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source boj`）新增 24 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），BOJ 累计 24 条。

## 4. 限制

- 仅实现 2 个 BOJ 时间序列；其他 DB/序列尚未实现。
- 仅限非商业用途；不公开、不再分发。
- 数据按 as-is 提供；不构成投资建议。
