# 《修真聊天群 MUD》v1.1.0 发行说明

发布日期：2026-07-18

v1.1.0 在保持 Access Protocol v1、旧账号、恢复密钥、角色、钱包和内容包兼容的前提下，增加 Access Protocol v2、可撤销浏览器会话、结构化玩家网页和可重复发行验证。

## Access Protocol v2

- 命令使用 8-64 位 `requestId`，`command_started` 与 `command_result` 保持同一关联值。
- 注册、认证、恢复密钥、会话恢复、会话撤销、限速和服务排空使用独立结构化消息。
- 实时事件包含稳定 `eventId`、`eventType`、`channel`、`occurredAt`、可选 payload 和可读 fallback。
- 玩家网页不再匹配中文输出判断认证、提取恢复密钥、推断频道或关联命令结果。
- protocol v1 继续支持原有 `hello`、`text`、`command_result`、`event` 与 `protocol_error`。

## 会话与安全

- migration `010-create-player-sessions` 增加浏览器会话族、令牌哈希、设备、过期、轮换和撤销状态。
- 恢复密钥只在注册时显示，网页不再保存恢复密钥；重连使用可撤销且每次轮换的会话令牌。
- `sessions list|revoke|all` 提供多设备查看和撤销，网页关系面板提供对应操作。
- 生产默认要求精确 WebSocket Origin；可通过 `WS_REQUIRE_ORIGIN` 显式控制原生客户端策略。
- 玩家、管理员与内部服务身份继续使用独立数据模型和凭据。
- 日志对 Bearer、密码、令牌、恢复密钥、登录命令和常见 URL/JSON 凭据格式自动脱敏。
- 玩家、管理、API、网关和 TLS 示例补齐 CSP、COOP、CORP、Permissions Policy、Referrer Policy、frame deny 与 `nosniff`。

## 玩家网页

- 可跳过、可重新打开并持久保存的新手任务流程。
- 结构化场景、出口直接操作和交互地图。
- 角色/钱包信息、装备槽、背包搜索/分类/排序/批量操作和任务步骤追踪。
- 自定义快捷命令、命令面板、桌面/平板/移动布局。
- 深色、浅色、跟随系统、字号、减少动效和高对比度设置。
- 网络状态、请求处理中数量、错误边界与恢复操作。
- Web Manifest、图标、Service Worker 离线外壳和运行时静态资源缓存。

## 战斗日志

- 独立固定面板显示战斗双方、状态、回合、胜者和最近战斗。
- 伤害、治疗、状态、资源与系统筛选。
- 回合折叠、暂停/恢复自动滚动、回到底部、复制和纯文本导出。
- 固定行高虚拟列表避免长日志扩展页面。
- 重连后自动请求当前或最近战斗；Telnet 与 Discord 继续使用可读文本。

## 验证

- 新增 protocol v2 黑盒 E2E，覆盖注册、请求关联、轮换、重放拒绝、设备列表、结构化事件和注销撤销。
- 浏览器 E2E 验证恢复密钥不落盘、会话令牌重连轮换、地图、背包、任务、命令面板、设置、战斗面板、PWA Manifest 和移动端无横向溢出。
- `npm run test:coverage` 在未提供测试数据库时自动创建并清理独立 MariaDB。
- `npm run release:evidence` 生成符合 `docs/release-evidence.schema.json` 的机器可读报告。
- 72 小时稳定性仍需在持续运行环境执行；没有实际结果时报告必须标记 `not_run`。

## 升级

升级前创建一致性备份，然后启动 v1.1.0。MigrationRunner 会在现有 9 个 migration 后执行 `010-create-player-sessions`。该表只增加浏览器会话，不修改账号恢复哈希、角色、钱包、账本、存档或内容包数据。旧客户端和恢复密钥可继续使用。
