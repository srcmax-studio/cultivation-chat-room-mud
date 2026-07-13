export type ItemEffect =
  | { type: 'ENERGY'; amount: number }
  | { type: 'KNOWLEDGE'; amount: bigint }
  | { type: 'RANK'; amount: number }

export interface ItemDefinition {
  id: string
  name: string
  unit: string
  price: bigint
  description: string
  effect: ItemEffect
}

export const ITEM_DEFINITIONS: readonly ItemDefinition[] = [
  {
    id: 'bread',
    name: '面包',
    unit: '个',
    price: 1000n,
    description: '普通面包，食用后恢复 10 点体力。',
    effect: { type: 'ENERGY', amount: 10 },
  },
  {
    id: 'steak',
    name: '牛排',
    unit: '个',
    price: 3000n,
    description: '煎制牛排，食用后恢复 30 点体力。',
    effect: { type: 'ENERGY', amount: 30 },
  },
  {
    id: 'chicken',
    name: '炒鸡',
    unit: '盘',
    price: 6000n,
    description: '一盘热腾腾的炒鸡，食用后恢复 60 点体力。',
    effect: { type: 'ENERGY', amount: 60 },
  },
  {
    id: 'rank_card',
    name: '加星卡',
    unit: '张',
    price: 100000n,
    description: '旧灵网论道凭证，使用后增加 1 点论道星级。',
    effect: { type: 'RANK', amount: 1 },
  },
  {
    id: 'primary_chinese',
    name: '小学语文',
    unit: '本',
    price: 1000n,
    description: '基础读物，阅读后增加 100 点学识。',
    effect: { type: 'KNOWLEDGE', amount: 100n },
  },
]

export function findItemDefinition(query: string): ItemDefinition | undefined {
  const normalized = query.toLocaleLowerCase('en-US')
  return ITEM_DEFINITIONS.find(item =>
    item.id.toLocaleLowerCase('en-US') === normalized || item.name === query,
  )
}
