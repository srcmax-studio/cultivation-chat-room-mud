# 自动化验证摘要

> 日期：2026-07-18
> 基线：`20e3d0b`
> 入口：`npm run verify:local`

## 执行说明

第一次运行在浏览器 E2E 等待“已连接”时超时。原因是仓库根 `.env` 的 `WS_ALLOWED_ORIGINS=http://127.0.0.1:8080` 被隔离测试应用继承，而浏览器测试使用动态 Vite Origin。正式 Compose 的 8080 同源入口同期正常。

第二次使用固定端口和匹配 Origin：

```bash
WS_ALLOWED_ORIGINS=http://127.0.0.1:43173 \
PLAYER_WEB_PORT=43173 \
ADMIN_WEB_PORT=43174 \
npm run verify:local
```

该次完整流程退出码为 0。

## 本轮结果

| 项目 | 结果 |
| --- | --- |
| build / check / lint / content validate | 通过 |
| 服务端测试 | 36 文件、185 项通过 |
| 核心覆盖率 | statements 89.91%、branches 80.23%、functions 93.47%、lines 92.13% |
| 全局覆盖率 | statements 84.80%、branches 76.62%、functions 87.24%、lines 86.21% |
| Workspace 测试 | Admin 5、Discord 19、Player Web 4 通过 |
| WebSocket E2E | 142 个检查点通过 |
| Access Protocol v2 | 7 个检查点通过 |
| Telnet E2E | 21 个检查点通过 |
| 跨接入契约 | 47 个检查点通过 |
| 管理 API E2E | 23 个检查点通过 |
| 浏览器 E2E | `BROWSER_E2E_OK` |
| 负载 | 500 连接；p50 52ms、p95 69ms、max 70ms |
| 短稳定性 | 10.309 秒、5 客户端、50 命令、0 重连、0 readiness 失败 |
| 慢消费者 | 1013 / `slow_consumer` |
| 数据库故障 | 中断时 readiness 失败，恢复后正常 |
| 备份恢复 | 14 migration、不平衡 0、负钱包 0、孤儿分录 0 |
| npm audit | 0 vulnerabilities |

这些数字是本轮第二次执行的控制台结果，与仓库内其他日期或其他运行环境生成的 release evidence 不应混为同一次采样。主评估报告对时延和覆盖率采用了取整口径。

## 当前正式 Compose 复查

人工体验完成后的独立正式 Compose 数据库状态：

- 14 个 migration。
- 443 条已认证命令审计、3 个合成角色。
- 406 条成功、37 条业务拒绝、0 条内部错误。
- 非系统负钱包 0。
- 不平衡账本交易 0。
- `/livez`、`/readyz`、Web 200 和 Telnet 欢迎流均再次通过。
