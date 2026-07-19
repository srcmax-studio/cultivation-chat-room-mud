import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthenticationService } from "../../src/application/auth/AuthenticationService.js";
import { LedgerService } from "../../src/application/economy/LedgerService.js";
import type { AppConfig } from "../../src/bootstrap/config.js";
import { Database } from "../../src/infrastructure/database/Database.js";
import { DatabaseClock } from "../../src/infrastructure/database/DatabaseClock.js";
import { LedgerEntry } from "../../src/infrastructure/database/models/LedgerEntry.js";
import { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { InventoryService } from "../../src/application/inventory/InventoryService.js";
import { QuestService } from "../../src/application/quest/QuestService.js";
import { WorldService } from "../../src/application/world/WorldService.js";
import { RoomGateActivationReconciler } from "../../src/application/world/RoomGateActivationReconciler.js";
import { CultivationService } from "../../src/application/cultivation/CultivationService.js";
import { AcademyService } from "../../src/application/academy/AcademyService.js";
import { QuestInstance } from "../../src/infrastructure/database/models/QuestInstance.js";
import { QuestPeriod } from "../../src/infrastructure/database/models/QuestPeriod.js";
import { CultivationRecord } from "../../src/infrastructure/database/models/CultivationRecord.js";
import { RetreatInstance } from "../../src/infrastructure/database/models/RetreatInstance.js";
import { CharacterCultivation } from "../../src/infrastructure/database/models/CharacterCultivation.js";
import { TargetResolver } from "../../src/application/social/TargetResolver.js";
import { SocialService } from "../../src/application/social/SocialService.js";
import { PlayerTransferService } from "../../src/application/social/PlayerTransferService.js";
import { ChatService } from "../../src/application/social/ChatService.js";
import type { LiveMessagePublisher } from "../../src/application/social/LiveMessagePublisher.js";
import { ChatMessage } from "../../src/infrastructure/database/models/ChatMessage.js";
import { ContractRecord } from "../../src/infrastructure/database/models/ContractRecord.js";
import { GroupMember } from "../../src/infrastructure/database/models/GroupMember.js";
import { GroupTaskClaim } from "../../src/infrastructure/database/models/GroupTaskClaim.js";
import { PlayerGroup } from "../../src/infrastructure/database/models/PlayerGroup.js";
import { CombatService } from "../../src/application/combat/CombatService.js";
import { ExpeditionService } from "../../src/application/expedition/ExpeditionService.js";
import { CompanyService } from "../../src/application/company/CompanyService.js";
import { CharacterProfile } from "../../src/infrastructure/database/models/CharacterProfile.js";
import { ExpeditionInstance } from "../../src/infrastructure/database/models/ExpeditionInstance.js";
import { CombatInstance } from "../../src/infrastructure/database/models/CombatInstance.js";
import { CompanyOrder } from "../../src/infrastructure/database/models/CompanyOrder.js";
import { CompanyInvestment } from "../../src/infrastructure/database/models/CompanyInvestment.js";
import { EquipmentService } from "../../src/application/inventory/EquipmentService.js";
import { CharacterEquipment } from "../../src/infrastructure/database/models/CharacterEquipment.js";
import { CharacterMartialArt } from "../../src/infrastructure/database/models/CharacterMartialArt.js";
import { CharacterTechnique } from "../../src/infrastructure/database/models/CharacterTechnique.js";
import { Character } from "../../src/infrastructure/database/models/Character.js";
import { BreakthroughInstance } from "../../src/infrastructure/database/models/BreakthroughInstance.js";
import { ExpeditionParticipant } from "../../src/infrastructure/database/models/ExpeditionParticipant.js";
import { CompanyRecord } from "../../src/infrastructure/database/models/CompanyRecord.js";
import { CompanyMember } from "../../src/infrastructure/database/models/CompanyMember.js";
import { LedgerTransaction } from "../../src/infrastructure/database/models/LedgerTransaction.js";
import { CommandRegistry } from "../../src/command/CommandRegistry.js";
import { CommandExecutor } from "../../src/command/CommandExecutor.js";
import { registerCoreCommands } from "../../src/application/commands/registerCoreCommands.js";
import type { Session } from "../../src/session/Session.js";
import { ContentCatalog } from "../../src/content/catalog/ContentCatalog.js";
import { LeaderboardService } from "../../src/application/ranking/LeaderboardService.js";
import { ProgressionService } from "../../src/application/progression/ProgressionService.js";
import { CraftingService } from "../../src/application/crafting/CraftingService.js";
import { EventService } from "../../src/application/events/EventService.js";
import { OrganizationService } from "../../src/application/organization/OrganizationService.js";
import { TradeService } from "../../src/application/economy/TradeService.js";
import { TribulationService } from "../../src/application/cultivation/TribulationService.js";
import { ContentManager } from "../../src/content/runtime/ContentManager.js";
import {
  CURRENCIES,
  WalletAccount,
} from "../../src/infrastructure/database/models/WalletAccount.js";
import {
  CharacterProgress,
  ContentPackInstallation,
  ContentPackVersion,
  CraftingJob,
  ItemInstance,
  MailMessage,
  MentorRelation,
  WorldEventInstance,
} from "../../src/infrastructure/database/models/V1Models.js";
import { createHash } from "node:crypto";
import { DiscordBindingService } from "../../src/application/integrations/DiscordBindingService.js";
import { InternalGameService } from "../../src/application/integrations/InternalGameService.js";
import { AbilityService } from "../../src/application/cultivation/AbilityService.js";
import { CaveService } from "../../src/application/cultivation/CaveService.js";
import { PlayerSessionService } from "../../src/application/auth/PlayerSessionService.js";
import { PlayerSession } from "../../src/infrastructure/database/models/PlayerSession.js";
import { LootService } from "../../src/application/loot/LootService.js";
import { GatheringService } from "../../src/application/gathering/GatheringService.js";
import { ProductionOrderService } from "../../src/application/crafting/ProductionOrderService.js";
import { PartyService } from "../../src/application/party/PartyService.js";
import { RaidService } from "../../src/application/raid/RaidService.js";
import { MultiplayerWorldService } from "../../src/application/multiplayer/MultiplayerWorldService.js";
import {
  GatheringJob,
  LootPityCounter,
  LootRoll,
  ProductionOrderClaim,
} from "../../src/infrastructure/database/models/V12Models.js";
import {
  MultiplayerWorldAction,
  MultiplayerWorldInstance,
  MultiplayerWorldParticipant,
  PartyInstance,
  PartyMemberV13,
  RaidAction,
  RaidParticipant,
  RaidRun,
  SectApplication,
  SectAuditLog,
  SectDiplomacy,
  SectQueueJob,
  SectTaskProgress,
} from "../../src/infrastructure/database/models/V13Models.js";
import {
  deterministicBps,
  deterministicSeed,
} from "../../src/domain/random/DeterministicRandom.js";
import { RankedProfile } from "../../src/infrastructure/database/models/RankedProfile.js";
import { ServerHistory } from "../../src/infrastructure/database/models/ServerHistory.js";
import {
  SeasonCompensation,
  SeasonRuntimeState,
  SeasonSettlement,
  SeasonSwitchRecord,
} from "../../src/infrastructure/database/models/V15Models.js";
import { AdminAuthService } from "../../src/application/admin/AdminAuthService.js";
import { AdminService } from "../../src/application/admin/AdminService.js";
import { SeasonService } from "../../src/application/season/SeasonService.js";
import { ModerationService } from "../../src/application/social/ModerationService.js";
import { GroupResourceService } from "../../src/application/social/GroupResourceService.js";
import { Account } from "../../src/infrastructure/database/models/Account.js";
import { PlayerReport } from "../../src/infrastructure/database/models/PlayerReport.js";
import { ModerationAppeal } from "../../src/infrastructure/database/models/ModerationAppeal.js";
import { ModerationAction } from "../../src/infrastructure/database/models/ModerationAction.js";
import {
  DiscordBindingAudit,
  DiscordBindingCode,
  InternalApiRequest,
  CharacterCave,
  CaveOperation,
  AdminUser,
  AuctionOrder,
  PlayerTradeOffer,
  Organization,
  OrganizationMember,
} from "../../src/infrastructure/database/models/V1Models.js";

const enabled = Boolean(process.env.TEST_DB_NAME);

describe.skipIf(!enabled)("reborn database integration", { timeout: 30_000 }, () => {
  let database: Database;
  let ledger: LedgerService;
  let authentication: AuthenticationService;
  let quests: QuestService;
  let world: WorldService;
  let cultivation: CultivationService;
  let academy: AcademyService;
  let social: SocialService;
  let playerTransfer: PlayerTransferService;
  let chat: ChatService;
  let combat: CombatService;
  let expedition: ExpeditionService;
  let company: CompanyService;
  let equipment: EquipmentService;
  let config: AppConfig;
  let catalog: ContentCatalog;
  let inventory: InventoryService;
  let progression: ProgressionService;
  let crafting: CraftingService;
  let events: EventService;
  let organizations: OrganizationService;
  let trade: TradeService;
  let tribulation: TribulationService;
  let abilities: AbilityService;
  let caves: CaveService;
  let targets: TargetResolver;
  let moderation: ModerationService;
  let groupResources: GroupResourceService;
  let admin: AdminService;
  let seasons: SeasonService;
  let loot: LootService;
  let gathering: GatheringService;
  let productionOrders: ProductionOrderService;
  let parties: PartyService;
  let raids: RaidService;
  let multiplayerWorld: MultiplayerWorldService;

  beforeAll(async () => {
    config = {
      environment: "test",
      timeZone: "Asia/Shanghai",
      contentDirectory: "content",
      database: {
        host: process.env.TEST_DB_HOST ?? "127.0.0.1",
        port: Number(process.env.TEST_DB_PORT ?? 3306),
        database: process.env.TEST_DB_NAME!,
        username: process.env.TEST_DB_USER ?? "root",
        password: process.env.TEST_DB_PASSWORD ?? "",
        logging: false,
      },
      websocket: {
        host: "127.0.0.1",
        port: 3001,
        path: "/game",
        allowedOrigins: [],
        trustedProxies: [],
        maxMessageBytes: 8192,
        maxCommandBytes: 4096,
        commandsPerWindow: 12,
        rateLimitWindowMs: 10_000,
        idleTimeoutMs: 30_000,
        loginTimeoutMs: 10_000,
        maxConnections: 20,
        maxConnectionsPerIp: 10,
        maxPendingOutputBytes: 64 * 1024,
      },
      telnet: {
        enabled: true,
        host: "127.0.0.1",
        port: 3000,
        ansi: false,
        maxLineBytes: 4096,
        commandsPerWindow: 12,
        rateLimitWindowMs: 10_000,
        idleTimeoutMs: 30_000,
        loginTimeoutMs: 10_000,
        maxConnections: 20,
        maxConnectionsPerIp: 10,
        maxPendingOutputBytes: 64 * 1024,
      },
      api: {
        enabled: false,
        host: "127.0.0.1",
        port: 3003,
        allowedOrigins: [],
        trustedProxies: [],
        maxBodyBytes: 1024 * 1024,
        serviceToken: "",
        bootstrapUsername: "",
        bootstrapPassword: "",
        adminSessionHours: 12,
      },
      security: {
        authenticationAttemptsPerWindow: 10,
        authenticationWindowMs: 15 * 60 * 1000,
        registrationsPerIpPerDay: 5,
      },
      operations: { host: "127.0.0.1", port: 3002 },
    };
    database = new Database(config, new AppLogger({ test: "integration" }));
    await database.connect();
    ledger = new LedgerService();
    catalog = new ContentLoader().load(config.contentDirectory);
    inventory = new InventoryService(catalog);
    equipment = new EquipmentService(catalog, inventory);
    authentication = new AuthenticationService(database, ledger, catalog);
    const databaseClock = new DatabaseClock(database.sequelize);
    quests = new QuestService(catalog, ledger, inventory, databaseClock, config.timeZone);
    world = new WorldService(catalog, quests, inventory, config.timeZone);
    caves = new CaveService(catalog, ledger);
    cultivation = new CultivationService(catalog, world, quests, equipment, caves);
    academy = new AcademyService(catalog);
    targets = new TargetResolver();
    admin = new AdminService(database, ledger, targets);
    seasons = new SeasonService(
      catalog,
      database,
      ledger,
      inventory,
      admin,
      databaseClock,
      quests,
    );
    social = new SocialService(targets);
    playerTransfer = new PlayerTransferService(ledger, targets);
    const live: LiveMessagePublisher = {
      onlineCharacterIds: () => [],
      publish: () => undefined,
    };
    chat = new ChatService(catalog, live, targets);
    combat = new CombatService(catalog, targets, equipment, seasons, quests);
    expedition = new ExpeditionService(catalog, inventory, combat, quests);
    company = new CompanyService(catalog, ledger, targets);
    progression = new ProgressionService(catalog, ledger, inventory);
    abilities = new AbilityService(catalog, progression);
    crafting = new CraftingService(catalog, inventory, quests);
    loot = new LootService(catalog, inventory);
    gathering = new GatheringService(catalog, inventory, loot, quests);
    productionOrders = new ProductionOrderService(
      catalog,
      inventory,
      ledger,
      config.timeZone,
      quests,
    );
    events = new EventService(catalog, ledger, inventory, config.timeZone);
    organizations = new OrganizationService(catalog, ledger, inventory, targets);
    parties = new PartyService(catalog, targets);
    raids = new RaidService(
      catalog,
      inventory,
      parties,
      organizations,
      quests,
    );
    multiplayerWorld = new MultiplayerWorldService(
      catalog,
      organizations,
      quests,
    );
    trade = new TradeService(catalog, inventory, ledger, targets);
    tribulation = new TribulationService(catalog, inventory);
    moderation = new ModerationService(targets);
    groupResources = new GroupResourceService(
      catalog,
      inventory,
      ledger,
      databaseClock,
    );
  });

  beforeEach(async () => {
    const tables = [
      "season_compensations",
      "season_settlements",
      "season_runtime_states",
      "season_switches",
      "multiplayer_world_actions",
      "multiplayer_world_participants",
      "multiplayer_world_instances",
      "raid_actions",
      "raid_participants",
      "raid_runs",
      "party_members_v13",
      "party_instances",
      "sect_task_progress",
      "sect_diplomacy",
      "sect_queue_jobs",
      "sect_warehouse_entries",
      "sect_audit_logs",
      "sect_applications",
      "production_order_claims",
      "loot_pity_counters",
      "loot_rolls",
      "gathering_jobs",
      "cave_operations",
      "character_caves",
      "internal_api_requests",
      "discord_binding_audits",
      "content_pack_versions",
      "content_pack_installations",
      "admin_audit_logs",
      "admin_sessions",
      "admin_users",
      "discord_bindings",
      "discord_binding_codes",
      "auction_orders",
      "player_trade_offers",
      "mentor_relations",
      "organization_members",
      "organizations",
      "world_event_instances",
      "crafting_jobs",
      "item_instances",
      "mail_messages",
      "character_progress",
      "expedition_participants",
      "character_equipment",
      "character_martial_arts",
      "company_orders",
      "company_investments",
      "company_members",
      "companies",
      "server_history",
      "expedition_instances",
      "ranked_profiles",
      "combat_instances",
      "moderation_appeals",
      "moderation_actions",
      "player_reports",
      "group_task_claims",
      "group_members",
      "player_groups",
      "contracts",
      "social_relations",
      "chat_messages",
      "academy_enrollments",
      "quest_instances",
      "quest_periods",
      "retreat_instances",
      "breakthrough_instances",
      "cultivation_records",
      "character_techniques",
      "character_cultivations",
      "character_profiles",
      "ledger_entries",
      "ledger_transactions",
      "audit_logs",
      "player_sessions",
      "sessions",
      "wallet_accounts",
      "characters",
      "accounts",
    ];
    await database.sequelize.transaction(async transaction => {
      await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 0", { transaction });
      try {
        for (const table of tables) {
          await database.sequelize.query(`DELETE FROM \`${table}\``, { transaction });
        }
        await WalletAccount.bulkCreate(CURRENCIES.map(currency => ({
          ownerType: "SYSTEM" as const,
          ownerId: "SYSTEM_TREASURY",
          currency,
          balance: "0",
          allowNegative: true,
        })), { transaction });
      } finally {
        await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 1", { transaction });
      }
    });
  });

  afterAll(async () => {
    await database.close();
  });

  it("注册后可以用恢复密钥取得同一角色", async () => {
    const registered = await authentication.register(
      "test_account",
      "测试道友",
    );
    const identity = await authentication.authenticate(
      "test_account",
      registered.recoverySecret,
    );
    expect(identity.characterId).toBe(registered.character.id);
    expect(identity.publicId).toBe(registered.character.publicId);
    expect(identity.role).toBe("PLAYER");
  });

  it("浏览器会话令牌以哈希保存、恢复时轮换并可撤销", async () => {
    const registered = await authentication.register("session_account", "会话道友");
    const identity = await authentication.authenticate(
      "session_account",
      registered.recoverySecret,
    );
    const sessions = new PlayerSessionService(database, 7);
    const issued = await sessions.issue(identity, "集成浏览器", "127.0.0.1:1234");
    const stored = await PlayerSession.findByPk(issued.sessionId);
    expect(stored?.tokenHash).not.toBe(issued.sessionToken);
    expect(stored?.tokenHash).toMatch(/^[a-f0-9]{64}$/u);

    const resumed = await sessions.resume(
      issued.sessionToken,
      "集成浏览器",
      "127.0.0.1:5678",
    );
    expect(resumed.identity.characterId).toBe(registered.character.id);
    expect(resumed.session.sessionToken).not.toBe(issued.sessionToken);
    expect((await PlayerSession.findByPk(issued.sessionId))?.revokeReason).toBe("ROTATED");
    expect(await sessions.list(registered.account.id)).toEqual([
      expect.objectContaining({ id: resumed.session.sessionId }),
    ]);

    expect(await sessions.revoke(
      registered.account.id,
      resumed.session.sessionId,
    )).toBe(true);
    await expect(sessions.resume(
      resumed.session.sessionToken,
      "集成浏览器",
      "127.0.0.1:9999",
    )).rejects.toThrow(/过期或被撤销/u);
    await expect(authentication.authenticate(
      "session_account",
      registered.recoverySecret,
    )).resolves.toMatchObject({ characterId: registered.character.id });
  });

  it("空排行榜和空历史返回可读提示", async () => {
    expect(await new LeaderboardService(catalog).list("rank")).toEqual([
      "暂无论道排行记录。",
    ]);
    expect(await new LeaderboardService(catalog).list("realm")).toEqual([
      "暂无境界排行记录。",
    ]);
    expect(await new LeaderboardService(catalog).list("quest")).toEqual([
      "暂无任务排行记录。",
    ]);
    expect(await new LeaderboardService(catalog).list("expedition")).toEqual([
      "暂无秘境排行记录。",
    ]);
    expect(await new LeaderboardService(catalog).history()).toEqual([
      "暂无服务器历史记录。",
    ]);
  });

  it("账本转账守恒并按 requestId 幂等", async () => {
    const registered = await authentication.register("ledger_user", "账本道友");
    const first = await database.transaction(async (transaction) => {
      const player = await ledger.getCharacterWallet(
        registered.character.id,
        "MUNDANE",
        transaction,
      );
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      return ledger.transfer(
        {
          fromAccountId: system.id,
          toAccountId: player!.id,
          currency: "MUNDANE",
          amount: 200_000n,
          reason: "INTEGRATION_TEST",
          requestId: "integration-request-id",
        },
        transaction,
      );
    });
    const duplicate = await database.transaction(async (transaction) => {
      const player = await ledger.getCharacterWallet(
        registered.character.id,
        "MUNDANE",
        transaction,
      );
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      return ledger.transfer(
        {
          fromAccountId: system.id,
          toAccountId: player!.id,
          currency: "MUNDANE",
          amount: 200_000n,
          reason: "INTEGRATION_TEST",
          requestId: "integration-request-id",
        },
        transaction,
      );
    });

    expect(first.toBalance).toBe(200_000n);
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.toBalance).toBe(200_000n);
    const entries = await LedgerEntry.findAll();
    expect(entries).toHaveLength(2);
    expect(entries.reduce((sum, entry) => sum + BigInt(entry.amount), 0n)).toBe(
      0n,
    );
  });

  it("拒绝同一钱包向自身转账", async () => {
    const registered = await authentication.register("same_wallet", "自转道友");
    await expect(
      database.transaction(async (transaction) => {
        const player = await ledger.getCharacterWallet(
          registered.character.id,
          "MUNDANE",
          transaction,
        );
        return ledger.transfer(
          {
            fromAccountId: player!.id,
            toAccountId: player!.id,
            currency: "MUNDANE",
            amount: 1n,
            reason: "INVALID_SELF_TRANSFER",
            requestId: "same-wallet-request",
          },
          transaction,
        );
      }),
    ).rejects.toMatchObject({ code: "SAME_ACCOUNT" });
  });

  it("两个独立执行器并发签到和购买仍保持幂等", async () => {
    const registered = await authentication.register(
      "concurrent_command",
      "并发道友",
    );
    const registry = new CommandRegistry();
    registerCoreCommands(registry, { config, ledger, inventory, catalog });
    const logger = new AppLogger({ test: "concurrent-command" });
    const leftExecutor = new CommandExecutor(registry, database, logger);
    const rightExecutor = new CommandExecutor(registry, database, logger);
    const session: Session = {
      id: "concurrent-session",
      accountId: registered.account.id,
      characterId: registered.character.id,
      characterName: registered.character.name,
      publicId: registered.character.publicId,
      role: registered.account.role,
      connection: {
        id: "concurrent-connection",
        channel: "websocket",
        remoteIp: "127.0.0.1",
        remoteAddress: "integration",
        sendText: () => undefined,
        sendResult: () => undefined,
        close: () => undefined,
      },
    };

    const signResults = await Promise.all([
      leftExecutor.execute(session, "sign"),
      rightExecutor.execute(session, "sign"),
    ]);
    expect(signResults.map((result) => result?.lines.join(" ")).join(" ")).toContain(
      "今天已经签到过",
    );
    expect(
      await LedgerTransaction.count({ where: { reason: "DAILY_SIGN_IN" } }),
    ).toBe(1);

    await Promise.all([
      leftExecutor.execute(session, "buy cloud_rice"),
      rightExecutor.execute(session, "buy cloud_rice"),
    ]);
    const character = await Character.findByPk(registered.character.id);
    expect(
      inventory.list(character!).find((line) => line.itemId === "cloud_rice")
        ?.quantity,
    ).toBe(2);
    expect(
      await ledger.getCharacterWallet(registered.character.id, "MUNDANE"),
    ).toMatchObject({ balance: "196400" });
  });

  it("双方同时反向转账时锁顺序稳定且账本守恒", async () => {
    const left = await authentication.register("concurrent_left", "左行道友");
    const right = await authentication.register("concurrent_right", "右行道友");
    for (const [registered, requestId] of [
      [left, "concurrent-grant-left"],
      [right, "concurrent-grant-right"],
    ] as const) {
      await database.transaction(async (transaction) => {
        const system = await ledger.getSystemWallet("MUNDANE", transaction);
        const wallet = await ledger.getCharacterWallet(
          registered.character.id,
          "MUNDANE",
          transaction,
        );
        await ledger.transfer(
          {
            fromAccountId: system.id,
            toAccountId: wallet!.id,
            currency: "MUNDANE",
            amount: 10_000n,
            reason: "CONCURRENT_GRANT",
            requestId,
          },
          transaction,
        );
      });
    }

    await Promise.all([
      database.transaction((transaction) =>
        playerTransfer.transfer(
          left.character.id,
          right.character.publicId,
          "1000",
          "MUNDANE",
          "concurrent-left-to-right",
          transaction,
        ),
      ),
      database.transaction((transaction) =>
        playerTransfer.transfer(
          right.character.id,
          left.character.publicId,
          "1000",
          "MUNDANE",
          "concurrent-right-to-left",
          transaction,
        ),
      ),
    ]);

    expect(
      await ledger.getCharacterWallet(left.character.id, "MUNDANE"),
    ).toMatchObject({ balance: "10000" });
    expect(
      await ledger.getCharacterWallet(right.character.id, "MUNDANE"),
    ).toMatchObject({ balance: "10000" });
    expect(
      (await LedgerEntry.findAll()).reduce(
        (sum, entry) => sum + BigInt(entry.amount),
        0n,
      ),
    ).toBe(0n);
  });

  it("公司创建资金不足时回滚公司、成员与投资记录", async () => {
    const registered = await authentication.register(
      "company_rollback",
      "回滚道友",
    );
    await expect(
      database.transaction((transaction) =>
        company.create(
          registered.character.id,
          "应回滚灵业",
          "spirit_logistics",
          "company-rollback",
          transaction,
        ),
      ),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
    expect(await CompanyRecord.count()).toBe(0);
    expect(await CompanyMember.count()).toBe(0);
    expect(await CompanyInvestment.count()).toBe(0);
  });

  it("持久化完成探索、任务、修炼与书院闭环", async () => {
    const registered = await authentication.register("m2_player", "云舟");
    const characterId = registered.character.id;
    await database.transaction(async (transaction) => {
      await quests.accept(
        characterId,
        "newcomer_path",
        "city_square",
        transaction,
      );
      await world.move(characterId, "north", transaction);
      await world.talk(characterId, "registrar", transaction);
      await cultivation.practice(characterId, "basic_breathing", transaction);
      await cultivation.meditate(characterId, 5, transaction);
      await quests.submit(
        characterId,
        "newcomer_path",
        "m2-integration",
        transaction,
      );
      await academy.enroll(characterId, transaction);
      await academy.study(characterId, "cultivation_safety", transaction);
    });

    expect(
      await QuestInstance.findOne({
        where: { characterId, questId: "newcomer_path" },
      }),
    ).toMatchObject({ status: "COMPLETED" });
    expect(
      await CultivationRecord.count({
        where: { characterId, type: "MEDITATION" },
      }),
    ).toBe(1);
    expect(await CharacterCultivation.findByPk(characterId)).toMatchObject({
      cultivation: "65",
      primaryPath: "MAGIC",
      activeTechniqueId: "basic_breathing",
    });
    expect(await academy.status(characterId)).toContain("1/7");
  });

  it("装备、功法和武技的实际效果会持久化并进入战斗快照", async () => {
    const left = await authentication.register("build_left", "配装道友");
    const right = await authentication.register("build_right", "木人道友");
    await database.transaction(async (transaction) => {
      const character = await Character.findByPk(left.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const catalog = new ContentLoader().load("content");
      const inventory = new InventoryService(catalog);
      inventory.add(character!, catalog.findItem("cloudwood_sword")!, 1);
      await character!.save({ transaction });
      await equipment.equip(left.character.id, "cloudwood_sword", transaction);
      await cultivation.practice(
        left.character.id,
        "cloudstep_breathing",
        transaction,
      );
      await cultivation.learnMartialArt(
        left.character.id,
        "cloud_palm",
        transaction,
      );
      await cultivation.setMartialArt(
        left.character.id,
        "cloud_palm",
        transaction,
      );
      await combat.challenge(
        left.character.id,
        right.character.publicId,
        "FRIENDLY_DUEL",
        transaction,
      );
      await combat.respond(right.character.id, true, undefined, transaction);
    });
    expect(await CharacterEquipment.count()).toBe(1);
    expect(await CharacterMartialArt.count()).toBe(1);
    const fight = await CombatInstance.findOne({
      where: { challengerId: left.character.id, status: "COMPLETED" },
    });
    expect(fight?.snapshotData).toContain("拨云掌");
    expect(fight?.snapshotData).toContain('"attack":30');
    expect(fight?.roundLogData).toContain("灵力-3");
  });

  it("突破成败两条分支均使用内容包文案并持久化结果", async () => {
    const catalog = new ContentLoader().load("content");
    const event = catalog.findBreakthroughEvent("mortal", "breath");
    expect(event).toBeDefined();

    const resolveAtChance = async (
      accountName: string,
      characterName: string,
      chance: number,
    ): Promise<string> => {
      const registered = await authentication.register(accountName, characterName);
      return database.transaction(async (transaction) => {
        const state = await CharacterCultivation.findByPk(
          registered.character.id,
          { transaction, lock: transaction.LOCK.UPDATE },
        );
        const realm = catalog.getRealm(state!.realmId)!;
        state!.cultivation = realm.breakthrough!.cultivation;
        state!.mind = realm.breakthrough!.mind;
        state!.body = realm.breakthrough!.body;
        await state!.save({ transaction });
        await cultivation.prepareBreakthrough(
          registered.character.id,
          transaction,
        );
        const instance = await BreakthroughInstance.findOne({
          where: {
            characterId: registered.character.id,
            status: "PREPARED",
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        const snapshot = JSON.parse(instance!.snapshotData) as Record<
          string,
          unknown
        >;
        snapshot.chance = chance;
        instance!.snapshotData = JSON.stringify(snapshot);
        await instance!.save({ transaction });
        return cultivation.startBreakthrough(
          registered.character.id,
          transaction,
        );
      });
    };

    const successText = await resolveAtChance(
      "breakthrough_success",
      "稳息道友",
      1,
    );
    const failureText = await resolveAtChance(
      "breakthrough_failure",
      "岔气道友",
      0,
    );

    expect(successText).toContain(event!.successText);
    expect(failureText).toContain(event!.failureText);
    expect(
      await BreakthroughInstance.count({ where: { status: "SUCCEEDED" } }),
    ).toBe(1);
    expect(
      await BreakthroughInstance.count({ where: { status: "FAILED" } }),
    ).toBe(1);
  });

  it("炼虚可通过内容包突破节点自然进入合道", async () => {
    const registered = await authentication.register(
      "void_breakthrough",
      "叩问天门道友",
    );
    const requirement = catalog.getRealm("void_refining")!.breakthrough!;
    const event = catalog.findBreakthroughEvent(
      "void_refining",
      "dao_integration",
    )!;

    const preparedText = await database.transaction(async (transaction) => {
      const state = await CharacterCultivation.findByPk(
        registered.character.id,
        { transaction, lock: transaction.LOCK.UPDATE },
      );
      state!.realmId = "void_refining";
      state!.cultivation = requirement.cultivation;
      state!.mind = requirement.mind;
      state!.body = requirement.body;
      await state!.save({ transaction });
      return cultivation.prepareBreakthrough(
        registered.character.id,
        transaction,
      );
    });
    expect(preparedText).toContain("炼虚 → 合道");

    const instance = await BreakthroughInstance.findOne({
      where: {
        characterId: registered.character.id,
        status: "PREPARED",
      },
    });
    expect(instance).toMatchObject({
      fromRealmId: "void_refining",
      toRealmId: "dao_integration",
    });
    const snapshot = JSON.parse(instance!.snapshotData) as Record<
      string,
      unknown
    >;
    expect(snapshot.eventId).toBe(event.id);
    snapshot.chance = 1;
    instance!.snapshotData = JSON.stringify(snapshot);
    await instance!.save();

    const result = await database.transaction((transaction) =>
      cultivation.startBreakthrough(registered.character.id, transaction),
    );
    expect(result).toBe(event.successText);
    expect(
      await CharacterCultivation.findByPk(registered.character.id),
    ).toMatchObject({ realmId: "dao_integration", stage: 0 });
    expect(await BreakthroughInstance.findByPk(instance!.id)).toMatchObject({
      status: "SUCCEEDED",
    });
  });

  it("持久化完成 M3 转账、好友、结契、群组和私聊闭环", async () => {
    const left = await authentication.register("social_left", "甲道友");
    const right = await authentication.register("social_right", "乙道友");
    await database.transaction(async (transaction) => {
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      const wallet = await ledger.getCharacterWallet(
        left.character.id,
        "MUNDANE",
        transaction,
      );
      await ledger.transfer(
        {
          fromAccountId: system.id,
          toAccountId: wallet!.id,
          currency: "MUNDANE",
          amount: 1000n,
          reason: "TEST_GRANT",
          requestId: "m3-grant",
        },
        transaction,
      );
      await playerTransfer.transfer(
        left.character.id,
        right.character.publicId,
        "250",
        "MUNDANE",
        "m3-transfer",
        transaction,
      );
      await social.friend(
        left.character.id,
        "add",
        right.character.publicId,
        transaction,
      );
      await social.friend(
        right.character.id,
        "accept",
        left.character.publicId,
        transaction,
      );
      await social.contract(
        left.character.id,
        "propose",
        right.character.publicId,
        transaction,
      );
      await social.group(left.character.id, "create", ["测试群"], transaction);
      await social.group(
        left.character.id,
        "invite",
        [right.character.publicId],
        transaction,
      );
      await social.group(right.character.id, "accept", [], transaction);
      await chat.tell(
        left.character.id,
        right.character.publicId,
        "你好，灵网。",
        transaction,
      );
    });
    expect(
      await ledger.getCharacterWallet(right.character.id, "MUNDANE"),
    ).toMatchObject({ balance: "250" });
    expect(await ContractRecord.count({ where: { status: "PENDING" } })).toBe(
      1,
    );
    expect(await GroupMember.count({ where: { status: "ACTIVE" } })).toBe(2);
    expect(await ChatMessage.count({ where: { channelType: "PRIVATE" } })).toBe(
      1,
    );
  });

  it("持久化完成 M4 切磋、秘境撤离和公司闭环", async () => {
    const left = await authentication.register("m4_left", "临海道友");
    const right = await authentication.register("m4_right", "试剑道友");
    await database.transaction(async (transaction) => {
      await combat.challenge(
        left.character.id,
        right.character.publicId,
        "FRIENDLY_DUEL",
        transaction,
      );
      await combat.respond(right.character.id, true, undefined, transaction);
      const profile = await CharacterProfile.findByPk(left.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      profile!.roomId = "expedition_gate";
      await profile!.save({ transaction });
      await expedition.enter(left.character.id, "tide_ruins", transaction);
      const instance = await ExpeditionInstance.findOne({
        where: { characterId: left.character.id },
        transaction,
      });
      instance!.seed = "integration-success-seed";
      await instance!.save({ transaction });
      expect(instance!.definitionData).toContain("extractionFailureBps");
      expect(JSON.parse(instance!.definitionData!)).toMatchObject({
        version: 1,
        definition: { id: "tide_ruins" },
        enemies: expect.any(Array),
        martialArts: expect.any(Array),
        rewardItems: expect.any(Array),
      });
      const catalogLookup = vi.spyOn(catalog, "findExpedition");
      try {
        const firstResult = await expedition.extract(left.character.id, transaction);
        expect(firstResult).toContain("撤离成功");
        expect(await expedition.extract(left.character.id, transaction)).toBe(
          firstResult,
        );
        expect(catalogLookup).not.toHaveBeenCalled();
      } finally {
        catalogLookup.mockRestore();
      }
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      const player = await ledger.getCharacterWallet(
        left.character.id,
        "MUNDANE",
        transaction,
      );
      await ledger.transfer(
        {
          fromAccountId: system.id,
          toAccountId: player!.id,
          currency: "MUNDANE",
          amount: 200_000n,
          reason: "M4_TEST_GRANT",
          requestId: "m4-company-grant",
        },
        transaction,
      );
      await company.create(
        left.character.id,
        "临海灵材社",
        "spirit_logistics",
        "m4-company-create",
        transaction,
      );
      await company.invest(
        left.character.id,
        "1000",
        "m4-company-invest",
        transaction,
      );
      await company.invest(
        left.character.id,
        "1000",
        "m4-company-invest",
        transaction,
      );
      await company.startOrder(
        left.character.id,
        "10000",
        "m4-company-order",
        transaction,
      );
      await company.startOrder(
        left.character.id,
        "10000",
        "m4-company-order",
        transaction,
      );
      const order = await CompanyOrder.findOne({ transaction });
      order!.completesAt = new Date(0);
      await order!.save({ transaction });
      await company.settleOrder(left.character.id, order!.id, transaction);
      await company.settleOrder(left.character.id, order!.id, transaction);
    });
    expect(await CombatInstance.count({ where: { status: "COMPLETED" } })).toBe(
      1,
    );
    expect(
      await ExpeditionInstance.count({
        where: { status: "EXTRACTED" },
      }),
    ).toBe(1);
    expect(await CompanyOrder.count({ where: { status: "SETTLED" } })).toBe(1);
    expect(await CompanyInvestment.count()).toBe(2);
    expect(await ServerHistory.count({
      where: { eventType: "EXPEDITION_CLEAR", referenceId: "tide_ruins" },
    })).toBe(0);
  });

  it("小队秘境需成员确认加入并按参与者持久化分配", async () => {
    const leader = await authentication.register("party_leader", "队长道友");
    const member = await authentication.register("party_member", "队员道友");
    let expeditionId = "";
    await database.transaction(async (transaction) => {
      await social.group(
        leader.character.id,
        "create",
        ["潮汐试炼队"],
        transaction,
      );
      await social.group(
        leader.character.id,
        "invite",
        [member.character.publicId],
        transaction,
      );
      await social.group(member.character.id, "accept", [], transaction);
      const profiles = await CharacterProfile.findAll({
        where: { characterId: [leader.character.id, member.character.id] },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const profile of profiles) {
        profile.roomId = "expedition_gate";
        await profile.save({ transaction });
      }
      await expedition.enter(leader.character.id, "tide_ruins", transaction);
      const instance = await ExpeditionInstance.findOne({
        where: { characterId: leader.character.id, status: "ACTIVE" },
        transaction,
      });
      expeditionId = instance!.id;
      instance!.seed = "party-integration-success";
      await instance!.save({ transaction });
      await expedition.join(member.character.id, expeditionId, transaction);
    });

    expect(
      await ExpeditionParticipant.count({
        where: { expeditionId, status: "ACTIVE" },
      }),
    ).toBe(2);
    expect(await expedition.status(leader.character.id)).toContain(
      "撤离失败率 10%（成功率 90%）",
    );
    const enemyLookup = vi.spyOn(catalog, "findEnemy");
    const martialArtLookup = vi.spyOn(catalog, "findMartialArt");
    const itemLookup = vi.spyOn(catalog, "findItem");
    try {
      const exploration = await database.transaction((transaction) =>
        expedition.explore(leader.character.id, transaction),
      );
      expect(exploration).toContain("完成节点");
      const partyFight = await CombatInstance.findOne({
        where: { challengerId: leader.character.id, type: "EXPEDITION" },
      });
      expect(partyFight?.snapshotData).toContain("队长道友");
      expect(partyFight?.snapshotData).toContain("队员道友");
      expect(
        await combat.log(member.character.id, partyFight!.id),
      ).not.toHaveLength(0);

      const extraction = await database.transaction((transaction) =>
        expedition.extract(leader.character.id, transaction),
      );
      expect(extraction).toContain("小队分配");
      expect(extraction).toContain("潮纹贝×2");
      expect(enemyLookup).not.toHaveBeenCalled();
      expect(martialArtLookup).not.toHaveBeenCalled();
      expect(itemLookup).not.toHaveBeenCalled();
    } finally {
      enemyLookup.mockRestore();
      martialArtLookup.mockRestore();
      itemLookup.mockRestore();
    }
    expect(
      await ExpeditionParticipant.count({
        where: { expeditionId, status: "EXTRACTED" },
      }),
    ).toBe(2);
    expect(await expedition.status(member.character.id)).toContain(
      "小队撤离成功",
    );
  });

  it("秘境超过数据库截止时间后拒绝探索并以明确原因结算", async () => {
    const registered = await authentication.register(
      "expired_expedition",
      "迟归道友",
    );
    await CharacterProfile.update(
      { roomId: "expedition_gate" },
      { where: { characterId: registered.character.id } },
    );
    await database.transaction((transaction) =>
      expedition.enter(registered.character.id, "tide_ruins", transaction),
    );
    const instance = await ExpeditionInstance.findOne({
      where: { characterId: registered.character.id, status: "ACTIVE" },
    });
    instance!.deadlineAt = new Date(0);
    await instance!.save();

    await expect(database.transaction((transaction) =>
      expedition.explore(registered.character.id, transaction),
    )).rejects.toMatchObject({ code: "EXPEDITION_DEADLINE_PASSED" });
    expect(JSON.parse(instance!.exploredData)).toEqual([]);
    expect(await database.transaction((transaction) =>
      expedition.extract(registered.character.id, transaction),
    )).toContain("已超过秘境截止时间");
    expect(await ExpeditionInstance.count({
      where: { id: instance!.id, status: "FAILED" },
    })).toBe(1);
  });

  it("秘境完整快照损坏时稳定拒绝且不回退实时目录", async () => {
    const registered = await authentication.register(
      "bad_exped_snap",
      "快照守门人",
    );
    await CharacterProfile.update(
      { roomId: "expedition_gate" },
      { where: { characterId: registered.character.id } },
    );
    await database.transaction((transaction) =>
      expedition.enter(registered.character.id, "tide_ruins", transaction),
    );
    const instance = await ExpeditionInstance.findOne({
      where: { characterId: registered.character.id, status: "ACTIVE" },
    });
    const validSnapshot = instance!.definitionData!;
    instance!.definitionData = "";
    await instance!.save();
    const catalogLookup = vi.spyOn(catalog, "findExpedition");
    try {
      await expect(expedition.status(registered.character.id)).rejects.toMatchObject({
        code: "EXPEDITION_SNAPSHOT_INVALID",
      });
      expect(catalogLookup).not.toHaveBeenCalled();
    } finally {
      catalogLookup.mockRestore();
    }

    const invalidBps = JSON.parse(validSnapshot) as {
      definition: { stages: Array<{ extractionFailureBps: number }> };
    };
    invalidBps.definition.stages[0]!.extractionFailureBps = 10_001;
    instance!.definitionData = JSON.stringify(invalidBps);
    await instance!.save();
    const combatsBefore = await CombatInstance.count();
    await expect(database.transaction((transaction) =>
      expedition.extract(registered.character.id, transaction),
    )).rejects.toMatchObject({ code: "EXPEDITION_SNAPSHOT_INVALID" });
    await instance!.reload();
    expect(instance!.status).toBe("ACTIVE");
    expect(await CombatInstance.count()).toBe(combatsBefore);
  });

  it("战斗、指定房间吐纳和排位结算产生可验证任务事件", async () => {
    const left = await authentication.register("quest_event_left", "事件甲");
    const right = await authentication.register("quest_event_right", "事件乙");
    const weak = await authentication.register("quest_event_weak", "事件弱者");
    const progress = async (characterId: string, questId: string) =>
      JSON.parse((await QuestInstance.findOne({
        where: { characterId, questId },
      }))!.progressData) as Record<string, number>;

    await database.transaction(async (transaction) => {
      for (const registered of [left, right, weak]) {
        await quests.accept(
          registered.character.id,
          "thunderwood_phase_study",
          "east_outpost",
          transaction,
        );
      }
      for (const registered of [left, right]) {
        await quests.accept(
          registered.character.id,
          "season_ladder_placement",
          "season_hall",
          transaction,
        );
      }
      await quests.accept(
        left.character.id,
        "samsara_memory_recovery",
        "samsara_well",
        transaction,
      );
      await quests.accept(
        left.character.id,
        "newcomer_path",
        "city_square",
        transaction,
      );
      await quests.accept(
        left.character.id,
        "comet_mining_safety",
        "comet_mine",
        transaction,
      );
      await quests.accept(
        left.character.id,
        "season_boundary_patrol",
        "boundary_watch",
        transaction,
      );
    });
    await CharacterCultivation.update(
      {
        realmId: "mahayana",
        mind: 2_000,
        body: 2_000,
        activeTechniqueId: "basic_breathing",
      },
      { where: { characterId: [left.character.id, right.character.id] } },
    );

    const won = await database.transaction((transaction) =>
      combat.expeditionPartyEncounter(
        [left.character.id, right.character.id],
        "thunderwood_sprite",
        "quest-thunderwood-win",
        transaction,
      ),
    );
    expect(won.won).toBe(true);
    expect((await progress(left.character.id, "thunderwood_phase_study")).fight_sprite).toBe(1);
    expect((await progress(right.character.id, "thunderwood_phase_study")).fight_sprite).toBe(1);

    const lost = await database.transaction((transaction) =>
      combat.expeditionPartyEncounter(
        [weak.character.id],
        "thunderwood_sprite",
        "quest-thunderwood-loss",
        transaction,
      ),
    );
    expect(lost.won).toBe(false);
    expect((await progress(weak.character.id, "thunderwood_phase_study")).fight_sprite).toBe(0);

    await CharacterProfile.update(
      { roomId: "city_square" },
      { where: { characterId: left.character.id } },
    );
    await database.transaction((transaction) =>
      cultivation.meditate(left.character.id, 1, transaction),
    );
    expect((await progress(left.character.id, "samsara_memory_recovery")).recover).toBe(0);
    expect((await progress(left.character.id, "newcomer_path")).first_meditation).toBe(1);
    await CharacterProfile.update(
      { roomId: "samsara_well" },
      { where: { characterId: left.character.id } },
    );
    await database.transaction((transaction) =>
      cultivation.meditate(left.character.id, 3, transaction),
    );
    expect((await progress(left.character.id, "samsara_memory_recovery")).recover).toBe(3);

    for (const [roomId, objectId, questId, stepId] of [
      ["comet_mine", "comet_crack", "comet_mining_safety", "survey"],
      ["boundary_watch", "boundary_reading", "season_boundary_patrol", "readings"],
    ] as const) {
      await CharacterProfile.update(
        { roomId },
        { where: { characterId: left.character.id } },
      );
      for (let reading = 0; reading < 3; reading += 1) {
        await database.transaction((transaction) =>
          world.interact(left.character.id, objectId, transaction),
        );
      }
      expect((await progress(left.character.id, questId))[stepId]).toBe(3);
    }

    await database.transaction(async (transaction) => {
      await combat.challenge(
        left.character.id,
        right.character.publicId,
        "FRIENDLY_DUEL",
        transaction,
      );
      await combat.respond(right.character.id, true, undefined, transaction);
    });
    expect((await progress(left.character.id, "season_ladder_placement")).matches).toBe(0);
    expect((await progress(right.character.id, "season_ladder_placement")).matches).toBe(0);

    await database.transaction(async (transaction) => {
      await combat.challenge(
        left.character.id,
        right.character.publicId,
        "RANKED",
        transaction,
      );
      await combat.respond(right.character.id, false, undefined, transaction);
    });
    expect((await progress(left.character.id, "season_ladder_placement")).matches).toBe(0);
    expect((await progress(right.character.id, "season_ladder_placement")).matches).toBe(0);

    for (let match = 0; match < 5; match += 1) {
      await database.transaction(async (transaction) => {
        await combat.challenge(
          left.character.id,
          right.character.publicId,
          "RANKED",
          transaction,
        );
        await combat.respond(right.character.id, true, undefined, transaction);
      });
    }
    expect((await progress(left.character.id, "season_ladder_placement")).matches).toBe(5);
    expect((await progress(right.character.id, "season_ladder_placement")).matches).toBe(5);
  });

  it("秘境仅在全部阶段首次完成时为全队推进对应任务", async () => {
    const leader = await authentication.register("quest_expedition_leader", "秘境事件甲");
    const member = await authentication.register("quest_expedition_member", "秘境事件乙");
    const progress = async (characterId: string, questId: string) =>
      JSON.parse((await QuestInstance.findOne({
        where: { characterId, questId },
      }))!.progressData) as Record<string, number>;

    await database.transaction(async (transaction) => {
      await social.group(leader.character.id, "create", ["任务秘境队"], transaction);
      await social.group(
        leader.character.id,
        "invite",
        [member.character.publicId],
        transaction,
      );
      await social.group(member.character.id, "accept", [], transaction);
      for (const registered of [leader, member]) {
        await quests.accept(
          registered.character.id,
          "four_arts_mastery_path",
          "artisan_crossroads",
          transaction,
        );
        await quests.accept(
          registered.character.id,
          "origin_furnace_vigil",
          "origin_furnace",
          transaction,
        );
      }
    });
    await CharacterCultivation.update(
      { realmId: "mahayana", mind: 5_000, body: 5_000 },
      { where: { characterId: [leader.character.id, member.character.id] } },
    );

    const complete = async (
      definitionId: string,
      roomId: string,
      questId: string,
      stepId: string,
      expected: number,
    ) => {
      await CharacterProfile.update(
        { roomId },
        { where: { characterId: [leader.character.id, member.character.id] } },
      );
      let expeditionId = "";
      await database.transaction(async (transaction) => {
        await expedition.enter(leader.character.id, definitionId, transaction);
        const row = await ExpeditionInstance.findOne({
          where: { characterId: leader.character.id, status: "ACTIVE" },
          transaction,
        });
        expeditionId = row!.id;
        await expedition.join(member.character.id, row!.id, transaction);
      });
      const definition = catalog.findExpedition(definitionId)!;
      for (const [index, stage] of definition.stages.entries()) {
        const row = await ExpeditionInstance.findByPk(expeditionId);
        row!.startedAt = new Date(
          Date.now() - (stage.unlockMinute + 1) * 60_000,
        );
        await row!.save();
        const message = await database.transaction((transaction) =>
          expedition.explore(leader.character.id, transaction),
        );
        expect(message).toContain("完成节点");
        const current = await progress(leader.character.id, questId);
        expect(current[stepId]).toBe(
          index === definition.stages.length - 1 ? expected : 0,
        );
      }
      expect((await progress(member.character.id, questId))[stepId]).toBe(expected);
      expect(await database.transaction((transaction) =>
        expedition.explore(leader.character.id, transaction),
      )).toContain("已经探索");
      await ExpeditionInstance.update(
        { seed: "danger-success-0" },
        { where: { id: expeditionId } },
      );
      expect(await database.transaction((transaction) =>
        expedition.extract(leader.character.id, transaction),
      )).toContain("撤离成功");
    };

    await complete(
      "fourcraft_ruins_depths",
      "fourcraft_ruins",
      "four_arts_mastery_path",
      "complete_ruins",
      1,
    );
    await complete(
      "origin_furnace_stabilization",
      "origin_furnace",
      "origin_furnace_vigil",
      "stabilize",
      3,
    );
  });

  it("v1 资源与制造状态持久化且幂等", async () => {
    const mentor = await authentication.register("v1_mentor", "传道真人");
    expect(await WalletAccount.count({ where: { ownerType: "CHARACTER", ownerId: mentor.character.id } })).toBe(6);
    expect(await CharacterProgress.findByPk(mentor.character.id)).not.toBeNull();

    await database.transaction(async transaction => {
      const character = await Character.findByPk(mentor.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("raw_cloudsteel")!, 2);
      inventory.add(character!, catalog.findItem("storm_glass")!, 1);
      await character!.save({ transaction });
      await crafting.start(
        mentor.character.id,
        "compile_spirit_terminal",
        "craft-v1",
        transaction,
      );
    });
    const job = await CraftingJob.findOne({ where: { characterId: mentor.character.id } });
    expect(job).not.toBeNull();
    let successSeed = "seed-0";
    for (let index = 0; ; index += 1) {
      const candidate = `craft-seed-${index}`;
      if (deterministicBps(candidate, "success") < 8_500) {
        successSeed = candidate;
        break;
      }
    }
    job!.seed = successSeed;
    job!.completesAt = new Date(Date.now() - 1_000);
    await job!.save();
    expect(
      await database.transaction(transaction => crafting.settle(mentor.character.id, transaction)),
    ).toContain("生产成功");
    expect(await ItemInstance.count({ where: { characterId: mentor.character.id } })).toBe(1);
    await database.transaction(transaction => crafting.settle(mentor.character.id, transaction));
    expect(await ItemInstance.count({ where: { characterId: mentor.character.id } })).toBe(1);
  });

  it("v1 世界事件奖励邮件可幂等领取", async () => {
    const recipient = await authentication.register("v1_mail_recipient", "收信道友");
    const world = await database.transaction(transaction =>
      events.startWorld("nine_provinces_aura_tide", transaction),
    );
    await database.transaction(transaction =>
      events.contribute(recipient.character.id, world.id, transaction),
    );
    world.endsAt = new Date(Date.now() - 1_000);
    await world.save();
    expect(
      await database.transaction(transaction => events.settleWorld(world.id, false, transaction)),
    ).toContain("1 名参与者");
    const mail = await MailMessage.findOne({ where: { characterId: recipient.character.id } });
    expect(mail).not.toBeNull();
    await database.transaction(transaction =>
      progression.claimMail(recipient.character.id, mail!.id, "mail-v1", transaction),
    );
    await database.transaction(transaction =>
      progression.claimMail(recipient.character.id, mail!.id, "mail-v1-repeat", transaction),
    );
    expect((await ledger.getCharacterWallet(recipient.character.id, "SPIRIT_STONE"))?.balance).toBe("20");
  });

  it("v1 玩家交易托管并结算物品与账本", async () => {
    const seller = await authentication.register("v1_trade_seller", "交易卖家");
    const buyer = await authentication.register("v1_trade_buyer", "交易买家");
    await database.transaction(async transaction => {
      const sellerCharacter = await Character.findByPk(seller.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(sellerCharacter!, catalog.findItem("bamboo_dew")!, 1);
      await sellerCharacter!.save({ transaction });
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      const buyerWallet = await ledger.getCharacterWallet(buyer.character.id, "MUNDANE", transaction);
      await ledger.transfer({
        fromAccountId: system.id,
        toAccountId: buyerWallet!.id,
        currency: "MUNDANE",
        amount: 2_000_000n,
        reason: "TEST_FUND",
        requestId: "fund-trade-buyer-v1",
      }, transaction);
    });
    const offerMessage = await database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "bamboo_dew",
        1,
        100n,
        "trade-v1",
        transaction,
      ),
    );
    expect(offerMessage).toContain("物品已进入托管");
    const offer = (await trade.list(buyer.character.id))[0]!.split(" / ")[0]!;
    await database.transaction(transaction =>
      trade.accept(buyer.character.id, offer, "trade-settle-v1", transaction),
    );
    expect(inventory.list((await Character.findByPk(buyer.character.id))!).some(item => item.itemId === "bamboo_dew")).toBe(true);
  });

  it("v1 宗门与师徒关系执行持久化授权", async () => {
    const mentor = await authentication.register("v1_sect_mentor", "宗门师尊");
    const apprentice = await authentication.register("v1_sect_apprentice", "宗门弟子");
    await database.transaction(async transaction => {
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      const owner = await ledger.getCharacterWallet(mentor.character.id, "MUNDANE", transaction);
      await ledger.transfer({
        fromAccountId: system.id,
        toAccountId: owner!.id,
        currency: "MUNDANE",
        amount: 1_100_000n,
        reason: "TEST_FUND",
        requestId: "fund-sect-v1",
      }, transaction);
    });
    expect(
      await database.transaction(transaction =>
        organizations.create(mentor.character.id, "测试宗门", "sect-v1", transaction),
      ),
    ).toContain("创建成功");
    expect((await organizations.status(mentor.character.id))[0]).toContain("测试宗门");

    await CharacterCultivation.update(
      { realmId: "meridian", cultivation: "100000", mind: 1000, body: 1000 },
      { where: { characterId: mentor.character.id } },
    );
    const mentorResult = await database.transaction(transaction =>
      organizations.mentor(
        mentor.character.id,
        "propose",
        apprentice.character.publicId,
        "mentor-v1",
        transaction,
      ),
    );
    expect(mentorResult[0]).toContain("收徒邀请");
    const relation = await MentorRelation.findOne({ where: { mentorId: mentor.character.id } });
    await database.transaction(transaction =>
      organizations.mentor(
        apprentice.character.id,
        "accept",
        relation!.id,
        "mentor-accept-v1",
        transaction,
      ),
    );
    expect((await relation!.reload()).status).toBe("ACTIVE");
  });

  it("v1 渡劫按持久化固定种子推进并结算", async () => {
    const cultivator = await authentication.register("v1_tribulation", "渡劫真人");
    await CharacterCultivation.update(
      { realmId: "foundation", cultivation: "100000", mind: 1000, body: 1000 },
      { where: { characterId: cultivator.character.id } },
    );
    await database.transaction(async transaction => {
      const character = await Character.findByPk(cultivator.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("core_mirror")!, 1);
      inventory.add(character!, catalog.findItem("dew_pill")!, 1);
      await character!.save({ transaction });
      await tribulation.prepare(cultivator.character.id, "foundation_core_tribulation", transaction);
    });
    const tribulationInstance = await WorldEventInstance.findOne({
      where: { scope: "TRIBULATION", scopeId: cultivator.character.id },
    });
    let tribulationSeed = "tribulation-0";
    for (let index = 0; ; index += 1) {
      const candidate = `tribulation-${index}`;
      const succeeds = [0, 1, 2].every(phase =>
        createHash("sha256").update(`${candidate}:${phase}`).digest().readUInt32BE(0) / 0xffffffff < 0.9,
      );
      if (succeeds) {
        tribulationSeed = candidate;
        break;
      }
    }
    tribulationInstance!.seed = tribulationSeed;
    await tribulationInstance!.save();
    for (let phase = 0; phase < 3; phase += 1) {
      await tribulationInstance!.reload();
      const state = JSON.parse(tribulationInstance!.stateData) as Record<string, unknown>;
      state.nextPhaseAt = new Date(Date.now() - 1_000).toISOString();
      tribulationInstance!.stateData = JSON.stringify(state);
      await tribulationInstance!.save();
      await database.transaction(transaction => tribulation.advance(cultivator.character.id, transaction));
    }
    expect((await CharacterCultivation.findByPk(cultivator.character.id))?.realmId).toBe("golden_core");
  });

  it("管理员认证、权限、会话生命周期与配置校验完整生效", async () => {
    const empty = new AdminAuthService({
      ...config.api,
      bootstrapUsername: "",
      bootstrapPassword: "",
    });
    await empty.initialize();
    await expect(new AdminAuthService({
      ...config.api,
      bootstrapUsername: "root",
      bootstrapPassword: "short",
    }).initialize()).rejects.toThrow(/至少 12 位/u);

    const auth = new AdminAuthService({
      ...config.api,
      bootstrapUsername: "RootAdmin",
      bootstrapPassword: "admin-password-123",
      adminSessionHours: 1,
    });
    await auth.initialize();
    await auth.initialize();
    expect(await AdminUser.count()).toBe(1);
    await expect(auth.login("rootadmin", "wrong-password", "127.0.0.1"))
      .rejects.toThrow(/不正确/u);
    const login = await auth.login(
      " ROOTADMIN ",
      "admin-password-123",
      "127.0.0.1",
    );
    expect(login.user.role).toBe("ADMIN");
    expect((await auth.authenticate(login.token)).id).toBe(login.user.id);
    expect(() => auth.requireRole(login.user, "ADMIN")).not.toThrow();
    login.user.role = "OPERATOR";
    expect(() => auth.requireRole(login.user, "MODERATOR")).toThrow(/权限不足/u);
    login.user.role = "ADMIN";
    login.user.active = false;
    await login.user.save();
    await expect(auth.authenticate(login.token)).rejects.toThrow(/已停用/u);
    login.user.active = true;
    await login.user.save();
    await auth.logout(login.token);
    await expect(auth.authenticate(login.token)).rejects.toThrow(/无效或已过期/u);
    await expect(auth.authenticate("unknown-token")).rejects.toThrow(/无效或已过期/u);
  });

  it("管理后台查询、处置、举报、经济补偿与审计使用独立权限路径", async () => {
    const auth = new AdminAuthService({
      ...config.api,
      bootstrapUsername: "operations_admin",
      bootstrapPassword: "operations-password-123",
    });
    await auth.initialize();
    const operator = (await auth.login(
      "operations_admin",
      "operations-password-123",
      "127.0.0.1",
    )).user;
    const target = await authentication.register("admin_target", "待审核修士");
    const reporter = await authentication.register("admin_reporter", "举报修士");

    const dashboard = await admin.dashboard({ websocket: 2, telnet: 1 });
    expect(dashboard).toMatchObject({
      health: "ready",
      accounts: 2,
      characters: 2,
      connections: { websocket: 2, telnet: 1 },
    });
    expect(await admin.search("admin_target")).toHaveLength(1);
    expect(await admin.search("待审核修士")).toHaveLength(1);
    expect((await admin.search("")).length).toBeGreaterThanOrEqual(2);

    await expect(admin.moderate({
      operator,
      target: target.character.publicId,
      action: "ban",
      minutes: 10,
      reason: "短",
      requestId: "admin-bad-reason",
    })).rejects.toThrow(/至少 4 个字符/u);
    await expect(admin.moderate({
      operator,
      target: target.character.publicId,
      action: "invalid" as "ban",
      minutes: 10,
      reason: "无效动作测试",
      requestId: "admin-bad-action",
    })).rejects.toThrow(/动作无效/u);
    await expect(admin.moderate({
      operator,
      target: target.character.publicId,
      action: "ban",
      minutes: 0,
      reason: "无效时长测试",
      requestId: "admin-bad-duration",
    })).rejects.toThrow(/管理时长/u);
    for (const [index, action] of ["ban", "unban", "mute", "unmute"].entries()) {
      await admin.moderate({
        operator,
        target: target.character.publicId,
        action: action as "ban" | "unban" | "mute" | "unmute",
        minutes: 10,
        reason: `后台处置测试${index}`,
        requestId: `admin-moderate-${index}`,
      });
    }
    expect(await Account.findByPk(target.account.id)).toMatchObject({
      bannedUntil: null,
      mutedUntil: null,
    });

    await database.transaction(transaction =>
      moderation.report(
        reporter.character.id,
        target.character.publicId,
        "交易频道恶意刷屏",
        transaction,
      ),
    );
    const report = (await admin.reports())[0]!;
    await admin.resolveReport({
      operator,
      reportId: report.id,
      resolution: "核验记录后警告处理",
      requestId: "admin-resolve-report",
    });
    expect((await PlayerReport.findByPk(report.id))?.status).toBe("RESOLVED");
    await expect(admin.resolveReport({
      operator,
      reportId: "missing-report",
      resolution: "不存在",
      requestId: "admin-resolve-missing",
    })).rejects.toThrow(/举报不存在/u);

    await expect(admin.compensate({
      operator,
      target: target.character.publicId,
      currency: "MUNDANE",
      amount: 0n,
      reason: "补偿测试",
      requestId: "admin-compensation-zero",
    })).rejects.toThrow(/正整数/u);
    await expect(admin.compensate({
      operator,
      target: target.character.publicId,
      currency: "MUNDANE",
      amount: 100n,
      reason: "短",
      requestId: "admin-compensation-reason",
    })).rejects.toThrow(/至少 4 个字符/u);
    await admin.compensate({
      operator,
      target: target.character.publicId,
      currency: "MUNDANE",
      amount: 1234n,
      reason: "服务异常补偿",
      requestId: "admin-compensation-ok",
    });
    expect(
      (await admin.economy(target.character.publicId)).anomalies,
    ).toEqual({ negativePlayers: 0, unbalancedTransactions: 0 });
    expect((await admin.economy()).character).toBeNull();
    expect((await admin.adminAudit()).length).toBeGreaterThanOrEqual(6);
    expect(Array.isArray(await admin.commandAudit())).toBe(true);
    await admin.record({
      operator,
      action: "TEST_AUDIT",
      targetType: "CHARACTER",
      targetId: target.character.id,
      reason: "覆盖无元数据审计",
      requestId: "admin-record-direct",
    });
  });

  it("玩家举报申诉和四类游戏内处置均持久化", async () => {
    const operator = await authentication.register("moderator_account", "审核员角色");
    const reporter = await authentication.register("player_reporter", "玩家举报者");
    const target = await authentication.register("player_reported", "被举报者");
    await expect(database.transaction(transaction =>
      moderation.report(
        reporter.character.id,
        target.character.publicId,
        " ",
        transaction,
      ),
    )).rejects.toThrow(/举报原因/u);
    await expect(database.transaction(transaction =>
      moderation.appeal(target.account.id, "", transaction),
    )).rejects.toThrow(/申诉理由/u);
    expect(await database.transaction(transaction =>
      moderation.report(
        reporter.character.id,
        target.character.publicId,
        "不当私聊内容",
        transaction,
      ),
    )).toContain("举报已提交");
    expect(await database.transaction(transaction =>
      moderation.appeal(target.account.id, "请求复核处置", transaction),
    )).toContain("申诉已提交");
    await expect(database.transaction(transaction =>
      moderation.moderate(
        operator.account.id,
        target.character.publicId,
        "BAN",
        0,
        "测试",
        "moderation-invalid-duration",
        transaction,
      ),
    )).rejects.toThrow(/处置时长/u);
    for (const [index, type] of ["MUTE", "UNMUTE", "BAN", "UNBAN"].entries()) {
      expect(await database.transaction(transaction =>
        moderation.moderate(
          operator.account.id,
          target.character.publicId,
          type as "MUTE" | "UNMUTE" | "BAN" | "UNBAN",
          5,
          "",
          `moderation-action-${index}`,
          transaction,
        ),
      )).toContain(type);
    }
    expect(await PlayerReport.count()).toBe(1);
    expect(await ModerationAppeal.count()).toBe(1);
    expect(await ModerationAction.count()).toBe(4);
    expect(await Account.findByPk(target.account.id)).toMatchObject({
      mutedUntil: null,
      bannedUntil: null,
    });
  });

  it("群仓库权限、群任务全员贡献与账本奖励完整结算", async () => {
    const owner = await authentication.register("resource_owner", "群资源主");
    const member = await authentication.register("resource_member", "群资源成员");
    const outsider = await authentication.register("resource_outsider", "群外成员");
    await database.transaction(transaction =>
      social.group(owner.character.id, "create", ["资源测试群"], transaction),
    );
    await database.transaction(transaction =>
      social.group(
        owner.character.id,
        "invite",
        [member.character.publicId],
        transaction,
      ),
    );
    await database.transaction(transaction =>
      social.group(member.character.id, "accept", [], transaction),
    );
    expect(await groupResources.storage(owner.character.id)).toEqual(["群仓库为空。"]);
    await expect(groupResources.storage(outsider.character.id)).rejects.toThrow(/尚未加入群组/u);

    await database.transaction(async transaction => {
      const character = await Character.findByPk(member.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("bamboo_dew")!, 2);
      await character!.save({ transaction });
      await groupResources.transferItem(
        member.character.id,
        "deposit",
        "bamboo_dew",
        2,
        transaction,
      );
    });
    expect(await groupResources.storage(owner.character.id)).toEqual(["bamboo_dew x2"]);
    await expect(database.transaction(transaction =>
      groupResources.transferItem(
        member.character.id,
        "withdraw",
        "bamboo_dew",
        1,
        transaction,
      ),
    )).rejects.toThrow(/群主或管理员/u);
    await expect(database.transaction(transaction =>
      groupResources.transferItem(
        owner.character.id,
        "withdraw",
        "bamboo_dew",
        3,
        transaction,
      ),
    )).rejects.toThrow(/物品不足/u);
    expect(await database.transaction(transaction =>
      groupResources.transferItem(
        owner.character.id,
        "withdraw",
        "bamboo_dew",
        1,
        transaction,
      ),
    )).toContain("取出成功");
    await expect(database.transaction(transaction =>
      groupResources.transferItem(
        owner.character.id,
        "deposit",
        "missing-item",
        0,
        transaction,
      ),
    )).rejects.toThrow(/无效/u);

    expect((await groupResources.taskList(owner.character.id))[0]).toContain("group_old_lane_patrol");
    await expect(database.transaction(transaction =>
      groupResources.startTask(
        member.character.id,
        "group_old_lane_patrol",
        transaction,
      ),
    )).rejects.toThrow(/群主或管理员/u);
    await expect(database.transaction(transaction =>
      groupResources.startTask(owner.character.id, "first_steps", transaction),
    )).rejects.toThrow(/群任务不存在/u);
    expect(await database.transaction(transaction =>
      groupResources.startTask(
        owner.character.id,
        "group_old_lane_patrol",
        transaction,
      ),
    )).toContain("已经开启");
    expect(await database.transaction(transaction =>
      groupResources.startTask(
        owner.character.id,
        "group_old_lane_patrol",
        transaction,
      ),
    )).toContain("已经开启");
    await expect(database.transaction(transaction =>
      groupResources.claimTask(
        owner.character.id,
        "group_old_lane_patrol",
        "group-task-owner-early",
        transaction,
      ),
    )).rejects.toThrow(/先完成/u);
    const startedGroup = await PlayerGroup.findOne({ where: { ownerId: owner.character.id } });
    const [startedTask] = JSON.parse(startedGroup!.tasksData) as Array<{ startedAt: string }>;
    const completedAt = new Date(new Date(startedTask.startedAt).getTime() + 1_000);
    for (const characterId of [owner.character.id, member.character.id]) {
      await QuestInstance.create({
        characterId,
        questId: "group_old_lane_patrol",
        periodKey: "ONCE",
        status: "COMPLETED",
        progressData: "{}",
        acceptedAt: completedAt,
        completedAt,
      });
    }
    expect(await database.transaction(transaction =>
      groupResources.claimTask(
        owner.character.id,
        "group_old_lane_patrol",
        "group-task-owner",
        transaction,
      ),
    )).toContain("领取成功");
    expect(await database.transaction(transaction =>
      groupResources.claimTask(
        owner.character.id,
        "group_old_lane_patrol",
        "group-task-owner-retry",
        transaction,
      ),
    )).toContain("已经领取过");
    await expect(database.transaction(transaction =>
      groupResources.claimTask(
        member.character.id,
        "group_old_lane_patrol",
        "group-task-owner",
        transaction,
      ),
    )).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(await database.transaction(transaction =>
      groupResources.claimTask(
        member.character.id,
        "group_old_lane_patrol",
        "group-task-member",
        transaction,
      ),
    )).toContain("领取成功");
    const completedTaskList = (await groupResources.taskList(owner.character.id)).join(" ");
    expect(completedTaskList).toContain("COMPLETED");
    expect(completedTaskList).toContain("不可重复开启");
    expect(
      (await ledger.getCharacterWallet(owner.character.id, "SECT_CONTRIBUTION"))?.balance,
    ).toBe("50");
    expect(
      (await ledger.getCharacterWallet(member.character.id, "SECT_CONTRIBUTION"))?.balance,
    ).toBe("50");

    const group = await PlayerGroup.findOne({ where: { ownerId: owner.character.id } });
    const taskState = JSON.parse(group!.tasksData) as Array<{
      runId?: string;
      questId: string;
      status: string;
    }>;
    expect(taskState).toEqual([expect.objectContaining({
      runId: expect.stringMatching(/^[a-f0-9-]{36}$/u),
      questId: "group_old_lane_patrol",
      status: "COMPLETED",
    })]);
    const claims = await GroupTaskClaim.findAll({
      where: { groupId: group!.id },
      order: [["characterId", "ASC"]],
    });
    expect(claims).toHaveLength(2);
    expect(claims.every(claim => claim.ledgerTransactionId)).toBe(true);
    const contributionTransactions = await LedgerTransaction.findAll({
      where: { reason: "GROUP_TASK_CONTRIBUTION" },
    });
    expect(contributionTransactions).toHaveLength(2);
    expect(contributionTransactions.every(transaction =>
      /^gqt:[a-f0-9]{60}$/u.test(transaction.requestId))).toBe(true);
    expect(await database.transaction(transaction =>
      groupResources.startTask(
        owner.character.id,
        "group_old_lane_patrol",
        transaction,
      ),
    )).toContain("已经完成，不能重复开启");
    expect(await database.transaction(transaction =>
      groupResources.claimTask(
        member.character.id,
        "group_old_lane_patrol",
        "group-task-member",
        transaction,
      ),
    )).toContain("已经领取过");

    group!.storageData = "invalid";
    group!.tasksData = "invalid";
    await group!.save();
    expect(await groupResources.storage(owner.character.id)).toEqual(["群仓库为空。"]);
    expect((await groupResources.taskList(owner.character.id)).every(line => !line.includes("进行记录"))).toBe(true);

    await GroupMember.destroy({ where: { characterId: owner.character.id } });
    const secondGroup = await PlayerGroup.create({
      name: "资源复用防护群",
      ownerId: owner.character.id,
      announcement: "",
      storageData: "{}",
      tasksData: "[]",
    });
    await GroupMember.create({
      groupId: secondGroup.id,
      characterId: owner.character.id,
      role: "OWNER",
      status: "ACTIVE",
    });
    await database.transaction(transaction => groupResources.startTask(
      owner.character.id,
      "group_old_lane_patrol",
      transaction,
    ));
    await secondGroup.reload();
    const legacyActiveState = JSON.parse(secondGroup.tasksData) as Array<{
      runId?: string;
      questId: string;
      status: string;
      participants: string[];
      startedAt: string;
    }>;
    secondGroup.tasksData = JSON.stringify([
      {
        questId: "group_old_lane_patrol",
        status: "COMPLETED",
        participants: [owner.character.id],
        startedAt: "2026-01-01T00:00:00.000Z",
      },
      { ...legacyActiveState[0], runId: undefined },
    ]);
    await secondGroup.save();
    expect((await groupResources.taskList(owner.character.id))[0]).toContain("已开启");
    expect(await database.transaction(transaction => groupResources.startTask(
      owner.character.id,
      "group_old_lane_patrol",
      transaction,
    ))).toContain("已经开启");
    const completed = await QuestInstance.findOne({
      where: {
        characterId: owner.character.id,
        questId: "group_old_lane_patrol",
        status: "COMPLETED",
      },
    });
    completed!.completedAt = new Date(new Date(legacyActiveState[0].startedAt).getTime() + 1_000);
    await completed!.save();
    await expect(database.transaction(transaction => groupResources.claimTask(
      owner.character.id,
      "group_old_lane_patrol",
      "group-task-cross-group",
      transaction,
    ))).rejects.toMatchObject({ code: "GROUP_TASK_INSTANCE_ALREADY_CLAIMED" });
    expect(await GroupTaskClaim.count({ where: { questInstanceId: completed!.id } })).toBe(1);
    expect(
      (await ledger.getCharacterWallet(owner.character.id, "SECT_CONTRIBUTION"))?.balance,
    ).toBe("50");

    const thirdGroup = await PlayerGroup.create({
      name: "幂等竞态防护群",
      ownerId: outsider.character.id,
      announcement: "",
      storageData: "{}",
      tasksData: "[]",
    });
    await GroupMember.create({
      groupId: thirdGroup.id,
      characterId: outsider.character.id,
      role: "OWNER",
      status: "ACTIVE",
    });
    await Promise.all([
      database.transaction(transaction => groupResources.startTask(
        owner.character.id,
        "dao_ruins_entry",
        transaction,
      )),
      database.transaction(transaction => groupResources.startTask(
        outsider.character.id,
        "dao_ruins_entry",
        transaction,
      )),
    ]);
    await Promise.all([secondGroup.reload(), thirdGroup.reload()]);
    const concurrentRuns = [
      { group: secondGroup, characterId: owner.character.id },
      { group: thirdGroup, characterId: outsider.character.id },
    ];
    for (const run of concurrentRuns) {
      const task = (JSON.parse(run.group.tasksData) as Array<{
        questId: string;
        startedAt: string;
      }>).find(candidate => candidate.questId === "dao_ruins_entry")!;
      const taskCompletedAt = new Date(new Date(task.startedAt).getTime() + 1_000);
      await QuestInstance.create({
        characterId: run.characterId,
        questId: "dao_ruins_entry",
        periodKey: "ONCE",
        status: "COMPLETED",
        progressData: "{}",
        acceptedAt: taskCompletedAt,
        completedAt: taskCompletedAt,
      });
    }
    const concurrentRequestId = "group-task-concurrent-request";
    const concurrentClaims = await Promise.allSettled(concurrentRuns.map(run =>
      database.transaction(transaction => groupResources.claimTask(
        run.characterId,
        "dao_ruins_entry",
        concurrentRequestId,
        transaction,
      )),
    ));
    expect(concurrentClaims.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrentClaims.find(result => result.status === "rejected")).toMatchObject({
      status: "rejected",
      reason: { code: "IDEMPOTENCY_CONFLICT" },
    });
    expect(await GroupTaskClaim.count({ where: { requestId: concurrentRequestId } })).toBe(1);
    expect(await LedgerTransaction.count({ where: { reason: "GROUP_TASK_CONTRIBUTION" } })).toBe(3);
  });

  it("角色进度恢复、引导、道心、邮件、治疗与成就覆盖完整状态分支", async () => {
    const registered = await authentication.register("progress_player", "进度修士");
    const characterId = registered.character.id;
    expect(progression.daoheartEvents()[0]).toContain("lost_spirit_stone_choice");
    expect((await progression.daoheart(characterId)).join(" ")).toContain("尚未形成");
    await expect(database.transaction(transaction =>
      progression.chooseDaoheart(characterId, "missing", "return", transaction),
    )).rejects.toThrow(/未找到道心事件/u);
    await expect(database.transaction(transaction =>
      progression.chooseDaoheart(
        characterId,
        "lost_spirit_stone_choice",
        "missing",
        transaction,
      ),
    )).rejects.toThrow(/未找到道心选项/u);
    expect(await database.transaction(transaction =>
      progression.chooseDaoheart(
        characterId,
        "lost_spirit_stone_choice",
        "return",
        transaction,
      ),
    )).toContain("道心轨迹已记录");
    expect((await progression.daoheart(characterId)).join(" ")).toContain("BENEVOLENCE：2");

    const progress = await CharacterProgress.findByPk(characterId);
    progress!.hunger = 2;
    progress!.spiritualPower = 90;
    progress!.lastRecoveredAt = new Date(Date.now() - 15 * 60_000);
    progress!.statusEffectsData = JSON.stringify([
      { id: "active_effect", expiresAt: new Date(Date.now() + 60_000).toISOString() },
      { id: "expired_effect", expiresAt: new Date(Date.now() - 60_000).toISOString() },
    ]);
    await progress!.save();
    const vitals = await database.transaction(transaction =>
      progression.vitals(characterId, transaction),
    );
    expect(vitals).toContain("饱食：0/100");
    expect(vitals).toContain("灵力：96/100");
    expect(vitals.join(" ")).toContain("active_effect");
    expect(vitals.join(" ")).not.toContain("expired_effect");
    const recoveredAt = (await CharacterProgress.findByPk(characterId))!.lastRecoveredAt;
    await progression.recoveredState(characterId);
    expect((await CharacterProgress.findByPk(characterId))!.lastRecoveredAt.getTime()).toBe(
      recoveredAt.getTime(),
    );

    for (let index = 0; index < 8; index += 1) {
      await progression.tutorial(characterId, "next");
    }
    expect((await progression.tutorial(characterId, "status"))[2]).toContain("持久化");
    expect(await progression.listMail(characterId)).toEqual(["暂无邮件。"]);
    await expect(database.transaction(transaction =>
      progression.readMail(characterId, "missing", transaction),
    )).rejects.toThrow(/邮件不存在/u);
    await expect(database.transaction(transaction =>
      progression.claimMail(characterId, "missing", "missing-mail", transaction),
    )).rejects.toThrow(/邮件不存在/u);

    const expired = await MailMessage.create({
      characterId,
      subject: "过期附件",
      body: "已经过期。",
      rewardsData: "{}",
      status: "UNREAD",
      claimRequestId: null,
      expiresAt: new Date(Date.now() - 1_000),
      claimedAt: null,
    });
    await expect(database.transaction(transaction =>
      progression.claimMail(characterId, expired.id, "expired-mail", transaction),
    )).rejects.toThrow(/已经过期/u);
    const reward = await MailMessage.create({
      characterId,
      subject: "完整附件",
      body: "用于覆盖多币种和物品附件。",
      rewardsData: JSON.stringify({
        currencies: { MUNDANE: "300", UNKNOWN: "999" },
        items: [{ itemId: "bamboo_dew", quantity: 2 }],
      }),
      status: "UNREAD",
      claimRequestId: null,
      expiresAt: null,
      claimedAt: null,
    });
    expect((await progression.listMail(characterId)).join(" ")).toContain("完整附件");
    expect((await database.transaction(transaction =>
      progression.readMail(characterId, reward.id, transaction),
    )).join(" ")).toContain("世俗货币 300");
    expect(await database.transaction(transaction =>
      progression.claimMail(characterId, reward.id, "claim-full-mail", transaction),
    )).toContain("领取成功");
    expect(await database.transaction(transaction =>
      progression.claimMail(characterId, reward.id, "claim-full-mail", transaction),
    )).toContain("已经领取");
    expect(
      inventory.list((await Character.findByPk(characterId))!)
        .find(item => item.itemId === "bamboo_dew")?.quantity,
    ).toBe(2);
    const missingItem = await MailMessage.create({
      characterId,
      subject: "损坏附件",
      body: "不存在的物品。",
      rewardsData: JSON.stringify({ items: [{ itemId: "removed_item", quantity: 1 }] }),
      status: "UNREAD",
      claimRequestId: null,
      expiresAt: null,
      claimedAt: null,
    });
    await expect(database.transaction(transaction =>
      progression.claimMail(characterId, missingItem.id, "claim-broken-mail", transaction),
    )).rejects.toThrow(/附件物品不存在/u);

    expect(await database.transaction(transaction =>
      progression.heal(characterId, transaction),
    )).toContain("已清除");
    expect(await database.transaction(transaction =>
      progression.heal(characterId, transaction),
    )).toContain("没有需要治疗");
    const updatedProgress = await CharacterProgress.findByPk(characterId);
    updatedProgress!.achievementsData = "invalid";
    await updatedProgress!.save();
    await CharacterCultivation.update(
      { realmId: "breath" },
      { where: { characterId } },
    );
    await QuestInstance.create({
      characterId,
      questId: "first_steps",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    const achievements = await database.transaction(transaction =>
      progression.achievements(characterId, transaction),
    );
    expect(achievements).toEqual([
      "first_breakthrough",
      "first_commission",
      "spirit_net_initiate",
    ]);
  });

  it("动态与世界事件执行全部受控效果、过期和幂等分支", async () => {
    const registered = await authentication.register("event_player", "事件修士");
    const eventCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: catalog.defaultRoomId,
      items: [...catalog.items],
      rooms: [...catalog.rooms],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
      worldEvents: [...catalog.worldEvents],
      dynamicEvents: [
        {
          id: "integration_all_effects",
          name: "集成效果事件",
          scope: "CHARACTER",
          trigger: { chance: 1, activeTime: "ANY" },
          durationMinutes: 10,
          choices: [{
            id: "resolve",
            text: "执行全部效果",
            effects: [
              { type: "RESOURCE", key: "NETWORK_CREDIT", amount: "10" },
              { type: "RESOURCE", key: "NETWORK_CREDIT", amount: "0" },
              { type: "ITEM", key: "bamboo_dew", amount: 1 },
              { type: "CULTIVATION", key: "gain", amount: "7" },
              { type: "HISTORY", key: "集成事件历史" },
              { type: "DAOHEART", key: "TRUTH", amount: 2 },
              { type: "STATUS", key: "event_focus", durationMinutes: 5 },
              { type: "STATUS", key: "event_mark" },
            ],
          }],
          description: "覆盖受控事件效果。",
        },
        {
          id: "integration_wrong_room",
          name: "异地事件",
          scope: "CHARACTER",
          trigger: { chance: 1, roomId: "old_lane", activeTime: "ANY" },
          durationMinutes: 10,
          choices: [{ id: "ignore", text: "忽略", effects: [] }],
          description: "覆盖地点限制。",
        },
      ],
    });
    const eventService = new EventService(
      eventCatalog,
      ledger,
      inventory,
      config.timeZone,
    );
    await expect(database.transaction(transaction =>
      eventService.startDynamic(registered.character.id, "missing", transaction),
    )).rejects.toThrow(/未找到动态事件/u);
    await expect(database.transaction(transaction =>
      eventService.startDynamic(
        registered.character.id,
        "integration_wrong_room",
        transaction,
      ),
    )).rejects.toThrow(/位置不满足/u);
    const started = await database.transaction(transaction =>
      eventService.startDynamic(
        registered.character.id,
        "integration_all_effects",
        transaction,
      ),
    );
    const instanceId = started.match(/[0-9a-f-]{36}/u)?.[0];
    expect(instanceId).toBeTruthy();
    expect(await database.transaction(transaction =>
      eventService.startDynamic(
        registered.character.id,
        "integration_all_effects",
        transaction,
      ),
    )).toContain(instanceId);
    await expect(database.transaction(transaction =>
      eventService.choose(
        registered.character.id,
        "missing-instance",
        "resolve",
        "event-missing-instance",
        transaction,
      ),
    )).rejects.toThrow(/实例不存在/u);
    await expect(database.transaction(transaction =>
      eventService.choose(
        registered.character.id,
        instanceId!,
        "missing-choice",
        "event-missing-choice",
        transaction,
      ),
    )).rejects.toThrow(/选项已经停用/u);
    expect(await database.transaction(transaction =>
      eventService.choose(
        registered.character.id,
        instanceId!,
        "resolve",
        "event-all-effects",
        transaction,
      ),
    )).toContain("结果已持久化");
    expect(await database.transaction(transaction =>
      eventService.choose(
        registered.character.id,
        instanceId!,
        "resolve",
        "event-all-effects-repeat",
        transaction,
      ),
    )).toContain("已经结算");
    expect(
      (await ledger.getCharacterWallet(registered.character.id, "NETWORK_CREDIT"))?.balance,
    ).toBe("10");
    expect(
      inventory.list((await Character.findByPk(registered.character.id))!)
        .some(item => item.itemId === "bamboo_dew"),
    ).toBe(true);
    expect((await CharacterCultivation.findByPk(registered.character.id))?.cultivation).toBe("7");
    expect(await ServerHistory.count({ where: { eventType: "DYNAMIC_EVENT" } })).toBe(1);
    expect((await CharacterProgress.findByPk(registered.character.id))?.statusEffectsData)
      .toContain("event_focus");

    const expired = await WorldEventInstance.create({
      definitionId: "integration_all_effects",
      scope: "CHARACTER",
      scopeId: registered.character.id,
      seed: "expired-event",
      phase: "CHOICE",
      status: "ACTIVE",
      stateData: "{}",
      startsAt: new Date(Date.now() - 120_000),
      endsAt: new Date(Date.now() - 60_000),
      settledAt: null,
    });
    await expect(database.transaction(transaction =>
      eventService.choose(
        registered.character.id,
        expired.id,
        "resolve",
        "event-expired",
        transaction,
      ),
    )).rejects.toThrow(/已经过期/u);

    await expect(database.transaction(transaction =>
      eventService.startWorld("missing-world", transaction),
    )).rejects.toThrow(/未找到世界事件/u);
    const worldEvent = await database.transaction(transaction =>
      eventService.startWorld("nine_provinces_aura_tide", transaction),
    );
    expect((await database.transaction(transaction =>
      eventService.startWorld("nine_provinces_aura_tide", transaction),
    )).id).toBe(worldEvent.id);
    worldEvent.stateData = "invalid";
    await worldEvent.save();
    expect(await database.transaction(transaction =>
      eventService.contribute(registered.character.id, worldEvent.id, transaction),
    )).toContain("贡献已经记录");
    expect(await database.transaction(transaction =>
      eventService.contribute(registered.character.id, worldEvent.id, transaction),
    )).toContain("已经为本次");
    await expect(database.transaction(transaction =>
      eventService.contribute(registered.character.id, "missing-world", transaction),
    )).rejects.toThrow(/不存在或已经结束/u);
    await expect(database.transaction(transaction =>
      eventService.settleWorld(worldEvent.id, false, transaction),
    )).rejects.toThrow(/尚未到结算时间/u);
    expect(await database.transaction(transaction =>
      eventService.settleWorld(worldEvent.id, true, transaction),
    )).toContain("1 名参与者");
    expect(await database.transaction(transaction =>
      eventService.settleWorld(worldEvent.id, true, transaction),
    )).toContain("已经结算");
    expect((await eventService.list(registered.character.id)).join(" ")).toContain("集成效果事件");
  });

  it("玩家交易与拍卖覆盖托管、过期、税费、取消和并发唯一成交", async () => {
    const seller = await authentication.register("trade_seller", "交易卖家");
    const buyer = await authentication.register("trade_buyer", "交易买家");
    const rival = await authentication.register("trade_rival", "竞价买家");
    await database.transaction(async transaction => {
      const sellerCharacter = await Character.findByPk(seller.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(sellerCharacter!, catalog.findItem("bamboo_dew")!, 12);
      await sellerCharacter!.save({ transaction });
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      for (const [registered, requestId] of [
        [buyer, "fund-trade-buyer"],
        [rival, "fund-trade-rival"],
      ] as const) {
        const wallet = await ledger.getCharacterWallet(
          registered.character.id,
          "MUNDANE",
          transaction,
        );
        await ledger.transfer({
          fromAccountId: system.id,
          toAccountId: wallet!.id,
          currency: "MUNDANE",
          amount: 1_000_000n,
          reason: "TEST_FUND",
          requestId,
        }, transaction);
      }
    });
    expect(await trade.list(buyer.character.id)).toEqual(["暂无待处理交易。"]);
    expect(await trade.auctionList()).toEqual(["拍卖市场暂无挂单。"]);
    await expect(database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "bamboo_dew",
        0,
        10n,
        "trade-invalid-amount",
        transaction,
      ),
    )).rejects.toThrow(/正数/u);
    await expect(database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "missing-item",
        1,
        10n,
        "trade-invalid-item",
        transaction,
      ),
    )).rejects.toThrow(/物品不存在/u);

    await database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "bamboo_dew",
        1,
        100n,
        "trade-decline",
        transaction,
      ),
    );
    const declined = await PlayerTradeOffer.findOne({ where: { requestId: "trade-decline" } });
    expect((await trade.list(buyer.character.id))[0]).toContain(declined!.id);
    await expect(database.transaction(transaction =>
      trade.decline(rival.character.id, declined!.id, transaction),
    )).rejects.toThrow(/交易不存在/u);
    expect(await database.transaction(transaction =>
      trade.decline(buyer.character.id, declined!.id, transaction),
    )).toContain("物品已退回");
    expect(await database.transaction(transaction =>
      trade.decline(buyer.character.id, declined!.id, transaction),
    )).toContain("已经处理");

    await database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "bamboo_dew",
        1,
        100n,
        "trade-expired",
        transaction,
      ),
    );
    const expiredOffer = await PlayerTradeOffer.findOne({ where: { requestId: "trade-expired" } });
    expiredOffer!.expiresAt = new Date(Date.now() - 1_000);
    await expiredOffer!.save();
    expect(await database.transaction(transaction =>
      trade.accept(
        buyer.character.id,
        expiredOffer!.id,
        "trade-expired-accept",
        transaction,
      ),
    )).toContain("已经过期");

    await database.transaction(transaction =>
      trade.offer(
        seller.character.id,
        buyer.character.publicId,
        "bamboo_dew",
        2,
        200n,
        "trade-accept",
        transaction,
      ),
    );
    const accepted = await PlayerTradeOffer.findOne({ where: { requestId: "trade-accept" } });
    await expect(database.transaction(transaction =>
      trade.accept(rival.character.id, accepted!.id, "trade-wrong-buyer", transaction),
    )).rejects.toThrow(/交易不存在/u);
    expect(await database.transaction(transaction =>
      trade.accept(buyer.character.id, accepted!.id, "trade-accept-settle", transaction),
    )).toContain("交易完成");
    expect(await database.transaction(transaction =>
      trade.accept(buyer.character.id, accepted!.id, "trade-accept-repeat", transaction),
    )).toContain("已经完成");

    await expect(database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "bamboo_dew",
        0,
        19n,
        "auction-invalid",
        transaction,
      ),
    )).rejects.toThrow(/价格不得低于/u);
    await expect(database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "missing-item",
        1,
        100n,
        "auction-missing-item",
        transaction,
      ),
    )).rejects.toThrow(/角色或物品不存在/u);
    await database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "bamboo_dew",
        1,
        100n,
        "auction-success",
        transaction,
      ),
    );
    const sold = await AuctionOrder.findOne({ where: { requestId: "auction-success" } });
    expect((await trade.auctionList())[0]).toContain(sold!.id);
    await expect(database.transaction(transaction =>
      trade.auctionBuy(
        seller.character.id,
        sold!.id,
        "auction-self-buy",
        transaction,
      ),
    )).rejects.toThrow(/自己的挂单/u);
    expect(await database.transaction(transaction =>
      trade.auctionBuy(
        buyer.character.id,
        sold!.id,
        "auction-buy-success",
        transaction,
      ),
    )).toContain("实收 95，税费 5");
    expect(await database.transaction(transaction =>
      trade.auctionCancel(seller.character.id, sold!.id, transaction),
    )).toContain("已经结束");
    await expect(database.transaction(transaction =>
      trade.auctionBuy(
        rival.character.id,
        sold!.id,
        "auction-buy-ended",
        transaction,
      ),
    )).rejects.toThrow(/不存在或已结束/u);

    await database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "bamboo_dew",
        1,
        100n,
        "auction-cancel",
        transaction,
      ),
    );
    const cancelled = await AuctionOrder.findOne({ where: { requestId: "auction-cancel" } });
    await expect(database.transaction(transaction =>
      trade.auctionCancel(buyer.character.id, cancelled!.id, transaction),
    )).rejects.toThrow(/挂单不存在/u);
    expect(await database.transaction(transaction =>
      trade.auctionCancel(seller.character.id, cancelled!.id, transaction),
    )).toContain("物品已退回");
    expect(await database.transaction(transaction =>
      trade.auctionCancel(seller.character.id, cancelled!.id, transaction),
    )).toContain("已经结束");

    await database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "bamboo_dew",
        1,
        100n,
        "auction-expired",
        transaction,
      ),
    );
    const expiredOrder = await AuctionOrder.findOne({ where: { requestId: "auction-expired" } });
    expiredOrder!.expiresAt = new Date(Date.now() - 1_000);
    await expiredOrder!.save();
    expect(await database.transaction(transaction =>
      trade.auctionBuy(
        buyer.character.id,
        expiredOrder!.id,
        "auction-expired-buy",
        transaction,
      ),
    )).toContain("挂单已过期");

    await database.transaction(transaction =>
      trade.auctionSell(
        seller.character.id,
        "bamboo_dew",
        1,
        100n,
        "auction-concurrent",
        transaction,
      ),
    );
    const concurrent = await AuctionOrder.findOne({ where: { requestId: "auction-concurrent" } });
    const concurrentResults = await Promise.allSettled([
      database.transaction(transaction =>
        trade.auctionBuy(
          buyer.character.id,
          concurrent!.id,
          "auction-race-buyer",
          transaction,
        ),
      ),
      database.transaction(transaction =>
        trade.auctionBuy(
          rival.character.id,
          concurrent!.id,
          "auction-race-rival",
          transaction,
        ),
      ),
    ]);
    expect(concurrentResults.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(concurrentResults.filter(result => result.status === "rejected")).toHaveLength(1);
    expect((await concurrent!.reload()).status).toBe("SOLD");
  });

  it("宗门成员、设施、仓库与师徒关系执行完整授权规则", async () => {
    const owner = await authentication.register("sect_owner", "宗门之主");
    const member = await authentication.register("sect_member", "宗门成员");
    const outsider = await authentication.register("sect_outsider", "宗门外客");
    expect(await organizations.status(owner.character.id)).toEqual(["尚未加入宗门。"]);
    expect(await database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "list",
        undefined,
        "mentor-list-empty",
        transaction,
      ),
    )).toEqual(["暂无师徒关系。"]);
    await expect(database.transaction(transaction =>
      organizations.create(owner.character.id, "x", "sect-invalid", transaction),
    )).rejects.toThrow(/宗门名称/u);
    await database.transaction(async transaction => {
      const systemMundane = await ledger.getSystemWallet("MUNDANE", transaction);
      const ownerMundane = await ledger.getCharacterWallet(
        owner.character.id,
        "MUNDANE",
        transaction,
      );
      await ledger.transfer({
        fromAccountId: systemMundane.id,
        toAccountId: ownerMundane!.id,
        currency: "MUNDANE",
        amount: 1_100_000n,
        reason: "TEST_FUND",
        requestId: "fund-sect-owner-complete",
      }, transaction);
      const systemContribution = await ledger.getSystemWallet(
        "SECT_CONTRIBUTION",
        transaction,
      );
      const ownerContribution = await ledger.getCharacterWallet(
        owner.character.id,
        "SECT_CONTRIBUTION",
        transaction,
      );
      await ledger.transfer({
        fromAccountId: systemContribution.id,
        toAccountId: ownerContribution!.id,
        currency: "SECT_CONTRIBUTION",
        amount: 3_000n,
        reason: "TEST_FUND",
        requestId: "fund-sect-contribution",
      }, transaction);
    });
    expect(await database.transaction(transaction =>
      organizations.create(
        owner.character.id,
        "完整测试宗门",
        "sect-create-complete",
        transaction,
      ),
    )).toContain("创建成功");
    const sect = await Organization.findOne({ where: { ownerCharacterId: owner.character.id } });
    await expect(database.transaction(transaction =>
      organizations.create(
        owner.character.id,
        "另一个宗门",
        "sect-create-twice",
        transaction,
      ),
    )).rejects.toThrow(/已经加入宗门/u);
    await expect(database.transaction(transaction =>
      organizations.create(
        outsider.character.id,
        "完整测试宗门",
        "sect-duplicate-name",
        transaction,
      ),
    )).rejects.toThrow(/名称已经存在/u);
    await expect(database.transaction(transaction =>
      organizations.invite(
        outsider.character.id,
        member.character.publicId,
        transaction,
      ),
    )).rejects.toMatchObject({ code: "SECT_MEMBER_REQUIRED" });
    expect(await database.transaction(transaction =>
      organizations.invite(
        owner.character.id,
        member.character.publicId,
        transaction,
      ),
    )).toContain("已邀请");
    expect(await database.transaction(transaction =>
      organizations.invite(
        owner.character.id,
        member.character.publicId,
        transaction,
      ),
    )).toContain("已经是成员或已收到邀请");
    await expect(database.transaction(transaction =>
      organizations.accept(member.character.id, "missing-sect", transaction),
    )).rejects.toThrow(/没有找到宗门邀请/u);
    expect(await database.transaction(transaction =>
      organizations.accept(member.character.id, sect!.id, transaction),
    )).toContain("已经接受");
    await expect(database.transaction(transaction =>
      organizations.accept(member.character.id, sect!.id, transaction),
    )).rejects.toThrow(/已经加入宗门/u);
    await expect(database.transaction(transaction =>
      organizations.appoint(
        member.character.id,
        owner.character.publicId,
        "elder",
        transaction,
      ),
    )).rejects.toMatchObject({ code: "SECT_PERMISSION_DENIED" });
    await expect(database.transaction(transaction =>
      organizations.appoint(
        owner.character.id,
        member.character.publicId,
        "invalid",
        transaction,
      ),
    )).rejects.toMatchObject({ code: "INVALID_SECT_ROLE" });
    await expect(database.transaction(transaction =>
      organizations.appoint(
        owner.character.id,
        outsider.character.publicId,
        "member",
        transaction,
      ),
    )).rejects.toThrow(/目标不是正式/u);
    expect(await database.transaction(transaction =>
      organizations.appoint(
        owner.character.id,
        member.character.publicId,
        "elder",
        transaction,
      ),
    )).toContain("ELDER");

    await expect(database.transaction(transaction =>
      organizations.upgrade(
        owner.character.id,
        "missing-facility",
        "sect-facility-missing",
        transaction,
      ),
    )).rejects.toThrow(/设施不存在/u);
    for (let level = 1; level <= 3; level += 1) {
      expect(await database.transaction(transaction =>
        organizations.upgrade(
          owner.character.id,
          "scripture_hall",
          `sect-scripture-${level}`,
          transaction,
        ),
      )).toContain(`Lv.${level}`);
    }
    expect(await database.transaction(transaction =>
      organizations.upgrade(
        owner.character.id,
        "scripture_hall",
        "sect-scripture-max",
        transaction,
      ),
    )).toContain("最高等级");
    for (let level = 1; level <= 3; level += 1) {
      expect(await database.transaction(transaction =>
        organizations.upgrade(
          owner.character.id,
          "spirit_field",
          `sect-field-${level}`,
          transaction,
        ),
      )).toContain(`Lv.${level}`);
    }

    await database.transaction(async transaction => {
      const character = await Character.findByPk(member.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("bamboo_dew")!, 2);
      await character!.save({ transaction });
      await organizations.warehouse(
        member.character.id,
        "deposit",
        "bamboo_dew",
        2,
        transaction,
      );
    });
    await OrganizationMember.update(
      { role: "MEMBER" },
      { where: { characterId: member.character.id } },
    );
    await expect(database.transaction(transaction =>
      organizations.warehouse(
        member.character.id,
        "withdraw",
        "bamboo_dew",
        1,
        transaction,
      ),
    )).rejects.toMatchObject({ code: "SECT_PERMISSION_DENIED" });
    await expect(database.transaction(transaction =>
      organizations.warehouse(
        owner.character.id,
        "withdraw",
        "bamboo_dew",
        3,
        transaction,
      ),
    )).rejects.toThrow(/数量不足/u);
    expect(await database.transaction(transaction =>
      organizations.warehouse(
        owner.character.id,
        "withdraw",
        "bamboo_dew",
        2,
        transaction,
      ),
    )).toContain("取出成功");
    expect((await organizations.status(owner.character.id)).join(" ")).toContain("scripture_hall Lv.3");

    await expect(database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "propose",
        undefined,
        "mentor-no-target",
        transaction,
      ),
    )).rejects.toThrow(/请指定玩家/u);
    await expect(database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "propose",
        member.character.publicId,
        "mentor-low-realm",
        transaction,
      ),
    )).rejects.toThrow(/至少需达到开脉境/u);
    await CharacterCultivation.update(
      { realmId: "meridian" },
      { where: { characterId: owner.character.id } },
    );
    expect((await database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "propose",
        member.character.publicId,
        "mentor-propose-complete",
        transaction,
      ),
    ))[0]).toContain("收徒邀请");
    const relation = await MentorRelation.findOne({ where: { requestId: "mentor-propose-complete" } });
    await expect(database.transaction(transaction =>
      organizations.mentor(
        outsider.character.id,
        "accept",
        relation!.id,
        "mentor-accept-denied",
        transaction,
      ),
    )).rejects.toThrow(/无法接受/u);
    expect((await database.transaction(transaction =>
      organizations.mentor(
        member.character.id,
        "accept",
        relation!.id,
        "mentor-accept-complete",
        transaction,
      ),
    ))[0]).toContain("ACTIVE");
    expect((await database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "list",
        undefined,
        "mentor-list-complete",
        transaction,
      ),
    ))[0]).toContain("ACTIVE");
    await expect(database.transaction(transaction =>
      organizations.mentor(
        outsider.character.id,
        "end",
        relation!.id,
        "mentor-end-denied",
        transaction,
      ),
    )).rejects.toThrow(/无法结束他人/u);
    expect((await database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "end",
        relation!.id,
        "mentor-end-complete",
        transaction,
      ),
    ))[0]).toContain("ENDED");
    await expect(database.transaction(transaction =>
      organizations.mentor(
        owner.character.id,
        "invalid",
        relation!.id,
        "mentor-invalid-action",
        transaction,
      ),
    )).rejects.toThrow(/操作仅支持/u);
  });

  it("聊天频道、屏蔽、禁言、私聊回复、群聊和历史可见性完整生效", async () => {
    const alice = await authentication.register("chat_alice", "聊天甲");
    const bob = await authentication.register("chat_bob", "聊天乙");
    const charlie = await authentication.register("chat_charlie", "聊天丙");
    const published: Array<{ recipients: readonly string[]; message: string }> = [];
    const onlineIds = [alice.character.id, bob.character.id, charlie.character.id];
    const live: LiveMessagePublisher = {
      onlineCharacterIds: () => onlineIds,
      publish: (recipients, message) => {
        published.push({
          recipients,
          message: typeof message === "string" ? message : message.fallback,
        });
      },
    };
    const chatService = new ChatService(catalog, live, targets);
    await expect(database.transaction(transaction =>
      chatService.send(alice.character.id, "world", " ", transaction),
    )).rejects.toThrow(/消息长度/u);
    await expect(database.transaction(transaction =>
      chatService.send(alice.character.id, "world", "x".repeat(501), transaction),
    )).rejects.toThrow(/消息长度/u);
    await expect(database.transaction(transaction =>
      chatService.send("missing-character", "world", "消息", transaction),
    )).rejects.toThrow(/角色不存在/u);

    await database.transaction(transaction =>
      social.block(
        bob.character.id,
        "add",
        alice.character.publicId,
        transaction,
      ),
    );
    expect(await database.transaction(transaction =>
      chatService.send(alice.character.id, "world", "世界消息", transaction),
    )).toContain("世界频道");
    expect(published.at(-1)?.recipients).not.toContain(bob.character.id);
    expect(await database.transaction(transaction =>
      chatService.send(alice.character.id, "city", "城市消息", transaction),
    )).toContain("城市频道");
    expect(await database.transaction(transaction =>
      chatService.send(alice.character.id, "nearby", "附近消息", transaction),
    )).toContain("附近频道");
    await expect(database.transaction(transaction =>
      chatService.tell(
        alice.character.id,
        bob.character.publicId,
        "被屏蔽私聊",
        transaction,
      ),
    )).rejects.toThrow(/拒收/u);
    await database.transaction(transaction =>
      social.block(
        bob.character.id,
        "remove",
        alice.character.publicId,
        transaction,
      ),
    );
    expect(await database.transaction(transaction =>
      chatService.tell(
        alice.character.id,
        bob.character.publicId,
        "私聊消息",
        transaction,
      ),
    )).toContain("你对 聊天乙");
    expect(await database.transaction(transaction =>
      chatService.reply(alice.character.id, "继续补充", transaction),
    )).toContain("聊天乙");
    expect(await database.transaction(transaction =>
      chatService.reply(bob.character.id, "收到回复", transaction),
    )).toContain("聊天甲");
    await expect(database.transaction(transaction =>
      chatService.reply(charlie.character.id, "没有上下文", transaction),
    )).rejects.toThrow(/没有可以回复/u);

    await expect(database.transaction(transaction =>
      chatService.group(charlie.character.id, "未入群消息", transaction),
    )).rejects.toThrow(/尚未加入群组/u);
    await database.transaction(transaction =>
      social.group(alice.character.id, "create", ["聊天测试群"], transaction),
    );
    await database.transaction(transaction =>
      social.group(
        alice.character.id,
        "invite",
        [bob.character.publicId],
        transaction,
      ),
    );
    await database.transaction(transaction =>
      social.group(bob.character.id, "accept", [], transaction),
    );
    expect(await database.transaction(transaction =>
      chatService.group(alice.character.id, "群组消息", transaction),
    )).toContain("群组消息已发送");
    expect((await chatService.history(alice.character.id, 0)).join(" ")).toContain("世界消息");
    expect((await chatService.history(alice.character.id, 100)).join(" ")).toContain("群组消息");
    expect(await chatService.who()).toHaveLength(3);

    const account = await Account.findByPk(alice.account.id);
    account!.mutedUntil = new Date(Date.now() + 60_000);
    await account!.save();
    await expect(database.transaction(transaction =>
      chatService.send(alice.character.id, "world", "禁言消息", transaction),
    )).rejects.toThrow(/已被禁言/u);
    account!.mutedUntil = null;
    await account!.save();
    await CharacterProfile.destroy({ where: { characterId: charlie.character.id } });
    await expect(database.transaction(transaction =>
      chatService.send(charlie.character.id, "world", "无位置消息", transaction),
    )).rejects.toThrow(/位置不存在/u);
    expect(await ChatMessage.count()).toBeGreaterThanOrEqual(7);
  });

  it("玩家寻址、好友、屏蔽、结契和群组覆盖完整授权与错误分支", async () => {
    const alice = await authentication.register("social_alice", "社交甲");
    const bob = await authentication.register("social_bob", "社交乙");
    const carol = await authentication.register("social_carol", "社交丙");
    const dave = await authentication.register("social_dave", "社交丁");
    const sameOne = await authentication.register("social_same_one", "同名修士");
    await authentication.register("social_same_two", "同名修士");
    expect((await targets.resolve(alice.character.publicId.toLowerCase())).id)
      .toBe(alice.character.id);
    expect((await targets.resolve("社交乙")).id).toBe(bob.character.id);
    await expect(targets.resolve(alice.character.publicId, alice.character.id))
      .rejects.toThrow(/未找到玩家/u);
    await expect(targets.resolve("同名修士")).rejects.toThrow(/昵称不唯一/u);
    await expect(targets.resolve("不存在的玩家")).rejects.toThrow(/未找到玩家/u);
    expect(sameOne.character.name).toBe("同名修士");

    expect(await database.transaction(transaction =>
      social.friend(alice.character.id, "list", undefined, transaction),
    )).toEqual([]);
    await expect(database.transaction(transaction =>
      social.friend(alice.character.id, "add", undefined, transaction),
    )).rejects.toThrow(/请指定玩家/u);
    expect(await database.transaction(transaction =>
      social.friend(
        alice.character.id,
        "add",
        bob.character.publicId,
        transaction,
      ),
    )).toContain("好友请求");
    await expect(database.transaction(transaction =>
      social.friend(
        carol.character.id,
        "accept",
        alice.character.publicId,
        transaction,
      ),
    )).rejects.toThrow(/没有对应/u);
    expect(await database.transaction(transaction =>
      social.friend(
        bob.character.id,
        "accept",
        alice.character.publicId,
        transaction,
      ),
    )).toContain("已接受");
    expect(await database.transaction(transaction =>
      social.friend(
        alice.character.id,
        "add",
        bob.character.publicId,
        transaction,
      ),
    )).toContain("已经是好友");
    expect((await database.transaction(transaction =>
      social.friend(alice.character.id, "list", undefined, transaction),
    ) as string[])[0]).toContain("社交乙");
    await expect(database.transaction(transaction =>
      social.friend(
        alice.character.id,
        "invalid",
        bob.character.publicId,
        transaction,
      ),
    )).rejects.toThrow(/好友操作无效/u);
    expect(await database.transaction(transaction =>
      social.friend(
        alice.character.id,
        "remove",
        bob.character.publicId,
        transaction,
      ),
    )).toContain("已移除");

    expect(await database.transaction(transaction =>
      social.block(alice.character.id, "list", undefined, transaction),
    )).toEqual([]);
    await expect(database.transaction(transaction =>
      social.block(alice.character.id, "add", undefined, transaction),
    )).rejects.toThrow(/请指定玩家/u);
    expect(await database.transaction(transaction =>
      social.block(
        bob.character.id,
        "add",
        alice.character.publicId,
        transaction,
      ),
    )).toContain("已屏蔽");
    expect((await database.transaction(transaction =>
      social.block(bob.character.id, "list", undefined, transaction),
    ) as string[])[0]).toContain("社交甲");
    await expect(database.transaction(transaction =>
      social.contract(
        alice.character.id,
        "propose",
        bob.character.publicId,
        transaction,
      ),
    )).rejects.toThrow(/对方拒绝/u);
    expect(await database.transaction(transaction =>
      social.block(
        bob.character.id,
        "remove",
        alice.character.publicId,
        transaction,
      ),
    )).toContain("取消屏蔽");
    await expect(database.transaction(transaction =>
      social.block(
        bob.character.id,
        "invalid",
        alice.character.publicId,
        transaction,
      ),
    )).rejects.toThrow(/屏蔽操作无效/u);

    expect(await database.transaction(transaction =>
      social.contract(alice.character.id, "status", undefined, transaction),
    )).toEqual([]);
    await expect(database.transaction(transaction =>
      social.contract(alice.character.id, "propose", undefined, transaction),
    )).rejects.toThrow(/请指定玩家/u);
    await database.transaction(transaction =>
      social.contract(
        alice.character.id,
        "propose",
        bob.character.publicId,
        transaction,
      ),
    );
    const rejected = await ContractRecord.findOne({
      where: { initiatorId: alice.character.id, recipientId: bob.character.id },
      order: [["createdAt", "DESC"]],
    });
    await expect(database.transaction(transaction =>
      social.contract(carol.character.id, "accept", rejected!.id, transaction),
    )).rejects.toThrow(/无法处理/u);
    expect(await database.transaction(transaction =>
      social.contract(bob.character.id, "reject", rejected!.id, transaction),
    )).toContain("拒绝结契");
    await expect(database.transaction(transaction =>
      social.contract(alice.character.id, "cancel", rejected!.id, transaction),
    )).rejects.toThrow(/无法取消/u);
    await expect(database.transaction(transaction =>
      social.contract(alice.character.id, "accept", "missing", transaction),
    )).rejects.toThrow(/契约不存在/u);

    await database.transaction(transaction =>
      social.contract(
        alice.character.id,
        "propose",
        bob.character.publicId,
        transaction,
      ),
    );
    const active = await ContractRecord.findOne({
      where: { initiatorId: alice.character.id, recipientId: bob.character.id, status: "PENDING" },
      order: [["createdAt", "DESC"]],
    });
    expect(await database.transaction(transaction =>
      social.contract(bob.character.id, "accept", active!.id, transaction),
    )).toContain("结契成功");
    expect((await database.transaction(transaction =>
      social.contract(alice.character.id, "status", undefined, transaction),
    ) as string[])[0]).toContain("ACTIVE");
    expect(await database.transaction(transaction =>
      social.contract(alice.character.id, "cancel", active!.id, transaction),
    )).toContain("契约已取消");
    await expect(database.transaction(transaction =>
      social.contract(alice.character.id, "invalid", active!.id, transaction),
    )).rejects.toThrow(/契约操作无效/u);

    await expect(database.transaction(transaction =>
      social.group(dave.character.id, "accept", [], transaction),
    )).rejects.toThrow(/没有群组邀请/u);
    await expect(database.transaction(transaction =>
      social.group(alice.character.id, "create", ["x"], transaction),
    )).rejects.toThrow(/群组名需/u);
    expect(await database.transaction(transaction =>
      social.group(alice.character.id, "create", ["社交甲群"], transaction),
    )).toContain("创建成功");
    await expect(database.transaction(transaction =>
      social.group(alice.character.id, "create", ["重复群"], transaction),
    )).rejects.toThrow(/已有群组/u);
    expect(await database.transaction(transaction =>
      social.group(bob.character.id, "create", ["社交乙群"], transaction),
    )).toContain("创建成功");
    await expect(database.transaction(transaction =>
      social.group(
        alice.character.id,
        "invite",
        [bob.character.publicId],
        transaction,
      ),
    )).rejects.toThrow(/目标已有群组/u);
    expect(await database.transaction(transaction =>
      social.group(
        alice.character.id,
        "invite",
        [carol.character.publicId],
        transaction,
      ),
    )).toContain("已邀请");
    expect(await database.transaction(transaction =>
      social.group(
        alice.character.id,
        "invite",
        [carol.character.publicId],
        transaction,
      ),
    )).toContain("已邀请");
    expect(await database.transaction(transaction =>
      social.group(carol.character.id, "accept", [], transaction),
    )).toContain("已加入");
    expect((await database.transaction(transaction =>
      social.group(alice.character.id, "members", [], transaction),
    ) as string[]).join(" ")).toContain("社交丙");
    await expect(database.transaction(transaction =>
      social.group(carol.character.id, "announce", ["无权限"], transaction),
    )).rejects.toThrow(/权限不足/u);
    expect(await database.transaction(transaction =>
      social.group(alice.character.id, "announce", ["正式公告"], transaction),
    )).toContain("公告已更新");
    await expect(database.transaction(transaction =>
      social.group(
        carol.character.id,
        "appoint",
        [alice.character.publicId, "officer"],
        transaction,
      ),
    )).rejects.toThrow(/只有群主/u);
    await expect(database.transaction(transaction =>
      social.group(
        alice.character.id,
        "appoint",
        [carol.character.publicId, "invalid"],
        transaction,
      ),
    )).rejects.toThrow(/职位仅支持/u);
    await expect(database.transaction(transaction =>
      social.group(
        alice.character.id,
        "appoint",
        [dave.character.publicId, "member"],
        transaction,
      ),
    )).rejects.toThrow(/目标不在群组/u);
    expect(await database.transaction(transaction =>
      social.group(
        alice.character.id,
        "appoint",
        [carol.character.publicId, "officer"],
        transaction,
      ),
    )).toContain("OFFICER");
    expect(await database.transaction(transaction =>
      social.group(carol.character.id, "announce", ["管理员公告"], transaction),
    )).toContain("公告已更新");
    await expect(database.transaction(transaction =>
      social.group(alice.character.id, "leave", [], transaction),
    )).rejects.toThrow(/群主不能直接退出/u);
    expect(await database.transaction(transaction =>
      social.group(carol.character.id, "leave", [], transaction),
    )).toContain("已退出群组");
    await expect(database.transaction(transaction =>
      social.group(alice.character.id, "invalid", [], transaction),
    )).rejects.toThrow(/群组操作无效/u);
  });

  it("正式四艺与终局地图按境界、凭证和已完成任务逐层开放", async () => {
    const registered = await authentication.register("endgame_gate", "门禁试行者");
    const characterId = registered.character.id;
    await CharacterProfile.update(
      { roomId: "artifact_street" },
      { where: { characterId } },
    );
    await CharacterCultivation.update(
      { realmId: "breath" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    await CharacterCultivation.update(
      { realmId: "meridian" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await QuestInstance.create({
      characterId,
      questId: "equipment_orientation",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("artisan_crossroads");

    await CharacterProfile.update(
      { roomId: "ascension_terrace" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "up", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    expect((await CharacterProfile.findByPk(characterId))?.roomId).toBe(
      "ascension_terrace",
    );

    await CharacterCultivation.update(
      { realmId: "void_refining" },
      { where: { characterId } },
    );
    expect((await database.transaction(transaction =>
      world.move(characterId, "up", transaction),
    )).id).toBe("heaven_gate_transit");

    await CharacterProfile.update(
      { roomId: "starship_dock" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await QuestInstance.create({
      characterId,
      questId: "heaven_gate_registration",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("star_sea_beacon");

    await CharacterProfile.update(
      { roomId: "boundary_watch" },
      { where: { characterId } },
    );
    await CharacterCultivation.update(
      { realmId: "dao_integration" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    const prerequisite = await QuestInstance.create({
      characterId,
      questId: "starsea_navigation",
      periodKey: "ONCE",
      status: "READY",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: null,
    });
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    prerequisite.status = "COMPLETED";
    prerequisite.completedAt = new Date();
    await prerequisite.save();
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("dao_ruins_gate");

    await CharacterProfile.update(
      { roomId: "law_fragment_court" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await expect(database.transaction(transaction =>
      world.move(characterId, "north", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await QuestInstance.create({
      characterId,
      questId: "dao_ruins_entry",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("causality_bridge");
    await CharacterProfile.update(
      { roomId: "law_fragment_court" },
      { where: { characterId } },
    );
    expect((await database.transaction(transaction =>
      world.move(characterId, "north", transaction),
    )).id).toBe("myriad_mirror_hall");

    await CharacterProfile.update(
      { roomId: "heaven_measure_terrace" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    await CharacterCultivation.update(
      { realmId: "mahayana" },
      { where: { characterId } },
    );
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("origin_furnace");
    await expect(database.transaction(transaction =>
      world.move(characterId, "north", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    await CharacterCultivation.update(
      { realmId: "tribulation_crossing" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "north", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await QuestInstance.create({
      characterId,
      questId: "origin_furnace_vigil",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    expect((await database.transaction(transaction =>
      world.move(characterId, "north", transaction),
    )).id).toBe("final_tribulation_field");
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    await CharacterCultivation.update(
      { realmId: "true_immortal" },
      { where: { characterId } },
    );
    await expect(database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    await QuestInstance.create({
      characterId,
      questId: "season_heaven_trial",
      periodKey: "S:v15_celestial_ladder",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    expect((await database.transaction(transaction =>
      world.move(characterId, "east", transaction),
    )).id).toBe("ascendant_platform");
  });

  it("内容门禁激活会幂等迁出门后旧角色并保留满足条件者", async () => {
    const low = await authentication.register("legacy_gate_low", "旧区滞留者");
    const qualified = await authentication.register(
      "legacy_gate_ready",
      "合规守界者",
    );
    await CharacterProfile.update(
      { roomId: "law_fragment_court" },
      { where: { characterId: [low.character.id, qualified.character.id] } },
    );
    await CharacterCultivation.update(
      { realmId: "dao_integration" },
      { where: { characterId: qualified.character.id } },
    );
    await database.transaction(async transaction => {
      await QuestInstance.create({
        characterId: qualified.character.id,
        questId: "heaven_gate_registration",
        periodKey: "ONCE",
        status: "COMPLETED",
        progressData: "{}",
        acceptedAt: new Date("2026-07-18T00:00:00.000Z"),
        completedAt: new Date("2026-07-18T00:01:00.000Z"),
      }, { transaction });
      await QuestInstance.create({
        characterId: qualified.character.id,
        questId: "starsea_navigation",
        periodKey: "ONCE",
        status: "COMPLETED",
        progressData: "{}",
        acceptedAt: new Date("2026-07-18T00:00:00.000Z"),
        completedAt: new Date("2026-07-18T00:01:00.000Z"),
      }, { transaction });
    });
    const reconciler = new RoomGateActivationReconciler(inventory);
    const context = {
      changes: [{
        packId: "v16_gameplay_closure",
        beforeChecksum: "sha256:before",
        afterChecksum: "sha256:after",
        beforeEnabled: true,
        afterEnabled: true,
      }],
      databaseNow: new Date("2026-07-19T02:00:00.000Z"),
    } as const;
    await database.transaction(transaction =>
      reconciler.reconcile(catalog, context, transaction));
    expect((await CharacterProfile.findByPk(low.character.id))?.roomId).toBe(
      catalog.defaultRoomId,
    );
    expect(
      (await CharacterProfile.findByPk(qualified.character.id))?.roomId,
    ).toBe("law_fragment_court");
    const history = await ServerHistory.findAll({
      where: { eventType: "ROOM_GATE_RELOCATE" },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      actorCharacterId: low.character.id,
      createdAt: context.databaseNow,
    });
    expect(JSON.parse(history[0]!.metadata!)).toMatchObject({
      sourceRoomId: "law_fragment_court",
      targetRoomId: catalog.defaultRoomId,
      databaseNow: context.databaseNow.toISOString(),
    });
    await database.transaction(transaction =>
      reconciler.reconcile(catalog, context, transaction));
    expect(await ServerHistory.count({
      where: { eventType: "ROOM_GATE_RELOCATE" },
    })).toBe(1);
  });

  it("世界移动、准入条件、对话、交互、附近玩家和地图完整执行", async () => {
    const traveler = await authentication.register("world_traveler", "世界行者");
    const neighbor = await authentication.register("world_neighbor", "附近道友");
    const hour = Number(new Intl.DateTimeFormat("en-US", {
      timeZone: config.timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()));
    const oppositeTime = hour >= 6 && hour < 18 ? "NIGHT" : "DAY";
    const worldCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: "integration_start",
      items: [...catalog.items],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
      rooms: [
        {
          id: "integration_start",
          areaId: "integration_city",
          name: "测试起点",
          description: "用于世界服务集成测试。",
          aura: 1,
          danger: 0,
          exits: [
            { direction: "north", target: "realm_gate" },
            { direction: "east", target: "item_gate" },
            { direction: "northeast", target: "quest_gate" },
            { direction: "southeast", target: "unique_item_gate" },
            { direction: "south", target: "time_gate" },
            { direction: "west", target: "removed_room" },
          ],
          npcs: [
            {
              id: "guide_npc",
              name: "测试向导",
              description: "负责对话测试。",
              dialogue: "基础问候。",
            },
            {
              id: "plain_npc",
              name: "普通路人",
              description: "只有基础描述。",
            },
          ],
          objects: [{
            id: "test_stone",
            name: "测试石碑",
            description: "石碑描述。",
            dialogue: "石碑显出一行字。",
          }],
        },
        {
          id: "realm_gate",
          areaId: "integration_city",
          name: "境界门",
          description: "需要养气境。",
          aura: 2,
          danger: 1,
          exits: [{ direction: "south", target: "integration_start" }],
          npcs: [],
          objects: [],
          entryConditions: [{ type: "REALM", value: "breath" }],
        },
        {
          id: "item_gate",
          areaId: "integration_city",
          name: "凭证门",
          description: "需要竹露。",
          aura: 2,
          danger: 1,
          exits: [{ direction: "west", target: "integration_start" }],
          npcs: [],
          objects: [],
          entryConditions: [{ type: "ITEM", value: "bamboo_dew" }],
        },
        {
          id: "quest_gate",
          areaId: "integration_city",
          name: "任务门",
          description: "需要完成新人任务。",
          aura: 2,
          danger: 1,
          exits: [{ direction: "southwest", target: "integration_start" }],
          npcs: [],
          objects: [],
          entryConditions: [{ type: "QUEST", value: "newcomer_path" }],
        },
        {
          id: "unique_item_gate",
          areaId: "integration_city",
          name: "唯一物品门",
          description: "需要持有有效的唯一物品实例。",
          aura: 2,
          danger: 1,
          exits: [{ direction: "northwest", target: "integration_start" }],
          npcs: [],
          objects: [],
          entryConditions: [{
            type: "ITEM",
            value: "prototype_spirit_terminal",
          }],
        },
        {
          id: "time_gate",
          areaId: "integration_city",
          name: "时辰门",
          description: "当前时段关闭。",
          aura: 2,
          danger: 1,
          exits: [{ direction: "north", target: "integration_start" }],
          npcs: [],
          objects: [],
          activeTime: oppositeTime,
        },
        {
          id: "quiet_room",
          areaId: "integration_city",
          name: "无出口静室",
          description: "没有出口。",
          aura: 0,
          danger: 0,
          exits: [],
          npcs: [],
          objects: [],
        },
      ],
      dialogues: [{
        id: "guide_dialogue",
        npcId: "guide_npc",
        startNodeId: "start",
        nodes: [{
          id: "start",
          text: "这是结构化对话。",
          choices: [{ id: "continue", text: "继续", effects: [] }],
        }],
      }],
    });
    const worldService = new WorldService(
      worldCatalog,
      quests,
      inventory,
      config.timeZone,
    );
    await CharacterProfile.update(
      { roomId: "integration_start" },
      { where: { characterId: traveler.character.id } },
    );
    await CharacterProfile.destroy({ where: { characterId: neighbor.character.id } });
    expect((await worldService.ensureProfile(neighbor.character.id)).roomId)
      .toBe("integration_start");
    expect((await worldService.currentRoom(traveler.character.id)).id)
      .toBe("integration_start");
    expect(worldService.describe(worldCatalog.getRoom("integration_start")!).join(" "))
      .toContain("测试向导");
    expect(worldService.describe(worldCatalog.getRoom("quiet_room")!).at(-1))
      .toBe("出口：无");
    expect(worldService.mapLines()).toHaveLength(7);
    expect(worldService.mapLines().join("\n")).toContain(
      "需完成：灵网新人登记",
    );
    expect(worldService.mapView("integration_start").rooms.find(
      room => room.id === "quest_gate",
    )?.entryConditions).toEqual([{
      type: "QUEST",
      value: "newcomer_path",
      label: "需完成：灵网新人登记",
    }]);
    expect((await worldService.players(traveler.character.id)).join(" "))
      .toContain("附近道友");
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "up", transaction),
    )).rejects.toThrow(/无法向/u);
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "west", transaction),
    )).rejects.toThrow(/出口目标不存在/u);
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "北", transaction),
    )).rejects.toMatchObject({ code: "ROOM_REALM_REQUIRED" });
    await CharacterCultivation.update(
      { realmId: "breath" },
      { where: { characterId: traveler.character.id } },
    );
    expect((await database.transaction(transaction =>
      worldService.move(traveler.character.id, "n", transaction),
    )).id).toBe("realm_gate");
    await CharacterProfile.update(
      { roomId: "integration_start" },
      { where: { characterId: traveler.character.id } },
    );
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "east", transaction),
    )).rejects.toMatchObject({ code: "ROOM_ITEM_REQUIRED" });
    await database.transaction(async transaction => {
      const character = await Character.findByPk(traveler.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("bamboo_dew")!, 1);
      await character!.save({ transaction });
    });
    expect((await database.transaction(transaction =>
      worldService.move(traveler.character.id, "东", transaction),
    )).id).toBe("item_gate");
    await CharacterProfile.update(
      { roomId: "integration_start" },
      { where: { characterId: traveler.character.id } },
    );
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "ne", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    expect(await quests.hasCompletedEver(
      traveler.character.id,
      "newcomer_path",
    )).toBe(false);
    const questGateInstance = await QuestInstance.create({
      characterId: traveler.character.id,
      questId: "newcomer_path",
      periodKey: "ONCE",
      status: "READY",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: null,
    });
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "northeast", transaction),
    )).rejects.toMatchObject({ code: "ROOM_QUEST_REQUIRED" });
    questGateInstance.status = "COMPLETED";
    questGateInstance.completedAt = new Date();
    await questGateInstance.save();
    expect(await database.transaction(transaction => quests.hasCompletedEver(
      traveler.character.id,
      "newcomer_path",
      transaction,
    ))).toBe(true);
    expect((await database.transaction(transaction =>
      worldService.move(traveler.character.id, "东北", transaction),
    )).id).toBe("quest_gate");
    await CharacterProfile.update(
      { roomId: "integration_start" },
      { where: { characterId: traveler.character.id } },
    );
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "southeast", transaction),
    )).rejects.toMatchObject({ code: "ROOM_ITEM_REQUIRED" });
    await ItemInstance.create({
      characterId: traveler.character.id,
      itemId: "prototype_spirit_terminal",
      bound: true,
      expiresAt: new Date(Date.now() - 60_000),
      state: "EQUIPPED",
      propertiesData: "{}",
    });
    await CharacterEquipment.create({
      characterId: traveler.character.id,
      slot: "ACCESSORY",
      itemId: "prototype_spirit_terminal",
    });
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "southeast", transaction),
    )).rejects.toMatchObject({ code: "ROOM_ITEM_REQUIRED" });
    await ItemInstance.create({
      characterId: traveler.character.id,
      itemId: "prototype_spirit_terminal",
      bound: true,
      expiresAt: null,
      state: "EQUIPPED",
      propertiesData: "{}",
    });
    expect((await database.transaction(transaction =>
      worldService.move(traveler.character.id, "东南", transaction),
    )).id).toBe("unique_item_gate");
    await CharacterProfile.update(
      { roomId: "integration_start" },
      { where: { characterId: traveler.character.id } },
    );
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "south", transaction),
    )).rejects.toThrow(/只在/u);

    expect(await database.transaction(transaction =>
      worldService.talk(traveler.character.id, "测试向导", transaction),
    )).toContain("结构化对话");
    expect(await database.transaction(transaction =>
      worldService.talk(traveler.character.id, "plain_npc", transaction),
    )).toContain("只有基础描述");
    await expect(database.transaction(transaction =>
      worldService.talk(traveler.character.id, "不存在人物", transaction),
    )).rejects.toThrow(/这里没有人物/u);
    expect(await database.transaction(transaction =>
      worldService.interact(traveler.character.id, "测试石碑", transaction),
    )).toContain("石碑显出");
    await expect(database.transaction(transaction =>
      worldService.interact(traveler.character.id, "不存在对象", transaction),
    )).rejects.toThrow(/没有可交互对象/u);

    await CharacterProfile.update(
      { roomId: "removed_room" },
      { where: { characterId: traveler.character.id } },
    );
    expect((await worldService.currentRoom(traveler.character.id)).id)
      .toBe("integration_start");
    await expect(database.transaction(transaction =>
      worldService.move(traveler.character.id, "north", transaction),
    )).rejects.toThrow(/当前位置数据不存在/u);
  });

  it("背包堆叠、唯一实例、消耗效果与装备替换覆盖完整边界", async () => {
    const registered = await authentication.register("inventory_player", "背包修士");
    const characterId = registered.character.id;
    expect(inventory.parse("invalid")).toEqual({ version: 1, stacks: [] });
    expect(inventory.parse('{"version":2,"stacks":[]}')).toEqual({ version: 1, stacks: [] });
    expect(inventory.parse(JSON.stringify({
      version: 1,
      stacks: [
        { itemId: "bamboo_dew", quantity: 2 },
        { itemId: 1, quantity: 2 },
        { itemId: "bread", quantity: 0 },
      ],
    }))).toEqual({ version: 1, stacks: [{ itemId: "bamboo_dew", quantity: 2 }] });
    const character = await Character.findByPk(characterId);
    const stackItem = {
      ...catalog.findItem("bamboo_dew")!,
      id: "limited_stack",
      name: "限量堆叠物",
      stackLimit: 2,
      unique: false,
    };
    expect(() => inventory.add(character!, stackItem, 0)).toThrow(/数量必须/u);
    inventory.add(character!, stackItem, 1);
    inventory.add(character!, stackItem, 1);
    expect(() => inventory.add(character!, stackItem, 1)).toThrow(/超过上限/u);
    const fresh = await Character.findByPk(characterId);
    expect(() => inventory.add(fresh!, stackItem, 3)).toThrow(/超过上限/u);
    const uniqueDefinition = {
      ...catalog.findItem("prototype_spirit_terminal")!,
      id: "integration_unique",
      name: "集成唯一法器",
      binding: "ON_PICKUP" as const,
      expiresAfterMinutes: 5,
      unique: true,
    };
    expect(() => inventory.add(character!, uniqueDefinition, 1)).toThrow(/唯一物品/u);
    await expect(database.transaction(transaction =>
      inventory.addUnique(
        characterId,
        catalog.findItem("bamboo_dew")!,
        transaction,
      ),
    )).rejects.toThrow(/不是唯一/u);
    const unique = await database.transaction(transaction =>
      inventory.addUnique(
        characterId,
        uniqueDefinition,
        transaction,
        { origin: "integration" },
      ),
    );
    expect(unique).toMatchObject({ bound: true, state: "ACTIVE" });
    expect(unique.expiresAt).not.toBeNull();
    expect((await inventory.uniqueItems(characterId))[0]).toMatchObject({
      known: false,
      name: "未知物品(integration_unique)",
      bound: true,
    });

    const energyItem = catalog.items.find(item => item.effect.type === "ENERGY")!;
    const knowledgeItem = catalog.items.find(item => item.effect.type === "KNOWLEDGE")!;
    const rankItem = catalog.items.find(item => item.effect.type === "RANK")!;
    const equipmentItems = catalog.items.filter(
      item => item.equipment?.slot === "WEAPON" && !item.unique,
    );
    expect(equipmentItems.length).toBeGreaterThanOrEqual(2);
    character!.inventoryData = JSON.stringify({
      version: 1,
      stacks: [
        { itemId: energyItem.id, quantity: 2 },
        { itemId: knowledgeItem.id, quantity: 2 },
        { itemId: rankItem.id, quantity: 2 },
        { itemId: equipmentItems[0]!.id, quantity: 1 },
        { itemId: equipmentItems[1]!.id, quantity: 1 },
        { itemId: "removed_stack", quantity: 1 },
      ],
    });
    character!.energy = 10;
    character!.knowledge = "0";
    character!.rank = 1;
    await character!.save();
    expect(inventory.list(character!).some(line => !line.known && line.itemId === "removed_stack"))
      .toBe(true);
    expect(() => inventory.consume(character!, "missing-item", 1)).toThrow(/未找到物品/u);
    expect(() => inventory.consume(character!, equipmentItems[0]!.id, 1)).toThrow(/equipment equip/u);
    expect(() => inventory.consume(character!, "reef_iron", 1)).toThrow(/不能直接使用/u);
    expect(inventory.consume(character!, energyItem.id, 2)).toContain("体力增加");
    expect(inventory.consume(character!, knowledgeItem.id, 1)).toContain("学识增加");
    expect(inventory.consume(character!, rankItem.id, 1)).toContain("论道星级增加");
    expect(() => inventory.take(character!, rankItem, 2)).toThrow(/数量不足/u);
    inventory.take(character!, rankItem, 1);
    expect(inventory.list(character!).some(line => line.itemId === rankItem.id)).toBe(false);
    for (const item of [energyItem, knowledgeItem, rankItem, equipmentItems[0]!]) {
      expect(inventory.describeEffect(item)).toBeTruthy();
    }
    expect(inventory.describeEffect(catalog.findItem("reef_iron")!)).toBe("不可直接使用");
    await character!.save();

    expect(await equipment.list(characterId)).toEqual(["当前没有装备任何物品。"]);
    await expect(database.transaction(transaction =>
      equipment.equip(characterId, "missing-item", transaction),
    )).rejects.toThrow(/未找到可装备/u);
    await expect(database.transaction(transaction =>
      equipment.equip("missing-character", equipmentItems[0]!.id, transaction),
    )).rejects.toThrow(/角色不存在/u);
    expect(await database.transaction(transaction =>
      equipment.equip(characterId, equipmentItems[0]!.id, transaction),
    )).toContain("已在 WEAPON");
    expect(await database.transaction(transaction =>
      equipment.equip(characterId, equipmentItems[0]!.id, transaction),
    )).toContain("已经装备");
    expect(await database.transaction(transaction =>
      equipment.equip(characterId, equipmentItems[1]!.id, transaction),
    )).toContain(equipmentItems[1]!.name);
    expect((await equipment.list(characterId))[0]).toContain(equipmentItems[1]!.name);
    expect((await equipment.bonuses(characterId)).attack).toBeGreaterThan(0);
    expect(await database.transaction(transaction =>
      equipment.unequip(characterId, "WEAPON", transaction),
    )).toContain("已卸下");
    await expect(database.transaction(transaction =>
      equipment.unequip(characterId, "WEAPON", transaction),
    )).rejects.toThrow(/当前为空/u);

    await CharacterEquipment.create({
      characterId,
      slot: "WEAPON",
      itemId: "removed_equipment",
    });
    expect((await equipment.list(characterId))[0]).toContain("内容已缺失");
    await expect(database.transaction(transaction =>
      equipment.unequip(characterId, "WEAPON", transaction),
    )).rejects.toThrow(/装备内容不存在/u);
    await expect(database.transaction(transaction =>
      equipment.equip(characterId, equipmentItems[0]!.id, transaction),
    )).rejects.toThrow(/原装备内容不存在/u);
  });

  it("任务状态机、复合奖励与四类排行榜覆盖排序和空状态", async () => {
    const first = await authentication.register("quest_rank_first", "榜单甲");
    const second = await authentication.register("quest_rank_second", "榜单乙");
    const third = await authentication.register("quest_rank_third", "榜单丙");
    const questCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: catalog.defaultRoomId,
      items: [...catalog.items],
      rooms: [...catalog.rooms],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      academyCourses: [...catalog.academyCourses],
      seasons: [...catalog.seasons],
      quests: [{
        id: "integration_quest",
        title: "集成任务",
        category: "NORMAL",
        description: "覆盖任务状态机和全部奖励。",
        startRoom: catalog.defaultRoomId,
        steps: [
          { id: "visit_twice", type: "VISIT", target: catalog.defaultRoomId, amount: 2, text: "访问两次。" },
          { id: "meditate_any", type: "MEDITATE", amount: 3, text: "累计吐纳。" },
        ],
        rewards: {
          mundane: "100",
          spiritStone: "50",
          cultivation: "7",
          items: [
            { itemId: "bamboo_dew", quantity: 1 },
          ],
        },
      }],
    });
    const questService = new QuestService(
      questCatalog,
      ledger,
      inventory,
      new DatabaseClock(database.sequelize),
      config.timeZone,
    );
    expect((await questService.list(first.character.id))[0]).toContain("AVAILABLE");
    await expect(database.transaction(transaction =>
      questService.accept(
        first.character.id,
        "missing",
        questCatalog.defaultRoomId,
        transaction,
      ),
    )).rejects.toThrow(/未找到任务/u);
    await expect(database.transaction(transaction =>
      questService.accept(
        first.character.id,
        "integration_quest",
        "wrong_room",
        transaction,
      ),
    )).rejects.toThrow(/请前往/u);
    expect(await database.transaction(transaction =>
      questService.accept(
        first.character.id,
        "integration_quest",
        questCatalog.defaultRoomId,
        transaction,
      ),
    )).toContain("已接取");
    expect((await questService.list(first.character.id)).join("\n")).toContain(
      "[ ] 访问两次。（0/2）",
    );
    await expect(database.transaction(transaction =>
      questService.accept(
        first.character.id,
        "integration_quest",
        questCatalog.defaultRoomId,
        transaction,
      ),
    )).rejects.toThrow(/已经接取/u);
    await expect(database.transaction(transaction =>
      questService.abandon(first.character.id, "missing", transaction),
    )).rejects.toThrow(/未找到任务/u);
    expect(await database.transaction(transaction =>
      questService.abandon(first.character.id, "integration_quest", transaction),
    )).toContain("已放弃");
    await expect(database.transaction(transaction =>
      questService.abandon(first.character.id, "integration_quest", transaction),
    )).rejects.toThrow(/无法放弃/u);
    expect(await database.transaction(transaction =>
      questService.accept(
        first.character.id,
        "integration_quest",
        questCatalog.defaultRoomId,
        transaction,
      ),
    )).toContain("已接取");
    await expect(database.transaction(transaction =>
      questService.submit(
        first.character.id,
        "integration_quest",
        "quest-submit-early",
        transaction,
      ),
    )).rejects.toThrow(/尚未完成/u);
    await database.transaction(async transaction => {
      await questService.recordEvent(
        first.character.id,
        "VISIT",
        "wrong_target",
        1,
        transaction,
      );
      await questService.recordEvent(
        first.character.id,
        "VISIT",
        questCatalog.defaultRoomId,
        5,
        transaction,
      );
      await questService.recordEvent(
        first.character.id,
        "MEDITATE",
        undefined,
        3,
        transaction,
      );
    });
    expect((await QuestInstance.findOne({
      where: { characterId: first.character.id, questId: "integration_quest" },
    }))?.status).toBe("READY");
    expect(await database.transaction(transaction =>
      questService.submit(
        first.character.id,
        "integration_quest",
        "quest-submit-complete",
        transaction,
      ),
    )).toContain("奖励已发放");
    expect((await CharacterCultivation.findByPk(first.character.id))?.cultivation).toBe("7");
    const completedCharacter = (await Character.findByPk(first.character.id))!;
    const rewardedDew = inventory.list(completedCharacter)
      .find(item => item.itemId === "bamboo_dew")?.quantity;
    const rewardedStones = (await ledger.getCharacterWallet(first.character.id, "SPIRIT_STONE"))?.balance;
    expect(rewardedDew).toBeGreaterThan(0);
    expect(await database.transaction(transaction =>
      questService.submit(
        first.character.id,
        "integration_quest",
        "quest-submit-complete",
        transaction,
      ),
    )).toContain("奖励已发放");
    expect((await CharacterCultivation.findByPk(first.character.id))?.cultivation).toBe("7");
    expect(
      inventory.list((await Character.findByPk(first.character.id))!)
        .find(item => item.itemId === "bamboo_dew")?.quantity,
    ).toBe(rewardedDew);
    expect((await ledger.getCharacterWallet(first.character.id, "SPIRIT_STONE"))?.balance).toBe(rewardedStones);
    await expect(database.transaction(transaction =>
      questService.submit(first.character.id, "missing", "quest-missing", transaction),
    )).rejects.toThrow(/未找到任务/u);
    await QuestInstance.create({
      characterId: first.character.id,
      questId: "removed_quest",
      periodKey: "LEGACY",
      status: "ACTIVE",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: null,
    });
    await database.transaction(transaction =>
      questService.recordEvent(first.character.id, "VISIT", "anything", 1, transaction),
    );

    await CharacterCultivation.update(
      { realmId: "breath", cultivation: "100" },
      { where: { characterId: first.character.id } },
    );
    await CharacterCultivation.update(
      { realmId: "breath", cultivation: "50" },
      { where: { characterId: second.character.id } },
    );
    await CharacterCultivation.update(
      { realmId: "mortal", cultivation: "999" },
      { where: { characterId: third.character.id } },
    );
    await RankedProfile.bulkCreate([
      {
        characterId: first.character.id,
        seasonId: "v15_celestial_ladder",
        points: 1200,
        wins: 5,
        losses: 1,
        tactic: "BALANCED",
      },
      {
        characterId: second.character.id,
        seasonId: "v15_celestial_ladder",
        points: 1100,
        wins: 3,
        losses: 2,
        tactic: "BALANCED",
      },
    ]);
    await QuestInstance.create({
      characterId: second.character.id,
      questId: "leaderboard_quest",
      periodKey: "ONCE",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date(),
      completedAt: new Date(),
    });
    for (const [index, characterId] of [first.character.id, first.character.id, second.character.id].entries()) {
      await ExpeditionInstance.create({
        definitionId: catalog.expeditions[0]!.id,
        characterId,
        status: "EXTRACTED",
        seed: `leaderboard-expedition-${index}`,
        partyData: "[]",
        exploredData: "[]",
        startedAt: new Date(),
        deadlineAt: new Date(),
        settledAt: new Date(),
        resultData: "{}",
      });
    }
    await ServerHistory.create({
      eventType: "INTEGRATION_HISTORY",
      actorCharacterId: first.character.id,
      referenceId: "leaderboard-history",
      summary: "榜单历史记录。",
      metadata: null,
    });
    const leaderboard = new LeaderboardService(catalog);
    expect((await leaderboard.list("rank"))[0]).toContain("榜单甲");
    expect((await leaderboard.list("realm"))[0]).toContain("榜单甲");
    expect((await leaderboard.list("quest"))[0]).toContain("个不同任务");
    expect((await leaderboard.list("expedition"))[0]).toContain("2 次");
    expect((await leaderboard.history())[0]).toContain("榜单历史记录");
    const noSeasonCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: catalog.defaultRoomId,
      items: [...catalog.items],
      rooms: [...catalog.rooms],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
      seasons: [],
    });
    expect(await new LeaderboardService(noSeasonCatalog).list("rank"))
      .toEqual(["当前没有启用的论道赛季。"]);
  });

  it("日常任务保留跨周期历史、冻结奖励并以实例键幂等提交", async () => {
    let databaseNow = new Date("2026-07-19T03:00:00.000Z");
    const fixedClock = {
      now: vi.fn(async () => new Date(databaseNow)),
    } as unknown as DatabaseClock;
    const periodicQuests = new QuestService(
      catalog,
      ledger,
      inventory,
      fixedClock,
      config.timeZone,
    );
    const registered = await authentication.register("daily_period", "日常委托人");
    const characterId = registered.character.id;

    const completeCurrent = async (requestId: string): Promise<string> => {
      await database.transaction(transaction => periodicQuests.accept(
        characterId,
        "logistics_daily_trial",
        "logistics_hall",
        transaction,
      ));
      await database.transaction(async transaction => {
        await periodicQuests.recordEvent(
          characterId,
          "TALK",
          "npc_logistics_clerk",
          1,
          transaction,
        );
        await periodicQuests.recordEvent(
          characterId,
          "CRAFT",
          "alchemy_daily_supply",
          1,
          transaction,
        );
      });
      return database.transaction(transaction => periodicQuests.submit(
        characterId,
        "logistics_daily_trial",
        requestId,
        transaction,
      ));
    };

    const firstResult = await completeCurrent("daily-period-submit-1");
    expect(firstResult).toContain("奖励已发放");
    const firstWallet = BigInt((await ledger.getCharacterWallet(
      characterId,
      "MUNDANE",
    ))!.balance);
    const firstTokens = inventory.list((await Character.findByPk(characterId))!)
      .find(item => item.itemId === "artisan_token")?.quantity;

    databaseNow = new Date("2026-07-20T03:00:00.000Z");
    expect(await database.transaction(transaction => periodicQuests.submit(
      characterId,
      "logistics_daily_trial",
      "daily-period-submit-1",
      transaction,
    ))).toBe(firstResult);
    expect(BigInt((await ledger.getCharacterWallet(
      characterId,
      "MUNDANE",
    ))!.balance)).toBe(firstWallet);
    expect(inventory.list((await Character.findByPk(characterId))!)
      .find(item => item.itemId === "artisan_token")?.quantity).toBe(firstTokens);

    await completeCurrent("daily-period-submit-2");
    const rows = await QuestInstance.findAll({
      where: { characterId, questId: "logistics_daily_trial" },
      order: [["periodKey", "ASC"]],
    });
    expect(rows.map(row => row.periodKey)).toEqual([
      "D:2026-07-19",
      "D:2026-07-20",
    ]);
    expect(rows.every(row => row.status === "COMPLETED" && row.definitionData && row.resultData))
      .toBe(true);
    const rewardTransactions = await LedgerTransaction.findAll({
      where: { reason: "QUEST_REWARD" },
    });
    expect(rewardTransactions.every(row =>
      /^qst:[a-f0-9]{60}$/u.test(row.requestId))).toBe(true);
    const view = await periodicQuests.view(characterId);
    const daily = view.quests.find(quest => quest.id === "logistics_daily_trial")!;
    expect(daily).toMatchObject({
      status: "COMPLETED",
      period: { periodKey: "D:2026-07-20", availability: "OPEN" },
      history: { completedPeriods: 2, previous: { status: "COMPLETED" } },
    });
    expect(await new LeaderboardService(catalog).list("quest"))
      .toContainEqual(expect.stringContaining("1 个不同任务"));

    const legacyCurrent = await authentication.register("daily_legacy", "旧日常委托人");
    await QuestInstance.create({
      characterId: legacyCurrent.character.id,
      questId: "logistics_daily_trial",
      periodKey: "LEGACY",
      status: "COMPLETED",
      progressData: "{}",
      acceptedAt: new Date("2026-07-20T01:00:00.000Z"),
      completedAt: new Date("2026-07-20T02:00:00.000Z"),
    });
    await database.transaction(transaction => periodicQuests.recordEvent(
      legacyCurrent.character.id,
      "TALK",
      "npc_logistics_clerk",
      1,
      transaction,
    ));
    await expect(database.transaction(transaction => periodicQuests.accept(
      legacyCurrent.character.id,
      "logistics_daily_trial",
      "logistics_hall",
      transaction,
    ))).rejects.toMatchObject({ code: "QUEST_ALREADY_ACCEPTED" });
    expect(await QuestInstance.findOne({
      where: { characterId: legacyCurrent.character.id },
    })).toMatchObject({
      periodKey: "D:2026-07-20",
      status: "COMPLETED",
      definitionData: expect.any(String),
    });

    const legacyExpired = await authentication.register("daily_expired", "过期日常委托人");
    await QuestInstance.create({
      characterId: legacyExpired.character.id,
      questId: "logistics_daily_trial",
      periodKey: "LEGACY",
      status: "ACTIVE",
      progressData: "{}",
      acceptedAt: new Date("2026-07-19T01:00:00.000Z"),
      completedAt: null,
    });
    await database.transaction(transaction => periodicQuests.recordEvent(
      legacyExpired.character.id,
      "TALK",
      "npc_logistics_clerk",
      1,
      transaction,
    ));
    expect(await QuestInstance.findOne({
      where: { characterId: legacyExpired.character.id },
    })).toMatchObject({
      periodKey: "D:2026-07-19",
      status: "EXPIRED",
      statusBeforeExpiry: "ACTIVE",
    });
    expect(await QuestPeriod.count({
      where: { questId: "logistics_daily_trial" },
    })).toBe(2);
  });

  it("生产任务覆盖工具校验、固定种子成败、隔离和重复结算", async () => {
    const failedCrafter = await authentication.register("craft_failed", "失败工匠");
    const successfulCrafter = await authentication.register("craft_success", "成功工匠");
    const isolatedCrafter = await authentication.register("craft_isolated", "隔离工匠");
    expect(crafting.recipes().length).toBeGreaterThan(0);
    expect(await crafting.status(failedCrafter.character.id)).toBe("暂无生产任务。");
    await expect(database.transaction(transaction =>
      crafting.settle(failedCrafter.character.id, transaction),
    )).rejects.toThrow(/暂无生产任务/u);
    await expect(database.transaction(transaction =>
      crafting.start(
        failedCrafter.character.id,
        "missing-recipe",
        "craft-missing-recipe",
        transaction,
      ),
    )).rejects.toThrow(/未找到配方/u);
    await expect(database.transaction(transaction =>
      crafting.start(
        "missing-character",
        "refine_dew_pill",
        "craft-missing-character",
        transaction,
      ),
    )).rejects.toThrow(/角色不存在/u);

    for (const registered of [failedCrafter, successfulCrafter]) {
      await database.transaction(async transaction => {
        const character = await Character.findByPk(registered.character.id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        inventory.add(character!, catalog.findItem("bamboo_dew")!, 2);
        await character!.save({ transaction });
      });
    }
    await database.transaction(transaction =>
      crafting.start(
        failedCrafter.character.id,
        "refine_dew_pill",
        "craft-failure-start",
        transaction,
      ),
    );
    await expect(database.transaction(transaction =>
      crafting.start(
        failedCrafter.character.id,
        "refine_dew_pill",
        "craft-active-conflict",
        transaction,
      ),
    )).rejects.toThrow(/已有生产任务/u);
    await expect(database.transaction(transaction =>
      crafting.settle(failedCrafter.character.id, transaction),
    )).rejects.toThrow(/尚未到完成时间/u);
    const failedJob = await CraftingJob.findOne({
      where: { characterId: failedCrafter.character.id },
    });
    let failureSeed = "craft-failure-0";
    for (let index = 0; ; index += 1) {
      const candidate = `craft-failure-${index}`;
      if (deterministicBps(candidate, "success") >= 8_500) {
        failureSeed = candidate;
        break;
      }
    }
    failedJob!.seed = failureSeed;
    failedJob!.completesAt = new Date(Date.now() - 1_000);
    await failedJob!.save();
    const failedProgress = await CharacterProgress.findByPk(failedCrafter.character.id);
    failedProgress!.professionsData = "invalid";
    await failedProgress!.save();
    const failedMessage = await database.transaction(transaction =>
      crafting.settle(failedCrafter.character.id, transaction),
    );
    expect(failedMessage).toContain("生产失败");
    expect(await database.transaction(transaction =>
      crafting.settle(failedCrafter.character.id, transaction),
    )).toBe(failedMessage);
    expect(await crafting.status(failedCrafter.character.id)).toContain("FAILED");

    await database.transaction(transaction =>
      crafting.start(
        successfulCrafter.character.id,
        "refine_dew_pill",
        "craft-success-start",
        transaction,
      ),
    );
    const successJob = await CraftingJob.findOne({
      where: { characterId: successfulCrafter.character.id },
    });
    let successSeed = "craft-success-0";
    for (let index = 0; ; index += 1) {
      const candidate = `craft-success-${index}`;
      if (deterministicBps(candidate, "success") < 8_500) {
        successSeed = candidate;
        break;
      }
    }
    successJob!.seed = successSeed;
    successJob!.completesAt = new Date(Date.now() - 1_000);
    await successJob!.save();
    expect(await database.transaction(transaction =>
      crafting.settle(successfulCrafter.character.id, transaction),
    )).toContain("dew_pill x1");
    expect(
      inventory.list((await Character.findByPk(successfulCrafter.character.id))!)
        .some(item => item.itemId === "dew_pill"),
    ).toBe(true);

    await CraftingJob.create({
      characterId: isolatedCrafter.character.id,
      recipeId: "removed_recipe",
      professionId: "alchemy",
      requestId: "craft-removed-recipe",
      seed: "removed-recipe-seed",
      status: "ACTIVE",
      inputData: "[]",
      resultData: null,
      startedAt: new Date(Date.now() - 60_000),
      completesAt: new Date(Date.now() - 1_000),
      settledAt: null,
    });
    await expect(database.transaction(transaction =>
      crafting.settle(isolatedCrafter.character.id, transaction),
    )).rejects.toThrow(/配方已经停用/u);
    await CraftingJob.destroy({ where: { characterId: isolatedCrafter.character.id } });
    await CraftingJob.create({
      characterId: isolatedCrafter.character.id,
      recipeId: "refine_dew_pill",
      professionId: "alchemy",
      requestId: "craft-progress-missing",
      seed: successSeed,
      status: "ACTIVE",
      inputData: "[]",
      resultData: null,
      startedAt: new Date(Date.now() - 60_000),
      completesAt: new Date(Date.now() - 1_000),
      settledAt: null,
    });
    await CharacterProgress.destroy({ where: { characterId: isolatedCrafter.character.id } });
    await expect(database.transaction(transaction =>
      crafting.settle(isolatedCrafter.character.id, transaction),
    )).rejects.toThrow(/角色进度不存在/u);

    const toolCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: catalog.defaultRoomId,
      items: [...catalog.items],
      rooms: [...catalog.rooms],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
      recipes: [{
        id: "tool_recipe",
        name: "工具配方",
        professionId: "alchemy",
        durationMinutes: 1,
        inputs: [{ itemId: "bamboo_dew", quantity: 1 }],
        outputs: [{ itemId: "dew_pill", quantity: 1 }],
        toolItemId: "reef_iron",
        description: "需要工具。",
      }],
    });
    const toolCrafter = await authentication.register("craft_tool", "工具工匠");
    await database.transaction(async transaction => {
      const character = await Character.findByPk(toolCrafter.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("bamboo_dew")!, 1);
      await character!.save({ transaction });
    });
    await expect(database.transaction(transaction =>
      new CraftingService(toolCatalog, inventory).start(
        toolCrafter.character.id,
        "tool_recipe",
        "craft-tool-missing",
        transaction,
      ),
    )).rejects.toThrow(/缺少工具/u);
  });

  it("v1.2 采集、掉落保底和生产委托可恢复且幂等结算", async () => {
    const registered = await authentication.register("v12_lifecycle", "四艺行者");
    await database.transaction(transaction => quests.accept(
      registered.character.id,
      "herbalists_first_cut",
      "dawnleaf_field",
      transaction,
    ));
    expect(gathering.list().join("\n")).toContain("qingluo_alchemy_fields");
    expect(await gathering.status(registered.character.id)).toBe("暂无采集任务。");
    await expect(database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "dawnleaf_patch",
      "v12-wrong-room",
      transaction,
    ))).rejects.toThrow(/必须位于/u);
    await CharacterProfile.update(
      { roomId: "dawnleaf_field" },
      { where: { characterId: registered.character.id } },
    );
    await expect(database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "dawnleaf_patch",
      "v12-tool-missing",
      transaction,
    ))).rejects.toThrow(/缺少采集工具/u);
    await database.transaction(async transaction => {
      const character = await Character.findByPk(registered.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("herb_sickle")!, 1);
      await character!.save({ transaction });
    });
    let gatheringRequest = "v12-gathering-0";
    for (let index = 0; ; index += 1) {
      const candidate = `v12-gathering-${index}`;
      const seed = deterministicSeed(
        "gathering",
        registered.character.id,
        "dawnleaf_patch",
        candidate,
      );
      if (deterministicBps(seed, "success") < 9_400) {
        gatheringRequest = candidate;
        break;
      }
    }
    const started = await database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "dawnleaf_patch",
      gatheringRequest,
      transaction,
    ));
    expect(started).toContain("采集任务已开始");
    expect(await database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "dawnleaf_patch",
      gatheringRequest,
      transaction,
    ))).toContain("采集任务已开始");
    await expect(database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "moonroot_bed",
      gatheringRequest,
      transaction,
    ))).rejects.toThrow(/requestId 已用于不同/u);
    await expect(database.transaction(transaction => gathering.start(
      registered.character.id,
      "qingluo_alchemy_fields",
      "dawnleaf_patch",
      "v12-active-conflict",
      transaction,
    ))).rejects.toThrow(/已有采集任务/u);
    expect(await GatheringJob.count()).toBe(1);
    const gatheringJob = await GatheringJob.findOne({
      where: { characterId: registered.character.id },
    });
    await expect(database.transaction(transaction =>
      gathering.settle(registered.character.id, transaction),
    )).rejects.toThrow(/尚未到完成时间/u);
    gatheringJob!.completesAt = new Date(Date.now() - 1_000);
    await gatheringJob!.save();
    const gatheringResult = await database.transaction(transaction =>
      gathering.settle(registered.character.id, transaction),
    );
    expect(gatheringResult).toContain("采集完成");
    expect(await database.transaction(transaction =>
      gathering.settle(registered.character.id, transaction),
    )).toBe(gatheringResult);
    expect((await GatheringJob.findByPk(gatheringJob!.id))?.status).toBe("COMPLETED");
    expect(await gathering.status(registered.character.id)).toContain("COMPLETED");
    expect(
      inventory.list((await Character.findByPk(registered.character.id))!)
        .find(item => item.itemId === "dawnleaf")?.quantity,
    ).toBeGreaterThan(0);
    const gatheringQuest = (await quests.view(registered.character.id)).quests
      .find(quest => quest.id === "herbalists_first_cut")!;
    expect(gatheringQuest.steps.find(step => step.id === "craft_leaf_batch")?.current)
      .toBeGreaterThan(0);

    await expect(database.transaction(transaction => loot.roll(
      registered.character.id,
      "missing_loot_table",
      "INTEGRATION",
      "missing-context",
      "missing-loot-request",
      "missing-seed",
      transaction,
    ))).rejects.toThrow(/掉落表不存在/u);
    let fifthResult: Awaited<ReturnType<LootService["roll"]>> | undefined;
    for (let rollIndex = 1; rollIndex <= 5; rollIndex += 1) {
      let seed = `pity-seed-${rollIndex}-0`;
      for (let sample = 0; ; sample += 1) {
        const candidate = `pity-seed-${rollIndex}-${sample}`;
        if ([0, 1].every(index =>
          deterministicBps(candidate, `chance:${index}:2`) >= 800,
        )) {
          seed = candidate;
          break;
        }
      }
      fifthResult = await database.transaction(transaction => loot.roll(
        registered.character.id,
        "qingluo_quarry_vein",
        "INTEGRATION",
        `pity-context-${rollIndex}`,
        `pity-request-${rollIndex}`,
        seed,
        transaction,
      ));
      if (rollIndex < 5) expect(fifthResult.guaranteed).toBe(false);
    }
    expect(fifthResult).toMatchObject({ guaranteed: true, pityAfter: 0 });
    expect(fifthResult?.items).toContainEqual({ itemId: "star_mica", quantity: 1 });
    const fifthRoll = await LootRoll.findOne({ where: { requestId: "pity-request-5" } });
    const beforeReplay = inventory.list((await Character.findByPk(registered.character.id))!)
      .find(item => item.itemId === "star_mica")?.quantity;
    const replay = await database.transaction(transaction => loot.roll(
      registered.character.id,
      "qingluo_quarry_vein",
      "INTEGRATION",
      "pity-context-5",
      "pity-request-5",
      fifthRoll!.seed,
      transaction,
    ));
    expect(replay.duplicate).toBe(true);
    await expect(database.transaction(transaction => loot.roll(
      registered.character.id,
      "qingluo_quarry_vein",
      "INTEGRATION",
      "changed-context",
      "pity-request-5",
      fifthRoll!.seed,
      transaction,
    ))).rejects.toThrow(/requestId 已用于不同/u);
    expect(await LootRoll.count()).toBe(5);
    expect((await LootPityCounter.findOne({
      where: { characterId: registered.character.id, lootTableId: "qingluo_quarry_vein" },
    }))?.misses).toBe(0);
    expect(
      inventory.list((await Character.findByPk(registered.character.id))!)
        .find(item => item.itemId === "star_mica")?.quantity,
    ).toBe(beforeReplay);
    const ordinary = await database.transaction(transaction => loot.roll(
      registered.character.id,
      "qingluo_herb_bundle",
      "INTEGRATION",
      "ordinary-context",
      "ordinary-loot-request",
      "ordinary-seed",
      transaction,
    ));
    expect(ordinary).toMatchObject({ pityBefore: 0, pityAfter: 0, guaranteed: false });
    const snapshotPity = await database.transaction(transaction => loot.roll(
      registered.character.id,
      "snapshot_pity_table",
      "INTEGRATION",
      "snapshot-context",
      "snapshot-loot-request",
      "snapshot-seed",
      transaction,
      {
        table: {
          id: "snapshot_pity_table",
          rolls: 1,
          entries: [{ itemId: "dawnleaf", quantityMin: 1, quantityMax: 1, chance: 0 }],
          pity: { missesBeforeGuarantee: 1, guaranteedItemId: "moonroot" },
        },
        items: [catalog.findItem("dawnleaf")!, catalog.findItem("moonroot")!],
      },
    ));
    expect(snapshotPity).toMatchObject({ guaranteed: true });
    expect(snapshotPity.items).toContainEqual({ itemId: "moonroot", quantity: 1 });

    await database.transaction(async transaction => {
      const character = await Character.findByPk(registered.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("meridian_warming_pill")!, 2);
      await character!.save({ transaction });
      await quests.accept(
        registered.character.id,
        "logistics_daily_trial",
        "logistics_hall",
        transaction,
      );
    });
    const walletBefore = BigInt((await ledger.getCharacterWallet(
      registered.character.id,
      "MUNDANE",
    ))!.balance);
    const orderResult = await database.transaction(transaction => productionOrders.claim(
      registered.character.id,
      "alchemy_daily_supply",
      "v12-order-claim",
      transaction,
    ));
    expect(orderResult).toContain("委托完成");
    expect(productionOrders.list().join("\n")).toContain("alchemy_daily_supply");
    expect(await database.transaction(transaction => productionOrders.claim(
      registered.character.id,
      "alchemy_daily_supply",
      "v12-order-claim",
      transaction,
    ))).toBe(orderResult);
    await expect(database.transaction(transaction => productionOrders.claim(
      registered.character.id,
      "artifact_daily_supply",
      "v12-order-claim",
      transaction,
    ))).rejects.toThrow(/requestId 已用于不同/u);
    await expect(database.transaction(transaction => productionOrders.claim(
      registered.character.id,
      "alchemy_daily_supply",
      "v12-order-second-claim",
      transaction,
    ))).rejects.toThrow(/本期生产委托已经领取/u);
    expect(await ProductionOrderClaim.count()).toBe(1);
    expect(await LedgerTransaction.count({
      where: { requestId: "v12-order-claim", reason: "PRODUCTION_ORDER_REWARD" },
    })).toBe(1);
    expect(BigInt((await ledger.getCharacterWallet(
      registered.character.id,
      "MUNDANE",
    ))!.balance)).toBe(walletBefore + 7_200n);
    const orderQuest = (await quests.view(registered.character.id)).quests
      .find(quest => quest.id === "logistics_daily_trial")!;
    expect(orderQuest.steps.find(step => step.id === "complete_order")?.current).toBe(1);
  });

  it("v1.2 品质生产快照并持久化唯一装备词条", async () => {
    const registered = await authentication.register("v12_affix", "百炼器师");
    const progress = await CharacterProgress.findByPk(registered.character.id);
    progress!.professionsData = JSON.stringify({ artifact_crafting: 500 });
    await progress!.save();
    await expect(database.transaction(transaction => crafting.start(
      registered.character.id,
      "forge_tempered_cloud_blade",
      "v12-crafting-wrong-room",
      transaction,
    ))).rejects.toThrow(/只能在/u);
    await CharacterProfile.update(
      { roomId: "furnace_terrace" },
      { where: { characterId: registered.character.id } },
    );
    await database.transaction(async transaction => {
      const character = await Character.findByPk(registered.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("cloudsteel_ingot")!, 2);
      inventory.add(character!, catalog.findItem("star_mica")!, 1);
      await character!.save({ transaction });
    });
    let requestId = "v12-masterwork-0";
    for (let index = 0; ; index += 1) {
      const candidate = `v12-masterwork-${index}`;
      const seed = deterministicSeed(
        "crafting",
        registered.character.id,
        "forge_tempered_cloud_blade",
        candidate,
      );
      if (
        deterministicBps(seed, "success") < 8_275 &&
        deterministicBps(seed, "quality") >= 9_300
      ) {
        requestId = candidate;
        break;
      }
    }
    const started = await database.transaction(transaction => crafting.start(
      registered.character.id,
      "forge_tempered_cloud_blade",
      requestId,
      transaction,
    ));
    expect(started).toContain("生产任务已开始");
    expect(await database.transaction(transaction => crafting.start(
      registered.character.id,
      "forge_tempered_cloud_blade",
      requestId,
      transaction,
    ))).toContain("生产任务已开始");
    await expect(database.transaction(transaction => crafting.start(
      registered.character.id,
      "forge_quarry_guard_armor",
      requestId,
      transaction,
    ))).rejects.toThrow(/requestId 已用于不同/u);
    expect(await CraftingJob.count({ where: { characterId: registered.character.id } })).toBe(1);
    const job = await CraftingJob.findOne({ where: { characterId: registered.character.id } });
    expect(job?.definitionData).toContain("qingluo_weapon_affixes");
    job!.completesAt = new Date(Date.now() - 1_000);
    await job!.save();
    const result = await database.transaction(transaction =>
      crafting.settle(registered.character.id, transaction),
    );
    expect(result).toContain("百炼");
    const instance = await ItemInstance.findOne({
      where: { characterId: registered.character.id, itemId: "tempered_cloud_blade" },
    });
    const properties = JSON.parse(instance!.propertiesData) as {
      qualityTier: string;
      affixes: Array<{ id: string }>;
      affixBonuses: Record<string, number>;
    };
    expect(properties.qualityTier).toBe("masterwork");
    expect(properties.affixes).toHaveLength(3);
    expect(Object.keys(properties.affixBonuses).length).toBeGreaterThan(0);
    await database.transaction(async transaction => {
      const character = await Character.findByPk(registered.character.id, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      inventory.add(character!, catalog.findItem("cloudwood_sword")!, 1);
      await character!.save({ transaction });
      await equipment.equip(registered.character.id, "tempered_cloud_blade", transaction);
    });
    await instance!.reload();
    expect(instance!.state).toBe("EQUIPPED");
    const equippedView = (await equipment.view(registered.character.id))[0]!;
    expect(equippedView).toMatchObject({
      itemId: "tempered_cloud_blade",
      instanceId: instance!.id,
      qualityTier: "masterwork",
    });
    expect(equippedView.affixes).toHaveLength(3);
    const definitionBonuses = catalog.findItem("tempered_cloud_blade")!.equipment!.bonuses;
    const effectiveBonuses = await equipment.bonuses(registered.character.id);
    for (const key of Object.keys(effectiveBonuses) as Array<keyof typeof effectiveBonuses>) {
      expect(effectiveBonuses[key]).toBe(
        (definitionBonuses[key] ?? 0) + (properties.affixBonuses[key] ?? 0),
      );
    }
    await database.transaction(transaction =>
      equipment.equip(registered.character.id, "cloudwood_sword", transaction),
    );
    await instance!.reload();
    expect(instance!.state).toBe("ACTIVE");
    await database.transaction(transaction =>
      equipment.equip(registered.character.id, "tempered_cloud_blade", transaction),
    );
    await database.transaction(transaction =>
      equipment.unequip(registered.character.id, "WEAPON", transaction),
    );
    await instance!.reload();
    expect(instance!.state).toBe("ACTIVE");
    expect(await database.transaction(transaction =>
      crafting.settle(registered.character.id, transaction),
    )).toBe(result);
    expect(await ItemInstance.count({
      where: { characterId: registered.character.id, itemId: "tempered_cloud_blade" },
    })).toBe(1);
  });

  it("主动与被动术法持久化灵力、冷却并进入战斗快照", async () => {
    const left = await authentication.register("ability_left", "术法甲");
    const right = await authentication.register("ability_right", "术法乙");
    await Promise.all([
      CharacterCultivation.update(
        { mind: 10, body: 10 },
        { where: { characterId: left.character.id } },
      ),
      CharacterCultivation.update(
        { mind: 10, body: 10 },
        { where: { characterId: right.character.id } },
      ),
      CharacterProfile.update(
        { agility: 10 },
        { where: { characterId: left.character.id } },
      ),
      CharacterProfile.update(
        { agility: 10 },
        { where: { characterId: right.character.id } },
      ),
    ]);
    await database.transaction(async transaction => {
      await cultivation.practice(left.character.id, "澄明剑心", transaction);
      await cultivation.practice(left.character.id, "掌心雷引", transaction);
    });
    const used = await database.transaction(transaction =>
      abilities.use(
        left.character.id,
        "掌心雷引",
        "ability-use-1",
        transaction,
      ),
    );
    expect(used).toContain("消耗 25 点灵力");
    const progress = await CharacterProgress.findByPk(left.character.id);
    expect(progress?.spiritualPower).toBe(75);
    expect(progress?.statusEffectsData).toContain("thunder_focus_art");
    expect(progress?.cooldownsData).toContain("ability-use-1");
    expect(
      await database.transaction(transaction =>
        abilities.use(
          left.character.id,
          "thunder_focus_art",
          "ability-use-1",
          transaction,
        ),
      ),
    ).toContain("重复请求");
    expect((await CharacterProgress.findByPk(left.character.id))?.spiritualPower).toBe(75);
    await expect(
      database.transaction(transaction =>
        abilities.use(
          left.character.id,
          "thunder_focus_art",
          "ability-use-2",
          transaction,
        ),
      ),
    ).rejects.toThrow(/冷却/u);
    expect((await abilities.list(left.character.id)).join("\n")).toContain("冷却");

    await database.transaction(transaction =>
      combat.challenge(
        left.character.id,
        right.character.publicId,
        "FRIENDLY_DUEL",
        transaction,
      ),
    );
    const challenge = await CombatInstance.findOne({
      where: { challengerId: left.character.id, opponentId: right.character.id },
    });
    await database.transaction(transaction =>
      combat.respond(right.character.id, true, challenge!.id, transaction),
    );
    await challenge!.reload();
    const snapshot = JSON.parse(challenge!.snapshotData) as {
      left: { attack: number; spiritualPower: number; speed: number };
      right: { attack: number; spiritualPower: number; speed: number };
    };
    expect(snapshot.left.attack - snapshot.right.attack).toBe(7);
    expect(snapshot.left.spiritualPower - snapshot.right.spiritualPower).toBe(10);
    expect(snapshot.left.speed - snapshot.right.speed).toBe(2);
    expect(await CharacterTechnique.count({ where: { characterId: left.character.id } })).toBe(2);
  });

  it("洞府创建升级经账本幂等结算并提高修炼收益", async () => {
    const registered = await authentication.register("cave_owner", "洞府主人");
    await database.transaction(async transaction => {
      const player = await ledger.getCharacterWallet(
        registered.character.id,
        "MUNDANE",
        transaction,
      );
      const system = await ledger.getSystemWallet("MUNDANE", transaction);
      await ledger.transfer(
        {
          fromAccountId: system.id,
          toAccountId: player!.id,
          currency: "MUNDANE",
          amount: 500_000n,
          reason: "TEST_FUND",
          requestId: "fund-cave-owner",
        },
        transaction,
      );
    });
    expect(caves.list()[0]).toContain("云栖静室");
    expect(
      await database.transaction(transaction =>
        caves.create(
          registered.character.id,
          "云栖静室",
          "cave-create-1",
          transaction,
        ),
      ),
    ).toContain("修炼收益 +2%");
    expect(
      await database.transaction(transaction =>
        caves.create(
          registered.character.id,
          "云栖静室",
          "cave-create-1",
          transaction,
        ),
      ),
    ).toContain("重复请求");
    expect(
      await database.transaction(transaction =>
        caves.upgrade(
          registered.character.id,
          "cave-upgrade-1",
          transaction,
        ),
      ),
    ).toContain("修炼收益 +5%");
    expect(
      await database.transaction(transaction =>
        caves.upgrade(
          registered.character.id,
          "cave-upgrade-1",
          transaction,
        ),
      ),
    ).toContain("重复请求");
    expect((await CharacterCave.findByPk(registered.character.id))?.level).toBe(2);
    expect(await CaveOperation.count()).toBe(2);
    expect(
      (await ledger.getCharacterWallet(registered.character.id, "MUNDANE"))?.balance,
    ).toBe("380000");
    expect(await caves.cultivationEfficiencyBps(registered.character.id)).toBe(500);

    await database.transaction(async transaction => {
      await cultivation.practice(registered.character.id, "基础纳息法", transaction);
      await cultivation.meditate(registered.character.id, 10, transaction);
    });
    const record = await CultivationRecord.findOne({
      where: { characterId: registered.character.id, type: "MEDITATION" },
      order: [["createdAt", "DESC"]],
    });
    expect(JSON.parse(record!.contextData)).toMatchObject({ caveEfficiencyBps: 500 });
    expect((await caves.status(registered.character.id))[0]).toContain("2/3");
    const caveTransactions = await LedgerTransaction.findAll({
      where: { reason: ["CAVE_CREATE", "CAVE_UPGRADE"] },
    });
    const caveEntries = await LedgerEntry.findAll({
      where: { transactionId: caveTransactions.map(entry => entry.id) },
    });
    expect(caveTransactions).toHaveLength(2);
    expect(caveEntries).toHaveLength(4);
    expect(caveEntries.reduce((total, entry) => total + BigInt(entry.amount), 0n)).toBe(0n);
  });

  it("赛季切换、历史结算、回滚和补偿保持资料与奖励幂等", async () => {
    const registered = await authentication.register("season_player", "赛季修士");
    const unplaced = await authentication.register("season_unplaced", "未定级修士");
    const initial = await database.transaction(transaction =>
      combat.profile(registered.character.id, transaction),
    );
    expect(initial.seasonId).toBe("v15_celestial_ladder");
    initial.points = 1500;
    initial.wins = 8;
    initial.losses = 3;
    initial.placementMatches = 5;
    initial.lastMatchAt = new Date();
    await initial.save();
    await database.transaction(transaction =>
      combat.profile(unplaced.character.id, transaction),
    );

    const operator = await AdminUser.create({
      username: "season_governor",
      passwordHash: "test-only-hash",
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
    const switched = await seasons.switchSeason("v1_opening_season", {
      operator,
      reason: "integration season switch",
      requestId: "season-switch-history",
    });
    expect(switched.settledCount).toBe(2);
    expect((await SeasonSettlement.findOne({
      where: { seasonId: "v15_celestial_ladder", characterId: registered.character.id },
    }))?.toJSON()).toMatchObject({
      finalPoints: 1500,
      finalWins: 8,
      finalRank: 1,
      rewardTierId: "celestial_constellation_reward",
    });
    expect((await ledger.getCharacterWallet(
      registered.character.id,
      "NETWORK_CREDIT",
    ))?.balance).toBe("1000");

    const inherited = await database.transaction(transaction =>
      combat.profile(registered.character.id, transaction),
    );
    expect(inherited).toMatchObject({
      seasonId: "v1_opening_season",
      points: 1125,
      wins: 0,
      losses: 0,
    });
    inherited.placementMatches = 1;
    inherited.lastMatchAt = new Date();
    await inherited.save();
    expect((await seasons.switchSeason("v1_opening_season", {
      operator,
      reason: "integration season switch",
      requestId: "season-switch-history",
    })).id).toBe(switched.id);

    const rolledBack = await seasons.rollback({
      operator,
      reason: "integration season rollback",
      requestId: "season-rollback-history",
    });
    expect(rolledBack.compensatedCount).toBe(1);
    expect((await seasons.rollback({
      operator,
      reason: "integration season rollback",
      requestId: "season-rollback-history",
    })).id).toBe(rolledBack.id);
    const compensationRetry = await seasons.compensateRollback(rolledBack.id, {
      operator,
      reason: "integration season compensation retry",
      requestId: "season-compensation-retry",
    });
    expect(compensationRetry.compensatedCount).toBe(0);
    expect((await seasons.compensateRollback(rolledBack.id, {
      operator,
      reason: "integration season compensation retry",
      requestId: "season-compensation-retry",
    })).id).toBe(compensationRetry.id);
    await expect(seasons.compensateRollback("missing-rollback", {
      operator,
      reason: "integration missing rollback",
      requestId: "season-compensation-missing",
    })).rejects.toMatchObject({ code: "SEASON_ROLLBACK_NOT_FOUND" });
    expect((await SeasonRuntimeState.findByPk("primary"))?.currentSeasonId)
      .toBe("v15_celestial_ladder");
    expect(await RankedProfile.count({ where: { characterId: registered.character.id } })).toBe(2);
    expect((await database.transaction(transaction =>
      combat.profile(registered.character.id, transaction),
    )).points).toBe(1500);
    expect(await SeasonSettlement.count()).toBe(2);
    expect(await SeasonCompensation.count()).toBe(1);
    expect(await SeasonSwitchRecord.count()).toBe(3);
    expect((await ledger.getCharacterWallet(
      registered.character.id,
      "NETWORK_CREDIT",
    ))?.balance).toBe("1100");
    expect((await seasons.leaderboard("v15_celestial_ladder"))[0]).toMatchObject({
      points: 1500,
      settled: true,
    });
    expect(await seasons.historyLines(registered.character.id))
      .toContainEqual(expect.stringContaining("[当前] 巡天问衡"));
    const seasonTransactions = await LedgerTransaction.findAll({
      where: { reason: "SEASON_REWARD" },
    });
    const seasonEntries = await LedgerEntry.findAll({
      where: { transactionId: seasonTransactions.map(row => row.id) },
    });
    expect(seasonEntries.reduce((sum, row) => sum + BigInt(row.amount), 0n)).toBe(0n);
  });

  it("赛季任务随切换结算过期，并按具体关闭操作在回滚或再次激活时恢复", async () => {
    await seasons.initialize();
    const activePlayer = await authentication.register("season_quest_active", "赛季任务甲");
    const completedPlayer = await authentication.register("season_quest_done", "赛季任务乙");
    await database.transaction(transaction => quests.accept(
      activePlayer.character.id,
      "season_boundary_patrol",
      "boundary_watch",
      transaction,
    ));
    await database.transaction(async transaction => {
      await quests.accept(
        completedPlayer.character.id,
        "season_boundary_patrol",
        "boundary_watch",
        transaction,
      );
      await quests.recordEvent(
        completedPlayer.character.id,
        "TALK",
        "boundary_warden",
        1,
        transaction,
      );
      await quests.recordEvent(
        completedPlayer.character.id,
        "INTERACT",
        "boundary_reading",
        3,
        transaction,
      );
      await quests.submit(
        completedPlayer.character.id,
        "season_boundary_patrol",
        "season-quest-complete",
        transaction,
      );
    });
    const activeInstance = await QuestInstance.findOne({
      where: { characterId: activePlayer.character.id, questId: "season_boundary_patrol" },
    });
    const completedInstance = await QuestInstance.findOne({
      where: { characterId: completedPlayer.character.id, questId: "season_boundary_patrol" },
    });
    const period = await QuestPeriod.findByPk(activeInstance!.periodId!);
    expect(activeInstance).toMatchObject({ status: "ACTIVE" });
    expect(completedInstance).toMatchObject({ status: "COMPLETED" });
    expect(period).toMatchObject({ status: "OPEN", seasonId: "v15_celestial_ladder" });

    const operator = await AdminUser.create({
      username: "season_quest_governor",
      passwordHash: "test-only-hash",
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
    const firstSwitch = await seasons.switchSeason("v1_opening_season", {
      operator,
      reason: "close active season quests",
      requestId: "season-quest-switch-1",
    });
    await Promise.all([activeInstance!.reload(), completedInstance!.reload(), period!.reload()]);
    expect(activeInstance).toMatchObject({
      status: "EXPIRED",
      statusBeforeExpiry: "ACTIVE",
      expiredByOperationId: firstSwitch.id,
    });
    expect(completedInstance).toMatchObject({ status: "COMPLETED" });
    expect(period).toMatchObject({ status: "CLOSED", closedByOperationId: firstSwitch.id });

    await seasons.rollback({
      operator,
      reason: "restore active season quests",
      requestId: "season-quest-rollback-1",
    });
    await Promise.all([activeInstance!.reload(), completedInstance!.reload(), period!.reload()]);
    expect(activeInstance).toMatchObject({
      status: "ACTIVE",
      statusBeforeExpiry: null,
      expiredByOperationId: null,
      restoredAt: expect.any(Date),
    });
    expect(completedInstance).toMatchObject({ status: "COMPLETED" });
    expect(period).toMatchObject({ status: "OPEN", closedByOperationId: null });

    const secondSwitch = await seasons.switchSeason("v1_opening_season", {
      operator,
      reason: "close the restored season again",
      requestId: "season-quest-switch-2",
    });
    await Promise.all([activeInstance!.reload(), period!.reload()]);
    expect(activeInstance).toMatchObject({
      status: "EXPIRED",
      expiredByOperationId: secondSwitch.id,
    });
    expect(period).toMatchObject({ status: "CLOSED", closedByOperationId: secondSwitch.id });

    await seasons.rollback({
      operator,
      reason: "restore the same period key again",
      requestId: "season-quest-rollback-2",
    });
    await Promise.all([activeInstance!.reload(), completedInstance!.reload(), period!.reload()]);
    expect(activeInstance).toMatchObject({ status: "ACTIVE" });
    expect(completedInstance).toMatchObject({ status: "COMPLETED" });
    expect(period).toMatchObject({ status: "OPEN" });
    expect(await QuestPeriod.count({
      where: { questId: "season_boundary_patrol" },
    })).toBe(1);
    expect(await LedgerTransaction.count({
      where: { reason: "QUEST_REWARD" },
    })).toBe(1);
  });

  it("v1.5 首次运行从既有历史资料初始化上一赛季并应用继承", async () => {
    const registered = await authentication.register("season_upgrade", "继承修士");
    await RankedProfile.create({
      characterId: registered.character.id,
      seasonId: "v1_opening_season",
      points: 1600,
      wins: 12,
      losses: 4,
      tactic: "DEFENSIVE",
    });

    await seasons.initialize();

    expect(await SeasonRuntimeState.findByPk("primary")).toMatchObject({
      currentSeasonId: "v15_celestial_ladder",
      previousSeasonId: "v1_opening_season",
      revision: 1,
    });
    expect(await database.transaction(transaction =>
      seasons.profile(registered.character.id, transaction),
    )).toMatchObject({
      seasonId: "v15_celestial_ladder",
      points: 1320,
      wins: 0,
      losses: 0,
      tactic: "DEFENSIVE",
      inheritedFromSeasonId: "v1_opening_season",
    });
    expect(await RankedProfile.findOne({
      where: {
        characterId: registered.character.id,
        seasonId: "v1_opening_season",
      },
    })).toMatchObject({ points: 1600, wins: 12, losses: 4 });
  });

  it("赛季定级、段位和数据库时间衰减按内容规则执行", async () => {
    const left = await authentication.register("season_decay_left", "衰减甲");
    const right = await authentication.register("season_decay_right", "衰减乙");
    const profile = await database.transaction(transaction =>
      seasons.profile(left.character.id, transaction),
    );
    const twentyDaysAgo = new Date(Date.now() - 20 * 24 * 60 * 60_000);
    profile.points = 1600;
    profile.lastMatchAt = twentyDaysAgo;
    profile.lastDecayAt = twentyDaysAgo;
    await profile.save();
    const decayed = await database.transaction(transaction =>
      seasons.profile(left.character.id, transaction),
    );
    expect(decayed.points).toBe(1575);
    expect(decayed.divisionId).toBe("celestial_constellation");
    expect((await database.transaction(transaction =>
      seasons.profile(left.character.id, transaction),
    )).points).toBe(1575);

    await database.transaction(transaction =>
      seasons.recordRankedMatch(
        left.character.id,
        right.character.id,
        left.character.id,
        transaction,
      ),
    );
    const [leftAfter, rightAfter] = await Promise.all([
      RankedProfile.findOne({
        where: { characterId: left.character.id, seasonId: "v15_celestial_ladder" },
      }),
      RankedProfile.findOne({
        where: { characterId: right.character.id, seasonId: "v15_celestial_ladder" },
      }),
    ]);
    expect(leftAfter).toMatchObject({ points: 1620, wins: 1, placementMatches: 1 });
    expect(rightAfter).toMatchObject({ points: 1188, losses: 1, placementMatches: 1 });
    rightAfter!.lastMatchAt = twentyDaysAgo;
    rightAfter!.lastDecayAt = twentyDaysAgo;
    await rightAfter!.save();
    expect((await database.transaction(transaction =>
      seasons.profile(right.character.id, transaction),
    )).points).toBe(1188);
    await expect(database.transaction(transaction =>
      seasons.recordRankedMatch(
        left.character.id,
        right.character.id,
        "not-a-participant",
        transaction,
      ),
    )).rejects.toMatchObject({ code: "RANKED_WINNER_INVALID" });
    leftAfter!.placementMatches = 5;
    rightAfter!.placementMatches = 5;
    await Promise.all([leftAfter!.save(), rightAfter!.save()]);
    await database.transaction(transaction =>
      seasons.recordRankedMatch(
        left.character.id,
        right.character.id,
        right.character.id,
        transaction,
      ),
    );
    expect(await RankedProfile.findOne({
      where: { characterId: right.character.id, seasonId: "v15_celestial_ladder" },
    })).toMatchObject({ points: 1218, wins: 1, placementMatches: 5 });
    expect((await seasons.status(left.character.id)).join(" ")).toContain("定级 5/5");
    expect((await seasons.taskLines()).join(" ")).toContain("终劫审衡化身");
  });

  it("兼容赛季缺省规则及管理错误路径保持安全可读", async () => {
    const basicCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: catalog.defaultRoomId,
      items: [...catalog.items],
      rooms: [...catalog.rooms],
      realms: [...catalog.realms],
      techniques: [...catalog.techniques],
      martialArts: [...catalog.martialArts],
      enemies: [...catalog.enemies],
      expeditions: [...catalog.expeditions],
      companyIndustries: [...catalog.companyIndustries],
      legacyAliases: [...catalog.legacyAliases],
      breakthroughEvents: [...catalog.breakthroughEvents],
      glossary: [...catalog.glossary],
      quests: [...catalog.quests],
      academyCourses: [...catalog.academyCourses],
      seasons: [
        {
          id: "basic_current",
          name: "兼容当季",
          current: true,
          startingPoints: 900,
          winPoints: 20,
          lossPoints: 10,
          rewardTiers: [{
            id: "basic_unique_reward",
            name: "兼容留念",
            minimumPoints: 0,
            rewards: {
              items: [{ itemId: "prototype_spirit_terminal", quantity: 1 }],
            },
          }],
          description: "仅含旧版基础积分字段。",
        },
        {
          id: "basic_history",
          name: "兼容历史季",
          current: false,
          startingPoints: 700,
          winPoints: 15,
          lossPoints: 8,
          description: "用于验证缺省规则。",
        },
      ],
    });
    const basicSeasons = new SeasonService(
      basicCatalog,
      database,
      ledger,
      new InventoryService(basicCatalog),
      admin,
      new DatabaseClock(database.sequelize),
      quests,
    );
    await basicSeasons.initialize();
    const left = await authentication.register("basic_season_left", "兼容季甲");
    const right = await authentication.register("basic_season_right", "兼容季乙");
    await Promise.all([
      database.transaction(transaction => basicSeasons.profile(left.character.id, transaction)),
      database.transaction(transaction => basicSeasons.profile(right.character.id, transaction)),
    ]);
    expect((await basicSeasons.status(left.character.id)).join(" ")).toMatch(
      /历史兼容赛季未记录固定周期[\s\S]*无定级阶段[\s\S]*段位 未定/u,
    );
    expect(await basicSeasons.taskLines()).toEqual([
      "赛季任务：无",
      "赛季世界事件：无",
      "赛季首领：无",
    ]);
    expect((await basicSeasons.leaderboard())[0]).toMatchObject({
      points: 900,
      settled: false,
    });
    expect(await basicSeasons.adminOverview()).toMatchObject({
      settlements: 0,
      compensations: 0,
    });

    const operator = await AdminUser.create({
      username: "basic_season_admin",
      passwordHash: "test-only-hash",
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
    await expect(basicSeasons.rollback({
      operator,
      reason: "missing previous season",
      requestId: "basic-rollback-missing",
    })).rejects.toMatchObject({ code: "SEASON_ROLLBACK_UNAVAILABLE" });
    await expect(basicSeasons.switchSeason("basic_current", {
      operator,
      reason: "already current season",
      requestId: "basic-switch-current",
    })).rejects.toMatchObject({ code: "SEASON_ALREADY_CURRENT" });
    await expect(basicSeasons.switchSeason("missing-season", {
      operator,
      reason: "missing target season",
      requestId: "basic-switch-missing",
    })).rejects.toMatchObject({ code: "SEASON_NOT_FOUND" });
    await expect(basicSeasons.switchSeason("basic_history", {
      operator,
      reason: "x",
      requestId: "basic-short-reason",
    })).rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(basicSeasons.switchSeason("basic_history", {
      operator,
      reason: "invalid request identifier",
      requestId: "x".repeat(65),
    })).rejects.toMatchObject({ code: "REQUEST_ID_INVALID" });

    const settlement = await basicSeasons.settleCurrent({
      operator,
      reason: "settle compatibility season",
      requestId: "basic-settle",
    });
    expect(settlement.settledCount).toBe(2);
    expect(await ItemInstance.count({
      where: { characterId: [left.character.id, right.character.id], itemId: "prototype_spirit_terminal" },
    })).toBe(2);
    expect((await basicSeasons.settleCurrent({
      operator,
      reason: "settle compatibility season",
      requestId: "basic-settle",
    })).id).toBe(settlement.id);
    expect((await basicSeasons.settleCurrent({
      operator,
      reason: "repeat settled season safely",
      requestId: "basic-settle-again",
    })).settledCount).toBe(0);
    const lateLeft = await authentication.register("basic_season_late_left", "结算后甲");
    const lateRight = await authentication.register("basic_season_late_right", "结算后乙");
    await Promise.all([
      database.transaction(transaction => basicSeasons.profile(lateLeft.character.id, transaction)),
      database.transaction(transaction => basicSeasons.profile(lateRight.character.id, transaction)),
    ]);
    await expect(database.transaction(transaction => basicSeasons.recordRankedMatch(
      lateLeft.character.id,
      lateRight.character.id,
      lateLeft.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "SEASON_ALREADY_SETTLED" });
    expect((await basicSeasons.leaderboard("basic_current"))[0]).toMatchObject({
      settled: true,
    });
    expect(await SeasonSettlement.findOne({
      where: { seasonId: "basic_current", characterId: left.character.id },
    })).toMatchObject({ rewardTierId: "basic_unique_reward", divisionId: null });
    await expect(database.transaction(transaction => basicSeasons.recordRankedMatch(
      left.character.id,
      right.character.id,
      null,
      transaction,
    ))).rejects.toMatchObject({ code: "SEASON_ALREADY_SETTLED" });
    await expect(basicSeasons.switchSeason("basic_history", {
      operator,
      reason: "idempotency conflict",
      requestId: "basic-settle",
    })).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(basicSeasons.rollback({
      operator,
      reason: "rollback idempotency conflict",
      requestId: "basic-settle",
    })).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

    await basicSeasons.switchSeason("basic_history", {
      operator,
      reason: "switch to compatibility history",
      requestId: "basic-switch-history",
    });
    await Promise.all([
      database.transaction(transaction => basicSeasons.profile(left.character.id, transaction)),
      database.transaction(transaction => basicSeasons.profile(right.character.id, transaction)),
    ]);
    expect((await basicSeasons.status(left.character.id)).join(" ")).toContain(
      "继承自 basic_current",
    );
    await expect(basicSeasons.leaderboard("missing-season"))
      .rejects.toMatchObject({ code: "SEASON_NOT_FOUND" });
    await database.transaction(transaction => basicSeasons.recordRankedMatch(
      left.character.id,
      right.character.id,
      null,
      transaction,
    ));
    const rollback = await basicSeasons.rollback({
      operator,
      reason: "rollback season without compensation",
      requestId: "basic-rollback",
    });
    expect(rollback.compensatedCount).toBe(0);
    expect((await basicSeasons.prometheusLines()).join("\n")).toMatch(
      /mud_season_info[\s\S]*mud_season_settlements_total/u,
    );
    expect(((await basicSeasons.adminOverview()).operations as unknown[]).length)
      .toBeGreaterThan(0);
    expect(await basicSeasons.historyLines(left.character.id))
      .toContainEqual(expect.stringContaining("奖励档 basic_unique_reward"));

    const noSeasonCatalog = new ContentCatalog({
      schemaVersion: 1,
      defaultRoomId: basicCatalog.defaultRoomId,
      items: [...basicCatalog.items],
      rooms: [...basicCatalog.rooms],
      realms: [...basicCatalog.realms],
      techniques: [...basicCatalog.techniques],
      martialArts: [...basicCatalog.martialArts],
      enemies: [...basicCatalog.enemies],
      expeditions: [...basicCatalog.expeditions],
      companyIndustries: [...basicCatalog.companyIndustries],
      legacyAliases: [...basicCatalog.legacyAliases],
      breakthroughEvents: [...basicCatalog.breakthroughEvents],
      glossary: [...basicCatalog.glossary],
      quests: [...basicCatalog.quests],
      academyCourses: [...basicCatalog.academyCourses],
      seasons: [],
    });
    const unconfigured = new SeasonService(
      noSeasonCatalog,
      database,
      ledger,
      new InventoryService(noSeasonCatalog),
      admin,
      new DatabaseClock(database.sequelize),
      quests,
    );
    await expect(unconfigured.currentSeason()).rejects.toMatchObject({
      code: "SEASON_NOT_CONFIGURED",
    });
  });

  it("修炼、武技、突破和闭关覆盖权限前置与状态边界", async () => {
    const registered = await authentication.register("cultivation_edges", "边界修士");
    const characterId = registered.character.id;
    const plainCultivation = new CultivationService(catalog, world, quests);
    expect((await cultivation.status(characterId)).join(" ")).toContain("主修：未定");
    expect((await cultivation.techniques(characterId)).join(" ")).toMatch(/主动术法[\s\S]*被动能力/u);
    expect((await cultivation.martialArts(characterId)).join(" ")).toMatch(/前置功法未习得[\s\S]*需筑台/u);

    await expect(database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "missing-art",
      transaction,
    ))).rejects.toMatchObject({ code: "MARTIAL_ART_NOT_FOUND" });
    await expect(database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "star_guard",
      transaction,
    ))).rejects.toMatchObject({ code: "REALM_TOO_LOW" });
    await expect(database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "finger_spark",
      transaction,
    ))).rejects.toMatchObject({ code: "TECHNIQUE_REQUIRED" });
    expect(await database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "falling_leaf_step",
      transaction,
    ))).toContain("已习得");
    expect(await database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "falling_leaf_step",
      transaction,
    ))).toContain("已研习");
    await expect(database.transaction(transaction => cultivation.setMartialArt(
      characterId,
      "missing-art",
      transaction,
    ))).rejects.toMatchObject({ code: "MARTIAL_ART_NOT_FOUND" });
    await expect(database.transaction(transaction => cultivation.setMartialArt(
      characterId,
      "traffic_sword_step",
      transaction,
    ))).rejects.toMatchObject({ code: "MARTIAL_ART_NOT_LEARNED" });

    await expect(database.transaction(transaction => cultivation.practice(
      characterId,
      "missing-technique",
      transaction,
    ))).rejects.toMatchObject({ code: "TECHNIQUE_NOT_FOUND" });
    await expect(database.transaction(transaction => cultivation.practice(
      characterId,
      "void_star_sutra",
      transaction,
    ))).rejects.toMatchObject({ code: "REALM_TOO_LOW" });
    expect(await database.transaction(transaction => cultivation.practice(
      characterId,
      "thunder_focus_art",
      transaction,
    ))).toContain("ability use");
    expect(await database.transaction(transaction => cultivation.practice(
      characterId,
      "sword_heart_clarity",
      transaction,
    ))).toContain("被动战斗加成");
    await expect(database.transaction(transaction => plainCultivation.meditate(
      characterId,
      5,
      transaction,
    ))).rejects.toMatchObject({ code: "TECHNIQUE_REQUIRED" });
    for (const minutes of [0, 31, 1.5]) {
      await expect(database.transaction(transaction => plainCultivation.meditate(
        characterId,
        minutes,
        transaction,
      ))).rejects.toMatchObject({ code: "INVALID_DURATION" });
    }
    await database.transaction(transaction => cultivation.practice(
      characterId,
      "basic_breathing",
      transaction,
    ));
    expect(await database.transaction(transaction => cultivation.learnMartialArt(
      characterId,
      "finger_spark",
      transaction,
    ))).not.toContain("当前为主武技");
    expect(await database.transaction(transaction => cultivation.setMartialArt(
      characterId,
      "finger_spark",
      transaction,
    ))).toContain("设为主武技");

    await Character.update({ energy: 0 }, { where: { id: characterId } });
    await expect(database.transaction(transaction => plainCultivation.meditate(
      characterId,
      5,
      transaction,
    ))).rejects.toMatchObject({ code: "ENERGY_LOW" });
    await Character.update({ energy: 200 }, { where: { id: characterId } });
    await database.transaction(transaction => cultivation.practice(
      characterId,
      "commuter_body_art",
      transaction,
    ));
    await database.transaction(transaction => plainCultivation.meditate(
      characterId,
      10,
      transaction,
    ));
    await database.transaction(transaction => cultivation.practice(
      characterId,
      "urban_sword_breath",
      transaction,
    ));
    await database.transaction(transaction => plainCultivation.meditate(
      characterId,
      20,
      transaction,
    ));
    expect(await CharacterCultivation.findByPk(characterId)).toMatchObject({
      activeTechniqueId: "urban_sword_breath",
      body: expect.any(Number),
      mind: expect.any(Number),
    });

    const state = await CharacterCultivation.findByPk(characterId);
    state!.realmId = "true_immortal";
    await state!.save();
    await expect(database.transaction(transaction => cultivation.prepareBreakthrough(
      characterId,
      transaction,
    ))).rejects.toMatchObject({ code: "NO_NEXT_REALM" });
    state!.realmId = "mortal";
    state!.cultivation = "100000";
    state!.mind = 1000;
    state!.body = 1000;
    await state!.save();
    await database.transaction(transaction => cultivation.prepareBreakthrough(
      characterId,
      transaction,
    ));
    await expect(database.transaction(transaction => cultivation.prepareBreakthrough(
      characterId,
      transaction,
    ))).rejects.toMatchObject({ code: "BREAKTHROUGH_EXISTS" });
    state!.realmId = "breath";
    await state!.save();
    await expect(database.transaction(transaction => cultivation.startBreakthrough(
      characterId,
      transaction,
    ))).rejects.toMatchObject({ code: "BREAKTHROUGH_STALE" });
    state!.realmId = "mortal";
    await state!.save();
    await database.transaction(transaction => cultivation.startBreakthrough(
      characterId,
      transaction,
    ));
    await expect(database.transaction(transaction => cultivation.startBreakthrough(
      characterId,
      transaction,
    ))).rejects.toMatchObject({ code: "BREAKTHROUGH_NOT_PREPARED" });

    const retreatPlayer = await authentication.register("retreat_edges", "闭关边界");
    expect(await cultivation.retreatStatus(retreatPlayer.character.id)).toBe("当前没有进行中的闭关。");
    await expect(database.transaction(transaction => plainCultivation.startRetreat(
      retreatPlayer.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "TECHNIQUE_REQUIRED" });
    await database.transaction(transaction => plainCultivation.practice(
      retreatPlayer.character.id,
      "basic_breathing",
      transaction,
    ));
    await database.transaction(transaction => plainCultivation.startRetreat(
      retreatPlayer.character.id,
      transaction,
    ));
    await expect(database.transaction(transaction => plainCultivation.startRetreat(
      retreatPlayer.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "RETREAT_ACTIVE" });
    const retreat = await RetreatInstance.findOne({
      where: { characterId: retreatPlayer.character.id, status: "ACTIVE" },
    });
    retreat!.techniqueId = "removed_technique";
    await retreat!.save();
    expect(await plainCultivation.retreatStatus(retreatPlayer.character.id)).toContain("removed_technique");
    await database.transaction(transaction => plainCultivation.stopRetreat(
      retreatPlayer.character.id,
      transaction,
    ));
    await expect(database.transaction(transaction => plainCultivation.stopRetreat(
      retreatPlayer.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "RETREAT_NOT_ACTIVE" });
  });

  it("书院入学、课程和体力边界均返回稳定领域错误", async () => {
    const student = await authentication.register("academy_edges", "书院边界");
    const outsider = await authentication.register("academy_outsider", "未入学者");
    expect(await academy.status(student.character.id)).toContain("尚未入学");
    await expect(database.transaction(transaction => academy.study(
      outsider.character.id,
      "cultivation_safety",
      transaction,
    ))).rejects.toMatchObject({ code: "ACADEMY_NOT_ENROLLED" });
    await expect(database.transaction(transaction => academy.study(
      student.character.id,
      "missing-course",
      transaction,
    ))).rejects.toMatchObject({ code: "COURSE_NOT_FOUND" });
    expect(await database.transaction(transaction => academy.enroll(
      student.character.id,
      transaction,
    ))).toContain("已注册");
    expect(await academy.status(student.character.id)).toContain("无");
    expect(await database.transaction(transaction => academy.enroll(
      student.character.id,
      transaction,
    ))).toContain("已经拥有");
    await Character.update({ energy: 0 }, { where: { id: student.character.id } });
    await expect(database.transaction(transaction => academy.study(
      student.character.id,
      "cultivation_safety",
      transaction,
    ))).rejects.toMatchObject({ code: "ENERGY_LOW" });
    await Character.update({ energy: 200 }, { where: { id: student.character.id } });
    await database.transaction(transaction => academy.study(
      student.character.id,
      "cultivation_safety",
      transaction,
    ));
    await expect(database.transaction(transaction => academy.study(
      student.character.id,
      "cultivation_safety",
      transaction,
    ))).rejects.toMatchObject({ code: "COURSE_COMPLETED" });
  });

  it("含运行态门禁的内容激活在未配置状态协调器时失败关闭", async () => {
    const manager = new ContentManager(
      config.contentDirectory,
      catalog,
      database,
      new AppLogger({ test: "content-gate-reconciler-required" }),
    );
    await expect(manager.initialize()).rejects.toThrow(
      /未配置运行态状态协调器/u,
    );
    expect(await ContentPackInstallation.count()).toBe(0);
  });

  it("内容包启停失败时保留旧目录并回滚安装状态", async () => {
    const legacy = await authentication.register(
      "legacy_exped_snap",
      "旧秘境快照",
    );
    await CharacterProfile.update(
      { roomId: "expedition_gate" },
      { where: { characterId: legacy.character.id } },
    );
    await database.transaction((transaction) =>
      expedition.enter(legacy.character.id, "tide_ruins", transaction),
    );
    const legacyInstance = await ExpeditionInstance.findOne({
      where: { characterId: legacy.character.id, status: "ACTIVE" },
    });
    legacyInstance!.definitionData = null;
    await legacyInstance!.save();
    const manager = new ContentManager(
      config.contentDirectory,
      catalog,
      database,
      new AppLogger({ test: "content-manager" }),
    );
    const roomGates = new RoomGateActivationReconciler(inventory);
    manager.setStateReconciler((candidate, context, transaction) =>
      roomGates.reconcile(candidate, context, transaction));
    await manager.initialize();
    await legacyInstance!.reload();
    expect(legacyInstance!.definitionData).toContain("extractionFailureBps");
    const originalItems = catalog.items.length;
    await expect(manager.disable("m4_mvp_world")).rejects.toThrow(/缺少依赖/u);
    expect(catalog.items.length).toBe(originalItems);
    expect((await ContentPackInstallation.findByPk("m4_mvp_world"))?.enabled).toBe(true);
  });

  it("内容包预检不写库且回滚选择活动版本的上一版", async () => {
    const manager = new ContentManager(
      config.contentDirectory,
      catalog,
      database,
      new AppLogger({ test: "content-preflight" }),
    );
    const roomGates = new RoomGateActivationReconciler(inventory);
    manager.setStateReconciler((candidateCatalog, context, transaction) =>
      roomGates.reconcile(candidateCatalog, context, transaction));
    await manager.initialize();
    const candidate = {
      $schema: "../schema/content-pack-v2.schema.json",
      schemaVersion: 2 as const,
      packId: "integration_content_lifecycle",
      packVersion: "1.0.0",
      gameVersion: ">=1.2.0 <2.0.0",
      name: "集成内容生命周期",
      description: "验证预检、启用和旧版本回滚。",
    };
    const installationsBefore = await ContentPackInstallation.count();
    const report = await manager.preflight(candidate);
    expect(report).toMatchObject({
      valid: true,
      pack: { packId: candidate.packId, schemaVersion: 2 },
    });
    expect(report.loadMetrics.definitionCount).toBeGreaterThan(0);
    expect(await ContentPackInstallation.count()).toBe(installationsBefore);

    const first = await manager.upload(candidate, "integration-admin");
    const second = await manager.upload({
      ...candidate,
      packVersion: "1.1.0",
      description: "第二个可回滚版本。",
    }, "integration-admin");
    const versions = await ContentPackVersion.findAll({
      where: { packId: candidate.packId },
    });
    const firstVersion = versions.find(version => version.checksum === first.checksum)!;
    const secondVersion = versions.find(version => version.checksum === second.checksum)!;
    firstVersion.installedAt = new Date("2026-01-01T00:00:00.000Z");
    secondVersion.installedAt = new Date("2026-02-01T00:00:00.000Z");
    await Promise.all([firstVersion.save(), secondVersion.save()]);
    const stateReconciler = vi.fn(async (
      _candidate: ContentCatalog,
      context: { databaseNow: Date },
    ) => {
      expect(context.databaseNow).toBeInstanceOf(Date);
    });
    manager.setStateReconciler(stateReconciler);
    await manager.enable(candidate.packId, second.checksum!);
    expect(stateReconciler).toHaveBeenCalledTimes(1);
    expect((await ContentPackInstallation.findByPk(candidate.packId))?.activeChecksum)
      .toBe(second.checksum);
    await manager.rollback(candidate.packId);
    expect(stateReconciler).toHaveBeenCalledTimes(2);
    expect((await ContentPackInstallation.findByPk(candidate.packId))?.activeChecksum)
      .toBe(first.checksum);
    expect(catalog.loadedPacks.map(pack => pack.id)).toContain(candidate.packId);
    manager.setStateReconciler(async () => {
      throw new Error("模拟门禁状态迁移失败");
    });
    await expect(manager.enable(candidate.packId, second.checksum!))
      .rejects.toThrow(/模拟门禁状态迁移失败/u);
    expect((await ContentPackInstallation.findByPk(candidate.packId))?.activeChecksum)
      .toBe(first.checksum);
  });

  it("宗门申请、成长、队列、任务、外交、审计和管理冻结形成持久化闭环", async () => {
    const owner = await authentication.register("v13_sect_owner", "新宗主");
    const peer = await authentication.register("v13_sect_peer", "盟宗宗主");
    const member = await authentication.register("v13_sect_member", "申请弟子");
    const rejected = await authentication.register("v13_sect_rejected", "落选弟子");
    const grant = async (
      characterId: string,
      currency: "MUNDANE" | "SPIRIT_STONE",
      amount: bigint,
      requestId: string,
    ) => database.transaction(async transaction => {
      const system = await ledger.getSystemWallet(currency, transaction);
      const wallet = await ledger.getCharacterWallet(characterId, currency, transaction);
      await ledger.transfer({
        fromAccountId: system.id,
        toAccountId: wallet!.id,
        currency,
        amount,
        reason: "V13_TEST_FUND",
        requestId,
      }, transaction);
    });
    await grant(owner.character.id, "MUNDANE", 1_100_000n, "v13-sect-owner-fund");
    await grant(peer.character.id, "MUNDANE", 1_100_000n, "v13-sect-peer-fund");
    await grant(member.character.id, "MUNDANE", 10_000n, "v13-sect-member-fund");
    expect(await organizations.directory()).toEqual(["当前没有开放宗门。"]);

    const created = await database.transaction(transaction => organizations.create(
      owner.character.id,
      "同道验收宗",
      "v13-sect-create",
      transaction,
    ));
    expect(created).toContain("创建成功");
    expect(await database.transaction(transaction => organizations.create(
      owner.character.id,
      "同道验收宗",
      "v13-sect-create",
      transaction,
    ))).toBe(created);
    await database.transaction(transaction => organizations.create(
      peer.character.id,
      "盟约验收宗",
      "v13-peer-sect-create",
      transaction,
    ));
    const [sect, peerSect] = await Promise.all([
      Organization.findOne({ where: { ownerCharacterId: owner.character.id } }),
      Organization.findOne({ where: { ownerCharacterId: peer.character.id } }),
    ]);
    expect((await organizations.directory()).join(" ")).toContain("同道验收宗");

    expect(await database.transaction(transaction => organizations.apply(
      member.character.id,
      sect!.id,
      "愿参与长期共建",
      transaction,
    ))).toContain("申请已经提交");
    expect(await database.transaction(transaction => organizations.apply(
      member.character.id,
      sect!.id,
      "重复申请不会新增记录",
      transaction,
    ))).toContain("申请已经提交");
    const application = await SectApplication.findOne({
      where: { organizationId: sect!.id, characterId: member.character.id },
    });
    expect((await database.transaction(transaction =>
      organizations.applications(owner.character.id, transaction))).join(" ")).toContain(application!.id);
    expect(await database.transaction(transaction => organizations.reviewApplication(
      owner.character.id,
      application!.id,
      true,
      transaction,
    ))).toContain("已批准");
    await database.transaction(transaction => organizations.apply(
      rejected.character.id,
      sect!.id,
      "",
      transaction,
    ));
    const rejectedApplication = await SectApplication.findOne({
      where: { organizationId: sect!.id, characterId: rejected.character.id },
    });
    expect(await database.transaction(transaction => organizations.reviewApplication(
      owner.character.id,
      rejectedApplication!.id,
      false,
      transaction,
    ))).toContain("已拒绝");
    expect(await database.transaction(transaction =>
      organizations.applications(owner.character.id, transaction)))
      .toEqual(["没有待审核的入门申请。"]);
    await expect(database.transaction(transaction => organizations.leave(
      owner.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_OWNER_CANNOT_LEAVE" });
    expect(await database.transaction(transaction => organizations.appoint(
      owner.character.id,
      member.character.publicId,
      "steward",
      transaction,
    ))).toContain("STEWARD");
    expect(await database.transaction(transaction => organizations.announce(
      member.character.id,
      "执事公告验证",
      transaction,
    ))).toContain("公告已更新");

    await database.transaction(transaction => organizations.startTask(
      owner.character.id,
      "sect_daily_contribution",
      "v13-sect-task-start",
      transaction,
    ));
    expect(await database.transaction(transaction => organizations.startTask(
      owner.character.id,
      "sect_daily_contribution",
      "v13-sect-task-duplicate",
      transaction,
    ))).toContain("任务已经存在");
    expect((await organizations.taskList(owner.character.id)).join(" ")).toContain("sect_daily_contribution");
    const contribution = await database.transaction(transaction => organizations.contribute(
      owner.character.id,
      "MUNDANE",
      5_000n,
      "v13-sect-contribute",
      transaction,
    ));
    expect(contribution).toContain("Lv.2");
    expect(await database.transaction(transaction => organizations.contribute(
      owner.character.id,
      "MUNDANE",
      5_000n,
      "v13-sect-contribute",
      transaction,
    ))).toBe(contribution);
    expect(await SectTaskProgress.findOne({ where: { organizationId: sect!.id } }))
      .toMatchObject({ status: "COMPLETED", progress: 1000 });

    const buildMessage = await database.transaction(transaction => organizations.startFacilityBuild(
      owner.character.id,
      "sect_mission_hall",
      "v13-sect-build",
      transaction,
    ));
    expect(buildMessage).toContain("已排队");
    expect(await database.transaction(transaction => organizations.startFacilityBuild(
      owner.character.id,
      "sect_mission_hall",
      "v13-sect-build",
      transaction,
    ))).toBe(buildMessage);
    const build = await SectQueueJob.findOne({ where: { requestId: "v13-sect-build" } });
    await expect(database.transaction(transaction => organizations.settleQueue(
      owner.character.id,
      build!.id,
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_QUEUE_NOT_READY" });
    expect((await organizations.queueStatus(owner.character.id)).join(" ")).toContain(build!.id);
    build!.completesAt = new Date(Date.now() - 1_000);
    await build!.save();
    expect(await database.transaction(transaction => organizations.settleQueue(
      owner.character.id,
      build!.id,
      transaction,
    ))).toContain("Lv.1");

    await expect(database.transaction(transaction => organizations.startResearch(
      member.character.id,
      "research_shared_ledger",
      "v13-steward-research-denied",
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_PERMISSION_DENIED" });
    await database.transaction(transaction => organizations.startResearch(
      owner.character.id,
      "research_shared_ledger",
      "v13-sect-research",
      transaction,
    ));
    const research = await SectQueueJob.findOne({ where: { requestId: "v13-sect-research" } });
    research!.completesAt = new Date(Date.now() - 1_000);
    await research!.save();
    expect(await database.transaction(transaction => organizations.settleQueue(
      owner.character.id,
      research!.id,
      transaction,
    ))).toContain("已经完成");
    expect((await organizations.researchList(owner.character.id)).join(" ")).toContain("research_shared_ledger");

    await expect(database.transaction(transaction => organizations.proposeDiplomacy(
      owner.character.id,
      sect!.id,
      "friendly",
      "v13-sect-diplomacy-self",
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_DIPLOMACY_SELF" });
    await expect(database.transaction(transaction => organizations.proposeDiplomacy(
      owner.character.id,
      peerSect!.id,
      "invalid",
      "v13-sect-diplomacy-invalid",
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_DIPLOMACY_INVALID" });
    const proposal = await database.transaction(transaction => organizations.proposeDiplomacy(
      owner.character.id,
      peerSect!.id,
      "friendly",
      "v13-sect-diplomacy",
      transaction,
    ));
    expect(proposal).toContain("提交对方确认");
    const diplomacy = await SectDiplomacy.findOne({ where: { requestId: "v13-sect-diplomacy" } });
    expect(diplomacy?.initiatedBy).toBe(sect!.id);
    await expect(database.transaction(transaction => organizations.respondDiplomacy(
      owner.character.id,
      diplomacy!.id,
      true,
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_DIPLOMACY_NOT_PENDING" });
    expect(await database.transaction(transaction => organizations.respondDiplomacy(
      peer.character.id,
      diplomacy!.id,
      true,
      transaction,
    ))).toContain("已生效");

    await database.transaction(transaction => organizations.contribute(
      owner.character.id,
      "MUNDANE",
      6_000n,
      "v13-sect-research-fund",
      transaction,
    ));
    await database.transaction(transaction => organizations.startResearch(
      owner.character.id,
      "research_role_drills",
      "v13-sect-cancellable-research",
      transaction,
    ));
    const operator = await AdminUser.create({
      username: "v13_governor",
      passwordHash: "test-only-hash",
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
    await admin.governSect({
      operator,
      target: sect!.id,
      action: "cancel_queue",
      reason: "integration governance",
      requestId: "v13-admin-cancel-queue",
    });
    expect(await SectQueueJob.count({ where: { organizationId: sect!.id, status: "ACTIVE" } })).toBe(0);
    await admin.governSect({
      operator,
      target: sect!.id,
      action: "freeze",
      reason: "integration governance",
      requestId: "v13-admin-freeze",
    });
    await admin.governSect({
      operator,
      target: sect!.id,
      action: "freeze",
      reason: "integration governance",
      requestId: "v13-admin-freeze",
    });
    await expect(database.transaction(transaction => organizations.upgrade(
      owner.character.id,
      "scripture_hall",
      "v13-frozen-upgrade",
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_NOT_ACTIVE" });
    const progressCount = await SectTaskProgress.count();
    await database.transaction(transaction => organizations.recordTaskEvent(
      owner.character.id,
      "WORLD_EVENT",
      "tide_dragon_world_boss",
      1,
      transaction,
    ));
    expect(await SectTaskProgress.count()).toBe(progressCount);
    await admin.governSect({
      operator,
      target: sect!.id,
      action: "unfreeze",
      reason: "integration governance",
      requestId: "v13-admin-unfreeze",
    });
    expect((await admin.sects()).find(item => item.id === sect!.id)).toMatchObject({
      status: "ACTIVE",
      members: 2,
    });
    expect(await SectAuditLog.count({ where: { organizationId: sect!.id } })).toBeGreaterThan(8);
    expect((await organizations.logs(owner.character.id)).join(" ")).toContain("DIPLOMACY_PROPOSE");
    expect(await database.transaction(transaction => organizations.leave(
      member.character.id,
      transaction,
    ))).toContain("已退出宗门");
    await expect(database.transaction(transaction => organizations.disband(
      peer.character.id,
      "wrong-confirmation",
      "v13-peer-disband-wrong",
      transaction,
    ))).rejects.toMatchObject({ code: "SECT_DISBAND_CONFIRMATION" });
    const disbanded = await database.transaction(transaction => organizations.disband(
      peer.character.id,
      peerSect!.id,
      "v13-peer-disband",
      transaction,
    ));
    expect(disbanded).toContain("已解散");
    expect(await database.transaction(transaction => organizations.disband(
      peer.character.id,
      peerSect!.id,
      "v13-peer-disband",
      transaction,
    ))).toBe(disbanded);
  });

  it("队伍邀请、申请、转让、定位、准备、匹配和离队保持一致", async () => {
    const leader = await authentication.register("v13_party_leader", "队长甲");
    const applicant = await authentication.register("v13_party_applicant", "申请乙");
    const invited = await authentication.register("v13_party_invited", "受邀丙");
    const matched = await authentication.register("v13_party_matched", "匹配丁");
    const rejected = await authentication.register("v13_party_rejected", "驳回戊");
    const declined = await authentication.register("v13_party_declined", "拒邀己");
    const soloCreate = await authentication.register("v13_party_solo_create", "独队庚");
    const soloMatch = await authentication.register("v13_party_solo_match", "独配辛");
    expect(await parties.status(leader.character.id)).toEqual(["当前没有队伍。"]);
    await expect(database.transaction(transaction => parties.create(
      leader.character.id,
      "missing-raid",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_FOUND" });
    await expect(database.transaction(transaction => parties.setReady(
      leader.character.id,
      true,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_NOT_FOUND" });
    await expect(database.transaction(transaction => parties.leave(
      leader.character.id,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_NOT_FOUND" });
    expect(await database.transaction(transaction => parties.create(
      soloCreate.character.id,
      undefined,
      transaction,
    ))).toContain("队伍已创建");
    expect((await parties.status(soloCreate.character.id))[0]).toContain("目标 未指定");
    await database.transaction(transaction => parties.leave(soloCreate.character.id, transaction));
    expect(await database.transaction(transaction => parties.match(
      soloMatch.character.id,
      "four_arts_crucible",
      transaction,
    ))).toContain("已创建匹配队伍");
    await database.transaction(transaction => parties.leave(soloMatch.character.id, transaction));
    expect(await database.transaction(transaction => parties.create(
      leader.character.id,
      "four_arts_crucible",
      transaction,
    ))).toContain("队伍已创建");
    const party = await PartyInstance.findOne({ where: { leaderCharacterId: leader.character.id } });
    await expect(database.transaction(transaction => parties.create(
      leader.character.id,
      undefined,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_MEMBERSHIP_EXISTS" });
    await expect(database.transaction(transaction => parties.apply(
      applicant.character.id,
      "missing-party",
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_NOT_OPEN" });
    await database.transaction(transaction => parties.apply(
      rejected.character.id,
      party!.id,
      transaction,
    ));
    expect(await database.transaction(transaction => parties.reviewApplication(
      leader.character.id,
      rejected.character.publicId,
      false,
      transaction,
    ))).toContain("已拒绝");
    expect(await database.transaction(transaction => parties.apply(
      applicant.character.id,
      party!.id,
      transaction,
    ))).toContain("已申请");
    expect(await database.transaction(transaction => parties.reviewApplication(
      leader.character.id,
      applicant.character.publicId,
      true,
      transaction,
    ))).toContain("已加入");
    await database.transaction(transaction => parties.invite(
      leader.character.id,
      invited.character.publicId,
      transaction,
    ));
    expect(await database.transaction(transaction => parties.respondInvite(
      invited.character.id,
      true,
      transaction,
    ))).toContain("已加入");
    await database.transaction(transaction => parties.invite(
      leader.character.id,
      declined.character.publicId,
      transaction,
    ));
    expect(await database.transaction(transaction => parties.respondInvite(
      declined.character.id,
      false,
      transaction,
    ))).toContain("已拒绝");
    await expect(database.transaction(transaction => parties.transfer(
      leader.character.id,
      rejected.character.publicId,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_MEMBER_NOT_FOUND" });
    await database.transaction(transaction => parties.transfer(
      leader.character.id,
      applicant.character.publicId,
      transaction,
    ));
    await database.transaction(transaction => parties.transfer(
      applicant.character.id,
      leader.character.publicId,
      transaction,
    ));
    await database.transaction(transaction => parties.setRole(
      applicant.character.id,
      "support",
      undefined,
      transaction,
    ));
    await expect(database.transaction(transaction => parties.setRole(
      applicant.character.id,
      "healer",
      undefined,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_ROLE_INVALID" });
    await expect(database.transaction(transaction => parties.setRole(
      applicant.character.id,
      "support",
      invited.character.publicId,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_LEADER_REQUIRED" });
    await database.transaction(transaction => parties.setReady(
      applicant.character.id,
      true,
      transaction,
    ));
    expect((await parties.status(applicant.character.id)).join(" ")).toContain("已准备");
    expect(await database.transaction(transaction => parties.setReady(
      applicant.character.id,
      false,
      transaction,
    ))).toContain("已取消准备");
    await database.transaction(transaction => parties.setReady(applicant.character.id, true, transaction));
    expect(await database.transaction(transaction => parties.leave(
      applicant.character.id,
      transaction,
    ))).toContain("已退出");
    expect(await database.transaction(transaction => parties.match(
      leader.character.id,
      "four_arts_crucible",
      transaction,
    ))).toContain("已进入");
    await expect(database.transaction(transaction => parties.match(
      leader.character.id,
      "missing-raid",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_FOUND" });
    expect(await database.transaction(transaction => parties.match(
      matched.character.id,
      "four_arts_crucible",
      transaction,
    ))).toContain("自动加入");
    expect((await parties.status(matched.character.id)).join(" ")).toContain(party!.id);
    expect(await PartyMemberV13.count({ where: { partyId: party!.id, status: "ACTIVE" } })).toBe(3);
  });

  it("团队秘境持久化超时、幂等重试、阶段推进、撤离和掉落证明", async () => {
    const leader = await authentication.register("v13_raid_leader", "团本先锋");
    const support = await authentication.register("v13_raid_support", "团本支援");
    const outsider = await authentication.register("v13_raid_outsider", "团本外客");
    const questEventSpy = vi.spyOn(quests, "recordEvent");
    expect(raids.list().join(" ")).toContain("four_arts_crucible");
    expect(await raids.status(leader.character.id)).toEqual(["没有团队秘境记录。"]);
    expect(await raids.replay(leader.character.id)).toEqual(["没有团队秘境重放记录。"]);
    await expect(database.transaction(transaction => raids.start(
      leader.character.id,
      "missing-raid",
      "v13-raid-missing",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_FOUND" });
    await expect(database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-no-party",
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_NOT_FOUND" });
    for (const characterId of [leader.character.id, support.character.id]) {
      await CharacterProfile.update({ roomId: "fourcraft_ruins" }, { where: { characterId } });
      await CharacterCultivation.update({ realmId: "meridian" }, { where: { characterId } });
    }
    await database.transaction(transaction => parties.create(
      leader.character.id,
      "four_arts_crucible",
      transaction,
    ));
    await database.transaction(transaction => parties.invite(
      leader.character.id,
      support.character.publicId,
      transaction,
    ));
    await database.transaction(transaction => parties.respondInvite(
      support.character.id,
      true,
      transaction,
    ));
    await expect(database.transaction(transaction => raids.start(
      support.character.id,
      "four_arts_crucible",
      "v13-raid-nonleader",
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_LEADER_REQUIRED" });
    await expect(database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-not-ready",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_READY" });
    await database.transaction(transaction => parties.setRole(
      leader.character.id,
      "vanguard",
      undefined,
      transaction,
    ));
    await database.transaction(transaction => parties.setReady(leader.character.id, true, transaction));
    await database.transaction(transaction => parties.setReady(support.character.id, true, transaction));
    await expect(database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-role-missing",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_ROLE_REQUIRED" });
    await database.transaction(transaction => parties.setRole(
      support.character.id,
      "support",
      undefined,
      transaction,
    ));
    await database.transaction(transaction => parties.setReady(support.character.id, true, transaction));
    const started = await database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-start",
      transaction,
    ));
    expect(started).toContain("已开始");
    expect(await database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-start",
      transaction,
    ))).toContain("已经开始");
    await expect(database.transaction(transaction => raids.start(
      support.character.id,
      "four_arts_crucible",
      "v13-raid-start",
      transaction,
    ))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(database.transaction(transaction => raids.start(
      leader.character.id,
      "four_arts_crucible",
      "v13-raid-already-active",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_ACTIVE" });
    await expect(database.transaction(transaction => raids.retry(
      leader.character.id,
      "v13-raid-retry-active",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_WIPED" });
    await expect(database.transaction(transaction => raids.extract(
      support.character.id,
      "v13-raid-extract-nonleader",
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_LEADER_REQUIRED" });
    await expect(database.transaction(transaction => raids.act(
      outsider.character.id,
      "attack",
      "v13-raid-outsider-action",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_NOT_ACTIVE" });
    await expect(database.transaction(transaction => raids.act(
      leader.character.id,
      "dance",
      "v13-raid-invalid-action",
      transaction,
    ))).rejects.toMatchObject({ code: "RAID_ACTION_INVALID" });
    expect((await raids.status(leader.character.id))[0]).toContain("ACTIVE");
    const run = await RaidRun.findOne({ where: { requestId: "v13-raid-start" } });
    run!.deadlineAt = new Date(Date.now() - 1_000);
    await run!.save();
    const timedOut = await database.transaction(transaction => raids.act(
      leader.character.id,
      "defend",
      "v13-raid-timeout-action",
      transaction,
    ));
    expect(timedOut).toContain("超过时限");
    expect(await database.transaction(transaction => raids.act(
      leader.character.id,
      "defend",
      "v13-raid-timeout-action",
      transaction,
    ))).toBe(timedOut);
    const retry = await database.transaction(transaction => raids.retry(
      leader.character.id,
      "v13-raid-retry",
      transaction,
    ));
    expect(retry).toContain("重试");
    expect(await database.transaction(transaction => raids.retry(
      leader.character.id,
      "v13-raid-retry",
      transaction,
    ))).toBe(retry);
    await expect(database.transaction(transaction => parties.setReady(
      support.character.id,
      false,
      transaction,
    ))).rejects.toMatchObject({ code: "PARTY_IN_RAID" });

    const firstAction = await database.transaction(transaction => raids.act(
      leader.character.id,
      "attack",
      "v13-raid-action-first",
      transaction,
    ));
    expect(firstAction).toContain("行动贡献");
    await expect(database.transaction(transaction => raids.act(
      leader.character.id,
      "defend",
      "v13-raid-action-first",
      transaction,
    ))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(database.transaction(transaction => raids.act(
      leader.character.id,
      "attack",
      "v13-raid-action-first-again",
      transaction,
    ))).rejects.toMatchObject({ code: "TEAM_RAID_ALREADY_ACTED" });
    await database.transaction(transaction => raids.act(
      support.character.id,
      "support",
      "v13-raid-action-first-support",
      transaction,
    ));

    for (let turn = 1; turn < 12; turn += 1) {
      await run!.reload();
      if (run!.status === "CLEARED") break;
      await database.transaction(transaction => raids.act(
        leader.character.id,
        "defend",
        `v13-raid-action-${turn}-leader`,
        transaction,
      ));
      await database.transaction(transaction => raids.act(
        support.character.id,
        "support",
        `v13-raid-action-${turn}-support`,
        transaction,
      ));
    }
    expect((await run!.reload()).status).toBe("CLEARED");
    const clearEvents = questEventSpy.mock.calls.filter((call) =>
      call[1] === "EVENT" && call[2] === "four_arts_crucible",
    );
    expect(clearEvents.map((call) => call[0]).sort()).toEqual(
      [leader.character.id, support.character.id].sort(),
    );
    expect(clearEvents.every((call) => call[3] === 3)).toBe(true);
    expect((await raids.status(leader.character.id))[1]).toMatch(/全部|阶段/u);
    const extracted = await database.transaction(transaction => raids.extract(
      leader.character.id,
      "v13-raid-extract",
      transaction,
    ));
    expect(extracted).toContain("撤离完成");
    expect(await database.transaction(transaction => raids.extract(
      leader.character.id,
      "v13-raid-extract",
      transaction,
    ))).toBe(extracted);
    expect(questEventSpy.mock.calls.filter((call) =>
      call[1] === "EVENT" && call[2] === "four_arts_crucible",
    )).toHaveLength(clearEvents.length);
    const loot = JSON.parse((await run!.reload()).lootData!) as {
      allocations: Array<{ proof: string }>;
    };
    expect(loot.allocations.length).toBeGreaterThanOrEqual(2);
    expect(loot.allocations.every(item => /^[a-f0-9]{64}$/u.test(item.proof))).toBe(true);
    expect(await RaidParticipant.count({ where: { raidRunId: run!.id, status: "EXTRACTED" } })).toBe(2);
    expect(await RaidAction.count({ where: { raidRunId: run!.id } })).toBeGreaterThan(8);
    expect(await MailMessage.count()).toBe(2);
    expect((await raids.replay(support.character.id)).join(" ")).toContain("proof=");
    questEventSpy.mockRestore();
  });

  it("世界多人事件校验区域、反挂机、多样行动、邮件奖励和重放", async () => {
    const players = await Promise.all(Array.from({ length: 8 }, (_, index) =>
      authentication.register(`v13_world_${index}`, `协作修士${index}`)));
    const outsider = await authentication.register("v13_world_outsider", "协作外客");
    expect((await multiplayerWorld.list()).join(" ")).toContain("harbor_tide_evacuation");
    expect(await multiplayerWorld.status("missing-instance")).toEqual(["多人世界事件不存在。"]);
    expect(await multiplayerWorld.replay("missing-instance")).toEqual(["该实例还没有行动记录。"]);
    await expect(database.transaction(transaction => multiplayerWorld.start(
      "missing-world-event",
      "v13-world-missing",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_DEFINITION_NOT_FOUND" });
    for (const player of players) {
      await CharacterProfile.update(
        { roomId: "harbor_square" },
        { where: { characterId: player.character.id } },
      );
    }
    const started = await database.transaction(transaction => multiplayerWorld.start(
      "harbor_tide_evacuation",
      "v13-world-start",
      transaction,
    ));
    expect(started).toContain("已启动");
    expect(await database.transaction(transaction => multiplayerWorld.start(
      "harbor_tide_evacuation",
      "v13-world-start",
      transaction,
    ))).toContain("已经启动");
    await expect(database.transaction(transaction => multiplayerWorld.start(
      "four_gate_emergency_repair",
      "v13-world-start",
      transaction,
    ))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const instance = await MultiplayerWorldInstance.findOne({ where: { requestId: "v13-world-start" } });
    expect(await database.transaction(transaction => multiplayerWorld.start(
      "harbor_tide_evacuation",
      "v13-world-existing",
      transaction,
    ))).toContain("已经启动");
    expect(await multiplayerWorld.replay(instance!.id)).toEqual(["该实例还没有行动记录。"]);
    await expect(database.transaction(transaction => multiplayerWorld.settle(
      instance!.id,
      false,
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_NOT_READY" });
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      outsider.character.id,
      instance!.id,
      "defend",
      "v13-world-wrong-room",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_WRONG_ROOM" });
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      players[0]!.character.id,
      instance!.id,
      "dance",
      "v13-world-invalid-action",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_ACTION_INVALID" });
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      players[0]!.character.id,
      "missing-instance",
      "defend",
      "v13-world-missing-instance",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_INSTANCE_NOT_ACTIVE" });

    const first = players[0]!;
    const firstAction = await database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "defend",
      "v13-world-first",
      transaction,
    ));
    expect(await database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "defend",
      "v13-world-first",
      transaction,
    ))).toBe(firstAction);
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "support",
      "v13-world-first",
      transaction,
    ))).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "defend",
      "v13-world-first-repeat",
      transaction,
    ));
    expect(await MultiplayerWorldParticipant.findOne({
      where: { instanceId: instance!.id, characterId: first.character.id },
    })).toMatchObject({ eligible: false, actionCount: 2 });
    expect((await multiplayerWorld.status(instance!.id)).join(" ")).toContain("未达标");
    await database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "support",
      "v13-world-first-diverse",
      transaction,
    ));
    for (const [index, player] of players.slice(1).entries()) {
      await database.transaction(transaction => multiplayerWorld.contribute(
        player.character.id,
        instance!.id,
        "defend",
        `v13-world-${index}-defend`,
        transaction,
      ));
      await database.transaction(transaction => multiplayerWorld.contribute(
        player.character.id,
        instance!.id,
        "support",
        `v13-world-${index}-support`,
        transaction,
      ));
    }
    expect(await MultiplayerWorldParticipant.count({
      where: { instanceId: instance!.id, eligible: true },
    })).toBe(8);
    const settled = await database.transaction(transaction => multiplayerWorld.settle(
      instance!.id,
      false,
      transaction,
    ));
    expect(settled).toContain("完成");
    expect(await database.transaction(transaction => multiplayerWorld.settle(
      instance!.id,
      false,
      transaction,
    ))).toBe(settled);
    expect(await MailMessage.count()).toBe(8);
    expect(await MultiplayerWorldAction.count({ where: { instanceId: instance!.id } })).toBe(17);
    expect((await multiplayerWorld.replay(instance!.id)).join(" ")).toContain("proof=");
    expect((await multiplayerWorld.status(instance!.id))[0]).toContain("COMPLETED");
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      instance!.id,
      "support",
      "v13-world-after-settle",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_INSTANCE_NOT_ACTIVE" });

    await CharacterProfile.update(
      { roomId: "formation_yard" },
      { where: { characterId: first.character.id } },
    );
    await database.transaction(transaction => multiplayerWorld.start(
      "four_gate_emergency_repair",
      "v13-world-failed-start",
      transaction,
    ));
    const failedInstance = await MultiplayerWorldInstance.findOne({
      where: { requestId: "v13-world-failed-start" },
    });
    failedInstance!.endsAt = new Date(Date.now() - 1_000);
    await failedInstance!.save();
    await expect(database.transaction(transaction => multiplayerWorld.contribute(
      first.character.id,
      failedInstance!.id,
      "support",
      "v13-world-expired-action",
      transaction,
    ))).rejects.toMatchObject({ code: "MULTIPLAYER_INSTANCE_EXPIRED" });
    expect(await database.transaction(transaction => multiplayerWorld.settle(
      failedInstance!.id,
      true,
      transaction,
    ))).toContain("失败");
    expect(await database.transaction(transaction => multiplayerWorld.settle(
      failedInstance!.id,
      true,
      transaction,
    ))).toContain("失败");

    for (const player of players) {
      await CharacterProfile.update(
        { roomId: "breakwater" },
        { where: { characterId: player.character.id } },
      );
    }
    await database.transaction(transaction => multiplayerWorld.start(
      "tide_dragon_world_boss",
      "v13-world-boss-start",
      transaction,
    ));
    const boss = await MultiplayerWorldInstance.findOne({ where: { requestId: "v13-world-boss-start" } });
    expect((await multiplayerWorld.list()).join(" ")).toContain(boss!.id);
    for (const [index, player] of players.entries()) {
      for (const action of ["attack", "support"] as const) {
        await database.transaction(transaction => multiplayerWorld.contribute(
          player.character.id,
          boss!.id,
          action,
          `v13-world-boss-${index}-${action}`,
          transaction,
        ));
      }
    }
    for (let extra = 0; extra < 20; extra += 1) {
      await boss!.reload();
      const state = JSON.parse(boss!.stateData) as { totalContribution: string; definition: { targetContribution: string } };
      if (BigInt(state.totalContribution) >= BigInt(state.definition.targetContribution)) break;
      await database.transaction(transaction => multiplayerWorld.contribute(
        players[extra % players.length]!.character.id,
        boss!.id,
        "defend",
        `v13-world-boss-extra-${extra}`,
        transaction,
      ));
    }
    expect(await database.transaction(transaction => multiplayerWorld.settle(
      boss!.id,
      false,
      transaction,
    ))).toContain("完成");
    expect(await MailMessage.count()).toBe(16);
  });

  it("世界首领仅在成功结算且满足反挂机门槛后推进赛季任务", async () => {
    const eligible = await authentication.register("quest_boss_eligible", "终劫协作者");
    const repetitive = await authentication.register("quest_boss_repetitive", "终劫挂机者");
    const progress = async (characterId: string) =>
      JSON.parse((await QuestInstance.findOne({
        where: { characterId, questId: "season_heaven_trial" },
      }))!.progressData) as Record<string, number>;
    for (const registered of [eligible, repetitive]) {
      await CharacterProfile.update(
        { roomId: "final_tribulation_field" },
        { where: { characterId: registered.character.id } },
      );
      await database.transaction((transaction) =>
        quests.accept(
          registered.character.id,
          "season_heaven_trial",
          "final_tribulation_field",
          transaction,
        ),
      );
    }

    const runBoss = async (
      characterId: string,
      requestPrefix: string,
      actions: string[],
    ) => {
      await database.transaction((transaction) =>
        multiplayerWorld.start(
          "heaven_trial_season_boss",
          `${requestPrefix}-start`,
          transaction,
        ),
      );
      const instance = await MultiplayerWorldInstance.findOne({
        where: { requestId: `${requestPrefix}-start` },
      });
      for (const [index, action] of actions.entries()) {
        if (index > 0) {
          await MultiplayerWorldParticipant.update(
            { lastActionAt: new Date(0) },
            { where: { instanceId: instance!.id, characterId } },
          );
        }
        await database.transaction((transaction) =>
          multiplayerWorld.contribute(
            characterId,
            instance!.id,
            action,
            `${requestPrefix}-action-${index}`,
            transaction,
          ),
        );
      }
      await instance!.reload();
      const state = JSON.parse(instance!.stateData) as {
        totalContribution: string;
        definition: { targetContribution: string };
      };
      state.totalContribution = state.definition.targetContribution;
      instance!.stateData = JSON.stringify(state);
      await instance!.save();
      expect((await progress(characterId)).actions).toBe(0);
      await database.transaction((transaction) =>
        multiplayerWorld.settle(instance!.id, false, transaction),
      );
      return instance!;
    };

    const completed = await runBoss(
      eligible.character.id,
      "quest-boss-eligible",
      ["attack", "support", "attack", "defend", "support"],
    );
    expect((await progress(eligible.character.id)).actions).toBe(5);
    expect(await database.transaction((transaction) =>
      multiplayerWorld.settle(completed.id, false, transaction),
    )).toContain("完成");
    expect((await progress(eligible.character.id)).actions).toBe(5);

    const rejected = await runBoss(
      repetitive.character.id,
      "quest-boss-repetitive",
      ["attack", "attack", "attack", "attack", "attack"],
    );
    expect(await MultiplayerWorldParticipant.findOne({
      where: {
        instanceId: rejected.id,
        characterId: repetitive.character.id,
      },
    })).toMatchObject({ eligible: false, actionCount: 5 });
    expect((await progress(repetitive.character.id)).actions).toBe(0);
  });

  it("Discord 绑定码只存哈希且内部命令按 requestId 幂等", async () => {
    const registered = await authentication.register("discord_player", "灵网绑定者");
    const bindings = new DiscordBindingService();
    const generated = await database.transaction(transaction =>
      bindings.createCode(registered.account.id, registered.character.id, transaction),
    );
    const stored = await DiscordBindingCode.findOne({ where: { accountId: registered.account.id } });
    expect(stored?.codeHash).not.toContain(generated.code);
    expect(stored?.codeHash).toMatch(/^[0-9a-f]{64}$/u);

    const registry = new CommandRegistry();
    registerCoreCommands(registry, { config, ledger, inventory, catalog });
    const executor = new CommandExecutor(
      registry,
      database,
      new AppLogger({ test: "discord-internal" }),
    );
    const internal = new InternalGameService(database, executor, bindings);
    const bound = await internal.bind(
      "123456789012345678",
      generated.code,
      "discord-bind-request",
    );
    expect(bound.bound).toBe(true);
    expect(
      await internal.bind(
        "123456789012345678",
        generated.code,
        "discord-bind-request",
      ),
    ).toEqual(bound);
    const first = await internal.command(
      "123456789012345678",
      "status",
      "discord-command-request",
    );
    const duplicate = await internal.command(
      "123456789012345678",
      "status",
      "discord-command-request",
    );
    expect(first.result?.lines).toEqual(duplicate.result?.lines);
    expect(first.result?.lines.join(" ")).toContain("世俗货币");
    expect(await InternalApiRequest.count()).toBe(2);
    await internal.unbind(
      "123456789012345678",
      "discord-unbind-request",
    );
    expect(await DiscordBindingAudit.count()).toBe(2);
    await expect(
      internal.command(
        "123456789012345678",
        "status",
        "discord-after-unbind",
      ),
    ).rejects.toThrow(/尚未绑定/u);
  });
});
