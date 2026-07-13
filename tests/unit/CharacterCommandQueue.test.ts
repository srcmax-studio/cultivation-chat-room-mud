import { describe, expect, it } from 'vitest'
import { CharacterCommandQueue } from '../../src/command/CharacterCommandQueue.js'

describe('CharacterCommandQueue', () => {
  it('串行执行同一角色的写命令', async () => {
    const queue = new CharacterCommandQueue()
    const events: string[] = []
    const first = queue.run('character', async () => {
      events.push('first-start')
      await new Promise(resolve => setTimeout(resolve, 5))
      events.push('first-end')
    })
    const second = queue.run('character', async () => {
      events.push('second')
    })
    await Promise.all([first, second])
    expect(events).toEqual(['first-start', 'first-end', 'second'])
  })
})
