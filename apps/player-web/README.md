# 玩家网页

`@cultivation-mud/player-web` 是 v1.0.0 的响应式玩家客户端，直接使用 `@cultivation-mud/access-protocol` 连接正式 WebSocket Gateway。

## 功能

- 注册、登录与本地会话恢复
- 恢复密钥一次展示、复制和确认
- 协议握手、心跳、自动重连和连接状态
- 场景、出口、NPC、地图和快捷移动
- 命令输入、历史、快捷命令和帮助
- 世界/附近/群组/私聊/系统消息流
- 角色、修炼、背包、任务、社交与长期系统视图
- 键盘操作、ARIA、移动导航和减少动画偏好

所有正式数据来自服务端 `text`、`event` 和 `command_result` 消息，不内置玩家状态或玩法结果。

## 本地运行

```bash
VITE_WS_URL=ws://127.0.0.1:3001/game \
npm run dev --workspace @cultivation-mud/player-web
```

未设置 `VITE_WS_URL` 时，客户端使用当前页面协议和主机的 `/game` 路径，适用于 Compose 反向代理。

## 验证与构建

```bash
npm run check --workspace @cultivation-mud/player-web
npm test --workspace @cultivation-mud/player-web
npm run build --workspace @cultivation-mud/player-web
npm run test:e2e:browser
```

生产镜像使用非 root Nginx 提供静态文件和安全响应头，`gateway` 服务在同一 Origin 代理 `/game` WebSocket。
