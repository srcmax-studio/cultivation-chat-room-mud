import { CommandError } from '../../command/CommandError.js'

export class InventoryError extends CommandError {
  constructor(
    message: string,
    code:
      | 'INVALID_QUANTITY'
      | 'ITEM_NOT_FOUND'
      | 'INSUFFICIENT_ITEMS'
      | 'STACK_LIMIT'
      | 'ITEM_NOT_CONSUMABLE'
      | 'UNIQUE_ITEM_REQUIRES_INSTANCE'
      | 'ITEM_NOT_UNIQUE',
  ) {
    super(message, code)
    this.name = 'InventoryError'
  }
}
