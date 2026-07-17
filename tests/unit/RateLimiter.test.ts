import { describe, expect, it } from 'vitest'
import { RateLimiter } from '../../src/adapters/inbound/shared/RateLimiter.js'

describe('RateLimiter', () => {
  it('限制时间窗口内的命令数量并在窗口后恢复', () => {
    const limiter = new RateLimiter(2, 1000)
    expect(limiter.tryConsume(1000)).toBe(true)
    expect(limiter.tryConsume(1100)).toBe(true)
    expect(limiter.tryConsume(1200)).toBe(false)
    expect(limiter.tryConsume(2101)).toBe(true)
  })
})
