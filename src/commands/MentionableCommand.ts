import { Command } from './Command.js'
import type { CommandSender } from '../CommandSender.js'
import { User } from '../models/User.js'

/**
 * 需要传入一人提及的指令
 */
export abstract class MentionableCommand extends Command {
  override async execute(sender: CommandSender, args: string[]): Promise<void> {
    const mentionList = sender.mentions;
    if (mentionList.length !== 1) {
      sender.reply(this.usage);
      return;
    }

    const contact = mentionList.pop();
    if (! contact) {
      sender.reply(this.usage);
      return;
    }

    const user = await User.findOne({ where: { id: contact.id } });
    if (! user) {
      sender.reply('对方未参与过游戏。');
      return;
    }

    if (! await this.onExecute(sender, contact, user, args)) {
      sender.reply(this.usage);
    }
  }

  // @ts-ignore
  abstract override onExecute(sender: CommandSender, mentionedContact: any, mentionedUser: User, args: string[])
    : boolean | Promise<boolean>;
}
