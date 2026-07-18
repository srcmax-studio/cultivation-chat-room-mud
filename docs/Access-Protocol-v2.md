# Access Protocol v2

Access Protocol v2 为玩家 WebSocket 接入提供请求关联、结构化认证、可撤销浏览器会话和稳定实时事件。协议 v1 在过渡期继续受支持；Telnet 不使用 JSON 帧，但共享相同的应用服务、角色队列和事务。

## 协商

连接建立后服务端先发送兼容 `hello`。v2 客户端必须发送：

```json
{"type":"hello","protocolVersion":2,"client":"player-web/1.5.0"}
```

服务端返回：

```json
{
  "type": "hello",
  "protocolVersion": 2,
  "minimumVersion": 1,
  "maximumVersion": 2,
  "heartbeatIntervalMs": 30000,
  "serverVersion": "1.5.0"
}
```

生产环境默认要求 `Origin`，且必须精确匹配 `WS_ALLOWED_ORIGINS`。原生非浏览器客户端只有在运营方显式设置 `WS_REQUIRE_ORIGIN=false` 后才能省略该头。

## 请求关联

`requestId` 允许字符 `A-Z`、`a-z`、`0-9`、`:`、`_`、`-`，长度为 8-64。调用方负责在其重试窗口内保持唯一。服务端命令审计、幂等业务操作、开始帧、进度帧和结果帧使用同一个值。

```json
{"type":"command","protocolVersion":2,"requestId":"web:status:0001","command":"status"}
```

```json
{"type":"command_started","protocolVersion":2,"requestId":"web:status:0001","startedAt":"2026-07-18T00:00:00.000Z"}
```

```json
{
  "type": "command_result",
  "protocolVersion": 2,
  "requestId": "web:status:0001",
  "completedAt": "2026-07-18T00:00:00.020Z",
  "result": {
    "type": "info",
    "title": "角色状态",
    "lines": ["角色：青禾"],
    "view": "character",
    "data": {"character":{"name":"青禾"},"wallets":[]}
  }
}
```

## 浏览器会话

注册或恢复密钥登录成功后，`auth_succeeded` 返回不透明会话令牌、会话 ID 和过期时间。数据库仅保存 SHA-256 哈希。令牌用于 `resume`，每次成功恢复都会轮换；旧令牌、过期令牌、注销令牌和被撤销设备令牌都返回 `auth_failed` / `SESSION_INVALID`。

`sessions list`、`sessions revoke <id>` 和 `sessions all` 可查看与撤销设备。正式命令均通过同一个角色串行队列执行。

## 实时事件

```json
{
  "type": "event",
  "protocolVersion": 2,
  "eventId": "2b75c3fd-...",
  "eventType": "chat",
  "channel": "world",
  "occurredAt": "2026-07-18T00:00:00.000Z",
  "payload": {"sender":{"publicId":"ABC123"},"body":"诸位道友好"},
  "fallback": "[世界] 青禾：诸位道友好"
}
```

`eventId` 用于去重，`channel` 用于显示路由，`occurredAt` 用于排序，`fallback` 只用于人类可读回退。

## 错误与关闭

- `protocol_error`：帧格式、版本、大小或握手错误；可能携带 `requestId`。
- `rate_limited`：携带 `retryAfterMs`；客户端不得立即重试。
- `server_draining`：服务进入优雅关闭；客户端应按 `retryAfterMs` 退避重连。
- `session_revoked`：客户端必须删除本地令牌并回到认证界面。

任何凭据都不得放入 URL、查询参数、日志字段、指标标签或错误消息。
