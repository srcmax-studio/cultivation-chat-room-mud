import type { CommandSender } from '../../CommandSender.js'
import { MentionableCommand } from '../MentionableCommand.js'
import type { User } from '../../models/User.js'
import type { ContactInterface } from 'wechaty/dist/esm/src/user-modules/contact.js'
import { Calculation } from '../../util/Calculation.js'
import { GoldTransaction } from '../../models/GoldTransaction.js'
import Configurations from '../../../resources/Configurations.js'

export class TransferCommand extends MentionableCommand {
  constructor() {
    super('转账',[], '@转账对象 转账 <金额>')
  }

  override async onExecute(sender: CommandSender, mentionedContact: ContactInterface,
                                    mentionedUser: User, args: string[]): Promise<boolean> {
    const amount = args.shift();
    if (! amount) {
      return false;
    }

    if (! Calculation.isNumeric(amount)) {
      sender.reply("数值不合法。");
      return true;
    }

    const user = sender.user;
    if (user.gold < +amount) {
      sender.reply(`您的金币数量不足 ${amount} 枚。`);
      return true;
    }

    const sumSent = await GoldTransaction.sumSentToday(user);
    if (sumSent + +amount > Configurations.GOLD_TRANSFER_DAILY_SENDING_LIMIT) {
      sender.reply(`已超出发送限额，转账失败。
      当前每日金币发送限额为 ${Configurations.GOLD_TRANSFER_DAILY_SENDING_LIMIT}。
      您本日已使用 ${sumSent ?? 0}。`)
      return true;
    }

    const sumReceived = await GoldTransaction.sumReceivedToday(mentionedUser);
    if (sumReceived + +amount > Configurations.GOLD_TRANSFER_DAILY_RECEIVING_LIMIT) {
      sender.reply(`已超出对方接收限额，转账失败。
      当前每日金币接收限额为 ${Configurations.GOLD_TRANSFER_DAILY_RECEIVING_LIMIT}。
      对方本日已使用 ${sumReceived ?? 0}。`)
      return true;
    }

    user.gold -= +amount;
    mentionedUser.gold += +amount;

    await user.save();
    await mentionedUser.save();

    await GoldTransaction.build({
      senderId: user.id,
      receiverId: mentionedUser.id,
      amount: amount
    }).save();

    sender.reply(`您成功向 ${mentionedContact.name()} 转账了 ${amount} 枚金币。`);
    sender.message.room()?.say(`\n${sender.message.talker().name()} 已向您转账了 ${amount} 枚金币。`, mentionedContact);
    return true;
  }
}
