# academic-research 访问 egress-pool

在 scripts/akshare_egress.py 复用同线程控制连接，禁止重定向和隐式重放。scripts/akshare_bridge.py 透传池的退避时间。src/akshare_bridge.js 隔离子进程环境、在途合并和池冷却。保留逐请求租约、数据源范围、限流与授权约束，不改生产、池服务或归档。

验收采用 test/akshare_egress_harness.py 和 test/akshare_bridge.test.js。四次模拟业务请求仍有四次租约和四次回写，正常 HTTP/1.1 仅一次连接。空池期间不启动同配置子进程，其他配置独立。执行 npm test、四项文档检查、academic_data_ops.js check --json 和本机内存池联调。回滚仅撤销本轮客户端与测试改动。
