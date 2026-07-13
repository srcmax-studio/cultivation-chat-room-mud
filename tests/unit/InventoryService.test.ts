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

  it('材料和装备不能被当作消耗品使用，描述与规则一致', () => {
    const player = character()
    const material = catalog.findItem('礁铁')!
    const equipment = catalog.findItem('云纹木剑')!
    service.add(player, material, 1)
    service.add(player, equipment, 1)
    expect(() => service.consume(player, material.id, 1)).toThrow('不是可消耗道具')
    expect(() => service.consume(player, equipment.id, 1)).toThrow('equipment equip')
    expect(service.describeEffect(equipment)).toContain('攻击+8')
    expect(service.list(player).map(line => line.category)).toEqual(['MATERIAL', 'EQUIPMENT'])
  })
})
