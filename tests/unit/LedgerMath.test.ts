import { describe, expect, it } from 'vitest'
import { assertBalanced, parsePositiveAmount } from '../../src/domain/economy/LedgerMath.js'
import { LedgerError } from '../../src/domain/economy/LedgerError.js'

describe('LedgerMath', () => {
  it('只接受 DECIMAL(65,0) 范围内的正整数', () => {
    expect(parsePositiveAmount('100')).toBe(100n)
    expect(() => parsePositiveAmount(0n)).toThrow(LedgerError)
    expect(() => parsePositiveAmount('1'.repeat(66))).toThrow(LedgerError)
  })

  it('验证双向账本守恒', () => {
    expect(() => assertBalanced([-100n, 100n])).not.toThrow()
    expect(() => assertBalanced([-100n, 99n])).toThrow('账本分录不平衡')
  })
})
