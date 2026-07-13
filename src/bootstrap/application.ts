import { AuthenticationService } from "../application/auth/AuthenticationService.js";
import { registerCoreCommands } from "../application/commands/registerCoreCommands.js";
import { registerM2Commands } from "../application/commands/registerM2Commands.js";
import { registerM3Commands } from "../application/commands/registerM3Commands.js";
import { registerM4Commands } from "../application/commands/registerM4Commands.js";
import { AcademyService } from "../application/academy/AcademyService.js";
import { CultivationService } from "../application/cultivation/CultivationService.js";
import { LedgerService } from "../application/economy/LedgerService.js";
import { InventoryService } from "../application/inventory/InventoryService.js";
import { QuestService } from "../application/quest/QuestService.js";
import { WorldService } from "../application/world/WorldService.js";
import { CommandExecutor } from "../command/CommandExecutor.js";
import { CommandRegistry } from "../command/CommandRegistry.js";
import { Database } from "../infrastructure/database/Database.js";
import { AppLogger } from "../infrastructure/logging/AppLogger.js";
import { SessionManager } from "../session/SessionManager.js";
import { TelnetRenderer } from "../transport/renderer/TelnetRenderer.js";
import { TelnetGateway } from "../transport/telnet/TelnetGateway.js";
import { loadConfig } from "./config.js";
import { ContentLoader } from "../content/catalog/ContentLoader.js";
import { ConnectionRegistry } from "../session/ConnectionRegistry.js";
import { TargetResolver } from "../application/social/TargetResolver.js";
import { ChatService } from "../application/social/ChatService.js";
import { SocialService } from "../application/social/SocialService.js";
import { PlayerTransferService } from "../application/social/PlayerTransferService.js";
import { ModerationService } from "../application/social/ModerationService.js";
import { CombatService } from "../application/combat/CombatService.js";
import { ExpeditionService } from "../application/expedition/ExpeditionService.js";
import { LeaderboardService } from "../application/ranking/LeaderboardService.js";
import { CompanyService } from "../application/company/CompanyService.js";

export class Application {
  private readonly logger = new AppLogger({
    service: "cultivation-chat-room-mud",
  });
  private readonly config = loadConfig();
  private readonly catalog = new ContentLoader().load(
    this.config.contentDirectory,
  );
  private readonly database = new Database(this.config, this.logger);
  private readonly gateway: TelnetGateway;
  private started = false;

  constructor() {
    const ledger = new LedgerService();
    const inventory = new InventoryService(this.catalog);
    const authentication = new AuthenticationService(
      this.database,
      ledger,
      this.catalog,
    );
    const registry = new CommandRegistry();
    registerCoreCommands(registry, {
      config: this.config,
      ledger,
      inventory,
      catalog: this.catalog,
    });
    const quests = new QuestService(this.catalog, ledger, inventory);
    const world = new WorldService(this.catalog, quests);
    const cultivation = new CultivationService(this.catalog, world, quests);
    const academy = new AcademyService(this.catalog);
    registerM2Commands(registry, {
      world,
      cultivation,
      quests,
      academy,
      catalog: this.catalog,
    });
    const connections = new ConnectionRegistry();
    const targets = new TargetResolver();
    registerM3Commands(registry, {
      chat: new ChatService(this.catalog, connections, targets),
      social: new SocialService(targets),
      transfer: new PlayerTransferService(ledger, targets),
      moderation: new ModerationService(targets),
      targets,
    });
    const combat = new CombatService(this.catalog, targets);
    registerM4Commands(registry, {
      combat,
      expedition: new ExpeditionService(this.catalog, inventory, combat),
      leaderboard: new LeaderboardService(this.catalog),
      company: new CompanyService(this.catalog, ledger, targets),
    });
    const executor = new CommandExecutor(registry, this.database, this.logger);
    const sessions = new SessionManager(
      authentication,
      executor,
      new TelnetRenderer(),
      this.logger,
      connections,
    );
    this.gateway = new TelnetGateway(this.config.telnet, sessions, this.logger);
  }

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.logger.info("正在连接数据库。");
    await this.database.connect();
    this.logger.info("数据库连接和迁移完成。");
    try {
      await this.gateway.listen();
      this.started = true;
    } catch (error) {
      await this.database.close();
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this.started) {
      return;
    }
    this.logger.info("正在停止服务。");
    await this.gateway.close();
    await this.database.close();
    this.started = false;
    this.logger.info("服务已停止。");
  }
}
