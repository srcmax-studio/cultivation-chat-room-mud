import { Command } from '../../Command.js'
import type { CommandSender } from '../../../CommandSender.js'

export class EnrollCommand extends Command {
  constructor() {
    super('入学', ['上学']);
  }

  override async onExecute(sender: CommandSender): Promise<boolean> {

    return true;
  }
}
