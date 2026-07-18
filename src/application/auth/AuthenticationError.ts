export class AuthenticationError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'INVALID_INPUT'
      | 'ACCOUNT_EXISTS'
      | 'INVALID_CREDENTIALS'
      | 'SESSION_INVALID'
      | 'ACCOUNT_BANNED',
  ) {
    super(message)
    this.name = 'AuthenticationError'
  }
}
