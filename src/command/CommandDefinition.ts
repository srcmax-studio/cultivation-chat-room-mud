import type { Transaction } from 'sequelize'
import type { AccountRole } from '../infrastructure/database/models/Account.js'
import type { Session } from '../session/Session.js'
import type { CommandResult } from '../transport/renderer/CommandResult.js'

export interface CommandContext {
  requestId: string
  session: Session
  args: string[]
  transaction?: Transaction
}

export interface CommandDefinition {
  name: string
  aliases?: string[]
  description: string
  usage: string
  mutates: boolean
  allowedDuringRetreat?: boolean
  minimumRole?: AccountRole
  handler(context: CommandContext): Promise<CommandResult>
}
