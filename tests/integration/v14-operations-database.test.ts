import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { QueryTypes, Sequelize } from "sequelize";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminService } from "../../src/application/admin/AdminService.js";
import { EventService } from "../../src/application/events/EventService.js";
import { InventoryService } from "../../src/application/inventory/InventoryService.js";
import { ContentReleaseService } from "../../src/application/operations/ContentReleaseService.js";
import { ContentRolloutRuntime } from "../../src/application/operations/ContentRolloutRuntime.js";
import { OperationsCalendarService } from "../../src/application/operations/OperationsCalendarService.js";
import { RiskControlService } from "../../src/application/operations/RiskControlService.js";
import { LedgerService } from "../../src/application/economy/LedgerService.js";
import { ModerationService } from "../../src/application/social/ModerationService.js";
import { TargetResolver } from "../../src/application/social/TargetResolver.js";
import type { AppConfig } from "../../src/bootstrap/config.js";
import type { ContentCatalog } from "../../src/content/catalog/ContentCatalog.js";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import type { ContentPackData } from "../../src/content/catalog/ContentTypes.js";
import { ContentManager } from "../../src/content/runtime/ContentManager.js";
import { RoomGateActivationReconciler } from "../../src/application/world/RoomGateActivationReconciler.js";
import { resolveQuestPeriod } from "../../src/domain/quest/QuestPeriodPolicy.js";
import {
  parseQuestDefinitionSnapshot,
  serializeQuestDefinitionSnapshot,
} from "../../src/domain/quest/QuestSnapshot.js";
import { Database } from "../../src/infrastructure/database/Database.js";
import { DatabaseClock } from "../../src/infrastructure/database/DatabaseClock.js";
import { MigrationRunner } from "../../src/infrastructure/database/MigrationRunner.js";
import { Account } from "../../src/infrastructure/database/models/Account.js";
import { AuditLog } from "../../src/infrastructure/database/models/AuditLog.js";
import { Character } from "../../src/infrastructure/database/models/Character.js";
import { GroupMember } from "../../src/infrastructure/database/models/GroupMember.js";
import { ModerationAppeal } from "../../src/infrastructure/database/models/ModerationAppeal.js";
import { PlayerGroup } from "../../src/infrastructure/database/models/PlayerGroup.js";
import { QuestPeriod } from "../../src/infrastructure/database/models/QuestPeriod.js";
import {
  Organization,
  WorldEventInstance,
} from "../../src/infrastructure/database/models/V1Models.js";
import {
  AdminAuditLog,
  AdminUser,
  ContentPackInstallation,
  ContentPackVersion,
} from "../../src/infrastructure/database/models/V1Models.js";
import {
  ContentRollbackQuarantine,
  ContentRolloutObservation,
  OperationsEventRun,
  RiskGovernanceCase,
  RiskSignal,
} from "../../src/infrastructure/database/models/V14Models.js";
import { WalletAccount } from "../../src/infrastructure/database/models/WalletAccount.js";
import { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";

const enabled = Boolean(process.env.TEST_DB_NAME);

describe.skipIf(!enabled)("v1.4 operations database integration", { timeout: 30_000 }, () => {
  let database: Database;
  let stagingDatabase: string;
  let catalog: ContentCatalog;
  let content: ContentManager;
  let runtime: ContentRolloutRuntime;
  let releases: ContentReleaseService;
  let calendar: OperationsCalendarService;
  let risk: RiskControlService;
  let moderation: ModerationService;
  let eventService: EventService;
  let admin: AdminService;
  let adminUser: AdminUser;
  const logger = new AppLogger({ test: "v14-operations" });
  const serverId = "integration";
  const scenarioTables = [
    "risk_governance_cases",
    "risk_signals",
    "content_rollback_quarantine",
    "content_rollout_observations",
    "content_rollouts",
    "operations_event_runs",
    "operations_calendar_events",
    "moderation_appeals",
    "group_task_claims",
    "group_members",
    "player_groups",
    "world_event_instances",
    "quest_periods",
    "mail_messages",
    "admin_audit_logs",
    "audit_logs",
    "ledger_entries",
    "ledger_transactions",
    "wallet_accounts",
    "characters",
    "accounts",
    "admin_users",
  ] as const;

  async function createPlayer(prefix: string): Promise<{ account: Account; character: Character }> {
    const suffix = randomUUID().slice(0, 8);
    const account = await Account.create({
      username: `${prefix}_${suffix}`,
      secretHash: "test-only-hash",
      role: "PLAYER",
      bannedUntil: null,
      mutedUntil: null,
    });
    const character = await Character.create({
      accountId: account.id,
      publicId: `${prefix[0] ?? "P"}${suffix.slice(0, 7)}`.toUpperCase(),
      name: `${prefix}${suffix}`,
      energy: 200,
      knowledge: "0",
      rank: 1,
      inventoryData: '{"version":1,"stacks":[]}',
      dailyRewardClaimedOn: null,
      lastWorkedAt: null,
    });
    return { account, character };
  }

  async function resetScenarioData(): Promise<void> {
    await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const table of scenarioTables) await database.sequelize.query(`TRUNCATE TABLE \`${table}\``);
    await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 1");
  }

  beforeAll(async () => {
    const databaseName = process.env.TEST_DB_NAME!;
    stagingDatabase = `${databaseName}_v14_stage`;
    const config: AppConfig = {
      environment: "test",
      timeZone: "Asia/Shanghai",
      contentDirectory: "content",
      database: {
        host: process.env.TEST_DB_HOST ?? "127.0.0.1",
        port: Number(process.env.TEST_DB_PORT ?? 3306),
        database: databaseName,
        username: process.env.TEST_DB_USER ?? "root",
        password: process.env.TEST_DB_PASSWORD ?? "",
        logging: false,
      },
      websocket: {
        host: "127.0.0.1", port: 3001, path: "/game", allowedOrigins: [], trustedProxies: [],
        maxMessageBytes: 8192, maxCommandBytes: 4096, commandsPerWindow: 12,
        rateLimitWindowMs: 10_000, idleTimeoutMs: 30_000, loginTimeoutMs: 10_000,
        maxConnections: 20, maxConnectionsPerIp: 10, maxPendingOutputBytes: 65_536,
      },
      telnet: {
        enabled: false, host: "127.0.0.1", port: 3000, ansi: false, maxLineBytes: 4096,
        commandsPerWindow: 12, rateLimitWindowMs: 10_000, idleTimeoutMs: 30_000,
        loginTimeoutMs: 10_000, maxConnections: 20, maxConnectionsPerIp: 10,
        maxPendingOutputBytes: 65_536,
      },
      api: {
        enabled: false, host: "127.0.0.1", port: 3003, allowedOrigins: [], trustedProxies: [],
        maxBodyBytes: 1_048_576, serviceToken: "", bootstrapUsername: "",
        bootstrapPassword: "", adminSessionHours: 12,
      },
      security: {
        authenticationAttemptsPerWindow: 10,
        authenticationWindowMs: 900_000,
        registrationsPerIpPerDay: 5,
        riskHashSalt: "integration-risk-hash-salt",
      },
      operations: {
        host: "127.0.0.1",
        port: 3002,
        serverId,
        stagingDatabase,
      },
    };
    database = new Database(config, logger);
    await database.connect();
    await database.sequelize.query(`DROP DATABASE IF EXISTS \`${stagingDatabase}\``);
    await database.sequelize.query(
      `CREATE DATABASE \`${stagingDatabase}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    const staging = new Sequelize({
      dialect: "mariadb",
      host: config.database.host,
      port: config.database.port,
      database: stagingDatabase,
      username: config.database.username,
      password: config.database.password,
      logging: false,
      dialectOptions: { connectTimeout: config.database.connectTimeoutMs ?? 5_000 },
    });
    await staging.authenticate();
    await new MigrationRunner(staging, logger).up();
    await staging.close();

    catalog = new ContentLoader().load("content");
    const inventory = new InventoryService(catalog);
    content = new ContentManager("content", catalog, database, logger, "1.6.0");
    const roomGates = new RoomGateActivationReconciler(inventory);
    content.setStateReconciler((candidate, context, transaction) =>
      roomGates.reconcile(candidate, context, transaction));
    await content.initialize();
    const targets = new TargetResolver();
    const ledger = new LedgerService();
    admin = new AdminService(database, ledger, targets);
    runtime = new ContentRolloutRuntime(database, content, serverId, logger);
    releases = new ContentReleaseService(
      database,
      content,
      runtime,
      admin,
      serverId,
      stagingDatabase,
      logger,
    );
    eventService = new EventService(catalog, ledger, inventory, "Asia/Shanghai");
    calendar = new OperationsCalendarService(
      database,
      catalog,
      content,
      eventService,
      admin,
      serverId,
      logger,
    );
    risk = new RiskControlService(database, targets, admin, "integration-risk-hash-salt");
    moderation = new ModerationService(targets);
  });

  beforeEach(async () => {
    await resetScenarioData();
    adminUser = await AdminUser.create({
      username: `v14_admin_${randomUUID().slice(0, 8)}`,
      passwordHash: "test-only-hash",
      role: "ADMIN",
      active: true,
      lastLoginAt: null,
    });
  });

  afterEach(async () => {
    await resetScenarioData();
  });

  afterAll(async () => {
    await database.sequelize.query(`DROP DATABASE IF EXISTS \`${stagingDatabase}\``);
    await database.close();
  });

  it("persists approval, conflict detection, automatic activation, settlement and cancellation", async () => {
    const definitionId = new ContentLoader().load("content").worldEvents[0]!.id;
    const startsAt = new Date(Date.now() - 60_000);
    const endsAt = new Date(Date.now() + 60_000);
    const event = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt,
      endsAt,
      timeZone: "Asia/Shanghai",
      target: { type: "SERVERS", serverIds: [serverId] },
      contentDependencies: [],
      requestId: "v14-calendar-create",
    });
    await calendar.submit(event.id, adminUser, "v14-calendar-submit");
    await calendar.approve(event.id, adminUser, "排期与奖励预览已复核", "v14-calendar-approve");
    await event.reload();
    expect(event.status).toBe("ACTIVE");
    const run = await OperationsEventRun.findOne({ where: { eventId: event.id, serverId } });
    expect(run?.status).toBe("ACTIVE");
    expect(await WorldEventInstance.count({ where: { status: "ACTIVE" } })).toBe(1);

    const conflict = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt,
      endsAt,
      timeZone: "Asia/Shanghai",
      target: { type: "SERVERS", serverIds: [serverId] },
      contentDependencies: [],
      requestId: "v14-calendar-conflict",
    });
    await expect(calendar.submit(conflict.id, adminUser, "v14-calendar-conflict-submit"))
      .rejects.toMatchObject({ code: "OPERATIONS_EVENT_CONFLICT" });

    await calendar.cancel(event.id, adminUser, "活动窗口提前结束", "v14-calendar-cancel");
    await run!.reload();
    await event.reload();
    expect(event.status).toBe("CANCELLED");
    expect(run?.status).toBe("COMPLETED");
    expect(await WorldEventInstance.count({ where: { status: "COMPLETED" } })).toBe(1);
    expect((await calendar.list())[0]).toHaveProperty("rewardPreview");

    const suffix = randomUUID().slice(0, 8);
    const account = await Account.create({
      username: `v14_group_${suffix}`,
      secretHash: "test-only-hash",
      role: "PLAYER",
      bannedUntil: null,
      mutedUntil: null,
    });
    const character = await Character.create({
      accountId: account.id,
      publicId: `G${suffix.slice(0, 7)}`.toUpperCase(),
      name: `分组修士${suffix}`,
      energy: 200,
      knowledge: "0",
      rank: 1,
      inventoryData: '{"version":1,"stacks":[]}',
      dailyRewardClaimedOn: null,
      lastWorkedAt: null,
    });
    const group = await PlayerGroup.create({
      name: `运营分组${suffix}`,
      ownerId: character.id,
      announcement: "",
      storageData: "{}",
      tasksData: "[]",
    });
    await GroupMember.create({
      groupId: group.id,
      characterId: character.id,
      role: "OWNER",
      status: "ACTIVE",
    });
    const grouped = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt,
      endsAt,
      timeZone: "Asia/Shanghai",
      target: { type: "PLAYER_GROUPS", serverIds: [serverId], groupIds: [group.id] },
      contentDependencies: [],
      requestId: "v14-calendar-group-create",
    });
    await calendar.submit(grouped.id, adminUser, "v14-calendar-group-submit");
    await calendar.approve(grouped.id, adminUser, "玩家分组目标已复核", "v14-calendar-group-approve");
    const groupInstance = await WorldEventInstance.findOne({
      where: { scope: "GROUP", scopeId: group.id, status: "ACTIVE" },
    });
    expect(groupInstance).not.toBeNull();
    expect((await eventService.list(character.id)).join(" ")).toContain(groupInstance!.id);
    await expect(database.transaction(transaction =>
      eventService.contribute(character.id, groupInstance!.id, transaction),
    )).resolves.toContain("贡献已经记录");
    await calendar.cancel(grouped.id, adminUser, "分组活动结束", "v14-calendar-group-cancel");
    await groupInstance!.reload();
    expect(groupInstance?.status).toBe("COMPLETED");
  });

  it("routes canary content, promotes live, observes errors and quarantines new save state on rollback", async () => {
    const suffix = randomUUID().slice(0, 8);
    const account = await Account.create({
      username: `v14_rollout_${suffix}`,
      secretHash: "test-only-hash",
      role: "PLAYER",
      bannedUntil: null,
      mutedUntil: null,
    });
    const character = await Character.create({
      accountId: account.id,
      publicId: `R${suffix.slice(0, 7)}`.toUpperCase(),
      name: `灰度修士${suffix}`,
      energy: 200,
      knowledge: "0",
      rank: 1,
      inventoryData: '{"version":1,"stacks":[]}',
      dailyRewardClaimedOn: null,
      lastWorkedAt: null,
    });
    const candidate = JSON.parse(
      await readFile("content/packs/050-v12-four-arts.json", "utf8"),
    ) as ContentPackData;
    const itemId = `canary_herb_${suffix}`;
    candidate.packVersion = "1.4.0";
    candidate.items = [
      ...(candidate.items ?? []),
      {
        id: itemId,
        name: `灰度灵草${suffix}`,
        unit: "株",
        price: "10",
        description: "用于验证灰度存档隔离。",
        effect: { type: "NONE" },
        category: "MATERIAL",
        quality: "MUNDANE",
        purchasable: false,
      },
    ];
    delete candidate.checksum;
    const uploaded = await content.upload(candidate, adminUser.id);
    const rollout = await releases.create({
      operator: adminUser,
      packId: uploaded.packId,
      checksum: uploaded.checksum!,
      serverIds: [serverId],
      testAccountIds: [account.id],
      percentageBps: 0,
      stagingDatabase,
      rollbackStrategy: "QUARANTINE_NEW_STATE",
      errorThresholdBps: 500,
      minimumSampleSize: 10,
      requestId: "v14-rollout-create",
    });
    const preflight = await releases.dryRun(rollout.id, adminUser, "v14-rollout-dry-run");
    expect(preflight.migrationCompatibility.compatible).toBe(true);
    expect(preflight.diff.some(change => change.added.includes(itemId))).toBe(true);
    await releases.submit(rollout.id, adminUser, "v14-rollout-submit");
    await releases.approve(rollout.id, adminUser, "预演与引用影响均已复核", "v14-rollout-approve");
    await releases.promote(
      rollout.id,
      "CANARY",
      adminUser,
      "测试账号进入稳定哈希灰度",
      "v14-rollout-canary",
    );
    expect(await releases.assignment(rollout.id, account.id)).toMatchObject({
      assigned: true,
      reason: "TEST_ACCOUNT",
    });
    await runtime.run(account.id, async () => {
      expect(runtime.currentCatalog()?.findItem(itemId)?.id).toBe(itemId);
      await runtime.observe("SUCCESS");
    });
    expect(await ContentRolloutObservation.count({ where: { rolloutId: rollout.id } })).toBe(1);

    character.inventoryData = JSON.stringify({ version: 1, stacks: [{ itemId, quantity: 3 }] });
    await character.save();
    await releases.promote(
      rollout.id,
      "LIVE",
      adminUser,
      "灰度验证通过进入正式态",
      "v14-rollout-live",
    );
    await ContentRolloutObservation.create({
      rolloutId: rollout.id,
      bucketStart: new Date(),
      requests: "10",
      errors: "10",
    });
    await releases.reconcile();
    await rollout.reload();
    await character.reload();
    expect(rollout.stage).toBe("ROLLED_BACK");
    expect(character.inventoryData).not.toContain(itemId);
    expect(await ContentRollbackQuarantine.count({ where: { rolloutId: rollout.id } })).toBe(1);
    const installation = await ContentPackInstallation.findByPk(uploaded.packId);
    expect(installation?.activeChecksum).not.toBe(uploaded.checksum);
    expect(await AdminAuditLog.count({ where: { action: "CONTENT_ROLLOUT_AUTO_ROLLBACK" } })).toBe(1);
  });

  it("blocks removal of an item referenced by a stacked inventory in the current game database", async () => {
    const packId = "v12_four_arts";
    const snapshot = await content.installationSnapshot(packId);
    expect(snapshot.checksum).not.toBeNull();
    const suffix = randomUUID().slice(0, 8);
    const itemId = `reference_herb_${suffix}`;
    let uploadedChecksum: string | undefined;
    let organizationId: string | undefined;

    try {
      const candidate = JSON.parse(
        await readFile("content/packs/050-v12-four-arts.json", "utf8"),
      ) as ContentPackData;
      candidate.packVersion = "1.4.0";
      candidate.items = [
        ...(candidate.items ?? []),
        {
          id: itemId,
          name: `引用灵草${suffix}`,
          unit: "株",
          price: "10",
          description: "用于验证活动存档引用影响。",
          effect: { type: "NONE" },
          category: "MATERIAL",
          quality: "MUNDANE",
          purchasable: false,
        },
      ];
      delete candidate.checksum;
      const uploaded = await content.upload(candidate, adminUser.id);
      uploadedChecksum = uploaded.checksum!;
      await content.enable(packId, uploadedChecksum);

      const { character } = await createPlayer("reference");
      character.inventoryData = JSON.stringify({
        version: 1,
        stacks: [{ itemId, quantity: 2 }],
      });
      await character.save();
      const { character: malformedCharacter } = await createPlayer("malformed");
      malformedCharacter.inventoryData = "not-json";
      await malformedCharacter.save();
      const organization = await Organization.create({
        type: "SECT",
        name: `引用宗门${suffix}`,
        ownerCharacterId: character.id,
        announcement: "",
        facilitiesData: JSON.stringify({
          version: 2,
          levels: {},
          warehouse: { [itemId]: 3 },
          level: 1,
          experience: "0",
          resources: {},
          research: [],
        }),
        status: "ACTIVE",
      });
      organizationId = organization.id;

      const stagingCharacters = await database.sequelize.query<{ total: number }>(
        `SELECT COUNT(*) AS total FROM \`${stagingDatabase}\`.characters`,
        { type: QueryTypes.SELECT, plain: true },
      );
      expect(Number(stagingCharacters?.total ?? 0)).toBe(0);

      const report = await content.rolloutPreflight(
        packId,
        snapshot.checksum!,
        stagingDatabase,
      );
      expect(report.migrationCompatibility.compatible).toBe(true);
      expect(report.diff).toContainEqual(expect.objectContaining({
        section: "items",
        removed: expect.arrayContaining([itemId]),
      }));
      expect(report.referenceImpact.blockingReferences).toBeGreaterThan(0);
      expect(report.referenceImpact.checks).toContainEqual(expect.objectContaining({
        section: "items",
        table: "characters",
        column: "inventory_data",
        ids: expect.arrayContaining([itemId]),
        rows: 1,
      }));
      expect(report.referenceImpact.checks).toContainEqual(expect.objectContaining({
        section: "items",
        table: "organizations",
        column: "facilities_data",
        ids: expect.arrayContaining([itemId]),
        rows: 1,
      }));
    } finally {
      await content.restoreInstallation(snapshot);
      if (organizationId) await Organization.destroy({ where: { id: organizationId } });
      if (uploadedChecksum) {
        await ContentPackVersion.destroy({ where: { packId, checksum: uploadedChecksum } });
      }
    }
  });

  it("所有内容启用入口都拒绝改变活动任务周期，并允许定义在下期生效", async () => {
    const packId = "v16_gameplay_closure";
    const snapshot = await content.installationSnapshot(packId);
    const quest = catalog.quests.find(item => item.id === "logistics_daily_trial")!;
    const originalTitle = quest.title;
    const databaseNow = await new DatabaseClock(database.sequelize).now();
    const window = resolveQuestPeriod(quest.id, quest.schedule!, databaseNow);
    const rewardItems = [...new Set(quest.rewards.items?.map(item => item.itemId) ?? [])]
      .map(itemId => catalog.items.find(item => item.id === itemId)!);
    let period: QuestPeriod | undefined;

    try {
      const source = JSON.parse(
        await readFile("content/packs/080-v16-gameplay-closure.json", "utf8"),
      ) as ContentPackData;
      const unsafe = structuredClone(source);
      unsafe.packVersion = "1.6.4";
      delete unsafe.checksum;
      const unsafeDaily = unsafe.questExtensions?.find(item =>
        item.questId === "logistics_daily_trial");
      expect(unsafeDaily?.schedule).toBeDefined();
      unsafeDaily!.schedule = { ...unsafeDaily!.schedule!, timezone: "UTC" };
      const unsafeUpload = await content.upload(unsafe, adminUser.id);
      // 即使尚无玩家首写周期行，运行态 schedule identity 仍必须拒绝变化，
      // 避免旧 accept 事务在内容切换后补写旧边界。
      await expect(content.enable(packId, unsafeUpload.checksum!))
        .rejects.toThrow(/运行态周期定义不能改变/u);
      expect(await QuestPeriod.count()).toBe(0);
      period = await QuestPeriod.create({
        questId: quest.id,
        periodKey: window.periodKey,
        period: window.period,
        timezone: window.timezone,
        seasonId: window.seasonId,
        seed: window.seed,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        definitionData: serializeQuestDefinitionSnapshot(quest, rewardItems),
        status: "OPEN",
        closedAt: null,
        closedByOperationId: null,
      });
      await expect(content.activateVersion(packId, unsafeUpload.checksum!, () => undefined))
        .rejects.toThrow(/运行态周期定义不能改变/u);
      await expect(content.restoreInstallation({
        packId,
        enabled: true,
        checksum: unsafeUpload.checksum!,
        version: unsafe.packVersion!,
      })).rejects.toThrow(/运行态周期定义不能改变/u);
      expect(await content.installationSnapshot(packId)).toMatchObject(snapshot);
      expect(catalog.quests.find(item => item.id === quest.id)?.schedule?.timezone)
        .toBe("Asia/Shanghai");

      const safe = structuredClone(source);
      safe.packVersion = "1.6.5";
      delete safe.checksum;
      const safeDaily = safe.questExtensions?.find(item =>
        item.questId === "logistics_daily_trial");
      expect(safeDaily).toBeDefined();
      safeDaily!.title = `${originalTitle}（下期文案）`;
      const safeUpload = await content.upload(safe, adminUser.id);
      await content.enable(packId, safeUpload.checksum!);
      expect(catalog.quests.find(item => item.id === quest.id)?.title)
        .toBe(`${originalTitle}（下期文案）`);
      expect(parseQuestDefinitionSnapshot(period.definitionData).definition.title)
        .toBe(originalTitle);
    } finally {
      await content.restoreInstallation(snapshot);
    }
  });

  it("keeps the prior content installation when live promotion audit persistence fails", async () => {
    const packId = "v12_four_arts";
    const snapshot = await content.installationSnapshot(packId);
    const suffix = randomUUID().slice(0, 8);
    const itemId = `atomic_herb_${suffix}`;
    let uploadedChecksum: string | undefined;

    try {
      const candidate = JSON.parse(
        await readFile("content/packs/050-v12-four-arts.json", "utf8"),
      ) as ContentPackData;
      candidate.packVersion = "1.4.0";
      candidate.items = [
        ...(candidate.items ?? []),
        {
          id: itemId,
          name: `原子灵草${suffix}`,
          unit: "株",
          price: "10",
          description: "用于验证正式发布的原子持久化。",
          effect: { type: "NONE" },
          category: "MATERIAL",
          quality: "MUNDANE",
          purchasable: false,
        },
      ];
      delete candidate.checksum;
      const uploaded = await content.upload(candidate, adminUser.id);
      uploadedChecksum = uploaded.checksum!;
      const rollout = await releases.create({
        operator: adminUser,
        packId,
        checksum: uploadedChecksum,
        serverIds: [serverId],
        testAccountIds: [],
        percentageBps: 100,
        stagingDatabase,
        rollbackStrategy: "QUARANTINE_NEW_STATE",
        errorThresholdBps: 500,
        minimumSampleSize: 10,
        requestId: `atomic-create-${suffix}`,
      });
      await releases.dryRun(rollout.id, adminUser, `atomic-dry-run-${suffix}`);
      await releases.submit(rollout.id, adminUser, `atomic-submit-${suffix}`);
      await releases.approve(
        rollout.id,
        adminUser,
        "原子发布审批完成",
        `atomic-approve-${suffix}`,
      );

      const record = vi.spyOn(admin, "record")
        .mockRejectedValueOnce(new Error("forced promotion audit failure"));
      await expect(releases.promote(
        rollout.id,
        "LIVE",
        adminUser,
        "验证发布失败回滚",
        `atomic-promote-${suffix}`,
      )).rejects.toThrow("forced promotion audit failure");
      record.mockRestore();

      await rollout.reload();
      expect(rollout.stage).toBe("STAGING");
      expect((await content.installationSnapshot(packId)).checksum).toBe(snapshot.checksum);
      expect(catalog.findItem(itemId)).toBeUndefined();
    } finally {
      await content.restoreInstallation(snapshot);
      if (uploadedChecksum) {
        await ContentPackVersion.destroy({ where: { packId, checksum: uploadedChecksum } });
      }
    }
  });

  it("creates review-only signals and supports temporary penalty, appeal and audited revocation", async () => {
    const suffix = randomUUID().slice(0, 8);
    const account = await Account.create({
      username: `v14_risk_${suffix}`,
      secretHash: "test-only-hash",
      role: "PLAYER",
      bannedUntil: null,
      mutedUntil: null,
    });
    const character = await Character.create({
      accountId: account.id,
      publicId: `K${suffix.slice(0, 7)}`.toUpperCase(),
      name: `风控修士${suffix}`,
      energy: 200,
      knowledge: "0",
      rank: 1,
      inventoryData: '{"version":1,"stacks":[]}',
      dailyRewardClaimedOn: null,
      lastWorkedAt: null,
    });
    await WalletAccount.create({
      ownerType: "CHARACTER",
      ownerId: character.id,
      currency: "MUNDANE",
      balance: "-1",
      allowNegative: false,
    });
    await AuditLog.bulkCreate(Array.from({ length: 120 }, (_, index) => ({
      requestId: `v14-risk-audit-${index}`,
      accountId: account.id,
      characterId: character.id,
      commandName: "work",
      status: "SUCCESS",
      durationMs: 1,
    })));
    const scan = await risk.scan(adminUser, "v14-risk-scan");
    expect(scan.created).toBeGreaterThanOrEqual(2);
    expect(await RiskSignal.count({ where: { status: "OPEN" } })).toBeGreaterThanOrEqual(2);
    await account.reload();
    expect(account.bannedUntil).toBeNull();

    const governance = await risk.applyCase({
      operator: adminUser,
      target: character.publicId,
      action: "MUTE",
      ruleId: "RISK.COMMAND_FREQUENCY.V1",
      durationMinutes: 30,
      reason: "命令频率证据经人工复核需要临时限制",
      requestId: "v14-risk-case",
    });
    await account.reload();
    expect(account.mutedUntil).not.toBeNull();
    const appealText = await database.transaction(transaction =>
      moderation.appeal(account.id, "请求复核共享网络与命令频率证据", transaction),
    );
    expect(appealText).toContain("申诉已提交");
    const appeal = await ModerationAppeal.findOne({ where: { accountId: account.id } });
    await governance.reload();
    expect(governance.status).toBe("APPEALED");
    await risk.resolveAppeal({
      operator: adminUser,
      appealId: appeal!.id,
      decision: "REVOKE",
      resolution: "证据不足，撤销临时限制并保留复核记录",
      requestId: "v14-risk-appeal",
    });
    await account.reload();
    await governance.reload();
    expect(account.mutedUntil).toBeNull();
    expect(governance.status).toBe("REVOKED");
    const dashboard = await risk.dashboard(14);
    expect((dashboard.economy as Record<string, unknown>).currencies).toBeDefined();
    expect(await risk.prometheusLines()).toContain("mud_ledger_negative_wallets 1");
  });

  it("preserves a shorter overlapping penalty when a longer governance case is revoked", async () => {
    const { account, character } = await createPlayer("overlap");
    const longer = await risk.applyCase({
      operator: adminUser,
      target: character.publicId,
      action: "MUTE",
      ruleId: "RISK.OVERLAP.LONG",
      durationMinutes: 60,
      reason: "人工复核后施加较长的临时禁言措施",
      requestId: "v14-risk-overlap-long",
    });
    const shorter = await risk.applyCase({
      operator: adminUser,
      target: character.publicId,
      action: "MUTE",
      ruleId: "RISK.OVERLAP.SHORT",
      durationMinutes: 15,
      reason: "另一条独立规则施加较短的临时禁言措施",
      requestId: "v14-risk-overlap-short",
    });
    await shorter.reload();

    await risk.revokeCase(longer.id, adminUser, "撤销较长案件但保留独立案件", "v14-risk-overlap-revoke-long");
    await account.reload();
    expect(account.mutedUntil?.getTime()).toBe(shorter.expiresAt?.getTime());
    expect(account.mutedUntil!.getTime()).toBeGreaterThan(Date.now());

    await risk.revokeCase(shorter.id, adminUser, "独立案件也已解除", "v14-risk-overlap-revoke-short");
    await account.reload();
    expect(account.mutedUntil).toBeNull();
  });

  it("rejects invalid calendar drafts and keeps state transitions idempotent", async () => {
    const definitions = new ContentLoader().load("content").worldEvents;
    let sequence = 0;
    const validInput = () => ({
      operator: adminUser,
      definitionId: definitions[0]!.id,
      startsAt: new Date(Date.now() + 60 * 60_000),
      endsAt: new Date(Date.now() + 2 * 60 * 60_000),
      timeZone: "Asia/Shanghai",
      target: { type: "SERVERS" as const, serverIds: [serverId] },
      contentDependencies: [],
      requestId: `v14-calendar-validation-${sequence++}`,
    });

    await expect(calendar.create({ ...validInput(), definitionId: "missing_world_event" }))
      .rejects.toMatchObject({ code: "OPERATIONS_DEFINITION_NOT_FOUND" });
    await expect(calendar.create({
      ...validInput(),
      startsAt: new Date("invalid"),
    })).rejects.toMatchObject({ code: "OPERATIONS_SCHEDULE_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      startsAt: new Date("2026-01-02T00:00:00Z"),
      endsAt: new Date("2026-01-01T00:00:00Z"),
    })).rejects.toMatchObject({ code: "OPERATIONS_SCHEDULE_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      startsAt: new Date("2026-01-01T00:00:00Z"),
      endsAt: new Date("2027-01-01T00:00:00Z"),
    })).rejects.toMatchObject({ code: "OPERATIONS_SCHEDULE_INVALID" });
    await expect(calendar.create({ ...validInput(), timeZone: "Mars/Olympus" }))
      .rejects.toMatchObject({ code: "OPERATIONS_TIME_ZONE_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "UNKNOWN" as never, serverIds: [serverId] },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "SERVERS", serverIds: [] },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "SERVERS", serverIds: Array.from({ length: 51 }, (_, index) => `s${index}`) },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "SERVERS", serverIds: ["bad server"] },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "PLAYER_GROUPS", serverIds: [serverId] },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: {
        type: "PLAYER_GROUPS",
        serverIds: [serverId],
        groupIds: Array.from({ length: 51 }, (_, index) => `group-${index}`),
      },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      target: { type: "PLAYER_GROUPS", serverIds: [serverId], groupIds: [randomUUID()] },
    })).rejects.toMatchObject({ code: "OPERATIONS_TARGET_INVALID" });
    await expect(calendar.create({
      ...validInput(),
      contentDependencies: Array.from({ length: 21 }, (_, index) => ({
        packId: `pack-${index}`,
        checksum: "sha256:" + "a".repeat(64),
      })),
    })).rejects.toMatchObject({ code: "OPERATIONS_DEPENDENCY_LIMIT" });

    const draftInput = validInput();
    draftInput.target.serverIds = [` ${serverId} `, serverId];
    const draft = await calendar.create(draftInput);
    expect((await calendar.create(draftInput)).id).toBe(draft.id);
    await expect(calendar.create({ ...draftInput, definitionId: "different_world_event" }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(calendar.submit("missing-calendar", adminUser, "missing-calendar-submit"))
      .rejects.toMatchObject({ code: "OPERATIONS_EVENT_NOT_FOUND" });
    await expect(calendar.approve(draft.id, adminUser, "短", "short-approve"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(calendar.approve(draft.id, adminUser, "草稿不能直接审批", "draft-approve"))
      .rejects.toMatchObject({ code: "OPERATIONS_EVENT_STATE_INVALID" });
    await expect(calendar.cancel(draft.id, adminUser, "短", "short-cancel"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });

    await calendar.submit(draft.id, adminUser, "calendar-submit-once");
    await calendar.submit(draft.id, adminUser, "calendar-submit-replay");
    await calendar.approve(draft.id, adminUser, "排期已经完成人工复核", "calendar-approve-once");
    await calendar.approve(draft.id, adminUser, "重复审批保持幂等", "calendar-approve-replay");
    await calendar.cancel(draft.id, adminUser, "取消尚未开始的排期", "calendar-cancel-once");
    await calendar.cancel(draft.id, adminUser, "重复取消保持幂等", "calendar-cancel-replay");
    await draft.reload();
    draft.status = "COMPLETED";
    draft.targetData = "not-json";
    draft.contentDependenciesData = "not-json";
    draft.rewardPreviewData = "not-json";
    await draft.save();
    await expect(calendar.cancel(draft.id, adminUser, "结束活动不能再取消", "calendar-cancel-ended"))
      .rejects.toMatchObject({ code: "OPERATIONS_EVENT_STATE_INVALID" });
    expect((await calendar.list()).find(item => item.id === draft.id)).toMatchObject({
      target: {},
      contentDependencies: [],
      rewardPreview: {},
    });
  });

  it("reconciles skipped, remote and failed calendar runs from database state", async () => {
    const definitionId = new ContentLoader().load("content").worldEvents[0]!.id;
    const expired = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt: new Date(Date.now() - 120_000),
      endsAt: new Date(Date.now() - 60_000),
      timeZone: "UTC",
      target: { type: "SERVERS", serverIds: [serverId] },
      contentDependencies: [],
      requestId: "v14-calendar-expired-create",
    });
    await calendar.submit(expired.id, adminUser, "v14-calendar-expired-submit");
    await calendar.approve(expired.id, adminUser, "验证错过窗口后的跳过结算", "v14-calendar-expired-approve");
    await expired.reload();
    expect(expired.status).toBe("COMPLETED");
    expect(await OperationsEventRun.count({ where: { eventId: expired.id, status: "SKIPPED" } })).toBe(1);

    const remote = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60_000),
      timeZone: "UTC",
      target: { type: "SERVERS", serverIds: ["remote-server"] },
      contentDependencies: [],
      requestId: "v14-calendar-remote-create",
    });
    await calendar.submit(remote.id, adminUser, "v14-calendar-remote-submit");
    await calendar.approve(remote.id, adminUser, "远端服务器由对应实例执行", "v14-calendar-remote-approve");
    await remote.reload();
    expect(remote.status).toBe("APPROVED");

    const active = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60_000),
      timeZone: "UTC",
      target: { type: "SERVERS", serverIds: [serverId] },
      contentDependencies: [],
      requestId: "v14-calendar-deactivate-failure-create",
    });
    await calendar.submit(active.id, adminUser, "v14-calendar-deactivate-failure-submit");
    await calendar.approve(active.id, adminUser, "先启用再验证停用失败审计", "v14-calendar-deactivate-failure-approve");
    const settle = vi.spyOn(eventService, "settleWorld").mockRejectedValueOnce(new Error("settlement unavailable"));
    await calendar.cancel(active.id, adminUser, "模拟结算失败并保留阶段", "v14-calendar-deactivate-failure-cancel");
    settle.mockRestore();
    await active.reload();
    expect(active.status).toBe("FAILED");

    const { character } = await createPlayer("calendar_group");
    const group = await PlayerGroup.create({
      name: `灰度分组${randomUUID().slice(0, 6)}`,
      ownerId: character.id,
      announcement: "",
      storageData: "{}",
      tasksData: "[]",
    });
    await GroupMember.create({ groupId: group.id, characterId: character.id, role: "OWNER", status: "ACTIVE" });
    const installation = (await ContentPackInstallation.findAll())
      .find(item => item.enabled && item.activeChecksum);
    expect(installation).toBeDefined();
    const snapshot = await content.installationSnapshot(installation!.packId);
    const unsafe = await calendar.create({
      operator: adminUser,
      definitionId,
      startsAt: new Date(Date.now() - 60_000),
      endsAt: new Date(Date.now() + 60_000),
      timeZone: "UTC",
      target: { type: "PLAYER_GROUPS", serverIds: [serverId], groupIds: [group.id] },
      contentDependencies: [{ packId: installation!.packId, checksum: installation!.activeChecksum! }],
      requestId: "v14-calendar-unsafe-group-create",
    });
    installation!.enabled = false;
    await installation!.save();
    try {
      await calendar.submit(unsafe.id, adminUser, "v14-calendar-unsafe-group-submit");
      await calendar.approve(unsafe.id, adminUser, "验证共享进程内容版本保护", "v14-calendar-unsafe-group-approve");
      await unsafe.reload();
      expect(unsafe.status).toBe("ROLLED_BACK");
      expect(unsafe.lastError).toContain("不能在共享进程中切换全局内容版本");
    } finally {
      await content.restoreInstallation(snapshot);
    }
  });

  it("validates rollout inputs and guards every public stage transition", async () => {
    const installation = (await ContentPackInstallation.findAll())
      .find(item => item.enabled && item.activeChecksum);
    expect(installation).toBeDefined();
    let sequence = 0;
    const validInput = () => ({
      operator: adminUser,
      packId: installation!.packId,
      checksum: installation!.activeChecksum!,
      serverIds: [serverId],
      testAccountIds: [] as string[],
      percentageBps: 100,
      rollbackStrategy: "QUARANTINE_NEW_STATE" as const,
      errorThresholdBps: 500,
      minimumSampleSize: 10,
      requestId: `v14-rollout-validation-${sequence++}`,
    });

    await expect(releases.create({ ...validInput(), packId: "!" }))
      .rejects.toMatchObject({ code: "ROLLOUT_PACK_INVALID" });
    await expect(releases.create({ ...validInput(), checksum: "sha256:bad" }))
      .rejects.toMatchObject({ code: "ROLLOUT_CHECKSUM_INVALID" });
    await expect(releases.create({ ...validInput(), stagingDatabase: "bad-stage" }))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGING_DATABASE_INVALID" });
    await expect(releases.create({ ...validInput(), serverIds: [] }))
      .rejects.toMatchObject({ code: "ROLLOUT_TARGET_INVALID" });
    await expect(releases.create({
      ...validInput(),
      serverIds: Array.from({ length: 51 }, (_, index) => `server-${index}`),
    })).rejects.toMatchObject({ code: "ROLLOUT_TARGET_INVALID" });
    await expect(releases.create({ ...validInput(), serverIds: ["bad server"] }))
      .rejects.toMatchObject({ code: "ROLLOUT_TARGET_INVALID" });
    await expect(releases.create({
      ...validInput(),
      testAccountIds: Array.from({ length: 101 }, (_, index) => `account-${index}`),
    })).rejects.toMatchObject({ code: "ROLLOUT_TEST_ACCOUNT_LIMIT" });
    await expect(releases.create({ ...validInput(), testAccountIds: [randomUUID()] }))
      .rejects.toMatchObject({ code: "ROLLOUT_TEST_ACCOUNT_INVALID" });
    await expect(releases.create({ ...validInput(), percentageBps: Number.NaN }))
      .rejects.toMatchObject({ code: "ROLLOUT_PERCENTAGE_INVALID" });
    await expect(releases.create({ ...validInput(), percentageBps: -1 }))
      .rejects.toMatchObject({ code: "ROLLOUT_PERCENTAGE_INVALID" });
    await expect(releases.create({ ...validInput(), percentageBps: 10_001 }))
      .rejects.toMatchObject({ code: "ROLLOUT_PERCENTAGE_INVALID" });
    await expect(releases.create({ ...validInput(), percentageBps: 0 }))
      .rejects.toMatchObject({ code: "ROLLOUT_AUDIENCE_EMPTY" });
    await expect(releases.create({
      ...validInput(),
      rollbackStrategy: "DELETE_PLAYER_STATE" as never,
    })).rejects.toMatchObject({ code: "ROLLOUT_STRATEGY_INVALID" });
    await expect(releases.create({ ...validInput(), errorThresholdBps: Number.NaN }))
      .rejects.toMatchObject({ code: "ROLLOUT_THRESHOLD_INVALID" });
    await expect(releases.create({ ...validInput(), errorThresholdBps: 0 }))
      .rejects.toMatchObject({ code: "ROLLOUT_THRESHOLD_INVALID" });
    await expect(releases.create({ ...validInput(), errorThresholdBps: 10_001 }))
      .rejects.toMatchObject({ code: "ROLLOUT_THRESHOLD_INVALID" });
    await expect(releases.create({ ...validInput(), minimumSampleSize: Number.NaN }))
      .rejects.toMatchObject({ code: "ROLLOUT_SAMPLE_INVALID" });
    await expect(releases.create({ ...validInput(), minimumSampleSize: 9 }))
      .rejects.toMatchObject({ code: "ROLLOUT_SAMPLE_INVALID" });
    await expect(releases.create({ ...validInput(), minimumSampleSize: 1_000_001 }))
      .rejects.toMatchObject({ code: "ROLLOUT_SAMPLE_INVALID" });

    const draftInput = validInput();
    draftInput.serverIds = [` ${serverId} `, serverId];
    const draft = await releases.create(draftInput);
    expect(draft.stagingDatabase).toBe(stagingDatabase);
    expect((await releases.create(draftInput)).id).toBe(draft.id);
    await expect(releases.create({ ...draftInput, packId: "different_pack" }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(releases.create({
      ...draftInput,
      checksum: `sha256:${"f".repeat(64)}`,
    })).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(releases.assignment(draft.id, "missing-account"))
      .rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });
    await expect(releases.dryRun("missing-rollout", adminUser, "rollout-dry-run-missing"))
      .rejects.toMatchObject({ code: "ROLLOUT_NOT_FOUND" });
    await expect(releases.submit(draft.id, adminUser, "rollout-submit-too-early"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    await expect(releases.approve(draft.id, adminUser, "短", "rollout-approve-short"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(releases.approve(draft.id, adminUser, "尚未提交不能审批", "rollout-approve-early"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    await expect(releases.promote(draft.id, "CANARY", adminUser, "短", "rollout-promote-short"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(releases.promote("missing-rollout", "CANARY", adminUser, "发布原因完整", "rollout-promote-missing"))
      .rejects.toMatchObject({ code: "ROLLOUT_NOT_FOUND" });
    await expect(releases.promote(draft.id, "CANARY", adminUser, "尚未审批不能发布", "rollout-promote-unapproved"))
      .rejects.toMatchObject({ code: "ROLLOUT_NOT_APPROVED" });

    draft.approvalStatus = "APPROVED";
    draft.stage = "DEVELOPMENT";
    await draft.save();
    await expect(releases.promote(draft.id, "CANARY", adminUser, "错误阶段不能灰度", "rollout-canary-wrong-stage"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    await expect(releases.promote(draft.id, "LIVE", adminUser, "错误阶段不能正式", "rollout-live-wrong-stage"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    await expect(releases.rollback(draft.id, adminUser, "短", "rollout-rollback-short"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(releases.rollback("missing-rollout", adminUser, "完整回滚原因", "rollout-rollback-missing"))
      .rejects.toMatchObject({ code: "ROLLOUT_NOT_FOUND" });
    await expect(releases.rollback(draft.id, adminUser, "当前阶段不能回滚", "rollout-rollback-wrong-stage"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    draft.stage = "ROLLED_BACK";
    await draft.save();
    await releases.rollback(draft.id, adminUser, "重复回滚保持幂等", "rollout-rollback-replay");
    await expect(releases.disable(draft.id, adminUser, "短", "rollout-disable-short"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(releases.disable("missing-rollout", adminUser, "完整停用原因", "rollout-disable-missing"))
      .rejects.toMatchObject({ code: "ROLLOUT_NOT_FOUND" });
    draft.stage = "CANARY";
    await draft.save();
    await expect(releases.disable(draft.id, adminUser, "活动发布必须回滚", "rollout-disable-active"))
      .rejects.toMatchObject({ code: "ROLLOUT_ROLLBACK_REQUIRED" });
    draft.stage = "DEVELOPMENT";
    draft.serverIdsData = "{}";
    draft.testAccountsData = "not-json";
    draft.diffData = "{}";
    await draft.save();
    await releases.disable(draft.id, adminUser, "停用开发态草稿", "rollout-disable-valid");
    await releases.disable(draft.id, adminUser, "重复停用保持幂等", "rollout-disable-replay");
    await ContentRolloutObservation.create({
      rolloutId: draft.id,
      bucketStart: new Date(),
      requests: "0",
      errors: "0",
    });
    expect((await releases.list()).find(item => item.id === draft.id)).toMatchObject({
      serverIds: [],
      testAccounts: [],
      diff: [],
      observations: { requests: "0", errors: "0", errorRateBps: 0 },
    });
  });

  it("checks preflight failures, canary conflicts, observations and manual rollback", async () => {
    const installation = (await ContentPackInstallation.findAll())
      .find(item => item.enabled && item.activeChecksum);
    expect(installation).toBeDefined();
    const createRollout = (requestId: string, rollbackStrategy: "QUARANTINE_NEW_STATE" | "RETAIN_COMPATIBLE_STATE" = "QUARANTINE_NEW_STATE") =>
      releases.create({
        operator: adminUser,
        packId: installation!.packId,
        checksum: installation!.activeChecksum!,
        serverIds: [serverId],
        testAccountIds: [],
        percentageBps: 100,
        rollbackStrategy,
        errorThresholdBps: 500,
        minimumSampleSize: 10,
        requestId,
      });
    const rollout = await createRollout("v14-preflight-primary", "RETAIN_COMPATIBLE_STATE");
    const baseline = await content.rolloutPreflight(
      installation!.packId,
      installation!.activeChecksum!,
      stagingDatabase,
    );
    const preflight = vi.spyOn(content, "rolloutPreflight");
    preflight.mockResolvedValueOnce({
      ...baseline,
      migrationCompatibility: {
        ...baseline.migrationCompatibility,
        compatible: false,
        missing: ["999-missing"],
      },
    });
    await expect(releases.dryRun(rollout.id, adminUser, "v14-preflight-migration"))
      .rejects.toMatchObject({ code: "ROLLOUT_MIGRATION_INCOMPATIBLE" });
    preflight.mockResolvedValueOnce({
      ...baseline,
      referenceImpact: { ...baseline.referenceImpact, blockingReferences: 2 },
    });
    await expect(releases.dryRun(rollout.id, adminUser, "v14-preflight-references"))
      .rejects.toMatchObject({ code: "ROLLOUT_REFERENCES_IN_USE" });
    preflight.mockResolvedValueOnce({
      ...baseline,
      diff: [{
        section: "questExtensions",
        added: [],
        removed: [],
        changed: ["logistics_daily_trial"],
      }],
    });
    await expect(releases.dryRun(rollout.id, adminUser, "v14-preflight-periodic-quest"))
      .rejects.toMatchObject({ code: "ROLLOUT_PERIODIC_QUEST_CANARY_UNSAFE" });
    preflight.mockResolvedValueOnce({
      ...baseline,
      diff: [{ section: "items", added: ["new_state"], removed: [], changed: [] }],
    });
    await expect(releases.dryRun(rollout.id, adminUser, "v14-preflight-strategy"))
      .rejects.toMatchObject({ code: "ROLLOUT_STRATEGY_INCOMPATIBLE" });
    preflight.mockResolvedValueOnce({
      ...baseline,
      diff: [{ section: "glossary", added: ["new_term"], removed: [], changed: [] }],
    });
    await releases.dryRun(rollout.id, adminUser, "v14-preflight-valid");
    const disabled = await createRollout("v14-preflight-disabled");
    disabled.stage = "DISABLED";
    await disabled.save();
    await expect(releases.dryRun(disabled.id, adminUser, "v14-preflight-disabled-dry-run"))
      .rejects.toMatchObject({ code: "ROLLOUT_STAGE_INVALID" });
    preflight.mockRestore();

    await releases.submit(rollout.id, adminUser, "v14-preflight-submit");
    await releases.submit(rollout.id, adminUser, "v14-preflight-submit-replay");
    await releases.approve(rollout.id, adminUser, "预演报告已人工复核", "v14-preflight-approve");
    await releases.approve(rollout.id, adminUser, "重复审批保持幂等", "v14-preflight-approve-replay");
    const competitor = await createRollout("v14-preflight-competitor");
    competitor.stage = "STAGING";
    competitor.approvalStatus = "APPROVED";
    competitor.dryRunData = "{}";
    await competitor.save();

    await releases.promote(rollout.id, "CANARY", adminUser, "开始稳定哈希灰度", "v14-preflight-canary");
    await expect(releases.promote(competitor.id, "CANARY", adminUser, "服务器灰度不能重叠", "v14-preflight-conflict"))
      .rejects.toMatchObject({ code: "ROLLOUT_CANARY_CONFLICT" });
    await ContentRolloutObservation.create({
      rolloutId: rollout.id,
      bucketStart: new Date(),
      requests: "5",
      errors: "5",
    });
    await releases.reconcile();
    await ContentRolloutObservation.update(
      { requests: "10", errors: "0" },
      { where: { rolloutId: rollout.id } },
    );
    await releases.reconcile();
    await rollout.reload();
    expect(rollout.stage).toBe("CANARY");

    await releases.promote(rollout.id, "LIVE", adminUser, "灰度观测通过进入正式态", "v14-preflight-live");
    await releases.reconcile();
    await releases.reconcile();
    await releases.rollback(rollout.id, adminUser, "人工回滚演练完成", "v14-preflight-rollback");
    await releases.rollback(rollout.id, adminUser, "重复回滚保持幂等", "v14-preflight-rollback-replay");
    await rollout.reload();
    expect(rollout.stage).toBe("ROLLED_BACK");
    await releases.disable(competitor.id, adminUser, "停用未提升的候选", "v14-preflight-disable-competitor");

    const refreshFailure = await createRollout("v14-preflight-refresh-failure");
    refreshFailure.stage = "STAGING";
    refreshFailure.approvalStatus = "APPROVED";
    refreshFailure.dryRunData = "{}";
    await refreshFailure.save();
    const refresh = vi.spyOn(runtime, "refresh").mockRejectedValueOnce(new Error("refresh failed"));
    await expect(releases.promote(
      refreshFailure.id,
      "CANARY",
      adminUser,
      "验证刷新失败记录",
      "v14-preflight-refresh-failure-promote",
    )).rejects.toThrow("refresh failed");
    refresh.mockRestore();
    await refreshFailure.reload();
    expect(refreshFailure.lastError).toBe("refresh failed");
  });

  it("validates governance inputs, idempotency, uphold, revoke and database expiry", async () => {
    const { account, character } = await createPlayer("risk_validation");
    const base = {
      operator: adminUser,
      target: character.publicId,
      action: "WARNING" as const,
      ruleId: "RISK.REVIEW.V1",
      durationMinutes: 0,
      reason: "人工复核后记录治理警告",
      requestId: "v14-risk-validation-warning",
    };
    await expect(risk.applyCase({ ...base, ruleId: "bad" }))
      .rejects.toMatchObject({ code: "RISK_RULE_INVALID" });
    await expect(risk.applyCase({ ...base, action: "PERMANENT_BAN" as never }))
      .rejects.toMatchObject({ code: "RISK_ACTION_INVALID" });
    await expect(risk.applyCase({ ...base, reason: "太短" }))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(risk.applyCase({
      ...base,
      action: "MUTE",
      durationMinutes: 0,
      requestId: "v14-risk-duration-zero",
    })).rejects.toMatchObject({ code: "RISK_DURATION_INVALID" });
    await expect(risk.applyCase({
      ...base,
      action: "TEMP_BAN",
      durationMinutes: Number.NaN,
      requestId: "v14-risk-duration-nan",
    })).rejects.toMatchObject({ code: "RISK_DURATION_INVALID" });
    await expect(risk.applyCase({
      ...base,
      action: "TEMP_BAN",
      durationMinutes: 43_201,
      requestId: "v14-risk-duration-high",
    })).rejects.toMatchObject({ code: "RISK_DURATION_INVALID" });

    const warning = await risk.applyCase(base);
    expect(warning.durationMinutes).toBe(0);
    expect(warning.expiresAt).toBeNull();
    expect((await risk.applyCase(base)).id).toBe(warning.id);
    await expect(risk.applyCase({ ...base, action: "MUTE", durationMinutes: 1 }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(risk.applyCase({
      ...base,
      riskSignalId: "missing-risk-signal",
      requestId: "v14-risk-missing-signal",
    })).rejects.toMatchObject({ code: "RISK_SIGNAL_NOT_FOUND" });

    const signal = await RiskSignal.create({
      fingerprint: randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
      signalType: "MANUAL_REVIEW",
      severity: "HIGH",
      subjectType: "ACCOUNT",
      subjectId: account.id,
      score: 80,
      evidenceData: "{}",
      status: "OPEN",
      firstSeenAt: new Date(),
      lastSeenAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      occurrenceCount: 1,
    });
    const ban = await risk.applyCase({
      ...base,
      action: "TEMP_BAN",
      durationMinutes: 30,
      riskSignalId: signal.id,
      requestId: "v14-risk-temp-ban",
    });
    await signal.reload();
    await account.reload();
    expect(signal.status).toBe("ACTIONED");
    expect(account.bannedUntil).not.toBeNull();

    const longMute = new Date(Date.now() + 24 * 60 * 60_000);
    account.mutedUntil = longMute;
    await account.save();
    const mute = await risk.applyCase({
      ...base,
      action: "MUTE",
      durationMinutes: 10,
      requestId: "v14-risk-shorter-mute",
    });
    await account.reload();
    expect(Math.floor(account.mutedUntil!.getTime() / 1000)).toBe(Math.floor(longMute.getTime() / 1000));
    await expect(risk.revokeCase(mute.id, adminUser, "短", "v14-risk-revoke-short"))
      .rejects.toMatchObject({ code: "ADMIN_REASON_REQUIRED" });
    await expect(risk.revokeCase("missing-case", adminUser, "案件不存在验证", "v14-risk-revoke-missing"))
      .rejects.toMatchObject({ code: "RISK_CASE_NOT_FOUND" });
    await risk.revokeCase(mute.id, adminUser, "解除较短但不覆盖后续的禁言", "v14-risk-revoke-mute");
    await risk.revokeCase(mute.id, adminUser, "重复解除保持幂等", "v14-risk-revoke-mute-replay");
    await account.reload();
    expect(Math.floor(account.mutedUntil!.getTime() / 1000)).toBe(Math.floor(longMute.getTime() / 1000));

    await expect(risk.resolveAppeal({
      operator: adminUser,
      appealId: "missing-appeal",
      decision: "UPHOLD",
      resolution: "",
      requestId: "v14-risk-appeal-empty",
    })).rejects.toMatchObject({ code: "APPEAL_RESOLUTION_REQUIRED" });
    await expect(risk.resolveAppeal({
      operator: adminUser,
      appealId: "missing-appeal",
      decision: "UPHOLD",
      resolution: "申诉不存在验证",
      requestId: "v14-risk-appeal-missing",
    })).rejects.toMatchObject({ code: "APPEAL_NOT_FOUND" });
    const unrelatedAppeal = await ModerationAppeal.create({
      accountId: account.id,
      reason: "没有对应活动案件的独立申诉",
      status: "OPEN",
      resolution: null,
    });
    await RiskGovernanceCase.update(
      { status: "REVOKED" },
      { where: { targetAccountId: account.id } },
    );
    await risk.resolveAppeal({
      operator: adminUser,
      appealId: unrelatedAppeal.id,
      decision: "UPHOLD",
      resolution: "没有活动案件，仅关闭申诉",
      requestId: "v14-risk-appeal-no-case",
    });
    await risk.resolveAppeal({
      operator: adminUser,
      appealId: unrelatedAppeal.id,
      decision: "UPHOLD",
      resolution: "重复处理保持幂等",
      requestId: "v14-risk-appeal-no-case-replay",
    });

    const uphold = await risk.applyCase({
      ...base,
      action: "WARNING",
      requestId: "v14-risk-uphold-case",
    });
    const upholdAppeal = await ModerationAppeal.create({
      accountId: account.id,
      reason: "请求维持或撤销警告",
      status: "OPEN",
      resolution: null,
    });
    uphold.status = "APPEALED";
    uphold.appealId = upholdAppeal.id;
    await uphold.save();
    await risk.resolveAppeal({
      operator: adminUser,
      appealId: upholdAppeal.id,
      decision: "UPHOLD",
      resolution: "证据充分，维持警告",
      requestId: "v14-risk-appeal-uphold",
    });
    await uphold.reload();
    expect(uphold.status).toBe("UPHELD");

    await RiskGovernanceCase.update(
      { status: "APPLIED", expiresAt: new Date(Date.now() - 60_000) },
      { where: { id: ban.id } },
    );
    account.bannedUntil = new Date(Date.now() - 30_000);
    await account.save();
    expect(await risk.expireCases(new Date())).toBeGreaterThanOrEqual(1);
    await ban.reload();
    await account.reload();
    expect(ban.status).toBe("EXPIRED");
    expect(account.bannedUntil).toBeNull();
  });

  it("refreshes repeated signals and bounds dashboard windows without automatic punishment", async () => {
    const { account, character } = await createPlayer("risk_refresh");
    await WalletAccount.create({
      ownerType: "CHARACTER",
      ownerId: character.id,
      currency: "MUNDANE",
      balance: "-5",
      allowNegative: false,
    });
    const first = await risk.scan();
    const second = await risk.scan();
    expect(first.created).toBeGreaterThan(0);
    expect(second.refreshed).toBeGreaterThan(0);
    const signal = await RiskSignal.findOne({ where: { signalType: "NEGATIVE_WALLET" } });
    expect(signal?.occurrenceCount).toBe(2);
    await account.reload();
    expect(account.bannedUntil).toBeNull();

    expect((await risk.dashboard(Number.NaN)).windowDays).toBe(14);
    expect((await risk.dashboard(0)).windowDays).toBe(1);
    expect((await risk.dashboard(100)).windowDays).toBe(90);
    const lines = await risk.prometheusLines();
    expect(lines.some(line => line.includes('severity="CRITICAL"'))).toBe(true);
  });
});
