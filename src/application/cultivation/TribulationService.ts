import { createHash, randomUUID } from "node:crypto";
import type { Transaction } from "sequelize";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import {
  CharacterProgress,
  WorldEventInstance,
} from "../../infrastructure/database/models/V1Models.js";
import type { InventoryService } from "../inventory/InventoryService.js";

interface TribulationState {
  phaseIndex: number;
  nextPhaseAt: string;
  rolls: Array<{ phaseId: string; roll: number; chance: number; succeeded: boolean }>;
  snapshot: { mind: number; body: number; cultivation: string };
}

function roll(seed: string, phaseIndex: number): number {
  return createHash("sha256")
    .update(`${seed}:${phaseIndex}`)
    .digest()
    .readUInt32BE(0) / 0xffffffff;
}

export class TribulationService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly inventory: InventoryService,
  ) {}

  list(): string[] {
    return this.catalog.tribulations.map(definition =>
      `${definition.id} / ${definition.name} / ${definition.fromRealmId}→${definition.toRealmId} / ` +
      `准备：${definition.preparationItems?.join("、") || "无"} / 阶段：${definition.phases.map(phase => phase.type).join("、")}`,
    );
  }

  async prepare(
    characterId: string,
    query: string,
    transaction: Transaction,
  ): Promise<string> {
    const definition = this.catalog.tribulations.find(item =>
      [item.id, item.name].some(value => value.toLocaleLowerCase("en-US") === query.toLocaleLowerCase("en-US")),
    );
    if (!definition) throw new CommandError("渡劫定义不存在。", "TRIBULATION_NOT_FOUND");
    const active = await WorldEventInstance.findOne({
      where: { scope: "TRIBULATION", scopeId: characterId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (active) throw new CommandError("已有进行中的渡劫。", "TRIBULATION_ACTIVE");
    const cultivation = await CharacterCultivation.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!cultivation || cultivation.realmId !== definition.fromRealmId) {
      throw new CommandError("当前境界不符合渡劫要求。", "TRIBULATION_REALM_REQUIRED");
    }
    const realm = this.catalog.getRealm(definition.fromRealmId);
    if (realm?.breakthrough && BigInt(cultivation.cultivation) < BigInt(realm.breakthrough.cultivation)) {
      throw new CommandError("修为尚未达到渡劫要求。", "TRIBULATION_CULTIVATION_REQUIRED");
    }
    const character = await Character.findByPk(characterId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!character) throw new CommandError("角色不存在。", "CHARACTER_NOT_FOUND");
    for (const itemId of definition.preparationItems ?? []) {
      const item = this.catalog.findItem(itemId);
      if (!item) throw new CommandError(`渡劫物品已停用：${itemId}`, "TRIBULATION_ITEM_REMOVED");
      this.inventory.take(character, item, 1);
    }
    await character.save({ transaction });
    const startsAt = new Date();
    const state: TribulationState = {
      phaseIndex: 0,
      nextPhaseAt: startsAt.toISOString(),
      rolls: [],
      snapshot: {
        mind: cultivation.mind,
        body: cultivation.body,
        cultivation: cultivation.cultivation,
      },
    };
    const instance = await WorldEventInstance.create({
      definitionId: definition.id,
      scope: "TRIBULATION",
      scopeId: characterId,
      seed: randomUUID(),
      phase: definition.phases[0]!.id,
      status: "ACTIVE",
      stateData: JSON.stringify(state),
      startsAt,
      endsAt: new Date(startsAt.getTime() + definition.phases.length * 10 * 60_000),
      settledAt: null,
    }, { transaction });
    return `${definition.name}准备完成，实例 ${instance.id}，输入 tribulation advance 推进第一阶段。`;
  }

  async status(characterId: string): Promise<string> {
    const instance = await WorldEventInstance.findOne({
      where: { scope: "TRIBULATION", scopeId: characterId },
      order: [["createdAt", "DESC"]],
    });
    if (!instance) return "暂无渡劫记录。";
    return `渡劫 ${instance.id} / ${instance.definitionId} / ${instance.status} / 阶段 ${instance.phase} / 种子 ${instance.seed}`;
  }

  async advance(characterId: string, transaction: Transaction): Promise<string> {
    const instance = await WorldEventInstance.findOne({
      where: { scope: "TRIBULATION", scopeId: characterId, status: "ACTIVE" },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!instance) throw new CommandError("没有进行中的渡劫。", "TRIBULATION_NOT_ACTIVE");
    const definition = this.catalog.tribulations.find(item => item.id === instance.definitionId);
    if (!definition) throw new CommandError("渡劫定义已停用，实例进入隔离。", "TRIBULATION_REMOVED");
    const state = JSON.parse(instance.stateData) as TribulationState;
    if (new Date(state.nextPhaseAt) > new Date()) {
      throw new CommandError(`下一阶段将在 ${new Date(state.nextPhaseAt).toLocaleString()} 开放。`, "TRIBULATION_PHASE_NOT_READY");
    }
    const phase = definition.phases[state.phaseIndex];
    if (!phase) throw new CommandError("渡劫阶段快照无效。", "TRIBULATION_PHASE_INVALID");
    const chance = Math.max(
      0.05,
      Math.min(0.95, 0.72 + (state.snapshot.mind + state.snapshot.body - phase.difficulty * 2) / 250),
    );
    const value = roll(instance.seed, state.phaseIndex);
    const succeeded = value < chance;
    state.rolls.push({ phaseId: phase.id, roll: value, chance, succeeded });
    if (!succeeded) {
      const progress = await CharacterProgress.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (progress) {
        const effects = JSON.parse(progress.statusEffectsData) as Array<Record<string, unknown>>;
        effects.push({
          id: phase.type === "INNER_DEMON" ? "inner_demon" : "tribulation_injury",
          source: instance.id,
          expiresAt: new Date(Date.now() + 6 * 60 * 60_000).toISOString(),
        });
        progress.statusEffectsData = JSON.stringify(effects);
        await progress.save({ transaction });
      }
      instance.status = "COMPLETED";
      instance.phase = "FAILED";
      instance.stateData = JSON.stringify(state);
      instance.settledAt = new Date();
      await instance.save({ transaction });
      return `${phase.id} 阶段失败，伤势和固定随机结果已经持久化。`;
    }
    state.phaseIndex += 1;
    if (state.phaseIndex >= definition.phases.length) {
      const cultivation = await CharacterCultivation.findByPk(characterId, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!cultivation || cultivation.realmId !== definition.fromRealmId) {
        throw new CommandError("渡劫结算时境界快照不一致。", "TRIBULATION_STALE");
      }
      cultivation.realmId = definition.toRealmId;
      cultivation.stage = 0;
      await cultivation.save({ transaction });
      await ServerHistory.findOrCreate({
        where: { eventType: "TRIBULATION", referenceId: instance.id },
        defaults: {
          eventType: "TRIBULATION",
          actorCharacterId: characterId,
          referenceId: instance.id,
          summary: `修士完成${definition.name}，踏入${this.catalog.getRealm(definition.toRealmId)?.name ?? definition.toRealmId}。`,
          metadata: JSON.stringify({ seed: instance.seed, rolls: state.rolls }),
        },
        transaction,
      });
      instance.status = "COMPLETED";
      instance.phase = "SUCCEEDED";
      instance.settledAt = new Date();
    } else {
      state.nextPhaseAt = new Date(Date.now() + 60_000).toISOString();
      instance.phase = definition.phases[state.phaseIndex]!.id;
    }
    instance.stateData = JSON.stringify(state);
    await instance.save({ transaction });
    return instance.phase === "SUCCEEDED"
      ? `${definition.name}全部阶段通过，境界提升已经结算。`
      : `${phase.id} 阶段通过，下一阶段为 ${instance.phase}。`;
  }
}
