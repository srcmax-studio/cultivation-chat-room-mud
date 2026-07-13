export class AuthenticationError extends Error {
  constructor(
    message: string,
    readonly code: 'INVALID_INPUT' | 'ACCOUNT_EXISTS' | 'INVALID_CREDENTIALS',
  ) {
    super(message)
    this.name = 'AuthenticationError'
  }
}
