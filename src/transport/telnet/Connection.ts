export interface Connection {
  readonly id: string
  readonly remoteAddress: string
  send(message: string): void
  close(message?: string): void
}
