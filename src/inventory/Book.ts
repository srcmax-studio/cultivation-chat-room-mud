import { Consumable } from './Consumable.js'
import type { CommandSender } from '../CommandSender.js'
import { LargeCalc } from '../util/LargeCalc.js'

export abstract class Book extends Consumable {
  override readonly usageVerb = '阅读';

  readonly value: number;

  constructor(name: string, value: number, amount = 1) {
    super(name, '本', amount);
    this.value = value;
  }

  override async onConsume(sender: CommandSender) {
    const user = sender.user;
    const amount = this.value * this.getAmount();

    user.knowledge += BigInt(amount);
    await user.save();
    sender.reply(this.getConsumeMessage() + `您获得了 ${ LargeCalc.toLocalized(BigInt(amount)) } 点学识。`)
  }

}
