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
import { GroupMember } from "../../infrastructure/database/models/GroupMember.js";
import type { InventoryService } from "../inventory/InventoryService.js";
import type { CombatService } from "../combat/CombatService.js";
export class ExpeditionService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
    private readonly combat: CombatService,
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
    if (
      await ExpeditionInstance.findOne({
        where: { characterId, status: "ACTIVE" },
        transaction,
      })
    )
      throw new CommandError("已有进行中的秘境。", "EXPEDITION_ACTIVE");
    const [profile, cultivation] = await Promise.all([
      CharacterProfile.findByPk(characterId, { transaction }),
      CharacterCultivation.findByPk(characterId, { transaction }),
    ]);
    if (profile?.roomId !== def.entryRoomId)
      throw new CommandError(
        `请前往${this.catalog.getRoom(def.entryRoomId)?.name}。`,
        "WRONG_ENTRY_ROOM",
      );
    const current = this.catalog.getRealm(cultivation?.realmId ?? ""),
      required = this.catalog.getRealm(def.realmRequired);
    if (!current || !required || current.order < required.order)
      throw new CommandError(`需要达到${required?.name}。`, "REALM_TOO_LOW");
    const membership = await GroupMember.findOne({
      where: { characterId, status: "ACTIVE" },
      transaction,
    });
    const party = membership
      ? await GroupMember.findAll({
          where: { groupId: membership.groupId, status: "ACTIVE" },
          limit: 4,
          transaction,
        })
      : [];
    const startedAt = new Date();
    const row = await ExpeditionInstance.create(
      {
        definitionId: def.id,
        characterId,
        status: "ACTIVE",
        seed: randomUUID(),
        partyData: JSON.stringify(
          party.length ? party.map((m) => m.characterId) : [characterId],
        ),
        exploredData: "[]",
        startedAt,
        deadlineAt: new Date(startedAt.getTime() + def.durationMinutes * 60000),
        settledAt: null,
        resultData: null,
      },
      { transaction },
    );
    return `已进入「${def.name}」，实例 ${row.id}，最晚撤离 ${row.deadlineAt.toLocaleTimeString()}。`;
  }
  async status(characterId: string): Promise<string> {
    const row = await ExpeditionInstance.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!row) return "没有秘境记录。";
    const def = this.catalog.findExpedition(row.definitionId);
    if (row.status !== "ACTIVE")
      return row.resultData ?? `秘境已${row.status}。`;
    const stage = this.stage(def!, row.startedAt);
    return `秘境进行中：[${stage.name}] 危险 ${(stage.danger * 100).toFixed(0)}%，截止 ${row.deadlineAt.toLocaleTimeString()}，已探索 ${JSON.parse(row.exploredData).length} 个节点。`;
  }
  async explore(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const row = await ExpeditionInstance.findOne({
      where: { characterId, status: "ACTIVE" },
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
    if (stage.enemyId) {
      const result = await this.combat.expeditionEncounter(
        characterId,
        stage.enemyId,
        `${row.seed}:${stage.id}`,
        transaction,
      );
      if (!result.won) {
        row.status = "FAILED";
        row.settledAt = new Date();
        row.resultData = `在「${stage.name}」战斗失败，秘境结束；战斗 ${result.combatId}。`;
        await row.save({ transaction });
        return row.resultData;
      }
    }
    explored.push(stage.id);
    row.exploredData = JSON.stringify(explored);
    await row.save({ transaction });
    return `完成节点「${stage.name}」探索。${stage.description}`;
  }
  async extract(
    characterId: string,
    transaction: Transaction,
  ): Promise<string> {
    const row = await ExpeditionInstance.findOne({
      where: { characterId },
      order: [["createdAt", "DESC"]],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!row) throw new CommandError("没有秘境记录。", "EXPEDITION_NOT_FOUND");
    if (row.status !== "ACTIVE") return row.resultData ?? "该秘境已经结算。";
    const def = this.catalog.findExpedition(row.definitionId)!;
    const now = new Date(),
      stage = this.stage(def, row.startedAt, now);
    const success =
      now <= row.deadlineAt &&
      deterministicRoll(`${row.seed}:extract`) > stage.danger;
    const rewards: string[] = [];
    if (success) {
      const character = await Character.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      for (const unlocked of def.stages.filter(
        (s) => s.unlockMinute <= stage.unlockMinute,
      )) {
        for (const reward of unlocked.rewards) {
          if (
            deterministicRoll(`${row.seed}:${unlocked.id}:${reward.itemId}`) <=
            reward.chance
          ) {
            const item = this.catalog.findItem(reward.itemId);
            if (item && character) {
              this.inventory.add(character, item, reward.quantity);
              rewards.push(`${item.name}×${reward.quantity}`);
            }
          }
        }
      }
      await character?.save({ transaction });
      row.status = "EXTRACTED";
    } else row.status = "FAILED";
    row.settledAt = now;
    row.resultData = success
      ? `撤离成功，获得：${rewards.join("、") || "无"}。`
      : "撤离失败，未获得秘境物资。";
    await row.save({ transaction });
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
}
