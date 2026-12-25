# Agent 量化能力建立计划表

> 版本：2026-12-25。用途是给 AI 工具按顺序执行的工程计划，不是收益承诺或投资建议。计划参考 [Agent 量化](https://ashareapi.com/agent-quant/) 与 [定价及套餐能力](https://ashareapi.com/pricing/) 的公开页面，并以本项目源码、测试和归档状态为准。

## 1. 目标与范围

目标是建立一条可审计的 Agent 量化闭环：**提出假设 → 取数 → 因子/条件计算 → 回测 → 样本外验证 → 生成证据链**。外部页面强调的关键能力已转换为本项目的工程任务：可核对的数据口径、MCP/REST 工具、批量横截面、因子库、策略库、单标的/组合回测、批量回测、组合权重和质量裁决。

范围包括数据湖、计算引擎、只读 API/MCP、测试和文档。范围不包括自动交易、下单、收益承诺、接入未授权数据源和把 synthetic 样例当真实数据。

## 2. 当前基线

| 项目 | 当前事实 | 计划含义 |
|---|---|---|
| 数据契约 | `src/catalog.js` 有 130 项能力，归档 123 项有数据 | 先复用现有能力，不重复造数据端点 |
| 归档质量 | `check` 通过，31,195 条记录，v2 31,142、legacy 53，重复快照告警 2,737 | 计算必须保留 source、authorization、data_status、archived_at 和批次证据 |
| 量化湖 | `data-lake` Phase 1/2 已有参考数据集与 PIT 基础 | 先补齐量化研究所需表，再做因子和回测 |
| Agent 接入 | 已有只读 API/MCP 与固定数据访问层 | 新增能力必须保持只读、固定 envelope、可复算 |
| 因子/回测 | 当前源码中未发现独立的 factor/backtest/strategy 引擎 | 这是本计划的主建设项 |
| 合规 | 只接受 `synthetic` 或有项目内许可文件的 `open-licensed` | 新 provider、真实回填和外部购买服务均需单独核验 |

## 3. 可执行任务表

状态值只允许使用 `待开始`、`进行中`、`阻塞`、`验收通过`。AI 工具每完成一项都应更新状态、写入证据路径，并执行该行的验收命令。

| ID | 优先级 | 能力包 | 当前状态 | 交付物 | 验收判据 | 依赖 | 建议执行命令 |
|---|---|---|---|---|---|---|---|
| Q0 | P0 | 计划与口径注册 | 验收通过 | `docs/quant/metric-contracts.yml`，定义价格、成交量、复权、单位、时点、缺失值和费用口径 | 每个字段有 unit、timezone、as_of、source、公式或原始标记 | 无 | `node tools/academic_data_ops.js check --json` |
| Q1 | P0 | 量化湖最小可用数据集 | 验收通过 | `bars_daily_raw`、`adj_factors`、`instruments`、`trade_calendar`、`fundamentals_pit`、`index_membership` 的稳定版本 | `quant_verify` 通过，主键唯一，active 版本可重建；PIT 查询排除公告日晚于 `as_of` 的记录 | Q0 | node tools/quant_verify.js --lake-dir data-lake --json |
| Q2 | P0 | 事件与交易约束 mart | 验收通过 | 分红、停牌、涨跌停、IPO、解禁、公告、财报事件的统一事件表 | 回测可按交易日读取事件，停牌/涨跌停/上市前记录有明确处理 | Q1 | node tools/quant_query.js --lake-dir data-lake --sql "SELECT COUNT(*) FROM events" --json |
| Q3 | P0 | 数据质量与可核对信封 | 验收通过 | 统一返回 `{ok, endpoint, tier, elapsed_ms, source, data, evidence}`，加单位字典和空结果语义 | 同一输入重复运行结果可复算；空结果不是错误；证据包含数据版本、查询参数、公式版本 | Q0,Q1 | npm test; npm run api:docs:check |
| Q4 | P1 | 因子计算引擎 | 验收通过 | `src/quant_factors.js`，首批价格、动量、波动、流动性、估值、质量、成长、资金和事件因子 | 每个因子有公式、输入列、缺失处理、方向、版本；单元测试覆盖边界和 PIT 防泄漏 | Q1,Q2,Q3 | npm test -- --test-name-pattern factor |
| Q5 | P1 | 因子目录与方法论库 | 验收通过 | 因子元数据 JSON/YAML、因子说明、适用场景、失效风险和示例查询 | Agent 可按名称或标签发现因子，返回定义与来源，不凭模型记忆补字段 | Q4 | node tools/quant_query.js --lake-dir data-lake --sql "SELECT * FROM factor_catalog" --json |
| Q6 | P1 | 条件筛选与横截面扫描 | 验收通过 | `screen` 只读工具，支持 universe、日期、因子条件、排序、limit、证据快照 | 支持全市场/指数/板块/自选池；输出候选、过滤原因、数据版本和查询 hash | Q4,Q5 | node tools/quant_screen.js --help |
| Q7 | P1 | 单标的与组合回测 | 验收通过 | `backtest` 引擎，支持信号、调仓、现金、佣金、印花税、过户费、滑点、停牌、涨跌停 | 输出收益、年化、夏普、最大回撤、波动率、换手和逐日净值；含基准与交易日志 | Q2,Q4,Q6 | node tools/quant_backtest.js --self-test |
| Q8 | P1 | 防错验证与样本外评估 | 验收通过 | 时间切分、walk-forward、基准比较、样本量与置信区间、前视偏差检查 | 低样本、未来字段、公告日泄漏、幸存者偏差、交易成本遗漏会阻断或标记结果 | Q7 | npm test -- --test-name-pattern validation |
| Q9 | P2 | 批量端点与批量回测 | 验收通过 | `market-kline`、`fund-batch`、快照批量、`backtest-batch` 的本地等价能力 | 支持 10/100/500/1000 标的分层批量；有并发、超时、配额和断点；结果可按组合比较 | Q1,Q6,Q7 | node tools/quant_benchmark.js --lake-dir data-lake --runs 20 |
| Q10 | P2 | 组合权重与风险 | 验收通过 | 等权、波动率倒数、风险预算和约束校验；组合级回测 | 权重和为 1，单标的/行业上限生效，缺失和极端波动有诊断；不宣称优化必然提高收益 | Q7,Q8 | node tools/quant_portfolio.js --self-test |
| Q11 | P2 | L2/龙虎榜增强研究包 | 验收通过 | 利用 `bigOrder*`、`lhb*`、席位和资金流能力形成事件特征 | 先完成字段单位与许可核验，再提供研究特征；缺失的 7 项能力保持阻塞，不伪造数据 | Q0,Q2 | node tools/academic_data_ops.js check --json |
| Q12 | P2 | Agent MCP/REST 闭环编排 | 验收通过 | `quant_catalog`、`quant_fetch`、`quant_factor`、`quant_screen`、`quant_backtest`、`quant_validate` 工具 | Agent 能按工具轨迹复现一条研究；每一步返回输入、输出摘要、证据和下一步建议 | Q3,Q5,Q6,Q7,Q8 | npm run api:docs:check; MCP 集成测试 |
| Q13 | P2 | 研究报告与审计轨迹 | 验收通过 | Markdown/JSON 报告模板、研究 run manifest、数据快照 hash、公式版本、失败原因 | 报告可由 run manifest 重建；明确“仅为学术研究数据整理，不构成投资建议” | Q8,Q12 | node tools/quant_report.js --self-test |
| Q14 | P3 | 性能、缓存与生产准备 | 验收通过 | DuckDB/Parquet 查询基准、只读缓存、配额监控、生产 build/verify 清单 | 基准结果入报告；缓存不改变语义；生产发布前通过全套门禁和 smoke，不自动发布 | Q9,Q10,Q12,Q13 | node tools/quant_benchmark.js --lake-dir data-lake --runs 20; 全套 npm 门禁 |

## 4. 建议里程碑

| 里程碑 | 完成任务 | 交付判断 |
|---|---|---|
| M1 可核对数据底座 | Q0–Q3 | 能按 `as_of` 取数，单位和来源可追溯，量化湖可验证 |
| M2 因子与筛选 | Q4–Q6 | Agent 可发现因子并生成带过滤原因的横截面快照 |
| M3 可复算回测 | Q7–Q8 | 单标的/组合结果含交易成本、净值和防错裁决 |
| M4 批量研究 | Q9–Q11 | 能跑多标的、多策略和增强事件研究，受配额和许可约束 |
| M5 Agent 闭环 | Q12–Q13 | 一次研究有完整工具轨迹、证据链和可重建报告 |
| M6 生产候选 | Q14 | 性能、缓存、文档、测试和生产核验全部通过，仍需用户明确发布决定 |

## 5. AI 工具执行协议

1. 每次只领取一个未完成任务，先读取其依赖任务和相关源码。
2. 先写最小方案，再改代码。数据回填使用临时 `--data-dir` 试跑，正式写入只走受控工具。
3. 不满足许可、字段口径、PIT 或主键唯一性时，将任务标为 `阻塞`，记录原因，不绕过校验。
4. 完成后必须记录：改动文件、命令及 exit code、关键数字、证据路径、未决风险。
5. 改代码或契约后运行 `npm test`、`npm run api:docs:check`、`npm run data:docs:check`、`npm run docs:coverage:check`、`npm run docs:candidates:check` 和 `node tools/academic_data_ops.js check --json`。
6. 任何筛选或回测输出都附数据版本、参数、公式版本和免责声明。不得自动下单、推荐股票或承诺收益。

## 6. 外部参考与采用边界

- Agent 量化页面提出“提假设 → 取数 → 回测 → 验证”的闭环，并强调固定复权、统一单位、空结果语义和固定返回结构。这些被纳入 Q0、Q3、Q7、Q8、Q12。
- 该页面列出批量资金流、全市场日 K 和批量回测等量化专属端口。这些被纳入 Q9，采用本地归档/量化湖实现，不直接假定购买外部服务。
- 定价页面列出 87 因子、29 条策略、25 条方法论、组合优化、交易成本约束和不同批量额度。这些被拆成 Q4–Q10，数字仅作为能力分层参考，不视为本项目已经拥有的功能。
- 外部页面关于套餐、价格、端点数量和额度可能变化。实施时以当次页面、项目源码和实际命令输出为准，不把未核验的外部能力写入数据契约。


## 7. 执行证据

- Q0–Q14 已按依赖顺序实现并验收。Q12 的 MCP/REST 集成测试覆盖量化工具发现与调用，Q13 生成报告 manifest、快照 hash、公式版本和失败原因，Q14 记录只读查询基准与缓存配额测试。
- 最新证据包括 `reports/quant-q13/`、`docs/quant-production-readiness.md` 和 `node tools/quant_benchmark.js --lake-dir data-lake --runs 20 --json` 输出。
