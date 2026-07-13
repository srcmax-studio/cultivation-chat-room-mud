import { Sequelize, type Transaction } from 'sequelize'
import type { AppConfig } from '../../bootstrap/config.js'
import type { AppLogger } from '../logging/AppLogger.js'
import { initializeModels } from './models/initializeModels.js'
import { MigrationRunner } from './MigrationRunner.js'

export class Database {
  readonly sequelize: Sequelize
  private readonly migrationRunner: MigrationRunner

  constructor(config: AppConfig, logger: AppLogger) {
    this.sequelize = new Sequelize({
      dialect: 'mariadb',
      host: config.database.host,
      port: config.database.port,
      database: config.database.database,
      username: config.database.username,
      password: config.database.password,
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
  }

  async connect(): Promise<void> {
    await this.sequelize.authenticate()
    await this.migrationRunner.up()
  }

  transaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.sequelize.transaction(work)
  }

  async close(): Promise<void> {
    await this.sequelize.close()
  }
}
