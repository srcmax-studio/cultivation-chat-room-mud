import { Sequelize, type Transaction } from 'sequelize'
import type { AppConfig } from '../../bootstrap/config.js'
import type { AppLogger } from '../logging/AppLogger.js'
import { initializeModels } from './models/initializeModels.js'
import { MigrationRunner } from './MigrationRunner.js'

export class Database {
  readonly sequelize: Sequelize
  private readonly migrationRunner: MigrationRunner
  private readonly connectAttempts: number
  private readonly connectRetryMs: number

  constructor(config: AppConfig, private readonly logger: AppLogger) {
    this.sequelize = new Sequelize({
      dialect: 'mariadb',
      host: config.database.host,
      port: config.database.port,
      database: config.database.database,
      username: config.database.username,
      password: config.database.password,
      timezone: '+00:00',
      dialectOptions: {
        // 货币与修为使用 DECIMAL(65, 0)，必须以字符串读取以避免 IEEE-754 精度损失。
        bigNumberStrings: true,
        // MariaDB 驱动默认仅等待约 1 秒；在容器冷启动或高负载时容易产生瞬时误判。
        connectTimeout: config.database.connectTimeoutMs ?? 5_000,
      },
      logging: config.database.logging
        ? message => logger.info('数据库查询。', { sql: message })
        : false,
      define: {
        charset: 'utf8mb4',
        collate: 'utf8mb4_unicode_ci',
      },
      pool: {
        max: 10,
        min: 0,
        idle: 10_000,
      },
    })
    initializeModels(this.sequelize)
    this.migrationRunner = new MigrationRunner(this.sequelize, logger)
    this.connectAttempts = config.database.connectAttempts ?? 30
    this.connectRetryMs = config.database.connectRetryMs ?? 2_000
  }

  async connect(): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.sequelize.authenticate()
        break
      } catch (error) {
        if (attempt >= this.connectAttempts) throw error
        this.logger.warn('数据库连接失败，准备重试。', {
          attempt,
          retryInMs: this.connectRetryMs,
          error: error instanceof Error ? error.message : String(error),
        })
        await new Promise<void>(resolve => setTimeout(resolve, this.connectRetryMs))
      }
    }
    await this.migrationRunner.up()
  }

  async ping(): Promise<boolean> {
    try {
      await this.sequelize.authenticate()
      return true
    } catch {
      return false
    }
  }

  async transaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.sequelize.transaction(work)
      } catch (error) {
        if (attempt >= 3 || ! this.isRetryableTransactionError(error)) throw error
        this.logger.warn('数据库事务遇到可重试的锁冲突。', { attempt })
        await new Promise<void>(resolve => setTimeout(resolve, attempt * 20))
      }
    }
  }

  async close(): Promise<void> {
    await this.sequelize.close()
  }

  private isRetryableTransactionError(error: unknown): boolean {
    const candidate = error as {
      original?: { errno?: number; code?: string }
      parent?: { errno?: number; code?: string }
    }
    const databaseError = candidate.original ?? candidate.parent
    return databaseError?.errno === 1213
      || databaseError?.errno === 1205
      || databaseError?.code === 'ER_LOCK_DEADLOCK'
      || databaseError?.code === 'ER_LOCK_WAIT_TIMEOUT'
  }
}
