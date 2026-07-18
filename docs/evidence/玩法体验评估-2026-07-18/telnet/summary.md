# Telnet 体验证据摘要

> 日期：2026-07-18
> 服务器：`127.0.0.1:3000`
> 版本：v1.5.0 / `20e3d0b`
> 数据：隔离本地数据库中的合成角色

## 证据边界

- 两个角色均由评测代理通过真实 TCP Telnet 客户端操作，不代表两名真人玩家。
- A 角色按正常玩法自然成长到纳息；B 角色先完成自然流程，随后仅为终局断链复验被数据库夹具调整到炼虚圆满。
- 原始 `/tmp` 转录包含一次性恢复密钥，不进入仓库。本文件不包含账号密钥、会话令牌或可登录凭据。
- 中期和终局的完整自然长线没有在本轮人工等待完成；相应单项由自动化和明确披露的夹具补证。

## 命令覆盖

人工体验覆盖以下正式命令族及其部分中文/短别名：

- 身份与发现：`register`、`login`、`help`、`ping`、`status`、`quit`
- 引导与世界：`guide`、`look`、`map`、`go`、`scan`、`where`、`time`、`talk`、`interact`
- 任务：`quests`、`accept`、`submit`
- 修炼构筑：`techniques`、`practice`、`meditate`、`cultivate`、`breakthrough`、`martialarts`、`learnart`、`setart`、`ability`、`retreat`、`cave`、`tribulation`
- 装备书院：`inventory`、`inspect`、`equipment`、`academy`
- 生产经济：`sign`、`work`、`shop`、`buy`、`use`、`professions`、`recipes`、`gather`、`craft`、`orders`
- 社交交易：`chat`、`messages`、`tell`、`reply`、`friend`、`contract`、`group`、`party`、`transfer`、`trade`、`auction`
- 战斗多人：`challenge`、`duel`、`combat`、`expedition`、`raid`、`worldplay`
- 长期组织：`vitals`、`daoheart`、`mail`、`achievements`、`events`、`company`、`sect`、`season`、`leaderboard`、`history`

本轮主数据库最终有 443 条已认证命令审计，92 个有效原始命令/别名标签可映射为 76 个 canonical 命令。该数字包含 Telnet 和 Web 合成流程，用于说明覆盖广度与别名碎片化，不是玩家使用率。

## 正常流程通过项

- 中文、英文和短指令注册/执行，恢复密钥重连及安全退出。
- 自然完成 10 条普通/长线任务，NPC、物件、移动事件和奖励正常。
- 凡躯自然突破至纳息，功法、武技、吐纳和构筑状态正常。
- 签到幂等，购买、使用、装备替换、鉴定、世俗货币转账、托管交易和含税拍卖正常。
- 采集成败、固定种子制造、重复结算幂等。
- 闭关跨断线仍可查询并结算。
- 好友、私聊/回复、群组、群仓库、群任务、队伍定位和准备。
- 友好战、排位、战斗日志、赛季资料和排行榜。
- 单人区域公共事件、邮件和附件幂等领取。
- 洞府创建/升级、公司创建/投资/长订单启动。

## 终局境界断链复验

夹具把 B 角色设置为：

```text
境界：炼虚·圆满
修为：999999999999
心境：999
体魄：999
```

真实 Telnet 返回：

```text
bt prepare
当前境界没有可用的突破节点。

tb list
foundation_core_tribulation / 凝丹三劫 / foundation→golden_core /
准备：core_mirror、dew_pill / 阶段：BODY、INNER_DEMON、LIGHTNING

tb prepare foundation_core_tribulation
当前境界不符合渡劫要求。
```

这证明炼虚没有到合道的 `breakthrough`，唯一渡劫也不能替代该路径。

## 凡躯进入终局区复验

B 在未改境界、修为 0、未选择功法时，从 `city_square` 依次移动：

```text
north east north north north east east east north east up
```

沿途没有境界或物品阻挡，到达 `heaven_gate_transit` 后：

```text
accept heaven_gate_registration
→ 已接取任务「天门道籍复核」。

talk 天阶录事
→ 正常返回对话，并把任务 TALK 步骤推进为 1。
```

静态内容图另确认 80 个房间全部连通且没有房间 `entryConditions`；人工没有逐房走完 80 个房间。

## 赛季任务断链复验

B 在 `season_hall` 接取 `season_ladder_placement`，与 A 完成一场真实 ranked 后，赛季定级资料正常增加，但数据库中的任务进度仍为：

```json
{"rules":1,"matches":0}
```

执行该场排位时 B 已应用炼虚夹具；夹具会影响战力，不影响战斗链路是否产生 `COMBAT ranked` 任务事件。代码调用链没有任何对应 `QuestService.recordEvent`，因此数据库结果与实现互相印证。

## 主要 UX 复验

- `quests` 只显示任务总状态，不显示步骤 current/required、起点和下一目标。
- NPC 会展示 choice ID，但 `talk` 没有选择语法；追加 choice 会被当作 NPC 名的一部分。
- 任务、地图、商店、功法和武技一次展示跨阶段内容。
- 公共事件可由单角色重复动作完成，达到目标后仍可继续贡献。
- 挑战发起者没有收到接受和战斗结果的实时推送。
- 时间格式混用上海时间、本地 locale 与 UTC ISO，文本混有内部英文枚举。
