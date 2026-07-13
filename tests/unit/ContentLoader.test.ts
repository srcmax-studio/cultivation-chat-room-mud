import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ContentLoader } from '../../src/content/catalog/ContentLoader.js'
import { ContentValidationError } from '../../src/content/catalog/ContentValidationError.js'

const directories: string[] = []

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('ContentLoader', () => {
  it('加载并索引 M2 内容目录', () => {
    const catalog = new ContentLoader().load('content')
    expect(catalog.rooms).toHaveLength(10)
    expect(catalog.items).toHaveLength(20)
    expect(catalog.realms.map(realm => realm.id)).toEqual(['mortal', 'breath', 'meridian', 'foundation'])
    expect(catalog.findTechnique('基础纳息法')?.id).toBe('basic_breathing')
    expect(catalog.findQuest('灵网新人登记')?.category).toBe('LONG')
  })

  it('拒绝不完整的内容包并返回可读错误', () => {
    const directory = mkdtempSync(join(tmpdir(), 'mud-content-'))
    directories.push(directory)
    writeFileSync(join(directory, 'game-content.json'), JSON.stringify({ schemaVersion: 1 }))
    expect(() => new ContentLoader().load(directory)).toThrow(ContentValidationError)
  })
})
