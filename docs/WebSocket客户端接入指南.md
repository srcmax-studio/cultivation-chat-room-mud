# WebSocket 客户端接入指南

## 连接流程

1. 连接 `/game`，等待首个 `hello`。
2. 发送 protocol v2 `hello`，验证返回的兼容范围包含 `2`。
3. 启动应用级 `ping`，周期使用服务端 `heartbeatIntervalMs`。
4. 若本地存在未过期的浏览器会话令牌，发送 `resume`；否则等待 `auth_required`。
5. 每条命令生成唯一 `requestId`，用 Map 关联 `command_started`、`command_progress` 和 `command_result`。
6. 用 `event.eventId` 去重，用 `event.channel` 路由频道。

不要使用 FIFO 队列关联结果。命令可能因重试、限速、连接切换或未来的异步进度而交错。

## 凭据处理

- 恢复密钥只用于人工恢复账号，不得写入 `localStorage`、`sessionStorage`、URL 或日志。
- 浏览器会话令牌可以保存在同源持久存储中；站点必须使用严格 CSP、TLS/WSS 和精确 Origin。
- 收到 `auth_succeeded` 或 `session_resumed` 时，以新令牌原子替换旧令牌。
- 收到 `auth_failed` / `SESSION_INVALID` 或 `session_revoked` 时删除令牌。
- 注销使用关联的 `quit` 命令；收到注销确认后回到认证状态并建立新的匿名连接。

## 重连

使用有上限的指数退避，例如 500ms、1s、2s、4s、8s、15s。`server_draining.retryAfterMs` 和 `rate_limited.retryAfterMs` 优先于本地退避值。重连后重新协商、恢复会话并重新请求当前场景、角色、任务、背包和战斗日志。

如果连接在令牌轮换响应送达前中断，客户端应回到恢复密钥登录；不得反复发送已经被服务端撤销的旧令牌。

## 结构化视图

v1.5.0 已提供 `scene`、`map`、`character`、`inventory`、`equipment`、`quests`、`sessions` 和 `combat-log` 视图。宗门、队伍、团队秘境、多人世界和赛季命令当前使用通用 `title` 与 `lines` 呈现；未知 `view` 必须使用同一路径回退，不能将未知字段视为协议错误。灰度 Catalog 在服务端按认证账号选择，不改变客户端帧格式。

## 浏览器安全

生产反向代理应保留仓库配置中的 CSP、COOP、CORP、Permissions Policy、Referrer Policy、`nosniff` 和 frame deny。公网必须使用 WSS。服务端只有在直连地址命中 `WS_TRUSTED_PROXIES` 时才采用转发客户端 IP。
