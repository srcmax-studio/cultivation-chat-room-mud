import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import Configurations from '../../../../resources/Configurations.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import { Calculation } from '../../../util/Calculation.js'

export class TutorCommand extends Command {
  constructor() {
    super('补习',[],'补习 <补习金额>')
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    const user = sender.user
    if (user.isCultivator) {
      sender.reply('您已经是修仙者了，请不要再学习了。');
      return true;
    }

    const amountString = args.shift();
    if (! amountString) {
      return false;
    }

    let amount = LargeCalc.fromString(amountString);
    if (amount === -1n) {
      if (! Calculation.isNumeric(amountString)) {
        sender.reply("数值不合法。");
        return true;
      }
      amount = BigInt(amountString);
    }

    if (user.energy < Configurations.TUTOR_ENERGY_COST){
      sender.reply('您的体力值不足。');
      return true;
    }

    if (user.gold < amount){
      sender.reply('您的金币不足以支撑您上补习班。');
      return true;
    }

    const increment = LargeCalc.multiply(amount, Math.random());
    user.gold -= amount;
    user.knowledge += increment;
    user.energy -= Configurations.TUTOR_ENERGY_COST;
    await user.save()

    sender.reply(`补习成功! 得到了 ${LargeCalc.toLocalized(increment)} 点学识。
    总学识 ${LargeCalc.toLocalized(user.knowledge)} 点。`)
    return true;
  }
}
