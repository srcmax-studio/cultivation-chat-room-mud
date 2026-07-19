# 自动化验证摘要

> 日期：2026-07-18
> 基线：`20e3d0b`
> 入口：`npm run verify:local`

> 2026-07-19 的 v1.6.0 候选最终结果见[增量复验](#2026-07-19-v160-候选复验)；此前内容保留为 v1.5.0 历史采样。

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

## 2026-07-19 v1.6.0 候选复验

本节是对上方 v1.5.0 历史采样的增量证据，验证代码提交为 `e65efbf`。根目录仍保留正式 Compose 使用的 8080 Origin 配置，没有为测试人工改写 `.env`。最终命令使用专用 MariaDB、WebSocket、Ops、Telnet、API 和 staging 库：

```bash
LOCAL_TEST_DB_CONTAINER=cultivation-mud-v16-release2-20260719 \
LOCAL_TEST_DB_PORT=36308 \
LOCAL_TEST_WS_PORT=36313 \
LOCAL_TEST_OPS_PORT=36314 \
LOCAL_TEST_TELNET_PORT=36315 \
LOCAL_TEST_API_PORT=36316 \
LOCAL_TEST_STAGING_DB_NAME=cultivation_chat_room_v16_release2_stage \
npm run verify:local
```

该次完整流程退出码为 0，结束后 trap 已清理专用应用和数据库，未停止 `cultivation-mud-v16-qa` 或旧评估栈。

| 项目 | v1.6.0 候选结果 |
| --- | --- |
| Node / 安装 / 构建 | Node 22.23.1；`npm ci`；Server、Admin、Discord、Player production build 通过 |
| check / lint / content | 通过；8 个包、553 项定义、45 任务、12 境、80 房间 |
| 空库迁移 | 001–017 全量通过 |
| 核心覆盖率 | 42 文件、235/235；statements 89.43%、branches 80.52%、functions 94.62%、lines 91.70% |
| 全局覆盖率 | 42 文件、235/235；statements 85.46%、branches 78.02%、functions 89.39%、lines 86.95% |
| Workspace 测试 | Admin 5、Discord 19、Player Web 10 |
| WebSocket / Protocol v2 | 143 / 7 个检查点 |
| Telnet / 跨端契约 / Admin API | 25 / 47 / 23 个检查点 |
| 浏览器 | Player + Admin 通过；WebSocket Origin 预检与实际 URL 断言通过 |
| 负载 | 500 连接；elapsed 1206ms、p50 59ms、p95 76ms、max 81ms |
| 短稳定性 | 10.323 秒、5 客户端、50 命令、170 消息、0 重连、0 readiness 失败 |
| 慢消费者 | 1013 / `slow_consumer` |
| 数据库故障 | 中断时 readiness 失败，恢复后正常 |
| 备份恢复 | 17 migration、不平衡 0、负钱包 0、孤儿分录 0、遗留活动状态 0 |
| npm audit | 0 vulnerabilities |

浏览器门槛不再继承被忽略的根 `.env`：`verify:local` 使用空 dotenv 配置，统一选择动态 Vite 端口，并将相同 Origin 显式传给 WebSocket / API 白名单。在完整通过前的独立负向复验中，错误 Origin 立即明确报告 `HTTP 403 Forbidden`；进入 Playwright 流程后的失败在独立 `/tmp` 目录实际生成了 diagnostics、截图和 trace，端口检查确认没有遗留 Vite 监听进程。最终成功路径完成全部 Player / Admin 流程。

最终通过前的一次完整尝试在 Telnet 中文分片注册等待 5 秒时超时；服务日志显示 TCP 连接正常且没有解码或进程错误。相同协议在现有 QA 栈连续 4 次成功，延迟 0.47–3.07 秒。注册 E2E 的等待窗口随后改为可配置的 15 秒，以覆盖服务端自身最多 5 秒的数据库建连窗口；其他命令仍保持 5 秒。修正后的完整重跑 Telnet 25/25 和后续所有门槛均通过。

72 小时稳定性和独立 `npm run test:restart` 没有在本轮执行，不能由 10 秒比例测试、数据库故障恢复或备份恢复替代；合成角色也不能作为真实玩法采用率证据。
