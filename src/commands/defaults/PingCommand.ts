import type {CommandSender} from "../../CommandSender.js";
import {Command} from "../Command.js";

export class PingCommand extends Command {
  constructor() {
    super('乒');
  }

  override onExecute(sender: CommandSender): boolean {
    sender.reply('乓');
    return true;
  }
}
