# 管理与运营后台

`@cultivation-mud/admin-web` 是独立的 React/Vite 管理前端，只调用 `/v1/admin/*` API，不连接 MariaDB，也不接受玩家恢复密钥。

## 功能

- 独立管理员账号与会话登录
- 运行健康、在线连接和命令指标
- 账号与角色查询
- 举报处理、禁言、封禁、解禁和申诉查看
- 账本、交易与经济异常查询
- 带目标确认、原因和 requestId 的补偿
- 内容包上传预检、启用、停用、重载和回滚
- 世界事件启动与结算
- 管理操作与玩家命令审计
- 桌面与移动布局

## 本地运行

```bash
ADMIN_API_PROXY=http://127.0.0.1:3003 \
npm run dev --workspace @cultivation-mud/admin-web
```

默认地址为 http://127.0.0.1:4174。登录账号由服务端 `ADMIN_BOOTSTRAP_USERNAME` 和 `ADMIN_BOOTSTRAP_PASSWORD` 首次创建；生产环境应在创建后从部署 Secret 中移除引导密码。

## 验证与构建

```bash
npm run check --workspace @cultivation-mud/admin-web
npm test --workspace @cultivation-mud/admin-web
npm run build --workspace @cultivation-mud/admin-web
```

Compose 中使用 `admin` profile 启动，默认只监听 `127.0.0.1:8081`。公网管理入口必须额外配置 TLS、访问控制和精确的 `API_ALLOWED_ORIGINS`。
