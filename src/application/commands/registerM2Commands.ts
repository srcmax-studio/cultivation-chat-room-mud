import type { CommandRegistry } from '../../command/CommandRegistry.js'
import { failure, info, success } from '../../transport/renderer/CommandResult.js'
import type { AcademyService } from '../academy/AcademyService.js'
import type { CultivationService } from '../cultivation/CultivationService.js'
import type { QuestService } from '../quest/QuestService.js'
import type { WorldService } from '../world/WorldService.js'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'

export interface M2CommandDependencies {
  world: WorldService
  cultivation: CultivationService
  quests: QuestService
  academy: AcademyService
  catalog: ContentCatalog
}

function required(value: string | undefined): string | null {
  return value?.trim() || null
}

export function registerM2Commands(registry: CommandRegistry, dependencies: M2CommandDependencies): void {
  registry.register({
    name: 'look', aliases: ['查看', '观察', 'l'], description: '观察当前地点。', usage: 'look', mutates: false,
    async handler(context) {
      return info(...dependencies.world.describe(await dependencies.world.currentRoom(context.session.characterId)))
    },
  })
  registry.register({
    name: 'go', aliases: ['移动', '走', 'g'], description: '沿出口移动。', usage: 'go <方向>', mutates: true,
    async handler(context) {
      const direction = required(context.args[0])
      if (! direction) return failure('用法：go <方向>')
      const room = await dependencies.world.move(context.session.characterId, direction, context.transaction!)
      return success(`你来到了「${room.name}」。`, ...dependencies.world.describe(room))
    },
  })
  registry.register({
    name: 'map', aliases: ['地图', 'm'], description: '查看已载入的世界地图。', usage: 'map', mutates: false,
    async handler() { return info('【九州灵网地图】', ...dependencies.world.mapLines()) },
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
    name: 'interact', aliases: ['互动', '调查', 'x'], description: '与当前地点的物件互动。', usage: 'interact <对象>', mutates: false,
    async handler(context) {
      const query = required(context.args.join(' '))
      if (! query) return failure('用法：interact <对象>')
      return info(await dependencies.world.interact(context.session.characterId, query))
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
    name: 'retreat', aliases: ['闭关', '静修', 'rt'], description: '管理最多 8 小时的离线闭关。', usage: 'retreat <start|status|stop>', mutates: true,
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
    async handler(context) { return info(...await dependencies.quests.list(context.session.characterId)) },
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
    name: 'academy', aliases: ['书院', '学院', 'ad'], description: '注册书院、查看课程或学习。', usage: 'academy <enroll|status|courses|study> [课程]', mutates: true,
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
