# 《修真聊天群MUD》游戏总体框架设计

> 本文同时包含产品目标与早期代码基线分析。涉及“当前代码”“现有项目”或阶段完成度的描述属于设计时历史背景；v1.0.0 实现状态以 README 和发行说明为准。

## 一、项目定位

### 1.1 暂定名称

**《修真聊天群 MUD》**

### 1.2 游戏类型

- 多人在线文字 MUD
- 都市修真角色扮演
- 群聊社交驱动
- 弱操作、重成长与事件选择
- 支持有限离线修炼

### 1.3 目标平台

第一阶段：

- Telnet 客户端
- Windows Terminal、macOS Terminal、Linux Terminal
- Mudlet 等专业 MUD 客户端

第二阶段：

- WebSocket 网页客户端
- 移动端网页
- Discord、QQ 等聊天平台的只读通知或辅助入口

游戏核心逻辑不得依赖具体聊天平台，Telnet、WebSocket 和机器人只能作为不同的接入层。

### 1.4 核心玩法概括

玩家意外接入隐藏在现代互联网背后的修真通讯网络，在群聊中结识道友、接受委托、探索秘境、修炼功法、经营产业，并逐步从普通人成长为能够影响修真界秩序的高阶修士。

### 1.5 核心体验

游戏应重点提供五种体验：

1. **群聊中的修真生活**

   前辈发布任务、新人提出问题、玩家交换情报、世界事件实时播报，群聊既是社交场所，也是任务大厅。

2. **现代生活与修真世界的反差**

   玩家可能上午上班，下午炼丹，晚上乘地铁进入秘境；既要支付房租，也要购买灵石和法器。

3. **弱者逐步进入超凡世界**

   玩家不是开局即为天才，而是从偶然接触灵网、学习吐纳开始，逐渐建立自己的关系、产业和修行道路。

4. **修真不是单一战斗数值**

   除战斗外，还包括炼丹、炼器、阵法、符箓、学术研究、经营、社交、功德和因果。

5. **玩家共同塑造服务器历史**

   秘境首通、宗门建立、重大渡劫、世界事件和玩家恩怨都可以形成永久记录。

------

## 二、现有项目判断与改造原则

现有项目已经具备约三千余行 TypeScript 代码、命令分发、Sequelize 模型、背包、经济、公司、教育和排位等玩法原型，说明领域功能不必全部推倒重写。

但当前仍存在无法构建、作弊命令越权、身份随机生成、TCP 不分行、多人寻址失效、经济操作无事务、旧平台 API 残留和缺少测试等问题，综合状态更接近完成度约 40% 的功能原型。

因此采用以下改造原则：

### 2.1 保留的部分

优先保留并重构：

- 命令注册思想
- 用户和公司等基础模型
- 背包与物品配置
- 商品和成长数值配置
- 签到、打工、购买、学习等基础流程
- 大数值计算工具
- 已有经济与成长内容

### 2.2 必须重写的部分

必须重新设计：

- Telnet 网络接入
- 账号和角色身份
- 命令执行管线
- 多人目标寻址
- 管理员权限
- 经济事务
- 持久化计时事件
- 消息输出接口
- 数据库迁移机制
- 测试和部署体系

### 2.3 重构策略

不建议进行一次性完全重写，而应采用：

> 保留领域规则 → 建立新架构外壳 → 逐个迁移旧命令 → 删除旧平台依赖

------

## 三、世界观框架

## 3.1 世界背景

现代社会中，灵气并未彻底消失，而是以极低浓度存在于城市、山川、网络设备和人类精神活动之中。

数十年前，一批修士将通讯阵法与互联网协议结合，建立了隐藏网络——**九州灵网**。

普通人无法搜索或访问灵网。只有满足某些条件的人，才会收到一串无法解释的邀请码、异常邮件或终端连接地址。

玩家正是其中之一。

表面上，玩家仍是学生、程序员、职员、商人或自由职业者；实际上，他们已经成为灵网登记在册的“候补修行者”。

## 3.2 世界层级

世界由四个相互叠加的层面构成：

| 层级       | 说明                                         |
| ---------- | -------------------------------------------- |
| 世俗世界   | 城市、公司、学校、医院、商业和普通人社会     |
| 隐秘修真界 | 修士组织、坊市、道场、修真家族和管理机构     |
| 灵境空间   | 依附现实存在的小型秘境、洞府、遗迹和试炼空间 |
| 界外区域   | 高阶修士才能接触的异域、虚空和古老世界碎片   |

## 3.3 主要组织

### 九州灵网管理局

维护灵网秩序，登记修士身份，发布公共委托，处理重大超凡事件。

### 万象互助群

玩家初期进入的新手群组，由不同领域的前辈和新人组成。

### 天工联合会

炼器师、阵法师和技术修士组成的研究组织，推动修真技术现代化。

### 百草丹盟

负责丹药、灵植、医疗和药理研究。

### 城隍事务司

处理城市中的阴灵、功德、香火和异常事件。

### 散修互助协会

为无宗门玩家提供任务、保障、贷款、洞府租赁和法律援助。

所有组织均为原创框架，后续可以由玩家加入、晋升或对抗。

------

## 四、玩家成长体系

## 4.1 修行境界

采用九大境界，每个境界分为初期、中期、后期和圆满。

| 境界 | 核心变化                 |
| ---- | ------------------------ |
| 凡躯 | 普通人，尚未正式修炼     |
| 纳息 | 感知并吸收灵气           |
| 开脉 | 开启经脉，使用基础术法   |
| 筑台 | 建立稳定修行根基         |
| 金丹 | 形成核心力量体系         |
| 元神 | 精神力量具现，可神识离体 |
| 洞玄 | 接触空间、规则与领域     |
| 合道 | 建立个人大道和法则倾向   |
| 渡劫 | 经历大型天劫和因果考验   |
| 天人 | 服务器后期顶级境界       |

境界不是单纯经验等级。突破需要同时满足：

- 修为
- 心境
- 肉身强度
- 功法熟练度
- 突破材料
- 指定经历或任务
- 因果与功德条件

## 4.2 基础属性

| 属性 | 作用                       |
| ---- | -------------------------- |
| 根骨 | 肉身成长、生命和锻体效率   |
| 灵识 | 法术威力、炼丹炼器和感知   |
| 悟性 | 功法学习、突破和事件洞察   |
| 气运 | 随机事件、掉落和特殊机缘   |
| 定力 | 心魔、控制抗性和闭关稳定性 |
| 身法 | 速度、闪避、探索和先手     |
| 功德 | 特殊资源，同时影响部分事件 |
| 因果 | 玩家行为积累的长期世界反馈 |

属性应存在软上限，不允许所有玩家最终完全同质化。

## 4.3 修行方向

角色进入开脉境后，可以选择主修方向，但允许后期兼修。

- 剑修
- 体修
- 法修
- 丹修
- 器修
- 阵修
- 符修
- 灵兽师
- 鬼道研究
- 科技修真

职业不是固定模板，而是由以下内容共同决定：

> 主修功法 + 装备 + 技能组合 + 副职业 + 道心倾向

## 4.4 道心体系

玩家的重要选择会形成道心倾向：

- 济世
- 求真
- 逍遥
- 守序
- 争胜
- 无情
- 商道
- 天工

道心影响：

- 可学习功法
- 突破事件
- NPC 态度
- 秘境选择
- 劫难类型
- 特殊结局

道心不应通过单次选项改变，而应根据长期行为逐渐形成。

------

## 五、核心玩法循环

## 5.1 基础循环

```text
登录灵网
  ↓
查看群聊、邮件和世界事件
  ↓
选择修炼、任务、探索、生产或社交活动
  ↓
消耗时间、体力、灵力或物资
  ↓
获得修为、材料、灵石、关系和情报
  ↓
学习功法、打造装备、经营产业
  ↓
完成突破与渡劫
  ↓
进入更高等级区域和社交圈
```

## 5.2 不同时间尺度

### 1—3 分钟

- 查看状态
- 群聊发言
- 使用物品
- 整理背包
- 接取任务
- 领取邮件
- 与 NPC 对话

### 5—20 分钟

- 完成委托
- 论道切磋
- 炼制物品
- 探索小型场景
- 参与群内突发事件

### 每日活动

- 灵网签到
- 日常吐纳
- 打工或接单
- 学府课程
- 灵网答题
- 坊市刷新
- 群红包与随机机缘

### 每周活动

- 群组秘境
- 宗门论道
- 拍卖会
- 城市异常事件
- 修士排行榜
- 大型生产订单

### 长期目标

- 境界突破
- 创建洞府
- 建立宗门或公司
- 收徒传道
- 研究自创功法
- 完成个人大道
- 参与服务器世界事件

------

## 六、地图与传统 MUD 结构

游戏不能只做成“输入命令领取奖励”的聊天机器人，应保留真正的 MUD 空间探索。

## 6.1 房间系统

每个地点都是一个 Room，包含：

- 房间名称
- 房间描述
- 可见出口
- NPC
- 玩家
- 可交互物
- 环境标签
- 灵气浓度
- 危险等级
- 进入条件
- 临时事件

示例：

```text
【旧城区·长宁巷】

一条夹在高楼之间的老巷，路灯接触不良，时明时暗。
巷口的便利店仍在营业，深处却传来与城市格格不入的风铃声。

你感到附近的灵气正在向某个位置缓慢聚集。

出口：北-便利店，东-废弃院落，南-地铁站
人物：便利店老板、陌生青年
异常：墙角残留着微弱的阴气

>
```

## 6.2 基础空间命令

```text
look
look <目标>
go <方向>
map
scan
talk <人物>
interact <物体>
players
where
return
```

## 6.3 地图类型

### 现实城市

- 住宅区
- 大学
- 公司
- 商业街
- 医院
- 地铁
- 公园
- 旧城区

### 修真区域

- 修士坊市
- 灵网办事处
- 修炼道场
- 炼丹工坊
- 器物交易所
- 散修公寓

### 副本区域

- 临时秘境
- 古代洞府
- 封印空间
- 梦境世界
- 灵气污染区
- 跨界裂隙

------

## 七、灵网群聊系统

群聊是本项目最核心的差异化系统。

## 7.1 频道类型

| 频道     | 功能                       |
| -------- | -------------------------- |
| 世界频道 | 全服公共聊天，限制发言频率 |
| 城市频道 | 当前城市玩家交流           |
| 附近频道 | 当前房间及相邻区域         |
| 群组频道 | 固定修真交流群             |
| 宗门频道 | 宗门成员交流               |
| 队伍频道 | 临时组队                   |
| 私聊     | 玩家间私密交流             |
| 系统频道 | 公告、渡劫、秘境和首杀播报 |

## 7.2 群聊不只是聊天

群聊中可以自然触发：

- NPC 前辈发放委托
- 玩家求助
- 随机红包
- 拍卖信息
- 秘境坐标
- 传功邀请
- 限时事件
- 谣言和错误情报
- 世界剧情投票

部分信息仅对满足条件的玩家可见。

例如悟性高的玩家可能看到：

```text
你注意到“青木道人”发出的坐标似乎缺少一位数字。
```

气运高的玩家可能收到：

```text
一条很快被撤回的消息出现在你的终端上。
```

## 7.3 玩家寻址

彻底删除旧平台的 mention 依赖，统一使用：

```text
tell 刘秀 你好
transfer 刘秀 100
invite 刘秀
duel 刘秀
profile 刘秀
```

目标解析顺序：

1. 唯一玩家编号
2. 完整昵称
3. 在线玩家精确匹配
4. 模糊匹配候选列表

昵称可以重复，但永久角色编号必须唯一。

------

## 八、修炼系统

## 8.1 主动修炼

```text
meditate
meditate 30m
practice <功法>
cultivate status
```

主动修炼消耗：

- 精力
- 饱食度
- 灵气
- 时间额度

获得：

- 修为
- 功法熟练度
- 心境波动
- 小概率领悟
- 小概率走火入魔

## 8.2 离线修炼

玩家可以设置：

```text
retreat start <功法>
retreat stop
```

规则：

- 离线收益最多累计八小时
- 收益低于在线主动修炼
- 高阶闭关必须消耗洞府灵气或灵石
- 闭关期间无法参与大部分即时活动
- 重大事件可能中断闭关

## 8.3 突破

```text
breakthrough prepare
breakthrough inspect
breakthrough start
```

突破由确定性条件和随机事件共同组成。

不建议采用简单的固定成功率。突破结果应分为：

- 完美突破
- 正常突破
- 勉强突破
- 突破失败
- 走火入魔
- 引发隐藏机缘

失败不直接清空全部进度，而是产生疗伤、心魔、经脉损伤等后续玩法。

## 8.4 天劫

高阶突破会创建持久化的渡劫实例。

渡劫可能包含：

- 雷劫
- 心魔劫
- 因果劫
- 肉身劫
- 道心问答
- 玩家协助
- 法阵和丹药准备

大型渡劫可以全服播报，其他玩家可以围观、护法或趁机破坏，但必须受到因果和管理规则约束。

------

## 九、任务与事件系统

## 9.1 任务类型

- 灵网委托
- 城市异常
- 群友求助
- 宗门任务
- 学府课程
- 悬赏追捕
- 探索调查
- 生产订单
- 长线个人剧情
- 世界事件

## 9.2 任务不只判断数值

任务节点可以检测：

- 玩家境界
- 道心
- 物品
- 技能
- 所在房间
- 当前时间
- 队友
- NPC 好感
- 历史选择
- 功德和因果

## 9.3 动态事件

采用数据驱动的事件定义：

```yaml
id: old_city_spirit_001
trigger:
  room: old_city_lane
  time: night
  min_realm: breath
conditions:
  - player.has_item("spirit_sight_talisman")
choices:
  investigate:
    cost:
      energy: 10
    next: discover_trace
  leave:
    next: event_end
```

后续可制作可视化事件编辑器，不应把全部剧情写死在命令类中。

------

## 十、战斗系统

## 10.1 战斗定位

采用“指令策略 + 自动回合结算”，避免 Telnet 下进行高频即时操作。

玩家进入战斗前配置：

- 主功法
- 四个主动术法
- 两个被动能力
- 法器
- 消耗品
- 战术倾向

## 10.2 战术命令

```text
combat tactic aggressive
combat tactic defensive
combat target <目标>
cast <技能>
use <物品>
flee
combat log
```

## 10.3 战斗属性

- 生命
- 灵力
- 攻击
- 法术强度
- 防御
- 神识防御
- 速度
- 命中
- 闪避
- 暴击
- 控制抗性

## 10.4 克制关系

不使用简单的职业石头剪刀布，而由技能机制形成克制：

- 护盾克制爆发
- 持续伤害克制恢复
- 神识攻击绕过物理防御
- 阵法适合准备充分的战斗
- 剑修擅长单体突破
- 体修擅长持续作战
- 符箓强但消耗资源
- 丹修可以使用多种战前药物

## 10.5 PVP 规则

PVP 分为：

- 友好切磋：不损失物资
- 论道排位：获得赛季积分
- 秘境争夺：有限掉落
- 仇杀模式：高风险，需要明确开启
- 宗门战争：限定时间和区域

禁止玩家在安全区无条件击杀新人。

现有“排位”模块可重构为“灵网论道”，保留段位、冷却、胜负和赛季奖励等已有逻辑。

------

## 十一、物品与生产体系

## 11.1 物品分类

- 丹药
- 灵植
- 矿物
- 法器
- 符箓
- 阵盘
- 功法玉简
- 任务物品
- 世俗物资
- 收藏品
- 消耗品

## 11.2 品质等级

```text
凡品 → 灵品 → 玄品 → 地品 → 天品 → 道品
```

品质不是唯一价值指标。部分低阶特殊物品可以在高阶事件中发挥作用。

## 11.3 制造系统

玩家可以学习：

- 炼丹
- 炼器
- 制符
- 阵法
- 灵植
- 烹饪
- 修真编程

生产结果受到以下因素影响：

- 配方
- 材料
- 工具
- 环境
- 玩家熟练度
- 灵识
- 操作选择
- 随机事件

## 11.4 背包设计

短期可以继续使用现有背包序列化逻辑，但需要增加：

- 数据版本号
- 异常物品修复
- 数量上限
- 绑定状态
- 过期时间
- 唯一实例编号

中长期建议将普通堆叠物品和唯一装备分开存储。

------

## 十二、经济系统

## 12.1 主要货币

| 资源     | 用途                       |
| -------- | -------------------------- |
| 世俗货币 | 房租、公司、交通、普通商品 |
| 灵石     | 修炼、修真交易和阵法能源   |
| 灵网积分 | 公共任务和管理局兑换       |
| 宗门贡献 | 宗门内部资源               |
| 功德     | 特殊兑换和高阶突破         |
| 灵感     | 功法研究和自创技能         |

不建议继续使用金币、钻石等缺乏世界观解释的通用手游货币。

## 12.2 经济来源

- 打工
- 修真委托
- 出售材料
- 生产订单
- 经营公司
- 宗门工资
- 秘境探索
- 玩家交易

## 12.3 经济消耗

- 修炼
- 丹药
- 装备维护
- 洞府租金
- 交通传送
- 突破材料
- 公司经营
- 拍卖税费
- 宗门建设

## 12.4 统一账本原则

所有货币变更必须经过 `LedgerService`。

禁止业务命令直接执行：

```typescript
user.gold += amount
await user.save()
```

应统一使用：

```typescript
await ledger.transfer({
  fromAccountId,
  toAccountId,
  currency: "spirit_stone",
  amount,
  reason: "PLAYER_TRANSFER",
  requestId
})
```

每次经济操作必须：

- 使用数据库事务
- 产生账本记录
- 检查余额非负
- 支持幂等 requestId
- 记录操作原因
- 支持后台审计
- 防止并发重复领取

------

## 十三、社交与组织系统

## 13.1 好友

- 添加好友
- 备注
- 在线状态
- 好友私聊
- 好感记录
- 黑名单

## 13.2 师徒

高阶玩家可以收徒。

师父获得：

- 传道积分
- 徒弟成长奖励
- 师门声望

徒弟获得：

- 功法指导
- 新人保护
- 师门任务
- 部分修炼加成

必须防止批量小号刷奖励。

## 13.3 道侣与结契

现有婚姻系统可以重构为更符合世界观的“结契系统”。

结契类型：

- 道侣契约
- 同行契约
- 生死盟约
- 商业合作契约

流程统一为：

```text
发起契约 → 对方确认 → 条件检查 → 双方签署 → 记录生效
```

旧代码中的求婚、接受、拒绝可以迁移，但必须删除 Wechaty 和 mention 依赖。

## 13.4 群组

群组是小型社交单位，不等同于宗门。

可拥有：

- 群名称
- 群公告
- 群等级
- 群仓库
- 群任务
- 群红包
- 群秘境
- 群管理权限

## 13.5 宗门

宗门属于后期组织玩法。

宗门可以建设：

- 山门
- 藏经阁
- 炼丹房
- 炼器房
- 灵田
- 护山大阵
- 任务堂

------

## 十四、公司与现代产业系统

保留现有公司玩法，但将其升级为“世俗产业与修真产业并行”的系统。

## 14.1 产业类型

- 普通公司
- 灵植农场
- 丹药工坊
- 法器制造
- 修真物流
- 灵网技术公司
- 洞府租赁
- 安保与护送

## 14.2 公司职位

- 创始人
- 管理者
- 技术人员
- 炼丹师
- 炼器师
- 销售
- 护卫
- 实习生

## 14.3 公司循环

```text
投入资金
  ↓
购买设备和场所
  ↓
招募玩家或 NPC
  ↓
承接订单
  ↓
消耗材料和工时
  ↓
产生产品与利润
  ↓
扩建、融资或上市
```

现有公司创建、投资、升级、结算和上市功能可以继续使用，但所有扣款和创建操作必须进入同一事务，并先修复错误币种校验问题。

------

## 十五、教育与修真学府

现有教育系统重构为双线教育：

### 世俗教育

- 学历
- 专业
- 职业技能
- 公司职位要求

### 修真教育

- 灵网公开课
- 炼丹课程
- 阵法课程
- 安全渡劫培训
- 秘境生存课
- 修真法律课

教育阶段：

```text
旁听生 → 登记学员 → 初级修士 → 专业进修 → 研究员 → 导师
```

原有 `EnrollCommand` 应重做为完整入学流程，而不是继续保留空命令。

------

## 十六、秘境撤离玩法

现有“抢银行”系统与修真世界观不协调，可将核心的风险倍率玩法迁移为“秘境撤离”。

## 16.1 玩法规则

玩家进入不稳定秘境后，停留时间越长，获得的收益倍率越高，但危险也持续增加。

玩家可以随时输入：

```text
expedition extract
```

成功撤离则获得当前收益，失败则：

- 损失部分材料
- 进入受伤状态
- 被困一段时间
- 触发救援任务

## 16.2 持久化要求

不得使用单纯 `setTimeout()` 保存游戏状态。

数据库必须记录：

- 秘境实例 ID
- 玩家 ID
- 开始时间
- 随机种子
- 危险曲线
- 当前阶段
- 最晚结算时间
- 已结算状态

每次查询和撤离时，根据数据库时间重新计算结果，服务器重启不能改变最终结果。

------

## 十七、命令体系

## 17.1 基础命令

```text
help
help <命令>
status
profile
inventory
equipment
time
who
quit
```

## 17.2 地图命令

```text
look
go
map
scan
talk
interact
where
```

## 17.3 修炼命令

```text
cultivate
meditate
practice
techniques
breakthrough
retreat
daoheart
```

## 17.4 社交命令

```text
say
chat
tell
reply
friend
group
invite
contract
mentor
apprentice
```

## 17.5 经济命令

```text
wallet
shop
buy
sell
trade
transfer
auction
company
ledger
```

## 17.6 战斗命令

```text
challenge
duel
combat
cast
use
flee
rank
```

## 17.7 任务命令

```text
quests
accept
abandon
submit
events
expedition
```

## 17.8 命令设计标准

每个命令必须定义：

- 名称
- 别名
- 用法
- 参数结构
- 权限要求
- 冷却
- 可执行状态
- 是否需要事务
- 是否允许战斗中使用
- 是否允许闭关中使用
- 日志级别

------

## 十八、总体技术架构

推荐继续使用：

- Node.js 22 LTS
- TypeScript
- Sequelize
- MariaDB
- Redis，可在多人阶段引入
- Vitest
- ESLint
- Docker Compose

## 18.1 分层架构

```text
WebSocket / Web / Bot Adapter
                ↓
       AccessGateway Port
                ↓
 JSON Protocol / Admission / Rate Limit
                ↓
     Authentication & Session
                ↓
        Command Parser
                ↓
 Command Middleware Pipeline
                ↓
       Application Services
                ↓
          Domain Model
                ↓
 Repository / Ledger / Event Store
                ↓
       MariaDB / Redis / Queue
```

## 18.2 核心分层

### Inbound Adapter 层

负责：

- WebSocket
- 后台网页与 Bot 后端接入
- JSON 协议转换
- 连接限制
- 空闲断开
- 输出发送

不得包含游戏规则。

### Session 层

负责：

- 注册
- 登录
- 角色绑定
- 在线状态
- 重连
- 会话令牌
- 连接与角色映射

### Application 层

负责：

- 执行业务用例
- 开启事务
- 调用领域服务
- 发布事件
- 返回结构化结果

### Domain 层

负责：

- 玩家
- 修炼
- 战斗
- 物品
- 经济
- 任务
- 公司
- 群组
- 契约

Domain 层不得引用 Socket、Wechaty、QQ 或 WebSocket 对象。

### Infrastructure 层

负责：

- Sequelize 模型
- 数据库仓库
- Redis
- 日志
- 调度器
- 配置读取
- 外部消息通知

------

## 十九、命令执行管线

每条命令按固定流程执行：

```text
收到一整行文本
  ↓
生成 requestId
  ↓
解析命令和参数
  ↓
检查登录状态
  ↓
检查封禁和权限
  ↓
检查输入长度和频率
  ↓
进入玩家级命令队列
  ↓
加载角色
  ↓
检查状态与冷却
  ↓
开启事务
  ↓
执行业务逻辑
  ↓
提交事务
  ↓
记录审计日志
  ↓
渲染并发送结果
```

## 19.1 中间件建议

```text
ErrorBoundaryMiddleware
RequestIdMiddleware
AuthenticationMiddleware
BanMiddleware
PermissionMiddleware
RateLimitMiddleware
CharacterLockMiddleware
CooldownMiddleware
TransactionMiddleware
AuditMiddleware
```

管理员权限必须在统一中间件或管理员命令基类中强制执行，不能依赖子命令主动调用 `checkPerm()`。

## 19.2 玩家命令队列

每个角色同一时间只允许执行一条会修改状态的命令。

只读命令可并发：

- help
- look
- status
- inventory

写入命令必须串行：

- buy
- transfer
- sign
- work
- breakthrough
- trade
- company create

------

## 二十、Telnet 接入设计

## 20.1 输入分帧

每个连接维护独立缓冲区：

```typescript
socket.on("data", chunk => {
  buffer += decoder.write(chunk)

  while (buffer.includes("\n")) {
    const index = buffer.indexOf("\n")
    const line = buffer.slice(0, index).replace(/\r$/, "")
    buffer = buffer.slice(index + 1)

    handleLine(session, line)
  }
})
```

同时限制：

- 单行最大长度
- 缓冲区最大长度
- 每秒命令数
- 登录超时
- 空闲超时
- 单 IP 连接数

## 20.2 登录流程

```text
欢迎进入九州灵网。

1. 登录
2. 注册
3. 使用角色密钥恢复

请输入选项：
```

推荐账号结构：

```text
Account
  └── Character
        └── Active Session
```

第一阶段一个账号只允许一个角色，未来再开放多角色。

## 20.3 输出接口

命令不得直接执行：

```typescript
socket.write("购买成功")
```

统一返回：

```typescript
interface CommandResult {
  type: "success" | "error" | "info" | "scene"
  title?: string
  lines: string[]
  prompt?: string
}
```

由不同 Renderer 转换为：

- Telnet 纯文本
- ANSI 彩色文本
- WebSocket JSON
- 网页富文本

------

## 二十一、持久化数据模型

建议核心数据表如下。

### 身份与角色

```text
accounts
characters
sessions
character_attributes
character_resources
character_status_effects
```

### 修炼

```text
realms
techniques
character_techniques
cultivation_records
breakthrough_instances
retreat_instances
```

### 地图

```text
rooms
room_exits
room_objects
character_locations
dynamic_room_instances
```

### 物品

```text
item_definitions
inventory_stacks
item_instances
equipment_slots
crafting_recipes
crafting_jobs
```

### 经济

```text
wallet_accounts
ledger_transactions
ledger_entries
shops
shop_offers
player_trades
auction_orders
```

### 社交

```text
friendships
chat_channels
channel_members
chat_messages
groups
group_members
contracts
mentor_relations
```

### 任务与战斗

```text
quest_definitions
quest_instances
quest_progress
event_instances
combat_instances
combat_participants
combat_logs
expedition_instances
```

### 组织和产业

```text
sects
sect_members
sect_buildings
companies
company_members
company_projects
```

### 系统

```text
persisted_jobs
cooldowns
idempotency_keys
audit_logs
admin_actions
outbox_events
schema_migrations
```

------

## 二十二、推荐目录结构

```text
apps/
├── admin-web/
└── discord-bot/
packages/
└── access-protocol/
src/
├── bootstrap/
│   ├── application.ts
│   ├── GatewayHost.ts
│   └── config.ts
├── adapters/
│   └── inbound/
│       ├── websocket/
│       ├── operations/
│       └── shared/
├── session/
│   ├── SessionManager.ts
│   ├── AuthenticationService.ts
│   └── ConnectionRegistry.ts
├── command/
│   ├── Command.ts
│   ├── CommandRegistry.ts
│   ├── CommandParser.ts
│   ├── CommandExecutor.ts
│   └── middleware/
├── application/
│   ├── ports/
│   ├── presentation/
│   ├── character/
│   ├── cultivation/
│   ├── economy/
│   ├── inventory/
│   ├── social/
│   ├── combat/
│   ├── quest/
│   └── company/
├── domain/
│   ├── character/
│   ├── cultivation/
│   ├── economy/
│   ├── inventory/
│   ├── social/
│   ├── combat/
│   ├── world/
│   └── shared/
├── infrastructure/
│   ├── database/
│   │   ├── models/
│   │   ├── repositories/
│   │   └── migrations/
│   ├── scheduler/
│   ├── cache/
│   └── logging/
├── content/
│   ├── items/
│   ├── techniques/
│   ├── rooms/
│   ├── quests/
│   └── events/
└── admin/
    ├── commands/
    └── audit/
```

------

## 二十三、现有代码迁移映射

| 现有模块                | 新框架位置                     | 处理方式                 |
| ----------------------- | ------------------------------ | ------------------------ |
| `Service.ts`            | `adapters/inbound/websocket`   | 已由正式入口替换         |
| `InternalEventListener` | `CommandExecutor`              | 重写                     |
| `CommandMap`            | `CommandRegistry`              | 保留思想，重构接口       |
| `CommandSender`         | `SessionContext`               | 删除平台对象依赖         |
| `MentionableCommand`    | `TargetResolver`               | 完全替换                 |
| `MessageBuilder`        | `Renderer`                     | 重构为结构化输出         |
| `User`                  | `Account + Character + Wallet` | 拆分                     |
| `Inventory`             | `InventoryService`             | 短期保留序列化，长期拆表 |
| `GoldTransaction`       | `LedgerTransaction`            | 升级为双向账本           |
| `Company`               | `CompanyDomain`                | 保留并事务化             |
| `Proposal`              | `Contract`                     | 泛化为契约系统           |
| `Rank`                  | `DuelRating`                   | 改造为论道排位           |
| `RobABank`              | `ExpeditionInstance`           | 替换为秘境撤离           |
| 教育模块                | `AcademyDomain`                | 补齐入学和晋升           |
| 管理命令                | `admin/commands`               | 强制统一鉴权             |

------

## 二十四、内容配置框架

物品、功法、怪物、房间和任务尽量使用 JSON 或 YAML 配置。

示例功法：

```yaml
id: breathing_art_basic
name: 基础纳息法
category: cultivation
realm_required: mortal
max_level: 10
effects:
  cultivation_efficiency: 0.08
  spirit_recovery: 2
requirements:
  insight: 5
description: >
  灵网管理局公开发布的基础吐纳法，
  安全稳定，适合尚未正式入门的修行者。
```

程序负责规则，配置负责内容。

不得为每一种丹药、功法和任务单独创建命令类。

------

## 二十五、管理与安全

## 25.1 管理员角色

```text
PLAYER
HELPER
MODERATOR
GAME_MASTER
ADMIN
OWNER
```

不同权限分别控制：

- 禁言
- 封禁
- 传送
- 查看日志
- 调整任务
- 创建物品
- 修改经济
- 重载配置
- 关闭服务器

## 25.2 高危操作

以下操作必须二次确认并写入审计日志：

- 增加货币
- 删除角色
- 修改境界
- 生成高品质物品
- 全服补偿
- 数据回滚
- 封禁管理员

## 25.3 作弊命令

生产环境默认不注册 `cheat`。

开发环境使用独立命令：

```text
dev grant
dev reset
dev teleport
```

并同时要求：

- 开发环境
- 管理员权限
- 指定白名单账号
- 完整审计记录

------

## 二十六、测试体系

## 26.1 单元测试

优先测试：

- 命令解析
- 权限继承
- 余额非负
- 账本守恒
- 背包序列化
- 物品叠加
- 冷却计算
- 突破公式
- 秘境结算
- 多人目标解析

## 26.2 集成测试

必须覆盖：

- 注册和重连
- 两名玩家同时转账
- 重复签到
- 商店并发购买
- 公司创建事务回滚
- 服务器重启后的秘境结算
- 渡劫实例恢复
- 管理员越权测试

## 26.3 经济不变量

测试必须确保：

```text
所有账户余额总变化
=
系统明确创建的货币
-
系统明确销毁的货币
```

玩家转账不能凭空产生或消失货币。

------

## 二十七、开发里程碑

## M0：安全与构建修复

目标：恢复可编译、可测试的代码基线。

- 禁用现有 cheat
- 修复公司钻石校验
- 固定 Node、TypeScript、ESLint
- 提交依赖锁文件
- 删除 Wechaty 和旧 QQ API
- 恢复 build 和 lint
- 建立基础测试

## M1：稳定身份与 Telnet 单人版

目标：玩家能够注册、登录、重连并稳定保存进度。

- 账号与角色
- TCP 分行
- SessionManager
- 命令错误边界
- 玩家命令队列
- `help/status/inventory/sign/work/shop`
- 数据库 migration
- README 和 Docker Compose

## M2：修真核心循环

目标：形成第一版可持续成长体验。

- 修炼
- 功法
- 境界
- 突破
- 房间地图
- 基础任务
- 坊市
- 修真学府
- 离线闭关

## M3：多人社交版

目标：体现“聊天群修真”的核心特色。

- 世界、城市和群组频道
- 私聊
- 好友
- 转账
- 玩家交易
- 结契
- 师徒
- 论道排位

## M4：内容与组织版

目标：形成中期留存。

- 秘境撤离
- 多人战斗
- 群组秘境
- 公司经营
- 宗门建设
- 拍卖行
- 世界事件

## M5：正式运营版

目标：可公开部署。

- WebSocket 网页端
- Redis
- 结构化日志
- 健康检查
- 指标监控
- 数据备份
- 防刷和风控
- GM 后台
- 内容热更新

------

## 二十八、第一版 MVP 范围

第一版不要同时开发完整炼丹、炼器、宗门、拍卖和世界大战。

推荐 MVP 只包含：

### 必须有

- 注册、登录和重连
- 角色创建
- 群聊和私聊
- 三个城市区域
- 二十至三十个房间
- 签到和世俗工作
- 纳息、开脉、筑台三个境界
- 五部基础功法
- 三种修行方向
- 五十种物品
- 商店和背包
- 十条普通任务
- 三条长线任务
- 一个小型秘境
- 友好切磋
- 玩家转账
- 基础排行榜

### 暂不进入 MVP

- 大型宗门战争
- 自创功法
- 开放式玩家仇杀
- 跨服务器玩法
- 复杂拍卖市场
- 高阶渡劫
- 多角色账号
- 正式移动客户端

------

## 二十九、MVP 验收标准

满足以下条件才算完成第一版多人 MVP：

1. 服务器可连续运行七十二小时，无未捕获异常。
2. 玩家断线后可以使用同一角色重新登录。
3. TCP 拆包、粘包不会导致命令错误。
4. 普通玩家无法执行任何管理员操作。
5. 所有货币操作均有事务和账本。
6. 同一玩家并发签到不会重复获得奖励。
7. 两名玩家可以通过昵称或编号完成私聊和转账。
8. 服务重启后，任务、冷却、秘境和闭关状态不丢失。
9. 所有数据库变更通过 migration 执行。
10. 核心业务测试可以在 CI 中自动通过。
11. 游戏内 `help` 内容与实际命令保持一致。
12. 新玩家在三十分钟内能够完成入群、修炼和第一次任务。

------

## 三十、最终设计结论

《修真聊天群 MUD》的核心不应只是“修真题材的签到机器人”，而应形成三个互相支撑的系统：

```text
真实可探索的文字世界
        +
由群聊驱动的多人关系与事件
        +
具有长期选择意义的修真成长
```

技术上，当前项目最合适的路线不是继续在旧 `Service.ts` 和旧平台消息结构上添加命令，而是先建立稳定的账号、会话、命令管线、事务和持久化事件框架，再将现有背包、商店、公司、教育和排位玩法逐个迁移。

产品上，第一阶段应围绕“加入灵网—认识群友—完成委托—开始修炼—首次突破”这一条核心体验开发。只要这条链路足够完整，即使内容数量暂时不多，也已经能够形成一款具有明确辨识度的原创都市修真 MUD。
