# Bank of Canada Valet API 接入说明

## 1. 许可与范围

- 官方条款：https://www.bankofcanada.ca/terms/
- Valet API 文档：https://www.bankofcanada.ca/valet/docs
- 使用说明：https://www.bankofcanada.ca/valet-api-how-to/
- 本次使用：
  - `FXUSDCAD` — USD/CAD 日均汇率（加元/美元）
  - `V39079` — Target for the overnight rate（日度，%）
  - `V122514` — Overnight rate（月度，%）
- 条款要点（2026-12-16 核对）：
  - Bank of Canada 网站内容可自由使用、复制、分发，须注明来源 `Bank of Canada` 并说明是否修改；
  - Valet API 无需注册或访问密钥；
  - 数据按 as-is 提供；使用须遵守 Bank of Canada Terms of Use / Disclosures / Disclaimers。
- 项目使用范围：用户 2026-12-16 要求收集公开免费数据源并聚合；本项目仅用于本人非商业学术研究、本地缓存/归档，不公开、不再分发。
- 署名：`Bank of Canada`。
- 许可记录：[licenses/boc/LICENSE.md](../licenses/boc/LICENSE.md)

## 2. 实现

- Provider：[src/boc_provider.js](../src/boc_provider.js)
- 名称：`boc`；授权：`open-licensed`；`authorizationRef=licenses/boc/LICENSE.md`；能力：`macro`。
- 请求：
  `https://www.bankofcanada.ca/valet/observations/{code}/json?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD`
- 输出：
  - `boc:FXUSDCAD`（加元/美元，日度）
  - `boc:V39079`（目标隔夜利率，%，日度）
  - `boc:V122514`（隔夜利率，%，月度）
- 每条记录输出 `indicator/period/value/unit`，附 `indicator_name`、`attribution`；周期来自观测日期 `d`（`YYYY-MM-DD`）。
- 默认最近 24 个月、每序列最近 12 条有效观测；`limit` 1–60。
- 配置：[config/data_sources.json](../config/data_sources.json) 中 `boc` 已 `enabled=true`。

## 3. 验证

- 单元测试：[test/boc_provider.test.js](../test/boc_provider.test.js)（3 序列 JSON 映射、日期窗口、limit、署名、HTTP/JSON 错误与不支持能力）。
- `npm test`：**92/92 通过**。
- 真实取数验证（`limit=2`）：成功返回 6 行（3 序列 × 2 期）；2026-12-14 USD/CAD 1.4428、目标隔夜利率 2.75%、2026-11-01 隔夜利率 2.5315%。
- 正式聚合（`node tools/academic_data_ops.js aggregate macro --source boc`）新增 36 条；归档当前总数 3887 条（9 文件；53 legacy + 3834 v2），Bank of Canada 累计 36 条。

## 4. 限制

- 仅实现 3 个 Valet 序列；Bank of Canada 其他序列尚未实现。
- `V122514` 原始数据为月度；本项目保留原始观测日期，不另外派生月度均值。
- 数据按 as-is 提供；不保证持续可用；不构成投资建议。
