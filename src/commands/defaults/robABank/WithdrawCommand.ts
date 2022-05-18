import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import { LargeCalc } from '../../../util/LargeCalc.js'

export class WithdrawCommand extends Command {
  constructor() {
    super('撤离', []);
  }

  override onExecute(sender: CommandSender): boolean {
    const user = sender.user;

    if (! user.robABankStartedAt || ! user.robABankBet) {
      sender.reply("我不明白您在说什么。");
      return true;
    }

    const multiplier = ((1 + Math.round(new Date().getTime() - new Date(user.robABankStartedAt).getTime())) / 5000).toFixed(2);
    // @ts-ignore
    // const earning = multiplier * user.robABankBet;
    const earning = LargeCalc.multiply(multiplier, user.robABankBet);

    user.robABankBet = null;
    user.robABankStartedAt = null;
    user.gold += earning;
    user.save();

    sender.reply(`恭喜您抢银行成功!
    共获得于成本 ${multiplier} 倍的 ${LargeCalc.toLocalized(earning)} 枚金币。`);
    return true;
  }
}
