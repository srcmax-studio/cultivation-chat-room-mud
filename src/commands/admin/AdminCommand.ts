import { Command } from "../Command.js";
import type { CommandSender } from "../../CommandSender.js";

export abstract class AdminCommand extends Command {
  override async execute(sender: CommandSender, args: string[]): Promise<void> {
    if (! this.checkPerm(sender)) {
      return;
    }
    await super.execute(sender, args);
  }

  checkPerm(sender: CommandSender): boolean {
    if (sender.user.isAdmin) {
      return true;
    }
    sender.reply("Permission denied.");
    return false;
  }
}
