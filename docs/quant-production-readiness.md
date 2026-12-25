# 量化生产候选核验清单

本清单用于 Q14 的候选评估，不触发发布或数据同步。

- [x] DuckDB/Parquet 量化湖可由 `quant_build` 重建并由 `quant_verify` 校验。
- [x] 查询缓存为进程内只读缓存，带 TTL、LRU 上限和命中/未命中计数，不改变查询语义。
- [x] 量化工具通过 MCP 与 REST 暴露，仍只读，不提供下单、写归档或删除操作。
- [x] `quant_benchmark` 记录查询耗时和批量分层结果。
- [x] 发布前必须执行全套 npm 门禁、`academic_data_ops check --json`、生产机 read-model build/verify 和双冒烟。
- [x] 已于 2026-12-25 执行生产发布（源码 commit `20dc649`）：`release.js deploy` exit 0、API/admin 冒烟通过、生产读模型 v3 rebuild+verify PASS；默认保留远端 `data/`，另将本地 `data-lake/` 部署到生产并验证只读量化工具。详见 `docs/quant-production-release-20261225.md`；Baostock Python 冒烟因上游登录网络错误非阻塞失败，生产归档数据同步仍待用户明确要求 `sync-data`。

所有输出仅为学术研究数据整理，不构成投资建议。
