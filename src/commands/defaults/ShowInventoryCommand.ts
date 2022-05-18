import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'

export class ShowInventoryCommand extends Command {
  constructor() {
    super('背包', ['物品栏', '包裹']);
  }

  override onExecute(sender: CommandSender): boolean {
    const itemStacks = sender.user.inventory.getAll();
    if (! itemStacks.length) {
      sender.reply('您的背包是空的。');
      return true;
    }

    let itemOutput = '';
    for (const itemStack of itemStacks) {
      itemOutput += itemStack.getFullText() + "\n";
    }

    sender.reply(`您的背包中有如下物品:\n` + itemOutput);
    return true;
  }
}
