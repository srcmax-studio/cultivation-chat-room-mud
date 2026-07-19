import { AuthenticationService } from "../application/auth/AuthenticationService.js";
import { registerAllCommands } from "../application/commands/registerAllCommands.js";
import { AcademyService } from "../application/academy/AcademyService.js";
import { CultivationService } from "../application/cultivation/CultivationService.js";
import { LedgerService } from "../application/economy/LedgerService.js";
import { InventoryService } from "../application/inventory/InventoryService.js";
import { QuestService } from "../application/quest/QuestService.js";
import { WorldService } from "../application/world/WorldService.js";
import { RoomGateActivationReconciler } from "../application/world/RoomGateActivationReconciler.js";
import { CommandExecutor } from "../command/CommandExecutor.js";
import { CommandRegistry } from "../command/CommandRegistry.js";
import { Database } from "../infrastructure/database/Database.js";
import { DatabaseClock } from "../infrastructure/database/DatabaseClock.js";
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
import { ContentRolloutRuntime } from "../application/operations/ContentRolloutRuntime.js";
import { ContentReleaseService } from "../application/operations/ContentReleaseService.js";
import { OperationsCalendarService } from "../application/operations/OperationsCalendarService.js";
import { RiskControlService } from "../application/operations/RiskControlService.js";
import { createContentCatalogRouter } from "../content/runtime/ContentCatalogRouter.js";
import { SeasonService } from "../application/season/SeasonService.js";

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
  private readonly operationsCalendar: OperationsCalendarService;
  private readonly contentRelease: ContentReleaseService;
  private readonly riskControl: RiskControlService;
  private readonly seasons: SeasonService;
  private operationsTimer: ReturnType<typeof setInterval> | undefined;
  private operationsReconcileRunning = false;
  private started = false;

  constructor() {
    const serverId = this.config.operations.serverId ?? "local";
    const rolloutRuntime = new ContentRolloutRuntime(
      this.database,
      this.contentManager,
      serverId,
      this.logger,
    );
    const gameplayCatalog = createContentCatalogRouter(
      this.catalog,
      () => rolloutRuntime.currentCatalog(),
    );
    const ledger = new LedgerService();
    const inventory = new InventoryService(gameplayCatalog);
    const equipment = new EquipmentService(gameplayCatalog, inventory);
    const authentication = new AuthenticationService(
      this.database,
      ledger,
      gameplayCatalog,
    );
    const playerSessions = new PlayerSessionService(
      this.database,
      this.config.security.playerSessionDays ?? 30,
    );
    const registry = new CommandRegistry();
    const commandMetrics = new CommandMetrics();
    const databaseClock = new DatabaseClock(this.database.sequelize);
    const quests = new QuestService(
      gameplayCatalog,
      ledger,
      inventory,
      databaseClock,
      this.config.timeZone,
    );
    const world = new WorldService(gameplayCatalog, quests, inventory, this.config.timeZone);
    const roomGateReconciler = new RoomGateActivationReconciler(inventory);
    this.contentManager.setStateReconciler((candidate, context, transaction) =>
      roomGateReconciler.reconcile(candidate, context, transaction));
    const caves = new CaveService(gameplayCatalog, ledger);
    const cultivation = new CultivationService(
      gameplayCatalog,
      world,
      quests,
      equipment,
      caves,
    );
    const academy = new AcademyService(gameplayCatalog);
    const connections = new ConnectionRegistry();
    const targets = new TargetResolver();
    const admin = new AdminService(this.database, ledger, targets);
    this.seasons = new SeasonService(
      gameplayCatalog,
      this.database,
      ledger,
      inventory,
      admin,
      databaseClock,
      quests,
    );
    const discordBindings = new DiscordBindingService();
    const progression = new ProgressionService(gameplayCatalog, ledger, inventory);
    const abilities = new AbilityService(gameplayCatalog, progression);
    const crafting = new CraftingService(gameplayCatalog, inventory, quests);
    const loot = new LootService(gameplayCatalog, inventory);
    const gathering = new GatheringService(gameplayCatalog, inventory, loot, quests);
    const professions = new ProfessionService(gameplayCatalog);
    const productionOrders = new ProductionOrderService(
      gameplayCatalog,
      inventory,
      ledger,
      this.config.timeZone,
      quests,
    );
    const shop = new ShopEconomyService(gameplayCatalog);
    const events = new EventService(gameplayCatalog, ledger, inventory, this.config.timeZone);
    const organizations = new OrganizationService(gameplayCatalog, ledger, inventory, targets);
    const parties = new PartyService(gameplayCatalog, targets);
    const raids = new RaidService(
      gameplayCatalog,
      inventory,
      parties,
      organizations,
      quests,
    );
    const multiplayerWorld = new MultiplayerWorldService(
      gameplayCatalog,
      organizations,
      quests,
    );
    const trade = new TradeService(gameplayCatalog, inventory, ledger, targets);
    const tribulation = new TribulationService(gameplayCatalog, inventory);
    const combat = new CombatService(
      gameplayCatalog,
      targets,
      equipment,
      this.seasons,
      quests,
    );
    registerAllCommands(registry, {
      core: {
        config: this.config,
        ledger,
        inventory,
        catalog: gameplayCatalog,
        shop,
      },
      m2: {
        world,
        cultivation,
        quests,
        academy,
        catalog: gameplayCatalog,
        equipment,
        inventory,
      },
      m3: {
        chat: new ChatService(gameplayCatalog, connections, targets),
        social: new SocialService(targets),
        transfer: new PlayerTransferService(ledger, targets),
        moderation: new ModerationService(targets),
        targets,
        groupResources: new GroupResourceService(
          gameplayCatalog,
          inventory,
          ledger,
          databaseClock,
        ),
      },
      m4: {
        combat,
        expedition: new ExpeditionService(
          gameplayCatalog,
          inventory,
          combat,
          quests,
        ),
        leaderboard: new LeaderboardService(gameplayCatalog, this.seasons),
        season: this.seasons,
        company: new CompanyService(gameplayCatalog, ledger, targets),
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
    const executor = new CommandExecutor(
      registry,
      this.database,
      this.logger,
      commandMetrics,
      rolloutRuntime,
    );
    const adminAuth = new AdminAuthService(this.config.api);
    this.operationsCalendar = new OperationsCalendarService(
      this.database,
      gameplayCatalog,
      this.contentManager,
      events,
      admin,
      serverId,
      this.logger,
    );
    this.contentRelease = new ContentReleaseService(
      this.database,
      this.contentManager,
      rolloutRuntime,
      admin,
      serverId,
      this.config.operations.stagingDatabase ?? `${this.config.database.database}_staging`,
      this.logger,
    );
    this.riskControl = new RiskControlService(
      this.database,
      targets,
      admin,
      this.config.security.riskHashSalt ?? "local-risk-hash-salt-change-me",
    );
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
        this.operationsCalendar,
        this.contentRelease,
        this.riskControl,
        this.seasons,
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
        operationalMetrics: async () => [
          ...await this.contentRelease.prometheusLines(),
          ...await this.riskControl.prometheusLines(),
          ...await this.seasons.prometheusLines(),
        ],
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
    await this.seasons.initialize();
    await this.contentRelease.reconcile();
    await this.operationsCalendar.reconcile();
    await this.riskControl.expireCases();
    this.logger.info("数据库连接和迁移完成。");
    try {
      await this.gateways.listen();
      this.started = true;
      await this.operations.listen();
      this.startOperationsScheduler();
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
    if (this.operationsTimer) clearInterval(this.operationsTimer);
    this.operationsTimer = undefined;
    await this.operations.close();
    await this.gateways.close();
    await this.database.close();
    this.logger.info("服务已停止。");
  }

  private startOperationsScheduler(): void {
    if (this.operationsTimer) return;
    const interval = this.config.operations.schedulerIntervalMs ?? 15_000;
    this.operationsTimer = setInterval(() => {
      if (this.operationsReconcileRunning) return;
      this.operationsReconcileRunning = true;
      void Promise.all([
        this.contentRelease.reconcile(),
        this.operationsCalendar.reconcile(),
        this.riskControl.expireCases(),
      ]).catch(error => {
        this.logger.error("运营状态协调失败。", error);
      }).finally(() => {
        this.operationsReconcileRunning = false;
      });
    }, interval);
    this.operationsTimer.unref();
  }
}
