import type { CommandSender } from '../CommandSender.js'
import { ItemStack } from './ItemStack.js'

export abstract class Consumable extends ItemStack {
  usageVerb = '使用';

  consume(sender: CommandSender) {
    if (this.options.disableMassConsumption && this.getAmount() > 1) {
      sender.reply(`「${this.getName()}」不能被批量使用。`);
      return;
    }

    sender.user.inventory = sender.user.inventory.remove(this);
    this.onConsume(sender);
  }

  getConsumeMessage(): string {
    return `您${this.usageVerb}了 ${this.getFullText(true)}。\n`;
  }

  abstract onConsume(sender: CommandSender): void;
}
