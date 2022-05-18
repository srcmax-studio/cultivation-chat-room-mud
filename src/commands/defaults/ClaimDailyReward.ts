import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'

export class ClaimDailyReward extends Command {
  constructor() {
    super('签到', ['每日奖励'], '用法： ');
  }

  override async onExecute(sender: CommandSender): Promise<boolean> {
    const user = sender.user;
    const date = new Date();
    if (new Date(user.dailyRewardClaimedOn).toDateString() === date.toDateString()) {
      sender.reply('您今天已经签到过了。');
      return true;
    }
    if (user.isCultivator) {
      user.crystal += 5n;
    } else {
      user.gold += 2000n;
    }
    user.dailyRewardClaimedOn = date;
    await user.save();
    await sender.reply('您的' +
      (user.isCultivator ? '仙晶' : '金币') +
      '加了 ' + (user.isCultivator ? '5' : '2000') + '。');
    return true;
  }
}
