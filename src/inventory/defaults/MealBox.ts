import { ItemDrawable } from '../ItemDrawable.js'
import {
  Dapanji,
  FastingPill,
  KFCBucketMeal,
  LargeBing,
  PotBase,
  QiaotouRibs,
  RoastDuck,
  WallaceFriedChicken
} from './Foods.js'

export class MealBox extends ItemDrawable {
  override readonly options = {
    disableMassConsumption: true
  };

  constructor(amount = 1) {
    super('神秘的餐盒', '个', amount);
    this.addItems();
  }

  override init() {
    this.clearPrizes();
    this.addItems();
  }

  addItems() {
    this.addItem(1, new FastingPill(), '一颗隐隐发光的小球体，似乎从未有人见过。');
    this.addItem(1000, new KFCBucketMeal(), '全家桶不够全家吃，大妈起诉KFC索赔1.4亿。');
    this.addItem(2000, new QiaotouRibs(), '秦皇岛经代代相传经久不衰的地方名吃。');
    this.addItem(3000, new WallaceFriedChicken(), '小心喷射。');
    this.addItem(2000, new LargeBing(), '一张真的很大的大饼。');
    this.addItem(1000, new RoastDuck(), '相传是明太祖朱元璋所研究的食品。');
    this.addItem(500, new Dapanji(), '要不要下烩面？');
    this.addItem(500, new PotBase(), '老子吃火锅，你吃火锅底料。');
  }
}
