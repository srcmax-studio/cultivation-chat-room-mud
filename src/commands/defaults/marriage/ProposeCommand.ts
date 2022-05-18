import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import { Proposal } from '../../../models/Proposal.js'
import { User } from '../../../models/User.js'

export class ProposeCommand extends Command {
  constructor() {
    super('求婚', [], '用法: @求婚对象 求婚>')
  }

  override async onExecute(sender: CommandSender): Promise<boolean> {
    const user = sender.user;
    if (await user.getPartner()) {
      sender.reply('您已经结过婚了！');
      return true;
    }

    const mentionList = await sender.message.mentionList();
    if (mentionList.length < 1) {
      return false;
    }
    if (mentionList.length > 1) {
      sender.reply('您同时只能向一人求婚！');
      return true;
    }

    const proposeeContact = mentionList.pop();
    if (! proposeeContact) {
      return false;
    }
    const proposee = await User.findOne({ where: { id: proposeeContact.id } });
    if (! proposee) {
      sender.reply('对方未参与过游戏，无法向其求婚。');
      return true;
    }

    const proposal = await Proposal.findOne({ where: { proposerId: user.id } })

    if (proposal) {
      if ((await proposal.getProposee()).id === proposee.id) {
        sender.reply('您已向对方求婚，请耐心等待答复。');
        return true;
      }
      sender.reply('您已向其他人求婚。若要重新求婚，请先发送「取消求婚」。');
      return true;
    }

    await Proposal.build({
      proposerId: user.id,
      proposeeId: proposee.id
    }).save();

    await sender.message.room()?.say(
      `\n您已向 ${proposeeContact.name()} 发起求婚！
      请耐心等待。若对方接受您的求婚，将立即缔结婚姻关系。`, sender.message.talker()
    );
    await sender.message.room()?.say(
      `\n${sender.message.talker().name()} 已向您发起求婚！
      您可以选择 @对方 并发送「接受求婚」或「拒绝求婚」。`, proposeeContact
    );
    return true;
  }
}
