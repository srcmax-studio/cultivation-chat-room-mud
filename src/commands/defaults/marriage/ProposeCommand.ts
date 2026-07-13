import type { CommandSender } from '../../../CommandSender.js'
import { Proposal } from '../../../models/Proposal.js'
import type { User } from '../../../models/User.js'
import { MentionableCommand } from '../../MentionableCommand.js'

export class ProposeCommand extends MentionableCommand {
  constructor() {
    super('求婚', [], '用法: @求婚对象 求婚>')
  }

  override async onExecute(sender: CommandSender, mentionedContact: any,
                           mentionedUser: User): Promise<boolean> {
    const user = sender.user;
    if (await user.getPartner()) {
      sender.reply('您已经结过婚了！');
      return true;
    }

    const proposal = await Proposal.findOne({ where: { proposerId: user.id } })

    if (proposal) {
      if ((await proposal.getProposee()).id === mentionedUser.id) {
        sender.reply('您已向对方求婚，请耐心等待答复。');
        return true;
      }
      sender.reply('您已向其他人求婚。若要重新求婚，请先发送「取消求婚」。');
      return true;
    }

    await Proposal.build({
      proposerId: user.id,
      proposeeId: mentionedUser.id
    }).save();

    await sender.reply(`您已向 ${mentionedContact.username} 发起求婚！
      请耐心等待。若对方接受您的求婚，将立即缔结婚姻关系。`);

    await sender.sendToChannel(
      sender.messageBuilder()
        .mention(mentionedContact.id)
        .break()
        .text( `${sender.author.username} 已向您发起求婚！
      您可以选择 @对方 并发送「接受求婚」或「拒绝求婚」。`)
        .toString()
    )
    return true;
  }
}
