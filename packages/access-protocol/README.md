# 玩家接入协议

当前协议版本为 `1`，WebSocket 路径默认为 `/game`。

连接建立后服务端先发送 `hello`，声明当前版本、兼容范围和心跳周期。客户端可回送：

```json
{"type":"hello","protocolVersion":1,"client":"player-web/1.0.0"}
```

客户端发送：

```json
{"type":"command","command":"状态"}
```

或：

```json
{"type":"ping","timestamp":1720860000000}
```

服务端消息类型：

- `text`：欢迎、登录流程和实时聊天文本。
- `command_result`：结构化命令结果，包含类型、标题、正文、提示和断开标记。
- `protocol_error`：无效 JSON、超长命令、限速等协议错误。
- `pong`：应用级 ping 回应。

客户端可在 `command` 与 `ping` 中携带 `protocolVersion`。超出服务端兼容范围时返回 `UNSUPPORTED_PROTOCOL_VERSION`。新增字段保持向后兼容；破坏性变更必须提升版本并至少保留一个发行周期的迁移窗口。
