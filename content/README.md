# 内容包开发接口

完整字段、Schema v1 兼容、生活职业定义与提交清单见 [`docs/内容包开发指南.md`](../docs/内容包开发指南.md)。本文件保留最短 Schema v2 接入示例。

运行时先加载 `game-content.json`，再解析 `packs/*.json` 的 Manifest、依赖和加载顺序。Schema v2 还能定义采集、药性、品质、失败产物、词条、阵法、职业等级、生产订单、材料来源、商店供需、装备套装、宗门职位/等级/设施/任务/研究、团队秘境、世界首领、多人事件，以及完整赛季周期、定级、段位、衰减、继承、奖励和补偿，不需要修改命令注册代码。Schema v1 内容继续加载并产生升级提示。

## 最小内容包

```json
{
  "$schema": "../schema/content-pack-v2.schema.json",
  "schemaVersion": 2,
  "packId": "my_first_pack",
  "packVersion": "0.1.0",
  "gameVersion": ">=1.6.0 <2.0.0",
  "name": "我的第一个内容包",
  "description": "可选的内容包说明。",
  "items": [],
  "itemExtensions": [],
  "rooms": [],
  "roomExtensions": [],
  "realms": [],
  "realmExtensions": [],
  "techniques": [],
  "martialArts": [],
  "enemies": [],
  "expeditions": [],
  "companyIndustries": [],
  "legacyAliases": [],
  "breakthroughEvents": [],
  "glossary": [],
  "quests": [],
  "questExtensions": [],
  "expeditionExtensions": [],
  "academyCourses": [],
  "gatheringZones": [],
  "productionOrders": [],
  "seasons": []
}
```

未使用的数组可以省略。所有新增条目都必须使用全局唯一 ID；系统不会静默覆盖已有内容。

## 连接已有地图

新增区域通常需要从已有房间增加出口。使用 `roomExtensions` 显式扩展，避免复制并覆盖完整房间：

```json
{
  "roomExtensions": [
    {
      "roomId": "market",
      "exits": [{ "direction": "north", "target": "my_new_room" }],
      "npcs": [],
      "objects": []
    }
  ]
}
```

出口方向、NPC ID 和对象 ID 在同一房间内必须唯一。所有目标房间和任务奖励物品会在完整内容组合后统一校验，因此一个扩展包可以引用同目录内其他扩展包定义的内容。

## TypeScript 直接导入

编辑器、测试或未来管理后台可以绕过文件系统，直接导入类型化数据结构：

```ts
import { ContentLoader } from '../src/content/index.js'
import type {
  ContentPackData,
  GameContentData,
} from '../src/content/index.js'

const core: GameContentData = getCoreData()
const customPack: ContentPackData = {
  schemaVersion: 1,
  packId: 'custom_pack',
  name: '自定义内容',
  items: [
    {
      id: 'spirit_fruit',
      name: '灵果',
      unit: '枚',
      price: '100',
      description: '测试物品。',
      effect: { type: 'ENERGY', amount: 10 }
    }
  ]
}

const catalog = new ContentLoader().loadData(core, [customPack])
```

`ContentComposer` 是无文件系统依赖的纯组合层，`ContentLoader` 负责组合后的结构、唯一性、数值和跨内容引用校验，`ContentCatalog` 提供按 ID 或中文名称查询的只读索引。

## 校验

提交内容前运行：

```bash
npm run content:validate
```

校验覆盖内容版本、内容包 ID、条目 ID、房间出口与境界/物品/任务准入条件、每房间 8 条准入配额、默认房间永久可达、连续境界与相邻突破事件、功法前置、武技前置、敌人引用、秘境阶段撤离失败率与奖励、公司行业数值、旧数据映射、任务事件生产者与目标、奖励物品和最低内容配额。Schema v1 的旧门禁会归一化为稳定 ID 并产生兼容警告；Schema v2 始终使用严格结构。任何错误都会以非零状态退出并阻止服务启动。

完整工具链：

```bash
npm run content -- scaffold ./my-pack my_first_pack
npm run content -- inspect ./my-pack/manifest.json
npm run content -- graph content 1.6.0
npm run content -- diff old.json new.json
npm run content -- preview candidate.json content 1.6.0
npm run content -- compat candidate.json content 1.6.0
npm run content -- upgrade legacy-v1.json upgraded-v2.json
npm run content -- seed stable-seed 8
```

Schema v2 参考实现：`packs/050-v12-four-arts.json`（生活职业）、`packs/060-v13-multiplayer-world.json`（宗门与多人世界）和 `packs/070-v15-endgame.json`（终局成长与完整赛季）。Schema v1 参考实现继续保留在 010-040 内容包中。
