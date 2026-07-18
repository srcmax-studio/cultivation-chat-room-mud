# Discord 机器人

此应用通过独立服务凭据调用游戏内部 API，不直接访问数据库，也不会接触玩家恢复密钥。启动时会注册 `/绑定`、`/解绑`、`/帮助`、`/状态`、`/签到`、`/任务`、`/背包`、`/赛季`、`/排行榜` 和 `/命令`。

`/赛季` 可选择状态、任务、历史或榜单，并在查询历史榜单时接收稳定赛季 ID；它与网页和 Telnet 的 `season` 命令调用同一角色、赛季服务和持久化资料。

## 本地运行

```bash
DISCORD_BOT_TOKEN=replace-with-bot-token \
DISCORD_APPLICATION_ID=replace-with-application-id \
DISCORD_GUILD_ID=replace-with-test-guild-id \
INTERNAL_SERVICE_TOKEN=replace-with-shared-service-token \
GAME_INTERNAL_API_URL=http://127.0.0.1:3003 \
npm run dev --workspace @cultivation-mud/discord-bot
```

省略 `DISCORD_GUILD_ID` 时注册全局命令；开发环境建议配置测试服务器 ID 以便命令立即生效。服务提供 `GET /livez` 和 `GET /readyz`，默认监听 `127.0.0.1:3004`。

生产环境的 Bot Token 和内部服务凭据必须由 Secret 注入。机器人进程与 MariaDB 保持网络隔离，只允许访问游戏内部 API；Discord 输出默认使用临时可见响应，并禁用 mention 解析。

## 验证与部署

```bash
npm run check --workspace @cultivation-mud/discord-bot
npm test --workspace @cultivation-mud/discord-bot
npm run build --workspace @cultivation-mud/discord-bot
docker compose --profile discord up -d --build discord-bot
```

测试替身覆盖绑定、解绑、通用命令、私密响应、限流、重试、幂等和错误映射。未启用 `discord` profile 或未配置 Discord 凭据时，主游戏、玩家网页和 Telnet 仍可独立启动。
