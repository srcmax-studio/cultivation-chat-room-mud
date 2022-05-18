import { Consumable } from './Consumable.js'
import { Calculation } from '../util/Calculation.js'
import type { CommandSender } from '../CommandSender.js'

export abstract class Drawable extends Consumable {
  private prizes: { tickets: number, execute: (sender: CommandSender) => void }[] = [];

  addPrize(tickets: number, execute: (sender: CommandSender) => void) {
    this.prizes.push({
      tickets: tickets,
      execute: execute
    });
  }

  draw(sender: CommandSender) {
    let totalTickets = 0;
    for (const prize of this.prizes) {
      totalTickets += prize.tickets;
    }

    let number = Calculation.getRandomNumber(1, totalTickets);
    for (const prize of this.prizes) {
      number -= prize.tickets;
      if (number <= 0) {
        prize.execute(sender);
        return;
      }
    }
  }

  override onConsume(sender: CommandSender) {
    this.draw(sender);
  }

  clearPrizes() {
    this.prizes = [];
  }
}
