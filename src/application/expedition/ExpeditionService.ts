import { randomUUID } from "node:crypto";
import { QueryTypes, type Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ExpeditionDefinition,
  ExpeditionStageDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { deterministicRoll } from "../../domain/cultivation/CultivationMath.js";
import {
  isExpeditionWindowOpen,
  passesExtractionRisk,
  resolveExtractionFailureBps,
} from "../../domain/expedition/ExpeditionMath.js";
import {
  createExpeditionSnapshot,
  parseExpeditionSnapshot,
  type ExpeditionSnapshot,
} from "../../domain/expedition/ExpeditionSnapshot.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { CharacterProfile } from "../../infrastructure/database/models/CharacterProfile.js";
import { ExpeditionInstance } from "../../infrastructure/database/models/ExpeditionInstance.js";
import { ExpeditionParticipant } from "../../infrastructure/database/models/ExpeditionParticipant.js";
import { GroupMember } from "../../infrastructure/database/models/GroupMember.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { CombatService } from "../combat/CombatService.js";
import type { QuestService } from "../quest/QuestService.js";
export class ExpeditionService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly combat: CombatService,
    private readonly quests: QuestService,
  ) {}

  private async databaseNow(transaction?: Transaction): Promise<Date> {
    const sequelize = ExpeditionInstance.sequelize;
    if (!sequelize) throw new Error("秘境服务尚未连接数据库。");
    const result = await sequelize.query<{ database_now: Date | string }>(
      "SELECT CURRENT_TIMESTAMP(3) AS database_now",
      { type: QueryTypes.SELECT, plain: true, transaction },
    );
    if (!result?.database_now) throw new Error("无法读取数据库时间。");
    return new Date(result.database_now);
  }

  private invalidSnapshot(): CommandError {
    return new CommandError(
      "秘境定义快照损坏，已停止结算以保护固定种子结果。",
      "EXPEDITION_SNAPSHOT_INVALID",
    );
  }

  private createSnapshot(definition: ExpeditionDefinition): ExpeditionSnapshot {
    try {
      return createExpeditionSnapshot(definition, this.catalog);
    } catch {
      throw this.invalidSnapshot();
    }
  }

  private snapshot(row: ExpeditionInstance): ExpeditionSnapshot {
    if (row.definitionData !== null) {
      try {
        return parseExpeditionSnapshot(row.definitionData, row.definitionId);
      } catch {
        // 统一映射为稳定领域错误，不能回退到热更新后的 Catalog。
      }
      throw this.invalidSnapshot();
    }
    const definition = this.catalog.findExpedition(row.definitionId);
    if (!definition) {
      throw new CommandError("秘境定义已不存在。", "EXPEDITION_DEFINITION_MISSING");
    }
    return this.createSnapshot(definition);
  }

  private async lockedSnapshot(
    row: ExpeditionInstance,
    transaction: Transaction,
  ): Promise<ExpeditionSnapshot> {
    const snapshot = this.snapshot(row);
    if (row.definitionData === null) {
      row.definitionData = JSON.stringify(snapshot);
      await row.save({ transaction });
    }
    return snapshot;
  }

  private stage(
    definition: ExpeditionDefinition,
    startedAt: Date,
    now: Date,
  ): ExpeditionStageDefinition {
    const minute = Math.max(
      0,
      Math.floor((now.getTime() - startedAt.getTime()) / 60000),
    );
    return (
      [...definition.stages]
        .sort((a, b) => b.unlockMinute - a.unlockMinute)
        .find((s) => s.unlockMinute <= minute) ?? definition.stages[0]!
    );
  }
  async list(): Promise<string[]> {
    return this.catalog.expeditions.map(
      (e) =>
        `${e.id.padEnd(18)} ${e.name} / ${e.durationMinutes}分钟 / 入口：${this.catalog.getRoom(e.entryRoomId)?.name} — ${e.description}`,
    );
  }
  async enter(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const def = this.catalog.findExpedition(query);
    if (!def) throw new CommandError("秘境不存在。", "EXPEDITION_NOT_FOUND");
    const snapshot = this.createSnapshot(def);
    await this.lockCharacter(characterId, transaction);
    if (await this.activeParticipant(characterId, transaction))
      throw new CommandError("已有进行中的秘境。", "EXPEDITION_ACTIVE");
    await this.ensureEligibility(characterId, def, transaction);
    const membership = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    const startedAt = await this.databaseNow(transaction);
    const row = await ExpeditionInstance.create(
      {
        definitionId: def.id,
        definitionData: JSON.stringify(snapshot),
        characterId,
        status: "ACTIVE",
        seed: randomUUID(),
        partyData: JSON.stringify([characterId]),
        exploredData: "[]",
        startedAt,
        deadlineAt: new Date(startedAt.getTime() + def.durationMinutes * 60000),
        settledAt: null,
        resultData: null,
      },
      { transaction },
    );
    await ExpeditionParticipant.create(
      {
        expeditionId: row.id,
        characterId,
        role: "LEADER",
        status: "ACTIVE",
        rewardData: null,
        settledAt: null,
      },
      { transaction },
    );
    const joinHint = membership
      ? ` 同群成员可输入 expedition join ${row.id} 确认加入。`
      : "";
    return `已进入「${def.name}」，实例 ${row.id}，最晚撤离 ${row.deadlineAt.toLocaleTimeString()}。${joinHint}`;
  }

  async join(
    characterId: string,
    expeditionId: string,
    transaction: Transaction,
  ): Promise<string> {
    // 首次读取仅用于定位；正式判断必须在实例与参与者统一加锁后完成。
    await this.activeParticipant(characterId, transaction);
    const row = await ExpeditionInstance.findByPk(expeditionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row)
      throw new CommandError("秘境实例不存在或已结束。", "EXPEDITION_NOT_ACTIVE");
    const participants = await ExpeditionParticipant.findAll({
      where: { expeditionId },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const existing = participants.find(
      (participant) => participant.characterId === characterId,
    );
    if (existing?.status === "ACTIVE") return "你已在该秘境小队中。";
    if (row.status !== "ACTIVE")
      throw new CommandError("秘境实例不存在或已结束。", "EXPEDITION_NOT_ACTIVE");
    if (!isExpeditionWindowOpen(
      await this.databaseNow(transaction),
      row.deadlineAt,
    ))
      throw new CommandError("秘境已超过最晚加入时间。", "EXPEDITION_DEADLINE_PASSED");
    await this.lockCharacter(characterId, transaction);
    const active = await this.activeParticipant(characterId, transaction);
    if (active) {
      if (active.expeditionId === expeditionId) return "你已在该秘境小队中。";
      throw new CommandError("已有进行中的秘境。", "EXPEDITION_ACTIVE");
    }
    const activeParticipants = participants.filter(
      (participant) => participant.status === "ACTIVE",
    );
    const leader = activeParticipants.find(
      (participant) => participant.role === "LEADER",
    );
    const [leaderMembership, selfMembership] = await Promise.all([
      leader
        ? GroupMember.findOne({
            where: { characterId: leader.characterId, status: "ACTIVE" },
            transaction,
          })
        : null,
      GroupMember.findOne({
        where: { characterId, status: "ACTIVE" },
        transaction,
      }),
    ]);
    if (
      !leader ||
      !leaderMembership ||
      !selfMembership ||
      leaderMembership.groupId !== selfMembership.groupId
    )
      throw new CommandError("只有队长的同群成员可加入。", "EXPEDITION_PARTY_DENIED");
    if (activeParticipants.length >= 4)
      throw new CommandError("秘境小队最多四人。", "EXPEDITION_PARTY_FULL");
    const snapshot = await this.lockedSnapshot(row, transaction);
    await this.ensureEligibility(characterId, snapshot.definition, transaction);
    await ExpeditionParticipant.create(
      {
        expeditionId,
        characterId,
        role: "MEMBER",
        status: "ACTIVE",
        rewardData: null,
        settledAt: null,
      },
      { transaction },
    );
    row.partyData = JSON.stringify([
      ...activeParticipants.map((participant) => participant.characterId),
      characterId,
    ]);
    await row.save({ transaction });
    return `已加入秘境小队，实例 ${row.id}。由队长负责探索与撤离。`;
  }
  async status(characterId: string): Promise<string> {
    const participant = await ExpeditionParticipant.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!participant) return "没有秘境记录。";
    const row = await ExpeditionInstance.findByPk(participant.expeditionId);
    if (!row) return "秘境记录已缺失。";
    if (row.status !== "ACTIVE")
      return participant.rewardData ?? row.resultData ?? `秘境已${row.status}。`;
    const snapshot = this.snapshot(row);
    const stage = this.stage(
      snapshot.definition,
      row.startedAt,
      await this.databaseNow(),
    );
    const failurePercent = resolveExtractionFailureBps(stage) / 100;
    const party = JSON.parse(row.partyData) as string[];
    return `秘境进行中：[${stage.name}] 撤离失败率 ${failurePercent}%（成功率 ${100 - failurePercent}%），截止 ${row.deadlineAt.toLocaleTimeString()}，小队 ${party.length}/4，已探索 ${JSON.parse(row.exploredData).length} 个节点，身份 ${participant.role}。`;
  }
  async explore(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const locatedParticipant = await this.activeParticipant(characterId, transaction);
    if (!locatedParticipant)
      throw new CommandError("没有进行中的秘境。", "EXPEDITION_NOT_ACTIVE");
    const row = await ExpeditionInstance.findByPk(locatedParticipant.expeditionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row)
      throw new CommandError("没有进行中的秘境。", "EXPEDITION_NOT_ACTIVE");
    const participants = await ExpeditionParticipant.findAll({
      where: { expeditionId: row.id },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const participant = participants.find(
      (candidate) =>
        candidate.id === locatedParticipant.id &&
        candidate.characterId === characterId &&
        candidate.status === "ACTIVE",
    );
    if (row.status !== "ACTIVE" || !participant)
      throw new CommandError("没有进行中的秘境。", "EXPEDITION_NOT_ACTIVE");
    if (participant.role !== "LEADER")
      throw new CommandError("只有队长可以推进秘境节点。", "EXPEDITION_LEADER_REQUIRED");
    const now = await this.databaseNow(transaction);
    if (!isExpeditionWindowOpen(now, row.deadlineAt)) {
      throw new CommandError(
        "秘境已超过截止时间，不能继续探索；请使用 expedition extract 结算失败状态。",
        "EXPEDITION_DEADLINE_PASSED",
      );
    }
    const snapshot = await this.lockedSnapshot(row, transaction);
    const def = snapshot.definition;
    const stage = this.stage(def, row.startedAt, now);
    const explored = JSON.parse(row.exploredData) as string[];
    if (explored.includes(stage.id))
      return `当前节点「${stage.name}」已经探索。`;
    let combatId: string | undefined;
    if (stage.enemyId) {
      const party = participants
        .filter((member) => member.status === "ACTIVE")
        .sort((left, right) => {
          if (left.role !== right.role) return left.role === "LEADER" ? -1 : 1;
          return left.characterId.localeCompare(right.characterId, "en-US");
        });
      const enemy = snapshot.enemies.find(
        (candidate) => candidate.id === stage.enemyId,
      );
      if (!enemy) throw this.invalidSnapshot();
      const martialArt = enemy.martialArtId
        ? snapshot.martialArts.find(
            (candidate) => candidate.id === enemy.martialArtId,
          )
        : undefined;
      if (enemy.martialArtId && !martialArt) throw this.invalidSnapshot();
      const result = await this.combat.expeditionPartyEncounter(
        party.map((member) => member.characterId),
        stage.enemyId,
        `${row.seed}:${stage.id}`,
        transaction,
        { enemy, martialArt },
      );
      combatId = result.combatId;
      if (!result.won) {
        row.status = "FAILED";
        row.settledAt = now;
        row.resultData = `在「${stage.name}」战斗失败，秘境结束；战斗 ${result.combatId}。`;
        await Promise.all([
          row.save({ transaction }),
          ExpeditionParticipant.update(
            {
              status: "FAILED",
              rewardData: row.resultData,
              settledAt: row.settledAt,
            },
            { where: { expeditionId: row.id, status: "ACTIVE" }, transaction },
          ),
        ]);
        return row.resultData;
      }
    }
    explored.push(stage.id);
    row.exploredData = JSON.stringify(explored);
    await row.save({ transaction });
    if (def.stages.every((candidate) => explored.includes(candidate.id))) {
      const completedBy = participants.filter(
        (member) => member.status === "ACTIVE",
      );
      for (const member of completedBy) {
        await this.quests.recordEvent(
          member.characterId,
          "EVENT",
          def.id,
          def.stages.length,
          transaction,
        );
      }
    }
    return `完成节点「${stage.name}」探索。${stage.description}${combatId ? ` 战斗 ${combatId}。` : ""}`;
  }
  async extract(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const locatedParticipant = await ExpeditionParticipant.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      transaction,
    });
    if (!locatedParticipant)
      throw new CommandError("没有秘境记录。", "EXPEDITION_NOT_FOUND");
    const row = await ExpeditionInstance.findByPk(locatedParticipant.expeditionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw new CommandError("秘境记录已缺失。", "EXPEDITION_NOT_FOUND");
    const participants = await ExpeditionParticipant.findAll({
      where: { expeditionId: row.id },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const participant = participants.find(
      (candidate) =>
        candidate.id === locatedParticipant.id &&
        candidate.characterId === characterId,
    );
    if (!participant)
      throw new CommandError("秘境参与记录已缺失。", "EXPEDITION_NOT_FOUND");
    if (row.status !== "ACTIVE")
      return row.resultData ?? participant.rewardData ?? "该秘境已经结算。";
    if (participant.status !== "ACTIVE")
      throw new CommandError("秘境参与状态不一致。", "EXPEDITION_PARTICIPANT_INVALID");
    if (participant.role !== "LEADER")
      throw new CommandError("只有队长可以统一撤离并分配奖励。", "EXPEDITION_LEADER_REQUIRED");
    const snapshot = await this.lockedSnapshot(row, transaction);
    const def = snapshot.definition;
    const now = await this.databaseNow(transaction);
    const stage = this.stage(def, row.startedAt, now);
    const failureBps = resolveExtractionFailureBps(stage);
    const withinDeadline = isExpeditionWindowOpen(now, row.deadlineAt);
    const extractionRoll = deterministicRoll(`${row.seed}:extract`);
    const success = withinDeadline && passesExtractionRisk(
      extractionRoll,
      failureBps,
    );
    const activeParticipants = participants.filter(
      (member) => member.status === "ACTIVE",
    );
    const rewardMap = new Map(
      activeParticipants.map((member) => [member.characterId, [] as string[]]),
    );
    const explored = new Set(JSON.parse(row.exploredData) as string[]);
    const rewardItems = new Map(
      snapshot.rewardItems.map((item) => [item.id, item]),
    );
    if (success) {
      const characters = await Character.findAll({
        where: { id: activeParticipants.map((member) => member.characterId) },
        order: [["id", "ASC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const characterMap = new Map(
        characters.map((character) => [character.id, character]),
      );
      for (const completedStage of def.stages.filter(
        (candidate) => explored.has(candidate.id),
      )) {
        for (const reward of completedStage.rewards) {
          if (
            deterministicRoll(`${row.seed}:${completedStage.id}:${reward.itemId}`) <
            reward.chance
          ) {
            const item = rewardItems.get(reward.itemId);
            if (!item) throw this.invalidSnapshot();
            const ownerIndex = Math.floor(
              deterministicRoll(
                `${row.seed}:${completedStage.id}:${reward.itemId}:owner`,
              ) * activeParticipants.length,
            );
            const owner = activeParticipants[ownerIndex]!;
            const character = characterMap.get(owner.characterId);
            if (!character) {
              throw new CommandError(
                "秘境参与角色数据缺失，已停止结算。",
                "EXPEDITION_CHARACTER_MISSING",
              );
            }
            this.inventory.add(character, item, reward.quantity);
            rewardMap.get(character.id)!.push(
              `${item.name}×${reward.quantity}`,
            );
          }
        }
      }
      await Promise.all(
        [...characterMap.values()].map((character) =>
          character.save({ transaction }),
        ),
      );
      row.status = "EXTRACTED";
    } else row.status = "FAILED";
    row.settledAt = now;
    const characters = await Character.findAll({
      where: { id: activeParticipants.map((member) => member.characterId) },
      order: [["id", "ASC"]],
      transaction,
    });
    const names = new Map(
      characters.map((character) => [character.id, character.name]),
    );
    const allocations = activeParticipants.map((member) => {
      const rewards = rewardMap.get(member.characterId) ?? [];
      return `${names.get(member.characterId) ?? member.characterId}：${rewards.join("、") || "无"}`;
    });
    row.resultData = success
      ? `撤离成功，小队分配：${allocations.join("；")}。`
      : !withinDeadline
        ? "撤离失败：已超过秘境截止时间，全队未获得秘境物资。"
        : `撤离失败：当前阶段撤离失败率 ${failureBps / 100}%，固定种子检定未通过；全队未获得秘境物资。`;
    for (const member of activeParticipants) {
      member.status = success ? "EXTRACTED" : "FAILED";
      const rewards = rewardMap.get(member.characterId) ?? [];
      member.rewardData = success
        ? `小队撤离成功，你获得：${rewards.join("、") || "无"}。`
        : row.resultData;
      member.settledAt = now;
    }
    await Promise.all([
      row.save({ transaction }),
      ...activeParticipants.map((member) => member.save({ transaction })),
    ]);
    if (success && explored.size > 0)
      await this.combat.recordHistory(
        "EXPEDITION_CLEAR",
        characterId,
        def.id,
        `首次完成秘境「${def.name}」`,
        transaction,
      );
    return row.resultData;
  }

  private activeParticipant(
    characterId: string,
    transaction?: Transaction,
  ): Promise<ExpeditionParticipant | null> {
    return ExpeditionParticipant.findOne({
      where: { characterId, status: "ACTIVE" },
      order: [["createdAt", "DESC"]],
      transaction,
    });
  }

  private async ensureEligibility(
    characterId: string,
    definition: ExpeditionDefinition,
    transaction: Transaction,
  ): Promise<void> {
    const [profile, cultivation] = await Promise.all([
      CharacterProfile.findByPk(characterId, { transaction }),
      CharacterCultivation.findByPk(characterId, { transaction }),
    ]);
    if (profile?.roomId !== definition.entryRoomId)
      throw new CommandError(
        `请前往${this.catalog.getRoom(definition.entryRoomId)?.name}。`,
        "WRONG_ENTRY_ROOM",
      );
    const current = this.catalog.getRealm(cultivation?.realmId ?? "");
    const required = this.catalog.getRealm(definition.realmRequired);
    if (!current || !required || current.order < required.order)
      throw new CommandError(`需要达到${required?.name}。`, "REALM_TOO_LOW");
  }

  private async lockCharacter(
    characterId: string,
    transaction: Transaction,
  ): Promise<void> {
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character)
      throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
  }
}
