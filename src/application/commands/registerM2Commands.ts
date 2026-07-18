import type { CommandRegistry } from '../../command/CommandRegistry.js'
import { failure, info, success } from '../presentation/CommandResult.js'
import type { AcademyService } from '../academy/AcademyService.js'
import type { CultivationService } from '../cultivation/CultivationService.js'
import type { QuestService } from '../quest/QuestService.js'
import type { WorldService } from '../world/WorldService.js'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import type { EquipmentService } from '../inventory/EquipmentService.js'
import type { InventoryService } from '../inventory/InventoryService.js'
import type { EquipmentSlot } from '../../content/catalog/ContentTypes.js'

export interface M2CommandDependencies {
  world: WorldService
  cultivation: CultivationService
  quests: QuestService
  academy: AcademyService
  catalog: ContentCatalog
  equipment: EquipmentService
  inventory: InventoryService
}

function required(value: string | undefined): string | null {
  return value?.trim() || null
}

export function registerM2Commands(registry: CommandRegistry, dependencies: M2CommandDependencies): void {
  registry.register({
    name: 'look', aliases: ['查看', '观察', 'l'], description: '观察当前地点。', usage: 'look', mutates: false,
    async handler(context) {
      const room = await dependencies.world.currentRoom(context.session.characterId)
      return {
        type: 'scene',
        title: room.name,
        lines: dependencies.world.describe(room),
        view: 'scene',
        data: dependencies.world.roomView(room),
      }
    },
  })
  registry.register({
    name: 'go', aliases: ['移动', '走', 'g'], description: '沿出口移动。', usage: 'go <方向>', mutates: true,
    async handler(context) {
      const direction = required(context.args[0])
      if (! direction) return failure('用法：go <方向>')
      const room = await dependencies.world.move(context.session.characterId, direction, context.transaction!)
      return {
        type: 'success',
        title: room.name,
        lines: [`你来到了「${room.name}」。`, ...dependencies.world.describe(room)],
        view: 'scene',
        data: dependencies.world.roomView(room),
      }
    },
  })
  registry.register({
    name: 'map', aliases: ['地图', 'm'], description: '查看已载入的世界地图。', usage: 'map', mutates: false,
    async handler(context) {
      const room = await dependencies.world.currentRoom(context.session.characterId)
      return {
        type: 'info',
        title: '九州灵网地图',
        lines: ['【九州灵网地图】', ...dependencies.world.mapLines()],
        view: 'map',
        data: dependencies.world.mapView(room.id),
      }
    },
  })
  registry.register({
    name: 'scan', aliases: ['感知', '探查', 'sc'], description: '感知当前地点的灵气与危险。', usage: 'scan', mutates: false,
    async handler(context) {
      const room = await dependencies.world.currentRoom(context.session.characterId)
      return info(`灵气浓度：${room.aura.toFixed(1)}`, `危险等级：${room.danger}`, `人物：${room.npcs.map(npc => npc.name).join('、') || '无'}`)
    },
  })
  registry.register({
    name: 'talk', aliases: ['交谈', '对话', 't'], description: '与当前地点的人物交谈。', usage: 'talk <人物>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：talk <人物>')
      return info(await dependencies.world.talk(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'interact', aliases: ['互动', '调查', 'x'], description: '与当前地点的物件互动。', usage: 'interact <对象>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：interact <对象>')
      return info(await dependencies.world.interact(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'where', aliases: ['位置', '定位', 'wh'], description: '查看当前位置。', usage: 'where', mutates: false,
    async handler(context) {
      const room = await dependencies.world.currentRoom(context.session.characterId)
      return info(`当前位置：${room.name}（${room.areaId} / ${room.id}）`)
    },
  })
  registry.register({
    name: 'players', aliases: ['附近玩家', '附近', 'pl'], description: '查看同地点玩家。', usage: 'players', mutates: false,
    async handler(context) {
      const lines = await dependencies.world.players(context.session.characterId)
      return info('同地点修士：', ...(lines.length ? lines : ['无']))
    },
  })
  registry.register({
    name: 'cultivate', aliases: ['修炼', '境界', 'c'], description: '查看修炼状态与八维属性。', usage: 'cultivate', mutates: false,
    async handler(context) { return info(...await dependencies.cultivation.status(context.session.characterId)) },
  })
  registry.register({
    name: 'techniques', aliases: ['功法', '心法', 'tech'], description: '查看可用功法。', usage: 'techniques', mutates: false,
    async handler(context) { return info(...await dependencies.cultivation.techniques(context.session.characterId)) },
  })
  registry.register({
    name: 'martialarts', aliases: ['武技', '招式', 'ma'], description: '查看已载入的武技及研习条件。', usage: 'martialarts', mutates: false,
    async handler(context) { return info(...await dependencies.cultivation.martialArts(context.session.characterId)) },
  })
  registry.register({
    name: 'learnart', aliases: ['研习武技', '学招', 'la'], description: '学习或提升一项满足条件的武技。', usage: 'learnart <武技>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：learnart <武技>')
      return success(await dependencies.cultivation.learnMartialArt(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'setart', aliases: ['主武技', '装配武技', 'art'], description: '将已习得武技设为战斗主武技。', usage: 'setart <武技>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：setart <武技>')
      return success(await dependencies.cultivation.setMartialArt(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'equipment', aliases: ['装备', '穿戴', 'eq'], description: '查看、装备或卸下物品。', usage: 'equipment <status|equip|unequip> [物品或槽位]', mutates: args => ['equip', '装备', '穿戴', 'e', 'unequip', '卸下', '脱下', 'u'].includes(args[0]?.toLocaleLowerCase('en-US') ?? ''),
    async handler(context) {
      const action = context.args[0]?.toLocaleLowerCase('en-US') ?? 'status'
      if (['status', '状态', 'st'].includes(action)) {
        const equipment = await dependencies.equipment.view(context.session.characterId)
        return {
          type: 'info',
          title: '当前装备',
          lines: equipment.length
            ? equipment.map(row => `${row.slot.padEnd(10)} ${row.name} — ${row.effect}`)
            : ['当前没有装备任何物品。'],
          view: 'equipment',
          data: { equipment },
        }
      }
      if (['equip', '装备', '穿戴', 'e'].includes(action)) {
        const query = required(context.args.slice(1).join(' '))
        if (! query) return failure('用法：equipment equip <物品>')
        return success(await dependencies.equipment.equip(context.session.characterId, query, context.transaction!))
      }
      if (['unequip', '卸下', '脱下', 'u'].includes(action)) {
        const aliases: Record<string, EquipmentSlot> = {
          weapon: 'WEAPON', '武器': 'WEAPON', armor: 'ARMOR', '护甲': 'ARMOR',
          accessory: 'ACCESSORY', '饰品': 'ACCESSORY', footwear: 'FOOTWEAR', '鞋履': 'FOOTWEAR',
        }
        const slot = aliases[context.args[1]?.toLocaleLowerCase('en-US') ?? '']
        if (! slot) return failure('槽位支持 weapon/armor/accessory/footwear（武器/护甲/饰品/鞋履）。')
        return success(await dependencies.equipment.unequip(context.session.characterId, slot, context.transaction!))
      }
      return failure('用法：equipment <status|equip|unequip> [物品或槽位]')
    },
  })
  registry.register({
    name: 'inspect', aliases: ['鉴定', '查效果', 'ins'], description: '查看物品、功法、武技或境界的真实规则效果。', usage: 'inspect <ID或名称>', mutates: false,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：inspect <ID或名称>')
      const item = dependencies.catalog.findItem(query)
      if (item) return info(`${item.name} [${dependencies.inventory.categoryOf(item)}]`, item.description, `实际效果：${dependencies.inventory.describeEffect(item)}`)
      const technique = dependencies.catalog.findTechnique(query)
      if (technique) {
        const kind = technique.kind ?? 'PRIMARY'
        const actual = kind === 'PRIMARY'
          ? `吐纳与闭关基础收益 ×${technique.efficiency.toFixed(2)}`
          : kind === 'ACTIVE'
            ? `消耗 ${technique.activation?.spiritualPowerCost} 灵力，持续 ${technique.activation?.durationMinutes} 分钟，冷却 ${technique.activation?.cooldownMinutes} 分钟；战斗加成 ${JSON.stringify(technique.combatBonuses)}`
            : `习得后常驻战斗加成 ${JSON.stringify(technique.combatBonuses)}`
        return info(`${technique.name} [${technique.path}/${kind}]`, technique.description, `实际效果：${actual}；需要境界 ${dependencies.catalog.getRealm(technique.realmRequired)?.name ?? technique.realmRequired}`)
      }
      const martialArt = dependencies.catalog.findMartialArt(query)
      if (martialArt) return info(`${martialArt.name} [${martialArt.path}]`, martialArt.description, `实际效果：战斗威力 ${martialArt.power}；每次成功施展消耗 ${martialArt.energyCost} 灵力；需要境界 ${dependencies.catalog.getRealm(martialArt.realmRequired)?.name ?? martialArt.realmRequired}`)
      const realm = dependencies.catalog.getRealm(query)
      if (realm) return info(`${realm.name}（顺序 ${realm.order}）`, `阶段：${realm.stages.join('、')}`, realm.breakthrough ? `下一境界要求：修为 ${realm.breakthrough.cultivation}、心境 ${realm.breakthrough.mind}、体魄 ${realm.breakthrough.body}` : '当前没有更高突破配置。')
      return failure(`未找到内容「${query}」。`)
    },
  })
  registry.register({
    name: 'lore', aliases: ['世界观', '词条', 'lo'], description: '查看世界观词表及统一术语。', usage: 'lore [词条]', mutates: false,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (query) {
        const entry = dependencies.catalog.findGlossary(query)
        return entry ? info(`${entry.term} [${entry.category}]`, entry.description) : failure(`未找到词条「${query}」。`)
      }
      return info(...dependencies.catalog.glossary.map(entry => `${entry.id.padEnd(22)} ${entry.term} [${entry.category}] — ${entry.description}`))
    },
  })
  registry.register({
    name: 'practice', aliases: ['研习', '练功', 'pr'], description: '研习并选定功法。', usage: 'practice <功法>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：practice <功法>')
      return success(await dependencies.cultivation.practice(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'meditate', aliases: ['吐纳', '打坐', 'med'], description: '进行 1–30 分钟的主动吐纳。', usage: 'meditate <分钟>', mutates: true,
    async handler(context) {
      const raw = context.args[0]?.replace(/m$/iu, '')
      if (! raw || ! /^\d+$/u.test(raw)) return failure('用法：meditate <1–30分钟>')
      return success(await dependencies.cultivation.meditate(context.session.characterId, Number(raw), context.transaction!))
    },
  })
  registry.register({
    name: 'breakthrough', aliases: ['突破', '冲关', 'bt'], description: '准备或执行持久化突破。', usage: 'breakthrough <prepare|start>', mutates: true,
    async handler(context) {
      const action = context.args[0]?.toLocaleLowerCase('en-US')
      if (['prepare', '准备', 'p'].includes(action ?? '')) {
        return info(await dependencies.cultivation.prepareBreakthrough(context.session.characterId, context.transaction!))
      }
      if (['start', '开始', 's'].includes(action ?? '')) {
        return success(await dependencies.cultivation.startBreakthrough(context.session.characterId, context.transaction!))
      }
      return failure('用法：breakthrough <prepare|start>')
    },
  })
  registry.register({
    name: 'retreat', aliases: ['闭关', '静修', 'rt'], description: '管理最多 8 小时的离线闭关。', usage: 'retreat <start|status|stop>', mutates: args => ['start', '开始', 's', 'stop', '结束', 'x'].includes(args[0]?.toLocaleLowerCase('en-US') ?? ''),
    allowedDuringRetreat: true,
    async handler(context) {
      const action = context.args[0]?.toLocaleLowerCase('en-US')
      if (['start', '开始', 's'].includes(action ?? '')) return success(await dependencies.cultivation.startRetreat(context.session.characterId, context.transaction!))
      if (['stop', '结束', 'x'].includes(action ?? '')) return success(await dependencies.cultivation.stopRetreat(context.session.characterId, context.transaction!))
      if (['status', '状态', 'st'].includes(action ?? '')) return info(await dependencies.cultivation.retreatStatus(context.session.characterId))
      return failure('用法：retreat <start|status|stop>')
    },
  })
  registry.register({
    name: 'quests', aliases: ['任务', '委托', 'qs'], description: '查看任务目录和状态。', usage: 'quests', mutates: false,
    async handler(context) {
      const quests = await dependencies.quests.view(context.session.characterId)
      return {
        type: 'info',
        title: '任务追踪',
        lines: quests.map(quest =>
          `${quest.id.padEnd(20)} [${quest.status}] ${quest.title} — ${quest.description}`,
        ),
        view: 'quests',
        data: { quests },
      }
    },
  })
  registry.register({
    name: 'accept', aliases: ['接取', '接任务', 'ac'], description: '接取任务。', usage: 'accept <任务>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：accept <任务>')
      const room = await dependencies.world.currentRoom(context.session.characterId, context.transaction)
      return success(await dependencies.quests.accept(context.session.characterId, query, room.id, context.transaction!))
    },
  })
  registry.register({
    name: 'abandon', aliases: ['放弃任务', '弃任务', 'ab'], description: '放弃进行中的任务。', usage: 'abandon <任务>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：abandon <任务>')
      return info(await dependencies.quests.abandon(context.session.characterId, query, context.transaction!))
    },
  })
  registry.register({
    name: 'submit', aliases: ['提交任务', '交任务', 'su'], description: '提交已完成任务并领取奖励。', usage: 'submit <任务>', mutates: true,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：submit <任务>')
      return success(await dependencies.quests.submit(context.session.characterId, query, context.requestId, context.transaction!))
    },
  })
  registry.register({
    name: 'academy', aliases: ['书院', '学院', 'ad'], description: '注册书院、查看课程或学习。', usage: 'academy <enroll|status|courses|study> [课程]', mutates: args => ['enroll', '入学', 'e', 'study', '学习', 's'].includes(args[0]?.toLocaleLowerCase('en-US') ?? ''),
    async handler(context) {
      const action = context.args[0]?.toLocaleLowerCase('en-US')
      if (['enroll', '入学', 'e'].includes(action ?? '')) return success(await dependencies.academy.enroll(context.session.characterId, context.transaction!))
      if (['status', '状态', 'st'].includes(action ?? '')) return info(await dependencies.academy.status(context.session.characterId))
      if (['courses', '课程', 'c'].includes(action ?? '')) return info(...dependencies.academy.courses())
      if (['study', '学习', 's'].includes(action ?? '')) {
        const query = required(context.args.slice(1).join(' '))
        if (! query) return failure('用法：academy study <课程>')
        return success(await dependencies.academy.study(context.session.characterId, query, context.transaction!))
      }
      return failure('用法：academy <enroll|status|courses|study> [课程]')
    },
  })
  registry.register({
    name: 'content', aliases: ['内容', '资料', 'co'], description: '查看当前载入的世界内容与扩展包。', usage: 'content', mutates: false,
    async handler() {
      const catalog = dependencies.catalog
      return info(
        `内容统计：${catalog.rooms.length} 地点 / ${catalog.items.length} 物品 / ${catalog.techniques.length} 功法 / ${catalog.martialArts.length} 武技 / ${catalog.quests.length} 任务`,
        '已载入内容包：',
        ...(catalog.loadedPacks.length
          ? catalog.loadedPacks.map(pack => `${pack.id} — ${pack.name}${pack.description ? `：${pack.description}` : ''}`)
          : ['仅核心内容']),
      )
    },
  })
}
