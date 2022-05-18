import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'
import { MealBox } from '../../inventory/defaults/MealBox.js'

export class CanteenCommand extends Command {
  constructor() {
    super('去食堂', [
      '食堂', '餐厅', '去餐厅'
    ]);
  }

  override onExecute(sender: CommandSender): boolean {
    sender.user.inventory = sender.user.inventory.add(new MealBox());
    sender.user.save();

    sender.reply("您在食堂领取到了 1 个神秘的餐盒。");

    return true;
  }
}
