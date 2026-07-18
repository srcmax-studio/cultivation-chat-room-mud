import type { Transaction } from 'sequelize'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import type { QuestEventType } from '../../content/catalog/ContentTypes.js'
import { CommandError } from '../../command/CommandError.js'
import { Character } from '../../infrastructure/database/models/Character.js'
import { CharacterCultivation } from '../../infrastructure/database/models/CharacterCultivation.js'
import { QuestInstance } from '../../infrastructure/database/models/QuestInstance.js'
import type { LedgerService } from '../economy/LedgerService.js'
import type { InventoryService } from '../inventory/InventoryService.js'

type Progress = Record<string, number>

export interface QuestView {
  id: string
  title: string
  category: string
  description: string
  startRoom?: string
  status: string
  steps: Array<{ id: string; text: string; current: number; required: number; complete: boolean }>
  rewards: unknown
}

export function renderQuestList(quests: readonly QuestView[]): string[] {
  return quests.flatMap(quest => {
    const summary = `${quest.id.padEnd(20)} [${quest.status}] ${quest.title} — ${quest.description}`
    if (!['ACTIVE', 'READY'].includes(quest.status)) return [summary]
    return [
      summary,
      ...quest.steps.map(step =>
        `  ${step.complete ? '[x]' : '[ ]'} ${step.text}（${step.current}/${step.required}）`,
      ),
    ]
  })
}

export class QuestService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly ledger: LedgerService,
    private readonly inventory: InventoryService,
  ) {}

  async list(characterId: string): Promise<string[]> {
    return renderQuestList(await this.view(characterId))
  }

  async hasCompletedEver(
    characterId: string,
    questId: string,
    transaction?: Transaction,
  ): Promise<boolean> {
    const quest = this.catalog.findQuest(questId)
    if (!quest) return false
    return Boolean(await QuestInstance.findOne({
      where: { characterId, questId: quest.id, status: 'COMPLETED' },
      transaction,
    }))
  }

  async view(characterId: string): Promise<QuestView[]> {
    const instances = await QuestInstance.findAll({ where: { characterId } })
    const byQuest = new Map(instances.map(instance => [instance.questId, instance]))
    return this.catalog.quests.map(quest => {
      const instance = byQuest.get(quest.id)
      let progress: Progress = {}
      try {
        progress = instance ? JSON.parse(instance.progressData) as Progress : {}
      } catch {
        progress = {}
      }
      return {
        id: quest.id,
        title: quest.title,
        category: quest.category,
        description: quest.description,
        ...(quest.startRoom ? { startRoom: quest.startRoom } : {}),
        status: instance?.status ?? 'AVAILABLE',
        steps: quest.steps.map(step => ({
          id: step.id,
          text: step.text,
          current: progress[step.id] ?? 0,
          required: step.amount,
          complete: (progress[step.id] ?? 0) >= step.amount,
        })),
        rewards: quest.rewards,
      }
    })
  }

  async accept(characterId: string, query: string, roomId: string, transaction: Transaction): Promise<string> {
    const quest = this.catalog.findQuest(query)
    if (! quest) throw new CommandError(`未找到任务「${query}」。`, 'QUEST_NOT_FOUND')
    if (quest.startRoom && quest.startRoom !== roomId) {
      const room = this.catalog.getRoom(quest.startRoom)
      throw new CommandError(`请前往「${room?.name ?? quest.startRoom}」接取该任务。`, 'QUEST_WRONG_ROOM')
    }
    const existing = await QuestInstance.findOne({
      where: { characterId, questId: quest.id }, transaction, lock: transaction.LOCK.UPDATE,
    })
    if (existing && existing.status !== 'ABANDONED') {
      throw new CommandError('该任务已经接取或完成。', 'QUEST_ALREADY_ACCEPTED')
    }
    const progress = Object.fromEntries(quest.steps.map(step => [step.id, 0]))
    if (existing) {
      existing.status = 'ACTIVE'
      existing.progressData = JSON.stringify(progress)
      existing.acceptedAt = new Date()
      existing.completedAt = null
      await existing.save({ transaction })
    } else {
      await QuestInstance.create({
        characterId, questId: quest.id, status: 'ACTIVE', progressData: JSON.stringify(progress),
        acceptedAt: new Date(), completedAt: null,
      }, { transaction })
    }
    return `已接取任务「${quest.title}」。`
  }

  async abandon(characterId: string, query: string, transaction: Transaction): Promise<string> {
    const quest = this.catalog.findQuest(query)
    if (! quest) throw new CommandError(`未找到任务「${query}」。`, 'QUEST_NOT_FOUND')
    const instance = await QuestInstance.findOne({
      where: { characterId, questId: quest.id }, transaction, lock: transaction.LOCK.UPDATE,
    })
    if (! instance || ! ['ACTIVE', 'READY'].includes(instance.status)) {
      throw new CommandError('该任务当前无法放弃。', 'QUEST_NOT_ACTIVE')
    }
    instance.status = 'ABANDONED'
    await instance.save({ transaction })
    return `已放弃任务「${quest.title}」。`
  }

  async recordEvent(
    characterId: string,
    type: QuestEventType,
    target: string | undefined,
    amount: number,
    transaction: Transaction,
  ): Promise<void> {
    const instances = await QuestInstance.findAll({
      where: { characterId, status: 'ACTIVE' },
      order: [['questId', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    for (const instance of instances) {
      const quest = this.catalog.findQuest(instance.questId)
      if (! quest) continue
      const progress = JSON.parse(instance.progressData) as Progress
      for (const step of quest.steps) {
        if (step.type === type && (! step.target || step.target === target)) {
          progress[step.id] = Math.min(step.amount, (progress[step.id] ?? 0) + amount)
        }
      }
      instance.progressData = JSON.stringify(progress)
      if (quest.steps.every(step => (progress[step.id] ?? 0) >= step.amount)) instance.status = 'READY'
      await instance.save({ transaction })
    }
  }

  async submit(characterId: string, query: string, requestId: string, transaction: Transaction): Promise<string> {
    const quest = this.catalog.findQuest(query)
    if (! quest) throw new CommandError(`未找到任务「${query}」。`, 'QUEST_NOT_FOUND')
    const instance = await QuestInstance.findOne({
      where: { characterId, questId: quest.id }, transaction, lock: transaction.LOCK.UPDATE,
    })
    if (instance?.status === 'COMPLETED') {
      return `任务「${quest.title}」已经提交，奖励不会重复发放。`
    }
    if (! instance || instance.status !== 'READY') {
      throw new CommandError('任务尚未完成，不能提交。', 'QUEST_NOT_READY')
    }
    const character = await Character.findByPk(characterId, { transaction, lock: transaction.LOCK.UPDATE })
    const cultivation = await CharacterCultivation.findByPk(characterId, { transaction, lock: transaction.LOCK.UPDATE })
    if (! character || ! cultivation) throw new CommandError('角色状态不存在。', 'CHARACTER_NOT_FOUND')

    for (const [currency, amount] of [
      ['MUNDANE', quest.rewards.mundane], ['SPIRIT_STONE', quest.rewards.spiritStone],
    ] as const) {
      if (! amount || BigInt(amount) === 0n) continue
      const player = await this.ledger.getCharacterWallet(characterId, currency, transaction)
      const system = await this.ledger.getSystemWallet(currency, transaction)
      if (! player) throw new CommandError('角色钱包不存在。', 'WALLET_NOT_FOUND')
      await this.ledger.transfer({
        fromAccountId: system.id, toAccountId: player.id, currency, amount: BigInt(amount),
        reason: 'QUEST_REWARD', requestId: `${requestId}-${currency}`,
        metadata: { characterId, questId: quest.id },
      }, transaction)
    }
    for (const reward of quest.rewards.items ?? []) {
      const item = this.catalog.findItem(reward.itemId)
      if (item) this.inventory.add(character, item, reward.quantity)
    }
    cultivation.cultivation = (BigInt(cultivation.cultivation) + BigInt(quest.rewards.cultivation ?? '0')).toString()
    instance.status = 'COMPLETED'
    instance.completedAt = new Date()
    await Promise.all([character.save({ transaction }), cultivation.save({ transaction }), instance.save({ transaction })])
    return `任务「${quest.title}」已提交，奖励已发放。`
  }
}
