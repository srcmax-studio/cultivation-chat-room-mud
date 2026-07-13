import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'
import Configurations from '../../../resources/Configurations.js'
import { MVPStarCard } from '../../inventory/defaults/StarCard.js'
import configurations from '../../../resources/Configurations.js'
import { RankSet } from '../../util/game/RankSet.js'

export class MatchmakeCommand extends Command {
  constructor() {
    super('排位');
  }
  override onExecute(sender: CommandSender): boolean {
     const user = sender.user;
     if (user.isCultivator) {
       sender.reply('您已经是修仙者了，请别再打游戏了。');
       return true;
     }
     if (user.rank >= RankSet.ranks.length) {
       sender.reply("您的段位已经达到最高！")
       return true;
     }
     if (user.rank < 1) {
       user.rank = 1;
     }

     if (user.energy < Configurations.MATCHMAKE_COST) {
       sender.reply("您的体力值不足，请尽快补充！")
       return true
     }

     const date = new Date();

    const remaining = Configurations.MATCHMAKE_WAIT_MINUTES - user.minutesSinceLastMatchmaked();
    if (remaining > 0) {
      sender.reply(`您还需要 ${remaining} 分钟才可以继续排位。`);
      return true;
    }

    let MVP;
    const ticket = Math.random();
    user.energy -= configurations.MATCHMAKE_COST;
    user.lastMatchmakedAt = date;


    if (ticket < 0.25 - (user.rank * 0.001)) {
      MVP = true;
      user.inventory = user.inventory.add(new MVPStarCard());
    }
    user.rank += ticket < 0.49 ? 1 : ( user.rank < 10 ? 0 : -1 );
    user.save();

    sender.reply((ticket < 0.49 ? `恭喜您排位获胜！增加1颗星。\n`
        : ( user.rank < 10 ? '排位失败，白银以下不扣星。\n' : '排位失败，扣除1颗星。\n' )) +
      (MVP ? `技术过人，额外获得了一张MVP加星卡。\n` : '') +
      `当前段位：${user.getRankText()}
       消耗了 ${Configurations.MATCHMAKE_COST} 点体力值。
       下次可排位时间：${new Date(date.getTime() + Configurations.MATCHMAKE_WAIT_MINUTES * 60000).toLocaleTimeString()}`);
    return true;
  }
}
