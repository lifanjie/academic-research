# 量化因子 SQL 示例

这些 SQL 由 `node tools/quant_query.js --lake-dir data-lake --file sql/factors/<name>.sql --json` 或 `--format csv` 在本地只读 `data-lake/quant.duckdb` 上执行；不访问上游、不写归档。

- `momentum.sql`：原始不复权日线上的简单 4 个交易日动量示例（需要先回填 `bars_daily_raw`）。
- `pit_value.sql`：点时财务（`announcement_date <= as_of`）与估值的截面示例；**公告日期为空的记录被排除**，因此公告日覆盖不足时结果可能为空（这是有意 fail-closed，不是查询错误）。

仅为学术研究数据整理，不构成投资建议；不承诺任何因子收益。数据覆盖与口径见 `docs/quant-lake.md`。
