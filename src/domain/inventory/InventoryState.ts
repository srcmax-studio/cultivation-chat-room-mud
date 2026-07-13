export interface InventoryStack {
  itemId: string
  quantity: number
}

export interface InventoryState {
  version: 1
  stacks: InventoryStack[]
}

export const EMPTY_INVENTORY: InventoryState = {
  version: 1,
  stacks: [],
}
