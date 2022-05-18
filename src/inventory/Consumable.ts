import type { CommandSender } from '../CommandSender.js'
import { ItemStack } from './ItemStack.js'
import Util from '../util/Util.js'

export abstract class Consumable extends ItemStack {
  consume(sender: CommandSender) {
    if (this.options.disableMassConsumption && this.getAmount() > 1) {
      sender.reply(`「${this.getName()}」不能被批量使用。`);
      return;
    }

    sender.user.inventory = sender.user.inventory.remove(this);
    this.onConsume(sender);
  }

  getConsumeMessage(): string {
    return `您${Util.isConsumableFood(this) ? '吃' : '使用'}了 ${this.getFullText(true)}。\n`;
  }

  abstract onConsume(sender: CommandSender): void;
}
