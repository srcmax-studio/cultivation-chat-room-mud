import { AdminCommand } from './AdminCommand.js'
import type { CommandSender } from '../../CommandSender.js'
import { User } from '../../models/User.js'

export class CheatCommand extends AdminCommand {
  constructor() {
    super('cheat', [], 'Action failed due to not being specified or invalid input.');
  }

  override async onExecute(sender: CommandSender, args: string[]): Promise<boolean> {
    if (! args.length) {
      return false;
    }

    const action = args.shift();
    const mentionList = sender.mentions;
    const contact = mentionList.pop();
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

    const amount = BigInt(args.shift() ?? 0);
    switch (action) {
      case 'addgold':
        user.gold += amount;
        break;
      case 'adddiamond':
        user.diamond += amount;
        break;
      case 'addcompanydiamond': {
        const company = await user.getCompany();
        if (! company) {
          return false;
        }
        company.balance += amount;
        await company.save();
        break;
      }
      case 'factoryreset':
        await user.destroy();
        break;
      default:
        return false;
    }
    await user.save();

    sender.reply('Action done.');
    return true;
  }
}
