import { Command } from '../Command.js'
import type { CommandSender } from '../../CommandSender.js'
import { LargeCalc } from '../../util/LargeCalc.js'

export class LookUpCommand extends Command {
  constructor() {
    super('查询');
  }

  override onExecute(sender: CommandSender, args: string[]): boolean {
    const fullValue = args.pop() === '完整';

    const user = sender.user;
    sender.reply(`您的个人属性:
    总金币: ${fullValue ? user.gold : LargeCalc.toLocalized(user.gold)}
    总学识: ${fullValue ? user.knowledge : LargeCalc.toLocalized(user.knowledge)}
    总钻石: ${fullValue ? user.diamond :LargeCalc.toLocalized(user.diamond)}
    总仙晶: ${fullValue ? user.crystal :LargeCalc.toLocalized(user.crystal)}
    体力值: ${user.energy}

    学习进度: ${user.getEducationPhaseName() + user.getEducationLevelText()}
    您的段位: ${user.getRankText()}

    您是${user.premiumRank === 2 ? '高级 VIP 会员' : (user.premiumRank === 1 ? 'VIP 会员' : '普通用户')}。
    您赞助了修真聊天群 ￥${user.donated} 元。`);

    return true;
  }
}
