import { describe, expect, it } from 'vitest'
import { InventoryService } from '../../src/application/inventory/InventoryService.js'
import { ContentLoader } from '../../src/content/catalog/ContentLoader.js'
import type { Character } from '../../src/infrastructure/database/models/Character.js'

function character(): Character {
  return {
    inventoryData: '{"version":1,"stacks":[]}',
    energy: 200,
    knowledge: '0',
    rank: 1,
  } as Character
}

describe('InventoryService', () => {
  const catalog = new ContentLoader().load('content')
  const service = new InventoryService(catalog)

  it('叠加、列出并消耗旧商店物品', () => {
    const player = character()
    const bread = catalog.findItem('面包')!
    service.add(player, bread, 3)
    service.add(player, bread, 2)
    expect(service.list(player)).toMatchObject([{ itemId: 'bread', quantity: 5 }])
    expect(service.consume(player, 'bread', 2)).toContain('20')
    expect(player.energy).toBe(220)
    expect(service.list(player)[0]?.quantity).toBe(3)
  })

  it('损坏的旧背包数据会被安全隔离为空背包', () => {
    const player = character()
    player.inventoryData = 'not-json'
    expect(service.list(player)).toEqual([])
  })
})
