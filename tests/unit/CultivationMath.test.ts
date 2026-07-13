import { describe, expect, it } from 'vitest'
import { calculateCultivationGain, deterministicRoll, retreatMinutes } from '../../src/domain/cultivation/CultivationMath.js'

describe('CultivationMath', () => {
  it('修炼收益只依赖显式输入且至少为一', () => {
    const input = { minutes: 10, efficiency: 1.2, aura: 1.5, comprehension: 10, spiritualAwareness: 10 }
    expect(calculateCultivationGain(input)).toBe(18n)
    expect(calculateCultivationGain({ ...input, minutes: 0 })).toBe(1n)
  })

  it('闭关结算不超过八小时', () => {
    const start = new Date('2026-01-01T00:00:00Z')
    expect(retreatMinutes(start, new Date('2026-01-01T01:30:00Z'))).toBe(90)
    expect(retreatMinutes(start, new Date('2026-01-02T00:00:00Z'))).toBe(480)
  })

  it('同一突破种子总能得到同一结果', () => {
    expect(deterministicRoll('fixed-seed')).toBe(deterministicRoll('fixed-seed'))
    expect(deterministicRoll('fixed-seed')).toBeGreaterThanOrEqual(0)
    expect(deterministicRoll('fixed-seed')).toBeLessThan(1)
  })
})
