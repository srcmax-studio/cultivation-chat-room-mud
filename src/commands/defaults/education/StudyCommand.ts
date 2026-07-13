import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import Configurations from '../../../../resources/Configurations.js'
import { Confucius } from '../../../inventory/defaults/Books.js'
import { Calculation } from '../../../util/Calculation.js'
import Util from '../../../util/Util.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class StudyCommand extends Command {
  constructor() {
    super('学习',['读书']);
  }
  override async onExecute(sender: CommandSender): Promise<boolean> {
    const user = sender.user
    if (user.isCultivator) {
      sender.reply('您已经是修仙者了，请不要再学习了。');
      return true;
    }

    if (user.energy <  Configurations.STUDY_ENERGY_COST) {
      sender.reply("您的体力值不足。");
      return true;
    }

    const remaining = Configurations.STUDY_WAIT_MINUTES - user.minutesSinceLastStudied();
    if (remaining > 0) {
      sender.reply(`您还需要 ${remaining} 分钟才可以学习。`);
      return true;
    }

    let getBook;
    if (Math.random() < 0.1){
      getBook = true;
      user.inventory = user.inventory.add(new Confucius());
    }

    const date = new Date();
    // TODO: 应根据当前学历调整。
    const number = BigInt(Calculation.getRandomNumber(Configurations.STUDY_MINIMUM, Configurations.STUDY_MAXIMUM));
    user.knowledge += number;
    user.lastStudiedAt = date;
    user.energy -= Configurations.STUDY_ENERGY_COST;
    await user.save();

    sender.reply(`${Util.selectFromArray(Configurations.STUDY_DESCRIPTIONS)}。\n` +
      (getBook ? `学习刻苦，得到奖励的一本孔子。\n` : '') +
      `得到了 ${number} 点学识。
    总学识 ${LargeCalc.toLocalized(user.knowledge)} 点。
    消耗了 ${Configurations.STUDY_ENERGY_COST} 点体力值。
    下次可学习时间：${new Date(date.getTime() + Configurations.STUDY_WAIT_MINUTES * 60000).toLocaleTimeString()}`);


    return true;
  }
}
