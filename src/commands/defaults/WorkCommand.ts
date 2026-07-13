import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'
import { Calculation } from '../../util/Calculation.js'
import Util from '../../util/Util.js'
import { MicroDiamondCard } from '../../inventory/defaults/DiamondCard.js'
import Configurations from '../../../resources/Configurations.js'
import { LargeCalc } from '../../util/LargeCalc.js'

export class WorkCommand extends Command {
  constructor() {
    super('打工', ['工作']);
  }
  override onExecute(sender: CommandSender): boolean {
    const user = sender.user;
    if (user.isCultivator) {
      sender.reply('您已经是修仙者了，请别再打工了。');
      return true;
    }

    const date = new Date();
    if (user.energy <  Configurations.WORK_COST) {
      sender.reply("您的体力值不足。");
      return true;
    }

    const remaining = Configurations.WORK_WAIT_MINUTES - user.minutesSinceLastWorked();
    if (remaining > 0) {
      sender.reply(`您还需要 ${remaining} 分钟才可以打工。`);
      return true;
    }

    let getDiamond;
    if (Math.random() < 0.03) {
      getDiamond = true;
      user.inventory = user.inventory.add(new MicroDiamondCard())
    }

    const number = BigInt(Calculation.getRandomNumber(Configurations.WORK_MINIMUM, Configurations.WORK_MAXIMUM));
    user.gold += number;
    user.lastWorkedAt = date;
    user.energy -= Configurations.WORK_COST
    user.save();

    sender.reply(`${Util.selectFromArray(Configurations.WORK_DESCRIPTIONS)}。\n` +
      (getDiamond ? `运气爆棚，额外获得了一张微型钻石卡。\n` : '') +
    `获得了 ${number} 枚金币。
    总金币 ${LargeCalc.toLocalized(user.gold)} 枚。
    消耗了 ${Configurations.WORK_COST} 点体力值。
    下次可打工时间：${new Date(date.getTime() + Configurations.WORK_WAIT_MINUTES * 60000).toLocaleTimeString()}`);
    return true;
  }
}

