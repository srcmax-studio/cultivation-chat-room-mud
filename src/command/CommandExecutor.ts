import { randomUUID } from 'node:crypto'
import type { Transaction } from 'sequelize'
import { LedgerError } from '../domain/economy/LedgerError.js'
import type { Database } from '../infrastructure/database/Database.js'
import { Account } from '../infrastructure/database/models/Account.js'
import { AuditLog } from '../infrastructure/database/models/AuditLog.js'
import { RetreatInstance } from '../infrastructure/database/models/RetreatInstance.js'
import type { AppLogger } from '../infrastructure/logging/AppLogger.js'
import type { Session } from '../session/Session.js'
import { failure, type CommandResult } from '../application/presentation/CommandResult.js'
import { CharacterCommandQueue } from './CharacterCommandQueue.js'
import { CommandError } from './CommandError.js'
import type { CommandContext, CommandDefinition } from './CommandDefinition.js'
import { CommandParser, CommandSyntaxError } from './CommandParser.js'
import type { CommandRegistry } from './CommandRegistry.js'
import { hasRole } from './Permission.js'
import type { CommandMetrics } from '../infrastructure/operations/CommandMetrics.js'
import type { CommandRolloutContext } from '../application/ports/CommandRolloutContext.js'

export class CommandExecutor {
  private readonly parser = new CommandParser()
  private readonly queue = new CharacterCommandQueue()

  constructor(
    private readonly registry: CommandRegistry,
    private readonly database: Database,
    private readonly logger: AppLogger,
    private readonly metrics?: CommandMetrics,
    private readonly rollouts?: CommandRolloutContext,
  ) {}

  async execute(
    session: Session,
    line: string,
    suppliedRequestId?: string,
  ): Promise<CommandResult | null> {
    if (this.rollouts && !this.rollouts.hasContext()) {
      return this.rollouts.run(
        session.accountId,
        () => this.execute(session, line, suppliedRequestId),
      )
    }
    const requestId = suppliedRequestId ?? randomUUID()
    const startedAt = Date.now()
    let commandName = 'unknown'
    let status = 'ERROR'
    let errorCode: string | null = null

    try {
      const parsed = this.parser.parse(line)
      if (! parsed) {
        return null
      }
      commandName = parsed.name
      const command = this.registry.get(parsed.name)
      if (! command) {
        status = 'REJECTED'
        errorCode = 'UNKNOWN_COMMAND'
        return failure(`未知命令：${parsed.name}。输入 help 查看可用命令。`)
      }

      await this.authorize(session, command)
      const mutates = typeof command.mutates === 'function'
        ? command.mutates(parsed.args)
        : command.mutates
      await this.ensureNotRetreating(session, command, mutates)
      const run = () => this.runCommand(command, mutates, {
        requestId,
        session,
        args: parsed.args,
      })
      const result = mutates
        ? await this.queue.run(session.characterId, run)
        : await run()
      status = result.type === 'error' ? 'REJECTED' : 'SUCCESS'
      return result
    } catch (error) {
      if (error instanceof CommandSyntaxError) {
        status = 'REJECTED'
        errorCode = 'COMMAND_SYNTAX'
        return failure(error.message)
      }
      if (error instanceof CommandError || error instanceof LedgerError) {
        status = 'REJECTED'
        errorCode = error.code
        return failure(error.message)
      }
      errorCode = 'INTERNAL_ERROR'
      this.logger.error('命令执行失败。', error, { requestId, commandName })
      return failure('命令执行失败，请稍后重试。请求编号：' + requestId)
    } finally {
      if (commandName !== 'unknown') {
        const durationMs = Date.now() - startedAt
        this.metrics?.observe(commandName, status, durationMs)
        await this.writeAuditLog({
          requestId,
          session,
          commandName,
          status,
          durationMs,
          errorCode,
        })
        try {
          await this.rollouts?.observe(status)
        } catch (error) {
          this.logger.error('写入内容灰度观测失败。', error, {
            requestId,
            commandName,
          })
        }
      }
    }
  }

  private async ensureNotRetreating(
    session: Session,
    command: CommandDefinition,
    mutates: boolean,
  ): Promise<void> {
    if (! mutates || command.allowedDuringRetreat) return
    const retreat = await RetreatInstance.findOne({ where: { characterId: session.characterId, status: 'ACTIVE' } })
    if (retreat) throw new CommandError('闭关期间不能执行该操作，请先使用 retreat stop 结束闭关。', 'RETREAT_ACTIVE')
  }

  private async authorize(session: Session, command: CommandDefinition): Promise<void> {
    const account = await Account.findByPk(session.accountId)
    if (! account) {
      throw new CommandError('登录状态已经失效，请重新连接。', 'SESSION_INVALID')
    }
    if (account.bannedUntil && account.bannedUntil > new Date()) {
      throw new CommandError(`账号已被封禁至 ${account.bannedUntil.toLocaleString()}。`, 'ACCOUNT_BANNED')
    }
    if (command.minimumRole && ! hasRole(account.role, command.minimumRole)) {
      throw new CommandError('权限不足。', 'PERMISSION_DENIED')
    }
  }

  private runCommand(
    command: CommandDefinition,
    mutates: boolean,
    context: CommandContext,
  ): Promise<CommandResult> {
    if (! mutates) {
      return command.handler(context)
    }
    return this.database.transaction((transaction: Transaction) => command.handler({
      ...context,
      transaction,
    }))
  }

  private async writeAuditLog(input: {
    requestId: string
    session: Session
    commandName: string
    status: string
    durationMs: number
    errorCode: string | null
  }): Promise<void> {
    try {
      await AuditLog.create({
        requestId: input.requestId,
        accountId: input.session.accountId,
        characterId: input.session.characterId,
        commandName: input.commandName,
        status: input.status,
        durationMs: input.durationMs,
        errorCode: input.errorCode,
      })
    } catch (error) {
      this.logger.error('写入命令审计日志失败。', error, {
        requestId: input.requestId,
        commandName: input.commandName,
      })
    }
  }
}
