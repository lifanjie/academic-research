# 翻页接口请求级换租约优化计划

## 目标
在量化查询游标翻页中引入请求级快照租约续期，避免分页请求因快照池淘汰而无谓失败，同时不跨 HTTP 请求持有 DuckDB 连接。

## 非目标
不改变查询结果、cursor 绑定规则、快照文件生命周期或连接池上限，不修改归档数据。

## 改动
- `src/quant_query_service.js`：为快照池增加可观测的请求级 lease 时间戳与续期接口，分页请求消费 cursor 时续租，并把租约信息编码到下一页 cursor。
- `test/quant_query_service.test.js`：覆盖租约续期、过期租约拒绝、分页 cursor 续租和连接仍按请求归还。
- `docs/quant-query-api.md`：记录 cursor lease 语义。

## 验收
`npm test`、文档门禁、`node tools/academic_data_ops.js check --json` 全部通过，新增测试验证租约行为。

## 回滚
仅回退上述代码、测试和文档文件，不触碰 `data/`、`logs/`、`releases/`。
