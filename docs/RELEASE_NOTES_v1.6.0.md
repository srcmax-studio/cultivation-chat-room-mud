# 修真聊天群 MUD v1.6.0

发布日期：2026-07-19

## 版本重点

v1.6.0 是一次玩法闭环与可靠性版本。它没有继续横向堆叠大型系统，而是根据全系统 Telnet / Web 深度体验，修复会阻断自然成长、任务完成、地图探索、周期复玩和多人奖励的关键断点，并把发行验证从“依赖开发者本机配置”升级为可重复的隔离门槛。

## 成长与世界闭环

- `v16_gameplay_closure` 内容包通过显式 `realmExtension` 补齐炼虚到合道，十二境突破链和相邻突破事件连续；没有复制或静默覆盖稳定内容 ID。
- 九个关键终局房间使用 `REALM`、`ITEM` 或 `QUEST` 准入条件；地图查询会显示要求，移动失败不会改变角色位置。
- COMBAT、EVENT、目标化 MEDITATE、秘境阶段、团队秘境、世界首领和多人事件均能生产稳定 Quest event；此前理论上无法完成的任务重新形成正式提交闭环。
- 秘境阶段使用 `extractionFailureBps`，进入时冻结带版本的阶段、敌人、武技、奖励和失败率快照。数据库时间、固定 seed 和幂等结算保证跨重启结果不受内容热更新追溯改变。
- Telnet 输入 decoder 处理 IAC 协商、分片 UTF-8 和无效字节；输出边界把 ESC、NUL、TAB 等 C0 / DEL 控制字符替换为 U+FFFD，并统一使用 CRLF，避免内容注入终端控制序列。

长期扩展内容仍全部通过 `content/packs/*.json`、`ContentComposer`、`ContentLoader` 和只读 `ContentCatalog` 进入运行时；通用状态机、事务和持久化规则留在应用与领域层。

## 周期任务与群任务

- DAILY、WEEKLY、SEASONAL 和 ONCE schedule 成为显式内容定义；上海日界、周一周界和赛季边界均按 IANA 时区计算。
- 每个周期冻结 definition、reward、固定 seed、起止时间和结算结果。跨期 ACTIVE / READY 会过期，COMPLETED 历史永不回退；旧 LEGACY 实例在首次成功 mutation 时确定性采用。
- 任务奖励 requestId 从实例派生，客户端 requestId 只负责命令重放；同一提交永久返回原结果，不重复增加钱包、背包或排行榜计数。
- 灰度发布、运行态 enable、运营日历和回滚均不能改变已有任务的 schedule identity 或活动周期冻结边界。
- 群任务持久化稳定 run ID；领取凭据绑定 run、角色、QuestInstance、账本交易和命令 requestId。单 run 单角色只领一次，同一完成实例不能跨群复用，幂等键不能改投其他领取。

## 数据库与兼容

- `015-add-expedition-definition-snapshots` 为活动秘境增加版本化运行快照；旧 ACTIVE / null 实例在 v1.6 Catalog 加载后一次性重基线并冻结，已有非空快照绝不覆盖。
- `016-create-quest-periods` 增加周期、快照、固定 seed、提交 requestId、尝试次数、过期与恢复状态；所有边界和结算读取数据库时间，不依赖内存定时器。
- `017-create-group-task-claims` 增加群任务领取凭据，分别唯一约束 `(run_id, character_id)`、`quest_instance_id` 和 `request_id`；货币仍只经 `LedgerService`。
- 001–017 空库全量迁移、既有 QA 主库 / staging 前滚和重复执行均通过。migration 只前滚，继续由 `schema_migrations` 防止重复 DDL。
- 账号、恢复密钥、会话、永久角色编号、钱包、账本、背包、历史任务、Access Protocol v1/v2、内容 Schema v1/v2 和既有稳定内容 ID 保持兼容。

## 接入与进程可靠性

- MariaDB socket 建连超时由 `DB_CONNECT_TIMEOUT_MS` 显式控制，默认 5000ms；启动重试次数和退避策略保持独立。
- WebSocket raw upgrade 与 Telnet early reject 在写回前接管 socket error，安全吸收预期的 `ECONNRESET` / `EPIPE`，写完拒绝响应后主动销毁不可信连接。
- 畸形 WebSocket 握手会释放 admission 预留；成功升级后才把连接交给正式生命周期，避免未完成握手耗尽配额。
- WebSocket HTTP、upgrade 和 Admin API 的非法 request-target 统一返回结构化 400，不再由 `ERR_INVALID_URL` 终止进程。
- 对 raw RST、半关闭连接、畸形握手、拒绝后继续服务、连接计数归零和错误目标恢复均增加真实 TCP 回归。

## 可重复发行验证

- `verify:local` 不再加载被忽略的根 `.env`；动态选择 Player / Admin 端口后，将同一精确 Origin 传给应用白名单和浏览器，不放宽生产 Origin 策略。
- 浏览器 E2E 在启动 Vite 前完成真实 Origin WebSocket 预检，并断言页面实际连接的游戏 URL；错误 Origin 会立即报告 HTTP 状态。
- 进入 Playwright Player / Admin 流程后的失败会保存 console / page error、socket error、失败请求、截图和 trace；预检或 Vite readiness 失败会直接输出握手状态或对应 Vite 日志。清理直接覆盖实际 Vite 子进程。
- Telnet 注册等待窗口可通过 `E2E_REGISTRATION_TIMEOUT_MS` 配置，默认 15 秒；其他命令仍保持 5 秒超时，用于区分数据库建连负载和协议挂起。

## 质量门槛

- 核心覆盖率：语句 89.43%、分支 80.52%、函数 94.62%、行 91.70%。
- 全局覆盖率：语句 85.46%、分支 78.02%、函数 89.39%、行 86.95%。
- 服务端 42 个文件、235 项测试；Admin Web 5 项、Discord Bot 19 项、Player Web 10 项。
- WebSocket 143、Access Protocol v2 7、Telnet 25、三端契约 47、Admin API 23 个检查点全部通过；Player / Admin 浏览器桌面与移动流程通过。
- 500 连接负载 p50 59ms、p95 76ms、max 81ms；10.323 秒短稳定性为 0 重连、0 readiness 失败。
- 慢消费者按 1013 / `slow_consumer` 关闭；数据库中断恢复与 17 migration 备份恢复演练通过。
- 内容校验组合为 8 个包、553 项定义、80 地点、150 物品、50 功法、30 武技、45 任务、12 境、6 秘境、3 团队秘境、4 世界首领和 2 赛季。
- npm 高危及严重漏洞为零。

完整机器证据记录在 `reports/release-evidence-v1.6.0.json`。72 小时稳定性和独立 `npm run test:restart` 场景未在最终门槛执行，保持 `not_run`；10 秒比例测试、数据库故障恢复和备份恢复不能替代这些结论。

## 后续方向

本版本仍不建议立即新增大型玩法。当前缺少真实生产采用率，公司、生产链、交易拍卖、掉落装备、学识和高门槛多人玩法只是高风险候选，不能凭合成角色宣称低使用。下一阶段应先采集 20–50 名真实玩家至少 7 天的 canonical command、内容 ID、接入端、漏斗、耗时、失败码和经济流数据，再决定桥接、收缩或扩展玩法；同时继续统一 Web / Telnet 引导、由服务端命令元数据驱动 Web，并设计未来多轮群任务的内容与周期。
