import { AuthenticationService } from "../application/auth/AuthenticationService.js";
import { registerAllCommands } from "../application/commands/registerAllCommands.js";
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
import { WebSocketGateway } from "../adapters/inbound/websocket/WebSocketGateway.js";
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
import { EquipmentService } from "../application/inventory/EquipmentService.js";
import { OperationsGateway } from "../adapters/inbound/operations/OperationsGateway.js";
import { GatewayHost } from "./GatewayHost.js";

export class Application {
  private readonly logger = new AppLogger({
    service: "cultivation-chat-room-mud",
  });
  private readonly config = loadConfig();
  private readonly catalog = new ContentLoader().load(
    this.config.contentDirectory,
  );
  private readonly database = new Database(this.config, this.logger);
  private readonly gateways: GatewayHost;
  private readonly operations: OperationsGateway;
  private started = false;

  constructor() {
    const ledger = new LedgerService();
    const inventory = new InventoryService(this.catalog);
    const equipment = new EquipmentService(this.catalog, inventory);
    const authentication = new AuthenticationService(
      this.database,
      ledger,
      this.catalog,
    );
    const registry = new CommandRegistry();
    const quests = new QuestService(this.catalog, ledger, inventory);
    const world = new WorldService(this.catalog, quests);
    const cultivation = new CultivationService(
      this.catalog,
      world,
      quests,
      equipment,
    );
    const academy = new AcademyService(this.catalog);
    const connections = new ConnectionRegistry();
    const targets = new TargetResolver();
    const combat = new CombatService(this.catalog, targets, equipment);
    registerAllCommands(registry, {
      core: {
        config: this.config,
        ledger,
        inventory,
        catalog: this.catalog,
      },
      m2: {
        world,
        cultivation,
        quests,
        academy,
        catalog: this.catalog,
        equipment,
        inventory,
      },
      m3: {
        chat: new ChatService(this.catalog, connections, targets),
        social: new SocialService(targets),
        transfer: new PlayerTransferService(ledger, targets),
        moderation: new ModerationService(targets),
        targets,
      },
      m4: {
        combat,
        expedition: new ExpeditionService(this.catalog, inventory, combat),
        leaderboard: new LeaderboardService(this.catalog),
        company: new CompanyService(this.catalog, ledger, targets),
      },
    });
    const executor = new CommandExecutor(registry, this.database, this.logger);
    const sessions = new SessionManager(
      authentication,
      executor,
      this.logger,
      connections,
    );
    this.gateways = new GatewayHost([
      new WebSocketGateway(this.config.websocket, sessions, this.logger),
    ]);
    this.operations = new OperationsGateway(
      this.config.operations,
      {
        isReady: () => this.started,
        databaseReady: () => this.database.ping(),
        connectionCounts: () => this.gateways.connectionCounts(),
      },
      this.logger,
    );
  }

  async start(): Promise<void> {
    if (this.started) {
      return;
    }
    this.logger.info("正在连接数据库。");
    await this.database.connect();
    this.logger.info("数据库连接和迁移完成。");
    try {
      await this.gateways.listen();
      this.started = true;
      await this.operations.listen();
    } catch (error) {
      this.started = false;
      await this.operations.close();
      await this.gateways.close();
      await this.database.close();
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (!this.started) {
      return;
    }
    this.logger.info("正在停止服务。");
    this.started = false;
    await this.operations.close();
    await this.gateways.close();
    await this.database.close();
    this.logger.info("服务已停止。");
  }
}
