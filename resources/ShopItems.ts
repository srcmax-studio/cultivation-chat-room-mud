import { Bread, Chicken, Steak } from '../src/inventory/defaults/Foods.js'
/*import {
  BigDiamondCard,
  MiddleDiamondCard,
  SmallDiamondCard,
} from '../src/inventory/defaults/DiamondCard.js'*/
import { ShopStarCard } from '../src/inventory/defaults/StarCard.js'
import { ESChinese } from '../src/inventory/defaults/Books.js'

export default [
  {
    item: Bread,
    price: 1000n
  },
  {
    item: Steak,
    price: 3000n
  },
  {
    item: Chicken,
    price: 6000n,
  },
/*  {
    item: SmallDiamondCard,
    price: 1000000n,
  },
  {
    item: MiddleDiamondCard,
    price: 10000000n,
  },
  {
    item: BigDiamondCard,
    price: 100000000n,
  },*/
  {
    item: ShopStarCard,
    price: 100000n
  },
  {
    item: ESChinese,
    price: 1000n
  }
]
