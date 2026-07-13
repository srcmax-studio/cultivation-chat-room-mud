import { describe, expect, it } from 'vitest'
import { CommandRegistry } from '../../src/command/CommandRegistry.js'

describe('CommandRegistry', () => {
  it('按名称和别名解析命令并阻止重复注册', () => {
    const registry = new CommandRegistry()
    const command = {
      name: 'status',
      aliases: ['查询'],
      description: 'status',
      usage: 'status',
      mutates: false,
      async handler() {
        return { type: 'info' as const, lines: [] }
      },
    }
    registry.register(command)
    expect(registry.get('STATUS')).toBe(command)
    expect(registry.get('查询')).toBe(command)
    expect(() => registry.register({ ...command, name: 'other' })).toThrow('命令或别名重复')
  })
})
