import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import ShopItems from '../../../../resources/ShopItems.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import { Calculation } from '../../../util/Calculation.js'

export class ShopPurchaseCommand extends Command {
  constructor() {
    super('购买', ['商店购买', '买'], '用法: 购买 <商品> [数量 = 1]')
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    const itemName = args.shift();
    if (! itemName) {
      return false;
    }
    const amount = +(args.shift() ?? 1);
    if (! Calculation.testNumber(amount)) {
      return false;
    }

    let itemStack;
    let price;
    for (const item of ShopItems) {
      const obj = new item.item;
      if (obj.getName() === itemName) {
        itemStack = obj;
        price = LargeCalc.multiply(item.price, amount);
        break;
      }
    }

    if (! itemStack || ! price) {
      sender.reply(`商店中并未售卖您所要的「${itemName}」。`);
      return true;
    }

    const user = sender.user;
    if (user.gold < price) {
      sender.reply(`您的金币不足所需的 ${LargeCalc.toLocalized(price)}枚。`);
      return true;
    }

    user.gold -= price;
    itemStack.setAmount(amount);
    user.inventory = user.inventory.add(itemStack);
    await user.save();

    sender.reply(`感谢惠顾。
    您已从商店购买了 ${itemStack.getFullText(true)}，共消费 ${LargeCalc.toLocalized(price)}枚金币。`);
    return true;
  }
}
