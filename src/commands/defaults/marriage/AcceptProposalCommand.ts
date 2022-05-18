import { MentionableCommand } from '../../MentionableCommand.js'
import type { CommandSender } from '../../../CommandSender.js'
import type { ContactInterface } from 'wechaty/dist/esm/src/user-modules/contact.js'
import type { User } from '../../../models/User.js'
import { Proposal } from '../../../models/Proposal.js'

export class AcceptProposalCommand extends MentionableCommand {
  constructor() {
    super('接受求婚', [], '用法: @用户 接受求婚')
  }

  override async onExecute(sender: CommandSender, mentionedContact: ContactInterface,
                     mentionedUser: User): Promise<boolean> {

    const user = sender.user;
    const proposal = await Proposal.findOne({ where: { proposerId: mentionedContact.id, proposeeId: user.id } })

    if (! proposal) {
      sender.reply('对方并未向您求婚。');
      return true;
    }
    if (await user.getPartner()) {
      sender.reply('您已经结过婚了。');
      return true;
    }
    if (await mentionedUser.getPartner()) {
      sender.reply('对方已经结过婚了。');
      return true;
    }

    await proposal.destroy();
    await user.setPartner(mentionedUser);
    await mentionedUser.setPartner(user);
    await user.save();
    await mentionedUser.save();

    sender.reply(`您同意了 ${mentionedContact.name()} 的求婚。
    恭喜你们成为了伴侣！
    结婚时间：${new Date().toLocaleString()}`);
    sender.notify(`${sender.talker().name()} 答应了您的求婚！`, mentionedContact);
    return true;
  }
}
