import type { CommandSender } from '../../CommandSender.js';
import { Consumable } from '../Consumable.js';
import { RankSet } from '../../util/game/RankSet.js'

export abstract class StarCard extends Consumable {
  readonly stars: number;

  constructor(name:string, stars: number, amount = 1) {
    super(name,"张", amount);
    this.stars = stars;
  }

  override onConsume(sender: CommandSender) {
    const user = sender.user;
    if (user.rank >= RankSet.ranks.length) {
      sender.reply(this.getConsumeMessage() + `由于您已经到达最高段位，段位无法再提升。`);
      return;
    }
    const amount = this.stars * this.getAmount();

    user.rank += ( user.rank + amount > 200 ) ? 200 : amount;
    user.save();
    sender.reply(this.getConsumeMessage() + `您的段位已提高 ${amount}星，目前段位是： ${user.getRankText()}。`);
  }
}

export class MVPStarCard extends StarCard {
  constructor(amount = 1) {
    super("MVP加星卡", 1, amount);
  }
}

export class ShopStarCard extends StarCard {
  constructor(amount = 1) {
    super("加星卡", 1, amount);
  }
}
