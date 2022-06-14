import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import { Calculation } from '../../../util/Calculation.js'
import Configurations from '../../../../resources/Configurations.js'
import { User } from '../../../models/User.js'
import { LargeCalc } from '../../../util/LargeCalc.js'
import { Logger } from '../../../util/Logger.js'

export class RobABankCommand extends Command {
  constructor() {
    super('抢银行', [], "抢银行能给您带来无数枚金币的收入。\n" +
      "收益倍率不设上限。" +
      "发送「抢银行 <投入金额>」来开始一次抢银行活动。\n" +
      "为抢银行而投入的准备金额越高，可能的收入就越多。\n" +
      `然而，警察随时可能到来。若您未能在警察到来前撤离，将失去所得收入并面临监禁惩罚。`);
  }

  override onExecute(sender: CommandSender, args: string[]): boolean | Promise<boolean> {
    const betString = args.shift();
    if (! betString) {
      return false;
    }

    let bet = LargeCalc.fromString(betString);
    if (bet === -1n) {
      if (! Calculation.isNumeric(betString)) {
        sender.reply("数值不合法。");
        return true;
      }

      bet = BigInt(betString);
    }

    if (bet > Configurations.ROBABANK_BET_MAXIMUM || bet < Configurations.ROBABANK_BET_MINIMUM) {
      sender.reply(`投入金额需要在 ${Configurations.ROBABANK_BET_MINIMUM} 及 ${LargeCalc.toLocalized(Configurations.ROBABANK_BET_MAXIMUM)} 之间。`);
      return true;
    }

    const user = sender.user;

    if (user.gold < bet) {
      sender.reply(`您的金币不足 ${bet} 枚。`);
      return true;
    }

    const date = new Date();
    const multiplier = Calculation.getCrashPoint();
    user.robABankStartedAt = date;
    user.robABankBet = bet;
    user.gold -= bet;

    Logger.info(`${sender.data.msg.author.username} 开始抢银行，倍率：${multiplier}`);

    async function callback(sender: CommandSender) {
      const user = await User.findOne({ where: { id: sender.data.msg.author.id } });
      if (! user || ! user.robABankStartedAt || ! user.robABankBet) {
        return;
      }

      const multiplier = ((1 + Math.round(new Date().getTime() - new Date(user.robABankStartedAt).getTime())) / 5000).toFixed(2);
      // @ts-ignore
      // const earning = multiplier * user.robABankBet;
      const earning = LargeCalc.multiply(multiplier, user.robABankBet);
      user.robABankBet = null;
      user.robABankStartedAt = null;
      user.bannedUntil = new Date(new Date().getTime() + 1000 * 60 * 30);
      user.save();
      sender.reply(`您此刻已从银行获取了 ${LargeCalc.toLocalized(earning)} 枚金币。
      倍率：${multiplier} 倍
      然而，您并没有及时撤离，被赶来的警察当场抓获。
      您损失了所有所得金币，并被处以 30 分钟监禁。
      监禁期内，机器人不会理会您的消息。`);
    }

    setTimeout(() => {
      callback(sender);
    }, multiplier * 5000);

    user.save();

    sender.reply(`您已开始抢银行，投入了 ${LargeCalc.toLocalized(bet)} 枚金币。
    随着时间累计，您会抢到更多金币。
    然而，警察随时可能到来。
    发送「撤离」来带着抢到的金币撤离现场。`);
    return true;
  }
}
