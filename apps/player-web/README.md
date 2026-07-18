# 玩家网页

`@cultivation-mud/player-web` 是 v1.5.0 的响应式 PWA 客户端，使用 Access Protocol v2 连接正式 WebSocket Gateway，并与 v1 服务端消息保持可读回退。

## 功能

- 结构化注册、登录、可撤销会话恢复和令牌轮换
- 恢复密钥一次展示、复制和确认
- 协议握手、心跳、自动重连和连接状态
- 场景出口直接操作、NPC/物件互动和交互地图
- 命令输入、历史、自定义快捷命令和命令面板
- 世界/附近/群组/私聊/系统消息流
- 结构化角色、钱包、背包搜索/分类/排序/批量操作、装备、任务追踪和设备会话
- 当前赛季、任务、历史结算和赛季榜单快捷入口
- 虚拟化战斗日志、筛选、回合折叠、复制与导出
- 键盘操作、ARIA、移动导航、主题、字号、减少动效和高对比度
- Web Manifest、Service Worker 离线外壳和错误边界

所有正式数据来自服务端结构化消息。客户端使用 `requestId` 关联结果、`eventId` 去重、`channel` 路由消息，不解析中文文本判断业务状态。恢复密钥不会写入浏览器存储。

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
