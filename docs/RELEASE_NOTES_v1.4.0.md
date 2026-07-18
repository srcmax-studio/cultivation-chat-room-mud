# 修真聊天群 MUD v1.4.0

发布日期：2026-07-18

## 版本重点

v1.4.0 增加正式运营控制面：活动排期、逐服务器执行、玩家分组事件、内容预演与灰度、运行时错误率自动回滚、经济与行为风险报表，以及带申诉和解除流程的临时治理案件。

## 运营日历

- 活动草稿保存内容包世界事件定义、UTC 窗口、IANA 时区、服务器/玩家分组、精确内容 checksum 和奖励预览。
- 提交与审批检查时间、服务器、事件定义和内容依赖冲突。
- 每个服务器使用独立运行记录和数据库阶段；重启后继续 `ACTIVATING` / `DEACTIVATING`，不依赖进程定时器保存状态。
- 服务器活动自动启用依赖、启动世界事件、结算并恢复旧内容快照。
- 玩家分组活动创建 `GROUP` 事件，只有活动组员能查看、贡献和接收结算邮件。

## 灰度发布

- 内容生命周期为 DEVELOPMENT、STAGING、CANARY、LIVE、DISABLED 和 ROLLED_BACK，审批状态独立保存。
- Compose 准备独立预演 schema，并用 001-013 同一 migration runner 升级。
- dry-run 在隔离预演 schema 检查 migration，在当前游戏库只读扫描角色、组织和长期玩法引用，并输出内容差异、组合影响与加载指标；内容包不能执行 migration 或代码。
- 指定测试账号优先，其他玩家按每次发布独立盐值稳定分桶。候选 Catalog 通过统一命令执行上下文覆盖 WebSocket、Telnet 和 Discord。
- 请求和内部错误按 UTC 分钟持久化；达到样本且超过独立错误阈值后自动回滚。
- 新增持久状态使用隔离回滚策略，原始 payload 可供审计恢复或补偿。
- 正式发布把内容安装 checksum、发布阶段和管理员审计放在同一事务中，持久化失败不会提前切换 Catalog。

## 风险治理

- 管理台展示经济来源、回收、净发行、通胀、负余额和账本不守恒。
- 风险信号覆盖命令频率、重复行为、带盐网络关联、转账边、拍卖和交易异常。
- 管理动作按风险级别展示；风险信号不会自动处罚。
- 治理案件只允许警告、临时禁言和最长 30 天临时封禁，必须提供规则、理由和审计。
- 玩家申诉可维持或撤销；解除会保留仍有效的更短或更长期独立处罚。

## 数据库与兼容

`013-create-v14-operations` 新增 7 张表：

- `operations_calendar_events`、`operations_event_runs`；
- `content_rollouts`、`content_rollout_observations`、`content_rollback_quarantine`；
- `risk_signals`、`risk_governance_cases`。

migration 只新增结构。账号、恢复密钥、玩家会话、角色 ID、永久编号、钱包、账本、背包、宗门、队伍、长期任务、Access Protocol v1/v2 和内容 Schema v1/v2 保持兼容。

## 运维

- 新增 Prometheus monitoring profile、运营/经济/风险/灰度指标和示例告警规则。
- 生产环境必须注入 `RISK_HASH_SALT`；风险证据不保存原始网络地址。
- MariaDB 连接统一使用 UTC。
- 外部 Alertmanager、通知渠道、异地备份和对象存储仍由部署方配置，本版本不声称默认启用。

完整执行结果记录在 `reports/release-evidence-v1.4.0.json`。未实际执行的 72 小时稳定性测试会保持 `not_run`。
