# 修真聊天群 MUD

《修真聊天群 MUD》v1.6.0 是以“九州灵网”为舞台的持久化多人文字游戏。玩家可以通过响应式 PWA、标准 Telnet 客户端或 Discord 机器人操作同一角色；运营人员使用独立管理后台和管理 API。

![修真聊天群 MUD 玩家网页](/cultivation-chat-room-promo.png)

## v1.6.0 能力

- 玩家网页：结构化注册/登录/会话恢复、任务式引导、交互地图、背包工作区、任务追踪、命令面板、无障碍设置、虚拟化战斗日志、PWA 离线外壳和移动端布局。
- WebSocket 与 Telnet：共用账号、命令注册表、事务和玩法服务；Access Protocol v2 提供 requestId 关联、结构化认证/事件、可撤销会话，并兼容 v1。
- Discord：独立进程和内部服务凭据，支持绑定、解绑、帮助、状态、签到、任务、背包、赛季、排行榜和通用命令。
- 管理后台：独立管理员认证、角色查询、举报、临时禁言/封禁、经济异常、账本补偿、内容包安装、运营日历、灰度发布、风险治理、世界事件、宗门治理、赛季运营和审计日志。
- 持久化玩法：探索、任务、动态/世界事件、修炼、闭关、突破、渡劫、主动/被动术法、武技、装备、生产、战斗、论道、秘境、群组、师徒、结契、宗门、洞府、公司、交易、拍卖、邮件、成就和赛季。
- 宗门成长：内容包职位与精细权限、等级/人数/设施槽位、申请审批、贡献与资源、审计仓库、设施和研究队列、周期任务、公告日志及双向外交。
- 多人世界：邀请/申请/自动匹配队伍、战斗定位与准备、多阶段团队秘境、团灭重试与撤离、确定性战利品证明、世界首领、区域公共事件及反挂机参与判定。
- 赛季终局：内容包定义周期、定级、积分、段位、数据库时间衰减、继承、任务、世界事件、首领、奖励档和回滚补偿；结算快照不可变，新赛季原子切换，历史榜单和旧赛季资料继续保留。
- 玩法闭环：十二境突破链、关键地图准入、战斗/秘境/多人任务事件、秘境运行快照和群任务实例领取均有持久化、确定性与幂等回归。
- 周期任务：日常、周常和赛季任务按 IANA 时区冻结周期、定义、奖励和固定 seed；跨期过期、旧实例采用、历史完成及重复提交不会重复发奖。
- 内容包：依赖拓扑、版本兼容、冲突与校验值、显式扩展、跨包引用、启停、原子重载和回滚；宗门与多人世界定义同样无需修改命令代码。
- Schema v2：draft-2020-12 JSON Schema、TypeScript 类型、脚手架、检查、依赖图、差异、预览、兼容报告、升级和固定种子工具；Schema v1 继续兼容。
- 四艺生活职业：数据库时间采集任务、确定性掉落与保底、品质/失败产物、唯一装备词条、装备套装、阵法、材料来源、账本生产委托和供需税费定价。
- 内容运营：管理后台上传前预检影响与加载指标；启用、停用和回滚在锁定候选状态下验证，失败不替换活动目录。
- 运营日历：内容包世界事件草稿、时区窗口、服务器/玩家分组目标、依赖与奖励预览、冲突检测、审批、逐服务器运行、数据库时间自动启停和失败回滚。
- 内容发布：开发、预演、灰度、正式、停用和回滚状态；隔离预演库、内容差异、活动存档引用分析、migration 兼容检查、测试账号、稳定哈希分桶、真实命令错误率观测和阈值自动回滚。
- 回滚存档：新增物品、任务、功法、武技、地点和长期任务状态可迁入审计隔离区，避免旧 Catalog 读取无法解析的稳定 ID。
- 风险治理：经济来源/回收与通胀趋势、负余额和账本守恒、转账图、重复命令、多账号网络、交易/拍卖信号、管理员风险分级，以及有明确规则、临时时长、申诉和解除记录的人工治理案件。
- 运维：17 个 MariaDB migration、预迁移备份、隔离恢复、Prometheus 指标与告警规则、脱敏结构化日志、Docker 多阶段镜像、TLS/WSS 配置示例、500 连接/故障/稳定性测试和机器可读发行证据。

默认基础内容与 8 个扩展包组合后，包含 12 个连续境界、10 条可构筑修行方向、80 个地点、150 种物品、50 部功法/术法、30 项武技、45 条任务、7 门课程、20 类敌人、6 个单人/小队秘境、四条完整生活职业线、3 个公司行业和 1 套三级洞府。多人内容另含 4 个宗门职位、5 个宗门等级、4 座设施、4 项任务、4 项研究、3 个团队秘境、4 个世界首领和 6 个区域公共事件；赛季目录包含完整当前赛季与历史赛季。

## 运行要求

- Node.js 22
- npm 10 或更新版本，仓库锁定 npm 11.6.2
- MariaDB 11.x
- Docker 与 Docker Compose（推荐部署方式）

## Compose 启动

```bash
cp .env.example .env
# 为 .env 中的数据库、内部服务、管理员和 RISK_HASH_SALT 占位值设置独立随机值
docker compose up -d --build
docker compose ps
```

默认只监听本机：

| 服务 | 地址 |
| --- | --- |
| 玩家网页与 WebSocket | http://127.0.0.1:8080 / ws://127.0.0.1:8080/game |
| Telnet | 127.0.0.1:3000 |
| 存活、就绪与指标 | http://127.0.0.1:3002/livez、/readyz、/metrics |

可选服务：

```bash
docker compose --profile admin up -d --build admin-web
docker compose --profile discord up -d --build discord-bot
docker compose --profile backup up -d backup
docker compose --profile monitoring up -d prometheus
```

后台默认位于 http://127.0.0.1:8081，Prometheus profile 默认位于 http://127.0.0.1:9090。Discord profile 需要有效的 Bot Token 和 Application ID；主游戏服务不依赖 Discord 凭据即可启动。Compose 会创建 `CONTENT_STAGING_DATABASE` 指定的隔离预演 schema 并使用同一 migration runner 升级后再启动应用。

公网部署必须使用 TLS/WSS 反向代理并配置精确的 `WS_ALLOWED_ORIGINS`。反向代理部署还必须将 `WS_TRUSTED_PROXIES` 和 `API_TRUSTED_PROXIES` 收窄到实际代理 IP 或 CIDR，服务端才会安全采用转发的客户端地址进行限流。Telnet 本身不加密，公网接入必须放在 TLS 隧道、安全网关或可信专网之后。数据库、内部 API、后台 API 和运维端口不得直接公开。

## 本地开发

```bash
npm ci
npm run content:validate
npm run dev
```

默认入口：

- WebSocket：`ws://127.0.0.1:3001/game`
- Telnet：`127.0.0.1:3000`
- 管理/内部 API：`http://127.0.0.1:3003`
- 运维端口：`http://127.0.0.1:3002`

注册成功后，恢复密钥只显示一次。网页在首次认证后改用可撤销、自动轮换的浏览器会话令牌；Telnet 和旧 v1 客户端仍可使用恢复密钥：

```text
register <账号> <角色名>
login <账号> <恢复密钥>
```

浏览器设备会话可以通过 `sessions list`、`sessions revoke <id>` 和 `sessions all` 管理。恢复密钥不会写入浏览器存储。

所有正式命令都有中文别名和不超过四个 ASCII 字符的短指令，`help` 由同一份命令元数据生成。完整命令、参数和权限见 [完整命令手册](docs/完整命令手册.md)。

常用玩法入口：

| 系统 | 命令示例 |
| --- | --- |
| 世界与任务 | `look`、`go north`、`talk registrar`、`quests`、`accept`、`events` |
| 修炼与构筑 | `cultivate`、`practice`、`ability`、`martialarts`、`equipment`、`meditate`、`retreat`、`tribulation` |
| 生产与经济 | `professions`、`gather`、`recipes`、`craft`、`orders`、`trade`、`auction`、`company`、`cave` |
| 社交与组织 | `chat`、`tell`、`friend`、`contract`、`group`、`mentor`、`sect`、`party` |
| 战斗与长期成长 | `challenge`、`rank`、`season`、`expedition`、`raid`、`worldplay`、`leaderboard`、`achievements` |

## 内容包

内容定义位于 `content/packs/*.json`，统一类型与校验逻辑位于 `src/content/catalog`。扩展地图、NPC、物品、功法、武技、敌人、配方、任务、事件、秘境、课程、公司行业、宗门职位/等级/设施/任务/研究、团队秘境、世界首领、多人事件、洞府或赛季时，不需要修改命令代码。

```bash
npm run content:validate
npm run content:list
npm run content -- inspect <pack-id>
npm run content -- scaffold <目录> [pack-id]
npm run content -- graph [content目录] [游戏版本]
npm run content -- diff <旧包.json> <新包.json>
npm run content -- preview <候选包.json> [content目录] [游戏版本]
npm run content -- compat <候选包.json> [content目录] [游戏版本]
npm run content -- upgrade <v1包.json> [输出.json]
npm run content -- seed <种子> [样本数]
```

第三方内容包格式、依赖、显式扩展和安全限制见 [内容包开发指南](docs/内容包开发指南.md)。

## 质量门槛

```bash
npm run build
npm run check
npm run lint
npm run content:validate
npm run test:coverage
npm run test --workspaces --if-present
```

`test:coverage` 分别执行核心与全局门槛：

- Domain/Application 核心：行、语句、函数不低于 85%，分支不低于 80%。
- 全部服务端源码：行、语句、函数、分支均不低于 75%。

未提供 `TEST_DB_*` 时，覆盖率命令会自动创建并清理独立 MariaDB，确保数据库集成测试不会被静默跳过。

一键发行验证会创建专用 MariaDB，运行完整接入/浏览器 E2E、500 连接、短稳定性、慢消费者、数据库故障与备份恢复测试：

```bash
npm run verify:local
```

72 小时稳定性工具不在普通 CI 中长时间占用执行器，部署环境可显式运行：

```bash
SOAK_DURATION_SECONDS=259200 npm run test:soak
```

## 架构

```text
Player Web / WebSocket / Telnet / Discord / Admin Web
                         |
             Inbound Gateways and API
                         |
        Session / Authentication / Command Pipeline
                         |
              Application Services
                         |
                    Domain Rules
                         |
           Infrastructure / MariaDB / Ledger
```

- `apps/player-web`：响应式玩家网页
- `apps/admin-web`：独立管理后台
- `apps/discord-bot`：独立 Discord 应用
- `packages/access-protocol`：WebSocket 共享协议
- `src/adapters/inbound`：WebSocket、Telnet、管理/内部 API 与运维端口
- `src/application`：协议无关用例与事务边界
- `src/domain`：战斗、修炼、经济和背包不变量
- `src/content` 与 `content`：内容组合、校验、索引和内容包
- `src/infrastructure`：MariaDB、migration、模型、日志和指标

所有货币变化必须经过 `LedgerService`；长时间玩法保存数据库时间、固定随机种子、阶段和幂等结算状态。正式启动只执行有序 migration，不使用 `sync({ alter: true })`。

## 文档

- [v1.6.0 发行说明](docs/RELEASE_NOTES_v1.6.0.md)
- [v1.5.0 发行说明](docs/RELEASE_NOTES_v1.5.0.md)
- [v1.4.0 发行说明](docs/RELEASE_NOTES_v1.4.0.md)
- [v1.3.0 发行说明](docs/RELEASE_NOTES_v1.3.0.md)
- [v1.2.0 发行说明](docs/RELEASE_NOTES_v1.2.0.md)
- [v1.1.0 发行说明](docs/RELEASE_NOTES_v1.1.0.md)
- [v1.0.0 发行说明](docs/RELEASE_NOTES_v1.0.0.md)
- [Access Protocol v2](docs/Access-Protocol-v2.md)
- [WebSocket 客户端接入指南](docs/WebSocket客户端接入指南.md)
- [发行验证指南](docs/发行验证指南.md)
- [版本兼容矩阵](docs/版本兼容矩阵.md)
- [完整命令手册](docs/完整命令手册.md)
- [运维部署与恢复指南](docs/运维部署与恢复指南.md)
- [管理后台与运营平台指南](docs/管理后台与运营平台指南.md)
- [监控与告警指南](docs/监控与告警指南.md)
- [数据保留与隐私说明](docs/数据保留与隐私说明.md)
- [多接入适配器架构指南](docs/多接入适配器架构指南.md)
- [内容包开发指南](docs/内容包开发指南.md)
- [数据库迁移指南](docs/数据库迁移指南.md)
- [游戏总体框架设计](docs/《修真聊天群MUD》游戏总体框架设计.md)
- [历史实施计划](docs/《修真聊天群MUD》后续开发计划.md)
- [历史代码审阅](docs/CODE_REVIEW_AND_PROGRESS.md)
