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
import { TelnetGateway } from "../adapters/inbound/telnet/TelnetGateway.js";
import { ContentManager } from "../content/runtime/ContentManager.js";
import { ProgressionService } from "../application/progression/ProgressionService.js";
import { CraftingService } from "../application/crafting/CraftingService.js";
import { EventService } from "../application/events/EventService.js";
import { OrganizationService } from "../application/organization/OrganizationService.js";
import { TradeService } from "../application/economy/TradeService.js";
import { TribulationService } from "../application/cultivation/TribulationService.js";
import { GroupResourceService } from "../application/social/GroupResourceService.js";
import { DiscordBindingService } from "../application/integrations/DiscordBindingService.js";
import { InternalGameService } from "../application/integrations/InternalGameService.js";
import { AdminAuthService } from "../application/admin/AdminAuthService.js";
import { AdminService } from "../application/admin/AdminService.js";
import { ApiGateway } from "../adapters/inbound/api/ApiGateway.js";
import { CommandMetrics } from "../infrastructure/operations/CommandMetrics.js";
import { AbilityService } from "../application/cultivation/AbilityService.js";
import { CaveService } from "../application/cultivation/CaveService.js";
import { PlayerSessionService } from "../application/auth/PlayerSessionService.js";
import { LootService } from "../application/loot/LootService.js";
import { GatheringService } from "../application/gathering/GatheringService.js";
import { ProfessionService } from "../application/profession/ProfessionService.js";
import { ProductionOrderService } from "../application/crafting/ProductionOrderService.js";
import { ShopEconomyService } from "../application/economy/ShopEconomyService.js";
import { PartyService } from "../application/party/PartyService.js";
import { RaidService } from "../application/raid/RaidService.js";
import { MultiplayerWorldService } from "../application/multiplayer/MultiplayerWorldService.js";

export class Application {
  private readonly logger = new AppLogger({
    service: "cultivation-chat-room-mud",
  });
  private readonly config = loadConfig();
  private readonly catalog = new ContentLoader().load(
    this.config.contentDirectory,
  );
  private readonly database = new Database(this.config, this.logger);
  readonly contentManager = new ContentManager(
    this.config.contentDirectory,
    this.catalog,
    this.database,
    this.logger,
  );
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
    const playerSessions = new PlayerSessionService(
      this.database,
      this.config.security.playerSessionDays ?? 30,
    );
    const registry = new CommandRegistry();
    const commandMetrics = new CommandMetrics();
    const quests = new QuestService(this.catalog, ledger, inventory);
    const world = new WorldService(this.catalog, quests, inventory, this.config.timeZone);
    const caves = new CaveService(this.catalog, ledger);
    const cultivation = new CultivationService(
      this.catalog,
      world,
      quests,
      equipment,
      caves,
    );
    const academy = new AcademyService(this.catalog);
    const connections = new ConnectionRegistry();
    const targets = new TargetResolver();
    const discordBindings = new DiscordBindingService();
    const progression = new ProgressionService(this.catalog, ledger, inventory);
    const abilities = new AbilityService(this.catalog, progression);
    const crafting = new CraftingService(this.catalog, inventory, quests);
    const loot = new LootService(this.catalog, inventory);
    const gathering = new GatheringService(this.catalog, inventory, loot, quests);
    const professions = new ProfessionService(this.catalog);
    const productionOrders = new ProductionOrderService(
      this.catalog,
      inventory,
      ledger,
      this.config.timeZone,
      quests,
    );
    const shop = new ShopEconomyService(this.catalog);
    const events = new EventService(this.catalog, ledger, inventory, this.config.timeZone);
    const organizations = new OrganizationService(this.catalog, ledger, inventory, targets);
    const parties = new PartyService(this.catalog, targets);
    const raids = new RaidService(this.catalog, inventory, parties, organizations);
    const multiplayerWorld = new MultiplayerWorldService(this.catalog, organizations);
    const trade = new TradeService(this.catalog, inventory, ledger, targets);
    const tribulation = new TribulationService(this.catalog, inventory);
    const combat = new CombatService(this.catalog, targets, equipment);
    registerAllCommands(registry, {
      core: {
        config: this.config,
        ledger,
        inventory,
        catalog: this.catalog,
        shop,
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
        groupResources: new GroupResourceService(this.catalog, inventory, ledger),
      },
      m4: {
        combat,
        expedition: new ExpeditionService(this.catalog, inventory, combat),
        leaderboard: new LeaderboardService(this.catalog),
        company: new CompanyService(this.catalog, ledger, targets),
      },
      v1: {
        progression,
        crafting,
        events,
        organizations,
        trade,
        tribulation,
        discordBindings,
        abilities,
        caves,
        playerSessions,
        gathering,
        professions,
        productionOrders,
        timeZone: this.config.timeZone,
      },
      v13: {
        parties,
        raids,
        multiplayerWorld,
      },
    });
    const executor = new CommandExecutor(registry, this.database, this.logger, commandMetrics);
    const adminAuth = new AdminAuthService(this.config.api);
    const admin = new AdminService(this.database, ledger, targets);
    const internal = new InternalGameService(this.database, executor, discordBindings);
    const sessions = new SessionManager(
      authentication,
      executor,
      this.logger,
      connections,
      this.config.security,
      playerSessions,
    );
    this.gateways = new GatewayHost([
      new WebSocketGateway(this.config.websocket, sessions, this.logger),
      new TelnetGateway(this.config.telnet, sessions, this.logger),
      new ApiGateway(
        this.config.api,
        adminAuth,
        admin,
        this.contentManager,
        internal,
        events,
        this.database,
        () => this.gateways.connectionCounts(),
        this.logger,
      ),
    ]);
    this.operations = new OperationsGateway(
      this.config.operations,
      {
        isReady: () => this.started,
        databaseReady: () => this.database.ping(),
        connectionCounts: () => this.gateways.connectionCounts(),
        commandMetrics: () => commandMetrics.prometheusLines(),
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
    await this.contentManager.initialize();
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
