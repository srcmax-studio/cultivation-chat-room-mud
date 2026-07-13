import { randomUUID } from 'node:crypto'
import type { Socket } from 'node:net'
import type { Connection } from './Connection.js'

export class TelnetConnection implements Connection {
  readonly id = randomUUID()
  readonly remoteAddress: string

  constructor(private readonly socket: Socket) {
    this.remoteAddress = `${socket.remoteAddress ?? 'unknown'}:${socket.remotePort ?? 0}`
  }

  send(message: string): void {
    if (this.socket.writable && ! this.socket.destroyed) {
      this.socket.write(message.replace(/(?<!\r)\n/gu, '\r\n') + '\r\n')
    }
  }

  close(message?: string): void {
    if (message) {
      this.send(message)
    }
    if (! this.socket.destroyed) {
      this.socket.end()
    }
  }
}
