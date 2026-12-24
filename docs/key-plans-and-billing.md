# API Key 套餐与自动发放

后台现在支持五档套餐。`free` 免费版为 2,000 次总额度、500 次/日、10 次/分。`trial` 为 ¥9.9/10,000 次，`standard` 为 ¥29.9/100,000 次，`professional` 为 ¥99/500,000 次，`institution` 为 ¥199/月、100,000 次/日并在 30 天后到期。金额以分存储在套餐定义中，买断套餐不过期。

## 手动发放

管理员登录 8766 后，对 `POST /api/keys/issue` 发送 JSON。请求需要后台 Cookie 和 CSRF 头。

```json
{"plan":"standard","label":"研究平台 A","user_id":"usr_xxx"}
```

响应中的 `key` 只显示一次。普通 `POST /api/keys` 也接受 `plan` 字段，适合已有管理脚本。每次手动发放都会生成或使用一个订单号。可通过 `order_id` 指定订单号，省略时自动生成 `MAN-...` 订单号。

管理员订单接口包括 `GET /api/orders`、`GET /api/orders/{order_id}` 和 `POST /api/orders/revoke`。订单列表只返回 key 的 id、前缀、套餐、使用次数和状态，不返回明文 key。撤销订单会同步撤销关联 key。

商业化运营接口还包括 `POST /api/orders` 创建待支付订单、`GET /api/orders/summary` 查看订单数和收入汇总、`POST /api/orders/status` 更新待支付订单状态，以及 `POST /api/orders/refund` 退款并撤销关联 key。订单列表支持 `q`、`status`、`plan`、`source`、`contact`、`since`、`until`、`limit` 和 `offset` 筛选。 订单状态包括 `pending`、`paid`、`cancelled`、`failed`、`revoked`、`refunded` 和 `expired`。待支付订单收到签名回调后才发放 key。

## 支付回调

设置生产环境变量 `ACADEMIC_PAYMENT_WEBHOOK_SECRET`。支付方将 JSON POST 到 `/api/billing/webhook`，并在 `X-Payment-Signature` 发送请求 JSON 的 HMAC-SHA256 十六进制值。请求至少包含 `order_id`、`plan` 和 `status: "paid"`。订单号作为幂等键，重复回调不会创建第二把 key。

成功回调会返回一次明文 `key`，并把支付订单号与 key 的 id、前缀、套餐和用户关联。生产日志和订单文件只保存 key 哈希、前缀及订单元数据，不保存明文 key。回调接口没有管理员 Cookie，但没有正确签名会返回 401。未配置 webhook secret 时，回调会 fail-closed。

## 运行时限制

API Key 的套餐信息随认证主体返回。每日配额按套餐 `daily_limit` 执行，每分钟请求按 `rate_limit_per_minute` 滑动窗口执行，总调用次数达到 `quota_total` 或订阅过期后，key 会被拒绝。现有旧版 key 没有套餐字段时按兼容模式保留，不强制改变其行为。
