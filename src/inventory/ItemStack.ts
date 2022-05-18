export abstract class ItemStack {
  private name: string;
  private amount: number;
  readonly unit: string;
  readonly clazz: string = this.constructor.name;

  readonly options: any = {};

  constructor(name: string, unit = '', amount = 1) {
    this.name = name;
    this.unit = unit;
    this.amount = amount;
  }

  /**
   * 从数据库读入序列化数据时，所需要执行的用于初始化物品数据的代码。
   */
  init() {}

  getName(): string {
    return this.name;
  }

  getAmount(): number {
    return this.amount;
  }

  setAmount(amount: number) {
    this.amount = amount;
  }

  getFullText(withQoutes = false) {
    return `${this.amount} ${this.unit}${withQoutes ? '「' : ''}${this.name}${withQoutes ? '」' : ''}`
  }
}
