import type { Command } from "./Command.js";

export class CommandMap {
  private commands = new Map<string, Command>();

  get(commandName: string): Command | undefined {
    return this.commands.get(commandName);
  }

  register(command: Command) {
    this.commands.set(command.name, command);
    for (const alias of command.alias) {
      this.commands.set(alias, command);
    }
  }

  unregister(commandName: string) {
    this.commands.delete(commandName);
  }

  count() {
    return this.commands.size;
  }
}
