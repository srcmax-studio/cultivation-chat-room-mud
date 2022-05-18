import { Drawable } from './Drawable.js'
import type { ItemStack } from './ItemStack.js'

export abstract class ItemDrawable extends Drawable {
  addItem(tickets: number, itemStack: ItemStack, prizeDescription?: string) {
    this.addPrize(tickets, sender => {
      const user = sender.user;
      user.inventory = user.inventory.add(itemStack);
      user.save();

      sender.reply(this.getConsumeMessage() +
        `您抽取到了 ${itemStack.getFullText(true)}。` +
        (prizeDescription ? `\n${prizeDescription}` : ''));
    });
  }
}
