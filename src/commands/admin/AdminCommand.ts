import { Command } from "../Command.js";
import type { CommandSender } from "../../CommandSender.js";

export abstract class AdminCommand extends Command {
  checkPerm(sender: CommandSender): boolean {
    if (sender.user.isAdmin) {
      return true;
    }
    sender.reply("Permission denied.");
    return false;
  }
}
