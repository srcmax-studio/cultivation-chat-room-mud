# 玩家接入协议

当前协议版本为 `2`，兼容范围为 `1-2`，WebSocket 路径默认为 `/game`。服务端在客户端协商前按 v1 发送首个 `hello`，因此 v1 客户端无需修改；v2 客户端回送 v2 `hello` 后，后续结构化消息使用 v2。

```json
{"type":"hello","protocolVersion":2,"client":"player-web/1.1.0"}
```

v2 的每条命令必须提供稳定且唯一的 `requestId`：

```json
{
  "type": "command",
  "protocolVersion": 2,
  "requestId": "web:018f4f1c-17f0-7d4d-a0d4-2f33f441e88f",
  "command": "status"
}
```

服务端先返回同一 `requestId` 的 `command_started`，完成后返回同一 `requestId` 的 `command_result`。异步用例可以在两者之间发送 `command_progress`。结果同时包含可读 `lines` 和可选的 `view` / `data` 结构化视图。

## 认证与会话

未认证的 v2 连接收到 `auth_required`。首次注册仍使用正式 `register` 命令，但结果通过以下独立消息返回：

- `registration_succeeded`
- `recovery_secret`
- `auth_succeeded`

恢复密钥只在 `recovery_secret` 中展示一次。登录成功后客户端保存 `auth_succeeded.session.sessionToken`，不得保存恢复密钥。重连使用：

```json
{
  "type": "resume",
  "protocolVersion": 2,
  "requestId": "web:resume:018f4f1c",
  "sessionToken": "<opaque-token>",
  "deviceName": "Firefox on macOS"
}
```

成功时服务端返回 `session_resumed` 和轮换后的新令牌；旧令牌立即失效。`session_revoked` 表示注销、设备撤销或重复登录替换，客户端必须删除本地令牌。

## 消息类型

- 连接：`hello`、`ping`、`pong`、`protocol_error`、`rate_limited`、`server_draining`
- 认证：`auth_required`、`auth_succeeded`、`auth_failed`、`registration_succeeded`、`recovery_secret`
- 会话：`session_resumed`、`session_revoked`
- 命令：`command_started`、`command_progress`、`command_result`
- 实时事件：`event`
- v1 回退：`text`、v1 `command_result`、v1 `event`

v2 `event` 始终包含 `eventId`、`eventType`、`channel`、`occurredAt` 和 `fallback`，并可包含 `requestId` 与 `payload`。客户端必须使用这些字段进行去重、分频道和关联，不得分析中文 `fallback`。

完整 TypeScript 类型位于 `src/index.ts`。破坏性变更必须提升协议版本，并保留至少一个正式发行周期的兼容窗口。
