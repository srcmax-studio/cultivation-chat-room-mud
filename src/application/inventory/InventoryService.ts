import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import type { ItemCategory, ItemDefinitionData } from '../../content/catalog/ContentTypes.js'
import { EMPTY_INVENTORY, type InventoryState } from '../../domain/inventory/InventoryState.js'
import type { Character } from '../../infrastructure/database/models/Character.js'
import { InventoryError } from './InventoryError.js'
import type { Transaction } from 'sequelize'
import { ItemInstance } from '../../infrastructure/database/models/V1Models.js'

const MAX_STACK_QUANTITY = 999_999

export interface InventoryLine {
  itemId: string
  name: string
  unit: string
  quantity: number
  known: boolean
  category: ItemCategory
  quality?: string
  instanceId?: string
  bound?: boolean
  expiresAt?: Date | null
}

export class InventoryService {
  constructor(private readonly catalog: ContentCatalog) {}

  parse(serialized: string): InventoryState {
    try {
      const value = JSON.parse(serialized) as Partial<InventoryState>
      if (value.version !== 1 || ! Array.isArray(value.stacks)) {
        return structuredClone(EMPTY_INVENTORY)
      }
      const stacks = value.stacks
        .filter(stack =>
          typeof stack?.itemId === 'string'
          && Number.isSafeInteger(stack.quantity)
          && stack.quantity > 0,
        )
        .map(stack => ({ itemId: stack.itemId, quantity: stack.quantity }))
      return { version: 1, stacks }
    } catch {
      return structuredClone(EMPTY_INVENTORY)
    }
  }

  list(character: Character): InventoryLine[] {
    return this.parse(character.inventoryData).stacks.map(stack => {
      const definition = this.catalog.findItem(stack.itemId)
      return {
        itemId: stack.itemId,
        name: definition?.name ?? `未知物品(${stack.itemId})`,
        unit: definition?.unit ?? '件',
        quantity: stack.quantity,
        known: Boolean(definition),
        category: definition ? this.categoryOf(definition) : 'MATERIAL',
        quality: definition?.quality ?? 'MUNDANE',
      }
    })
  }

  add(character: Character, item: ItemDefinitionData, quantity: number): void {
    this.assertQuantity(quantity)
    if (item.unique) {
      throw new InventoryError('唯一物品必须创建独立实例。', 'UNIQUE_ITEM_REQUIRES_INSTANCE')
    }
    const inventory = this.parse(character.inventoryData)
    const stackLimit = item.stackLimit ?? MAX_STACK_QUANTITY
    const stack = inventory.stacks.find(candidate => candidate.itemId === item.id)
    if (stack) {
      if (stack.quantity + quantity > stackLimit) {
        throw new InventoryError('物品堆叠数量超过上限。', 'STACK_LIMIT')
      }
      stack.quantity += quantity
    } else {
      if (quantity > stackLimit) {
        throw new InventoryError('物品堆叠数量超过上限。', 'STACK_LIMIT')
      }
      inventory.stacks.push({ itemId: item.id, quantity })
    }
    character.inventoryData = JSON.stringify(inventory)
  }

  async addUnique(
    characterId: string,
    item: ItemDefinitionData,
    transaction: Transaction,
    properties: Record<string, unknown> = {},
    now: Date = new Date(),
  ): Promise<ItemInstance> {
    if (!item.unique) {
      throw new InventoryError('该物品不是唯一实例物品。', 'ITEM_NOT_UNIQUE')
    }
    return ItemInstance.create({
      characterId,
      itemId: item.id,
      bound: item.binding === 'ON_PICKUP',
      expiresAt: item.expiresAfterMinutes
        ? new Date(now.getTime() + item.expiresAfterMinutes * 60_000)
        : null,
      state: 'ACTIVE',
      propertiesData: JSON.stringify({ quality: item.quality ?? 'MUNDANE', ...properties }),
    }, { transaction })
  }

  async uniqueItems(characterId: string): Promise<InventoryLine[]> {
    const instances = await ItemInstance.findAll({
      where: { characterId, state: ['ACTIVE', 'EQUIPPED'] },
      order: [['createdAt', 'ASC']],
    })
    return instances.map(instance => {
      const definition = this.catalog.findItem(instance.itemId)
      return {
        itemId: instance.itemId,
        name: definition?.name ?? `未知物品(${instance.itemId})`,
        unit: definition?.unit ?? '件',
        quantity: 1,
        known: Boolean(definition),
        category: definition ? this.categoryOf(definition) : 'MATERIAL',
        quality: definition?.quality ?? 'MUNDANE',
        instanceId: instance.id,
        bound: instance.bound,
        expiresAt: instance.expiresAt,
      }
    })
  }

  consume(character: Character, query: string, quantity: number): string {
    this.assertQuantity(quantity)
    const item = this.catalog.findItem(query)
    if (! item) {
      throw new InventoryError(`未找到物品「${query}」。`, 'ITEM_NOT_FOUND')
    }
    if (this.categoryOf(item) !== 'CONSUMABLE' || item.effect.type === 'NONE') {
      const hint = item.equipment ? '请使用 equipment equip <物品> 进行装备。' : '该物品不能直接使用。'
      throw new InventoryError(`「${item.name}」不是可消耗道具。${hint}`, 'ITEM_NOT_CONSUMABLE')
    }
    this.take(character, item, quantity)

    switch (item.effect.type) {
      case 'ENERGY': {
        const amount = item.effect.amount * quantity
        character.energy += amount
        return `体力增加了 ${amount} 点。`
      }
      case 'KNOWLEDGE': {
        const amount = BigInt(item.effect.amount) * BigInt(quantity)
        character.knowledge = (BigInt(character.knowledge) + amount).toString()
        return `学识增加了 ${amount} 点。`
      }
      case 'RANK': {
        const amount = item.effect.amount * quantity
        character.rank += amount
        return `论道星级增加了 ${amount} 点。`
      }
    }
  }

  take(character: Character, item: ItemDefinitionData, quantity: number): void {
    this.assertQuantity(quantity)
    const inventory = this.parse(character.inventoryData)
    const stack = inventory.stacks.find(candidate => candidate.itemId === item.id)
    if (! stack || stack.quantity < quantity) {
      throw new InventoryError(`「${item.name}」数量不足 ${quantity}${item.unit}。`, 'INSUFFICIENT_ITEMS')
    }

    stack.quantity -= quantity
    if (stack.quantity === 0) {
      inventory.stacks = inventory.stacks.filter(candidate => candidate !== stack)
    }
    character.inventoryData = JSON.stringify(inventory)
  }

  categoryOf(item: ItemDefinitionData): ItemCategory {
    return item.category ?? (item.effect.type === 'NONE' ? 'MATERIAL' : 'CONSUMABLE')
  }

  describeEffect(item: ItemDefinitionData): string {
    if (item.equipment) {
      const labels: Record<string, string> = {
        attack: '攻击', defense: '防御', maxHealth: '生命', spiritualPower: '灵力',
        speed: '身法', cultivationEfficiencyBps: '修炼效率(万分比)',
      }
      const bonuses = Object.entries(item.equipment.bonuses)
        .map(([key, value]) => `${labels[key] ?? key}+${value}`)
      return `装备槽：${item.equipment.slot}；${bonuses.join('、')}`
    }
    switch (item.effect.type) {
      case 'NONE':
        return '不可直接使用'
      case 'ENERGY': {
        return `每${item.unit}恢复 ${item.effect.amount} 点体力`
      }
      case 'KNOWLEDGE': {
        return `每${item.unit}增加 ${item.effect.amount} 点学识`
      }
      case 'RANK': {
        return `每${item.unit}增加 ${item.effect.amount} 点论道星级`
      }
    }
  }

  private assertQuantity(quantity: number): void {
    if (! Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_STACK_QUANTITY) {
      throw new InventoryError(`数量必须是 1–${MAX_STACK_QUANTITY} 的整数。`, 'INVALID_QUANTITY')
    }
  }
}
