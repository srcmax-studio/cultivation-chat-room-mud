import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import ShopItems from '../../../../resources/ShopItems.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class ShopListCommand extends Command {
  constructor() {
    super('商店', ['商店列表', '购买列表']);
  }

  override onExecute(sender: CommandSender): boolean {
    let msg = `商店中现售卖如下物品:`;

    for (const item of ShopItems) {
      const itemObj = new item.item;
      msg += `\n${itemObj.getName()}每${itemObj.unit} ${LargeCalc.toLocalized(item.price)} 枚金币。`
    }

    sender.reply(msg);
    return true;
  }
}
