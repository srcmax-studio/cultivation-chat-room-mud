# Discord 机器人

此目录预留给可独立部署的 Discord 接入适配器。

建议边界：

- `src/app/`：Bot 生命周期、配置和 Discord Client 初始化。
- `src/commands/`：Slash Command 到统一游戏命令/用例的映射。
- `src/events/`：Discord 事件接收与通知投递。
- `src/adapters/`：身份绑定、消息呈现和后端 Client。
- Discord 用户 ID 与游戏账号的绑定必须持久化并可撤销，不得把 Discord 对象传入 Domain/Application。

机器人进入实现阶段前，需要先确定服务间鉴权和调用方式；共享玩家消息契约优先复用 `packages/access-protocol`，Discord Embed 的呈现逻辑只保留在本目录。
