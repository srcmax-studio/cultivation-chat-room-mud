export class LedgerError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'INVALID_AMOUNT'
      | 'ACCOUNT_NOT_FOUND'
      | 'CURRENCY_MISMATCH'
      | 'INSUFFICIENT_FUNDS'
      | 'IDEMPOTENCY_CONFLICT'
      | 'SAME_ACCOUNT',
  ) {
    super(message)
    this.name = 'LedgerError'
  }
}
