import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ContentCatalog } from './ContentCatalog.js'
import { ContentValidationError } from './ContentValidationError.js'
import type { GameContentData, QuestStepDefinition } from './ContentTypes.js'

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
    if (! value.id || ids.has(value.id)) {
      problems.push(`${section} 存在空 ID 或重复 ID：${value.id}`)
    }
    ids.add(value.id)
  }
  return ids
}

function validateStepTarget(
  step: QuestStepDefinition,
  roomIds: Set<string>,
  techniqueIds: Set<string>,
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
  if (step.type === 'TALK' && ! step.target) {
    problems.push(`任务 ${questId} 的 TALK 步骤缺少目标。`)
  }
}

export class ContentLoader {
  load(directory: string): ContentCatalog {
    const file = join(directory, 'game-content.json')
    let raw: unknown
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      throw new ContentValidationError([
        `无法读取 ${file}：${error instanceof Error ? error.message : String(error)}`,
      ])
    }
    const data = this.validateShape(raw)
    this.validateReferences(data)
    return new ContentCatalog(data)
  }

  private validateShape(raw: unknown): GameContentData {
    const problems: string[] = []
    if (! isRecord(raw) || raw.schemaVersion !== 1) {
      throw new ContentValidationError(['schemaVersion 必须为 1。'])
    }
    for (const key of ['items', 'rooms', 'realms', 'techniques', 'quests', 'academyCourses']) {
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
    uniqueIds('quests', data.quests, problems)
    uniqueIds('academyCourses', data.academyCourses, problems)

    if (! roomIds.has(data.defaultRoomId)) {
      problems.push(`默认房间不存在：${data.defaultRoomId}`)
    }
    for (const item of data.items) {
      if (! /^\d+$/u.test(item.price) || BigInt(item.price) < 0n) {
        problems.push(`物品 ${item.id} 的价格无效。`)
      }
    }
    for (const room of data.rooms) {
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
    for (const quest of data.quests) {
      if (quest.startRoom && ! roomIds.has(quest.startRoom)) {
        problems.push(`任务 ${quest.id} 的起始房间不存在：${quest.startRoom}`)
      }
      uniqueIds(`quest:${quest.id}:steps`, quest.steps, problems)
      for (const step of quest.steps) {
        validateStepTarget(step, roomIds, techniqueIds, problems, quest.id)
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
    if (data.rooms.length < 8 || data.rooms.length > 10) {
      problems.push(`M2 需要 8–10 个房间，当前有 ${data.rooms.length} 个。`)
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
