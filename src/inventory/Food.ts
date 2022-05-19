import { Consumable } from './Consumable.js'
import type { CommandSender } from '../CommandSender.js'

export class Food extends Consumable {
  override readonly usageVerb = '吃';

  readonly potency: number;

  constructor(name: string, unit: string, potency: number, amount = 1) {
    super(name, unit, amount);
    this.potency = potency;
  }

  override onConsume(sender: CommandSender) {
    const user = sender.user;
    const amount = this.potency * this.getAmount();

    user.energy += amount;
    user.save();
    sender.reply(this.getConsumeMessage() + `您的体力值增加了 ${ amount } 点。`);
  }
}
