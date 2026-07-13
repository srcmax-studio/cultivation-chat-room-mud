import { AuthenticationService } from '../application/auth/AuthenticationService.js'
import { registerCoreCommands } from '../application/commands/registerCoreCommands.js'
import { registerM2Commands } from '../application/commands/registerM2Commands.js'
import { AcademyService } from '../application/academy/AcademyService.js'
import { CultivationService } from '../application/cultivation/CultivationService.js'
import { LedgerService } from '../application/economy/LedgerService.js'
import { InventoryService } from '../application/inventory/InventoryService.js'
import { QuestService } from '../application/quest/QuestService.js'
import { WorldService } from '../application/world/WorldService.js'
import { CommandExecutor } from '../command/CommandExecutor.js'
import { CommandRegistry } from '../command/CommandRegistry.js'
import { Database } from '../infrastructure/database/Database.js'
import { AppLogger } from '../infrastructure/logging/AppLogger.js'
import { SessionManager } from '../session/SessionManager.js'
import { TelnetRenderer } from '../transport/renderer/TelnetRenderer.js'
import { TelnetGateway } from '../transport/telnet/TelnetGateway.js'
import { loadConfig } from './config.js'
import { ContentLoader } from '../content/catalog/ContentLoader.js'

export class Application {
  private readonly logger = new AppLogger({ service: 'cultivation-chat-room-mud' })
  private readonly config = loadConfig()
  private readonly catalog = new ContentLoader().load(this.config.contentDirectory)
  private readonly database = new Database(this.config, this.logger)
  private readonly gateway: TelnetGateway
  private started = false

  constructor() {
    const ledger = new LedgerService()
    const inventory = new InventoryService(this.catalog)
    const authentication = new AuthenticationService(this.database, ledger, this.catalog)
    const registry = new CommandRegistry()
    registerCoreCommands(registry, {
      config: this.config,
      ledger,
      inventory,
      catalog: this.catalog,
    })
    const quests = new QuestService(this.catalog, ledger, inventory)
    const world = new WorldService(this.catalog, quests)
    const cultivation = new CultivationService(this.catalog, world, quests)
    const academy = new AcademyService(this.catalog)
    registerM2Commands(registry, { world, cultivation, quests, academy, catalog: this.catalog })
    const executor = new CommandExecutor(registry, this.database, this.logger)
    const sessions = new SessionManager(
      authentication,
      executor,
      new TelnetRenderer(),
      this.logger,
    )
    this.gateway = new TelnetGateway(this.config.telnet, sessions, this.logger)
  }

  async start(): Promise<void> {
    if (this.started) {
      return
    }
    this.logger.info('正在连接数据库。')
    await this.database.connect()
    this.logger.info('数据库连接和迁移完成。')
    try {
      await this.gateway.listen()
      this.started = true
    } catch (error) {
      await this.database.close()
      throw error
    }
  }

  async stop(): Promise<void> {
    if (! this.started) {
      return
    }
    this.logger.info('正在停止服务。')
    await this.gateway.close()
    await this.database.close()
    this.started = false
    this.logger.info('服务已停止。')
  }
}
