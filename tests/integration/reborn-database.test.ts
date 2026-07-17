import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AuthenticationService } from "../../src/application/auth/AuthenticationService.js";
import { LedgerService } from "../../src/application/economy/LedgerService.js";
import type { AppConfig } from "../../src/bootstrap/config.js";
import { Database } from "../../src/infrastructure/database/Database.js";
import { LedgerEntry } from "../../src/infrastructure/database/models/LedgerEntry.js";
import { AppLogger } from "../../src/infrastructure/logging/AppLogger.js";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { InventoryService } from "../../src/application/inventory/InventoryService.js";
import { QuestService } from "../../src/application/quest/QuestService.js";
import { WorldService } from "../../src/application/world/WorldService.js";
import { CultivationService } from "../../src/application/cultivation/CultivationService.js";
import { AcademyService } from "../../src/application/academy/AcademyService.js";
import { QuestInstance } from "../../src/infrastructure/database/models/QuestInstance.js";
import { CultivationRecord } from "../../src/infrastructure/database/models/CultivationRecord.js";
import { CharacterCultivation } from "../../src/infrastructure/database/models/CharacterCultivation.js";
import { TargetResolver } from "../../src/application/social/TargetResolver.js";
import { SocialService } from "../../src/application/social/SocialService.js";
import { PlayerTransferService } from "../../src/application/social/PlayerTransferService.js";
import { ChatService } from "../../src/application/social/ChatService.js";
import type { LiveMessagePublisher } from "../../src/application/social/LiveMessagePublisher.js";
import { ChatMessage } from "../../src/infrastructure/database/models/ChatMessage.js";
import { ContractRecord } from "../../src/infrastructure/database/models/ContractRecord.js";
import { GroupMember } from "../../src/infrastructure/database/models/GroupMember.js";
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
import type { ContentCatalog } from "../../src/content/catalog/ContentCatalog.js";
import { LeaderboardService } from "../../src/application/ranking/LeaderboardService.js";

const enabled = Boolean(process.env.TEST_DB_NAME);

describe.skipIf(!enabled)("reborn database integration", () => {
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
      operations: { host: "127.0.0.1", port: 3002 },
    };
    database = new Database(config, new AppLogger({ test: "integration" }));
    await database.connect();
    ledger = new LedgerService();
    catalog = new ContentLoader().load(config.contentDirectory);
    inventory = new InventoryService(catalog);
    equipment = new EquipmentService(catalog, inventory);
    authentication = new AuthenticationService(database, ledger, catalog);
    quests = new QuestService(catalog, ledger, inventory);
    world = new WorldService(catalog, quests);
    cultivation = new CultivationService(catalog, world, quests, equipment);
    academy = new AcademyService(catalog);
    const targets = new TargetResolver();
    social = new SocialService(targets);
    playerTransfer = new PlayerTransferService(ledger, targets);
    const live: LiveMessagePublisher = {
      onlineCharacterIds: () => [],
      publish: () => undefined,
    };
    chat = new ChatService(catalog, live, targets);
    combat = new CombatService(catalog, targets, equipment);
    expedition = new ExpeditionService(catalog, inventory, combat);
    company = new CompanyService(catalog, ledger, targets);
  });

  beforeEach(async () => {
    await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const table of [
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
      "group_members",
      "player_groups",
      "contracts",
      "social_relations",
      "chat_messages",
      "academy_enrollments",
      "quest_instances",
      "retreat_instances",
      "breakthrough_instances",
      "cultivation_records",
      "character_techniques",
      "character_cultivations",
      "character_profiles",
      "ledger_entries",
      "ledger_transactions",
      "audit_logs",
      "sessions",
      "wallet_accounts",
      "characters",
      "accounts",
    ]) {
      await database.sequelize.query(`TRUNCATE TABLE \`${table}\``);
    }
    await database.sequelize.query("SET FOREIGN_KEY_CHECKS = 1");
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

  it("空排行榜和空历史返回可读提示", async () => {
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
      await expedition.extract(left.character.id, transaction);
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
        where: { status: ["EXTRACTED", "FAILED"] },
      }),
    ).toBe(1);
    expect(await CompanyOrder.count({ where: { status: "SETTLED" } })).toBe(1);
    expect(await CompanyInvestment.count()).toBe(2);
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
    expect(
      await ExpeditionParticipant.count({
        where: { expeditionId, status: "EXTRACTED" },
      }),
    ).toBe(2);
    expect(await expedition.status(member.character.id)).toContain(
      "小队撤离成功",
    );
  });
});
