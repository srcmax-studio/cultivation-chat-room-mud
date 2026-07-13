import { createHash } from 'node:crypto'

export interface CultivationFactors {
  minutes: number
  efficiency: number
  aura: number
  comprehension: number
  spiritualAwareness: number
}

export function calculateCultivationGain(input: CultivationFactors): bigint {
  const attributeFactor = 1 + (input.comprehension + input.spiritualAwareness - 20) / 200
  return BigInt(Math.max(1, Math.floor(
    input.minutes * input.efficiency * input.aura * Math.max(0.5, attributeFactor),
  )))
}

export function retreatMinutes(startedAt: Date, stoppedAt: Date, maximumMinutes = 480): number {
  const elapsed = Math.floor((stoppedAt.getTime() - startedAt.getTime()) / 60_000)
  return Math.max(0, Math.min(maximumMinutes, elapsed))
}

export function deterministicRoll(seed: string): number {
  const bytes = createHash('sha256').update(seed).digest()
  return bytes.readUInt32BE(0) / 0x1_0000_0000
}
