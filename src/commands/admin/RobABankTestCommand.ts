import { AdminCommand } from './AdminCommand.js'
import type { CommandSender } from '../../CommandSender.js'
import { Calculation } from '../../util/Calculation.js'

export class RobABankTestCommand extends AdminCommand {
  constructor() {
    super('RobABankTest');
  }

  override onExecute(sender: CommandSender, args: string[]): boolean {
    if (! this.checkPerm(sender)) {
      return true;
    }

    const times = +(args.shift() ?? 1);

    let highestReturn = 0;
    for (let i = 0; i < times; i ++) {
      const multiplier = Calculation.getCrashPoint();
      if (multiplier > highestReturn) {
        highestReturn = multiplier;
      }
    }

    sender.reply(`Ran getCrashPoints() for ${times} times, got ${highestReturn} as highest multiplier.`)
    return true;
  }
}
