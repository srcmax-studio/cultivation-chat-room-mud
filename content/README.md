# 内容包开发接口

完整字段、装备/武技效果、S3–S9 生产流程与提交清单见 [`docs/内容包开发指南.md`](../docs/内容包开发指南.md)。本文件保留最短接入示例。

运行时先加载 `game-content.json`，再解析 `packs/*.json` 的 Manifest、依赖和加载顺序。扩展包可以独立添加物品、地图/NPC/对话、功法/术法、武技、敌人/掉落、秘境、配方/生产职业、任务、动态/世界事件、课程、公司行业、宗门设施、道心事件、渡劫、洞府、赛季、本地化和旧数据映射，不需要修改应用服务或命令代码。

## 最小内容包

```json
{
  "schemaVersion": 1,
  "packId": "my_first_pack",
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
  "academyCourses": []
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

校验覆盖内容版本、内容包 ID、条目 ID、房间出口、境界、功法前置、武技前置、敌人引用、秘境阶段与奖励、公司行业数值、旧数据映射、任务目标、奖励物品和最低内容配额。任何错误都会以非零状态退出并阻止服务启动。

可参考扩展示例：`packs/010-changning-north.json` 和 `packs/020-m4-mvp.json`。
