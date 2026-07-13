import { LedgerError } from './LedgerError.js'

const MAX_DECIMAL_DIGITS = 65

export function parsePositiveAmount(value: string | bigint): bigint {
  const amount = typeof value === 'bigint' ? value : BigInt(value)
  if (amount <= 0n || amount.toString().length > MAX_DECIMAL_DIGITS) {
    throw new LedgerError('金额必须是有效的正整数。', 'INVALID_AMOUNT')
  }
  return amount
}

export function assertBalanced(entries: readonly bigint[]): void {
  const total = entries.reduce((sum, amount) => sum + amount, 0n)
  if (total !== 0n) {
    throw new Error(`账本分录不平衡：${total}`)
  }
}
