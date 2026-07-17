# 修真聊天群 MUD

一个以“九州灵网”为舞台的多人在线文字 MUD。当前 `reborn` 版本已完成 M0–M4B 功能闭环，并将主游戏入口迁移为结构化 WebSocket；连接资源限制、输出背压、健康检查、Prometheus 指标、并发事务验证与小队秘境参与状态均已纳入 Beta 基线。

总体设计和开发计划位于：

- `docs/《修真聊天群MUD》游戏总体框架设计.md`
- `docs/《修真聊天群MUD》后续开发计划.md`
- `docs/CODE_REVIEW_AND_PROGRESS.md`
- `docs/完整命令手册.md`
- `docs/内容包开发指南.md`
- `docs/系统审查与优化报告-S3-S9.md`
- `docs/本地部署与全功能测试报告-2026-07-13.md`
- `docs/运维部署与恢复指南.md`
- `docs/多接入适配器架构指南.md`

## 运行要求

- Node.js 22 LTS
- npm 10 或更新版本
- MariaDB 11.x（Docker Compose 文件已提供）

> 开发环境默认只监听 `127.0.0.1`。公开部署必须通过 TLS 反向代理提供 `wss://`，并配置允许的浏览器 Origin。

## 本地启动

```bash
cp .env.example .env
docker compose up -d --build
```

开发调试也可以只启动 MariaDB，再执行 `npm ci && npm run dev`。如果本机没有 `docker compose`，可使用任意 MariaDB 实例，并按照 `.env.example` 配置连接信息。

健康与指标：`http://127.0.0.1:3002/livez`、`/readyz`、`/metrics`。

连接游戏（浏览器控制台示例）：

```js
const socket = new WebSocket("ws://127.0.0.1:3001/game");
socket.onmessage = (event) => console.log(JSON.parse(event.data));
socket.onopen = () => {
  socket.send(JSON.stringify({ type: "command", command: "帮助" }));
};
```

客户端输入为 `{"type":"command","command":"状态"}`，输出为 `text`、`command_result`、`protocol_error` 或 `pong` JSON 消息。完整契约见 [`packages/access-protocol`](packages/access-protocol/README.md)。

首次连接（英文、中文和短指令等价）：

```text
register <账号> <角色名>
注册 <账号> <角色名>
r <账号> <角色名>
```

注册成功后服务器只会展示一次恢复密钥。后续连接使用：

```text
login <账号> <恢复密钥>
登录 <账号> <恢复密钥>
li <账号> <恢复密钥>
```

## M1 命令

| 命令 | 中文别名 | 短指令 | 说明 |
| --- | --- | --- | --- |
| `help` | `帮助` | `h` | 查看命令元数据生成的帮助 |
| `status` | `查询`、`状态` | `st` | 查看角色和钱包 |
| `inventory` | `背包`、`物品栏` | `i` | 查看版本化背包 |
| `sign` | `签到`、`每日奖励` | `si` | 领取每日奖励 |
| `work` | `打工`、`工作` | `wo` | 消耗体力获得世俗货币 |
| `shop` | `商店` | `sh` | 查看商品 |
| `buy` | `购买`、`买` | `b` | 购买物品 |
| `use` | `使用`、`吃` | `u` | 使用物品 |
| `ping` | `测试`、`乒` | `p` | 检查连接 |
| `quit` | `退出` | `q` | 安全断开 |

签到、工作和购买产生的货币变化全部经过双向账本，业务命令不直接修改钱包余额。

## M2 命令

| 系统 | 命令 |
| --- | --- |
| 探索 | `look/l/查看`、`go/g/走 <方向>`、`map/m/地图`、`scan/sc/感知`、`talk/t/交谈 <人物>`、`interact/x/互动 <对象>`、`where/wh/位置`、`players/pl/附近` |
| 修炼 | `cultivate/c/修炼`、`techniques/tech/功法`、`martialarts/ma/武技`、`practice/pr/研习 <功法>`、`meditate/med/吐纳 <1-30>` |
| 构筑 | `learnart/la/研习武技`、`setart/art/主武技`、`equipment/eq/装备`、`inspect/ins/鉴定` |
| 突破/闭关 | `breakthrough/bt/突破 prepare/start`、`retreat/rt/闭关 start/status/stop` |
| 任务 | `quests/qs/任务`、`accept/ac/接取 <任务>`、`abandon/ab/放弃任务 <任务>`、`submit/su/提交任务 <任务>` |
| 书院/内容 | `academy/ad/书院 enroll/status/courses/study`、`content/co/内容`、`lore/lo/世界观` |

M2 及后续长期扩展内容由 `content/game-content.json` 和 `content/packs/*.json` 驱动。目前包含 30 个地点、70 种物品、12 部功法、15 项武技、17 条任务、7 门课程、8 个境界、3 类敌人、1 个秘境和 3 个公司行业。服务启动时会校验内容版本、唯一 ID、跨内容引用、物品分类、装备效果、突破路径及最低内容配额；配置错误会直接阻止启动。简要格式见 [`content/README.md`](content/README.md)，完整生产流程见 [`docs/内容包开发指南.md`](docs/内容包开发指南.md)。

## M3 命令

| 系统 | 命令 |
| --- | --- |
| 聊天 | `say/sa/说话`、`chat/ch/聊天`、`tell/te/私聊`、`reply/re/回复`、`messages/ms/消息`、`who/w/在线` |
| 玩家 | `profile/pf/档案`、`transfer/tr/转账`、`friend/fr/好友`、`block/bl/屏蔽` |
| 关系 | `contract/ct/结契`、`group/gr/群组` |
| 治理 | `report/rp/举报`、`appeal/ap/申诉`、`moderate/mod/管理`（管理员） |

聊天记录、好友/黑名单、结契、群组、举报、申诉和管理操作均持久化。玩家转账统一使用双向账本；目标解析支持公开编号和精确昵称，昵称歧义时会返回候选而不会误选。

## M4A / M4B 命令

| 系统 | 命令 |
| --- | --- |
| 战斗 | `challenge/du/切磋`、`duel/dv/应战`、`combat/cb/战斗`、`rank/rk/论道` |
| 世界记录 | `leaderboard/lb/排行榜`、`history/his/历史` |
| 秘境 | `expedition/ex/秘境 list/enter/join/status/explore/extract` |
| 公司 | `company/coi/公司 industries/create/status/invest/order/settle/appoint` |

战斗、秘境和公司订单均保存固定随机种子及结算状态，断线或重启不会依赖内存定时器。公司资本、投资、订单押金与回款全部经过账本，重复结算使用稳定请求号保持幂等。
小队秘境要求同群成员使用 `expedition join <实例>` 确认加入；队长统一推进和撤离，成员、战斗快照和掉落分配全部持久化。

## 质量检查

```bash
npm run build
npm run lint
npm run content:validate
npm test
```

已配置 Docker 的 Node.js 22 环境可一键运行临时 MariaDB、全部检查和 WebSocket E2E：

```bash
npm run verify:local
```

数据库集成测试默认跳过。配置以下变量后，`npm test` 会同时验证全部 migration、并发账本、多人社交、战斗、小队秘境和公司回滚：

```bash
TEST_DB_HOST=127.0.0.1
TEST_DB_PORT=3306
TEST_DB_NAME=cultivation_chat_room_test
TEST_DB_USER=root
TEST_DB_PASSWORD=your-password
```

测试数据库必须是可安全清空的专用数据库，集成测试会截断其中的业务表。

## 新架构

```text
WebSocket Gateway / future adapters
  → JSON Protocol / Admission / Rate Limit
  → Authentication & Session
  → Command Parser / Registry / Executor
  → Permission / Ban / Character Queue / Transaction / Audit
  → Application Services
  → World / Quest / Cultivation / Social / Combat / Expedition / Company
  → Academy / Ledger / Inventory / Ranking / Compatibility
  → Sequelize Models / Migrations / MariaDB
```

主要目录：

- `apps`：后台网页、Discord 等独立接入应用
- `packages`：跨应用共享的版本化接入协议
- `src/adapters/inbound`：WebSocket、运维和未来平台接入适配器
- `src/application/ports`：协议无关的连接和网关端口
- `src/application/presentation`：结构化命令结果
- `src/session`：连接、登录会话和重连
- `src/command`：解析、注册、权限、角色队列和执行器
- `src/application`：身份、经济、背包和命令用例
- `src/domain`：与接入层无关的规则和不变量
- `src/infrastructure`：数据库、迁移、模型和日志
- `src/content` 与 `content`：内容类型、加载校验和可运营 JSON 内容包

旧命令与模型目前仍保留用于行为迁移和对照，但正式启动入口已经切换到 `src/bootstrap/application.ts`。新代码不得继续依赖旧平台消息对象。

## 数据库约束

- 启动只执行版本化 migration，不执行 `sync({ alter: true })`。
- 所有货币操作必须使用 `LedgerService`。
- 玩家钱包不能出现负余额；系统发行账户允许负数以记录货币来源。
- 每笔账本操作必须有唯一 `requestId`，重复请求返回既有结果。
- 管理员补偿未来也必须走账本和审计日志。

## 安全说明

- 生产环境默认不注册旧 `cheat` 命令；正式入口只注册新命令表。
- 旧管理员命令基类已增加不可由子命令绕过的统一权限检查。
- 恢复密钥使用 scrypt 加盐哈希保存，日志不记录密钥。
- WebSocket 消息、命令长度、频率、空闲/登录时间、全局/单 IP 连接和待发输出均有限制。
- 同一角色的写命令串行执行，经济写入使用数据库事务。
