# 量化生产候选核验清单

本清单用于 Q14 的候选评估，不触发发布或数据同步。

- [x] DuckDB/Parquet 量化湖可由 `quant_build` 重建并由 `quant_verify` 校验。
- [x] 查询缓存为进程内只读缓存，带 TTL、LRU 上限和命中/未命中计数，不改变查询语义。
- [x] 量化工具通过 MCP 与 REST 暴露，仍只读，不提供下单、写归档或删除操作。
- [x] `quant_benchmark` 记录查询耗时和批量分层结果。
- [x] 发布前必须执行全套 npm 门禁、`academic_data_ops check --json`、生产机 read-model build/verify 和双冒烟。
- [ ] 未执行生产发布。生产发布仍需用户明确要求，并按 `docs/aliyun-production-release.md` 操作。

所有输出仅为学术研究数据整理，不构成投资建议。
