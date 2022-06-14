import { Book } from '../Book.js'

export class GeneralBook extends Book {
  constructor(name: string, value: number, amount = 1) {
    super(name, value, amount);
  }
}

export class Confucius extends Book {
  constructor(amount = 1) {
    super('孔子', 100, amount)
  }
}

export class ESChinese extends Book {
  constructor(amount = 1) {
    super('小学语文', 100, amount)
  }
}

