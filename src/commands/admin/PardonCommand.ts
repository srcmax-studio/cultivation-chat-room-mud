import { AdminCommand } from './AdminCommand.js'
import type { CommandSender } from '../../CommandSender.js'
import { User } from '../../models/User.js'

export class PardonCommand extends AdminCommand {
  constructor() {
    super('pardon', ['unban']);
  }

  override async onExecute(sender: CommandSender): Promise<boolean> {
    if (! this.checkPerm(sender)) {
      return true;
    }

    const mentionList = await sender.message.mentionList();
    let contact = mentionList.pop();
    let userId;
    if (! contact) {
      userId = sender.message.talker().id;
    } else {
      userId = contact.id;
    }

    const user = await User.findOne({ where: { id: userId } });
    if (! user) {
      sender.reply("Requested user cannot be found.");
      return true;
    }

    user.bannedUntil = null;
    await user.save();
    sender.reply("Pardon complete.");
    return true;
  }
}
