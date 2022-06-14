import { Food } from '../Food.js'

export class GeneralFood extends Food {
  constructor(name: string, potency: number, amount = 1, unit = '个') {
    super(name, unit, potency, amount);
  }
}

export class Bread extends Food {
  constructor(amount = 1) {
    super('面包', '个', 10, amount);
  }
}

export class Steak extends Food {
  constructor(amount = 1) {
    super('牛排', '个', 30, amount);
  }
}

export class Chicken extends Food {
  constructor(amount = 1) {
    super('炒鸡', '盘', 60, amount);
  }
}

export class FastingPill extends Food {
  constructor(amount = 1) {
    super('辟谷丹', '粒', 99999, amount);
  }
}

export class KFCBucketMeal extends Food {
  constructor(amount = 1) {
    super('KFC全家桶', '桶', 200, amount);
  }
}

export class QiaotouRibs extends Food {
  constructor(amount = 1) {
    super('桥头排骨', '盒', 100, amount);
  }
}

export class WallaceFriedChicken extends Food {
  constructor(amount = 1) {
    super('华莱士炸鸡', '块', 50, amount);
  }
}

export class LargeBing extends Food {
  constructor(amount = 1) {
    super('大饼', '张', 20, amount);
  }
}

export class RoastDuck extends Food {
  constructor(amount = 1) {
    super('北京烤鸭', '只', 300, amount);
  }
}

export class Dapanji extends Food {
  constructor(amount = 1) {
    super('新疆大盘鸡', '只', 500, amount);
  }
}

export class PotBase extends Food {
  constructor(amount = 1) {
    super('火锅底料', '包', 1, amount);
  }
}
