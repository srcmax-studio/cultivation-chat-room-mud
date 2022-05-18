import { AdminCommand } from './AdminCommand.js'
import type { CommandSender } from '../../CommandSender.js'
import { User } from '../../models/User.js'

export class BanCommand extends AdminCommand {
  constructor() {
    super('ban', [], 'Usage: @user ban [duration(minutes) = forever]');
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    if (! this.checkPerm(sender)) {
      return true;
    }

    const mentionList = await sender.message.mentionList();
    let contact = mentionList.pop();
    if (! contact) {
      return false;
    }

    const user = await User.findOne({ where: { id: contact.id } });
    if (! user) {
      sender.reply("Requested user cannot be found.");
      return true;
    }

    const time = +(args.pop() ?? 60 * 24 * 30 * 12 * 100);
    user.bannedUntil = new Date(new Date().getTime() + time * 1000 * 60);
    user.save();
    sender.reply(`Requested user has been banned until ${user.bannedUntil}`);
    return true;
  }
}
