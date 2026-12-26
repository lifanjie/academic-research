# DuckDB 归档存储

正式归档可使用单文件 DuckDB 后端。文件路径是 `<data-dir>/archive.duckdb`，表内保存完整记录信封和追加序号，不再按 capability 写 JSONL。实时网关仍只调用上游 provider，实时响应不会写入该文件。

## 迁移

```powershell
node tools/migrate_to_duckdb.js --data-dir data --target data-duckdb
```

迁移工具只读旧的 JSONL 归档，目标目录已存在 `archive.duckdb` 时拒绝覆盖。迁移完成后应使用目标目录做完整性检查。

## 使用 DuckDB 后端

```powershell
$env:ACADEMIC_STORAGE_BACKEND = "duckdb"
node tools/academic_data_ops.js check --data-dir data-duckdb --json
node tools/academic_data_ops.js fetch quote --data-dir data-duckdb --params '{"code":"sh600519","limit":5}' --json
```

`LocalArchive`、数据 API 查询和完整性检查会识别 `archive.duckdb`。API、后台、MCP 和运维 CLI 默认设置 `ACADEMIC_STORAGE_BACKEND=duckdb`。旧 JSONL 目录只保留为迁移备份，不参与运行时读取。

生产单元同时设置 `ACADEMIC_UPSTREAM_MODE=realtime-only`。历史归档接口只读 DuckDB，实时网关才会访问上游 provider。显式历史聚合会被拒绝，避免运行时重新依赖外部历史源。
