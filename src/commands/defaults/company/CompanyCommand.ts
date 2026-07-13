import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'
import type { Company } from '../../../models/Company.js'

export abstract class CompanyCommand extends Command {
  override async execute(sender: CommandSender, args: string[]): Promise<void> {
    const user = sender.user;
    const company = await user.getCompany();

    if (! company) {
      sender.reply(`您尚未拥有任何一家公司。`)
      return;
    }

    if (! await this.onExecute(sender, company, args)) {
      sender.reply(this.usage);
    }
  }

  // @ts-ignore
  abstract override onExecute(sender: CommandSender, company: Company, args: string[]): boolean | Promise<boolean>;
}
