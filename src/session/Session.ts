import type { AccountRole } from '../infrastructure/database/models/Account.js'
import type { ClientConnection } from '../application/ports/ClientConnection.js'

export interface Session {
  readonly id: string
  readonly accountId: string
  readonly characterId: string
  readonly characterName: string
  readonly publicId: string
  readonly role: AccountRole
  readonly connection: ClientConnection
  readonly browserSessionId?: string
}
