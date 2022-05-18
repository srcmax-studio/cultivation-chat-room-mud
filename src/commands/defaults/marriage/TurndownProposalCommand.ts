import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import { Proposal } from '../../../models/Proposal.js'

export class TurndownProposalCommand extends Command {
  constructor() {
    super('拒绝求婚', [], '用法: @用户 拒绝求婚');
  }

  override async onExecute(sender: CommandSender): Promise<boolean> {
    const mentionList = await sender.message.mentionList();
    if (mentionList.length < 1) {
      return false;
    }
    if (mentionList.length > 1) {
      sender.reply('您同时只能拒绝一人的求婚！');
      return true;
    }

    const proposeeContact = mentionList.pop();
    if (! proposeeContact) {
      return false;
    }

    const user = sender.user;
    const proposal = await Proposal.findOne({ where: { proposerId: proposeeContact.id, proposeeId: user.id } })

    if (! proposal) {
      sender.reply('对方并未向您求婚。');
      return true;
    }

    await proposal.destroy();
    sender.reply(`已拒绝 ${proposeeContact.name()} 的求婚。`);
    sender.notify(`${sender.message.talker().name()} 已拒绝您的求婚。`, proposeeContact);
    return true;
  }
}
