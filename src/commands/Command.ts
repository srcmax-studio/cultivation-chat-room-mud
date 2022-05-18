import type { CommandSender } from "../CommandSender.js";

export abstract class Command {
  name: string;
  alias: string[];
  usage: string;

  constructor(name: string, alias: string[] = [], usage = '') {
    this.name = name;
    this.alias = alias;
    this.usage = usage;
  }

  async execute(sender: CommandSender, args: string[]) {
    if (! await this.onExecute(sender, args)) {
      sender.reply(this.usage);
    }
  }

  abstract onExecute(sender: CommandSender, args: string[]): boolean | Promise<boolean>;
}
