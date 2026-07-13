import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ContentCatalog } from './ContentCatalog.js'
import { ContentComposer } from './ContentComposer.js'
import { ContentValidationError } from './ContentValidationError.js'
import type { ContentPackData, GameContentData, QuestStepDefinition } from './ContentTypes.js'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && ! Array.isArray(value)
}

function uniqueIds(
  section: string,
  values: Array<{ id: string }>,
  problems: string[],
): Set<string> {
  const ids = new Set<string>()
  for (const value of values) {
    const id = value.id?.trim().toLocaleLowerCase('en-US')
    if (! id || ids.has(id)) {
      problems.push(`${section} 存在空 ID 或重复 ID：${value.id}`)
    }
    ids.add(id)
  }
  return ids
}

function validateStepTarget(
  step: QuestStepDefinition,
  roomIds: Set<string>,
  techniqueIds: Set<string>,
  npcIds: Set<string>,
  problems: string[],
  questId: string,
): void {
  if (step.amount < 1 || ! Number.isSafeInteger(step.amount)) {
    problems.push(`任务 ${questId} 的步骤 ${step.id} 数量无效。`)
  }
  if (step.type === 'VISIT' && (! step.target || ! roomIds.has(step.target))) {
    problems.push(`任务 ${questId} 的 VISIT 目标不存在：${step.target}`)
  }
  if (step.type === 'PRACTICE' && (! step.target || ! techniqueIds.has(step.target))) {
    problems.push(`任务 ${questId} 的 PRACTICE 目标不存在：${step.target}`)
  }
  if (step.type === 'TALK' && (! step.target || ! npcIds.has(step.target))) {
    problems.push(`任务 ${questId} 的 TALK 目标不存在：${step.target}`)
  }
}

export class ContentLoader {
  load(directory: string): ContentCatalog {
    const file = join(directory, 'game-content.json')
    const data = this.validateShape(this.readJson(file))
    const packDirectory = join(directory, 'packs')
    const packs = existsSync(packDirectory)
      ? readdirSync(packDirectory)
          .filter(name => name.endsWith('.json'))
          .sort((left, right) => left.localeCompare(right, 'en-US'))
          .map(name => this.validatePackShape(this.readJson(join(packDirectory, name))))
      : []
    return this.loadData(data, packs)
  }

  /** 直接导入内存数据结构；适合测试、编辑器、插件和未来管理后台。 */
  loadData(data: GameContentData, packs: readonly ContentPackData[] = []): ContentCatalog {
    const base = this.validateShape(data)
    const validatedPacks = packs.map(pack => this.validatePackShape(pack))
    const composed = new ContentComposer().compose(base, validatedPacks)
    const validated = this.validateShape(composed.data)
    this.validateReferences(validated)
    return new ContentCatalog(validated, composed.packs)
  }

  private readJson(file: string): unknown {
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as unknown
    } catch (error) {
      throw new ContentValidationError([
        `无法读取 ${file}：${error instanceof Error ? error.message : String(error)}`,
      ])
    }
  }

  private validatePackShape(raw: unknown): ContentPackData {
    if (! isRecord(raw) || raw.schemaVersion !== 1
      || typeof raw.packId !== 'string' || typeof raw.name !== 'string') {
      throw new ContentValidationError(['内容包必须提供 schemaVersion=1、packId 和 name。'])
    }
    for (const key of [
      'items', 'rooms', 'roomExtensions', 'realms', 'techniques',
      'martialArts', 'quests', 'academyCourses',
    ]) {
      if (raw[key] !== undefined && ! Array.isArray(raw[key])) {
        throw new ContentValidationError([`内容包 ${raw.packId} 的 ${key} 必须是数组。`])
      }
    }
    return raw as unknown as ContentPackData
  }

  private validateShape(raw: unknown): GameContentData {
    const problems: string[] = []
    if (! isRecord(raw) || raw.schemaVersion !== 1) {
      throw new ContentValidationError(['schemaVersion 必须为 1。'])
    }
    for (const key of ['items', 'rooms', 'realms', 'techniques', 'martialArts', 'quests', 'academyCourses']) {
      if (! Array.isArray(raw[key])) {
        problems.push(`${key} 必须是数组。`)
      }
    }
    if (typeof raw.defaultRoomId !== 'string') {
      problems.push('defaultRoomId 必须是字符串。')
    }
    if (problems.length) {
      throw new ContentValidationError(problems)
    }

    const data = raw as unknown as GameContentData
    for (const item of data.items) {
      if (! isRecord(item) || ! isRecord(item.effect)
        || ! [item.id, item.name, item.unit, item.price, item.description].every(value => typeof value === 'string')
        || ! ['ENERGY', 'KNOWLEDGE', 'RANK'].includes(String(item.effect.type))) {
        problems.push('items 中存在字段不完整的物品。')
      }
    }
    for (const room of data.rooms) {
      if (! isRecord(room) || ! [room.id, room.areaId, room.name, room.description].every(value => typeof value === 'string')
        || typeof room.aura !== 'number' || typeof room.danger !== 'number'
        || ! Array.isArray(room.exits) || ! Array.isArray(room.npcs) || ! Array.isArray(room.objects)
        || ! room.exits.every(exit => isRecord(exit) && typeof exit.direction === 'string' && typeof exit.target === 'string')
        || ! [...room.npcs, ...room.objects].every(actor => isRecord(actor)
          && typeof actor.id === 'string' && typeof actor.name === 'string' && typeof actor.description === 'string')) {
        problems.push('rooms 中存在字段不完整的房间、出口或场景对象。')
      }
    }
    for (const realm of data.realms) {
      if (! isRecord(realm) || typeof realm.id !== 'string' || typeof realm.name !== 'string'
        || typeof realm.order !== 'number' || ! Array.isArray(realm.stages)
        || ! realm.stages.every(stage => typeof stage === 'string')
        || (realm.breakthrough !== null && ! isRecord(realm.breakthrough))) {
        problems.push('realms 中存在字段不完整的境界。')
      }
    }
    for (const technique of data.techniques) {
      if (! isRecord(technique) || ! [technique.id, technique.name, technique.realmRequired, technique.description].every(value => typeof value === 'string')
        || ! ['SWORD', 'BODY', 'MAGIC'].includes(String(technique.path)) || typeof technique.efficiency !== 'number') {
        problems.push('techniques 中存在字段不完整的功法。')
      }
    }
    for (const martialArt of data.martialArts) {
      if (! isRecord(martialArt)
        || ! [martialArt.id, martialArt.name, martialArt.realmRequired, martialArt.description].every(value => typeof value === 'string')
        || ! ['SWORD', 'BODY', 'MAGIC'].includes(String(martialArt.path))
        || typeof martialArt.energyCost !== 'number' || typeof martialArt.power !== 'number') {
        problems.push('martialArts 中存在字段不完整的武技。')
      }
    }
    for (const quest of data.quests) {
      if (! isRecord(quest) || typeof quest.id !== 'string' || typeof quest.title !== 'string'
        || typeof quest.description !== 'string' || ! ['NORMAL', 'LONG'].includes(String(quest.category))
        || ! Array.isArray(quest.steps) || ! isRecord(quest.rewards)
        || ! quest.steps.every(step => isRecord(step) && typeof step.id === 'string'
          && ['VISIT', 'TALK', 'PRACTICE', 'MEDITATE'].includes(String(step.type))
          && typeof step.amount === 'number' && typeof step.text === 'string')) {
        problems.push('quests 中存在字段不完整的任务、步骤或奖励。')
      }
    }
    for (const course of data.academyCourses) {
      if (! isRecord(course) || ! [course.id, course.name, course.knowledgeReward, course.description].every(value => typeof value === 'string')
        || typeof course.energyCost !== 'number') {
        problems.push('academyCourses 中存在字段不完整的课程。')
      }
    }
    if (problems.length) {
      throw new ContentValidationError(problems)
    }
    return data
  }

  private validateReferences(data: GameContentData): void {
    const problems: string[] = []
    const itemIds = uniqueIds('items', data.items, problems)
    const roomIds = uniqueIds('rooms', data.rooms, problems)
    const realmIds = uniqueIds('realms', data.realms, problems)
    const techniqueIds = uniqueIds('techniques', data.techniques, problems)
    uniqueIds('martialArts', data.martialArts, problems)
    uniqueIds('quests', data.quests, problems)
    uniqueIds('academyCourses', data.academyCourses, problems)

    const npcIds = new Set(data.rooms.flatMap(room => room.npcs.map(npc => npc.id)))
    if (! roomIds.has(data.defaultRoomId)) {
      problems.push(`默认房间不存在：${data.defaultRoomId}`)
    }
    for (const item of data.items) {
      if (! /^\d+$/u.test(item.price) || BigInt(item.price) < 0n) {
        problems.push(`物品 ${item.id} 的价格无效。`)
      }
    }
    for (const room of data.rooms) {
      const directions = room.exits.map(exit => exit.direction.trim().toLocaleLowerCase('en-US'))
      const actorIds = [...room.npcs, ...room.objects].map(actor => actor.id.trim().toLocaleLowerCase('en-US'))
      if (new Set(directions).size !== directions.length || new Set(actorIds).size !== actorIds.length) {
        problems.push(`房间 ${room.id} 存在重复出口方向或场景对象 ID。`)
      }
      for (const exit of room.exits) {
        if (! roomIds.has(exit.target)) {
          problems.push(`房间 ${room.id} 的出口目标不存在：${exit.target}`)
        }
      }
    }
    for (const realm of data.realms) {
      if (! realm.stages.length || realm.order < 0) {
        problems.push(`境界 ${realm.id} 的顺序或阶段无效。`)
      }
    }
    for (const technique of data.techniques) {
      if (! realmIds.has(technique.realmRequired) || technique.efficiency <= 0) {
        problems.push(`功法 ${technique.id} 的境界引用或效率无效。`)
      }
    }
    for (const martialArt of data.martialArts) {
      if (! realmIds.has(martialArt.realmRequired)
        || (martialArt.techniqueRequired && ! techniqueIds.has(martialArt.techniqueRequired))
        || martialArt.energyCost < 0 || martialArt.power < 1) {
        problems.push(`武技 ${martialArt.id} 的境界、功法引用或数值无效。`)
      }
    }
    for (const quest of data.quests) {
      if (quest.startRoom && ! roomIds.has(quest.startRoom)) {
        problems.push(`任务 ${quest.id} 的起始房间不存在：${quest.startRoom}`)
      }
      uniqueIds(`quest:${quest.id}:steps`, quest.steps, problems)
      for (const step of quest.steps) {
        validateStepTarget(step, roomIds, techniqueIds, npcIds, problems, quest.id)
      }
      for (const reward of quest.rewards.items ?? []) {
        if (! itemIds.has(reward.itemId) || reward.quantity < 1) {
          problems.push(`任务 ${quest.id} 的物品奖励无效：${reward.itemId}`)
        }
      }
    }
    if (data.items.length < 20) {
      problems.push(`M2 至少需要 20 种物品，当前只有 ${data.items.length} 种。`)
    }
    if (data.rooms.length < 8) {
      problems.push(`世界至少需要 8 个房间，当前有 ${data.rooms.length} 个。`)
    }
    if (data.techniques.length < 3 || data.quests.filter(quest => quest.category === 'NORMAL').length < 5
      || data.quests.filter(quest => quest.category === 'LONG').length < 1) {
      problems.push('M2 功法或任务内容配额未达标。')
    }
    if (problems.length) {
      throw new ContentValidationError(problems)
    }
  }
}
