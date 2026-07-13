import type { CommandSender } from '../../../CommandSender.js'
import { Proposal } from '../../../models/Proposal.js'
import type { User } from '../../../models/User.js'
import { MentionableCommand } from '../../MentionableCommand.js'

export class TurndownProposalCommand extends MentionableCommand {
  constructor() {
    super('拒绝求婚', [], '用法: @用户 拒绝求婚');
  }

  override async onExecute(
    sender: CommandSender,
    mentionedContact: { id: string; username: string },
    _mentionedUser: User,
  ): Promise<boolean> {
    const proposal = await Proposal.findOne({
      where: {
        proposerId: mentionedContact.id,
        proposeeId: sender.user.id,
      },
    })

    if (! proposal) {
      sender.reply('对方并未向您求婚。');
      return true;
    }

    await proposal.destroy();
    sender.reply(`已拒绝 ${mentionedContact.username} 的求婚。`);
    return true;
  }
}
