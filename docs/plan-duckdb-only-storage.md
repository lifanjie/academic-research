# DuckDB-only 持久化迁移计划

## 目标

将 `data/` 的正式归档从按能力 JSONL 分区迁移为单一 DuckDB 文件，历史查询、聚合写入、完整性检查和发布校验都以该文件为事实来源。实时网关继续调用已配置的上游 provider，但不把实时响应写入归档。

## 非目标

- 不改变 capability、记录信封、授权门禁、API/MCP 响应契约。
- 不接入新的外部数据源，不绕过上游限流或访问控制。
- `logs/`、量化湖和历史镜像的格式本轮不迁移。

## 改动范围

1. 新增 DuckDB archive store，表内保存 records、manifest 元数据和 append-only 序号。
2. `LocalArchive` 改为默认使用 `data/archive.duckdb`，保留受控的一次性 JSONL 导入工具。
3. `data_access`、`integrity`、读模型和运维 CLI 改为从 DuckDB 读取或校验，实时查询路径保持 provider-only。
4. 更新文档、发布打包和测试，明确 DuckDB 文件是唯一归档事实来源。

## 验收判据

- 临时目录从现有 JSONL 导入 DuckDB 后，记录数、能力数、latest 去重结果、facets 与原查询一致。
- 聚合追加只改变 DuckDB 文件，重启后仍可查询。
- `node tools/academic_data_ops.js check --json` 通过，且不再依赖 capability JSONL。
- `npm test`、四个 docs check 命令全部通过。
- 实时网关测试证明响应不会写入 DuckDB。

## 回滚

保留迁移前工作区和归档备份。若验收失败，恢复 `src/archive.js`、查询/校验模块及文档改动，不删除用户数据。
