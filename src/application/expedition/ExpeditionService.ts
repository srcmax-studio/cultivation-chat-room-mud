import { randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type {
  ExpeditionDefinition,
  ExpeditionStageDefinition,
} from "../../content/catalog/ContentTypes.js";
import { CommandError } from "../../command/CommandError.js";
import { deterministicRoll } from "../../domain/cultivation/CultivationMath.js";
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
  private stage(
    definition: ExpeditionDefinition,
    startedAt: Date,
    now = new Date(),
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
    await this.lockCharacter(characterId, transaction);
    if (await this.activeParticipant(characterId, transaction))
      throw new CommandError("已有进行中的秘境。", "EXPEDITION_ACTIVE");
    await this.ensureEligibility(characterId, def, transaction);
    const membership = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    const startedAt = new Date();
    const row = await ExpeditionInstance.create(
      {
        definitionId: def.id,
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
    await this.lockCharacter(characterId, transaction);
    const active = await this.activeParticipant(characterId, transaction);
    if (active) {
      if (active.expeditionId === expeditionId) return "你已在该秘境小队中。";
      throw new CommandError("已有进行中的秘境。", "EXPEDITION_ACTIVE");
    }
    const row = await ExpeditionInstance.findByPk(expeditionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row || row.status !== "ACTIVE")
      throw new CommandError("秘境实例不存在或已结束。", "EXPEDITION_NOT_ACTIVE");
    if (row.deadlineAt <= new Date())
      throw new CommandError("秘境已超过最晚加入时间。", "EXPEDITION_DEADLINE_PASSED");
    const leader = await ExpeditionParticipant.findOne({
      where: { expeditionId, role: "LEADER", status: "ACTIVE" },
      transaction,
    });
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
    const participants = await ExpeditionParticipant.findAll({
      where: { expeditionId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (participants.length >= 4)
      throw new CommandError("秘境小队最多四人。", "EXPEDITION_PARTY_FULL");
    const def = this.catalog.findExpedition(row.definitionId)!;
    await this.ensureEligibility(characterId, def, transaction);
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
      ...participants.map((participant) => participant.characterId),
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
    const def = this.catalog.findExpedition(row.definitionId);
    if (row.status !== "ACTIVE")
      return participant.rewardData ?? row.resultData ?? `秘境已${row.status}。`;
    const stage = this.stage(def!, row.startedAt);
    const party = JSON.parse(row.partyData) as string[];
    return `秘境进行中：[${stage.name}] 危险 ${(stage.danger * 100).toFixed(0)}%，截止 ${row.deadlineAt.toLocaleTimeString()}，小队 ${party.length}/4，已探索 ${JSON.parse(row.exploredData).length} 个节点，身份 ${participant.role}。`;
  }
  async explore(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const participant = await this.activeParticipant(characterId, transaction);
    if (!participant)
      throw new CommandError("没有进行中的秘境。", "EXPEDITION_NOT_ACTIVE");
    if (participant.role !== "LEADER")
      throw new CommandError("只有队长可以推进秘境节点。", "EXPEDITION_LEADER_REQUIRED");
    const row = await ExpeditionInstance.findOne({
      where: { id: participant.expeditionId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row)
      throw new CommandError("没有进行中的秘境。", "EXPEDITION_NOT_ACTIVE");
    const def = this.catalog.findExpedition(row.definitionId)!;
    const stage = this.stage(def, row.startedAt);
    const explored = JSON.parse(row.exploredData) as string[];
    if (explored.includes(stage.id))
      return `当前节点「${stage.name}」已经探索。`;
    let combatId: string | undefined;
    if (stage.enemyId) {
      const party = await ExpeditionParticipant.findAll({
        where: { expeditionId: row.id, status: "ACTIVE" },
        order: [
          ["role", "ASC"],
          ["createdAt", "ASC"],
        ],
        transaction,
      });
      const result = await this.combat.expeditionPartyEncounter(
        party.map((member) => member.characterId),
        stage.enemyId,
        `${row.seed}:${stage.id}`,
        transaction,
      );
      combatId = result.combatId;
      if (!result.won) {
        row.status = "FAILED";
        row.settledAt = new Date();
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
      const completedBy = await ExpeditionParticipant.findAll({
        where: { expeditionId: row.id, status: "ACTIVE" },
        order: [["characterId", "ASC"]],
        transaction,
      });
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
    const participant = await ExpeditionParticipant.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!participant)
      throw new CommandError("没有秘境记录。", "EXPEDITION_NOT_FOUND");
    const row = await ExpeditionInstance.findByPk(participant.expeditionId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw new CommandError("秘境记录已缺失。", "EXPEDITION_NOT_FOUND");
    if (row.status !== "ACTIVE")
      return participant.rewardData ?? row.resultData ?? "该秘境已经结算。";
    if (participant.role !== "LEADER")
      throw new CommandError("只有队长可以统一撤离并分配奖励。", "EXPEDITION_LEADER_REQUIRED");
    const def = this.catalog.findExpedition(row.definitionId)!;
    const now = new Date(),
      stage = this.stage(def, row.startedAt, now);
    const success =
      now <= row.deadlineAt &&
      deterministicRoll(`${row.seed}:extract`) > stage.danger;
    const participants = await ExpeditionParticipant.findAll({
      where: { expeditionId: row.id, status: "ACTIVE" },
      order: [["characterId", "ASC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const rewardMap = new Map(
      participants.map((member) => [member.characterId, [] as string[]]),
    );
    if (success) {
      const characters = await Character.findAll({
        where: { id: participants.map((member) => member.characterId) },
        order: [["id", "ASC"]],
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      const characterMap = new Map(
        characters.map((character) => [character.id, character]),
      );
      for (const unlocked of def.stages.filter(
        (s) => s.unlockMinute <= stage.unlockMinute,
      )) {
        for (const reward of unlocked.rewards) {
          if (
            deterministicRoll(`${row.seed}:${unlocked.id}:${reward.itemId}`) <=
            reward.chance
          ) {
            const item = this.catalog.findItem(reward.itemId);
            const ownerIndex = Math.floor(
              deterministicRoll(
                `${row.seed}:${unlocked.id}:${reward.itemId}:owner`,
              ) * participants.length,
            );
            const owner = participants[ownerIndex]!;
            const character = characterMap.get(owner.characterId);
            if (item && character) {
              this.inventory.add(character, item, reward.quantity);
              rewardMap.get(character.id)!.push(
                `${item.name}×${reward.quantity}`,
              );
            }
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
      where: { id: participants.map((member) => member.characterId) },
      transaction,
    });
    const names = new Map(
      characters.map((character) => [character.id, character.name]),
    );
    const allocations = participants.map((member) => {
      const rewards = rewardMap.get(member.characterId) ?? [];
      return `${names.get(member.characterId) ?? member.characterId}：${rewards.join("、") || "无"}`;
    });
    row.resultData = success
      ? `撤离成功，小队分配：${allocations.join("；")}。`
      : "撤离失败，全队未获得秘境物资。";
    for (const member of participants) {
      member.status = success ? "EXTRACTED" : "FAILED";
      const rewards = rewardMap.get(member.characterId) ?? [];
      member.rewardData = success
        ? `小队撤离成功，你获得：${rewards.join("、") || "无"}。`
        : row.resultData;
      member.settledAt = now;
    }
    await Promise.all([
      row.save({ transaction }),
      ...participants.map((member) => member.save({ transaction })),
    ]);
    if (success)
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
