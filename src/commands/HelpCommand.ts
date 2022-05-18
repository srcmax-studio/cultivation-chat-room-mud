import { Command } from './Command.js'
import type { CommandSender } from '../CommandSender.js'

export abstract class HelpCommand extends Command {
  abstract readonly message: string;

  override onExecute(sender: CommandSender): boolean {
    sender.reply(this.message);
    return true;
  }
}
