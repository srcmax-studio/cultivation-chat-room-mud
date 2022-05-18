import { Consumable } from '../Consumable.js'
import type { CommandSender } from '../../CommandSender.js'

export abstract class DiamondCard extends Consumable {
  readonly diamondAmount: number;

  constructor(name: string, diamondAmount: number, amount = 1) {
    super(name, '张', amount);
    this.diamondAmount = diamondAmount;
  }

  onConsume(sender: CommandSender) {
    const user = sender.user;
    const amount = this.diamondAmount * this.getAmount();

    user.diamond += amount;
    user.save();
    sender.reply(this.getConsumeMessage() + `您获得了 ${ amount } 枚钻石。`);
  }
}

export class MicroDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('微型钻石卡', 10, amount);
  }
}

export class SmallDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('小型钻石卡', 20, amount);
  }
}
