import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import type { ItemDefinitionData } from '../../content/catalog/ContentTypes.js'
import { EMPTY_INVENTORY, type InventoryState } from '../../domain/inventory/InventoryState.js'
import type { Character } from '../../infrastructure/database/models/Character.js'
import { InventoryError } from './InventoryError.js'

const MAX_STACK_QUANTITY = 999_999

export interface InventoryLine {
  itemId: string
  name: string
  unit: string
  quantity: number
  known: boolean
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
      }
    })
  }

  add(character: Character, item: ItemDefinitionData, quantity: number): void {
    this.assertQuantity(quantity)
    const inventory = this.parse(character.inventoryData)
    const stack = inventory.stacks.find(candidate => candidate.itemId === item.id)
    if (stack) {
      if (stack.quantity + quantity > MAX_STACK_QUANTITY) {
        throw new InventoryError('物品堆叠数量超过上限。', 'STACK_LIMIT')
      }
      stack.quantity += quantity
    } else {
      inventory.stacks.push({ itemId: item.id, quantity })
    }
    character.inventoryData = JSON.stringify(inventory)
  }

  consume(character: Character, query: string, quantity: number): string {
    this.assertQuantity(quantity)
    const item = this.catalog.findItem(query)
    if (! item) {
      throw new InventoryError(`未找到物品「${query}」。`, 'ITEM_NOT_FOUND')
    }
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

  private assertQuantity(quantity: number): void {
    if (! Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_STACK_QUANTITY) {
      throw new InventoryError(`数量必须是 1–${MAX_STACK_QUANTITY} 的整数。`, 'INVALID_QUANTITY')
    }
  }
}
