// TypeScript 不支持批量导入
// 因此，需要再次引入并重新导出(Re-Exporting)
// 以此支持动态读取序列化物品
// 若未在此到处，则动态创建该物品将报错：TypeError: defaultItems[itemStack.clazz] is not a constructor


export { MicroDiamondCard, SmallDiamondCard } from './defaults/DiamondCard.js';
export * from './defaults/Foods.js';
export { MVPStarCard } from './defaults/StarCard.js';
export { MealBox } from './defaults/MealBox.js';
