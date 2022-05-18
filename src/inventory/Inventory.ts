import type { ItemStack } from './ItemStack.js'
import * as defaultItems from './Defaults.js'

export class Inventory {
  private itemStacks: Map<string, ItemStack>;
  private serializable: ItemStack[] = [];

  constructor(itemStacks?: Map<string, ItemStack>) {
    this.itemStacks = itemStacks ?? new Map<string, ItemStack>();
  }

  getAll(): ItemStack[] {
    return Array.from(this.itemStacks.values());
  }

  get(item: ItemStack | string): ItemStack | undefined {
    if (typeof item !== 'string') {
      item = item.constructor.name;
    }
    return this.itemStacks.get(item);
  }

  set(itemStack: ItemStack): Inventory {
    this.itemStacks.set(itemStack.constructor.name, itemStack);
    return this;
  }

  getByName(itemName: string): ItemStack | undefined {
    for (const itemStack of this.itemStacks.values()) {
      if (itemStack.getName() === itemName) {
        return itemStack;
      }
    }
    return undefined;
  }

  contains(item: ItemStack | string): boolean {
    if (typeof item !== 'string') {
      item = item.constructor.name;
    }
    return this.itemStacks.has(item);
  }

  add(itemStack: ItemStack): Inventory {
    const existingStack = this.get(itemStack);
    if (existingStack) {
      existingStack.setAmount( existingStack.getAmount() + itemStack.getAmount() );
      this.set(existingStack);
    } else {
      this.set(itemStack);
    }
    return this;
  }

  remove(itemStack: ItemStack): Inventory {
    const existingStack = this.get(itemStack);
    if (existingStack) {
      if (itemStack.getAmount() >= existingStack.getAmount()) {
        this.clear(itemStack);
      } else {
        existingStack.setAmount( existingStack.getAmount() - itemStack.getAmount() );
        this.set(existingStack);
      }
    }
    return this;
  }

  clear(item: ItemStack | string): Inventory {
    if (typeof item !== 'string') {
      item = item.constructor.name;
    }
    this.itemStacks.delete(item);
    return this;
  }

  serialize(): Inventory {
    this.serializable = this.getAll();
    return this;
  }

  deserialize(): Inventory {
    this.itemStacks = new Map<string, ItemStack>();
    for (let itemStack of this.serializable) {
      itemStack = Object.assign(new (<any>defaultItems)[itemStack.clazz](), itemStack);
      itemStack.init();
      this.itemStacks.set(itemStack.constructor.name, itemStack);
    }
    return this;
  }
}
