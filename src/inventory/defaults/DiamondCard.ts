import { Consumable } from '../Consumable.js'
import type { CommandSender } from '../../CommandSender.js'
import { LargeCalc } from '../../util/LargeCalc.js'

export abstract class DiamondCard extends Consumable {
  readonly diamondAmount: number;

  constructor(name: string, diamondAmount: number, amount = 1) {
    super(name, '张', amount);
    this.diamondAmount = diamondAmount;
  }

  onConsume(sender: CommandSender) {
    const user = sender.user;
    const amount = this.diamondAmount * this.getAmount();

    user.diamond += BigInt(amount)
    user.save();
    sender.reply(this.getConsumeMessage() + `您获得了 ${ LargeCalc.toLocalized(BigInt(amount)) } 枚钻石。`);
  }
}

export class MicroDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('微型钻石卡', 10, amount);
  }
}

export class SmallDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('小型钻石卡', 100, amount);
  }
}

export class MediumDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('中型钻石卡', 1000, amount);
  }
}

export class LargeDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('大型钻石卡', 10000, amount);
  }
}

export class ExtraLargeDiamondCard extends DiamondCard {
  constructor(amount = 1) {
    super('超级钻石卡', 100000000, amount);
  }
}

