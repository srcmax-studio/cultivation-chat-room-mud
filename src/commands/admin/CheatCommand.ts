import { AdminCommand } from './AdminCommand.js'
import type { CommandSender } from '../../CommandSender.js'
import { User } from '../../models/User.js'

export class CheatCommand extends AdminCommand {
  constructor() {
    super('cheat', [], 'No action specified.');
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    if (! args.length) {
      return false;
    }

    const action = args.shift();
    const mentionList = sender.mentions;
    let contact = mentionList.pop();
    let userId;
    if (! contact) {
      userId = sender.data.msg.author.id;
    } else {
      userId = contact.id;
    }

    const user = await User.findOne({ where: { id: userId } });
    if (! user) {
      sender.reply("Requested user cannot be found.");
      return true;
    }

   switch (action) {
     case 'addgold':
       const amount = BigInt(args.shift() ?? 0);

       user.gold += amount;
       await user.save();
       break;
     default:
       sender.reply('Action does not exist;');
       return true;
   }

    sender.reply('Action done.');
    return true;
  }
}
