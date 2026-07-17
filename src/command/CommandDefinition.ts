import type { Transaction } from 'sequelize'
import type { AccountRole } from '../infrastructure/database/models/Account.js'
import type { Session } from '../session/Session.js'
import type { CommandResult } from '../application/presentation/CommandResult.js'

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
  /** 复合命令可按子操作决定是否需要角色队列与数据库事务。 */
  mutates: boolean | ((args: readonly string[]) => boolean)
  allowedDuringRetreat?: boolean
  minimumRole?: AccountRole
  handler(context: CommandContext): Promise<CommandResult>
}
