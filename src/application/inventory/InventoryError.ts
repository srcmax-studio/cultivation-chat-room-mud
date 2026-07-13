import { CommandError } from '../../command/CommandError.js'

export class InventoryError extends CommandError {
  constructor(
    message: string,
    code: 'INVALID_QUANTITY' | 'ITEM_NOT_FOUND' | 'INSUFFICIENT_ITEMS' | 'STACK_LIMIT',
  ) {
    super(message, code)
    this.name = 'InventoryError'
  }
}
