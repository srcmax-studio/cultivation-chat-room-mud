import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'
import { Consumable } from '../../inventory/Consumable.js'
import { Calculation } from '../../util/Calculation.js'

export class ConsumeCommand extends Command {
  constructor() {
    super('使用', ['吃'], '用法: 使用 <物品> [数量 = 1]')
  }

  override onExecute(sender: CommandSender, args: string[]): boolean {
    const itemName = args.shift();
    if (! itemName) {
      return false;
    }
    const amount = +(args.shift() ?? 1);
    if (! Calculation.testNumber(amount)) {
      return false;
    }

    const user = sender.user;
    const inventory = user.inventory;

    const itemStack = inventory.getByName(itemName);
    if (! itemStack) {
      sender.reply(`您的背包中没有「${itemName}」。`);
      return true;
    }
    if (itemStack.getAmount() < amount) {
      sender.reply(`您背包中「${itemName}」的数量不足 ${amount} ${itemStack.unit}。`);
      return true;
    }

    if (! (itemStack instanceof Consumable)) {
      sender.reply('该物品不可以被使用。');
      return true;
    }
    itemStack.setAmount(+amount);
    itemStack.consume(sender);

    return true;
  }
}
