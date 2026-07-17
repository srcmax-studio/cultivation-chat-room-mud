# 玩家接入协议

当前协议版本为 `1`，WebSocket 路径默认为 `/game`。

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

新增字段应保持向后兼容；破坏性变更必须提升 `protocolVersion` 并提供迁移窗口。
